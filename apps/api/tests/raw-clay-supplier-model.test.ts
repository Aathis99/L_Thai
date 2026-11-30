import assert from 'node:assert/strict';
import {test} from 'node:test';
import {validateData,replay, type Document, type Kind} from '../src/raw-clay/model.js';

function document(id:number,kind:Kind,supplierId:number,amount:string,day:number,clayColorId:number|null=null):Document {
 const at='2026-01-'+String(day).padStart(2,'0')+'T12:00:00+07:00';
 return {id,kind,number:String(id),status:'confirmed',sequence:id,version:1,actor:'worker',createdAt:at,updatedAt:at,imageIds:[],
  data:{clayTypeId:1,clayColorId,supplierId,occurredAt:at,netKg:amount,countedKg:amount,quantityKg:amount,tradeName:'trade '+id}};
}
test('only the selected clay, color and supplier fund an issue; trade names share a pile',()=>{
 const docs=[document(1,'receipt',1,'70',1), document(2,'receipt',1,'30',1),document(3,'receipt',2,'80',1),document(4,'issue',1,'30',2),document(5,'receipt',1,'13',2,9)];
 assert.deepEqual(replay(docs).map(s=>[s.supplierId,s.clayColorId,s.balanceKg]),[[1,null,'70.000'],[2,null,'80.000'],[1,9,'13.000']]);
 assert.throws(()=>replay([...docs,document(6,'issue',1,'71',2)]),/ติดลบ/);
});
test('merge is a chronological transfer across physical counts, including prior corrections and subsequent counts',()=>{
 const docs=[document(1,'receipt',1,'100',1),document(2,'receipt',2,'80',1),document(3,'adjustment',1,'50',2),document(4,'adjustment',2,'30',3)];
 const merges=[{sourceId:1,targetId:2,occurredAt:'2026-01-04T12:00:00+07:00',sequence:5}];
 const balances=(to?:string)=>replay(docs,undefined,to,merges).map(s=>[s.supplierId,s.balanceKg]);
 assert.deepEqual(balances('2026-01-03'),[[1,'50.000'],[2,'30.000']]);
 assert.deepEqual(balances(),[[2,'80.000']]);
 docs.push(document(6,'issue',2,'10',5));
 assert.deepEqual(balances(),[[2,'70.000']]);
 docs[0].data.netKg='120';
 assert.deepEqual(balances(),[[2,'70.000']]);
 docs.push(document(7,'adjustment',2,'60',6));
 docs[1].data.netKg='150';
 assert.deepEqual(balances(),[[2,'60.000']]);
 assert.throws(()=>replay([...docs,document(10,'issue',2,'31',3)],undefined,undefined,merges),/ติดลบ/);
});
test('confirmed input must identify one supplier even if its display name is provided',async()=>{
 const {validateData}=await import('../src/raw-clay/model.js');
 const data={supplier:'display name',clayTypeId:1,employeeId:1,occurredAt:'2026-01-01T12:00:00+07:00',quantityKg:'1'};
 assert.throws(()=>validateData('issue',data,true),/ผู้ขาย/);
 assert.throws(()=>validateData('issue',{...data,supplierId:'1'},true),/ผู้ขาย/);
 assert.doesNotThrow(()=>validateData('issue',{...data,supplierId:1},true));
});
test('legacy data validation permits absence of supplier but rejects malformed explicit IDs',()=>{
 const {data}=document(1,'adjustment',1,'100',1);
 for(const supplierId of [0,'',false])assert.throws(()=>validateData('adjustment',{...data,employeeId:1,reason:'count',supplierId},true,true),/ผู้ขาย/);
});
