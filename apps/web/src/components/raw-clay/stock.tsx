import {clayPileKey, currentClaySupplier, displayClayWeight, type ClayCorrectionPreview, type ClayMovement, type ClayPile, type ClayState, type ClayStock, type ClaySupplier} from '../../lib/raw-clay';
import {InlineAlert} from '../alert/inline-alert';

export function clayName(state:ClayState,type:number,color:number|null){
 const name=state.clay_types.find(t=>t.id===type)?.name??`#${type}`;
 return color?`${name} · ${state.clay_colors.find(c=>c.id===color)?.name??`#${color}`}`:name;
}

export function supplierName(suppliers:ClaySupplier[],id?:number|null){
 return id==null?'ไม่ระบุผู้ขาย (รายการเดิม)':suppliers.find(s=>s.id===id)?.name??`#${id}`;
}

export function supplierStatus(supplier:ClaySupplier,suppliers:ClaySupplier[]){
 if(supplier.mergedInto)return `รวมกับ ${currentClaySupplier(suppliers,supplier.id)?.name??`#${supplier.mergedInto}`}`;
 return supplier.accepting?'เปิดรับเข้า':'หยุดรับเข้า';
}

export function StockPreviewStatus({failed,onRetry}:{failed:boolean;onRetry:()=>void}){
 return failed?<InlineAlert tone="error" title="โหลดยอดคงเหลือของกองนี้ไม่สำเร็จ" action={<button type="button" className="button secondary" onClick={onRetry}>ลองโหลดยอดอีกครั้ง</button>} />
  :<p role="status" className="helper">กำลังโหลดยอดคงเหลือของกองนี้…</p>;
}

export function StockGroups({state,items,period=false,supplierId='',onIssue,onCount}:{
 state:ClayState;
 items:ClayStock[];
 period?:boolean;
 supplierId?:string;
 onIssue?:(pile:ClayPile)=>void;
 onCount?:(pile:ClayPile)=>void;
}){
 const groups=new Map<number|null,ClayStock[]>();
 if(!period)for(const s of state.suppliers){
  if(!s.mergedInto&&(!supplierId||s.id===Number(supplierId)))groups.set(s.id,[]);
 }
 for(const row of items){
  if(supplierId&&row.supplierId!==Number(supplierId))continue;
  const rows=groups.get(row.supplierId)??[];
  rows.push(row);
  groups.set(row.supplierId,rows);
 }
 if(!groups.size)return <p className="helper">ยังไม่มีรายการวัตถุดิบตามตัวกรอง</p>;
 return <div className="raw-clay-stock-groups">{[...groups].map(([id,rows])=>{
  const supplier=state.suppliers.find(s=>s.id===id);
  return <article className="pressing-card raw-clay-stock-group" key={id??'legacy'}>
   <header className="pressing-card-head">
    <h3>{supplierName(state.suppliers,id)}</h3>
    {supplier&&!supplier.accepting&&<span className="status-pill neutral"><i className="status-dot" aria-hidden="true"/>{supplierStatus(supplier,state.suppliers)}</span>}
   </header>
   {rows.length===0&&<p className="helper">ยังไม่มียอดตามตัวกรอง</p>}
   <ul>{rows.map(row=>{
    const eligible=Boolean(supplier&&!supplier.mergedInto&&state.clay_types.some(t=>t.id===row.clayTypeId&&t.active)&&
     (!row.clayColorId||state.clay_colors.some(c=>c.id===row.clayColorId&&c.active)));
    const pile={supplierId:id,clayTypeId:row.clayTypeId,clayColorId:row.clayColorId};
    return <li key={clayPileKey(row)}>
     <div className="raw-clay-pile-head"><strong>{clayName(state,row.clayTypeId,row.clayColorId)}</strong><strong className="raw-clay-pile-balance">{displayClayWeight(row.balanceKg)}</strong></div>
     <dl className="raw-clay-pile-totals">
      {period&&<div><dt>ยกมา</dt><dd>{displayClayWeight(row.openingKg)}</dd></div>}
      <div><dt>รับเข้า</dt><dd>{displayClayWeight(row.receivedKg)}</dd></div>
      <div><dt>เบิกเข้าโม่</dt><dd>{displayClayWeight(row.issuedKg)}</dd></div>
      <div><dt>ปรับยอด</dt><dd>{displayClayWeight(row.adjustmentKg)}</dd></div>
     </dl>
     {eligible&&(onIssue||onCount)&&<div className="pressing-actions">
      {onIssue&&Number(row.balanceKg)>0&&<button type="button" className="button secondary" onClick={()=>onIssue(pile)}>เบิก</button>}
      {onCount&&<button type="button" className="button secondary" onClick={()=>onCount(pile)}>ตรวจนับ</button>}
     </div>}
    </li>;
   })}</ul>
  </article>;
 })}</div>;
}

export function MovementTable({state,movements,onOpen}:{state:ClayState;movements:ClayMovement[];onOpen?:(id:number)=>void}){
 return <div className="table-wrap"><table><thead><tr><th>รายการอ้างอิง</th><th>ผู้ขาย</th><th>ประเภทดิน / สี</th><th className="num-col">ก่อน (กก.)</th><th className="num-col">เปลี่ยนแปลง (กก.)</th><th className="num-col">หลัง (กก.)</th></tr></thead>
  <tbody>{movements.map(m=><tr key={`${m.documentId}:${clayPileKey(m)}`}>
   <td>{onOpen?<button type="button" className="quiet" onClick={()=>onOpen(m.documentId)}>เปิด #{m.documentId}</button>:`#${m.documentId}`}</td>
   <td>{supplierName(state.suppliers,m.supplierId)}</td>
   <td>{clayName(state,m.clayTypeId,m.clayColorId)}</td>
   <td className="num-col">{displayClayWeight(m.beforeKg)}</td>
   <td className="num-col">{displayClayWeight(m.deltaKg)}</td>
   <td className="num-col">{displayClayWeight(m.afterKg)}</td>
  </tr>)}</tbody>
 </table></div>;
}

export function CorrectionPreview({state,preview}:{state:ClayState;preview:ClayCorrectionPreview}){
 const after=new Map(preview.after.map(row=>[clayPileKey(row),row.balanceKg]));
 return <InlineAlert tone="info" title="ผลต่อยอดคงเหลือเมื่อบันทึกฉบับแก้ไข">
  <section aria-label="ตรวจผลการแก้ไข" className="raw-clay-preview-section">
   {preview.before.length>0?<div className="table-wrap"><table><thead><tr><th>ผู้ขาย</th><th>ประเภทดิน / สี</th><th className="num-col">ก่อน</th><th className="num-col">หลัง</th></tr></thead>
    <tbody>{preview.before.map(row=><tr key={clayPileKey(row)}><td>{supplierName(state.suppliers,row.supplierId)}</td><td>{clayName(state,row.clayTypeId,row.clayColorId)}</td><td className="num-col">{displayClayWeight(row.balanceKg)}</td><td className="num-col"><strong>{displayClayWeight(after.get(clayPileKey(row))??'0.000')}</strong></td></tr>)}</tbody>
   </table></div>:<p className="helper">ยอดคงเหลือเท่าเดิม</p>}
   {preview.movements.length>0&&<><h4>รายการแก้ไขและจุดตรวจนับที่ได้รับผล</h4><MovementTable state={state} movements={preview.movements}/></>}
  </section>
 </InlineAlert>;
}
