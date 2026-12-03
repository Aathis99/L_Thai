import {fail,text} from '../auth.js';
export type Kind='receipt'|'issue'|'adjustment';
export type Data=Record<string,any>;
export interface Document {id:number;number:string;kind:Kind;status:'draft'|'confirmed'|'cancelled';version:number;sequence:number|null;data:Data;imageIds:number[];createdAt:string;updatedAt:string;actor:string;createdBy?:string;confirmedBy?:string;}
export function kg(value:unknown):number {if(typeof value!=='string'||!/^\d{1,10}(\.\d{1,3})?$/.test(value))fail('น้ำหนักต้องเป็นกิโลกรัม ทศนิยมไม่เกิน 3 ตำแหน่ง');const [a,b='']=value.split('.');return Number(a)*1000+Number(b.padEnd(3,'0'));}
export function formatKg(value:number):string{return (value<0?'-':'')+Math.floor(Math.abs(value)/1000)+'.'+String(Math.abs(value)%1000).padStart(3,'0');}
function validDate(value:string){const date=new Date(value);return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;}
const present=(v:unknown)=>v!==undefined&&v!==null&&v!=='';
export function validateData(kind:Kind,input:Data,confirmed:boolean,retainLegacySource=false):Data {
 if(!input||typeof input!=='object'||Array.isArray(input))fail('ข้อมูลเอกสารไม่ถูกต้อง');
 const allowed=['clayTypeId','clayColorId','occurredAt','employeeId','supplierId','supplier','billNumber','documentDate','tradeName','netKg','quantityKg','countedKg','weighInAt','weighOutAt','tareKg','grossKg','plateIn','plateOut','missingNote','notes','reason'];
 const d:Data=Object.fromEntries(Object.entries(input).filter(([key])=>allowed.includes(key)));
 if(d.supplierId!=null&&(!Number.isSafeInteger(d.supplierId)||d.supplierId<=0))fail('กรุณาเลือกผู้ขายจากทะเบียน');
 for(const field of ['netKg','quantityKg','countedKg','tareKg','grossKg'])if(present(d[field])){const n=kg(d[field]);if(field!=='countedKg'&&n<=0)fail('น้ำหนักต้องมากกว่าศูนย์');d[field]=formatKg(n);}
 for(const field of ['supplier','billNumber','tradeName','plateIn','plateOut','missingNote','notes','reason'])if(present(d[field]))d[field]=text(d[field],field,true,field==='notes'||field==='missingNote'||field==='reason'?2000:200);
 for(const field of ['occurredAt','weighInAt','weighOutAt'])if(present(d[field])&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?\+07:00$/.test(d[field])||!Number.isFinite(Date.parse(d[field]))||Number(d[field].slice(11,13))>23||Number(d[field].slice(14,16))>59||Number(d[field].slice(17,19)||0)>59||!validDate(d[field].slice(0,10))))fail('วันเวลาต้องเป็นเวลาไทย +07:00');
 if(present(d.documentDate)&&(!/^\d{4}-\d{2}-\d{2}$/.test(d.documentDate)||!validDate(d.documentDate)))fail('วันที่เอกสารไม่ถูกต้อง');
 if(present(d.tareKg)&&present(d.grossKg)){if(kg(d.grossKg)<=kg(d.tareKg)||present(d.netKg)&&kg(d.grossKg)-kg(d.tareKg)!==kg(d.netKg))fail('น้ำหนักสุทธิไม่ตรงกับน้ำหนักรถพร้อมดินลบน้ำหนักรถเปล่า');}
 if(present(d.weighInAt)&&present(d.weighOutAt)&&Date.parse(d.weighOutAt)<Date.parse(d.weighInAt))fail('เวลาชั่งออกต้องไม่ก่อนชั่งเข้า');
 if(present(d.weighOutAt)&&present(d.occurredAt)&&Date.parse(d.occurredAt)<Date.parse(d.weighOutAt))fail('เวลารับโรงงานต้องไม่ก่อนชั่งออก');
 if(confirmed){
  if(!retainLegacySource&&d.supplierId==null)fail('กรุณาเลือกผู้ขายจากทะเบียน');
  for(const field of ['clayTypeId','employeeId'])if(!Number.isInteger(d[field])||d[field]<=0)fail('กรุณาเลือกประเภทดินและพนักงาน');
  if(!present(d.occurredAt))fail('กรุณาระบุวันเวลาจริง');
  const required=kind==='receipt'?['billNumber','documentDate','tradeName','netKg']:kind==='issue'?['quantityKg']:['countedKg','reason'];
  for(const field of required)if(!present(d[field]))fail('กรุณาระบุ '+field);
  if(kind==='receipt'&&['weighInAt','weighOutAt','tareKg','grossKg','plateIn','plateOut'].some(f=>!present(d[f]))&&!present(d.missingNote))fail('กรุณาระบุหมายเหตุข้อมูลชั่งที่ขาด');
 }
 d.clayColorId=d.clayColorId||null;return d;
}
export interface Merge {sourceId:number;targetId:number;occurredAt:string;sequence:number;}
export interface Allocation {supplierId:number;countedKg:string;}
interface Pile {clayTypeId:number;clayColorId:number|null;supplierId:number|null;}
export interface Stock extends Pile {receivedKg:string;issuedKg:string;adjustmentKg:string;balanceKg:string;openingKg:string;}
export interface Movement extends Pile {documentId:number;beforeKg:string;deltaKg:string;afterKg:string;}
interface Totals extends Pile {received:number;issued:number;adjustment:number;balance:number;opening:number;}
const minute=(at:string)=>Math.floor(Date.parse(at||'1970-01-01')/60000);
export function compareLedgerPosition(at:string,sequence:number,otherAt:string,otherSequence:number){
 return minute(at)-minute(otherAt)||sequence-otherSequence;
}
export const pileKey=(p:Pile)=>[p.clayTypeId,p.clayColorId,p.supplierId].join(':');
export function ordered(docs:Document[]):Document[] {
 return docs.filter(d=>d.status==='confirmed').sort((a,b)=>minute(a.data.occurredAt)-minute(b.data.occurredAt)||(a.sequence??a.id)-(b.sequence??b.id));
}

export function calculateLedger(docs:Document[],merges:Merge[]=[],from?:string,to?:string) {
 const events=[
  ...docs.filter(d=>d.status==='confirmed').map(doc=>({at:doc.data.occurredAt as string,sequence:doc.sequence??doc.id,doc})),
  ...merges.map(merge=>({at:merge.occurredAt,sequence:merge.sequence,merge}))
 ].sort((a,b)=>compareLedgerPosition(a.at,a.sequence,b.at,b.sequence));
 const groups=new Map<string,Totals>();
 const movements:Movement[]=[];
 const merged=new Map<number,number>();
 function pile(identity:Pile) {
  const key=pileKey(identity);
  let result=groups.get(key);
  if(!result){
   result={...identity,received:0,issued:0,adjustment:0,balance:0,opening:0};
   groups.set(key,result);
  }
  return result;
 }
 const bangkokDay=(at:string)=>{
  if(at&&at.length>=16&&at.endsWith('+07:00'))return at.slice(0,10);
  const ms=Date.parse(at||'1970-01-01');
  return new Date((Number.isFinite(ms)?ms:0)+25_200_000).toISOString().slice(0,10);
 };
 for(const event of events){
  const day=bangkokDay(event.at||'1970-01-01');
  if(to&&day>to)break;
  if('merge' in event){
   const {sourceId,targetId}=event.merge;
   merged.set(sourceId,targetId);
   for(const [key,source] of groups){
    if(source.supplierId!==sourceId)continue;
    const target=pile({clayTypeId:source.clayTypeId,clayColorId:source.clayColorId,supplierId:targetId});
    for(const field of ['received','issued','adjustment','balance','opening'] as const){
     target[field]+=source[field];
     if(!Number.isSafeInteger(target[field]))fail('ยอดรวมเกินความละเอียดที่รองรับ');
    }
    groups.delete(key);
   }
   continue;
  }
  const d=event.doc;
  const allocations:Allocation[]|undefined=d.kind==='adjustment'?d.data.openingAllocations:undefined;
  const entries=allocations??[{supplierId:d.data.supplierId??null,countedKg:d.data.countedKg}];
  for(const entry of entries){
   let supplierId=entry.supplierId;
   while(merged.has(supplierId))supplierId=merged.get(supplierId)!;
   const identity={clayTypeId:d.data.clayTypeId,clayColorId:d.data.clayColorId??null,supplierId};
   const s=pile(identity);
   const before=s.balance;
   const amount=kg(d.kind==='receipt'?d.data.netKg:d.kind==='issue'?d.data.quantityKg:entry.countedKg);
   const delta=d.kind==='receipt'?amount:d.kind==='issue'?-amount:amount-before;
   s.balance+=delta;
   if(s.balance<0)fail('ยอดดินติดลบที่เอกสาร '+d.id+' กรุณาตรวจรายการก่อนหน้า',409);
   if(from&&day<from)s.opening=s.balance;
   else if(d.kind==='receipt')s.received+=amount;
   else if(d.kind==='issue')s.issued+=amount;
   else s.adjustment+=delta;
   if(![s.balance,s.received,s.issued,s.adjustment].every(Number.isSafeInteger))fail('ยอดรวมเกินความละเอียดที่รองรับ');
   movements.push({...identity,documentId:d.id,beforeKg:formatKg(before),deltaKg:formatKg(delta),afterKg:formatKg(s.balance)});
  }
 }
 const stock:Stock[]=[...groups.values()].map(s=>({clayTypeId:s.clayTypeId,clayColorId:s.clayColorId,supplierId:s.supplierId,
  receivedKg:formatKg(s.received),issuedKg:formatKg(s.issued),adjustmentKg:formatKg(s.adjustment),balanceKg:formatKg(s.balance),openingKg:formatKg(s.opening)}));
 return {stock,movements};
}
export function replay(docs:Document[],from?:string,to?:string,merges:Merge[]=[]):Stock[] {
 return calculateLedger(docs,merges,from,to).stock;
}
