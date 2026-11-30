import {createHash} from 'node:crypto';
import {fail,text} from '../auth.js';
import {audit,one,type Db} from '../database.js';
import {calculateLedger,compareLedgerPosition,formatKg,kg,type Allocation,type Document,type Movement,type Stock} from './model.js';
import {belongsTo,normalizeName,readLedger,type LedgerSnapshot,type Supplier} from './supplier-ledger.js';

type Actor={id:number;username:string;permissions:string[]};
function existingSupplier(suppliers:Supplier[],id:unknown):Supplier{
 if(!Number.isSafeInteger(id))fail('รหัสผู้ขายไม่ถูกต้อง');
 const supplier=suppliers.find(s=>s.id===id);
 if(!supplier)fail('ไม่พบผู้ขาย',404);
 return supplier;
}
function mergePair(snapshot:LedgerSnapshot,id:unknown,targetId:unknown){
 const source=existingSupplier(snapshot.suppliers,id);
 const target=existingSupplier(snapshot.suppliers,targetId);
 if(source.id===target.id||source.mergedInto||target.mergedInto)fail('กรุณาเลือกผู้ขายสองรายที่ยังไม่ถูกรวม',409);
 return {source,target};
}
function mergeBoundary(snapshot:LedgerSnapshot,sourceId:number,targetId:number){
 const event={sourceId,targetId,occurredAt:new Date().toISOString(),sequence:snapshot.revision+1};
 const beforeBoundary=(at:string,sequence:number)=>compareLedgerPosition(at,sequence,event.occurredAt,event.sequence)<0;
 const priorDocs=snapshot.documents.filter(d=>beforeBoundary(d.data.occurredAt,d.sequence??d.id));
 const priorMerges=snapshot.merges.filter(m=>beforeBoundary(m.occurredAt,m.sequence));
 const affected=(s:Stock)=>s.supplierId===sourceId||s.supplierId===targetId;
 const stock=calculateLedger(priorDocs,priorMerges).stock.filter(affected);
 // Advancing time can change the reviewed balances independently of the global revision.
 const previewToken=createHash('sha256').update(JSON.stringify([snapshot.revision,sourceId,targetId,stock])).digest('hex');
 return {event,beforeBoundary,priorDocs,priorMerges,affected,stock,previewToken};
}
export async function mergePreview(db:Db,id:number,targetId:number){
 const snapshot=await readLedger(db);
 const {source,target}=mergePair(snapshot,id,targetId);
 const {stock,previewToken}=mergeBoundary(snapshot,source.id,target.id);
 const documents=snapshot.documents.filter(d=>belongsTo(d,id,snapshot.merges)||belongsTo(d,targetId,snapshot.merges));
 return {revision:snapshot.revision,source,target,stock,documents,total:documents.length,previewToken};
}
export async function supplierHistory(db:Db,id:number){
 const {rows:history}=await db.query(`SELECT revision,action,supplier_id AS "supplierId",actor,at,reason,
  before_value AS "beforeValue",after_value AS "afterValue",stock_before AS "stockBefore",stock_after AS "stockAfter"
  FROM raw_clay_supplier_history WHERE supplier_id=$1 OR (action='merge' AND after_value->>'mergedInto'=$2) ORDER BY revision`,[id,String(id)]);
 return {history};
}
// Edit distance is a warning only. A close name never resolves an identity.
function similar(a:string,b:string):boolean{
 const threshold=Math.max(a.length,b.length)>=8?2:1;
 if(Math.abs(a.length-b.length)>threshold)return false;
 let previous=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){
  const next=[i];
  for(let j=1;j<=b.length;j++)next.push(Math.min(next[j-1]+1,previous[j]+1,previous[j-1]+Number(a[i-1]!==b[j-1])));
  previous=next;
 }
 return previous[b.length]<=threshold;
}
async function writeName(db:Db,snapshot:LedgerSnapshot,p:any,old?:Supplier){
 const name=text(p.name,'ชื่อผู้ขาย',true,200);
 const key=normalizeName(name);
 const others=snapshot.aliases.filter(a=>a.supplierId!==old?.id);
 if(others.some(a=>a.key===key))fail('มีชื่อผู้ขายนี้แล้ว',409);
 if(p.allowSimilar!==true){
  const names=[...new Set(others.filter(a=>similar(a.key,key)).map(a=>a.name))];
  if(names.length)fail('พบชื่อผู้ขายคล้ายกัน กรุณาตรวจสอบและยืนยันว่าเป็นคนละราย: '+names.join(', '),422);
 }
 const row=old?await one(db,'UPDATE raw_clay_suppliers SET name=$2,version=version+1 WHERE id=$1 RETURNING id',[old.id,name]):
  await one(db,'INSERT INTO raw_clay_suppliers(name) VALUES($1) RETURNING id',[name]);
 await db.query('INSERT INTO raw_clay_supplier_aliases(name_key,name,supplier_id) VALUES($1,$2,$3) ON CONFLICT(name_key) DO NOTHING',[key,name,row.id]);
 return row.id as number;
}
function referenced(document:Document,id:number,keys:Set<string>){
 if(document.data?.supplierId===id||document.data?.openingAllocations?.some((a:Allocation)=>a.supplierId===id))return true;
 return !document.data?.supplierId&&typeof document.data?.supplier==='string'&&keys.has(normalizeName(document.data.supplier));
}
export async function supplierAction(db:Db,body:any,actor:Actor){
 const op=body?.action;
 const p=body?.payload;
 if(!p||typeof p!=='object'||Array.isArray(p)||!['create','rename','set-accepting','delete','merge'].includes(op)||
  !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.requestId??''))fail('คำขอผู้ขายไม่ถูกต้อง');
 const permission=['create','rename'].includes(op)?'raw_clay.record':'raw_clay.suppliers.manage';
 if(!actor.permissions.includes(permission))fail('คุณไม่มีสิทธิ์ทำรายการนี้',403);
 const fingerprint=createHash('sha256').update(JSON.stringify({scope:'supplier',revision:body.revision,action:op,payload:p})).digest('hex');
 const current=await one(db,'SELECT revision FROM raw_clay_state WHERE id=1 FOR UPDATE');
 const prior=await one(db,'SELECT * FROM raw_clay_requests WHERE request_id=$1',[body.requestId]);
 if(prior){
  if(prior.actor_id!==actor.id||prior.fingerprint!==fingerprint)fail('รหัสคำขอนี้ใช้กับข้อมูลอื่นแล้ว',409);
  return prior.response;
 }
 if(current.revision!==body.revision)fail('ข้อมูลเปลี่ยนแล้ว กรุณาโหลดข้อมูลล่าสุด',409);
 const revision=current.revision+1;
 const snapshot=await readLedger(db);
 const old=op==='create'?undefined:existingSupplier(snapshot.suppliers,p.id);
 if(old?.mergedInto)fail('ผู้ขายรายนี้ถูกรวมแล้ว',409);
 let id=old?.id;
 let stockBefore:Stock[]|null=null,stockAfter:Stock[]|null=null;
 const reason=op==='merge'?text(p.reason,'เหตุผลที่รวมผู้ขาย',true,2000):'';
 if(op==='create'||op==='rename')id=await writeName(db,snapshot,p,old);
 if(op==='set-accepting'){
  if(typeof p.accepting!=='boolean')fail('สถานะผู้ขายไม่ถูกต้อง');
  await db.query('UPDATE raw_clay_suppliers SET accepting=$2,version=version+1 WHERE id=$1',[id,p.accepting]);
 }
 if(op==='delete'){
  const keys=new Set(snapshot.aliases.filter(a=>a.supplierId===id).map(a=>a.key));
  const history=await db.query('SELECT document FROM raw_clay_revisions');
  if(snapshot.merges.some(m=>m.sourceId===id||m.targetId===id)||snapshot.documents.some(d=>referenced(d,id!,keys))||
   history.rows.some(r=>referenced(r.document,id!,keys)))fail('ผู้ขายนี้เคยถูกอ้างอิง ให้หยุดรับเข้าแทน',409);
  await db.query('DELETE FROM raw_clay_suppliers WHERE id=$1',[id]);
 }
 if(op==='merge'){
  const {source,target}=mergePair(snapshot,id,p.targetId);
  const {event,beforeBoundary,priorDocs,priorMerges,affected,stock,previewToken}=mergeBoundary(snapshot,source.id,target.id);
  if(p.previewToken!==previewToken)fail('ยอดก่อนรวมเปลี่ยนแล้ว กรุณาตรวจยอดและเอกสารก่อนรวมอีกครั้ง',409);
  const futureCount=snapshot.documents.some(d=>d.status==='confirmed'&&d.kind==='adjustment'&&!beforeBoundary(d.data.occurredAt,d.sequence??d.id)
   &&(belongsTo(d,source.id,snapshot.merges)||belongsTo(d,target.id,snapshot.merges)));
  if(futureCount)fail('พบการตรวจนับล่วงหน้าของผู้ขายที่จะรวม กรุณาตรวจสอบวันเวลารายการ',409);
  stockBefore=stock;
  stockAfter=calculateLedger(priorDocs,[...priorMerges,event]).stock.filter(affected);
  calculateLedger(snapshot.documents,[...snapshot.merges,event]); // Validate later receipts and issues, too.
  await db.query('INSERT INTO raw_clay_supplier_merges(source_id,target_id,occurred_at,sequence,actor,reason) VALUES($1,$2,$3,$4,$5,$6)',
   [source.id,target.id,event.occurredAt,revision,actor.username,reason]);
  await db.query('UPDATE raw_clay_suppliers SET merged_into=$2,accepting=false,version=version+1 WHERE id=$1',[source.id,target.id]);
  await db.query('UPDATE raw_clay_suppliers SET version=version+1 WHERE id=$1',[target.id]);
 }
 await db.query('UPDATE raw_clay_state SET revision=$1 WHERE id=1',[revision]);
 const {suppliers}=await readLedger(db);
 await db.query('INSERT INTO raw_clay_supplier_history(revision,action,supplier_id,actor,reason,before_value,after_value,stock_before,stock_after) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
  [revision,op,id,actor.username,reason,old??null,suppliers.find(s=>s.id===id)??null,stockBefore&&JSON.stringify(stockBefore),stockAfter&&JSON.stringify(stockAfter)]);
 const response={revision,suppliers};
 await db.query('INSERT INTO raw_clay_requests(request_id,actor_id,fingerprint,response) VALUES($1,$2,$3,$4)',[body.requestId,actor.id,fingerprint,response]);
 await audit(db,actor.username,'raw_clay.suppliers.'+op,String(id));
 return response;
}

export async function allocateOpening(db:Db,documentId:number,allocations:Allocation[],sourceHash:string,actor:string):Promise<void>{
 const current=await one(db,'SELECT revision FROM raw_clay_state WHERE id=1 FOR UPDATE');
 if(!/^[a-f0-9]{64}$/i.test(sourceHash)||!Array.isArray(allocations)||allocations.length===0||!actor.trim())fail('หลักฐานการจัดสรรไม่ครบ');
 const split=allocations.map(a=>({supplierId:a.supplierId,countedKg:formatKg(kg(a.countedKg))})).sort((a,b)=>a.supplierId-b.supplierId);
 if(new Set(split.map(a=>a.supplierId)).size!==split.length)fail('ผู้ขายซ้ำในการจัดสรร');
 const prior=await one(db,'SELECT source_hash,allocations FROM raw_clay_opening_allocations WHERE document_id=$1',[documentId]);
 if(prior){
  if(prior.source_hash!==sourceHash.toLowerCase()||prior.allocations.length!==split.length||
   !split.every((a,i)=>a.supplierId===prior.allocations[i].supplierId&&a.countedKg===prior.allocations[i].countedKg))fail('รายละเอียดการจัดสรรต่างจากที่บันทึกแล้ว',409);
  return;
 }
 const snapshot=await readLedger(db);
 const doc=snapshot.documents.find(d=>d.id===documentId);
 if(!doc||doc.status!=='confirmed'||doc.kind!=='adjustment'||doc.data.supplierId)fail('ต้องเลือกเอกสารตรวจนับตั้งต้นเดิม');
 for(const a of split)if(existingSupplier(snapshot.suppliers,a.supplierId).mergedInto)fail('ผู้ขายถูกควบรวมแล้ว');
 const total=split.reduce((n,a)=>n+kg(a.countedKg),0);
 if(total!==kg(doc.data.countedKg))fail('ยอดจัดสรรต้องเท่ากับยอดตรวจนับเดิม');
 const sameMaterial=(data:Document['data'])=>data.clayTypeId===doc.data.clayTypeId&&(data.clayColorId??null)===(doc.data.clayColorId??null);
 if(snapshot.documents.some(d=>d.id!==doc.id&&d.status==='confirmed'&&sameMaterial(d.data)&&d.data.supplierId==null&&!d.data.openingAllocations))
  fail('พบเอกสารดินเดียวกันที่ยังไม่ระบุผู้ขาย กรุณาตรวจหลักฐานก่อนจัดสรร',409);
 function deltasByDocument(movements:Movement[]){
  const totals=new Map<number,bigint>();
  for(const m of movements.filter(sameMaterial))totals.set(m.documentId,(totals.get(m.documentId)??0n)+BigInt(m.deltaKg.replace('.','')));
  return totals;
 }
 const before=deltasByDocument(calculateLedger(snapshot.documents,snapshot.merges).movements);
 doc.data={...doc.data,openingAllocations:split};
 const after=deltasByDocument(calculateLedger(snapshot.documents,snapshot.merges).movements);
 if([...before].some(([id,delta])=>after.get(id)!==delta))fail('การจัดสรรจะเปลี่ยนยอดรวม ณ จุดเคลื่อนไหวเดิม กรุณาตรวจสอบเอกสารที่เกี่ยวข้อง',409);
 await db.query('INSERT INTO raw_clay_opening_allocations(document_id,allocations,source_hash,actor,revision) VALUES($1,$2,$3,$4,$5)',
  [documentId,JSON.stringify(split),sourceHash.toLowerCase(),actor,current.revision+1]);
 await db.query('UPDATE raw_clay_state SET revision=revision+1 WHERE id=1');
 await audit(db,actor,'raw_clay.allocate_opening',doc.number);
}
