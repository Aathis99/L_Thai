'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {splitAlertCopy} from '../../lib/alerts';
import type {RawClayTab} from '../../lib/workspace-tabs';
import type {QuickRangePreset} from '../../lib/pagination';
import type {Api,SessionUser} from '../../lib/types';
import {canRawClay,clayPileKey,clayRequestEnvelope,clayWeightPreview,canRebaseClayEditor,currentClaySupplier,displayClayWeight,displayClayTime,kindLabels,statusLabels,receiptDuplicates,type ClayState,type ClayKind,type ClayDocument,type ClayRevision,type ClayStock,type ClayCommand,type ClayMovement,type ClayRequestEnvelope,type ClayCorrectionPreview,type ClayPile} from '../../lib/raw-clay';
import {InlineAlert} from '../alert/inline-alert';
import {useAlert} from '../alert/provider';
import {Field} from '../fields';
import {Facts,Modal,Section} from '../pressing/shared';
import {PaginationBar,QuickRangeBar} from '../ui/pagination';
import {RestoredFilterBanner} from '../ui/restored-filter-banner';
import {clearScopedState,getActiveWorkspaceContext,readPageSizePref,readScopedState,writePageSizePref,writeScopedState} from '../../lib/workspace-state';
import ClayForm from './form';
import SupplierManager from './supplier-manager';
import {clayName,MovementTable,StockGroups,StockPreviewStatus,supplierName,supplierStatus} from './stock';
import MillingPanel from './milling';

type ClayDetail={revision:number;document:ClayDocument;history:ClayRevision[];currentMovement:ClayMovement|null;currentMovements?:ClayMovement[];openingAllocation?:{actor:string;at:string;revision:number;sourceHash:string}|null;movementHistory:{sourceDocumentId:number;version:number;actor:string;at:string;reason:string;sourceKind?:'opening-allocation';revision?:number;movement:ClayMovement}[]};
type Editor={kind:ClayKind;document?:ClayDocument;revision:number;prefill?:ClayPile;addedSupplierId?:number};
const fieldNames:Record<string,string>={billNumber:'เลขบิลผู้ขาย',documentDate:'วันที่เอกสาร',tradeName:'ชื่อดินตามเอกสาร',netKg:'น้ำหนักสุทธิ (กก.)',tareKg:'น้ำหนักรถ (กก.)',grossKg:'น้ำหนักรวม (กก.)',weighInAt:'ชั่งเข้าผู้ขาย',weighOutAt:'ชั่งออกผู้ขาย',plateIn:'ทะเบียนรถเข้า',plateOut:'ทะเบียนรถออก',missingNote:'ข้อมูลใบชั่งที่ขาด',occurredAt:'วันเวลาหน้างาน',employeeName:'ผู้ทำงานจริง',quantityKg:'เบิก (กก.)',countedKg:'ยอดตรวจนับ (กก.)',reason:'เหตุผลปรับยอด',notes:'หมายเหตุ'};

function StatusPill({status}:{status:ClayDocument['status']}){
 return <span className={`status-pill ${status}`}><i className="status-dot" aria-hidden="true"/>{statusLabels[status]}</span>;
}

function ImageViewer({ids}:{ids:number[]}){
 const [open,setOpen]=useState<number|null>(null);
 return <div><div className="pressing-actions">{ids.map((id,i)=><button key={id} type="button" className="button secondary" onClick={()=>setOpen(id)}>เปิดภาพ {i+1}</button>)}</div>{open!==null&&<div className="raw-clay-image"><div className="pressing-actions"><button type="button" className="button secondary" onClick={()=>setOpen(null)}>ปิดภาพ</button><a className="button secondary" href={`/api/raw-clay/images/${open}`} target="_blank" rel="noreferrer">เปิดภาพเต็มเพื่ออ่านเอกสาร</a></div>{/* Protected same-origin endpoint, loaded only on explicit request. */}<img key={open} src={`/api/raw-clay/images/${open}`} alt="หลักฐานใบรับดิน" onError={e=>{e.currentTarget.alt='โหลดภาพไม่สำเร็จ กรุณาปิดภาพและลองใหม่';}} style={{maxWidth:'100%',height:'auto',display:'block'}}/></div>}</div>;
}

function DocumentFacts({doc,state}:{doc:ClayDocument;state:ClayState}){
 const values:Record<string,string>={'เลขรายการ':doc.number,'สถานะ':statusLabels[doc.status],'ฉบับ':String(doc.version),'ประเภทดิน':doc.data.clayTypeName?`${doc.data.clayTypeName}${doc.data.clayColorName?` · ${doc.data.clayColorName}`:''}`:clayName(state,doc.data.clayTypeId,doc.data.clayColorId),'ผู้บันทึก':doc.createdBy??doc.actor,'ผู้ทำรายการล่าสุด':doc.actor,'บันทึกเมื่อ':displayClayTime(doc.createdAt),'ผู้ยืนยัน':doc.confirmedBy??'—'};
 for(const [key,label]of Object.entries(fieldNames)){const value=doc.data[key as keyof typeof doc.data];if(value!==undefined&&value!==null&&value!=='')values[label]=key.endsWith('At')?displayClayTime(String(value)):key.endsWith('Kg')?displayClayWeight(String(value)):String(value);}
 if(!doc.data.employeeName)values['ผู้ทำงานจริง']=state.employees.find(e=>e.id===doc.data.employeeId)?.name??`#${doc.data.employeeId}`;
 const current=currentClaySupplier(state.suppliers,doc.data.supplierId);
 if(doc.data.supplier)values['ชื่อผู้ขายเมื่อทำรายการ']=doc.data.supplier;
 if(doc.data.supplierId)values['ผู้ขายปัจจุบัน']=current?.name??`#${doc.data.supplierId}`;
 if(doc.kind==='issue'&&doc.status==='confirmed')values['สถานะการโม่']=doc.millingLink?`${doc.millingLink.batchStatus==='confirmed'?'โม่เสร็จแล้ว':'ร่างผลโม่'} · ${doc.millingLink.batchNumber}`:'รอโม่';
 return <><Facts values={values}/>
  {doc.data.openingAllocations&&<><h3>ยอดตั้งต้นที่จัดสรรตามผู้ขาย</h3><ul>{doc.data.openingAllocations.map(a=><li key={a.supplierId}>{supplierName(state.suppliers,a.supplierId)} · {displayClayWeight(a.countedKg)}</li>)}</ul></>}
  {doc.kind==='receipt'&&<><h3>ภาพหลักฐาน {doc.imageIds.length} รูป</h3><ImageViewer ids={doc.imageIds}/></>}</>;
}

function DocumentSupplier({doc,state}:{doc:ClayDocument;state:ClayState}){
 const current=currentClaySupplier(state.suppliers,doc.data.supplierId)?.name;
 const saved=doc.data.supplier;
 if(doc.data.openingAllocations)return <>จัดสรร {doc.data.openingAllocations.length} ผู้ขาย</>;
 return <>{saved||current||'—'}{saved&&current&&saved!==current&&<span className="subtext">ปัจจุบัน {current}</span>}</>;
}

function StockKpiStrip({state,tab}:{state:ClayState;tab:ClayKind|'stock'}){
 const totalBalanceKg=state.stock.reduce((sum,item)=>sum+(Number(item.balanceKg)||0),0);
 const totalTons=(totalBalanceKg/1000).toLocaleString('th-TH',{minimumFractionDigits:3,maximumFractionDigits:3});
 const activeSuppliers=state.suppliers.filter(s=>!s.mergedInto);
 const acceptingSuppliers=activeSuppliers.filter(s=>s.accepting).length;
 const stockSupplierIds=new Set(state.stock.map(s=>s.supplierId));
 const draftCount=state.counts?.draft??state.documents.filter(d=>d.status==='draft').length;
 const confirmedCount=state.counts?.confirmed??state.documents.filter(d=>d.status==='confirmed').length;
 return <section className="clay-kpi-grid" aria-label="สรุปสต็อกวัตถุดิบ">
  <article className="clay-kpi-card">
   <div>
    <div className="clay-kpi-label">วัตถุดิบคงเหลือรวม</div>
    <div className="clay-kpi-value">{totalBalanceKg.toLocaleString('th-TH',{minimumFractionDigits:3,maximumFractionDigits:3})}<span className="clay-kpi-unit">กก.</span></div>
    <div className="clay-kpi-sub">{totalTons} ตัน · {stockSupplierIds.size} ผู้ขาย · {state.stock.length} กอง</div>
   </div>
   <span className="clay-kpi-icon clay" aria-hidden="true">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 17h18l-2-9H5l-2 9Z"/><path d="M2 20h20"/></svg>
   </span>
  </article>
  <article className="clay-kpi-card">
   <div>
    <div className="clay-kpi-label">{tab==='stock'?'ผู้ขายที่เปิดรับเข้า':'รายการร่างตามตัวกรอง'}</div>
    <div className="clay-kpi-value">{tab==='stock'?acceptingSuppliers:draftCount}<span className="clay-kpi-unit">{tab==='stock'?'ราย':'รายการ'}</span></div>
    <div className={`clay-kpi-sub${tab!=='stock'&&draftCount>0?' warn':''}`}>{tab==='stock'?`ทั้งหมด ${activeSuppliers.length} รายในทะเบียน (หยุดรับเข้า ${activeSuppliers.length-acceptingSuppliers} ราย)`:(draftCount>0?'ยังไม่รวมเข้าสต็อกจนกว่าจะยืนยัน':'ไม่มีรายการร่างค้างตรวจ')}</div>
   </div>
   <span className={`clay-kpi-icon ${tab==='stock'?'good':'warn'}`} aria-hidden="true">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
   </span>
  </article>
  <article className="clay-kpi-card">
   <div>
    <div className="clay-kpi-label">{tab==='stock'?'กองวัตถุดิบที่มีสต็อก':`รายการ${kindLabels[tab]}ตามตัวกรอง`}</div>
    <div className="clay-kpi-value">{tab==='stock'?state.stock.length:state.total}<span className="clay-kpi-unit">{tab==='stock'?'กอง':'รายการ'}</span></div>
    <div className="clay-kpi-sub">{tab==='stock'?'แยกตามผู้ขาย ประเภทดิน และสีดิน':`ยืนยันแล้ว ${confirmedCount.toLocaleString('th-TH')} รายการ`}</div>
   </div>
   <span className="clay-kpi-icon good" aria-hidden="true">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
   </span>
  </article>
 </section>;
}

export default function RawClayPanel({
 api,
 user,
 activeTab,
 onTabChange,
}:{
 api:Api;
 user:SessionUser;
 activeTab?:RawClayTab;
 onTabChange?:(tab:RawClayTab)=>void;
}){
 const {toast,clearToasts}=useAlert();
 const [localTab,setLocalTab]=useState<RawClayTab>(activeTab??'stock');
 const tab=activeTab??localTab;
 const setTab=(next:RawClayTab)=>{setLocalTab(next);onTabChange?.(next);};
 const [pendingMillingIssueId,setPendingMillingIssueId]=useState<number|null>(null);
 const [state,setState]=useState<ClayState|null>(null),[error,setError]=useState(''),[loadError,setLoadError]=useState(''),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false);
 const wsCtx=getActiveWorkspaceContext();
 const defaultRawClayPersisted={search:'',status:'',clayTypeId:'',supplierId:'',from:'',to:'',page:1,rangePreset:'all' as QuickRangePreset};
 const initialPersisted=readScopedState(wsCtx.userId,'raw-clay.list',defaultRawClayPersisted,wsCtx.ttlMs);
 const [persisted,setPersistedRaw]=useState(initialPersisted.value);
 const [filtersRestored,setFiltersRestored]=useState(initialPersisted.restored);
 const setPersisted=(updater:(prev:typeof defaultRawClayPersisted)=>typeof defaultRawClayPersisted)=>{
  setPersistedRaw(prev=>{
   const next=updater(prev);
   writeScopedState(getActiveWorkspaceContext().userId,'raw-clay.list',next,defaultRawClayPersisted);
   return next;
  });
 };
 const clearRawClayFilters=()=>{
  clearScopedState(getActiveWorkspaceContext().userId,'raw-clay.list');
  setPersistedRaw(defaultRawClayPersisted);
  setFiltersRestored(false);
 };
 const filters={search:persisted.search,status:persisted.status,clayTypeId:persisted.clayTypeId,supplierId:persisted.supplierId,from:persisted.from,to:persisted.to};
 const page=persisted.page;
 const rangePreset=persisted.rangePreset;
 const setFilters=(updater:(prev:typeof filters)=>typeof filters)=>setPersisted(prev=>{const next=updater({search:prev.search,status:prev.status,clayTypeId:prev.clayTypeId,supplierId:prev.supplierId,from:prev.from,to:prev.to});return {...prev,...next};});
 const setPage=(next:number)=>setPersisted(prev=>({...prev,page:next}));
 const setRangePreset=(next:QuickRangePreset)=>setPersisted(prev=>({...prev,rangePreset:next}));
 const [pageSize,setPageSizeRaw]=useState(readPageSizePref(wsCtx.userId,'raw-clay.list',25,[25,50,100]));
 const setPageSize=(next:number)=>{setPageSizeRaw(next);writePageSizePref(getActiveWorkspaceContext().userId,'raw-clay.list',next);};
 const [debouncedSearch,setDebouncedSearch]=useState(filters.search);
 useEffect(()=>{if(debouncedSearch===filters.search)return;const timer=setTimeout(()=>setDebouncedSearch(filters.search),220);return()=>clearTimeout(timer);},[debouncedSearch,filters.search]);
 const [editor,setEditor]=useState<Editor|null>(null),[detail,setDetail]=useState<ClayDetail|null>(null),[cancelling,setCancelling]=useState(false);
 const [stockScope,setStockScope]=useState<{stock:ClayStock[];clayTypeId:number;supplierId:number}|null>(null);
 const [fullStock,setFullStock]=useState<ClayStock[]|undefined>(undefined),[stockPreviewFailed,setStockPreviewFailed]=useState(false);
 const [manager,setManager]=useState<{inline:boolean;revision:number}|null>(null);
 const [uncertain,setUncertain]=useState(false),[conflict,setConflict]=useState(false),[reconcile,setReconcile]=useState<ClayDetail|null>(null);
 const latest=useRef(0),detailTicket=useRef(0),pending=useRef<ClayRequestEnvelope|null>(null),inFlight=useRef(false);
 const [duplicateReview,setDuplicateReview]=useState<{signature:string;documents:ClayDocument[];acknowledged:boolean}|null>(null);
 const can=(operation:string)=>canRawClay(user.permissions,operation);
 const refresh=useCallback(async()=>{
  const ticket=++latest.current;setLoading(true);
  try{
   const query=new URLSearchParams({search:debouncedSearch,status:filters.status,clayTypeId:filters.clayTypeId,supplierId:filters.supplierId,from:filters.from,to:filters.to,page:String(page),pageSize:String(pageSize),...(tab==='stock'||tab==='milling'?{}:{kind:tab})});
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
 },[api,debouncedSearch,filters.clayTypeId,filters.from,filters.status,filters.supplierId,filters.to,page,pageSize,tab]);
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
  inFlight.current=true;setBusy(true);setError('');
  const body=pending.current?.body??{revision,...command};command=body;let sent=false;
  try{
   const source=command.payload.data??detail?.document.data,kind=command.payload.kind??detail?.document.kind;
   if(!pending.current&&kind==='receipt'&&source&&(source.supplierId||source.supplier)&&(command.action==='save'||command.action==='confirm')&&source.billNumber&&source.documentDate){
    const query=new URLSearchParams({...(source.supplierId?{supplierId:String(source.supplierId)}:{supplier:source.supplier??''}),billNumber:source.billNumber,documentDate:source.documentDate,plate:source.plateOut||source.plateIn||'',ownId:String(command.payload.id??0)});
    const candidates=(await api<{documents:ClayDocument[]}>(`/raw-clay/duplicates?${query}`)).documents;
    const duplicates=receiptDuplicates(source,candidates,command.payload.id,state?.suppliers),signature=JSON.stringify({command,documents:duplicates.map(d=>[d.id,d.version])});
    if(duplicates.length&&(duplicateReview?.signature!==signature||!duplicateReview.acknowledged)){setDuplicateReview({signature,documents:duplicates,acknowledged:false});setError('พบใบรับที่อาจซ้ำ: กรุณาเปิดตรวจรายการเดิมและยืนยันว่าเป็นเที่ยวรับแยกก่อนบันทึก');return false;}
   }
   pending.current=clayRequestEnvelope(pending.current,body);sent=true;
   const result=await api<{document:ClayDocument;revision:number}>('/raw-clay/action','POST',{...pending.current.body,requestId:pending.current.requestId});if(!result?.document?.id||!Number.isInteger(result.revision)||!kindLabels[result.document.kind])throw Error('เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง กรุณาลองคำขอเดิมอีกครั้ง');pending.current=null;setUncertain(false);setConflict(false);setEditor(null);setDuplicateReview(null);clearToasts('raw-clay-form');clearToasts('raw-clay-uncertain');await refresh();setDetail(null);toast.success(`${kindLabels[result.document.kind]} ${result.document.number}`,`${statusLabels[result.document.status]}เรียบร้อย`);return true;
  }catch(cause){const status=(cause as {status?:number}).status;const errMsg=cause instanceof Error?cause.message:'บันทึกไม่สำเร็จ';if(sent){if(status&&[400,401,403,404,409,413,422].includes(status)){pending.current=null;setUncertain(false);setConflict(status===409&&/ข้อมูลเปลี่ยนแล้ว|stale/.test(errMsg));clearToasts('raw-clay-uncertain');}else{setUncertain(true);toast.error('ยังไม่ทราบผลบันทึก','กรุณาลองส่งคำขอเดิมอีกครั้งก่อนทำรายการอื่น',{scope:'raw-clay-uncertain'});}}setError(errMsg);return false;}finally{inFlight.current=false;setBusy(false);}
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
    setReconcile(current);setError('เอกสารนี้ถูกแก้ไขแล้ว: ตรวจฉบับล่าสุดและเลือกโหลดก่อนบันทึก');return;
   }
   setEditor(previous=>previous?{...previous,revision:current?.revision??fresh.revision}:null);
   setConflict(false);setError('');clearToasts('raw-clay-form');toast.info('ตรวจสถานะล่าสุดแล้ว','ข้อมูลที่กรอกยังอยู่ สามารถบันทึกต่อได้');
  }catch(cause){setError((cause as Error).message);}
  finally{inFlight.current=false;setBusy(false);}
 }
 const filterChange=(key:keyof typeof filters,value:string)=>{setPage(1);setFilters(f=>({...f,[key]:value}));};
 const duplicateWarning=state&&duplicateReview&&<InlineAlert tone="warning" title="ตรวจใบรับที่อาจซ้ำ" detail="ผู้ขาย เลขบิล วันที่เอกสาร และทะเบียนรถตรงกัน โปรดเปิดรายละเอียดก่อนเพิ่มอีกเที่ยว">{duplicateReview.documents.map(doc=><details key={doc.id}><summary>เปิด {doc.number} · {statusLabels[doc.status]} · {doc.data.netKg??'—'} กก.</summary><DocumentFacts doc={doc} state={state}/></details>)}<label className="check-line"><input type="checkbox" checked={duplicateReview.acknowledged} disabled={busy} onChange={e=>setDuplicateReview(current=>current?{...current,acknowledged:e.target.checked}:null)}/><span>ตรวจรายการเดิมแล้ว ยืนยันว่าเที่ยวรับนี้เป็นคนละรายการและต้องการบันทึกต่อ</span></label></InlineAlert>;
 const currentDoc=detail?.document;
 const seller=state?.suppliers.find(s=>s.id===currentDoc?.data.supplierId);
 const draftSellerReady=Boolean(seller&&!seller.mergedInto&&(currentDoc?.kind!=='receipt'||seller.accepting));
 const draft=currentDoc?.status==='draft';
 const draftPile=draft&&currentDoc.kind!=='receipt'&&draftSellerReady&&currentDoc.data.clayTypeId?
  {supplierId:seller!.id,clayTypeId:currentDoc.data.clayTypeId,clayColorId:currentDoc.data.clayColorId}:null;
 const draftStock=draftPile?stockForPile(draftPile):undefined;
 const draftStockPending=Boolean(draftPile&&!draftStock);
 const previewDraft=currentDoc&&currentDoc.kind!=='receipt'&&draftPile&&draftStock?
  clayWeightPreview(draftStock,draftPile,currentDoc.kind,currentDoc.data.quantityKg??currentDoc.data.countedKg??'','kg'):null;
 const movements=detail?.currentMovements??(detail?.currentMovement?[detail.currentMovement]:[]);
 const listDisabled=busy||uncertain;
 return <div className="pressing-panel">
  {state&&tab!=='milling'&&<StockKpiStrip state={state} tab={tab}/>}
  <div className="pressing-navigation">
   <nav aria-label="งานวัตถุดิบ">{(['stock','receipt','issue','milling','adjustment'] as const).map(t=><button key={t} className={`button ${tab===t?'tab-selected':'secondary'}`} aria-pressed={tab===t} disabled={listDisabled} onClick={()=>{
    detailTicket.current++;setTab(t);setPage(1);setDetail(null);setError('');
   }}>{t==='stock'?'สต็อกวัตถุดิบ':t==='milling'?'งานโม่และดินโม่แล้ว':t==='adjustment'?'ปรับยอดและประวัติ':kindLabels[t]}</button>)}</nav>
   {tab!=='milling'&&<button className="button secondary" disabled={loading||busy} onClick={()=>void refresh()}>โหลดล่าสุด</button>}
  </div>
  {tab==='milling'?<MillingPanel api={api} user={user} initialBatchIssueId={pendingMillingIssueId} onInitialBatchConsumed={()=>setPendingMillingIssueId(null)} onParentRefreshNeeded={()=>void refresh()}/>:<>
  {loadError&&<InlineAlert tone="error" {...splitAlertCopy(loadError,'โหลดข้อมูลไม่สำเร็จ')} />}
  {error&&!editor&&!detail&&<InlineAlert tone="error" {...splitAlertCopy(error,'ไม่สามารถทำรายการได้')} />}
  <Section title="ค้นหาและช่วงรายงาน">
   <QuickRangeBar
    preset={rangePreset}
    from={filters.from}
    to={filters.to}
    showDateInputs={false}
    onChange={next=>{setRangePreset(next.preset);setPage(1);setFilters(f=>({...f,from:next.from,to:next.to}));}}
   />
   <RestoredFilterBanner
    visible={filtersRestored&&(Boolean(filters.search.trim())||Boolean(filters.status)||Boolean(filters.clayTypeId)||Boolean(filters.supplierId)||rangePreset!=='all'||page>1)}
    onClear={()=>{clearRawClayFilters();setDebouncedSearch('');}}
   />
   <div className="clay-filters">
    {tab!=='stock'&&<div className="clay-filter-search"><Field label="ผู้ขาย / เลขบิล / ทะเบียน / พนักงาน / เลขรายการ" value={filters.search} onChange={e=>filterChange('search',e.target.value)}/></div>}
    <label className="field"><span>ผู้ขาย</span><select value={filters.supplierId} onChange={e=>filterChange('supplierId',e.target.value)}>
     <option value="">ทั้งหมด</option>{state?.suppliers.map(s=><option key={s.id} value={s.id}>{s.name}{!s.accepting?` · ${supplierStatus(s,state.suppliers)}`:''}</option>)}
    </select></label>
    <label className="field"><span>ประเภทดิน</span><select value={filters.clayTypeId} onChange={e=>filterChange('clayTypeId',e.target.value)}>
     <option value="">ทั้งหมด</option>{state?.clay_types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
    </select></label>
    {tab!=='stock'&&<label className="field"><span>สถานะ</span><select value={filters.status} onChange={e=>filterChange('status',e.target.value)}>
     <option value="">ทั้งหมด</option>{Object.entries(statusLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
    </select></label>}
    <Field label="ตั้งแต่วันที่" type="date" value={filters.from} onChange={e=>{setRangePreset('custom');filterChange('from',e.target.value);}}/>
    <Field label="ถึงวันที่" type="date" value={filters.to} onChange={e=>{setRangePreset('custom');filterChange('to',e.target.value);}}/>
   </div>
  </Section>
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
     {tab==='receipt'&&<th>ชื่อดินตามเอกสาร</th>}<th className="num-col">น้ำหนัก (กก.)</th><th>ผู้ทำงานจริง</th><th>สถานะ</th>{tab==='issue'&&<th>สถานะโม่</th>}{tab==='receipt'&&<th className="num-col">รูป</th>}<th>รายละเอียด</th>
    </tr></thead><tbody>{state.documents.filter(doc=>doc.kind===tab).map(doc=><tr key={doc.id}>
     <td className="whitespace-nowrap">{displayClayTime(doc.data.occurredAt)}</td>
     <td className="whitespace-nowrap"><strong>{doc.number}</strong></td>
     <td>{clayName(state,doc.data.clayTypeId,doc.data.clayColorId)}</td>
     <td><strong><DocumentSupplier doc={doc} state={state}/></strong>{tab==='receipt'&&doc.data.billNumber&&<span className="subtext">{doc.data.billNumber}</span>}</td>
     {tab==='receipt'&&<td>{doc.data.tradeName}</td>}
     <td className="num-col"><strong>{displayClayWeight(doc.data.netKg??doc.data.quantityKg??doc.data.countedKg??'—')}</strong></td>
     <td>{doc.data.employeeName??state.employees.find(e=>e.id===doc.data.employeeId)?.name??'—'}</td>
     <td><span className="status-cell"><StatusPill status={doc.status}/><span className="version-tag">ฉบับ {doc.version}</span></span></td>
     {tab==='issue'&&<td>{doc.status!=='confirmed'?'—':doc.millingLink?<span className={`status-pill ${doc.millingLink.batchStatus}`}>{doc.millingLink.batchStatus==='confirmed'?'โม่เสร็จแล้ว':'ร่างผลโม่'} · {doc.millingLink.batchNumber}</span>:<span className="pressing-actions"><span className="status-pill draft">รอโม่</span>{can('record')&&<button type="button" className="button primary" disabled={listDisabled} onClick={()=>{setPendingMillingIssueId(doc.id);setTab('milling');}}>บันทึกผลโม่</button>}</span>}</td>}
     {tab==='receipt'&&<td className="num-col">{doc.imageIds.length}</td>}
     <td><button className="button secondary" disabled={listDisabled} onClick={()=>void openDocument(doc.id)}>เปิด / ประวัติ</button></td>
    </tr>)}{!state.documents.length&&<tr><td colSpan={tab==='receipt'?10:tab==='issue'?9:8}>ไม่พบรายการตามตัวกรอง</td></tr>}</tbody></table></div>
    <PaginationBar
     page={state.page}
     pageSize={pageSize}
     total={state.total}
     pageSizeOptions={[25,50,100]}
     loading={loading||listDisabled}
     onPageChange={setPage}
     onPageSizeChange={next=>{setPageSize(next);setPage(1);}}
    />
   </Section>}
   {detail&&currentDoc&&!editor&&<Modal title={`${kindLabels[currentDoc.kind]} · ${currentDoc.number}`} busy={listDisabled} guardDismissal size="lg" onClose={()=>{
    if(!pending.current&&!inFlight.current){detailTicket.current++;setDetail(null);setCancelling(false);setError('');setConflict(false);}
   }}>
    <div className="raw-clay-detail-body">
     <div className="status-cell"><StatusPill status={currentDoc.status}/><span className="version-tag">ฉบับ {currentDoc.version}</span></div>
     {uncertain&&<InlineAlert tone="error" title="ยังไม่ทราบผลบันทึก" detail="ห้ามสร้างรายการใหม่ซ้ำ กรุณาลองส่งคำขอเดิมอีกครั้ง" action={<button className="button primary" disabled={busy} onClick={()=>{if(pending.current)void mutate(pending.current.body,pending.current.body.revision);}}>ลองคำขอเดิมอีกครั้ง</button>} />}
     <DocumentFacts doc={currentDoc} state={state}/>
     {movements.length>0&&<><h3>ผลต่อยอดปัจจุบัน</h3><MovementTable state={state} movements={movements}/></>}
     {currentDoc.kind==='adjustment'&&detail.movementHistory?.map(h=><p key={`${h.sourceDocumentId}:${h.version}:${h.revision??''}:${clayPileKey(h.movement)}`}>
      {h.sourceKind==='opening-allocation'?<>จัดสรรยอดตั้งต้น · ลำดับบันทึก {h.revision??detail.openingAllocation?.revision}</>:<button className="quiet" disabled={listDisabled} onClick={()=>void openDocument(h.sourceDocumentId)}>เปิดต้นทาง #{h.sourceDocumentId} ฉบับ {h.version}</button>}
      {' · '}{displayClayTime(h.at)} · {h.actor} · {h.sourceKind!=='opening-allocation'&&h.reason&&<>{h.reason} · </>}{supplierName(state.suppliers,h.movement.supplierId)} · ก่อน {displayClayWeight(h.movement.beforeKg)} · เปลี่ยนแปลง {displayClayWeight(h.movement.deltaKg)} · หลัง {displayClayWeight(h.movement.afterKg)}
     </p>)}
     {draftStockPending&&<StockPreviewStatus failed={stockPreviewFailed} onRetry={refresh}/>}
     {previewDraft&&<InlineAlert tone={previewDraft.error?'error':'info'} title="ประมาณการผลต่อยอดกองนี้" detail={`คงเหลือปัจจุบัน ${displayClayWeight(previewDraft.before)}${previewDraft.after!==null?` · คาดว่าคงเหลือ ${displayClayWeight(previewDraft.after)}`:''}`}>
      {previewDraft.error&&<p><strong>{previewDraft.error}</strong></p>}
      {currentDoc.kind==='issue'&&<p className="helper">ประมาณจากยอดปัจจุบัน ระบบจะตรวจยอดของกอง ณ เวลาเบิกเมื่อยืนยัน</p>}
     </InlineAlert>}
     {duplicateWarning}
     {draft&&!draftSellerReady&&<InlineAlert tone="warning" title="ผู้ขายเดิมใช้กับรายการนี้ไม่ได้" detail="กรุณาแก้ร่างและเลือกผู้ขายที่ใช้กับรายการนี้ได้ก่อนยืนยัน" />}
     {currentDoc.kind==='issue'&&currentDoc.millingLink&&<InlineAlert tone="info" title={`ใบเบิกเข้าโม่นี้ถูกผูกกับรายการผลโม่ ${currentDoc.millingLink.batchNumber}`} detail="หากต้องการแก้ไขหรือยกเลิกใบเบิกนี้ กรุณาไปแก้ไขหรือยกเลิกรายการผลโม่ในแท็บงานโม่และดินโม่แล้วก่อน" />}
     <div className="raw-clay-detail-actions">
      <div className="pressing-actions">
       {draft&&can('confirm')&&(currentDoc.kind!=='adjustment'||can('adjust'))&&
        <button className="button primary" disabled={listDisabled||!draftSellerReady||conflict||draftStockPending} onClick={()=>void mutate({action:'confirm',payload:{id:currentDoc.id}},detail.revision)}>ยืนยันรายการนี้</button>}
       {currentDoc.status!=='cancelled'&&can(draft?(currentDoc.kind==='adjustment'?'adjust':'record'):'correct')&&(currentDoc.kind!=='adjustment'||can('adjust'))&&
        <button className={`button ${draft?'secondary':'warning'}`} disabled={listDisabled} onClick={()=>openEditor(currentDoc.kind,detail.revision,currentDoc)}>แก้{draft?'ร่าง':'ไขพร้อมเหตุผล'}</button>}
      </div>
      {currentDoc.status!=='cancelled'&&can('correct')&&(currentDoc.kind!=='adjustment'||can('adjust'))&&
       <button className="button danger-soft" disabled={listDisabled||conflict} onClick={()=>setCancelling(true)}>ยกเลิกรายการพร้อมเหตุผล</button>}
     </div>
     {cancelling&&<form className="raw-clay-cancel-box" onSubmit={async e=>{e.preventDefault();const reason=String(new FormData(e.currentTarget).get('reason')??'');if(!conflict)await mutate({action:'cancel',payload:{id:currentDoc.id,reason}},detail.revision);}}>
      <Field label="เหตุผลยกเลิก (เก็บประวัติและคำนวณยอดใหม่)" name="reason" required/>
      <div className="pressing-actions">
       <button className="button destructive" disabled={listDisabled||conflict}>ยืนยันยกเลิกรายการ</button>
       <button type="button" className="button secondary" disabled={listDisabled} onClick={()=>setCancelling(false)}>ไม่ยกเลิก</button>
      </div>
     </form>}
     {error&&<InlineAlert tone="error" {...splitAlertCopy(error,'ไม่สามารถทำรายการได้')} action={conflict?<button className="button secondary" disabled={listDisabled} onClick={()=>void openDocument(currentDoc.id)}>ตรวจฉบับล่าสุดก่อนบันทึก</button>:undefined} />}
     <h3>ประวัติฉบับและผลต่อยอด</h3>
     {detail.history.map((revision,i)=><details key={`${revision.version}:${i}`}>
      <summary>ฉบับ {revision.version} · {displayClayTime(revision.at)} · {revision.actor} · {revision.reason||'บันทึกรายการ'}</summary>
      <DocumentFacts doc={revision.document} state={state}/>
      <p className="helper">ผลคำนวณรายการเคลื่อนไหว ณ ฉบับนี้ รวมจุดตรวจนับที่ได้รับผลจากการแก้ไข</p>
      <MovementTable state={state} movements={revision.movements} onOpen={id=>void openDocument(id)}/>
     </details>)}
     {!detail.history.length&&<p className="helper">ยังไม่มีประวัติฉบับก่อนหน้า</p>}
    </div>
   </Modal>}
   {uncertain&&!detail&&!editor&&<InlineAlert tone="error" title="ยังไม่ทราบผลบันทึก" detail="กรุณาลองคำขอเดิมอีกครั้งก่อนทำรายการอื่น" action={<button className="button primary" disabled={busy} onClick={()=>{if(pending.current)void mutate(pending.current.body,pending.current.body.revision);}}>ลองบันทึกคำขอเดิมอีกครั้ง</button>} />}
   {editor&&<ClayForm key={`${editor.kind}:${editor.document?.id??'new'}:${editor.document?.version??''}`}
    revision={editor.revision} prefill={editor.prefill} addedSupplierId={editor.addedSupplierId}
    stockForPile={stockForPile} stockPreviewFailed={stockPreviewFailed} onRetryStock={refresh}
    retryPending={uncertain} onRetry={()=>{if(pending.current)void mutate(pending.current.body,pending.current.body.revision);}}
    conflict={conflict} reconciliation={reconcile&&<InlineAlert tone="warning" title="เอกสารนี้มีฉบับใหม่ กรุณาตรวจข้อมูลและภาพล่าสุดด้านล่าง" detail="การโหลดฉบับล่าสุดจะทิ้งค่าที่ยังไม่บันทึกและภาพที่เลือกในฟอร์มนี้" action={<button type="button" className="button secondary" disabled={busy} onClick={()=>{
     setEditor({kind:reconcile.document.kind,document:reconcile.document,revision:reconcile.revision});setReconcile(null);setConflict(false);setError('');
    }}>ทิ้งค่าที่ยังไม่บันทึกและโหลดฉบับล่าสุด</button>}><DocumentFacts doc={reconcile.document} state={state}/></InlineAlert>}
    state={state} kind={editor.kind} document={editor.document} duplicateWarning={duplicateWarning} busy={busy||Boolean(manager)} error={error}
    canConfirm={can('confirm')&&(editor.kind!=='adjustment'||can('adjust'))}
    onClose={()=>{if(!pending.current&&!inFlight.current&&!manager){setEditor(null);setDuplicateReview(null);setReconcile(null);setConflict(false);setError('');clearToasts('raw-clay-form');}}}
    onSave={command=>mutate(command,editor.revision)}
    onPreview={command=>previewCorrection(command,editor.revision)}
    onReload={reconcileEditor}
    onAddSupplier={editor.kind==='receipt'&&can('record')?()=>{if(!pending.current&&!inFlight.current&&!conflict)setManager({inline:true,revision:editor.revision});}:undefined}
   />}
   {manager&&<SupplierManager api={api} state={state} revision={manager.revision} inline={manager.inline}
    canRecord={can('record')} canManage={can('suppliers.manage')} onClose={()=>setManager(null)} onRefresh={refresh}
    onStale={()=>{if(manager.inline){setConflict(true);setError('ข้อมูลเปลี่ยนแล้ว: กรุณาตรวจสถานะล่าสุดก่อนบันทึก โดยเก็บค่าที่กรอกไว้');}}}
    onSaved={(result,command,created)=>{
     if(manager.inline&&created){
      setEditor(current=>current?.revision===command.revision?{...current,revision:result.revision,addedSupplierId:created.id}:current);
      setState(current=>current&&current.revision<=result.revision?{...current,suppliers:result.suppliers,revision:current.revision===command.revision?result.revision:current.revision}:current);
     }
     if(filters.supplierId&&!result.suppliers.some(s=>s.id===Number(filters.supplierId)))filterChange('supplierId','');
     setManager(null);toast.success('บันทึกทะเบียนผู้ขายแล้ว');void refresh();
    }}
   />}
  </>}
  </>}
 </div>;
}
