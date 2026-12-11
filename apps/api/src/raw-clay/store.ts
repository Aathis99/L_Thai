import {createHash} from 'node:crypto';
import {all,one,audit,type Db} from '../database.js';
import {fail,text} from '../auth.js';
import {encodeImage} from './images.js';
import {replay,validateData,calculateLedger,compareLedgerPosition,kg,pileKey,type Allocation,type Data,type Document,type Kind,type Movement,type Stock} from './model.js';
import {belongsTo,normalizeName,readLedger,supplierFamily,type LedgerSnapshot} from './supplier-ledger.js';
import {findActiveMillingBatchForRawIssue,findActiveMillingLinksByRawIssueIds} from './milling-store.js';
import {listSelectableEmployeesBySlots,validateEmployeeForSlot} from '../employee-selection/service.js';

export async function detail(db:Db,id:number){
 const snapshot=await readLedger(db);
 const doc=snapshot.documents.find(d=>d.id===id);
 if(!doc)fail('ไม่พบเอกสาร',404);
 const history=await all(db,'SELECT version,document,actor,at,reason,movements FROM raw_clay_revisions WHERE document_id=$1 AND id<=$2 ORDER BY version',[id,snapshot.historyWatermark]);
 const createdBy=doc.createdBy??history[0]?.actor??doc.actor;
 const changes=await all(db,`SELECT document_id,version,actor,at,reason,
  (SELECT jsonb_agg(value) FROM jsonb_array_elements(movements) WHERE value->>'documentId'=$2) AS relevant
  FROM raw_clay_revisions WHERE movements @> $1::jsonb AND id<=$3 ORDER BY id`,[JSON.stringify([{documentId:id}]),String(id),snapshot.historyWatermark]);
 const opening=doc.data.openingAllocations?await one(db,'SELECT actor,at,revision,source_hash AS "sourceHash" FROM raw_clay_opening_allocations WHERE document_id=$1 AND revision<=$2',[id,snapshot.revision]):null;
 type Cause={sourceDocumentId:number;version:number;actor:string;at:Date;reason:string;sourceKind?:'opening-allocation';revision?:number};
 const movementHistory:(Cause&{movement:Movement})[]=[];
 let previous=new Map<number|null,string>();
 function recordChanges(cause:Cause,movements:Movement[]){
  const current=new Map<number|null,string>();
  for(const raw of movements){
   const m={...raw,supplierId:raw.supplierId??null};
   const amounts=JSON.stringify([m.clayTypeId,m.clayColorId,m.beforeKg,m.deltaKg,m.afterKg]);
   current.set(m.supplierId,amounts);
   if(previous.get(m.supplierId)!==amounts)movementHistory.push({...cause,movement:m});
  }
  previous=current;
 }
 let recordedOpening=false;
 function recordOpening(){
  if(!opening||recordedOpening)return;
  // Allocation validates every document's combined delta. With no other unsourced
  // movements the accepted opening count begins at zero for each allocated pile.
  const movements:Movement[]=doc!.data.openingAllocations.map((a:Allocation)=>({documentId:id,clayTypeId:doc!.data.clayTypeId,
   clayColorId:doc!.data.clayColorId??null,supplierId:a.supplierId,beforeKg:'0.000',deltaKg:a.countedKg,afterKg:a.countedKg}));
  const original=history.filter(h=>!h.document.data.openingAllocations).at(-1);
  recordChanges({sourceDocumentId:id,version:original?.version??1,actor:opening.actor,at:opening.at,reason:'จัดสรรยอดตั้งต้น',
   sourceKind:'opening-allocation',revision:opening.revision},movements);
  recordedOpening=true;
 }
 for(const h of changes){
  if(h.relevant.some((m:Movement)=>m.supplierId!=null))recordOpening();
  recordChanges({sourceDocumentId:h.document_id,version:h.version,actor:h.actor,at:h.at,reason:h.reason},h.relevant);
 }
 recordOpening();
 const currentMovements=calculateLedger(snapshot.documents,snapshot.merges).movements.filter(m=>m.documentId===id);
 const millingLink=doc.kind==='issue'&&doc.status==='confirmed'?await findActiveMillingBatchForRawIssue(db,id):null;
 return {revision:snapshot.revision,document:{...doc,createdBy,millingLink},history:history.map(h=>({...h,document:{...h.document,createdBy},movements:h.movements.map((m:Movement)=>({supplierId:null,...(m as object)}))})),
  currentMovement:currentMovements.length===1?currentMovements[0]:null,currentMovements,movementHistory,openingAllocation:opening};
}
export async function duplicates(db:Db,q:Record<string,any>){
 const normalize=(v:unknown)=>normalizeName(String(v??''));
 const bill=normalize(q.billNumber),day=String(q.documentDate??''),plate=normalize(q.plate);
 if(!bill||!day||!plate||(!q.supplierId&&!q.supplier))return {documents:[]};
 const snapshot=await readLedger(db,day);
 const aliases=new Map(snapshot.aliases.map(a=>[a.key,a.supplierId]));
 const seller=q.supplierId?Number(q.supplierId):aliases.get(normalize(q.supplier));
 if(q.supplierId&&!snapshot.suppliers.some(s=>s.id===seller))return {documents:[]};
 const target=seller&&supplierFamily(seller,snapshot.merges);
 const matches=snapshot.documents.filter(d=>{
  if(d.kind!=='receipt'||d.status==='cancelled'||d.id===Number(q.ownId))return false;
  const origin=d.data.supplierId??aliases.get(normalize(d.data.supplier));
  const same=target?origin&&supplierFamily(origin,snapshot.merges)===target:normalize(q.supplier)===normalize(d.data.supplier);
  return same&&normalize(d.data.billNumber)===bill&&d.data.documentDate===day&&normalize(d.data.plateOut||d.data.plateIn)===plate;
 }).reverse().slice(0,100);
 const legacyIds=matches.filter(d=>!d.createdBy).map(d=>d.id);
 const creators=legacyIds.length?await all(db,'SELECT DISTINCT ON(document_id) document_id,actor FROM raw_clay_revisions WHERE document_id=ANY($1) ORDER BY document_id,version',[legacyIds]):[];
 return {documents:matches.map(d=>({...d,createdBy:d.createdBy??creators.find(r=>r.document_id===d.id)?.actor??d.actor}))};
}
export async function state(db:Db,q:Record<string,any>){
 const snapshot=await readLedger(db);
 const docs=snapshot.documents;
 const page=Math.max(1,Math.trunc(Number(q.page)||1));
 const pageSize=Math.min(100,Math.max(1,Math.trunc(Number(q.pageSize)||25)));
 for(const field of ['from','to'])if(q[field]&&!/^\d{4}-\d{2}-\d{2}$/.test(q[field]))fail('ช่วงวันที่ไม่ถูกต้อง');
 const search=String(q.search||'').toLowerCase(),supplierId=Number(q.supplierId);
 if(q.supplierId&&(!Number.isSafeInteger(supplierId)||supplierId<=0))fail('รหัสผู้ขายไม่ถูกต้อง');
 const bkkDay=(at:string)=>at&&at.endsWith('+07:00')?at.slice(0,10):new Date(Date.parse(at||'1970-01-01')+25_200_000).toISOString().slice(0,10);
 const mergesAtEnd=q.to?snapshot.merges.filter(m=>bkkDay(m.occurredAt)<=q.to):snapshot.merges;
 const allEmployeeCodes=search?await all(db,`SELECT id,code,concat_ws(' ',nullif(prefix,''),first_name,nullif(last_name,'')) AS name FROM employees`):[];
 const empSearchById=new Map<number,string>(allEmployeeCodes.map((e:any)=>[Number(e.id),`${String(e.code||'')} ${String(e.name||'')}`.toLowerCase()]));
 const filtered=docs.filter(d=>{
  if(q.kind&&d.kind!==q.kind)return false;
  if(q.status&&d.status!==q.status)return false;
  if(q.clayTypeId&&d.data.clayTypeId!==Number(q.clayTypeId))return false;
  if(supplierId&&!belongsTo(d,supplierId,mergesAtEnd))return false;
  if(search){
   const empHay=d.data.employeeId!=null?(empSearchById.get(Number(d.data.employeeId))??''):'';
   if(!JSON.stringify(d.data).toLowerCase().includes(search)&&!d.number.toLowerCase().includes(search)&&!empHay.includes(search))return false;
  }
  if(q.from&&String(d.data.occurredAt||'').slice(0,10)<q.from)return false;
  if(q.to&&String(d.data.occurredAt||'').slice(0,10)>q.to)return false;
  return true;
 }).reverse();
 let draftCount=0,confirmedCount=0,cancelledCount=0;
 for(const d of filtered){if(d.status==='draft')draftCount++;else if(d.status==='confirmed')confirmedCount++;else if(d.status==='cancelled')cancelledCount++;}
 const stockFilter=(s:{supplierId:number|null;clayTypeId:number})=>(!supplierId||s.supplierId===supplierId)&&(!q.clayTypeId||s.clayTypeId===Number(q.clayTypeId));
 const fullStock=replay(docs,undefined,undefined,snapshot.merges).filter(stockFilter);
 const periodSummary=(!q.from&&!q.to)?fullStock:replay(docs,q.from,q.to,snapshot.merges).filter(stockFilter);
 const pageDocs=filtered.slice((page-1)*pageSize,page*pageSize);
 const issueIdsOnPage=pageDocs.filter(d=>d.kind==='issue'&&d.status==='confirmed').map(d=>d.id);
 const [clay_types,clay_colors,employees,selectable,millingLinks]=await Promise.all([
  all(db,'SELECT id,code,name,active FROM clay_types ORDER BY id'),
  all(db,'SELECT id,code,name,active FROM clay_colors ORDER BY id'),
  all(db,`SELECT e.id,e.code,concat_ws(' ',nullif(e.prefix,''),e.first_name,nullif(e.last_name,'')) name,e.department,coalesce(p.name,'') position_name,e.active FROM employees e LEFT JOIN positions p ON p.id=e.position_id WHERE e.archived=0 ORDER BY e.code`),
  listSelectableEmployeesBySlots(db,['raw_clay.receipt','raw_clay.issue','raw_clay.adjustment']),
  findActiveMillingLinksByRawIssueIds(db,issueIdsOnPage),
 ]);
 const documents=pageDocs.map(d=>d.kind==='issue'&&d.status==='confirmed'?{...d,millingLink:millingLinks.get(d.id)??null}:d);
 return {revision:snapshot.revision,suppliers:snapshot.suppliers,documents,total:filtered.length,page,pageSize,totalPages:Math.max(1,Math.ceil(filtered.length/pageSize)),
  counts:{total:filtered.length,draft:draftCount,confirmed:confirmedCount,cancelled:cancelledCount},
  stock:fullStock,summary:periodSummary,clay_types,clay_colors,employees,
  selectableEmployees:{
   receipt:selectable.bySlot['raw_clay.receipt'],
   issue:selectable.bySlot['raw_clay.issue'],
   adjustment:selectable.bySlot['raw_clay.adjustment'],
  },
  slotRules:{
   receipt:selectable.rules['raw_clay.receipt'],
   issue:selectable.rules['raw_clay.issue'],
   adjustment:selectable.rules['raw_clay.adjustment'],
  }};
}
async function prepareDocumentData(db:Db,snapshot:LedgerSnapshot,mode:string,kind:Kind,old:Document|undefined,proposed:Data|undefined):Promise<Data>{
 if(mode==='cancel')return {...old!.data};
 const input={...(proposed??old?.data??{})};
 if(kind==='adjustment')input.occurredAt=old?.status==='confirmed'?old.data.occurredAt:new Date().toLocaleString('sv-SE',{timeZone:'Asia/Bangkok'}).replace(' ','T').slice(0,16)+':00+07:00';
 const retainingLegacy=mode==='correct'&&old?.status==='confirmed'&&!old.data.supplierId;
 const data=validateData(kind,input,mode==='confirm'||mode==='correct',retainingLegacy);
 const split=old?.data.openingAllocations;
 if(retainingLegacy&&data.supplierId==null){
  if(old?.data.supplierId!==undefined)data.supplierId=old.data.supplierId;
  else delete data.supplierId;
  if(old?.data.supplier!==undefined)data.supplier=old.data.supplier;
  else delete data.supplier;
 }
 if(split){
  if(data.supplierId!=null||data.clayTypeId!==old!.data.clayTypeId||data.clayColorId!==(old!.data.clayColorId??null)||kg(data.countedKg)!==kg(old!.data.countedKg))
   fail('การแก้ไขต้องรักษาประเภทดินและยอดจัดสรรตั้งต้นของทุกผู้ขาย',409);
  data.openingAllocations=split;
 }else if(data.supplierId!==undefined&&data.supplierId!==null){
  const seller=snapshot.suppliers.find(s=>s.id===data.supplierId);
  if(!seller)fail('กรุณาเลือกผู้ขายจากทะเบียน');
  const keepSnapshot=mode==='correct'&&old?.data.supplierId===seller.id;
  if(seller.mergedInto){
   const merge=snapshot.merges.find(m=>m.sourceId===seller.id)!;
   const historical=mode==='correct'&&old?.status==='confirmed'&&
    compareLedgerPosition(data.occurredAt,old.sequence??old.id,merge.occurredAt,merge.sequence)<0;
   if(!historical)fail('รายการใหม่หรือรายการหลังการรวมต้องเลือกผู้ขายหลัก',409);
  }else if(kind==='receipt'&&!seller.accepting&&!keepSnapshot)fail('ผู้ขายนี้ไม่เปิดรับรายการนี้',409);
  data.supplier=keepSnapshot?old!.data.supplier:seller.name;
 }else if(!retainingLegacy&&(mode==='confirm'||mode==='correct'||data.supplier)){
  fail('กรุณาเลือกผู้ขายจากทะเบียน');
 }

 if(mode==='confirm'||mode==='correct'){
  const clay=await one(db,'SELECT * FROM clay_types WHERE id=$1',[data.clayTypeId]);if(!clay||(!clay.active&&old?.data.clayTypeId!==data.clayTypeId))fail('ประเภทดินไม่พร้อมใช้งาน');
  if(clay.code==='COLORED'){const color=await one(db,'SELECT * FROM clay_colors WHERE id=$1',[data.clayColorId]);if(!color||(!color.active&&old?.data.clayColorId!==data.clayColorId))fail('กรุณาเลือกสีดินที่ใช้งาน');data.clayColorName=old?.status==='confirmed'&&old.data.clayTypeId===data.clayTypeId&&old.data.clayColorId===data.clayColorId?old.data.clayColorName:color.name;}else if(data.clayColorId)fail('ดินประเภทนี้ไม่ใช้สีดิน');
  const slotKey=kind==='receipt'?'raw_clay.receipt':kind==='issue'?'raw_clay.issue':'raw_clay.adjustment';
  const empLabel=kind==='receipt'?'ผู้รับดินจริง':kind==='issue'?'ผู้เบิกเข้าโม่':'ผู้ตรวจนับจริง';
  const emp=await validateEmployeeForSlot(db,slotKey,data.employeeId,empLabel,{allowExistingId:old?.status==='confirmed'?old.data.employeeId:null,required:true});
  data.employeeName=old?.status==='confirmed'&&old.data.employeeId===data.employeeId?old.data.employeeName:emp!.name;data.clayTypeName=old?.status==='confirmed'&&old.data.clayTypeId===data.clayTypeId?old.data.clayTypeName:clay.name;
 }
 return data;
}

export async function correctionPreview(db:Db,body:any,requireAdjustment:()=>void){
 if(!body||!Number.isSafeInteger(body.revision)||body.revision<0||!Number.isSafeInteger(body.id)||body.id<=0||
  !body.data||typeof body.data!=='object'||Array.isArray(body.data))fail('คำขอไม่ถูกต้อง');
 const snapshot=await readLedger(db);
 const old=snapshot.documents.find(d=>d.id===body.id);
 if(!old)fail('ไม่พบเอกสาร',404);
 if(old.kind==='adjustment')requireAdjustment();
 if(body.revision!==snapshot.revision)fail('ข้อมูลเปลี่ยนแล้ว กรุณาโหลดข้อมูลล่าสุด โดยเก็บค่าที่กรอกไว้',409);
 if(old.status!=='confirmed')fail('สถานะเอกสารเปลี่ยนแล้ว',409);
 if(old.kind==='issue'){
  const linked=await findActiveMillingBatchForRawIssue(db,old.id);
  if(linked)fail(`ใบเบิกเข้าโม่นี้ถูกผูกกับรายการบันทึกผลโม่ ${linked.batchNumber} (${linked.batchStatus==='draft'?'ร่าง':'ยืนยันแล้ว'}) แล้ว กรุณาแก้ไขหรือยกเลิกรายการผลโม่ก่อน`,409);
 }

 const data=await prepareDocumentData(db,snapshot,'correct',old.kind,old,body.data);
 const proposed={...old,data};
 const previous=calculateLedger(snapshot.documents,snapshot.merges);
 const next=calculateLedger(snapshot.documents.filter(d=>d.id!==old.id).concat(proposed),snapshot.merges);
 const before:Stock[]=[],after:Stock[]=[];
 const previousStock=new Map(previous.stock.map(s=>[pileKey(s),s]));
 const nextStock=new Map(next.stock.map(s=>[pileKey(s),s]));
 const emptyStock=({clayTypeId,clayColorId,supplierId}:Stock):Stock=>({
  clayTypeId,clayColorId,supplierId,receivedKg:'0.000',issuedKg:'0.000',
  adjustmentKg:'0.000',balanceKg:'0.000',openingKg:'0.000',
 });
 for(const key of new Set([...previousStock.keys(),...nextStock.keys()])){
  const a=previousStock.get(key),b=nextStock.get(key);
  if(JSON.stringify(a)===JSON.stringify(b))continue;
  before.push(a??emptyStock(b!));
  after.push(b??emptyStock(a!));
 }

 const counts=new Set(snapshot.documents.filter(d=>d.kind==='adjustment').map(d=>d.id));
 const movementKey=(m:Movement)=>m.documentId+':'+pileKey(m);
 const previousMovements=new Map(previous.movements.map(m=>[movementKey(m),JSON.stringify(m)]));
 const movements=next.movements.filter(m=>m.documentId===old.id||
  (counts.has(m.documentId)&&previousMovements.get(movementKey(m))!==JSON.stringify(m)));
 return {revision:snapshot.revision,before,after,movements};
}

function actionPermission(actionName:string,kind:Kind):string{if(actionName==='correct'||actionName==='cancel')return 'raw_clay.correct';if(actionName==='confirm')return 'raw_clay.confirm';return kind==='adjustment'?'raw_clay.adjust':'raw_clay.record';}
export async function action(db:Db,body:any,actor:{id:number;username:string;permissions:string[]}){
 if(!body||!/^[-a-fA-F0-9]{36}$/.test(body.requestId||'')||!['save','confirm','correct','cancel'].includes(body.action)||!body.payload||typeof body.payload!=='object')fail('คำขอไม่ถูกต้อง');
 const fingerprint=createHash('sha256').update(JSON.stringify({revision:body.revision,action:body.action,payload:body.payload})).digest('hex');

 const current=await one(db,'SELECT revision FROM raw_clay_state WHERE id=1 FOR UPDATE');
 const snapshot=await readLedger(db);const p=body.payload;let docs=snapshot.documents;let old:Document|undefined;
 if(p.id!==undefined){if(!Number.isInteger(p.id)||p.id<=0)fail('รหัสเอกสารไม่ถูกต้อง');old=docs.find(d=>d.id===p.id);if(!old)fail('ไม่พบเอกสาร',404);}
 const kind:Kind=old?.kind||p.kind;if(!['receipt','issue','adjustment'].includes(kind))fail('ประเภทเอกสารไม่ถูกต้อง');
 if(!actor.permissions.includes(actionPermission(body.action,kind)))fail('คุณไม่มีสิทธิ์ทำรายการนี้',403);
 if((kind==='adjustment')&&!actor.permissions.includes('raw_clay.adjust'))fail('คุณไม่มีสิทธิ์ปรับยอด',403);
 const prior=await one(db,'SELECT * FROM raw_clay_requests WHERE request_id=$1',[body.requestId]);if(prior){if(prior.actor_id!==actor.id||prior.fingerprint!==fingerprint)fail('รหัสคำขอนี้ใช้กับข้อมูลอื่นแล้ว',409);return prior.response;}
 if(body.revision!==current.revision)fail('ข้อมูลเปลี่ยนแล้ว กรุณาโหลดข้อมูลล่าสุด โดยเก็บค่าที่กรอกไว้',409);
 const mode=body.action;
 if(mode==='confirm'&&(p.data!==undefined||p.images!==undefined)&&!actor.permissions.includes(kind==='adjustment'?'raw_clay.adjust':'raw_clay.record'))fail('คุณไม่มีสิทธิ์แก้ข้อมูลหรือภาพขณะยืนยัน',403);const reason=mode==='correct'||mode==='cancel'?text(p.reason,'เหตุผล',true,2000):'';
 if(mode==='save'&&old&&old.status!=='draft'||mode==='confirm'&&(!old||old.status!=='draft')||mode==='correct'&&old?.status!=='confirmed'||mode==='cancel'&&(!old||old.status==='cancelled'))fail('สถานะเอกสารเปลี่ยนแล้ว',409);
 if(old&&old.kind==='issue'&&(mode==='correct'||mode==='cancel')){
  const linked=await findActiveMillingBatchForRawIssue(db,old.id);
  if(linked)fail(`ใบเบิกเข้าโม่นี้ถูกผูกกับรายการบันทึกผลโม่ ${linked.batchNumber} (${linked.batchStatus==='draft'?'ร่าง':'ยืนยันแล้ว'}) แล้ว กรุณาแก้ไขหรือยกเลิกรายการผลโม่ก่อน`,409);
 }
 const data=await prepareDocumentData(db,snapshot,mode,kind,old,p.data);
 let imageIds=old?.imageIds||[];if(p.images!==undefined){if(!Array.isArray(p.images)||p.images.length>3)fail('แนบภาพได้ไม่เกิน 3 รูป');imageIds=[];}
 if(kind==='receipt'&&(mode==='confirm'||mode==='correct')&&(p.images??imageIds).length<1)fail('ใบรับที่ยืนยันต้องมีภาพ 1–3 รูป');
 if(kind!=='receipt'&&p.images?.length)fail('แนบภาพเฉพาะใบรับดิน');
 const now=new Date().toISOString();const id=old?.id??(await one(db,"INSERT INTO raw_clay_documents(document) VALUES('{}') RETURNING id")).id;
 if(p.images){for(const image of p.images){if(image.id!==undefined){if(!Number.isInteger(image.id)||!await one(db,'SELECT 1 FROM raw_clay_images WHERE id=$1 AND document_id=$2',[image.id,id]))fail('ภาพไม่ใช่ของเอกสารนี้');imageIds.push(image.id);}else{const bytes=await encodeImage(image.data,image.contentType);imageIds.push((await one(db,'INSERT INTO raw_clay_images(document_id,bytes) VALUES($1,$2) RETURNING id',[id,bytes])).id);}}if(new Set(imageIds).size!==imageIds.length)fail('ภาพซ้ำ');}
 const originalCreator=old?.createdBy??(old?(await one(db,'SELECT actor FROM raw_clay_revisions WHERE document_id=$1 ORDER BY version LIMIT 1',[old.id]))?.actor:undefined)??old?.actor??actor.username;
 const doc:Document={id,number:old?.number??`${kind==='receipt'?'RC':kind==='issue'?'RI':'RA'}-${new Date().getFullYear()+543}-${String(id).padStart(6,'0')}`,kind,status:mode==='cancel'?'cancelled':mode==='confirm'||mode==='correct'?'confirmed':'draft',version:(old?.version||0)+1,sequence:old?.sequence??(mode==='confirm'?current.revision+1:null),data,imageIds,createdAt:old?.createdAt||now,updatedAt:now,actor:actor.username,createdBy:originalCreator,...(old?.confirmedBy?{confirmedBy:old.confirmedBy}:mode==='confirm'?{confirmedBy:actor.username}:{})};
 const prevLedger=calculateLedger(snapshot.documents,snapshot.merges);
 const prevByKey=new Map(prevLedger.movements.map(m=>[`${m.documentId}:${pileKey(m)}`,JSON.stringify(m)]));
 docs=docs.filter(d=>d.id!==id).concat(doc);const {movements:allMovements}=calculateLedger(docs,snapshot.merges);
 const changedMovements=allMovements.filter(m=>m.documentId===id||prevByKey.get(`${m.documentId}:${pileKey(m)}`)!==JSON.stringify(m));
 await db.query('UPDATE raw_clay_documents SET document=$2 WHERE id=$1',[id,JSON.stringify(doc)]);
 await db.query('INSERT INTO raw_clay_revisions(document_id,version,document,actor,reason,movements) VALUES($1,$2,$3,$4,$5,$6)',[id,doc.version,JSON.stringify(doc),actor.username,reason||data.reason||'',JSON.stringify(changedMovements)]);
 await db.query('UPDATE raw_clay_state SET revision=revision+1 WHERE id=1');const response={revision:current.revision+1,document:doc};
 await db.query('INSERT INTO raw_clay_requests(request_id,actor_id,fingerprint,response) VALUES($1,$2,$3,$4)',[body.requestId,actor.id,fingerprint,JSON.stringify(response)]);await audit(db,actor.username,'raw_clay.'+mode,doc.number);return response;
}
