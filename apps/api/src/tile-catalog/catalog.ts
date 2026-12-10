import {fail,text} from '../auth.js';
import {all,one,type Db} from '../database.js';
import {integer,pressingText} from '../pressing/catalog.js';
import {clayRegistryState} from '../clay-registry/catalog.js';
import {resolveClayIdentity} from '../clay-registry/identity.js';
import {formatBoxDimensions,listBoxTypes} from './boxes.js';

type Body=Record<string,unknown>;
export const clays=['แดง','ขาว','ศิลาแลง','สี'] as const;
function positive(value:unknown,label:string,optional=false):number|null{
 if(optional&&(value===null||value===undefined||value===''))return null;
 if(typeof value!=='number'||!Number.isFinite(value)||value<=0)fail(`กรุณาระบุ${label}เป็นจำนวนมากกว่า 0`);
 return value;
}
function dimensions(body:Body){
 const unit=pressingText(body.size_unit??'in','หน่วยขนาด',true);
 if(!['in','mm','cm'].includes(unit))fail('หน่วยขนาดไม่ถูกต้อง');
 return [pressingText(body.shape,'รูปทรง',false),positive(body.size_1,'ขนาดมิติแรก',true),positive(body.size_2,'ขนาดมิติที่สอง',true),unit,positive(body.thickness_mm,'ความหนา',true)];
}
export async function catalogState(db:Db){
 const [clayState,products,bodies,profiles,boxes]=await Promise.all([
  clayRegistryState(db),
  all(db,`SELECT p.*,(i.product_id IS NOT NULL) AS has_image,i.updated_at AS image_updated_at,
   b.code AS box_code,b.name AS box_name,b.width_cm AS box_width_cm,b.length_cm AS box_length_cm,b.height_cm AS box_height_cm
   FROM tile_products p
   LEFT JOIN tile_product_images i ON i.product_id=p.id
   LEFT JOIN box_types b ON b.id=p.box_type_id
   ORDER BY p.id`),
  all(db,'SELECT * FROM tile_bodies ORDER BY id'),
  all(db,`SELECT t.*,c.name clay_name,c.active clay_active,p.active clay_color_active
   FROM pressing_types t LEFT JOIN clay_types c ON c.id=t.clay_type_id LEFT JOIN clay_colors p ON p.id=t.clay_color_id ORDER BY t.id`),
  listBoxTypes(db),
 ]);
 return {
  ...clayState,
  products:products.map(p=>({...p,box_dimensions_label:formatBoxDimensions(p.box_width_cm,p.box_length_cm,p.box_height_cm)})),
  bodies,
  profiles,
  boxes,
 };
}
export async function saveBody(db:Db,body:Body,id?:number){
 const values=[pressingText(body.name,'ชื่อแบบดินปั๊ม',true),...dimensions(body)];
 if(id){
  const used=await one(db,`SELECT 1 FROM pressing_types t WHERE t.body_id=$1 AND (EXISTS(SELECT 1 FROM pressing_orders WHERE type_id=t.id) OR EXISTS(SELECT 1 FROM pressing_stock_sources WHERE type_id=t.id) OR EXISTS(SELECT 1 FROM pressing_sort_results WHERE type_id=t.id)) LIMIT 1`,[id]);
  const current=await one(db,'SELECT * FROM tile_bodies WHERE id=$1',[id]);
  if(!current)fail('ไม่พบแบบดินปั๊ม',404);
  if(used&&['shape','size_1','size_2','size_unit','thickness_mm'].some((key,i)=>current[key]!==values[i+1]))fail('แบบดินปั๊มมีงานอ้างอิงแล้ว กรุณาสร้างแบบใหม่เมื่อลักษณะเปลี่ยน',409);
 }
 const row=id?await one(db,'UPDATE tile_bodies SET name=$1,shape=$2,size_1=$3,size_2=$4,size_unit=$5,thickness_mm=$6 WHERE id=$7 RETURNING id',[...values,id]):await one(db,'INSERT INTO tile_bodies(name,shape,size_1,size_2,size_unit,thickness_mm) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',values);
 if(id)await db.query('UPDATE pressing_types SET width=$1,length=$2 WHERE body_id=$3',[values[2],values[3],id]);
 return row.id as number;
}
export async function saveProduct(db:Db,body:Body,id?:number){
 const previous=id?await one(db,'SELECT description_raw,notes,body_id,box_type_id,pieces_per_box_domestic,pieces_per_box_export,packing_note FROM tile_products WHERE id=$1',[id]):null;
 const mounting=body.mounting_type??null;
 if(mounting!==null&&mounting!=='mesh')fail('รูปแบบการติดตาข่ายไม่ถูกต้อง');
 const bodyId=body.body_id===undefined?previous?.body_id??null:body.body_id===null?null:integer(body.body_id,'แบบดินปั๊ม');
 if(bodyId&&!await one(db,'SELECT id FROM tile_bodies WHERE id=$1',[bodyId]))fail('ไม่พบแบบดินปั๊ม');
 const boxTypeId=body.box_type_id===undefined?(previous?.box_type_id??null):(body.box_type_id===null||body.box_type_id===''?null:integer(body.box_type_id,'ขนาดกล่องบรรจุ'));
 if(boxTypeId&&!await one(db,'SELECT id FROM box_types WHERE id=$1',[boxTypeId]))fail('ไม่พบขนาดกล่องบรรจุ');
 const piecesDomestic=body.pieces_per_box_domestic===undefined?(previous?.pieces_per_box_domestic??null):(body.pieces_per_box_domestic===null||body.pieces_per_box_domestic===''?null:integer(body.pieces_per_box_domestic,'จำนวนแผ่นต่อกล่อง (ในประเทศ)'));
 const piecesExport=body.pieces_per_box_export===undefined?(previous?.pieces_per_box_export??null):(body.pieces_per_box_export===null||body.pieces_per_box_export===''?null:integer(body.pieces_per_box_export,'จำนวนแผ่นต่อกล่อง (นอกประเทศ)'));
 const packingNote=body.packing_note===undefined?(previous?.packing_note??null):(text(body.packing_note,'หมายเหตุการบรรจุ',false,300)||null);
 if(body.active!==undefined&&typeof body.active!=='boolean')fail('สถานะสินค้าไม่ถูกต้อง');
 const description=body.description_raw===undefined?(previous?.description_raw??''):(pressingText(body.description_raw,'คำบรรยายต้นฉบับ',false)??'');
 const notes=body.notes===undefined?(previous?.notes??null):pressingText(body.notes,'หมายเหตุ',false);
 const values=[pressingText(body.product_code,'รหัสสินค้า',true),pressingText(body.name,'ชื่อสินค้า',true),...dimensions(body),mounting,bodyId,body.active??true,description,notes,boxTypeId,piecesDomestic,piecesExport,packingNote];
 const row=id?await one(db,`UPDATE tile_products SET product_code=$1,name=$2,shape=$3,size_1=$4,size_2=$5,size_unit=$6,thickness_mm=$7,mounting_type=$8,body_id=$9,active=$10,description_raw=$11,notes=$12,box_type_id=$13,pieces_per_box_domestic=$14,pieces_per_box_export=$15,packing_note=$16 WHERE id=$17 RETURNING id`,[...values,id]):await one(db,`INSERT INTO tile_products(product_code,name,shape,size_1,size_2,size_unit,thickness_mm,mounting_type,body_id,active,description_raw,notes,box_type_id,pieces_per_box_domestic,pieces_per_box_export,packing_note) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,values);
 if(!row)fail('ไม่พบสินค้า',404);return row.id as number;
}
export async function saveProfile(db:Db,body:Body,id?:number){
 if(id && Object.keys(body).length===1 && typeof body.active==='boolean'){
  if(!await one(db,'UPDATE pressing_types SET active=$1 WHERE id=$2 RETURNING id',[body.active,id]))fail('ไม่พบประเภทผลิต',404);
  return id;
 }
 const bodyId=integer(body.body_id,'แบบดินปั๊ม');
 const tileBody=await one(db,'SELECT * FROM tile_bodies WHERE id=$1',[bodyId]);if(!tileBody)fail('ไม่พบแบบดินปั๊ม');
 const clayTypeId=body.clay_type_id==null?(await one(db,"SELECT id FROM clay_types WHERE code=CASE $1::text WHEN 'ขาว' THEN 'WHITE' WHEN 'สี' THEN 'COLORED' WHEN 'แดง' THEN 'RED' WHEN 'ศิลาแลง' THEN 'LATERITE' END",[body.clay]))?.id:integer(body.clay_type_id,'ประเภทดิน');
 if(!clayTypeId)fail('กรุณาเลือกประเภทดิน');
 const identity=await resolveClayIdentity(db,clayTypeId,body.clay_color_id==null?null:integer(body.clay_color_id,'สีดิน'),true);
 if(!id&&identity.clay_code==='COLORED'&&await one(db,"SELECT id FROM pressing_types WHERE body_id=$1 AND clay='สี' AND clay_color_id IS NULL LIMIT 1",[bodyId]))fail('แบบนี้มีค่าผลิตดินสีเดิมที่ยังไม่จับคู่ กรุณาตรวจยืนยันก่อนสร้างรายการใหม่',409);
 body={...body,clay:identity.legacy_clay,clay_color:identity.clay_color_name};
 if(!clays.includes(body.clay as any))fail('กรุณาเลือกประเภทดิน');
 const clayColor=body.clay==='สี'?pressingText(body.clay_color,'สีที่ผสมในดิน',true):null;
 if(body.destination!=='color'&&body.destination!=='kiln')fail('กรุณาเลือกปลายทางเบิก');
 const values=[tileBody.size_1,tileBody.size_2,body.clay,tileBody.name,clayColor,
  integer(body.pieces_per_rack,'จำนวนแผ่นต่อไม้'),integer(body.rest_days,'จำนวนวันพัก',0),body.destination,positive(body.pieces_per_sqm,'แผ่นต่อ ตร.ม.'),bodyId];
 if(id){
  const current=await one(db,'SELECT * FROM pressing_types WHERE id=$1',[id]);if(!current)fail('ไม่พบประเภทผลิต',404);
  const used=await one(db,`SELECT EXISTS(SELECT 1 FROM pressing_orders WHERE type_id=$1) OR EXISTS(SELECT 1 FROM pressing_stock_sources WHERE type_id=$1) OR EXISTS(SELECT 1 FROM pressing_sort_results WHERE type_id=$1) AS used`,[id]);
  // Explicitly linking a legacy identity is allowed; reassigning an already-linked, used identity is not.
  if(used.used&&((current.clay_type_id!=null&&current.clay_type_id!==identity.clay_type_id)||(current.clay_color_id!=null&&current.clay_color_id!==identity.clay_color_id)))fail('ประเภทผลิตมีประวัติแล้ว เปลี่ยนประเภทดินหรือสีดินไม่ได้',409);
  if(used.used&&(current.clay!==body.clay||(current.body_id!==null&&current.body_id!==bodyId)||(body.clay==='สี'&&current.clay_color_id==null&&current.clay_color!==clayColor)))fail('ประเภทผลิตมีประวัติอ้างอิงแล้ว เปลี่ยนดินหรือแบบไม่ได้',409);
  if(used.used&&current.body_id===null&&(current.width!==tileBody.size_1||current.length!==tileBody.size_2||tileBody.size_unit!=='in'))fail('ขนาดประเภทเดิมกับแบบดินปั๊มไม่ตรงกัน กรุณาตรวจหน้างานก่อนจับคู่',409);
  if(used.used){values[3]=current.name;values[4]=current.clay_color;}
 }
 if(await one(db,`SELECT id FROM pressing_types WHERE body_id=$1 AND clay_type_id=$2 AND clay_color_id IS NOT DISTINCT FROM $3::integer AND ($4::integer IS NULL OR id<>$4)`,[bodyId,identity.clay_type_id,identity.clay_color_id,id??null]))fail('มีค่าผลิตของดินและสีดินนี้แล้ว',409);
 const row=id?await one(db,`UPDATE pressing_types SET width=$1,length=$2,clay=$3,name=$4,clay_color=$5,pieces_per_rack=$6,rest_days=$7,destination=$8,pieces_per_sqm=$9,body_id=$10 WHERE id=$11 RETURNING id`,[...values,id]):await one(db,`INSERT INTO pressing_types(width,length,clay,name,clay_color,pieces_per_rack,rest_days,destination,pieces_per_sqm,body_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,values);
 await db.query('UPDATE pressing_types SET clay_type_id=$2,clay_color_id=$3 WHERE id=$1',[row.id,identity.clay_type_id,identity.clay_color_id]);
 return row.id as number;
}

export async function validateProductOrder(db:Db,body:Body,typeId:number){
 const selected=await one(db,'SELECT * FROM pressing_types WHERE id=$1',[typeId]);
 if(selected){
  if(!selected.pieces_per_sqm||selected.pieces_per_rack<=0||selected.rest_days<0)fail('ค่าผลิตยังไม่ครบ');
  const clayTypeId=selected.clay_type_id??(await one(db,"SELECT id FROM clay_types WHERE code=CASE $1::text WHEN 'ขาว' THEN 'WHITE' WHEN 'สี' THEN 'COLORED' WHEN 'แดง' THEN 'RED' WHEN 'ศิลาแลง' THEN 'LATERITE' END",[selected.clay]))?.id;
  if(!clayTypeId)fail('ประเภทดินยังไม่จับคู่ทะเบียน',409);
  await resolveClayIdentity(db,clayTypeId,selected.clay_color_id,true);
  if((body.expected_clay_type_id!==undefined&&body.expected_clay_type_id!==clayTypeId)||(body.expected_clay_color_id!==undefined&&body.expected_clay_color_id!==selected.clay_color_id))fail('ค่าผลิตเปลี่ยนประเภทดินหรือสีดินแล้ว กรุณาโหลดรายการใหม่',409);
 }
 if(body.product_id==null){
  const profile=await one(db,'SELECT body_id FROM pressing_types WHERE id=$1',[typeId]);
  if(profile?.body_id&&body.purpose==='customer')fail('กรุณาเลือกสินค้าสำหรับใบสั่งลูกค้า');
  return null;
 }
 const product=await one(db,'SELECT * FROM tile_products WHERE id=$1',[integer(body.product_id,'สินค้า')]);
 if(!product||!product.active||!product.body_id)fail('สินค้ายังไม่พร้อมผลิต กรุณาตรวจแบบดินปั๊มและค่าผลิต');
 const profile=await one(db,'SELECT * FROM pressing_types WHERE id=$1',[typeId]);
 if(!profile||profile.body_id!==product.body_id)fail('ประเภทผลิตไม่ตรงกับแบบดินปั๊มของสินค้า',409);
 if(!profile.active||!profile.pieces_per_sqm||(profile.clay==='สี'&&!profile.clay_color))fail('ค่าผลิตยังไม่ครบ');
 if(product.mounting_type==='mesh'&&body.purpose!=='customer')fail('สินค้าติดตาข่ายต้องมีออเดอร์ลูกค้า');
 return product;
}
function parseBodyProduction(production:unknown){
 if(!production||typeof production!=='object'||Array.isArray(production))fail('กรุณากรอกค่าผลิต');
 const p=production as Body;
 const destination=p.destination===undefined||p.destination===null||p.destination===''?'color':p.destination;
 if(destination!=='color'&&destination!=='kiln')fail('กรุณาเลือกปลายทางเบิก');
 const restDaysRaw=p.rest_days===undefined||p.rest_days===null||p.rest_days===''?0:p.rest_days;
 if(p.recommend_bisque!==undefined&&typeof p.recommend_bisque!=='boolean')fail('ค่าแนะนำเผาบรีสไม่ถูกต้อง');
 return {
  pieces_per_rack:integer(p.pieces_per_rack,'จำนวนแผ่นต่อไม้'),
  rest_days:integer(restDaysRaw,'จำนวนวันพัก',0),
  pieces_per_sqm:positive(p.pieces_per_sqm,'แผ่นต่อ ตร.ม.') as number,
  destination:destination as 'color'|'kiln',
  recommend_bisque:p.recommend_bisque===undefined?undefined:p.recommend_bisque,
 };
}
export async function resolveOrderTypeId(db:Db,body:Body):Promise<number>{
 if(body.type_id!=null&&body.type_id!=='')return integer(body.type_id,'ประเภทกระเบื้อง');
 if(body.product_id==null)fail('กรุณาเลือกประเภทกระเบื้อง');
 const product=await one(db,'SELECT * FROM tile_products WHERE id=$1',[integer(body.product_id,'สินค้า')]);
 if(!product||!product.active||!product.body_id)fail('สินค้ายังไม่พร้อมผลิต กรุณาตั้งค่าผลิตที่ทะเบียนกระเบื้อง');
 const tileBody=await one(db,'SELECT * FROM tile_bodies WHERE id=$1 FOR UPDATE',[product.body_id]);
 if(!tileBody||!tileBody.pieces_per_rack||tileBody.rest_days==null||!tileBody.pieces_per_sqm||(tileBody.destination!=='color'&&tileBody.destination!=='kiln')){
  fail('สินค้ายังไม่พร้อมผลิต กรุณาตั้งค่าผลิตที่ทะเบียนกระเบื้อง');
 }
 const clayTypeId=integer(body.clay_type_id,'ประเภทดิน');
 const clayColorId=body.clay_color_id==null||body.clay_color_id===''?null:integer(body.clay_color_id,'สีดิน');
 const identity=await resolveClayIdentity(db,clayTypeId,clayColorId,true);
 const existing=await one(db,`SELECT id FROM pressing_types WHERE body_id=$1 AND clay_type_id=$2 AND clay_color_id IS NOT DISTINCT FROM $3::integer`,[tileBody.id,identity.clay_type_id,identity.clay_color_id]);
 if(existing){
  await db.query(`UPDATE pressing_types SET active=true,width=$1,length=$2,name=$3,pieces_per_rack=$4,rest_days=$5,destination=$6,pieces_per_sqm=$7 WHERE id=$8`,
   [tileBody.size_1,tileBody.size_2,tileBody.name,tileBody.pieces_per_rack,tileBody.rest_days,tileBody.destination,tileBody.pieces_per_sqm,existing.id]);
  return existing.id as number;
 }
 if(identity.clay_code==='COLORED'&&await one(db,"SELECT id FROM pressing_types WHERE body_id=$1 AND clay='สี' AND clay_color_id IS NULL LIMIT 1",[tileBody.id])){
  fail('แบบนี้มีค่าผลิตดินสีเดิมที่ยังไม่จับคู่ กรุณาตรวจยืนยันการจับคู่ก่อนสร้างรายการใหม่',409);
 }
 const inserted=await one(db,`INSERT INTO pressing_types(width,length,clay,name,clay_color,pieces_per_rack,rest_days,destination,pieces_per_sqm,body_id,clay_type_id,clay_color_id,active)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true) RETURNING id`,
  [tileBody.size_1,tileBody.size_2,identity.legacy_clay,tileBody.name,identity.clay_color_name,tileBody.pieces_per_rack,tileBody.rest_days,tileBody.destination,tileBody.pieces_per_sqm,tileBody.id,identity.clay_type_id,identity.clay_color_id]);
 return inserted.id as number;
}
export async function saveProductProduction(db:Db,id:number,input:Body){
 const product=await one(db,'SELECT * FROM tile_products WHERE id=$1 FOR UPDATE',[id]);if(!product)fail('ไม่พบสินค้า',404);
 if(input.expected_body_id===undefined||input.expected_body_id!==product.body_id)fail('แบบดินปั๊มของสินค้าเปลี่ยนแล้ว กรุณาโหลดใหม่',409);
 let bodyId=input.body_id==null?null:integer(input.body_id,'แบบดินปั๊ม');
 if(input.clay_type_id==null){
  const values=parseBodyProduction(input.production);
  if(!bodyId){
   bodyId=await saveBody(db,{...product,name:input.new_body_name});
  }else{
   const existingBody=await one(db,'SELECT id FROM tile_bodies WHERE id=$1',[bodyId]);
   if(!existingBody)fail('ไม่พบแบบดินปั๊ม',404);
  }
  await db.query('UPDATE tile_bodies SET pieces_per_rack=$1,rest_days=$2,pieces_per_sqm=$3,destination=$4,recommend_bisque=coalesce($5,recommend_bisque) WHERE id=$6',
   [values.pieces_per_rack,values.rest_days,values.pieces_per_sqm,values.destination,values.recommend_bisque??null,bodyId]);
  await db.query('UPDATE pressing_types SET pieces_per_rack=$1,rest_days=$2,pieces_per_sqm=$3,destination=$4 WHERE body_id=$5 AND active=true',
   [values.pieces_per_rack,values.rest_days,values.pieces_per_sqm,values.destination,bodyId]);
  await db.query('UPDATE tile_products SET body_id=$2 WHERE id=$1',[id,bodyId]);
  return bodyId;
 }
 if(!bodyId)bodyId=await saveBody(db,{...product,name:input.new_body_name});
 const profile=await one(db,'SELECT id FROM pressing_types WHERE body_id=$1 AND clay_type_id=$2 AND clay_color_id IS NOT DISTINCT FROM $3::integer',[bodyId,integer(input.clay_type_id,'ประเภทดิน'),input.clay_color_id??null]);
 if(!profile&&input.clay_color_id!=null&&await one(db,"SELECT id FROM pressing_types WHERE body_id=$1 AND clay='สี' AND clay_color_id IS NULL LIMIT 1",[bodyId]))fail('แบบนี้มีค่าผลิตดินสีเดิมที่ยังไม่จับคู่ กรุณาตรวจยืนยันการจับคู่ก่อนสร้างรายการใหม่',409);
 if(input.profile_id===undefined||(profile?.id??null)!==input.profile_id)fail('ค่าผลิตเปลี่ยนแล้ว กรุณาโหลดใหม่',409);
 const production=input.production;
 if(!production||typeof production!=='object'||Array.isArray(production))fail('กรุณากรอกค่าผลิต');
 const profileId=await saveProfile(db,{...production as Body,body_id:bodyId,clay_type_id:input.clay_type_id,clay_color_id:input.clay_color_id??null},profile?.id);
 const savedValues=parseBodyProduction(production);
 await db.query('UPDATE tile_bodies SET pieces_per_rack=coalesce(pieces_per_rack,$1),rest_days=coalesce(rest_days,$2),pieces_per_sqm=coalesce(pieces_per_sqm,$3),destination=coalesce(destination,$4) WHERE id=$5',
  [savedValues.pieces_per_rack,savedValues.rest_days,savedValues.pieces_per_sqm,savedValues.destination,bodyId]);
 await db.query('UPDATE tile_products SET body_id=$2 WHERE id=$1',[id,bodyId]);return profileId;
}
export async function snapshotOrder(db:Db,orderId:number,product:any){
 const selected=await one(db,'SELECT t.* FROM pressing_types t JOIN pressing_orders o ON o.type_id=t.id WHERE o.id=$1',[orderId]);
 const typeId=selected.clay_type_id??(await one(db,"SELECT id FROM clay_types WHERE code=CASE $1::text WHEN 'ขาว' THEN 'WHITE' WHEN 'สี' THEN 'COLORED' WHEN 'แดง' THEN 'RED' WHEN 'ศิลาแลง' THEN 'LATERITE' END",[selected.clay]))?.id;
 const identity=await resolveClayIdentity(db,typeId,selected.clay_color_id,true);
 await db.query('UPDATE pressing_orders SET clay_type_id=$2,clay_color_id=$3,clay_name_snapshot=$4,clay_color_name_snapshot=$5 WHERE id=$1',[orderId,identity.clay_type_id,identity.clay_color_id,identity.clay_name,identity.clay_color_name]);
 await db.query(`UPDATE pressing_orders o SET product_id=$2,product_snapshot=$3,requires_mesh=$4,
  production_pieces_per_rack=t.pieces_per_rack,production_rest_days=t.rest_days,production_clay_color=coalesce((SELECT name FROM clay_colors WHERE id=t.clay_color_id),t.clay_color),
  pieces_per_sqm=t.pieces_per_sqm,production_destination=coalesce(o.production_destination,t.destination),production_clay=t.clay
  FROM pressing_types t WHERE o.id=$1 AND t.id=o.type_id`,[orderId,product?.id??null,product?JSON.stringify(product):null,product?.mounting_type==='mesh']);
 return orderId;
}
