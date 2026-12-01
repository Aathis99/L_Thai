import {useState,type FormEvent} from 'react';
import {splitAlertCopy} from '../../lib/alerts';
import type {ColorChartItem, ColorReferenceTemperature} from '../../lib/color-chart';
import {referenceTemperatureLabel,referenceTemperaturePayload} from '../../lib/color-chart';
import type {Api} from '../../lib/types';
import {InlineAlert} from '../alert/inline-alert';
import {useAlert} from '../alert/provider';

type Props={item:ColorChartItem;canSet:boolean;api:Api;reload:()=>Promise<ColorChartItem[]|null>;onChanged:(fields:ColorReferenceTemperature)=>Promise<void>};
export default function ReferenceTemperature({item,canSet,api,reload,onChanged}:Props){
 const {toast}=useAlert();
 const [editing,setEditing]=useState(false);
 const [draft,setDraft]=useState('');
 const [maximumDraft, setMaximumDraft] = useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 async function begin(){
  if(busy)return;
  setBusy(true);setError('');
  try{
   const items=await reload();
   if(!items){setError('โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณาลองใหม่');return;}
   const current=items.find(value=>value.id===item.id);
   if(!current)return;
   setDraft(String(current.reference_temperature_c ?? ''));
   setMaximumDraft(String(current.reference_temperature_max_c ?? ''));
   setEditing(true);
  }finally{setBusy(false);}
 }
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy)return;
  let body: ReturnType<typeof referenceTemperaturePayload>;
  try{body=referenceTemperaturePayload(draft, maximumDraft);}catch(cause){setError((cause as Error).message);return;}
  setError('');setBusy(true);
  try{
   const { reference_temperature_c, reference_temperature_max_c } = await api<ColorReferenceTemperature>(`/color-chart/${item.id}/reference-temperature`, 'PUT', body);
   setEditing(false);
   await onChanged({ reference_temperature_c, reference_temperature_max_c });
   toast.success('บันทึกอุณหภูมิอ้างอิงแล้ว');
  }catch(cause){
   setError(cause instanceof Error?cause.message:'บันทึกไม่สำเร็จ');
   await reload();
  }finally{setBusy(false);}
 }
 return <section aria-label="อุณหภูมิอ้างอิงของสี">
  <p>อุณหภูมิอ้างอิง: {referenceTemperatureLabel(item.reference_temperature_c, item.reference_temperature_max_c)}</p>
  {error&&<InlineAlert tone="error" {...splitAlertCopy(error,'บันทึกอุณหภูมิไม่สำเร็จ')} />}
  {canSet&&(editing?<form onSubmit={save}>
   <label className="field"><span>อุณหภูมิอ้างอิงหรือค่าเริ่มต้นของช่วง (°C)</span><input name="temperature_c" type="number" step="any" value={draft} onChange={event=>setDraft(event.target.value)} disabled={busy}/></label>
   <label className="field"><span>ค่าสิ้นสุดของช่วง (°C)</span><input name="temperature_max_c" type="number" step="any" value={maximumDraft} onChange={event=>setMaximumDraft(event.target.value)} disabled={busy}/></label>
   <p className="helper">ถ้ามีอุณหภูมิค่าเดียว ให้กรอกเฉพาะช่องแรก เว้นว่างทั้งสองช่องเพื่อล้างค่า</p>
   <button className="button success" disabled={busy} type="submit">{busy?'กำลังบันทึก…':'บันทึกอุณหภูมิ'}</button>
   <button className="button secondary" type="button" disabled={busy} onClick={()=>{setEditing(false);setError('');}}>ยกเลิก</button>
  </form>:<button className="button warning" disabled={busy} type="button" onClick={()=>void begin()}>แก้อุณหภูมิอ้างอิง</button>)}
 </section>;
}
