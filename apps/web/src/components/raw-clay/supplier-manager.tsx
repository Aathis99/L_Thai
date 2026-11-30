import {useRef,useState} from 'react';
import {splitAlertCopy} from '../../lib/alerts';
import {createClayRequestId,displayClayTime,kindLabels,normalizeClayName,statusLabels,type ClayDocument,type ClayState,type ClayStock,type ClaySupplier,type ClaySupplierAction,type ClaySupplierCommand,type ClaySupplierResult} from '../../lib/raw-clay';
import type {Api} from '../../lib/types';
import {InlineAlert} from '../alert/inline-alert';
import {Field} from '../fields';
import {Choice,Modal} from '../pressing/shared';
import {StockGroups,supplierStatus} from './stock';

const actionLabels:Record<ClaySupplierAction,string>={create:'เพิ่มผู้ขาย',rename:'แก้ชื่อ', 'set-accepting':'เปลี่ยนสถานะรับเข้า',delete:'ลบผู้ขาย',merge:'รวมผู้ขาย'};
type SupplierHistory={revision:number;action:ClaySupplierAction;supplierId:number;actor:string;at:string;reason:string;beforeValue:ClaySupplier|null;afterValue:ClaySupplier|null;stockBefore:ClayStock[]|null;stockAfter:ClayStock[]|null};
type MergePreview={revision:number;source:ClaySupplier;target:ClaySupplier;stock:ClayStock[];documents:ClayDocument[];total:number;previewToken:string};
type Operation={action:ClaySupplierAction;supplier?:ClaySupplier};
type SupplierRequest=ClaySupplierCommand&{requestId:string};
const rejectedStatuses=[400,401,403,404,409,413,422];

export default function SupplierManager({api,state,revision,inline,canRecord,canManage,onClose,onSaved,onStale,onRefresh}:{
 api:Api;
 state:ClayState;
 revision:number;
 inline:boolean;
 canRecord:boolean;
 canManage:boolean;
 onClose:()=>void;
 onSaved:(result:ClaySupplierResult,command:ClaySupplierCommand,created?:ClaySupplier)=>void;
 onStale:()=>void;
 onRefresh:()=>Promise<ClayState|null>;
}){
 const [operation,setOperation]=useState<Operation|null>(inline?{action:'create'}:null);
 const [captured,setCaptured]=useState(revision);
 const [name,setName]=useState(''),[targetId,setTargetId]=useState(''),[reason,setReason]=useState('');
 const [confirmed,setConfirmed]=useState(false),[similar,setSimilar]=useState(false),[stale,setStale]=useState(false);
 const [preview,setPreview]=useState<MergePreview|null>(null);
 const [history,setHistory]=useState<{supplier:ClaySupplier;entries:SupplierHistory[]}|null>(null);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
 const pending=useRef<SupplierRequest|null>(null), inFlight=useRef(false);
 const locked=busy||uncertain;
 const supplier=operation?.supplier, action=operation?.action;
 const title=action==='set-accepting'?(supplier?.accepting?'หยุดรับเข้า':'เปิดรับเข้า'):action&&actionLabels[action];

 function start(next:Operation|null){
  setOperation(next);setHistory(null);setName(next?.supplier?.name??'');setTargetId('');setReason('');
  setPreview(null);setConfirmed(false);setSimilar(false);setError('');
 }
 async function read<T>(path:string,accept:(result:T)=>void){
  if(inFlight.current||pending.current)return;
  inFlight.current=true;setBusy(true);setError('');
  try{accept(await api<T>(path));}
  catch(cause){setError((cause as Error).message);}
  finally{inFlight.current=false;setBusy(false);}
 }
 async function send(command:ClaySupplierCommand){
  if(inFlight.current)return;
  const body=pending.current??{...structuredClone(command),requestId:createClayRequestId()};
  pending.current=body;inFlight.current=true;setBusy(true);setError('');
  try{
   const result=await api<ClaySupplierResult>('/raw-clay/suppliers/action','POST',body);
   const created=body.action==='create'&&Array.isArray(result?.suppliers)?
    result.suppliers.find(s=>s.accepting&&!s.mergedInto&&normalizeClayName(s.name)===normalizeClayName(body.payload.name??'')):undefined;
   if(result?.revision!==body.revision+1||!Array.isArray(result.suppliers)||(body.action==='create'&&!created))throw Error('เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง');
   pending.current=null;setUncertain(false);
   onSaved(result,body,created);
  }catch(cause){
   const status=(cause as {status?:number})?.status;
   const message=(cause as Error).message;
   if(status&&rejectedStatuses.includes(status)){
    pending.current=null;setUncertain(false);
    if(status===422&&/ชื่อผู้ขายคล้ายกัน/.test(message)){setSimilar(true);setConfirmed(false);}
    if(status===409&&/ข้อมูลเปลี่ยนแล้ว/.test(message)){
     setPreview(null);setConfirmed(false);setSimilar(false);setStale(true);onStale();
    }
    if(status===409&&body.action==='merge'&&/ยอดก่อนรวมเปลี่ยนแล้ว/.test(message)){
     setPreview(null);setConfirmed(false);
    }
   }else setUncertain(true);
   setError(message);
  }finally{inFlight.current=false;setBusy(false);}
 }
 function submit(){
  if(!action||locked||stale||(!canRecord&&(action==='create'||action==='rename'))||(!canManage&&action!=='create'&&action!=='rename'))return;
  if((action==='create'||action==='rename')&&!name.trim())return;
  if((similar||action==='delete'||action==='set-accepting'||action==='merge')&&!confirmed)return;
  if(action==='merge'&&(!preview||!reason.trim()))return;
  const payload:ClaySupplierCommand['payload']={...(supplier?{id:supplier.id}:{})};
  if(action==='create'||action==='rename'){
   payload.name=name.trim();
   if(similar)payload.allowSimilar=true;
  }
  if(action==='set-accepting')payload.accepting=!supplier?.accepting;
  if(action==='merge'){payload.targetId=preview!.target.id;payload.reason=reason.trim();payload.previewToken=preview!.previewToken;}
  return send({revision:action==='merge'?preview!.revision:captured,action,payload});
 }
 function close(){if(!inFlight.current&&!pending.current)onClose();}

 return <Modal title={inline?'เพิ่มผู้ขาย':canRecord||canManage?'จัดการผู้ขาย':'ทะเบียนผู้ขาย'} busy={locked} guardDismissal size={inline?'md':'lg'} onClose={close}>
  <div className="raw-clay-detail-body">
   {error&&<InlineAlert tone={similar||stale?'warning':'error'} {...splitAlertCopy(error,'ไม่สามารถทำรายการได้')} />}
   {uncertain&&<InlineAlert tone="error" title="ยังไม่ทราบผล" detail="กรุณาส่งคำขอเดิมเพื่อยืนยันผลก่อนทำรายการอื่น" action={<button type="button" className="button primary" disabled={busy} onClick={()=>pending.current&&send(pending.current)}>ลองคำขอเดิมอีกครั้ง</button>} />}
   {stale&&(inline
    ?<InlineAlert tone="warning" title="ข้อมูลเปลี่ยนแล้ว" detail="ปิดหน้าต่างนี้แล้วตรวจข้อมูลล่าสุดในใบรับ ค่าที่กรอกและภาพในใบรับยังอยู่" />
    :<InlineAlert tone="warning" title="ทะเบียนผู้ขายมีการเปลี่ยนแปลง" detail="กรุณาโหลดทะเบียนล่าสุดก่อนส่งคำขออีกครั้ง" action={<button type="button" className="button secondary" disabled={locked} onClick={async()=>{
     if(inFlight.current)return;
     inFlight.current=true;setBusy(true);
     try{
      const fresh=await onRefresh();
      if(!fresh)return;
      const current=supplier&&fresh.suppliers.find(s=>s.id===supplier.id);
      setCaptured(fresh.revision);setStale(false);setError('');
      if(supplier&&(!current||current.mergedInto)){start(null);return;}
      if(action)setOperation({action,supplier:current});
     }finally{inFlight.current=false;setBusy(false);}
    }}>ตรวจทะเบียนล่าสุดก่อนส่งอีกครั้ง</button>} />)}
   {!inline&&!operation&&!history&&<>
    <div className="pressing-actions">
     {canRecord&&<button type="button" className="button primary" disabled={locked} onClick={()=>start({action:'create'})}>เพิ่มผู้ขาย</button>}
    </div>
    {state.suppliers.length===0&&<p className="helper">ยังไม่มีผู้ขายในทะเบียน</p>}
    <ul className="raw-clay-supplier-list">{state.suppliers.map(s=><li key={s.id}>
     <div className="raw-clay-pile-head">
      <strong>{s.name}</strong>
      <span className={`status-pill ${s.mergedInto?'neutral':s.accepting?'confirmed':'draft'}`}><i className="status-dot" aria-hidden="true"/>{supplierStatus(s,state.suppliers)}</span>
     </div>
     <div className="pressing-actions">
      <button type="button" className="button secondary" disabled={locked} onClick={()=>read<{history:SupplierHistory[]}>(`/raw-clay/suppliers/${s.id}/history`,value=>setHistory({supplier:s,entries:value.history}))}>ประวัติผู้ขาย</button>
      {!s.mergedInto&&canRecord&&<button type="button" className="button secondary" disabled={locked} onClick={()=>start({action:'rename',supplier:s})}>แก้ชื่อ</button>}
      {!s.mergedInto&&canManage&&<>
       <button type="button" className="button secondary" disabled={locked} onClick={()=>start({action:'set-accepting',supplier:s})}>{s.accepting?'หยุดรับเข้า':'เปิดรับเข้า'}</button>
       <button type="button" className="button danger-soft" disabled={locked} onClick={()=>start({action:'delete',supplier:s})}>ลบ</button>
       {state.suppliers.some(other=>other.id!==s.id&&!other.mergedInto)&&<button type="button" className="button secondary" disabled={locked} onClick={()=>start({action:'merge',supplier:s})}>รวมผู้ขาย</button>}
      </>}
     </div>
    </li>)}</ul>
   </>}
   {history&&<>
    <h3>ประวัติ {history.supplier.name}</h3>
    {history.entries.length===0&&<p className="helper">ยังไม่มีประวัติการเปลี่ยนแปลง</p>}
    {history.entries.map(entry=><details key={entry.revision}>
     <summary>{actionLabels[entry.action]} · {displayClayTime(entry.at)} · {entry.actor}</summary>
     {entry.beforeValue&&<p>ก่อน · {entry.beforeValue.name} · {supplierStatus(entry.beforeValue,state.suppliers)}</p>}
     {entry.afterValue&&<p>หลัง · {entry.afterValue.name} · {supplierStatus(entry.afterValue,state.suppliers)}</p>}
     {entry.reason&&<p>เหตุผล · {entry.reason}</p>}
     {entry.stockBefore&&<><h4>ยอดก่อนรวม</h4><StockGroups state={state} items={entry.stockBefore} period/></>}
     {entry.stockAfter&&<><h4>ยอดหลังรวม</h4><StockGroups state={state} items={entry.stockAfter} period/></>}
    </details>)}
    <div className="pressing-actions">
     <button type="button" className="button secondary" onClick={()=>start(null)}>กลับทะเบียนผู้ขาย</button>
    </div>
   </>}
   {operation&&<form className="qc-entry-form" onSubmit={e=>{e.preventDefault();return submit();}}>
    <fieldset className="pressing-fieldset" disabled={locked}>
     <section className="form-section">
      {!inline&&<span className="form-section-title">{title}{supplier&&` · ${supplier.name}`}</span>}
      {(action==='create'||action==='rename')&&<Field label="ชื่อผู้ขาย" value={name} maxLength={200} required onChange={e=>{setName(e.target.value);setSimilar(false);setConfirmed(false);setError('');}}/>}
      {action==='delete'&&<p className="helper">ลบได้เมื่อผู้ขายยังไม่เคยถูกอ้างอิงในเอกสารหรือประวัติ</p>}
      {action==='set-accepting'&&<p className="helper">{supplier?.accepting?'ใบรับใหม่และร่างของผู้ขายรายนี้จะยืนยันไม่ได้ การเบิกและนับกองเดิมทำได้':'ผู้ขายรายนี้จะกลับมาให้เลือกในใบรับใหม่'}</p>}
      {action==='merge'&&<>
       <Choice label="ผู้ขายหลักที่จะเก็บไว้" name="targetId" value={targetId} onChange={value=>{setTargetId(value);setPreview(null);setConfirmed(false);}} options={state.suppliers.filter(s=>s.id!==supplier?.id&&!s.mergedInto).map(s=>({value:s.id,label:s.name}))}/>
       <div className="pressing-actions">
        <button type="button" className="button secondary" disabled={!targetId||stale} onClick={()=>read<MergePreview>(`/raw-clay/suppliers/merge-preview?${new URLSearchParams({id:String(supplier?.id),targetId})}`,value=>{setPreview(value);setConfirmed(false);})}>ตรวจยอดและเอกสารก่อนรวม</button>
       </div>
       {preview&&<section aria-label="ผลก่อนรวมผู้ขาย" className="raw-clay-preview-section">
        <h4>ยอดก่อนรวม {preview.source.name} เข้ากับ {preview.target.name}</h4>
        <StockGroups state={{...state,suppliers:[preview.source,preview.target]}} items={preview.stock}/>
        <h4>เอกสารที่เกี่ยวข้อง {preview.total} รายการ</h4>
        {preview.documents.length>0&&<div className="table-wrap"><table><thead><tr><th>เลขรายการ</th><th>ประเภท</th><th>วันเวลาหน้างาน</th><th>ผู้ขายตามเอกสาร</th><th>สถานะ</th></tr></thead>
         <tbody>{preview.documents.map(doc=><tr key={doc.id}><td><strong>{doc.number}</strong></td><td>{kindLabels[doc.kind]}</td><td className="whitespace-nowrap">{displayClayTime(doc.data.occurredAt)}</td><td>{doc.data.supplier||(doc.data.openingAllocations?'ยอดตั้งต้นหลายผู้ขาย':'—')}</td><td>{statusLabels[doc.status]}</td></tr>)}</tbody>
        </table></div>}
        <Field label="เหตุผลที่รวมผู้ขาย" value={reason} maxLength={2000} required onChange={e=>setReason(e.target.value)}/>
       </section>}
      </>}
      {(similar||action==='delete'||action==='set-accepting'||(action==='merge'&&preview))&&<label className="check-line"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} required/>
       <span>{similar?'ตรวจรายชื่อแล้ว ยืนยันว่าเป็นผู้ขายคนละราย':action==='merge'?'ตรวจยอดและเอกสารแล้ว ยืนยันว่าทั้งสองชื่อเป็นผู้ขายรายเดียวกัน':`ยืนยัน${title} ${supplier?.name}`}</span>
      </label>}
     </section>
     <div className="pressing-actions">
      <button className={`button ${action==='delete'?'destructive':'primary'}`} disabled={stale||(action==='merge'&&!preview)}>{similar?'ยืนยันใช้ชื่อนี้':action==='create'?'บันทึกผู้ขาย':`ยืนยัน${title}`}</button>
      <button type="button" className="button secondary" onClick={()=>inline?close():start(null)}>{inline?'กลับใบรับ':'กลับทะเบียนผู้ขาย'}</button>
     </div>
    </fieldset>
   </form>}
  </div>
 </Modal>;
}
