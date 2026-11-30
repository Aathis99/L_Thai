'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import type {Api,SessionUser} from '../../lib/types';
import {canRawClay,clayPileKey,clayRequestEnvelope,clayWeightPreview,canRebaseClayEditor,currentClaySupplier,displayClayWeight,displayClayTime,kindLabels,statusLabels,receiptDuplicates,type ClayState,type ClayKind,type ClayDocument,type ClayRevision,type ClayStock,type ClayCommand,type ClayMovement,type ClayRequestEnvelope,type ClayCorrectionPreview,type ClayPile} from '../../lib/raw-clay';
import {Field} from '../fields';
import {Facts,Modal,Section} from '../pressing/shared';
import ClayForm from './form';
import SupplierManager from './supplier-manager';
import {clayName,MovementTable,StockGroups,StockPreviewStatus,supplierName,supplierStatus} from './stock';

type ClayDetail={revision:number;document:ClayDocument;history:ClayRevision[];currentMovement:ClayMovement|null;currentMovements?:ClayMovement[];openingAllocation?:{actor:string;at:string;revision:number;sourceHash:string}|null;movementHistory:{sourceDocumentId:number;version:number;actor:string;at:string;reason:string;sourceKind?:'opening-allocation';revision?:number;movement:ClayMovement}[]};
type Editor={kind:ClayKind;document?:ClayDocument;revision:number;prefill?:ClayPile;addedSupplierId?:number};
const fieldNames:Record<string,string>={billNumber:'เลขบิลผู้ขาย',documentDate:'วันที่เอกสาร',tradeName:'ชื่อดินตามเอกสาร',netKg:'น้ำหนักสุทธิ (กก.)',tareKg:'น้ำหนักรถ (กก.)',grossKg:'น้ำหนักรวม (กก.)',weighInAt:'ชั่งเข้าผู้ขาย',weighOutAt:'ชั่งออกผู้ขาย',plateIn:'ทะเบียนรถเข้า',plateOut:'ทะเบียนรถออก',missingNote:'ข้อมูลใบชั่งที่ขาด',occurredAt:'วันเวลาหน้างาน',employeeName:'ผู้ทำงานจริง',quantityKg:'เบิก (กก.)',countedKg:'ยอดตรวจนับ (กก.)',reason:'เหตุผลปรับยอด',notes:'หมายเหตุ'};
function ImageViewer({ids}:{ids:number[]}){
 const [open,setOpen]=useState<number|null>(null);
 return <div><div className="pressing-actions">{ids.map((id,i)=><button key={id} type="button" className="button secondary" onClick={()=>setOpen(id)}>เปิดภาพ {i+1}</button>)}</div>{open!==null&&<div className="raw-clay-image"><button type="button" className="quiet" onClick={()=>setOpen(null)}>ปิดภาพ</button><a href={`/api/raw-clay/images/${open}`} target="_blank" rel="noreferrer">เปิดภาพเต็มเพื่ออ่านเอกสาร</a>{/* Protected same-origin endpoint, loaded only on explicit request. */}<img key={open} src={`/api/raw-clay/images/${open}`} alt="หลักฐานใบรับดิน" onError={e=>{e.currentTarget.alt='โหลดภาพไม่สำเร็จ กรุณาปิดภาพและลองใหม่';}} style={{maxWidth:'100%',height:'auto',display:'block'}}/></div>}</div>;
}
function DocumentFacts({doc,state}:{doc:ClayDocument;state:ClayState}){
 const values:Record<string,string>={'เลขรายการ':doc.number,'สถานะ':statusLabels[doc.status],'ฉบับ':String(doc.version),'ประเภทดิน':doc.data.clayTypeName?`${doc.data.clayTypeName}${doc.data.clayColorName?` · ${doc.data.clayColorName}`:''}`:clayName(state,doc.data.clayTypeId,doc.data.clayColorId),'ผู้บันทึก':doc.createdBy??doc.actor,'ผู้ทำรายการล่าสุด':doc.actor,'บันทึกเมื่อ':displayClayTime(doc.createdAt),'ผู้ยืนยัน':doc.confirmedBy??'—'};
 for(const [key,label]of Object.entries(fieldNames)){const value=doc.data[key as keyof typeof doc.data];if(value!==undefined&&value!==null&&value!=='')values[label]=key.endsWith('At')?displayClayTime(String(value)):key.endsWith('Kg')?displayClayWeight(String(value)):String(value);}
 if(!doc.data.employeeName)values['ผู้ทำงานจริง']=state.employees.find(e=>e.id===doc.data.employeeId)?.name??`#${doc.data.employeeId}`;
 const current=currentClaySupplier(state.suppliers,doc.data.supplierId);
 if(doc.data.supplier)values['ชื่อผู้ขายเมื่อทำรายการ']=doc.data.supplier;
 if(doc.data.supplierId)values['ผู้ขายปัจจุบัน']=current?.name??`#${doc.data.supplierId}`;
 return <><Facts values={values}/>
  {doc.data.openingAllocations&&<><h3>ยอดตั้งต้นที่จัดสรรตามผู้ขาย</h3><ul>{doc.data.openingAllocations.map(a=><li key={a.supplierId}>{supplierName(state.suppliers,a.supplierId)} · {displayClayWeight(a.countedKg)}</li>)}</ul></>}
  {doc.kind==='receipt'&&<><h3>ภาพหลักฐาน {doc.imageIds.length} รูป</h3><ImageViewer ids={doc.imageIds}/></>}</>;
}
function DocumentSupplier({doc,state}:{doc:ClayDocument;state:ClayState}){
 const current=currentClaySupplier(state.suppliers,doc.data.supplierId)?.name;
 const saved=doc.data.supplier;
 if(doc.data.openingAllocations)return <>จัดสรร {doc.data.openingAllocations.length} ผู้ขาย</>;
 return <>{saved||current||'—'}{saved&&current&&saved!==current&&<><br/><small>ปัจจุบัน {current}</small></>}</>;
}

export default function RawClayPanel({api,user}:{api:Api;user:SessionUser}){
 const [tab,setTab]=useState<ClayKind|'stock'>('stock'),[state,setState]=useState<ClayState|null>(null),[error,setError]=useState(''),[loadError,setLoadError]=useState(''),[message,setMessage]=useState(''),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false);
 const [filters,setFilters]=useState({search:'',status:'',clayTypeId:'',supplierId:'',from:'',to:''}),[page,setPage]=useState(1);
 const [editor,setEditor]=useState<Editor|null>(null),[detail,setDetail]=useState<ClayDetail|null>(null),[cancelling,setCancelling]=useState(false);
 const [stockScope,setStockScope]=useState<{stock:ClayStock[];clayTypeId:number; supplierId:number}|null>(null);
 const [fullStock,setFullStock]=useState<ClayStock[]|undefined>(undefined),[stockPreviewFailed,setStockPreviewFailed]=useState(false);
 const [manager,setManager]=useState<{inline:boolean;revision:number}|null>(null);
 const [uncertain,setUncertain]=useState(false),[conflict,setConflict]=useState(false),[reconcile,setReconcile]=useState<ClayDetail|null>(null);
 const latest=useRef(0),detailTicket=useRef(0),pending=useRef<ClayRequestEnvelope|null>(null),inFlight=useRef(false);
 const [duplicateReview,setDuplicateReview]=useState<{signature:string;documents:ClayDocument[];acknowledged:boolean}|null>(null);
 const can=(operation:string)=>canRawClay(user.permissions,operation);
 const refresh=useCallback(async()=>{
  const ticket=++latest.current;setLoading(true);
  try{
   const query=new URLSearchParams({...filters,page:String(page),pageSize:'30',...(tab==='stock'?{}:{kind:tab})});
   const result=await api<ClayState>(`/raw-clay/state?${query}`);
   if(ticket!==latest.current)return null;
   setState(result);setLoadError('');
   setStockScope({stock:result.stock,clayTypeId:Number(filters.clayTypeId),supplierId:Number(filters.supplierId)});
   setFullStock(undefined);setStockPreviewFailed(false);
   if(filters.clayTypeId||filters.supplierId){
    void api<ClayState>('/raw-clay/state?pageSize=1').then(full=>{
     if(ticket!==latest.current)return;
     if(Array.isArray(full?.stock))setFullStock(full.stock);
     else setStockPreviewFailed(true);
    }).catch(()=>{if(ticket===latest.current)setStockPreviewFailed(true);});
   }
   return result;
  }catch(cause){if(ticket===latest.current)setLoadError(cause instanceof Error?cause.message:'โหลดข้อมูลไม่สำเร็จ');return null;}
  finally{if(ticket===latest.current)setLoading(false);}
 },[api,filters,page,tab]);
 useEffect(()=>{void refresh();return()=>{latest.current++;};},[refresh]);
 function stockForPile(pile:ClayPile){
  if(stockScope&&(!stockScope.clayTypeId||stockScope.clayTypeId===pile.clayTypeId)&&
   (!stockScope.supplierId||stockScope.supplierId===pile.supplierId))return stockScope.stock;
  return fullStock;
 }
 async function openDocument(id:number){
  if(inFlight.current||pending.current)return;
  const ticket=++detailTicket.current;
  setError('');setConflict(false);setDuplicateReview(null);
  try{
   const result=await api<ClayDetail>(`/raw-clay/documents/${id}`);
   if(ticket===detailTicket.current){setDetail(result);setCancelling(false);}
  }catch(cause){if(ticket===detailTicket.current)setError((cause as Error).message);}
 }
 function openEditor(kind:ClayKind,revision:number,document?:ClayDocument,prefill?:ClayPile){
  if(inFlight.current||pending.current)return;
  setError('');setConflict(false);setReconcile(null);setDuplicateReview(null);setEditor({kind,document,revision,prefill});
 }
 async function mutate(command:ClayCommand,revision=state!.revision){
  if(inFlight.current||manager)return false;
  inFlight.current=true;setBusy(true);setError('');setMessage('');
  const body=pending.current?.body??{revision,...command};command=body;let sent=false;
  try{
   const source=command.payload.data??detail?.document.data,kind=command.payload.kind??detail?.document.kind;
   if(!pending.current&&kind==='receipt'&&source&&(source.supplierId||source.supplier)&&(command.action==='save'||command.action==='confirm')&&source.billNumber&&source.documentDate){
    const query=new URLSearchParams({...(source.supplierId?{supplierId:String(source.supplierId)}:{supplier:source.supplier??''}),billNumber:source.billNumber,documentDate:source.documentDate,plate:source.plateOut||source.plateIn||'',ownId:String(command.payload.id??0)});
    const candidates=(await api<{documents:ClayDocument[]}>(`/raw-clay/duplicates?${query}`)).documents;
    const duplicates=receiptDuplicates(source,candidates,command.payload.id,state?.suppliers),signature=JSON.stringify({command,documents:duplicates.map(d=>[d.id,d.version])});
    if(duplicates.length&&(duplicateReview?.signature!==signature||!duplicateReview.acknowledged)){setDuplicateReview({signature,documents:duplicates,acknowledged:false});setError('พบใบรับที่อาจซ้ำ กรุณาเปิดตรวจรายการเดิมและยืนยันว่าเป็นเที่ยวรับแยกก่อนบันทึก');return false;}
   }
   pending.current=clayRequestEnvelope(pending.current,body);sent=true;
   const result=await api<{document:ClayDocument;revision:number}>('/raw-clay/action','POST',{...pending.current.body,requestId:pending.current.requestId});if(!result?.document?.id||!Number.isInteger(result.revision)||!kindLabels[result.document.kind])throw Error('เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง กรุณาลองคำขอเดิมอีกครั้ง');pending.current=null;setUncertain(false);setConflict(false);setEditor(null);setDuplicateReview(null);await refresh();setDetail(null);setMessage(`${kindLabels[result.document.kind]} ${result.document.number} · ${statusLabels[result.document.status]}เรียบร้อย`);return true;
  }catch(cause){const status=(cause as {status?:number}).status;if(sent){if(status&&[400,401,403,404,409,413,422].includes(status)){pending.current=null;setUncertain(false);setConflict(status===409&&/ข้อมูลเปลี่ยนแล้ว|stale/.test((cause as Error).message));}else{setUncertain(true);}}setError(cause instanceof Error?cause.message:'บันทึกไม่สำเร็จ');return false;}finally{inFlight.current=false;setBusy(false);}
 }
 async function previewCorrection(command:ClayCommand,revision:number){
  if(inFlight.current||pending.current||manager)return null;
  inFlight.current=true;setBusy(true);setError('');
  try{
   const result=await api<ClayCorrectionPreview>('/raw-clay/preview','POST',{revision,id:command.payload.id,data:command.payload.data});
   if(result?.revision!==revision||!Array.isArray(result.before)||!Array.isArray(result.after)||!Array.isArray(result.movements))throw Error('โหลดผลตรวจการแก้ไขไม่สำเร็จ กรุณาลองอีกครั้ง');
   return result;
  }catch(cause){
   const message=(cause as Error).message;
   setConflict((cause as {status?:number}).status===409&&/ข้อมูลเปลี่ยนแล้ว|stale/.test(message));setError(message);return null;
  }finally{inFlight.current=false;setBusy(false);}
 }
 async function reconcileEditor(){
  if(!editor||!conflict||inFlight.current||pending.current)return;
  inFlight.current=true;setBusy(true);
  try{
   const fresh=await refresh();
   if(!fresh)return;
   const current=editor.document?await api<ClayDetail>(`/raw-clay/documents/${editor.document.id}`):null;
   if(current)setDetail(current);
   if(!canRebaseClayEditor(editor.document,current?.document)){
    setReconcile(current);setError('เอกสารนี้ถูกแก้ไขแล้ว ตรวจฉบับล่าสุดและเลือกโหลดก่อนบันทึก');return;
   }
   setEditor(previous=>previous?{...previous,revision:current?.revision??fresh.revision}:null);
   setConflict(false);setError('');setMessage('ตรวจสถานะล่าสุดแล้ว ข้อมูลที่กรอกยังอยู่');
  }catch(cause){setError((cause as Error).message);}
  finally{inFlight.current=false;setBusy(false);}
 }
 const filterChange=(key:keyof typeof filters,value:string)=>{setPage(1);setFilters(f=>({...f,[key]:value}));};
 const duplicateWarning=state&&duplicateReview&&<aside className="info-banner">
  <strong>ตรวจใบรับที่อาจซ้ำ</strong>
  <p>ผู้ขาย เลขบิล วันที่เอกสาร และทะเบียนรถตรงกัน โปรดเปิดรายละเอียดก่อนเพิ่มอีกเที่ยว</p>
  {duplicateReview.documents.map(doc=><details key={doc.id}>
   <summary>เปิด {doc.number} · {statusLabels[doc.status]} · {doc.data.netKg??'—'} กก.</summary>
   <DocumentFacts doc={doc} state={state}/>
  </details>)}
  <label className="check-line"><input type="checkbox" checked={duplicateReview.acknowledged} disabled={busy} onChange={e=>setDuplicateReview(current=>current?{...current,acknowledged:e.target.checked}:null)}/>
   <span>ตรวจรายการเดิมแล้ว ยืนยันว่าเที่ยวรับนี้เป็นคนละรายการและต้องการบันทึกต่อ</span>
  </label>
 </aside>;
 const currentDoc=detail?.document;
 const seller=state?.suppliers.find(s=>s.id===currentDoc?.data.supplierId);
 const draftSellerReady=Boolean(seller&&!seller.mergedInto&&(currentDoc?.kind!=='receipt'||seller.accepting));
 const draft= currentDoc?.status==='draft';
 const draftPile=draft&&currentDoc.kind!=='receipt'&&draftSellerReady&&currentDoc.data.clayTypeId?
  {supplierId:seller!.id,clayTypeId:currentDoc.data.clayTypeId,clayColorId:currentDoc.data.clayColorId}:null;
 const draftStock=draftPile?stockForPile(draftPile):undefined;
 const draftStockPending=Boolean(draftPile&&!draftStock);
 const previewDraft=currentDoc&&currentDoc.kind!=='receipt'&&draftPile&&draftStock?
  clayWeightPreview(draftStock,draftPile,currentDoc.kind,currentDoc.data.quantityKg??currentDoc.data.countedKg??'','kg'):null;
 const movements=detail?.currentMovements??(detail?.currentMovement?[detail.currentMovement]:[]);
 const listDisabled=busy||uncertain;
 return <div className="pressing-panel">
  <div className="pressing-navigation">
   <nav aria-label="งานวัตถุดิบ">{(['stock','receipt','issue','adjustment'] as const).map(t=><button key={t} className={`button ${tab===t?'tab-selected':'secondary'}`} aria-pressed={tab===t} disabled={listDisabled} onClick={()=>{
    detailTicket.current++;setTab(t);setPage(1);setDetail(null);setError('');
   }}>{t==='stock'?'สต็อกวัตถุดิบ':t==='adjustment'?'ปรับยอดและประวัติ':kindLabels[t]}</button>)}</nav>
   <button className="button secondary" disabled={loading||busy} onClick={()=>void refresh()}>โหลดล่าสุด</button>
  </div>
  {message&&<p role="status" className="success-banner">{message}</p>}
  {loadError&&<p role="alert" className="error-banner">{loadError}</p>}
  {error&&!editor&&!detail&&<p role="alert" className="error-banner">{error}</p>}
  <Section title="ค้นหาและช่วงรายงาน"><div className="pressing-cards">
   {tab!=='stock'&&<Field label="ผู้ขาย / เลขบิล / ทะเบียน / เลขรายการ" value={filters.search} onChange={e=>filterChange('search',e.target.value)}/>}
   <label className="field"><span>ผู้ขาย</span><select value={filters.supplierId} onChange={e=>filterChange('supplierId',e.target.value)}>
    <option value="">ทั้งหมด</option>{state?.suppliers.map(s=><option key={s.id} value={s.id}>{s.name}{!s.accepting?` · ${supplierStatus(s,state.suppliers)}`:''}</option>)}
   </select></label>
   <label className="field"><span>ประเภทดิน</span><select value={filters.clayTypeId} onChange={e=>filterChange('clayTypeId',e.target.value)}>
    <option value="">ทั้งหมด</option>{state?.clay_types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
   </select></label>
   {tab!=='stock'&&<label className="field"><span>สถานะ</span><select value={filters.status} onChange={e=>filterChange('status',e.target.value)}>
    <option value="">ทั้งหมด</option>{Object.entries(statusLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
   </select></label>}
   <Field label="ตั้งแต่วันที่" type="date" value={filters.from} onChange={e=>filterChange('from',e.target.value)}/>
   <Field label="ถึงวันที่" type="date" value={filters.to} onChange={e=>filterChange('to',e.target.value)}/>
  </div></Section>
  {loading&&<p role="status">กำลังโหลด…</p>}
  {state&&<>
   {tab==='stock'?<>
    <Section title="คงเหลือปัจจุบันแยกผู้ขาย" action={<button type="button" className="button secondary" disabled={listDisabled||loading} onClick={()=>setManager({inline:false,revision:state.revision})}>
     {can('record')||can('suppliers.manage')?'จัดการผู้ขาย':'ทะเบียนผู้ขาย'}
    </button>}>
     <StockGroups state={state} items={state.stock} supplierId={filters.supplierId}
      onIssue={can('record')&&!listDisabled&&!loading?pile=>openEditor('issue',state.revision,undefined,pile):undefined}
      onCount={can('adjust')&&!listDisabled&&!loading?pile=>openEditor('adjustment',state.revision,undefined,pile):undefined}/>
    </Section>
    <Section title="สรุปตามช่วงวันที่"><StockGroups state={state} items={state.summary} supplierId={filters.supplierId} period/></Section>
   </>:<Section title={tab==='adjustment'?'รายการตรวจนับและประวัติปรับยอด':kindLabels[tab]} action={can(tab==='adjustment'?'adjust':'record')&&
    <button className="button primary" disabled={listDisabled||loading} onClick={()=>openEditor(tab,state.revision)}>＋ เพิ่ม{kindLabels[tab]}</button>}>
    <div className="table-wrap"><table><thead><tr>
     <th>วันเวลาหน้างาน</th><th>เลขรายการ</th><th>ประเภทดิน / สีดิน</th><th>{tab==='receipt'?'ผู้ขาย / บิล':'ผู้ขาย'}</th>
     {tab==='receipt'&&<th>ชื่อดินตามเอกสาร</th>}<th>น้ำหนัก (กก.)</th><th>ผู้ทำงานจริง</th><th>สถานะ</th>{tab==='receipt'&&<th>รูป</th>}<th>รายละเอียด</th>
    </tr></thead><tbody>{state.documents.filter(doc=>doc.kind===tab).map(doc=><tr key={doc.id}>
     <td>{displayClayTime(doc.data.occurredAt)}</td><td>{doc.number}</td><td>{clayName(state,doc.data.clayTypeId,doc.data.clayColorId)}</td>
     <td><DocumentSupplier doc={doc} state={state}/>{tab==='receipt'&&doc.data.billNumber&&<><br/>{doc.data.billNumber}</>}</td>
     {tab==='receipt'&&<td>{doc.data.tradeName}</td>}
     <td>{displayClayWeight(doc.data.netKg??doc.data.quantityKg??doc.data.countedKg??'—')}</td>
     <td>{doc.data.employeeName??state.employees.find(e=>e.id===doc.data.employeeId)?.name??'—'}</td>
     <td>{statusLabels[doc.status]} · ฉบับ {doc.version}</td>{tab==='receipt'&&<td>{doc.imageIds.length}</td>}
     <td><button className="button secondary" disabled={listDisabled} onClick={()=>openDocument(doc.id)}>เปิด / ประวัติ</button></td>
    </tr>)}{!state.documents.length&&<tr><td colSpan={tab==='receipt'?10:8}>ไม่พบรายการตามตัวกรอง</td></tr>}</tbody></table></div>
    <div className="pressing-actions">
     <button className="button secondary" disabled={page<=1||loading||listDisabled} onClick={()=>setPage(p=>p-1)}>ก่อนหน้า</button>
     <span>หน้า {state.page} · ทั้งหมด {state.total} รายการ</span>
     <button className="button secondary" disabled={page*state.pageSize>=state.total||loading||listDisabled} onClick={()=>setPage(p=>p+1)}>ถัดไป</button>
    </div>
   </Section>}
   {detail&&currentDoc&&!editor&&<Modal title={`${kindLabels[currentDoc.kind]} · ${currentDoc.number}`} busy={listDisabled} guardDismissal onClose={()=>{
    if(!pending.current&&!inFlight.current){detailTicket.current++;setDetail(null);setCancelling(false);setError('');setConflict(false);}
   }}>
    {uncertain&&<aside className="error" role="alert">ยังไม่ทราบผลบันทึก<button className="button primary" disabled={busy} onClick={()=>{if(pending.current)void mutate(pending.current.body,pending.current.body.revision);}}>ลองคำขอเดิมอีกครั้ง</button></aside>}
    <DocumentFacts doc={currentDoc} state={state}/>
    {movements.length>0&&<><h3>ผลต่อยอดปัจจุบัน</h3><MovementTable state={state} movements={movements}/></>}
    {currentDoc.kind==='adjustment'&&detail.movementHistory?.map(h=><p key={`${h.sourceDocumentId}:${h.version}:${h.revision??''}:${clayPileKey(h.movement)}`}>
     {h.sourceKind==='opening-allocation'?<>จัดสรรยอดตั้งต้น · ลำดับบันทึก {h.revision??detail.openingAllocation?.revision}</>:<button className="quiet" disabled={listDisabled} onClick={()=>void openDocument(h.sourceDocumentId)}>เปิดต้นทาง #{h.sourceDocumentId} ฉบับ {h.version}</button>}
     {' · '}{displayClayTime(h.at)} · {h.actor} · {h.sourceKind!=='opening-allocation'&&h.reason&&<>{h.reason} · </>}{supplierName(state.suppliers,h.movement.supplierId)} · ก่อน {displayClayWeight(h.movement.beforeKg)} · เปลี่ยนแปลง {displayClayWeight(h.movement.deltaKg)} · หลัง {displayClayWeight(h.movement.afterKg)}
    </p>)}
    {draftStockPending&&<StockPreviewStatus failed={stockPreviewFailed} onRetry={refresh}/>}
    {previewDraft&&<aside className="info-banner">
     <p>คงเหลือปัจจุบัน {displayClayWeight(previewDraft.before)}{previewDraft.after!==null&&<> · คาดว่าคงเหลือ {displayClayWeight(previewDraft.after)}</>}</p>
     {previewDraft.error&&<p className="error">{previewDraft.error}</p>}
     {currentDoc.kind==='issue'&&<p>ประมาณจากยอดปัจจุบัน ระบบจะตรวจยอดของกอง ณ เวลาเบิกเมื่อยืนยัน</p>}
    </aside>}
    {duplicateWarning}
    {draft&&!draftSellerReady&&<p>กรุณาแก้ร่างและเลือกผู้ขายที่ใช้กับรายการนี้ได้ก่อนยืนยัน</p>}
    <div className="pressing-actions">
     {currentDoc.status!=='cancelled'&&can(draft?(currentDoc.kind==='adjustment'?'adjust':'record'):'correct')&&(currentDoc.kind!=='adjustment'||can('adjust'))&&
      <button className="button primary" disabled={listDisabled} onClick={()=>openEditor(currentDoc.kind,detail.revision,currentDoc)}>แก้{draft?'ร่าง':'ไขพร้อมเหตุผล'}</button>}
     {draft&&can('confirm')&&(currentDoc.kind!=='adjustment'||can('adjust'))&&
      <button className="button primary" disabled={listDisabled||!draftSellerReady||conflict||draftStockPending} onClick={()=>mutate({action:'confirm',payload:{id:currentDoc.id}},detail.revision)}>ยืนยันรายการนี้</button>}
     {currentDoc.status!=='cancelled'&&can('correct')&&(currentDoc.kind!=='adjustment'||can('adjust'))&&
      <button className="button secondary" disabled={listDisabled||conflict} onClick={()=>setCancelling(true)}>ยกเลิกรายการพร้อมเหตุผล</button>}
    </div>
    {cancelling&&<form onSubmit={async e=>{e.preventDefault();const reason=String(new FormData(e.currentTarget).get('reason')??'');if(!conflict)await mutate({action:'cancel',payload:{id:currentDoc.id,reason}},detail.revision);}}>
     <Field label="เหตุผลยกเลิก (เก็บประวัติและคำนวณยอดใหม่)" name="reason" required/><button className="button primary" disabled={listDisabled||conflict}>ยืนยันยกเลิกรายการ</button>
    </form>}
    {error&&<p className="error" role="alert">{error}</p>}
    {conflict&&<button className="button secondary" disabled={listDisabled} onClick={()=>void openDocument(currentDoc.id)}>ตรวจฉบับล่าสุดก่อนบันทึก</button>}
    <h3>ประวัติฉบับและผลต่อยอด</h3>
    {detail.history.map((revision,i)=><details key={`${revision.version}:${i}`}>
     <summary>ฉบับ {revision.version} · {displayClayTime(revision.at)} · {revision.actor} · {revision.reason||'บันทึกรายการ'}</summary>
     <DocumentFacts doc={revision.document} state={state}/>
     <p>ผลคำนวณรายการเคลื่อนไหว ณ ฉบับนี้ รวมจุดตรวจนับที่ได้รับผลจากการแก้ไข</p>
     <MovementTable state={state} movements={revision.movements} onOpen={id=>void openDocument(id)}/>
    </details>)}
    {!detail.history.length&&<p>ยังไม่มีประวัติฉบับก่อนหน้า</p>}
   </Modal>}
   {editor&&<ClayForm key={`${editor.kind}:${editor.document?.id??'new'}:${editor.document?.version??''}`}
    revision={editor.revision} prefill={editor.prefill} addedSupplierId={editor.addedSupplierId}
    stockForPile={stockForPile} stockPreviewFailed={stockPreviewFailed} onRetryStock={refresh}
    retryPending={uncertain} onRetry={()=>{if(pending.current)void mutate(pending.current.body,pending.current.body.revision);}}
    conflict={conflict} reconciliation={reconcile&&<aside className="info-banner">
     <strong>เอกสารนี้มีฉบับใหม่ กรุณาตรวจข้อมูลและภาพล่าสุดด้านล่าง</strong>
     <DocumentFacts doc={reconcile.document} state={state}/>
     <p>การโหลดฉบับล่าสุดจะทิ้งค่าที่ยังไม่บันทึกและภาพที่เลือกในฟอร์มนี้</p>
     <button type="button" className="button secondary" disabled={busy} onClick={()=>{
      setEditor({kind:reconcile.document.kind,document:reconcile.document,revision:reconcile.revision});setReconcile(null);setConflict(false);setError('');
     }}>ทิ้งค่าที่ยังไม่บันทึกและโหลดฉบับล่าสุด</button>
    </aside>}
    state={state} kind={editor.kind} document={editor.document} duplicateWarning={duplicateWarning} busy={busy||Boolean(manager)} error={error}
    canConfirm={can('confirm')&&(editor.kind!=='adjustment'||can('adjust'))}
    onClose={()=>{if(!pending.current&&!inFlight.current&&!manager){setEditor(null);setDuplicateReview(null);setReconcile(null);setConflict(false);setError('');}}}
    onSave={command=>mutate(command,editor.revision)}
    onPreview={command=>previewCorrection(command,editor.revision)}
    onReload={reconcileEditor}
    onAddSupplier={editor.kind==='receipt'&&can('record')?()=>{if(!pending.current&&!inFlight.current&&!conflict)setManager({inline:true,revision:editor.revision});}:undefined}
   />}
   {manager&&<SupplierManager api={api} state={state} revision={manager.revision} inline={manager.inline}
    canRecord={can('record')} canManage={can('suppliers.manage')} onClose={()=>setManager(null)} onRefresh={refresh}
    onStale={()=>{if(manager.inline){setConflict(true);setError('ข้อมูลเปลี่ยนแล้ว กรุณาตรวจสถานะล่าสุดก่อนบันทึก โดยเก็บค่าที่กรอกไว้');}}}
    onSaved={(result,command,created)=>{
     if(manager.inline&&created){
      setEditor(current=>current?.revision===command.revision?{...current,revision:result.revision,addedSupplierId:created.id}:current);
      setState(current=>current&&current.revision<=result.revision?{...current,suppliers:result.suppliers,revision:current.revision===command.revision?result.revision:current.revision}:current);
     }
     if(filters.supplierId&&!result.suppliers.some(s=>s.id===Number(filters.supplierId)))filterChange('supplierId','');
     setManager(null);setMessage('บันทึกทะเบียนผู้ขายแล้ว');void refresh();
    }}
   />}
  </>}
 </div>;
}
