import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test,type TestContext} from 'node:test';
import sharp from 'sharp';
import {tileFixture} from './tile-test-helpers.js';
import {transaction} from '../src/database.js';

async function fixture(t:TestContext) {
 const f=await tileFixture(t);
 const initial=await f.call('/raw-clay/state');
 let revision=initial.body.revision;
 const clayTypeId=initial.body.clay_types.find((c:any)=>c.code==='WHITE').id;
 const employeeId=(await f.pool.query("INSERT INTO employees(code,first_name) VALUES('SUP-QA','worker') RETURNING id")).rows[0].id;
 const data={clayTypeId,employeeId,occurredAt:'2026-01-01T12:00:00+07:00',billNumber:'B1',documentDate:'2026-01-01',tradeName:'Trade',netKg:'100',missingNote:'source missing',plateOut:'XY1'};
 const image={data:(await sharp({create:{width:10,height:10,channels:3,background:'white'}}).png().toBuffer()).toString('base64'),contentType:'image/png'};
 const supplierPath='/raw-clay/suppliers/action';
 async function command(path:string,action:string,payload:any,cookie?:string) {
  const r=await f.call(path,'POST',{requestId:randomUUID(),revision,action,payload},cookie);
  if(r.status===200)revision=r.body.revision;
  return r;
 }
 const supplier=(action:string,payload:any,cookie?:string)=>command(supplierPath,action,payload,cookie);
 const mergePreview=(id:number,targetId:number)=>f.call('/raw-clay/suppliers/merge-preview?'+new URLSearchParams({id:String(id),targetId:String(targetId)}));
 async function merge(id:number,targetId:number,reason:string){
  const review=await mergePreview(id,targetId);
  if(review.status!==200)return review;
  return supplier('merge',{id,targetId,reason,previewToken:review.body.previewToken});
 }
 const doc=(action:string,payload:any)=>command('/raw-clay/action',action,payload);
 const preview=(id:number,data:unknown,cookie?:string,at=revision)=>f.call('/raw-clay/preview','POST',{id,data,revision:at},cookie);
 async function add(name:string) {
  const r=await supplier('create',{name});
  assert.equal(r.status,200,JSON.stringify(r.body));
  return r.body.suppliers.find((s:any)=>s.name===name).id as number;
 }
 async function draft(kind:string,details:any){
  const r=await doc('save',{kind,data:{...data,...details},...(kind==='receipt'?{images:[image]}:{})});
  assert.equal(r.status,200,JSON.stringify(r.body)); return r.body.document.id as number;
 }
 async function loginWith(username:string,permissions:string[]){
  const role=(await f.pool.query('INSERT INTO roles(name,permissions) VALUES($1,$2) RETURNING id',[username,JSON.stringify(permissions)])).rows[0].id;
  await f.pool.query("INSERT INTO users(username,name,password_hash,role_id) SELECT $1,$1,password_hash,$2 FROM users WHERE username='tile-admin'",[username,role]);
  return (await f.call('/login','POST',{username,password:'tile-test-password-only'})).cookie;
 }
 async function refreshRevision(){revision=(await f.call('/raw-clay/state')).body.revision;}
 return {...f,supplierPath,supplier,mergePreview,merge,add,doc,preview,data,draft,loginWith,refreshRevision,revision:()=>revision};
}

async function previewStorage(f:Awaited<ReturnType<typeof fixture>>){
 const result=await f.pool.query(`SELECT
  (SELECT jsonb_agg(d ORDER BY id) FROM raw_clay_documents d) documents,
  (SELECT jsonb_agg(r ORDER BY id) FROM raw_clay_revisions r) revisions,
  (SELECT jsonb_agg(i ORDER BY id) FROM raw_clay_images i) images,
  (SELECT jsonb_agg(s ORDER BY id) FROM raw_clay_state s) state,
  (SELECT jsonb_agg(o ORDER BY document_id) FROM raw_clay_opening_allocations o) allocations,
  (SELECT jsonb_agg(r ORDER BY request_id) FROM raw_clay_requests r) requests,
  (SELECT jsonb_agg(a ORDER BY id) FROM audit a) audit,
  (SELECT jsonb_agg(s ORDER BY sequencename) FROM pg_sequences s WHERE schemaname=current_schema()) sequences`);
 return result.rows[0];
}

test('correction preview replays both supplier piles through their count checkpoints without writing',async t=>{
 const f=await fixture(t);
 const a=await f.add('Cedar'),b=await f.add('Granite'),c=await f.add('Willow');
 const confirm=async(kind:string,data:any)=>{
  const result=await f.doc('confirm',{id:await f.draft(kind,data)});
  assert.equal(result.status,200,JSON.stringify(result.body));
  return result.body.document;
 };
 const receipt=await confirm('receipt',{supplierId:a});
 await confirm('receipt',{supplierId:b,netKg:'80'});
 await confirm('receipt',{supplierId:c,netKg:'7'});
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-01-02T12:00:00+07:00')});
 const countA=await confirm('adjustment',{supplierId:a,countedKg:'60',reason:'count'});
 const countB=await confirm('adjustment',{supplierId:b,countedKg:'90',reason:'count'});
 const proposed={...receipt.data,supplierId:b,netKg:'110'};
 const storage=await previewStorage(f);
 const preview=await f.preview(receipt.id,proposed);
 assert.equal(preview.status,200,JSON.stringify(preview.body));
 assert.deepEqual(await previewStorage(f),storage);
 const stock=(rows:any[])=>rows.map(s=>[s.supplierId,s.receivedKg,s.adjustmentKg,s.balanceKg,s.issuedKg,s.openingKg]);
 assert.equal(preview.body.revision,f.revision());
 assert.deepEqual(stock(preview.body.before),[[a,'100.000','-40.000','60.000','0.000','0.000'],[b,'80.000','10.000','90.000','0.000','0.000']]);
 assert.deepEqual(stock(preview.body.after),[[a,'0.000','60.000','60.000','0.000','0.000'],[b,'190.000','-100.000','90.000','0.000','0.000']]);
 assert.deepEqual(preview.body.movements.map((m:any)=>[m.documentId,m.supplierId,m.beforeKg,m.deltaKg,m.afterKg]),[
  [receipt.id,b,'0.000','110.000','110.000'],[countA.id,a,'0.000','60.000','60.000'],[countB.id,b,'190.000','-100.000','90.000'],
 ]);
 assert.equal((await f.doc('correct',{id:receipt.id,data:proposed,reason:'supplier on bill'})).status,200);
 const corrected=await f.call('/raw-clay/state');
 assert.deepEqual(preview.body.after,preview.body.after.map((s:any)=>corrected.body.stock.find((p:any)=>p.supplierId===s.supplierId)));
 for(const m of preview.body.movements){
  const detail=await f.call('/raw-clay/documents/'+m.documentId);
  assert.deepEqual(detail.body.currentMovements,[m]);
 }
});

test('preview fills missing pile sides with zeros and excludes unchanged stock',async t=>{
 const f=await fixture(t);
 const a=await f.add('Cedar'),b=await f.add('Granite');
 const id=await f.draft('receipt',{supplierId:a});
 const saved=await f.doc('confirm',{id});assert.equal(saved.status,200);
 const data=saved.body.document.data;
 const moved=await f.preview(id,{...data,supplierId:b});
 assert.equal(moved.status,200,JSON.stringify(moved.body));
 const zero={clayTypeId:data.clayTypeId,clayColorId:null,receivedKg:'0.000',issuedKg:'0.000',adjustmentKg:'0.000',balanceKg:'0.000',openingKg:'0.000'};
 assert.deepEqual(moved.body.before.find((p:any)=>p.supplierId===b),{...zero,supplierId:b});
 assert.deepEqual(moved.body.after.find((p:any)=>p.supplierId===a),{...zero,supplierId:a});
 assert.deepEqual(moved.body.before.map((p:any)=>p.supplierId),moved.body.after.map((p:any)=>p.supplierId));
 const notes=await f.preview(id,{...data,notes:'checked'});
 assert.equal(notes.status,200);
 assert.deepEqual(notes.body.before,[]);
 assert.deepEqual(notes.body.after,[]);
 assert.deepEqual(notes.body.movements,(await f.call('/raw-clay/documents/'+id)).body.currentMovements);
 const issue=await f.draft('issue',{supplierId:a,quantityKg:'1'});
 assert.equal((await f.doc('confirm',{id:issue})).status,200);
 const storage=await previewStorage(f);
 assert.equal((await f.preview(id,{...data,supplierId:b})).status,409);
 assert.deepEqual(await previewStorage(f),storage);
});

test('preview enforces correction permissions, revision, status and proposed data without writing',async t=>{
 const f=await fixture(t);
 const a=await f.add('Cedar');
 const draft=await f.draft('adjustment',{supplierId:a,countedKg:'55',reason:'count'});
 const id=await f.draft('adjustment',{supplierId:a,countedKg:'50',reason:'count'});
 const saved=await f.doc('confirm',{id});assert.equal(saved.status,200);
 const data=saved.body.document.data;
 const reader=await f.loginWith('reader',['raw_clay.read']);
 const corrector=await f.loginWith('corrector',['raw_clay.read','raw_clay.correct']);
 const adjuster=await f.loginWith('adjuster',['raw_clay.correct','raw_clay.adjust']);
 const storage=await previewStorage(f);
 for(const role of [reader,corrector,adjuster])assert.equal((await f.preview(id,data,role)).status,403);
 assert.equal((await f.preview(id,data,undefined,f.revision()-1)).status,409);
 assert.equal((await f.preview(draft,data)).status,409);
 assert.equal((await f.preview(999,data)).status,404);
 assert.equal((await f.preview(1.5,data)).status,400);
 for(const input of [null,[],{...data,countedKg:'1.1234'},{...data,supplierId:0}]){
  assert.equal((await f.preview(id,input)).status,400);
 }
 assert.deepEqual(await previewStorage(f),storage);
});

test('supplier commands share permissions, revision and idempotency; exact and similar names require different decisions',async t=>{
 const f=await fixture(t);
 const recorder=await f.loginWith('recorder',['raw_clay.read','raw_clay.record']);
 const reader=await f.loginWith('reader',['raw_clay.read']);
 assert.equal((await f.supplier('create',{name:'Cedar Clay'},reader)).status,403);
 const body={requestId:randomUUID(),revision:f.revision(),action:'create',payload:{name:'Cedar Clay'}};
 const first=await f.call(f.supplierPath,'POST',body,recorder);
 assert.equal(first.status,200); const id=first.body.suppliers[0].id;
 assert.deepEqual((await f.call(f.supplierPath,'POST',body,recorder)).body,first.body);
 assert.equal((await f.call(f.supplierPath,'POST',{...body,requestId:randomUUID()},recorder)).status,409);
 const req=(action:string,payload:any,revision=first.body.revision,cookie=recorder)=>f.call(f.supplierPath,'POST',{requestId:randomUUID(),revision,action,payload},cookie);
 for(const action of ['delete','set-accepting','merge'])assert.equal((await req(action,{id})).status,403);
 assert.equal((await req('create',{name:' CEDARCLAY ',allowSimilar:true})).status,409);
 const similar=await req('create',{name:'Cedar Clays'});assert.equal(similar.status,422);assert.match(JSON.stringify(similar.body),/Cedar Clay/);
 const accepted=await req('create',{name:'Cedar Clays',allowSimilar:true});assert.equal(accepted.status,200);
 const otherId=accepted.body.suppliers.find((s:any)=>s.id!==id).id;
 assert.equal((await req('rename',{id:otherId,name:'Cedar Clay'},accepted.body.revision)).status,409);
 assert.equal((await req('rename',{id:otherId,name:'Cedar Clayz'},accepted.body.revision)).status,422);
 const renamed=await req('rename',{id:otherId,name:'Stone Quarry'},accepted.body.revision);assert.equal(renamed.status,200);
 const removed=await f.call(f.supplierPath,'POST',{requestId:randomUUID(),revision:renamed.body.revision,action:'delete',payload:{id:otherId}});
 assert.equal(removed.status,200);
});

test('new stock needs a supplier; stop, reopen, rename and merge preserve receipts, duplicate detection and original identity',async t=>{
 const f=await fixture(t);
 const a=await f.add('Cedar');const b=await f.add('Granite');
 const missing=await f.draft('issue',{quantityKg:'10'});
 assert.equal((await f.doc('confirm',{id:missing})).status,400);
 const first=await f.draft('receipt',{supplierId:a,supplier:'forged'});
 const receipt=await f.doc('confirm',{id:first});assert.equal(receipt.status,200);assert.equal(receipt.body.document.data.supplier,'Cedar');
 const unsourced=await f.draft('issue',{supplierId:b,quantityKg:'1'});assert.equal((await f.doc('confirm',{id:unsourced})).status,409);
 const pending=await f.draft('receipt',{supplierId:a});
 assert.equal((await f.supplier('rename',{id:a,name:'River Clay'})).status,200);
 assert.equal((await f.supplier('set-accepting',{id:a,accepting:false})).status,200);
 assert.equal((await f.doc('confirm',{id:pending})).status,409);
 assert.equal((await f.doc('save',{kind:'receipt',data:{supplierId:a}})).status,409);
 const correction=await f.doc('correct',{id:first,data:{...receipt.body.document.data,notes:'correct'},reason:'review'});
 assert.equal(correction.status,200);assert.equal(correction.body.document.data.supplier,'Cedar');
 assert.equal((await f.doc('confirm',{id:await f.draft('issue',{supplierId:a,quantityKg:'10'})})).status,200);
 assert.equal((await f.doc('confirm',{id:await f.draft('adjustment',{supplierId:a,countedKg:'55',reason:'count'})})).status,200);
 assert.equal((await f.supplier('set-accepting',{id:a,accepting:true})).status,200);
 assert.equal((await f.doc('confirm',{id:pending})).status,200);
 assert.equal((await f.supplier('delete',{id:a})).status,409);
 const preview=await f.call('/raw-clay/suppliers/merge-preview?id='+a+'&targetId='+b);
 assert.equal(preview.status,200);assert.equal(preview.body.stock.find((s:any)=>s.supplierId===a).balanceKg,'55.000');
 assert.equal((await f.merge(a,b,'duplicate company')).status,200);
 assert.equal((await f.supplier('merge',{id:b,targetId:a,reason:'cycle'})).status,409);
 const merged=await f.call('/raw-clay/state?supplierId='+b);assert.equal(merged.body.stock[0].balanceKg,'55.000');assert.ok(merged.body.documents.some((d:any)=>d.id===first));
 for(const seller of ['supplier=Cedar','supplier=River%20Clay','supplierId='+b]){
  const candidates=await f.call('/raw-clay/duplicates?'+seller+'&billNumber=B1&documentDate=2026-01-01&plate=XY1');
  assert.ok(candidates.body.documents.some((d:any)=>d.id===first));
 }
 assert.equal((await f.call('/raw-clay/documents/'+first)).body.document.data.supplierId,a);
 const historical=await f.draft('issue',{supplierId:b,quantityKg:'1',occurredAt:'2026-01-05T12:00:00+07:00'});assert.equal((await f.doc('confirm',{id:historical})).status,409);
 const unused=await f.add('Willow');const cancelled=await f.draft('issue',{supplierId:unused});
 assert.equal((await f.doc('cancel',{id:cancelled,reason:'abandoned draft'})).status,200);
 assert.equal((await f.supplier('delete',{id:unused})).status,409);
});

test('opening split preserves original document and history and is idempotent, audited and immutable on normal correction',async t=>{
 const f=await fixture(t);const a=await f.add('Cedar');const b=await f.add('Granite');
 // Simulate the confirmed, unsourced count from before supplier-aware recording.
 const original={id:1,number:'RA-TEST-1',kind:'adjustment',status:'confirmed',version:1,sequence:1,data:{...f.data,countedKg:'100',reason:'opening'},imageIds:[],actor:'original',confirmedBy:'original',createdAt:'2026-01-01',updatedAt:'2026-01-01'};
 await f.pool.query('INSERT INTO raw_clay_documents(document) VALUES($1)',[original]);
 await f.pool.query("INSERT INTO raw_clay_revisions(document_id,version,document,actor,reason,movements) VALUES(1,1,$1,'original','opening','[]')",[original]);
 const {allocateOpening}=await import('../src/raw-clay/suppliers.js');
 const sourceHash='a'.repeat(64);
 const split=(amount='60',hash=sourceHash)=>transaction(f.pool,db=>allocateOpening(db,1,[{supplierId:a,countedKg:amount},{supplierId:b,countedKg:'40'}],hash,'migration'));
 await assert.rejects(split('61'));await split();const revision=(await f.call('/raw-clay/state')).body.revision;
 await split();await assert.rejects(split('59'));await assert.rejects(split('60','b'.repeat(64)));
 const state=(await f.call('/raw-clay/state')).body;assert.equal(state.revision,revision);assert.equal(state.total,1);assert.deepEqual(state.stock.map((s:any)=>s.balanceKg),['60.000','40.000']);
 const details=(await f.call('/raw-clay/documents/1')).body;assert.deepEqual(details.history[0].document,{...original,createdBy:'original'});assert.equal(details.currentMovements.length,2);
 const storage=await previewStorage(f);
 const proposed={...original.data,notes:'checked',supplier:'client display string',occurredAt:'2026-01-02T12:00:00+07:00'};
 const openingPreview=await f.preview(1,proposed,undefined,revision);
 assert.equal(openingPreview.status,200,JSON.stringify(openingPreview.body));
 assert.deepEqual(openingPreview.body,{revision,before:[],after:[],movements:details.currentMovements});
 assert.equal((await f.preview(1,{...proposed,supplierId:a},undefined,revision)).status,409);
 assert.equal((await f.preview(1,{...proposed,supplierId:false},undefined,revision)).status,400);
 assert.equal((await f.preview(1,{...proposed,countedKg:'101'},undefined,revision)).status,409);
 assert.deepEqual(await previewStorage(f),storage);
 for(const supplierId of [a,b])assert.deepEqual((await f.call('/raw-clay/state?supplierId='+supplierId)).body.documents.map((d:any)=>d.id),[1]);
 const preview=await f.call('/raw-clay/suppliers/merge-preview?id='+a+'&targetId='+b);
 assert.deepEqual(preview.body.documents.map((d:any)=>d.id),[1]);
 const corrected=await f.call('/raw-clay/action','POST',{requestId:randomUUID(),revision,action:'correct',payload:{id:1,reason:'notes',data:{...original.data,notes:'checked',supplier:'client display string'}}});
 assert.equal(corrected.status,200);assert.equal(corrected.body.document.data.supplier,undefined);
 assert.equal((await f.call('/raw-clay/state?supplierId='+a)).body.stock[0].balanceKg,'60.000');
 const changed=await f.call('/raw-clay/action','POST',{requestId:randomUUID(),revision:corrected.body.revision,action:'correct',payload:{id:1,reason:'change',data:{...original.data,countedKg:'101'}}});
 assert.equal(changed.status,409);
});
test('HTTP report and detail replay both supplier checkpoints through merge and moved historical receipt',async t=>{
 const f=await fixture(t);const a=await f.add('Orchid');const b=await f.add('Stone');
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-01-01T13:00:00+07:00')});
 const setDay=(d:number)=>t.mock.timers.setTime(Date.parse('2026-01-0'+d+'T13:00:00+07:00'));
 async function confirm(kind:string,data:any){
  const id=await f.draft(kind,data);
  const r=await f.doc('confirm',{id});assert.equal(r.status,200,JSON.stringify(r.body));return r.body.document;
 }
 const receipt=await confirm('receipt',{supplierId:a});
 await confirm('receipt',{supplierId:b,netKg:'80'});
 setDay(2);const countA=await confirm('adjustment',{supplierId:a,countedKg:'50',reason:'A'});
 setDay(3);const countB=await confirm('adjustment',{supplierId:b,countedKg:'30',reason:'B'});
 setDay(4);assert.equal((await f.merge(a,b,'duplicate registrations')).status,200);
 const report=async(q='')=>(await f.call('/raw-clay/state'+q)).body;
 assert.deepEqual((await report('?to=2026-01-03')).summary.map((s:any)=>s.balanceKg),['50.000','30.000']);
 assert.equal((await report()).stock[0].balanceKg,'80.000');
 setDay(5);await confirm('issue',{supplierId:b,quantityKg:'10',occurredAt:'2026-01-05T12:00:00+07:00'});
 const balance=async()=>(await report()).stock[0].balanceKg;
 assert.equal(await balance(),'70.000');
 const change=async(supplierId:number,netKg:string)=>f.doc('correct',{id:receipt.id,reason:'correct weight or origin',data:{...receipt.data,supplierId,netKg}});
 assert.equal((await change(a,'120')).status,200);assert.equal(await balance(),'70.000');
 const movement=async(id:number)=>(await f.call('/raw-clay/documents/'+id)).body.currentMovement;
 assert.equal((await movement(countA.id)).deltaKg,'-70.000');assert.equal((await movement(countB.id)).deltaKg,'-50.000');
 setDay(6);const latest=await confirm('adjustment',{supplierId:b,countedKg:'60',reason:'combined count'});
 assert.equal((await change(b,'120')).status,200);assert.equal(await balance(),'60.000');
 assert.equal((await movement(countA.id)).deltaKg,'50.000');assert.equal((await movement(countB.id)).deltaKg,'-170.000');
 assert.equal((await movement(latest.id)).afterKg,'60.000');
 assert.equal((await change(a,'120')).status,200); // explicitly restore the pre-merge origin on the corrected receipt
 const across=await f.doc('correct',{id:receipt.id,reason:'change day',data:{...receipt.data,occurredAt:'2026-01-05T12:00:00+07:00'}});
 assert.equal(across.status,409);
 assert.equal((await f.preview(receipt.id,{...receipt.data,supplierId:a,netKg:'130'})).status,200);
 assert.equal((await f.preview(receipt.id,{...receipt.data,supplierId:a,occurredAt:'2026-01-05T12:00:00+07:00'})).status,409);
 const afterBoundary=await confirm('receipt',{supplierId:b,occurredAt:'2026-01-04T13:00:00+07:00'});
 assert.equal((await f.doc('correct',{id:afterBoundary.id,reason:'wrong original',data:{...afterBoundary.data,supplierId:a}})).status,409);
 assert.equal((await f.preview(afterBoundary.id,{...afterBoundary.data,supplierId:a})).status,409);
 const audit=await f.call('/raw-clay/suppliers/'+a+'/history');assert.equal(audit.status,200);
 assert.ok(audit.body.history.some((h:any)=>h.action==='merge'&&h.actor==='tile-admin'&&h.reason==='duplicate registrations'&&h.afterValue.mergedInto===b));
});

test('concurrent creation serializes names and read permission protects preview and registry',async t=>{
 const f=await fixture(t);
 const noRead=await f.loginWith('no-read',['raw_clay.record','raw_clay.suppliers.manage']);
 const req={requestId:randomUUID(),revision:f.revision(),action:'create',payload:{name:'Cedar'}};
 assert.equal((await f.call(f.supplierPath,'POST',req,noRead)).status,403);
 assert.equal((await f.call('/raw-clay/state','GET',undefined,noRead)).status,403);
 assert.equal((await f.call('/raw-clay/suppliers/merge-preview?id=1&targetId=2','GET',undefined,noRead)).status,403);
 const results=await Promise.all([req,{...req,requestId:randomUUID()}].map(body=>f.call(f.supplierPath,'POST',body)));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 assert.equal((await f.call('/raw-clay/state')).body.suppliers.length,1);
 const recorder=await f.loginWith('ordinary',['raw_clay.read','raw_clay.record']);
 assert.equal((await f.call('/raw-clay/suppliers/merge-preview?id=1&targetId=2','GET',undefined,recorder)).status,403);
});

test('merge refuses an already-confirmed future count that would change total stock',async t=>{
 const f=await fixture(t);const a=await f.add('River');const b=await f.add('Granite');
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-01-08T12:00:00+07:00')});
 for(const id of [a,b])assert.equal((await f.doc('confirm',{id:await f.draft('adjustment',{supplierId:id,countedKg:'10',reason:'future count'})})).status,200);
 t.mock.timers.setTime(Date.parse('2026-01-04T12:00:00+07:00'));
 assert.equal((await f.merge(a,b,'must keep totals')).status,409);
 assert.deepEqual((await f.call('/raw-clay/state')).body.stock.map((s:any)=>s.balanceKg),['10.000','10.000']);
});
test('document movement history records a correction that returns to the original pile and amount',async t=>{
 const f=await fixture(t);const a=await f.add('River');const b=await f.add('Granite');
 const id=await f.draft('receipt',{supplierId:a});
 const initial=(await f.doc('confirm',{id})).body.document;
 for(const supplierId of [b,a])assert.equal((await f.doc('correct',{id,data:{...initial.data,supplierId},reason:'check source'})).status,200);
 const details=(await f.call('/raw-clay/documents/'+id)).body;
 assert.deepEqual(details.movementHistory.map((h:any)=>h.movement.supplierId),[a,b,a]);
});
async function legacyOpening(t:TestContext) {
 const f=await fixture(t);const a=await f.add('Maple');const b=await f.add('Slate');
 const opening={id:1,number:'RA-TEST-1',kind:'adjustment',status:'confirmed',version:1,sequence:1,
  data:{...f.data,countedKg:'100',reason:'opening'},imageIds:[],actor:'counter',confirmedBy:'counter',createdAt:'2026-01-01',updatedAt:'2026-01-01'};
 await f.pool.query('INSERT INTO raw_clay_documents(document) VALUES($1)',[opening]);
 const movement={documentId:1,clayTypeId:f.data.clayTypeId,clayColorId:null,supplierId:null,beforeKg:'0.000',deltaKg:'100.000',afterKg:'100.000'};
 await f.pool.query("INSERT INTO raw_clay_revisions(document_id,version,document,actor,reason,movements) VALUES(1,1,$1,'counter','opening',$2)",[opening,JSON.stringify([movement])]);
 const {allocateOpening}=await import('../src/raw-clay/suppliers.js');
 const split=()=>transaction(f.pool,db=>allocateOpening(db,1,[{supplierId:a,countedKg:'60'},{supplierId:b,countedKg:'40'}],'a'.repeat(64),'allocation auditor'));
 return {...f,a,b,opening,split};
}
test('opening allocation rejects other unsourced records before and after the count without writes',async t=>{
 const f=await legacyOpening(t);
 const before=async()=>(await f.pool.query(`SELECT revision,(SELECT count(*) FROM audit) audit,
 (SELECT count(*) FROM raw_clay_opening_allocations) allocations FROM raw_clay_state`)).rows[0];
 const original=await before();
 for(const conflicting of [
  {...f.opening,id:2,sequence:2,data:{...f.opening.data,countedKg:'90',occurredAt:'2026-01-02T12:00:00+07:00'}},
  {...f.opening,id:2,sequence:2,kind:'receipt',data:{...f.opening.data,netKg:'10',occurredAt:'2025-12-31T12:00:00+07:00'}},
  {...f.opening,id:2,sequence:2,data:{...f.opening.data,supplierId:f.a,countedKg:'90',occurredAt:'2026-01-02T12:00:00+07:00'}}
 ]){
  await f.pool.query('INSERT INTO raw_clay_documents(id,document) VALUES(2,$1)',[conflicting]);
  const state=(await f.call('/raw-clay/state')).body;
  await assert.rejects(f.split());
  assert.deepEqual(await before(),original);assert.deepEqual((await f.call('/raw-clay/state')).body,state);
  await f.pool.query('DELETE FROM raw_clay_documents WHERE id=2');
 }
});
test('split opening rejects falsy non-null supplier identities and forged snapshots',async t=>{
 const f=await legacyOpening(t);await f.split();
 const initial=(await f.call('/raw-clay/state')).body;
 for(const supplierId of [0,false,'']){
  const result=await f.call('/raw-clay/action','POST',{requestId:randomUUID(),revision:initial.revision,action:'correct',payload:{id:1,reason:'notes',data:{...f.opening.data,supplierId,supplier:'forged'}}});
  assert.equal(result.status,400);
 }
 assert.deepEqual((await f.call('/raw-clay/state')).body,initial);
 assert.equal((await f.call('/raw-clay/documents/1')).body.history.length,1);
 const valid=await f.call('/raw-clay/action','POST',{requestId:randomUUID(),revision:initial.revision,action:'correct',payload:{id:1,reason:'notes',data:{...f.opening.data,supplierId:null,supplier:'forged'}}});
 assert.equal(valid.status,200);assert.equal(valid.body.document.data.supplierId,undefined);assert.equal(valid.body.document.data.supplier,undefined);
});
test('opening movement history attributes the split to allocation evidence even after an unrelated draft',async t=>{
 const f=await legacyOpening(t);await f.split();
 const details=async()=>(await f.call('/raw-clay/documents/1')).body;
 const first=await details();
 const save=await f.call('/raw-clay/action','POST',{requestId:randomUUID(),revision:first.revision,action:'save',payload:{kind:'issue',data:{notes:'unrelated draft'}}});
 assert.equal(save.status,200);
 const after=await details();
 assert.deepEqual(after.movementHistory,first.movementHistory);
 const events=first.movementHistory.filter((h:any)=>h.sourceKind==='opening-allocation');
 assert.deepEqual(events.map((h:any)=>[h.sourceDocumentId,h.revision,h.actor,h.at,h.movement.supplierId]),[
  [1,first.openingAllocation.revision,'allocation auditor',first.openingAllocation.at,f.a],
  [1,first.openingAllocation.revision,'allocation auditor',first.openingAllocation.at,f.b]
 ]);
});

test('correction preview reports each affected allocation on a split count checkpoint',async t=>{
 const f=await legacyOpening(t);await f.split();
 await f.refreshRevision();
 const id=await f.draft('receipt',{supplierId:f.a,occurredAt:'2026-01-01T11:00:00+07:00',netKg:'10'});
 const confirmed=await f.doc('confirm',{id});
 assert.equal(confirmed.status,200,JSON.stringify(confirmed.body));
 const proposed={...confirmed.body.document.data,supplierId:f.b};
 const preview=await f.preview(id,proposed);
 assert.equal(preview.status,200,JSON.stringify(preview.body));
 assert.deepEqual(preview.body.movements.map((m:any)=>[m.documentId,m.supplierId,m.beforeKg,m.deltaKg,m.afterKg]),[
  [id,f.b,'0.000','10.000','10.000'],[1,f.a,'0.000','60.000','60.000'],[1,f.b,'10.000','30.000','40.000'],
 ]);
});
test('merge rejects compensating future counts and uses the boundary stock for its audit',async t=>{
 const f=await fixture(t);const a=await f.add('Maple');const b=await f.add('Slate');
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-01-01T12:00:00+07:00')});
 const at=(day:number)=>t.mock.timers.setTime(Date.parse('2026-01-0'+day+'T12:00:00+07:00'));
 async function confirm(kind:string,data:any){const id=await f.draft(kind,data);assert.equal((await f.doc('confirm',{id})).status,200);return id;}
 await confirm('receipt',{supplierId:a,netKg:'10'});await confirm('receipt',{supplierId:b,netKg:'20'});
 const counts:number[]=[];
 for(const [day,id,amount] of [[3,a,'40'],[4,b,'0'],[5,a,'0']] as const){
  at(day);counts.push(await confirm('adjustment',{supplierId:id,countedKg:amount,reason:'count'}));
 }
 at(2);
 const merge=()=>f.merge(a,b,'duplicate');
 assert.equal((await merge()).status,409);
 assert.deepEqual((await f.call('/raw-clay/state?to=2026-01-03')).body.summary.map((s:any)=>s.balanceKg),['40.000','20.000']);
 for(const id of counts)assert.equal((await f.doc('cancel',{id,reason:'remove recorded count'})).status,200);
 const future=await confirm('receipt',{supplierId:a,netKg:'15',occurredAt:'2026-01-06T12:00:00+07:00'});
 const review=await f.mergePreview(a,b);
 assert.equal(review.status,200);
 assert.deepEqual(review.body.stock.map((s:any)=>s.balanceKg),['10.000','20.000']);
 assert.ok(review.body.documents.some((d:any)=>d.id===future));
 assert.equal((await merge()).status,200);
 const log=(await f.call('/raw-clay/suppliers/'+a+'/history')).body.history.find((h:any)=>h.action==='merge');
 assert.deepEqual(log.stockBefore,review.body.stock);
 assert.deepEqual(log.stockBefore.map((s:any)=>s.balanceKg),['10.000','20.000']);assert.deepEqual(log.stockAfter.map((s:any)=>s.balanceKg),['30.000']);
 assert.equal((await f.call('/raw-clay/state')).body.stock[0].balanceKg,'45.000');
});

test('merge needs a fresh approval when a scheduled receipt becomes effective at the same revision',async t=>{
 const f=await fixture(t);const a=await f.add('Maple'),b=await f.add('Slate');
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-01-01T12:00:00+07:00')});
 for(const [netKg,occurredAt] of [['100','2026-01-01T11:59:00+07:00'],['50','2026-01-01T12:01:00+07:00']]){
  const id=await f.draft('receipt',{supplierId:a,netKg,occurredAt});
  assert.equal((await f.doc('confirm',{id})).status,200);
 }
 const review=await f.mergePreview(a,b);
 const requestId=randomUUID();
 const payload={id:a,targetId:b,reason:'duplicate',previewToken:review.body.previewToken};
 const merge=(data:typeof payload,request=requestId)=>f.call(f.supplierPath,'POST',{requestId:request,revision:review.body.revision,action:'merge',payload:data});
 t.mock.timers.setTime(Date.parse('2026-01-01T12:01:00+07:00'));
 const rejected=await merge(payload);
 assert.equal(rejected.status,409);
 assert.match(rejected.body.error,/ตรวจยอดและเอกสารก่อนรวมอีกครั้ง/);
 assert.equal((await f.call('/raw-clay/state')).body.revision,review.body.revision);
 const refreshed=await f.mergePreview(a,b);
 assert.deepEqual(refreshed.body.stock.map((s:any)=>s.balanceKg),['150.000']);
 assert.notEqual(refreshed.body.previewToken,review.body.previewToken);
 assert.equal((await merge({...payload,previewToken:undefined},randomUUID())).status,409);
 const approved={...payload,previewToken:refreshed.body.previewToken};
 const saved=await merge(approved);assert.equal(saved.status,200,JSON.stringify(saved.body));
 t.mock.timers.setTime(Date.parse('2026-01-01T12:02:00+07:00'));
 assert.deepEqual((await merge(approved)).body,saved.body);
 assert.equal((await merge(payload)).status,409);
 const history=(await f.call('/raw-clay/suppliers/'+a+'/history')).body.history;
 assert.deepEqual(history.find((h:any)=>h.action==='merge').stockBefore,refreshed.body.stock);
});
test('detail histories and balances share the revision even if another write commits between reads',async t=>{
 const f=await fixture(t);const a=await f.add('Maple');
 const receipt=await f.draft('receipt',{supplierId:a});assert.equal((await f.doc('confirm',{id:receipt})).status,200);
 const id=await f.draft('adjustment',{supplierId:a,countedKg:'50',reason:'count'});assert.equal((await f.doc('confirm',{id})).status,200);
 const expected=(await f.call('/raw-clay/documents/'+id)).body;
 let interleaved=false;
 const db={async query(sql:string,values:unknown[]){
  const rows=await f.pool.query(sql,values);
  if(!interleaved&&sql.includes('raw_clay_state')){
   interleaved=true;
   assert.equal((await f.doc('correct',{id:receipt,data:{...f.data,supplierId:a,netKg:'120'},reason:'new version'})).status,200);
  }
  return rows;
 }};
 const {detail}=await import('../src/raw-clay/store.js');
 const result=await detail(db as any,id);assert.equal(interleaved,true);
 assert.deepEqual(JSON.parse(JSON.stringify(result)),expected);
 const fresh=(await f.call('/raw-clay/documents/'+id)).body;assert.equal(fresh.currentMovement.deltaKg,'-70.000');
});

test('preview keeps its captured revision and balances when a correction commits after the ledger read',async t=>{
 const f=await fixture(t);const a=await f.add('Maple');
 const id=await f.draft('receipt',{supplierId:a});
 const confirmed=await f.doc('confirm',{id});assert.equal(confirmed.status,200);
 const revision=f.revision();
 const data={...confirmed.body.document.data,netKg:'120'};
 let interleaved=false;
 const db={async query(sql:string,values:unknown[]){
  const rows=await f.pool.query(sql,values);
  if(!interleaved&&sql.includes('raw_clay_state')){
   interleaved=true;
   assert.equal((await f.doc('correct',{id,data:{...data,netKg:'110'},reason:'revision advances'})).status,200);
  }
  return rows;
 }};
 const {correctionPreview}=await import('../src/raw-clay/store.js');
 const result=await correctionPreview(db as any,{id,data,revision},()=>assert.fail('receipt does not require adjustment permission'));
 assert.equal(interleaved,true);
 assert.equal(result.revision,revision);
 assert.deepEqual(result.before.map(s=>s.balanceKg),['100.000']);
 assert.deepEqual(result.after.map(s=>s.balanceKg),['120.000']);
 assert.equal((await f.preview(id,data,undefined,revision)).status,409);
 assert.deepEqual((await f.preview(id,data)).body.before.map((s:any)=>s.balanceKg),['110.000']);
});
