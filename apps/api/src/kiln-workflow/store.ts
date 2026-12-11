import pg from 'pg';
import {createHash} from 'node:crypto';
import {fail,text} from '../auth.js';
import {all,one,audit,type Db} from '../database.js';
import {listSources,setRange} from '../finishing/firing.js';
import {buildStateIndex,transition,sources,summarize,rootItem,loadById,normalizeKilnState,type Grade,type Item,type Model,type Command} from '../kiln-prototype/model.js';
import {differences} from '../kiln-prototype/store.js';
import {encodeImage} from '../raw-clay/images.js';
import {assertMeshSources,meshState} from '../tile-catalog/mesh.js';
import {assertFinishedStockNonNegative} from '../stock/finished.js';
import {assertShippingOrderBalances} from '../shipping/guards.js';
import {documentCandidates,documentReport,historicalQcGroup,synchronizeDocuments,transitionDocument} from '../qc-documents/model.js';
import {formatEmployeeName} from '../employee-names.js';
import {listSelectableEmployeesForSlot,validateEmployeesForSlot} from '../employee-selection/service.js';
import type {QcWorker} from '../qc-documents/types.js';

type Recorder={id:number;username:string};
type LiveItem=Item&{orderId:number;typeId:number;colorId:number|null};
type Debit={reservation_id:number;source_id:string;issue_id:number|null;batch_id:number|null;pieces:number;status:string};
const key=(v:{issue_id:number|null;batch_id:number|null})=>v.issue_id!=null?`${v.issue_id}:${v.batch_id??'breeze'}`:`batch:${v.batch_id}`;
const day=(at:string)=>new Date(Date.parse(at)+7*3600000).toISOString().slice(0,10);
const catalogVersion=(items:Item[])=>createHash('sha256').update(JSON.stringify(items)).digest('hex');

function sanitizeCommandForAudit(c:Command):Command{
 if(c.op!=='unload-summary'||!Array.isArray(c.images))return c;
 return {
  ...c,
  images:c.images.map((img:any)=>({
   contentType:typeof img?.contentType==='string'?img.contentType:'',
   size:typeof img?.data==='string'?img.data.length:0,
   sha256:typeof img?.data==='string'?createHash('sha256').update(img.data).digest('hex'):'',
  })),
 };
}

async function qcWorkersWithRule(db:Db){
 const {employees,rule}=await listSelectableEmployeesForSlot(db,'qc.sorter');
 const workers:QcWorker[]=employees.map(emp=>({
  id:emp.id,
  code:emp.code,
  name:emp.name,
  active:emp.active,
 }));
 return {workers,rule};
}

async function catalog(db:Db):Promise<LiveItem[]>{
 const orders=await all(db,`SELECT o.*,t.width,t.length,t.name,t.clay AS type_clay,t.pieces_per_sqm AS type_rate,
  c.minimum clay_min,c.maximum clay_max,g.minimum color_min,g.maximum color_max,h.minimum shape_min,h.maximum shape_max,
  ce.atmosphere_code AS color_atmosphere,crt.temperature_c AS color_temp_min,crt.temperature_max_c AS color_temp_max,
  coalesce(p.accepted,'[]') accepted,
  coalesce((SELECT sum(a.pieces) FROM firing_qc_allocations a WHERE a.order_id=o.id AND a.voided_at IS NULL),0)::integer legacy_ready
  FROM pressing_orders o JOIN pressing_types t ON t.id=o.type_id
  LEFT JOIN color_chart_entries ce ON ce.id=o.color_id
  LEFT JOIN color_reference_temperatures crt ON crt.color_id=o.color_id
  LEFT JOIN firing_clay_ranges c ON c.clay=coalesce(o.production_clay,t.clay)
  LEFT JOIN firing_color_ranges g ON g.color_id=o.color_id LEFT JOIN firing_shape_ranges h ON h.type_id=t.id
  LEFT JOIN kiln_order_grade_policies p ON p.order_id=o.id ORDER BY o.id`);
 const ready=await listSources(db),held=await all(db,`SELECT d.source_id,sum(d.pieces)::integer pieces
  FROM kiln_workflow_debits d GROUP BY d.source_id`);
 const existingBisqueSources=new Set<string>((await all(db,`SELECT source_id FROM kiln_workflow_sources WHERE source_id LIKE 'bisque:%'`)).map(r=>String(r.source_id)));
 const readyFinalByOrder=new Map<number,typeof ready>();
 const readyBisqueByOrder=new Map<number,typeof ready>();
 for(const v of ready){
  const map=v.source_stage==='bisque'?readyBisqueByOrder:readyFinalByOrder;
  let arr=map.get(v.order_id);if(!arr){arr=[];map.set(v.order_id,arr);}arr.push(v);
 }
 const heldBySource=new Map<string,number>(held.map(h=>[String(h.source_id),Number(h.pieces??0)]));
 const todayStr=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok',dateStyle:'short'}).format(new Date());
 const out:LiveItem[]=[];
 for(const o of orders){
  const finalBatches=readyFinalByOrder.get(o.id)??[];
  const existingAccepted:Grade[]=Array.isArray(o.accepted)?o.accepted:[];
  const accepted:Grade[]=o.purpose==='customer'
   ?(existingAccepted.includes('A+')?existingAccepted:['A+',...existingAccepted])
   :existingAccepted;
  const atmosphere=o.color_atmosphere==='O'||o.color_atmosphere==='R'?o.color_atmosphere:null;
  const labelName=o.product_snapshot?`${o.product_snapshot.product_code} · ${o.product_snapshot.name}${o.requires_mesh?' · ติดตาข่าย':''}`:`${o.width??''}×${o.length??''} ${o.name??''}`.trim();
  const reference=o.customer_reference||`สั่งเก็บสต็อก #${o.id}`;
  const target=Math.max(0,(o.customer_pieces??o.target_pieces)-o.legacy_ready);
  const rate=Number(o.pieces_per_sqm??o.type_rate??0);
  const clay=o.production_clay??o.type_clay;

  let earliestFinal=todayStr;
  let finalWaiting=0;
  for(const b of finalBatches){
   finalWaiting+=Number(b.waiting_pieces);
   if(b.ready_on&&(earliestFinal===todayStr||b.ready_on<earliestFinal))earliestFinal=b.ready_on;
  }
  const orderSourceId='order:'+o.id;
  out.push({id:orderSourceId,orderKey:orderSourceId,orderId:o.id,typeId:o.type_id,colorId:o.color_id,
   stage:o.production_destination==='kiln'?'unglazed':'glaze',
   reference,name:labelName,
   productId:o.product_id,productName:o.product_snapshot?.name??null,productCode:o.product_snapshot?.product_code??null,requiresMesh:o.requires_mesh,clayColor:o.production_clay_color,clayTypeId:o.clay_type_id,clayColorId:o.clay_color_id,
   clay,color:o.color_name??'',purpose:o.purpose,
   target,rate,
   ready:finalWaiting+(heldBySource.get(orderSourceId)??0),
   readyOn:finalBatches.length?earliestFinal:todayStr,
   clayRange:o.clay_min?[o.clay_min,o.clay_max]:undefined,colorRange:o.color_min?[o.color_min,o.color_max]:undefined,
   shapeRange:o.shape_min?[o.shape_min,o.shape_max]:undefined,
   colorTempMin:o.color_temp_min!==null&&o.color_temp_min!==undefined?Number(o.color_temp_min):null,
   colorTempMax:o.color_temp_max!==null&&o.color_temp_max!==undefined?Number(o.color_temp_max):null,
   atmosphere,
   accepted,synthetic:false});

  const bisqueBatches=readyBisqueByOrder.get(o.id)??[];
  const bisqueSourceId='bisque:'+o.id;
  const bisqueHeld=heldBySource.get(bisqueSourceId)??0;
  if(bisqueBatches.length>0||bisqueHeld>0||existingBisqueSources.has(bisqueSourceId)){
   let earliestBisque=todayStr;
   let bisqueWaiting=0;
   for(const b of bisqueBatches){
    bisqueWaiting+=Number(b.waiting_pieces);
    if(b.ready_on&&(earliestBisque===todayStr||b.ready_on<earliestBisque))earliestBisque=b.ready_on;
   }
   out.push({id:bisqueSourceId,orderKey:orderSourceId,orderId:o.id,typeId:o.type_id,colorId:null,
    stage:'bisque',
    intendedColor:o.color_name??'',
    reference,name:labelName,
    productId:o.product_id,productName:o.product_snapshot?.name??null,productCode:o.product_snapshot?.product_code??null,requiresMesh:o.requires_mesh,clayColor:o.production_clay_color,clayTypeId:o.clay_type_id,clayColorId:o.clay_color_id,
    clay,color:'',purpose:o.purpose,
    target,rate,
    ready:bisqueWaiting+bisqueHeld,
    readyOn:bisqueBatches.length?earliestBisque:todayStr,
    clayRange:o.clay_min?[o.clay_min,o.clay_max]:undefined,colorRange:undefined,
    shapeRange:o.shape_min?[o.shape_min,o.shape_max]:undefined,
    colorTempMin:null,colorTempMax:null,atmosphere:null,
    accepted,synthetic:false});
  }
 }
 return out;
}
function parsePageParams(q:Record<string,any>,defaultSize:number,maxSize=100){
 const page=Math.max(1,Math.trunc(Number(q.page)||1));
 const pageSize=Math.min(maxSize,Math.max(1,Math.trunc(Number(q.pageSize)||defaultSize)));
 const from=typeof q.from==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(q.from)?q.from:'';
 const to=typeof q.to==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(q.to)?q.to:'';
 const search=String(q.q??q.search??'').trim().toLowerCase();
 return {page,pageSize,from,to,search};
}
function bkkDateOf(iso:string|undefined|null){
 if(!iso)return '';
 if(iso.length>=16&&iso.endsWith('+07:00'))return iso.slice(0,10);
 const ms=Date.parse(iso);
 return Number.isFinite(ms)?new Date(ms+25_200_000).toISOString().slice(0,10):'';
}
async function loadState(db:Db){
 const row=await one(db,'SELECT revision,state FROM kiln_workflow_state WHERE id=1');
 const items=await catalog(db);
 const state:Model=normalizeKilnState({...row.state,items});
 const idx=buildStateIndex(state);
 return {revision:row.revision as number,state,idx};
}
function computeQcKpi(state:Model,idx:ReturnType<typeof buildStateIndex>,candidatesCount:number){
 let draftDocs=0,pendingAllocations=0,pendingRepairs=0,completedRounds=0;
 for(const r of state.rounds)if(r.unloadedAt)completedRounds++;
 for(const d of state.qcDocuments??[]){if(d.entries.some(e=>e.status==='draft'))draftDocs++;}
 for(const q of state.qcs){
  const aPlus=q.counts['A+']??0;
  if(aPlus>0){
   const used=(idx.allocsByQcGrade.get(`${q.id}:A+`)??[]).reduce((n,a)=>n+a.pieces,0);
   if(aPlus-used>0)pendingAllocations++;
  }
  for(const k of ['underfired','touchup'] as const){
   const totalRepair=q.counts[k]??0;
   if(totalRepair>0){
    const used=idx.usedBySource.get(`repair:${q.id}:${k}`)??0;
    if(totalRepair-used>0)pendingRepairs++;
   }
  }
 }
 return {pendingCandidates:candidatesCount,draftDocs,pendingAllocations,pendingRepairs,totalDocs:(state.qcDocuments??[]).length,totalCompletedRounds:completedRounds};
}
async function readLocked(db:Db,options?:{view?:string}){
 const {revision,state,idx}=await loadState(db);
 const isSlim=options?.view==='active';
 const events=isSlim
  ? []
  : await all(db,`SELECT id,revision,actor,recorded_at,payload->'command' command,coalesce(changes,'[]'::jsonb) changes FROM kiln_workflow_events ORDER BY id DESC LIMIT 100`);
 const mesh=await meshState(db);
 const meshAllocated=await one(db,`SELECT coalesce(sum(a.pieces),0)::integer pieces FROM kiln_workflow_allocations a JOIN pressing_orders o ON o.id=a.order_id WHERE o.requires_mesh AND a.destination='order'`);
 const {workers,rule:qcWorkerRule}=await qcWorkersWithRule(db);
 const summary=summarize(state);
 const meshOrders=new Set(mesh.orders.map(o=>o.id));
 const completedWorkflow=mesh.entries.filter(e=>!e.voided_at&&meshOrders.has(e.order_id)).flatMap(e=>e.lines).filter(l=>l.key.startsWith('workflow:')).reduce((n,l)=>n+l.pieces,0);
 summary.orderReady=Math.max(0,summary.orderReady-meshAllocated.pieces)+completedWorkflow;
 const allSources=sources(state,idx);
 const candidates=documentCandidates(state,idx);
 const qcKpi=computeQcKpi(state,idx,candidates.length);
 const orderAllocatedMap=Object.fromEntries(idx.orderAllocatedByKey.entries());
 const catVer=catalogVersion(state.items);
 if(isSlim){
  const cutoffDate=new Date(Date.now()+25_200_000-14*86_400_000).toISOString().slice(0,10);
  const activeRounds=state.rounds.filter(r=>!r.unloadedAt);
  const activeRes=state.reservations.filter(r=>r.status==='reserved');
  const activeResPlanIds=new Set(activeRes.map(r=>r.planId));
  const usedByPlan=new Map<number,number>();
  for(const r of state.reservations)if(r.status!=='cancelled')usedByPlan.set(r.planId,(usedByPlan.get(r.planId)??0)+r.pieces);
  const activePlans=state.plans.filter(p=>!p.cancelled&&(p.date>=cutoffDate||activeResPlanIds.has(p.id)||p.pieces>(usedByPlan.get(p.id)??0)));
  const activeSources=allSources.filter(s=>s.available>0||activeRes.some(r=>r.sourceId===s.sourceId)||activePlans.some(p=>p.sourceId===s.sourceId));
  const neededItemIds=new Set<string>();
  for(const s of activeSources)neededItemIds.add(s.id);
  for(const r of activeRounds)for(const l of r.loads)neededItemIds.add(rootItem(state,l.sourceId,new Set(),idx).id);
  for(const c of candidates)for(const l of c.loads)neededItemIds.add(rootItem(state,l.sourceId,new Set(),idx).id);
  const slimState:Model={
   ...state,
   items:state.items.filter(i=>neededItemIds.has(i.id)),
   plans:activePlans,
   reservations:activeRes,
   rounds:activeRounds,
   qcs:[],
   allocations:[],
   qcDocuments:[],
  };
  return {revision,catalogVersion:catVer,state:slimState,summary,sources:activeSources,copiedItems:[] as Item[],
   qcWorkers:workers,qcWorkerRule,qcCandidates:candidates,qcReports:{} as Record<number,ReturnType<typeof documentReport>>,
   history:[] as any[],qcKpi,orderAllocatedMap};
 }
 return {revision,catalogVersion:catVer,state,summary,sources:allSources,copiedItems:[] as Item[],
  qcWorkers:workers,qcWorkerRule,qcCandidates:candidates,qcReports:Object.fromEntries((state.qcDocuments??[]).map(doc=>[doc.id,documentReport(state,doc,idx)])),
  history:events.map((event:any)=>({...event,changes:Array.isArray(event.changes)?event.changes:[]})),qcKpi,orderAllocatedMap};
}
export function readWorkflow(db:Db,options?:{view?:string}):ReturnType<typeof readLocked>{
 // Read-only MVCC snapshot: never acquire the global write advisory lock for reads.
 return readLocked(db,options);
}
export async function listKilnRounds(db:Db,q:Record<string,any>){
 const {page,pageSize,from,to,search}=parsePageParams(q,15,100);
 const kilnId=q.kilnId&&/^[1-9]\d*$/.test(String(q.kilnId))?Number(q.kilnId):null;
 const {state,idx}=await loadState(db);
 const completed=state.rounds.filter(r=>{
  if(!r.unloadedAt)return false;
  if(kilnId!==null&&r.kilnId!==kilnId)return false;
  const d=bkkDateOf(r.unloadedAt)||bkkDateOf(r.startedAt);
  if(from&&d<from)return false;
  if(to&&d>to)return false;
  if(search){
   const hay=[`เตา ${r.kilnId}`,String(r.id),r.unloadSummary?.note??'',...r.loads.map(l=>{
    const it=idx.itemById.get(l.sourceId)??(l.sourceId.startsWith('repair:')?rootItem(state,l.sourceId,new Set(),idx):undefined);
    return it?`${it.reference} ${it.name} ${it.clay} ${it.color}`:l.sourceId;
   })].join(' ').toLowerCase();
   if(!hay.includes(search))return false;
  }
  return true;
 }).sort((a,b)=>(b.unloadedAt??'').localeCompare(a.unloadedAt??'')||b.id-a.id);
 const total=completed.length;
 const slice=completed.slice((page-1)*pageSize,page*pageSize);
 const itemMeta:Record<string,{reference:string;name:string;clay:string;color:string;rate:number;purpose:string}>={};
 for(const r of slice)for(const l of r.loads){
  if(itemMeta[l.sourceId])continue;
  const it=rootItem(state,l.sourceId,new Set(),idx);
  itemMeta[l.sourceId]={reference:it.reference,name:it.name,clay:it.clay,color:it.color,rate:it.rate,purpose:it.purpose};
 }
 return {items:slice,itemMeta,total,page,pageSize,totalPages:Math.max(1,Math.ceil(total/pageSize))};
}
export async function listKilnEvents(db:Db,q:Record<string,any>){
 const {page,pageSize,from,to,search}=parsePageParams(q,25,100);
 const where:string[]=[];
 const values:unknown[]=[];
 if(from){values.push(`${from}T00:00:00+07:00`);where.push(`recorded_at >= $${values.length}`);}
 if(to){values.push(`${to}T23:59:59.999+07:00`);where.push(`recorded_at <= $${values.length}`);}
 if(search){values.push(`%${search}%`);where.push(`(lower(actor) LIKE $${values.length} OR lower(coalesce(payload->'command'->>'op','')) LIKE $${values.length})`);}
 const whereSql=where.length?`WHERE ${where.join(' AND ')}`:'';
 const countRow=await one(db,`SELECT count(*)::integer AS total FROM kiln_workflow_events ${whereSql}`,values);
 const total=Number(countRow?.total??0);
 const offset=(page-1)*pageSize;
 const rows=await all(db,`SELECT id,revision,actor,recorded_at,payload->'command' AS command,coalesce(changes,'[]'::jsonb) AS changes FROM kiln_workflow_events ${whereSql} ORDER BY id DESC LIMIT $${values.length+1} OFFSET $${values.length+2}`,[...values,pageSize,offset]);
 return {items:rows,total,page,pageSize,totalPages:Math.max(1,Math.ceil(total/pageSize))};
}
export async function listQcDocuments(db:Db,q:Record<string,any>){
 const {page,pageSize,from,to,search}=parsePageParams(q,25,100);
 const kilnFilter=String(q.kiln??'').trim();
 const statusFilter=String(q.status??'').trim();
 const {state,idx}=await loadState(db);
 const kilnNames=new Map(state.kilns.map(k=>[k.id,k.name]));
 const docs=[...(state.qcDocuments??[])].sort((a,b)=>b.id-a.id).filter(doc=>{
  const round=idx.roundById.get(doc.roundId);
  const kName=round?(kilnNames.get(round.kilnId)??`เตา ${round.kilnId}`):'';
  if(kilnFilter&&kName!==kilnFilter)return false;
  const d=bkkDateOf(round?.unloadedAt||doc.createdAt);
  if(from&&d<from)return false;
  if(to&&d>to)return false;
  if(search){
   const hay=[
    doc.number,
    kName,
    ...doc.loads.map(l=>`${l.reference} ${l.name} ${l.clay} ${l.color}`),
    ...doc.entries.flatMap(e=>e.workers.map(w=>`${w.code} ${w.name}`)),
   ].join(' ').toLowerCase();
   if(!hay.includes(search))return false;
  }
  return true;
 });
 // Compute report only when statusFilter requires it or for the final page slice
 let matched:Array<{doc:typeof docs[number];report:ReturnType<typeof documentReport>}>;
 if(statusFilter){
  matched=[];
  for(const doc of docs){
   const rep=documentReport(state,doc,idx);
   const isDraft=rep.draftPieces>0||doc.entries.some(e=>e.status==='draft');
   const isPending=rep.pending>0;
   const isReady=rep.ready;
   if(statusFilter==='draft'&&!isDraft)continue;
   if(statusFilter==='pending'&&!isPending)continue;
   if(statusFilter==='ready'&&!isReady)continue;
   matched.push({doc,report:rep});
  }
  const total=matched.length;
  const pageSlice=matched.slice((page-1)*pageSize,page*pageSize);
  return {
   items:pageSlice.map(x=>x.doc),
   reports:Object.fromEntries(pageSlice.map(x=>[x.doc.id,x.report])),
   total,page,pageSize,totalPages:Math.max(1,Math.ceil(total/pageSize)),
  };
 }
 const total=docs.length;
 const slice=docs.slice((page-1)*pageSize,page*pageSize);
 const reports=Object.fromEntries(slice.map(doc=>[doc.id,documentReport(state,doc,idx)]));
 return {items:slice,reports,total,page,pageSize,totalPages:Math.max(1,Math.ceil(total/pageSize))};
}
export async function getQcDocumentDetail(db:Db,docId:number){
 const {state,idx}=await loadState(db);
 const doc=(state.qcDocuments??[]).find(d=>d.id===docId);
 if(!doc)fail('ไม่พบใบ QC',404);
 return {document:doc,report:documentReport(state,doc,idx)};
}
export async function listQcAllocations(db:Db,q:Record<string,any>){
 const {page,pageSize,search}=parsePageParams(q,20,100);
 const onlyPending=String(q.onlyPending??'true')!=='false';
 const {state,idx}=await loadState(db);
 const kilnNames=new Map(state.kilns.map(k=>[k.id,k.name]));
 const rows=[];
 for(let i=state.qcs.length-1;i>=0;i--){
  const qc=state.qcs[i];
  const aPlus=qc.counts['A+']??0;
  if(aPlus<=0)continue;
  const allocs=idx.allocsByQcGrade.get(`${qc.id}:A+`)??[];
  const used=allocs.reduce((n,a)=>n+a.pieces,0);
  const remaining=Math.max(0,aPlus-used);
  if(onlyPending&&remaining<=0)continue;
  const load=idx.loadById.get(qc.loadId);
  if(!load)continue;
  const item=rootItem(state,load.sourceId,new Set(),idx);
  const round=state.rounds.find(r=>r.loads.some(l=>l.id===load.id));
  const kilnName=round?(kilnNames.get(round.kilnId)??`เตา ${round.kilnId}`):'';
  if(search){
   const hay=`${item.reference} ${item.name} ${item.clay} ${item.color} ${kilnName} #${qc.id}`.toLowerCase();
   if(!hay.includes(search))continue;
  }
  rows.push({
   qc,load,item,roundId:round?.id??null,kiln:kilnName,rail:round?.rail??null,
   allocations:allocs,allocated:used,remaining,
   orderAllocated:idx.orderAllocatedByKey.get(item.orderKey)??0,
  });
 }
 const total=rows.length;
 const slice=rows.slice((page-1)*pageSize,page*pageSize);
 return {
  items:slice,
  stockGrades:state.stockGrades,
  orderAllocatedMap:Object.fromEntries(idx.orderAllocatedByKey.entries()),
  total,page,pageSize,totalPages:Math.max(1,Math.ceil(total/pageSize)),
 };
}
export async function listKilnRepairs(db:Db,q:Record<string,any>){
 const {page,pageSize,search}=parsePageParams(q,20,100);
 const onlyPending=String(q.onlyPending??'true')!=='false';
 const {state,idx}=await loadState(db);
 const allSources=sources(state,idx);
 const repairSources=allSources.filter(s=>s.sourceId.startsWith('repair:')).reverse();
 const rows=[];
 for(const src of repairSources){
  const match=/^repair:(\d+):(underfired|touchup)$/.exec(src.sourceId);
  if(!match)continue;
  const qcId=Number(match[1]);
  const kind=match[2] as 'underfired'|'touchup';
  const qc=idx.qcById.get(qcId);
  const totalPieces=qc?.counts[kind]??0;
  const readyPieces=src.sourceReady;
  const usedPieces=src.sourceUsed;
  const waitingPrepare=Math.max(0,totalPieces-readyPieces);
  const waitingFire=Math.max(0,readyPieces-usedPieces);
  if(onlyPending&&waitingPrepare<=0&&waitingFire<=0)continue;
  if(search){
   const hay=`${src.reference} ${src.name} ${src.clay} ${src.color} ${kind==='underfired'?'ไม่สุก':'แต้ม'}`.toLowerCase();
   if(!hay.includes(search))continue;
  }
  rows.push({source:src,qcId,kind,qcAt:qc?.at??'',totalPieces,readyPieces,usedPieces,waitingPrepare,waitingFire});
 }
 const total=rows.length;
 const slice=rows.slice((page-1)*pageSize,page*pageSize);
 return {items:slice,total,page,pageSize,totalPages:Math.max(1,Math.ceil(total/pageSize))};
}
export async function readRoundImage(db:Db,imageId:number):Promise<Buffer>{
 const row=await one(db,'SELECT bytes FROM kiln_round_images WHERE id=$1',[imageId]);
 if(!row)fail('ไม่พบรูปภาพหลังเผา',404);
 return row.bytes;
}
function origins(rows:Debit[]){return Object.fromEntries(rows.map(d=>[`${d.reservation_id}:${key(d)}`,d.pieces]));}

async function debitSources(db:Db,state:Model){
 const available=await listSources(db),previous=await all(db,'SELECT * FROM kiln_workflow_debits ORDER BY id') as Debit[];
 const wanted=state.reservations.filter(r=>r.status!=='cancelled'&&!r.sourceId.startsWith('repair:'));
 const remaining=new Map(available.map(s=>[key(s),Number(s.waiting_pieces)]));
 const next:Debit[]=[];
 // Keep existing physical origins; decreases release only this reservation's pieces.
 for(const old of previous){
  const reservation=wanted.find(r=>r.id===old.reservation_id);
  const retained=next.filter(d=>d.reservation_id===old.reservation_id).reduce((n,d)=>n+d.pieces,0);
  const keep=reservation?Math.max(0,Math.min(old.pieces,reservation.pieces-retained)):0;
  remaining.set(key(old),(remaining.get(key(old))??0)+old.pieces-keep);
  if(keep)next.push({...old,pieces:keep,status:reservation!.status});
 }
 for(const reservation of wanted){
  const item=state.items.find(i=>i.id===reservation.sourceId) as LiveItem|undefined;
  if(!item)fail('ไม่พบต้นทางจริงของรายการเตรียม',409);
  const isBisque=reservation.sourceId.startsWith('bisque:');
  let needed=reservation.pieces-next.filter(d=>d.reservation_id===reservation.id).reduce((n,d)=>n+d.pieces,0);
  const candidates=available
   .filter(s=>s.order_id===item.orderId&&(isBisque?s.source_stage==='bisque':s.source_stage!=='bisque'))
   .sort((a,b)=>a.ready_on.localeCompare(b.ready_on)||(a.issue_id??0)-(b.issue_id??0)||(a.batch_id??0)-(b.batch_id??0));
  for(const source of candidates){
   const take=Math.min(needed,remaining.get(key(source))??0);if(take<=0)continue;
   const old=next.find(d=>d.reservation_id===reservation.id&&key(d)===key(source));
   if(old)old.pieces+=take;else next.push({reservation_id:reservation.id,source_id:item.id,issue_id:source.issue_id,batch_id:source.batch_id,pieces:take,status:reservation.status});
   remaining.set(key(source),(remaining.get(key(source))??0)-take);needed-=take;if(!needed)break;
  }
  if(needed>0)fail('ยอดของพร้อมจริงไม่พอหรือถูกใช้แล้ว กรุณาโหลดล่าสุด',409);
 }
 if([...remaining.values()].some(n=>n<0))fail('ยอดต้นทางจริงต่ำกว่าของที่กันหรือเข้าเผาแล้ว',409);
 for(const round of state.rounds)for(const load of round.loads.filter(l=>!l.sourceId.startsWith('repair:'))){
  for(const debit of next.filter(d=>d.reservation_id===load.reservationId)){
   const source=available.find(s=>key(s)===key(debit));
   if(!source||source.ready_on>day(round.startedAt))fail('วันเข้าเผาก่อนงานต้นทางจริงพร้อม',409);
  }
 }
 await db.query('DELETE FROM kiln_workflow_debits');
 for(const debit of next)await db.query(`INSERT INTO kiln_workflow_debits(reservation_id,source_id,issue_id,batch_id,pieces,status) VALUES($1,$2,$3,$4,$5,$6)`,[debit.reservation_id,debit.source_id,debit.issue_id,debit.batch_id,debit.pieces,debit.status]);
 return {before:origins(previous),after:origins(next)};
}
async function projectAllocations(db:Db,state:Model,actor:Recorder){
 const previous=await all(db,'SELECT id,recorded_by FROM kiln_workflow_allocations');
 await db.query('DELETE FROM kiln_workflow_allocations');
 for(const a of state.allocations.filter(a=>a.pieces>0)){
  const qc=state.qcs.find(q=>q.id===a.qcId)!;
  const item=rootItem(state,loadById(state,qc.loadId).sourceId) as LiveItem;
  await db.query(`INSERT INTO kiln_workflow_allocations(id,qc_id,order_id,type_id,clay,color_id,color_name,grade,destination,pieces,recorded_at,recorded_by)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,[a.id,a.qcId,item.orderId,item.typeId,item.clay,item.colorId,item.color||null,a.grade,a.destination,a.pieces,a.at,previous.find(v=>v.id===a.id)?.recorded_by??actor.id]);
 }
}
export async function saveWorkflow(db:Db,body:any,actor:Recorder){
 const requestId=text(body.request_id,'รหัสคำขอ',true,100),c=body.command as Command;
 if(!c||typeof c!=='object'||Array.isArray(c)||['demo','import'].includes(c.op))fail('ไม่รองรับข้อมูลทดลองในระบบใช้งานจริง');
 if(c.ready!==undefined||c.rate!==undefined)fail('ยอดและอัตราต้นทางจริงต้องแก้ที่ทะเบียนหรือส่วนงานต้นทาง');
 if(!Number.isInteger(body.revision)||body.revision<0)fail('ฉบับข้อมูลไม่ถูกต้อง');
 const sanitizedCommand=sanitizeCommandForAudit(c);
 const payload={revision:body.revision,catalog_version:body.catalog_version,command:sanitizedCommand};
 const existing=await one(db,'SELECT payload=$2::jsonb matches FROM kiln_workflow_events WHERE request_id=$1',[requestId,JSON.stringify(payload)]);
 if(existing){if(!existing.matches)fail('รหัสคำขอถูกใช้กับข้อมูลอื่นแล้ว',409);return {...await readLocked(db),replayed:true};}
 const row=await one(db,'SELECT revision,state FROM kiln_workflow_state WHERE id=1 FOR UPDATE');
 if(row.revision!==body.revision)fail('มีผู้อื่นแก้ข้อมูลแล้ว กรุณาโหลดล่าสุด',409);
 const before:Model=normalizeKilnState({...row.state,items:await catalog(db)});
 if(body.catalog_version!==catalogVersion(before.items))fail('ข้อมูลต้นทางหรือทะเบียนเปลี่ยนแล้ว กรุณาโหลดล่าสุด',409);
 if(c.op==='start'){
  const legacy=await all(db,`SELECT kiln FROM firing_rounds r WHERE finished_on IS NULL AND EXISTS(SELECT 1 FROM firing_loads l WHERE l.round_id=r.id AND l.pieces>0)`);
  if(legacy.some(r=>{const id=/^(?:เตา\s*)?(\d+)(?:\/\d+)?$/.exec(r.kiln.trim())?.[1];return !id||Number(id)===c.kilnId;}))
   fail('ยังมีรอบเผางานเดิมใช้เตานี้อยู่ กรุณาตรวจงานเดิมก่อน',409);
 }
 if(c.op==='qc'){
  if(!historicalQcGroup(before,c.loadId))fail('กรุณาบันทึกผลคัดผ่านใบ QC ของงานนี้',409);
  if((c.counts?.['A-']??0)!==0||(c.counts?.B??0)!==0)fail('ยกเลิก A- และ B สำหรับผลคัดใหม่แล้ว');
 }
 if(c.op==='policy'&&(!Array.isArray(c.accepted)||!Array.isArray(c.stockGrades)))fail('รายการเกรดไม่ถูกต้อง');
 if(c.op==='policy'&&[...c.accepted,...c.stockGrades].some(g=>g!=='A+'))fail('นโยบายใหม่เลือกได้เฉพาะเกรด A+');
 const effective=c.op==='policy'?{...c,accepted:[...c.accepted,...(before.items.find(i=>i.id===c.sourceId)?.accepted??[]).filter(g=>g!=='A+')],stockGrades:[...c.stockGrades,...before.stockGrades.filter(g=>g!=='A+')]}:c;
 if(c.op==='correct')for(const patch of c.qcs??[]){
  const old=before.qcs.find(q=>q.id===patch.id);
  if(old&&(['A-','B'] as const).some(g=>(old.counts[g]??0)===0&&(patch.counts?.[g]??0)>0))fail('ยกเลิกการเพิ่มเกรด A- และ B ในผลคัดแล้ว');
 }
 const owned=(before.qcDocuments??[]).flatMap(d=>d.entries.flatMap(e=>e.lines.map(l=>l.qcId))).filter(id=>id!==undefined);
 const changesDocumentLoad=(before.qcDocuments??[]).some(d=>d.loads.some(l=>l.id===c.loadId));
 if(c.op==='correct'&&(changesDocumentLoad||(c.qcs??[]).some((q:any)=>owned.includes(q.id)))){
  text(c.reason,'เหตุผลแก้ไข',true,1000);
  if((c.qcs??[]).some((q:any)=>owned.includes(q.id)&&((q.counts?.['A-']??0)!==0||(q.counts?.B??0)!==0)))fail('ผลคัดในใบ QC ใช้ A- หรือ B ไม่ได้');
 }
 const now=new Date().toISOString();
 let rawImages:{data:unknown;contentType:unknown}[]=[];
 if(c.op==='unload-summary'&&c.images!==undefined){
  if(!Array.isArray(c.images))fail('รายการรูปภาพหลังเผาไม่ถูกต้อง');
  if(c.images.length>3)fail('แนบรูปภาพหลังเผาได้สูงสุด 3 รูป');
  rawImages=c.images;
 }
 const commandForTransition=c.op==='unload-summary'?{...effective,images:undefined}:effective;
 let qcWorkerList:QcWorker[]=[];
 if(c.op.startsWith('qc-')){
  const qcDoc=(before.qcDocuments??[]).find(d=>d.id===c.documentId);
  const previousEntry=qcDoc?.entries.find(e=>e.id===c.entryId);
  if(c.op==='qc-draft-save'||c.op==='qc-document-correct'){
   const requestedIds=Array.isArray(c.workerIds)?c.workerIds.filter((id:unknown):id is number=>typeof id==='number'&&Number.isSafeInteger(id)):[];
   if(requestedIds.length>0){
    const prevIds=previousEntry?previousEntry.workers.map(w=>w.id):[];
    await validateEmployeesForSlot(db,'qc.sorter',requestedIds,'ผู้คัดจริง',{allowExistingIds:prevIds});
   }
  }else if(c.op==='qc-draft-confirm'&&previousEntry){
   const prevIds=previousEntry.workers.map(w=>w.id);
   if(prevIds.length>0){
    await validateEmployeesForSlot(db,'qc.sorter',prevIds,'ผู้คัดจริง');
   }
  }
  qcWorkerList=(await qcWorkersWithRule(db)).workers;
 }
 let state=c.op.startsWith('qc-')
  ?transitionDocument(before,c,{now,actor:actor.username,workers:qcWorkerList})
  :transition(before,commandForTransition,{actor:actor.username,now,imageIds:[]});
 if(c.op==='unload-summary'&&rawImages.length>0){
  const round=state.rounds.find(r=>r.id===c.roundId)!;
  const imageIds:number[]=[];
  for(let i=0;i<rawImages.length;i++){
   const encoded=await encodeImage(rawImages[i]?.data,rawImages[i]?.contentType);
   const inserted=await one(db,'INSERT INTO kiln_round_images(round_id,position,bytes) VALUES($1,$2,$3) RETURNING id',[round.id,i+1,encoded]);
   imageIds.push(inserted.id);
  }
  round.unloadSummary!.imageIds=imageIds;
 }
 const current=state.items.find(i=>i.id===c.sourceId) as LiveItem|undefined;
 if(c.op==='settings'){
  if(!current)fail('ไม่พบต้นทางจริง');
  if(c.clayRange)await setRange(db,{clay:current.clay,minimum:c.clayRange[0],maximum:c.clayRange[1]},actor);
  if(c.colorRange){if(!current.colorId)fail('งานนี้ไม่มีสีเคลือบ');await setRange(db,{color_id:current.colorId,minimum:c.colorRange[0],maximum:c.colorRange[1]},actor);}
  if(c.shapeRange)await db.query('INSERT INTO firing_shape_ranges VALUES($1,$2,$3) ON CONFLICT(type_id) DO UPDATE SET minimum=$2,maximum=$3',[current.typeId,...c.shapeRange]);
 }
 if(c.op==='policy')await db.query('INSERT INTO kiln_order_grade_policies VALUES($1,$2) ON CONFLICT(order_id) DO UPDATE SET accepted=$2',[current!.orderId,JSON.stringify(effective.accepted)]);
 if(c.op==='unload-summary'){
  const unloadedRound=state.rounds.find(r=>r.id===c.roundId);
  const bisqueResults=unloadedRound?.unloadSummary?.bisqueResults??[];
  for(const res of bisqueResults){
   const load=unloadedRound!.loads.find(l=>l.id===res.loadId);
   if(!load||!load.sourceId.startsWith('bisque:'))continue;
   const item=before.items.find(i=>i.id===load.sourceId) as LiveItem|undefined;
   if(!item)fail('ไม่พบข้อมูลต้นทางของงานเผาบรีส',409);
   await db.query(
    `INSERT INTO kiln_bisque_outputs(round_id,load_id,order_id,type_id,clay,pieces_per_sqm,loaded_pieces,good_pieces,waste_pieces,unloaded_at,recorded_by)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT(load_id) DO NOTHING`,
    [unloadedRound!.id,load.id,item.orderId,item.typeId,item.clay,item.rate>0?item.rate:null,load.pieces,res.goodPieces,res.wastePieces,unloadedRound!.unloadedAt,actor.id],
   );
  }
 }
 // Re-read settings shared by clay, color and tile type before final validation.
 state.items=await catalog(db);
 state=transition(state,{op:'correct'});
 state=synchronizeDocuments(before,state);
 if(c.op==='correct')for(const doc of state.qcDocuments??[]){
  if(doc.version!==before.qcDocuments?.find(d=>d.id===doc.id)?.version)doc.corrections.push({at:now,actor:actor.username,reason:text(c.reason,'เหตุผลแก้ไข',true,1000)});
 }
 const used=new Set(state.plans.map(p=>p.sourceId));if(current)used.add(current.id);
 for(const item of state.items as LiveItem[])if(used.has(item.id))await db.query('INSERT INTO kiln_workflow_sources VALUES($1,$2,$3) ON CONFLICT(source_id) DO NOTHING',[item.id,item.orderId,item.typeId]);
 const input=await debitSources(db,state);
 await projectAllocations(db,state,actor);
 await assertFinishedStockNonNegative(db);
 await assertMeshSources(db);
 await assertShippingOrderBalances(db);
 if(await one(db,`SELECT 1 FROM finished_stock_receipts r WHERE r.voided_at IS NULL AND EXISTS (
  SELECT 1 FROM firing_qc_loads x JOIN firing_loads l ON l.id=x.load_id JOIN finishing_order_balances b ON b.id=l.order_id
  WHERE x.qc_id=r.qc_id AND b.missing_pieces>0) LIMIT 1`))fail('ต้องปรับรายการรับสต็อกเดิมก่อนลดจำนวนที่กันให้ออเดอร์',409);
 const eventChanges=differences({...before,inputOrigins:input.before},{...state,inputOrigins:input.after});
 await db.query('UPDATE kiln_workflow_state SET revision=revision+1,state=$1 WHERE id=1',[JSON.stringify(state)]);
 await db.query(`INSERT INTO kiln_workflow_events(request_id,payload,revision,actor,before_state,after_state,changes) VALUES($1,$2,$3,$4,'{}'::jsonb,'{}'::jsonb,$5)`,[requestId,JSON.stringify(payload),row.revision+1,actor.username,JSON.stringify(eventChanges)]);
 await audit(db,actor.username,'งานเตา '+c.op,String(row.revision+1));
 return {...await readLocked(db,body.view==='active'?{view:'active'}:undefined),replayed:false};
}
