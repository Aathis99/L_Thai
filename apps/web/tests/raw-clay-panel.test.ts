import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {loadBindings,transformSync} from 'next/dist/build/swc/index.js';

// Exercise the real panel handlers across rerenders; child screens remain React elements.
let slots:any[]=[],cursor=0,effects:(()=>void)[]=[];
const hooks={
 useState(initial:any){const i=cursor++,owner=slots;if(!(i in owner))owner[i]=initial;return [owner[i],(value:any)=>{owner[i]=typeof value==='function'?value(owner[i]):value;}];},
 useRef(initial:any){const i=cursor++;return slots[i]??=( {current:initial});},
 useCallback(fn:any,deps:any[]){const i=cursor++;if(!slots[i]||deps.some((d,j)=>d!==slots[i].deps[j]))slots[i]={fn,deps};return slots[i].fn;},
 useEffect(fn:any,deps:any[]){const i=cursor++;if(!slots[i]||deps.some((d,j)=>d!==slots[i][j])){slots[i]=deps;effects.push(fn);}},
};
(globalThis as any).__clayPanelHooks=hooks;
await loadBindings();
registerHooks({
 resolve(specifier,context,next){
  if(specifier==='react'&&/\/raw-clay\/(panel|form|supplier-manager)\.tsx$/.test(context.parentURL??''))return {url:'data:text/javascript,'+encodeURIComponent('const h=globalThis.__clayPanelHooks;export const {useState,useRef,useCallback,useEffect}=h;'),shortCircuit:true};
  if(specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier)&&context.parentURL)for(const suffix of ['.tsx','.ts']){const url=new URL(specifier+suffix,context.parentURL);if(existsSync(url))return next(url.href,context);}
  return next(specifier,context);
 },
 load(url,context,next){if(url.endsWith('.tsx'))return {format:'module',shortCircuit:true,source:transformSync(readFileSync(fileURLToPath(url),'utf8'),{filename:fileURLToPath(url),jsc:{parser:{syntax:'typescript',tsx:true},transform:{react:{runtime:'automatic'}}},module:{type:'es6'}}).code};return next(url,context);},
});
const {default:Panel}=await import('../src/components/raw-clay/panel.tsx');
const {default:Form}=await import('../src/components/raw-clay/form.tsx');
const {default:SupplierManager}=await import('../src/components/raw-clay/supplier-manager.tsx');
function nodes(tree:any):any[]{return !tree?[]:Array.isArray(tree)?tree.flatMap(nodes):typeof tree==='object'?[tree,...nodes(tree.props?.children),...nodes(tree.props?.action),...(['Weight','StockPreviewStatus'].includes(tree.type?.name)?nodes(tree.type(tree.props)):[])]:[];}
function label(tree:any):string{return !tree?'':Array.isArray(tree)?tree.map(label).join(''):typeof tree==='object'?label(tree.type?.name==='StockPreviewStatus'?tree.type(tree.props):tree.type?.name==='InlineAlert'?[tree.props?.title,tree.props?.detail?`: ${tree.props.detail}`:'',tree.props?.children]:tree.props?.children):String(tree);}
function button(tree:any,text:string){const found=nodes(tree).find(n=>n.type==='button'&&label(n)===text);assert.ok(found,'button '+text);return found;}
function editor(tree:any){const found=nodes(tree).find(n=>n.type?.name==='ClayForm');assert.ok(found,'editor');return found.props;}
const suppliers=[
 {id:7,name:'Sample North',accepting:false,mergedInto:null,version:2},
 {id:9,name:'Sample South',accepting:true,mergedInto:null,version:1},
 {id:10,name:'Sample Old',accepting:false,mergedInto:9,version:2},
];
const stock=[
 {clayTypeId:4,clayColorId:8,supplierId:7,receivedKg:'0.000',issuedKg:'0.000',adjustmentKg:'12.125',balanceKg:'12.125',openingKg:'0.000'},
 {clayTypeId:4,clayColorId:8,supplierId:9,receivedKg:'91.000',issuedKg:'0.000',adjustmentKg:'0.000',balanceKg:'91.000',openingKg:'0.000'},
];
const masters={suppliers,stock,summary:stock,clay_types:[{id:4,code:'COLORED',name:'ดินสี',active:true}],clay_colors:[{id:8,code:'R',name:'สีแดง',active:true}],employees:[]};
async function setup(permissions=['read','record','confirm','correct','adjust'],loadFull?:()=>Promise<{stock:typeof stock}>){
 slots=[];effects=[];
 let revision=1,doc:any={id:1,kind:'receipt',number:'RC-1',status:'draft',version:1,data:{supplierId:9,supplier:'S',billNumber:'B',documentDate:'2026-01-01',plateOut:'A1',notes:'v1'},imageIds:[1],actor:'A'};
 const posts:any[]=[],previews:any[]=[];let failure:number|undefined,malformed=false,commits=0;
 const api:any=async(path:string,method='GET',body?:any)=>{
  if(path==='/raw-clay/preview'){
   previews.push(structuredClone(body));
   if(body.revision!==revision)throw Object.assign(Error('stale'),{status:409});
   return {revision,before:stock,after:stock,movements:[]};
  }
  if(method==='POST'){
   posts.push(structuredClone(body));
   const existing=posts.slice(0,-1).find(p=>p.requestId===body.requestId);
   if(existing)return {revision,document:doc};
   if(body.revision!==revision)throw Object.assign(Error('stale'),{status:409});
   doc={...doc,data:body.payload.data??doc.data,version:doc.version+1};revision++;commits++;
   if(failure)throw Object.assign(Error('gateway'),{status:failure});
   if(malformed)return {error:'invalid success'};
   return {revision,document:doc};
  }
  if(path.startsWith('/raw-clay/duplicates'))return {documents:[]};
  if(path.startsWith('/raw-clay/documents/'))return {revision,document:structuredClone(doc),history:[],currentMovement:null,movementHistory:[]};
  if(path==='/raw-clay/state?pageSize=1'&&loadFull)return loadFull();
  const supplierId=new URL(path,'http://test').searchParams.get('supplierId');
  return {revision,documents:[structuredClone(doc)],total:1,page:1,pageSize:30,...masters,stock:supplierId?stock.filter(p=>p.supplierId===Number(supplierId)):stock};
 };
 const user:any={permissions:permissions.map(p=>'raw_clay.'+p)};
 const render=()=>{cursor=0;return Panel({api,user});};
 async function flushEffects(){render();for(const effect of effects.splice(0))effect();await new Promise(r=>setImmediate(r));}
 await flushEffects();
 return {render,flushEffects,posts,previews,commits:()=>commits,change(){revision++;doc={...doc,version:doc.version+1,data:{...doc.data,notes:'v2'},imageIds:[2]};},confirm(){doc={...doc,status:'confirmed'};},fail(status:number){failure=status;},malformed(){malformed=true;}};
}
test('reconciliation close and reopen cannot pair stale detail with fresh state revision',async()=>{
 const h=await setup();button(h.render(),'รับเข้า').props.onClick();await button(h.render(),'เปิด / ประวัติ').props.onClick();button(h.render(),'แก้ร่าง').props.onClick();
 h.change();assert.equal(await editor(h.render()).onSave({action:'save',payload:{id:1,data:{notes:'mine'}}}),false);
 await editor(h.render()).onReload();editor(h.render()).onClose();
 const tree=h.render();assert.equal(nodes(tree).find(n=>n.type?.name==='DocumentFacts').props.doc.version,2);button(tree,'แก้ร่าง').props.onClick();assert.equal(await editor(h.render()).onSave({action:'save',payload:{id:1,data:{notes:'v2 edited'}}}),true);
 assert.equal(h.posts.at(-1).revision,2);
});
test('global refresh never silently rebases an already-open stale detail',async()=>{
 const h=await setup();button(h.render(),'รับเข้า').props.onClick();await button(h.render(),'เปิด / ประวัติ').props.onClick();h.change();await button(h.render(),'โหลดล่าสุด').props.onClick();button(h.render(),'แก้ร่าง').props.onClick();
 assert.equal(await editor(h.render()).onSave({action:'save',payload:{id:1,data:{notes:'old overwrite'}}}),false);
 assert.equal(h.posts[0].revision,1);
});
for(const outcome of [500,504,502,408,'malformed'] as const)test(`committed ${outcome} response retains request through reload and edited retry`,async()=>{
 const h=await setup();if(outcome==='malformed')h.malformed();else h.fail(outcome);
 button(h.render(),'รับเข้า').props.onClick();
 button(h.render(),'＋ เพิ่มรับเข้า').props.onClick();
 assert.equal(await editor(h.render()).onSave({action:'save',payload:{kind:'receipt',data:{notes:'original'}}}),false);
 await button(h.render(),'โหลดล่าสุด').props.onClick();
 assert.equal(await editor(h.render()).onSave({action:'save',payload:{kind:'receipt',data:{notes:'changed'}}}),true);
 assert.deepEqual(h.posts[1],h.posts[0]);assert.equal(h.commits(),1);
});

for(const mode of ['confirm','cancel'] as const)test('global refresh keeps captured detail revision for '+mode,async()=>{
 const h=await setup();button(h.render(),'รับเข้า').props.onClick();await button(h.render(),'เปิด / ประวัติ').props.onClick();h.change();await button(h.render(),'โหลดล่าสุด').props.onClick();
 if(mode==='confirm')await button(h.render(),'ยืนยันรายการนี้').props.onClick();else {button(h.render(),'ยกเลิกรายการพร้อมเหตุผล').props.onClick();const form=nodes(h.render()).find(n=>n.type==='form');const OriginalFormData=globalThis.FormData;try{globalThis.FormData=class {get(){return 'reason';}} as any;await form.props.onSubmit({preventDefault(){},currentTarget:{}});}finally{globalThis.FormData=OriginalFormData;}}
 assert.equal(h.posts[0].revision,1);assert.equal(h.commits(),0);
});

test('stock opens on supplier groups and direct issue and count target one stopped supplier pile',async()=>{
 const h=await setup();
 const tree=h.render();
 assert.equal(button(tree,'สต็อกวัตถุดิบ').props['aria-pressed'],true);
 const grouped=nodes(tree).find(n=>n.type?.name==='StockGroups'&&!n.props.period);
 assert.ok(grouped);
 const view=grouped.type(grouped.props);
 const north=nodes(view).find(n=>n.type==='article'&&label(n).includes('Sample North'));
 const south=nodes(view).find(n=>n.type==='article'&&label(n).includes('Sample South'));
 assert.match(label(north),/หยุดรับเข้า.*สีแดง.*12\.125/);
 assert.match(label(south),/สีแดง.*91/);
 button(north,'เบิก').props.onClick();
 assert.deepEqual(editor(h.render()).prefill,{supplierId:7,clayTypeId:4,clayColorId:8});
 editor(h.render()).onClose();
 button(north,'ตรวจนับ').props.onClick();
 assert.equal(editor(h.render()).kind,'adjustment');
 assert.deepEqual(editor(h.render()).prefill,{supplierId:7,clayTypeId:4,clayColorId:8});
});

function renderForm(props:any){
 cursor=0;
 return Form({state:masters,kind:'receipt',stockForPile:()=>stock,onSave:async()=>false,onClose(){},onReload:async()=>{},onRetry(){},...props} as any);
}
function supplierChoices(tree:any){
 const choice=nodes(tree).find(n=>n.props?.name==='supplierId');
 assert.ok(choice,'supplier select');
 return choice.props.options.map((entry:any)=>Number(entry.value));
}
test('receipt, issue and corrected receipt offer the proper supplier origins',()=>{
 slots=[];assert.deepEqual(supplierChoices(renderForm({})),[9]);
 slots=[];assert.deepEqual(supplierChoices(renderForm({kind:'issue'})),[7,9]);
 slots=[];assert.deepEqual(supplierChoices(renderForm({document:{status:'confirmed',data:{supplierId:7},imageIds:[]}})),[7,9,10]);
});

test('receipt supplier creation keeps the existing form key and advances only the captured editor revision',async()=>{
 const h=await setup();
 button(h.render(),'รับเข้า').props.onClick();
 button(h.render(),'＋ เพิ่มรับเข้า').props.onClick();
 const opening=nodes(h.render()).find(n=>n.type?.name==='ClayForm');
 assert.ok(opening.props.onAddSupplier);
 opening.props.onAddSupplier();
 const withManager=h.render();
 const manager=nodes(withManager).find(n=>n.type?.name==='SupplierManager');
 assert.ok(manager);
 assert.equal(manager.props.revision,1);
 assert.equal(nodes(opening).includes(manager),false);
 assert.equal(nodes(withManager).find(n=>n.type?.name==='ClayForm').key,opening.key);
 h.change();
 const created={id:12,name:'Sample East',accepting:true,mergedInto:null,version:1};
 await manager.props.onSaved({revision:2,suppliers:[...suppliers,created]},{revision:1,action:'create',payload:{name:created.name}},created);
 assert.equal(nodes(h.render()).find(n=>n.type?.name==='ClayForm').key,opening.key);
 assert.equal(editor(h.render()).addedSupplierId,12);
 assert.equal(await editor(h.render()).onSave({action:'save',payload:{kind:'receipt',data:{supplierId:12,notes:'kept draft'}}}),true);
 assert.equal(h.posts[0].revision,2);
});

test('stale inline supplier request keeps the editor revision until explicit reconciliation',async()=>{
 const h=await setup();
 button(h.render(),'รับเข้า').props.onClick();
 button(h.render(),'＋ เพิ่มรับเข้า').props.onClick();
 const initial=nodes(h.render()).find(n=>n.type?.name==='ClayForm');
 initial.props.onAddSupplier();
 const manager=nodes(h.render()).find(n=>n.type?.name==='SupplierManager').props;
 h.change();
 manager.onStale();
 manager.onClose();
 const before=nodes(h.render()).find(n=>n.type?.name==='ClayForm');
 assert.equal(before.props.conflict,true);
 assert.equal(before.props.revision,1);
 assert.equal(before.key,initial.key);
 await before.props.onReload();
 const after=nodes(h.render()).find(n=>n.type?.name==='ClayForm');
 assert.equal(after.props.conflict,false);
 assert.equal(after.props.revision,2);
 assert.equal(after.key,initial.key);
 assert.equal(h.posts.length,0);
});

test('new supplier selection preserves files already chosen in the receipt form',()=>{
 slots=[];
 const file=new File(['example'],'ticket.png',{type:'image/png'});
 const view=renderForm({});
 nodes(view).find(n=>n.props?.type==='file').props.onChange({target:{files:[file],value:'ticket.png'}});
 const after=renderForm({addedSupplierId:9});
 assert.match(label(after),/ticket\.png/);
 assert.equal(nodes(after).find(n=>n.props?.name==='supplierId').props.value,'9');
 assert.match(label(after),/ภาพหลักฐาน 1\/3 รูป/);
});

test('read-only stock users have supplier history access without write controls',async()=>{
 const h=await setup(['read']);
 const tree=h.render();
 const grouped=nodes(tree).find(n=>n.type?.name==='StockGroups'&&!n.props.period);
 assert.ok(grouped);
 assert.equal(nodes(grouped.type(grouped.props)).some(n=>n.type==='button'&&['เบิก','ตรวจนับ'].includes(label(n))),false);
 button(tree,'ทะเบียนผู้ขาย').props.onClick();
 const manager=nodes(h.render()).find(n=>n.type?.name==='SupplierManager');
 assert.equal(manager.props.canRecord,false);
 assert.equal(manager.props.canManage,false);
});

async function submit(tree:any,fields:Record<string,string>,action='save'){
 const form=nodes(tree).find(n=>n.type==='form');
 assert.ok(form);
 const supplied=new FormData();
 for(const [name,value] of Object.entries({...fields,submitAction:action}))supplied.set(name,value);
 const Original=globalThis.FormData;
 try{
  globalThis.FormData=class {constructor(){return supplied;}} as any;
  await form.props.onSubmit({preventDefault(){},currentTarget:{},nativeEvent:{}});
 }finally{globalThis.FormData=Original;}
}

for(const [id,status] of [[7,/Sample North · หยุดรับเข้า/],[10,/Sample Old · รวมกับ Sample South/]] as const){
 test(`draft receipt keeps unavailable supplier ${id} visible and requires an eligible replacement`,async()=>{
  slots=[];
  const saved:any[]=[];
  const props={document:{id:1,status:'draft',data:{supplierId:id},imageIds:[1]},canConfirm:true,onSave:async(command:any)=>{saved.push(command);return false;}};
  const view=renderForm(props);
  const choice=nodes(view).find(n=>n.props?.name==='supplierId');
  await submit(view,{supplierId:choice.props.value,notes:'edit only'});
  assert.equal(saved.length,0);
  assert.equal(choice.props.value,String(id));
  assert.match(choice.props.options.find((o:any)=>o.value===id).label,status);
  assert.equal(button(view,'บันทึกร่าง').props.disabled,true);
  assert.equal(button(view,'บันทึกและยืนยัน').props.disabled,true);
  await submit(renderForm(props),{supplierId:'',notes:'edit only'});
  assert.equal(saved.length,0);
  choice.props.onChange('9');
  await submit(renderForm(props),{supplierId:'9',notes:'edit only'});
  assert.equal(saved[0].payload.data.supplierId,9);
  assert.deepEqual(saved[0].payload.images,[{id:1}]);
 });
}

test('partial receipts can stay unsourced and reopening an original supplier permits draft save',async()=>{
 slots=[];
 const saved:any[]=[];
 const onSave=async(command:any)=>{saved.push(command);return false;};
 await submit(renderForm({onSave}),{notes:'partial'});
 assert.equal(saved[0].payload.data.supplierId,undefined);
 slots=[];
 const props={document:{status:'draft',data:{supplierId:7},imageIds:[]},onSave};
 renderForm(props);
 const reopened={...masters,suppliers:suppliers.map(s=>s.id===7?{...s,accepting:true}:s)};
 const view=renderForm({...props,state:reopened});
 const choice=nodes(view).find(n=>n.props?.name==='supplierId');
 await submit(view,{supplierId:choice.props.value,notes:'edit only'});
 assert.equal(saved[1].payload.data.supplierId,7);
});

test('filtered stock previews issue and count while full stock is pending, then offers retry outside the filter',async()=>{
 let failFull!:(cause:Error)=>void;
 let attempts=0;
 const h=await setup(undefined,()=>++attempts===1?new Promise((_resolve,reject)=>{failFull=reject;}):Promise.resolve({stock}));
 const filter=nodes(h.render()).find(n=>n.type==='select'&&label(n).includes('Sample North'));
 filter.props.onChange({target:{value:'7'}});
 await h.flushEffects();
 const groups=nodes(h.render()).find(n=>n.type?.name==='StockGroups'&&!n.props.period);
 const pile=groups.props.items[0];
 const draft={id:1,status:'draft',data:{},imageIds:[]};
 groups.props.onIssue(pile);
 const issue={...editor(h.render()),document:draft};
 groups.props.onCount(pile);
 const count=editor(h.render());

 const panelSlots=slots;
 slots=[];
 const view=renderForm(issue);
 nodes(view).find(n=>n.props?.name==='quantityKg'&&n.props?.onChange).props.onChange({target:{value:'2'}});
 assert.match(label(renderForm(issue)),/12\.125 กก\..*10\.125 กก\./);
 const issueSlots=slots;
 slots=[];
 const countView=renderForm(count);
 nodes(countView).find(n=>n.props?.name==='countedKg'&&n.props?.onChange).props.onChange({target:{value:'11'}});
 assert.match(label(renderForm(count)),/12\.125 กก\..*11\.000 กก\./);
 slots=issueSlots;
 nodes(renderForm(issue)).find(n=>n.props?.name==='supplierId').props.onChange('9');
 assert.match(label(renderForm(issue)),/กำลังโหลดยอด/);
 assert.doesNotMatch(label(renderForm(issue)),/คงเหลือปัจจุบัน/);
 assert.equal(button(renderForm(issue),'บันทึกและยืนยัน').props.disabled,true);
 assert.equal(button(renderForm(issue),'บันทึกร่าง').props.disabled,false);
 failFull(Error('failed'));
 await new Promise(r=>setImmediate(r));
 slots=panelSlots;
 groups.props.onIssue(pile);
 const failed={...editor(h.render()),document:draft};
 slots=issueSlots;
 const failedView=renderForm(failed);
 assert.match(label(failedView),/โหลดยอด.*ไม่สำเร็จ/);
 assert.doesNotMatch(label(failedView),/คงเหลือปัจจุบัน/);
 const retry=button(failedView,'ลองโหลดยอดอีกครั้ง');
 slots=panelSlots;
 await retry.props.onClick();
 await new Promise(r=>setImmediate(r));
 const recovered={...editor(h.render()),document:draft};
 slots=issueSlots;
 assert.match(label(renderForm(recovered)),/91\.000 กก\..*89\.000 กก\./);
 assert.equal(button(renderForm(recovered),'บันทึกและยืนยัน').props.disabled,false);
});

test('issue and count preview use the selected pile and exact tonne arithmetic',()=>{
 slots=[];
 const props={kind:'issue',prefill:{supplierId:7,clayTypeId:4,clayColorId:8}};
 let view=renderForm(props);
 const input=nodes(view).find(n=>n.props?.name==='quantityKg'&&n.props?.onChange);
 assert.ok(input);
 input.props.onChange({target:{value:'0.002125'}});
 view=renderForm(props);
 const unit=nodes(view).find(n=>n.props?.name==='quantityKg_unit');
 unit.props.onChange({target:{value:'t'}});
 assert.match(label(renderForm(props)),/12\.125 กก\..*10\.000 กก\./);
 const choice=nodes(renderForm(props)).find(n=>n.props?.name==='supplierId');
 choice.props.onChange('9');
 assert.match(label(renderForm(props)),/91\.000 กก\..*88\.875 กก\./);
 slots=[];
 const count={...props,kind:'adjustment'};
 view=renderForm(count);
 nodes(view).find(n=>n.props?.name==='countedKg'&&n.props?.onChange).props.onChange({target:{value:'0'}});
 assert.match(label(renderForm(count)),/12\.125 กก\..*0\.000 กก\./);
});

test('correction submits only after a successful preview for the same fields and revision',async()=>{
 slots=[];
 const calls:string[]=[];
 const props={kind:'issue',revision:1,document:{status:'confirmed',data:{supplierId:7,clayTypeId:4,clayColorId:8},imageIds:[]},onPreview:async(command:any)=>{calls.push('preview:'+command.payload.data.quantityKg);return {revision:1,before:stock,after:stock,movements:[]};},onSave:async(command:any)=>{calls.push('save:'+command.payload.data.quantityKg);return true;}};
 const fields={clayTypeId:'4',clayColorId:'8',supplierId:'7',employeeId:'1',quantityKg:'3',occurredAt_date:'2026-11-26',occurredAt_hour:'12',occurredAt_minute:'00',reason:'ตรวจเอกสาร'};
 await submit(renderForm(props),fields,'preview');
 assert.deepEqual(calls,['preview:3']);
 await submit(renderForm(props),{...fields,quantityKg:'4'});
 assert.deepEqual(calls,['preview:3','preview:4']);
 await submit(renderForm(props),{...fields,quantityKg:'4'});
 assert.deepEqual(calls,['preview:3','preview:4','save:4']);
 await submit(renderForm({...props,revision:2}),{...fields,quantityKg:'4'});
 assert.deepEqual(calls,['preview:3','preview:4','save:4','preview:4']);
});

test('split opening correction can review and update notes without a supplier',async()=>{
 slots=[];
 const calls:any[]=[];
 const props={
  kind:'adjustment',revision:1,document:{id:1,status:'confirmed',data:{clayTypeId:4,clayColorId:8,countedKg:'103.125',openingAllocations:[{supplierId:7,countedKg:'12.125'},{supplierId:9,countedKg:'91.000'}]},imageIds:[]},
  onPreview:async()=>({revision:1,before:stock,after:stock,movements:[]}),
  onSave:async(command:any)=>{calls.push(command);return true;},
 };
 const fields={clayTypeId:'4',clayColorId:'8',employeeId:'1',countedKg:'103.125',adjustmentReason:'ยอดตั้งต้น',reason:'แก้หมายเหตุ',notes:'อ้างอิงต้นฉบับ'};
 const view=renderForm(props);
 assert.equal(nodes(view).some(n=>n.props?.name==='supplierId'),false);
 await submit(view,fields,'preview');
 await submit(renderForm(props),fields);
 assert.equal(calls[0].payload.data.supplierId,undefined);
 assert.equal(calls[0].payload.data.countedKg,'103.125');
 assert.equal(calls[0].payload.data.notes,'อ้างอิงต้นฉบับ');
});

test('a stale correction preview sends only replay input and keeps the editor for reconciliation',async()=>{
 const h=await setup();
 h.confirm();
 button(h.render(),'รับเข้า').props.onClick();
 await button(h.render(),'เปิด / ประวัติ').props.onClick();
 button(h.render(),'แก้ไขพร้อมเหตุผล').props.onClick();
 const opening=nodes(h.render()).find(n=>n.type?.name==='ClayForm');
 h.change();
 const data={...opening.props.document.data,supplierId:7,notes:'เก็บข้อความนี้'};
 const preview=await opening.props.onPreview({action:'correct',payload:{id:1,data,images:[{id:1}],reason:'ตรวจเอกสาร'}});
 assert.equal(preview,null);
 assert.deepEqual(h.previews,[{revision:1,id:1,data}]);
 const after=nodes(h.render()).find(n=>n.type?.name==='ClayForm');
 assert.equal(after.key,opening.key);
 assert.equal(after.props.conflict,true);
 assert.equal(after.props.revision,1);
 assert.equal(h.posts.length,0);
});

function renderManager(props:any){
 cursor=0;
 return SupplierManager({state:masters,revision:1,canRecord:true,canManage:false,onClose(){},onSaved(){},onStale(){},onRefresh:async()=>null,...props} as any);
}
function fieldChange(tree:any,field:string,value:string){
 const input=nodes(tree).find(n=>n.props?.label===field);
 assert.ok(input,field);
 input.props.onChange({target:{value}});
}
function acknowledge(tree:any){
 const input=nodes(tree).find(n=>n.props?.type==='checkbox');
 assert.ok(input,'confirmation checkbox');
 input.props.onChange({target:{checked:true}});
}
test('supplier creation sends explicit similar-name acknowledgment and retries the identical uncertain request',async()=>{
 slots=[];
 const sent:any[]=[];
 const created={id:12,name:'Sample Nort',accepting:true,mergedInto:null,version:1};
 const saved:any[]=[];
 const props={inline:true,api:async(path:string,method:string,body:any)=>{
  assert.equal(path,'/raw-clay/suppliers/action');assert.equal(method,'POST');sent.push(structuredClone(body));
  if(sent.length===1)throw Object.assign(Error('พบชื่อผู้ขายคล้ายกัน: Sample North'),{status:422});
  if(sent.length===2)throw Object.assign(Error('gateway'),{status:504});
  return {revision:2,suppliers:[...suppliers,created]};
 },onSaved:(...args:any[])=>saved.push(args)};
 fieldChange(renderManager(props),'ชื่อผู้ขาย',created.name);
 await submit(renderManager(props),{});
 assert.match(label(renderManager(props)),/คล้ายกัน: Sample North/);
 await submit(renderManager(props),{});
 assert.equal(sent.length,1);
 acknowledge(renderManager(props));
 await submit(renderManager(props),{});
 assert.equal(sent[0].payload.allowSimilar,undefined);
 assert.equal(sent[1].payload.allowSimilar,true);
 assert.notEqual(sent[1].requestId,sent[0].requestId);
 await button(renderManager(props),'ลองคำขอเดิมอีกครั้ง').props.onClick();
 assert.deepEqual(sent[2],sent[1]);
 assert.equal(saved[0][2].id,12);
});

test('merge uses the displayed preview token and asks for a new review after stock changes',async()=>{
 slots=[];
 const sent:any[]=[],requests:string[]=[];
 let previewRevision=4;
 let previewToken='preview-4';
 const props={inline:false,canManage:true,onRefresh:async()=>({...masters,revision:5}),api:async(path:string,_method:string,body:any)=>{
  requests.push(path);
  if(body){
   sent.push(structuredClone(body));
   if(sent.length===1)throw Object.assign(Error('ข้อมูลเปลี่ยนแล้ว กรุณาโหลดข้อมูลล่าสุด'),{status:409});
   if(sent.length===2)throw Object.assign(Error('ยอดก่อนรวมเปลี่ยนแล้ว กรุณาตรวจยอดและเอกสารก่อนรวมอีกครั้ง'),{status:409});
   return {revision:6,suppliers};
  }
  return {revision:previewRevision,previewToken,source:suppliers[0],target:suppliers[1],stock,total:1,documents:[{id:31,number:'RA-TEST',kind:'adjustment',status:'confirmed',data:{occurredAt:'2026-11-25T23:00:00+07:00'}}]};
 }};
 button(renderManager(props),'รวมผู้ขาย').props.onClick();
 nodes(renderManager(props)).find(n=>n.props?.name==='targetId').props.onChange('9');
 await button(renderManager(props),'ตรวจยอดและเอกสารก่อนรวม').props.onClick();
 assert.match(requests[0],/id=7&targetId=9$/);
 assert.match(label(renderManager(props)),/RA-TEST/);
 fieldChange(renderManager(props),'เหตุผลที่รวมผู้ขาย','ตรวจใบรับของทั้งสองชื่อแล้ว');
 await submit(renderManager(props),{});
 assert.equal(sent.length,0);
 acknowledge(renderManager(props));
 await submit(renderManager(props),{});
 assert.deepEqual(sent[0].payload,{id:7,targetId:9,reason:'ตรวจใบรับของทั้งสองชื่อแล้ว',previewToken:'preview-4'});
 assert.equal(sent[0].revision,4);
 await submit(renderManager(props),{});
 assert.equal(sent.length,1);
 await button(renderManager(props),'ตรวจทะเบียนล่าสุดก่อนส่งอีกครั้ง').props.onClick();
 previewRevision=5;
 previewToken='preview-5';
 await button(renderManager(props),'ตรวจยอดและเอกสารก่อนรวม').props.onClick();
 assert.equal(nodes(renderManager(props)).find(n=>n.props?.label==='เหตุผลที่รวมผู้ขาย').props.value,'ตรวจใบรับของทั้งสองชื่อแล้ว');
 acknowledge(renderManager(props));
 await submit(renderManager(props),{});
 assert.equal(sent[1].revision,5);
 assert.equal(sent[1].payload.previewToken,'preview-5');
 await submit(renderManager(props),{});
 assert.equal(sent.length,2);
 previewToken='preview-5-fresh';
 await button(renderManager(props),'ตรวจยอดและเอกสารก่อนรวม').props.onClick();
 assert.equal(nodes(renderManager(props)).find(n=>n.props?.label==='เหตุผลที่รวมผู้ขาย').props.value,'ตรวจใบรับของทั้งสองชื่อแล้ว');
 acknowledge(renderManager(props));
 await submit(renderManager(props),{});
 assert.equal(sent[2].revision,5);
 assert.equal(sent[2].payload.previewToken,'preview-5-fresh');
});
