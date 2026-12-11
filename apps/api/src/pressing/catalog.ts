import { ApiError, fail, text } from '../auth.js';
import { all, one, type Db } from '../database.js';
import { listSelectableEmployeesForSlot } from '../employee-selection/service.js';
import {resolveOrderTypeId,snapshotOrder,validateProductOrder} from '../tile-catalog/catalog.js';
import {resolveClayIdentity} from '../clay-registry/identity.js';

type Body = Record<string, unknown>;

function positiveNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
    fail(`กรุณาระบุ${label}เป็นจำนวนมากกว่า 0`);
  return value;
}

export function integer(value: unknown, label: string, minimum = 1): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum || value > 2147483647)
    fail(`กรุณาระบุ${label}เป็นจำนวนเต็มที่ถูกต้อง`);
  return value;
}

export function calendarDate(value: unknown, label: string): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000')) {
    const date = new Date(value + 'T00:00:00Z');
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value) return value;
  }
  fail(`กรุณาระบุ${label}ให้ถูกต้อง (YYYY-MM-DD)`);
}

export function pressingText(value: unknown, label: string, required: true): string;
export function pressingText(value: unknown, label: string, required: false): string | null;
export function pressingText(value: unknown, label: string, required: boolean): string | null {
  const normalized = text(value ?? undefined, label, required);
  if (/[\u0000\uD800-\uDFFF]/u.test(normalized)) fail(`กรุณาระบุ${label}ให้ถูกต้อง`);
  return normalized || null;
}

export function listTypes(db: Db) {
  return all(db, `SELECT t.*,c.active clay_active,p.active clay_color_active,coalesce(tb.recommend_bisque,false) AS recommend_bisque
    FROM pressing_types t
    LEFT JOIN clay_types c ON c.id=t.clay_type_id
    LEFT JOIN clay_colors p ON p.id=t.clay_color_id
    LEFT JOIN tile_bodies tb ON tb.id=t.body_id
    ORDER BY t.id`);
}

export async function saveType(db: Db, body: Body, id?: number): Promise<number> {
  if(body.clay_color!==undefined)pressingText(body.clay_color,'รายละเอียดดินสี',false);
  const clay=body.clay==='จ้อ'?'ศิลาแลง':body.clay;
  if (clay !== 'แดง' && clay !== 'ขาว' && clay !== 'ศิลาแลง' && clay !== 'สี')
    fail('กรุณาเลือกประเภทดิน');
  if(id){
    const existing=await one(db,'SELECT * FROM pressing_types WHERE id=$1',[id]);
    if(existing?.body_id)fail('ประเภทผลิตที่เชื่อมแบบดินปั๊มแล้วให้แก้ในทะเบียนสินค้ารายดิน',409);
  }
  if (body.destination !== 'color' && body.destination !== 'kiln')
    fail('กรุณาเลือกปลายทางเบิก');
  const current=id?await one(db,'SELECT * FROM pressing_types WHERE id=$1',[id]):null;
  const used=id?await one(db,`SELECT EXISTS(SELECT 1 FROM pressing_orders WHERE type_id=$1) OR EXISTS(SELECT 1 FROM pressing_stock_sources WHERE type_id=$1) OR EXISTS(SELECT 1 FROM pressing_sort_results WHERE type_id=$1) AS used`,[id]):null;
  if(used?.used&&current&&(current.clay!==clay||(body.clay_color!==undefined&&body.clay_color!==current.clay_color)))fail('ประเภทผลิตมีประวัติแล้ว เปลี่ยนดินหรือสีดินไม่ได้',409);
  const registryType=await one(db,"SELECT id FROM clay_types WHERE code=CASE $1::text WHEN 'ขาว' THEN 'WHITE' WHEN 'สี' THEN 'COLORED' WHEN 'แดง' THEN 'RED' WHEN 'ศิลาแลง' THEN 'LATERITE' END",[clay]);
  const colorId=clay==='สี'?(body.clay_color_id==null?current?.clay_color_id??null:integer(body.clay_color_id,'สีดิน')):null;
  const identity=await resolveClayIdentity(db,registryType.id,colorId,true);
  if(used?.used&&current?.clay_color_id!=null&&current.clay_color_id!==colorId)fail('ประเภทผลิตมีประวัติแล้ว เปลี่ยนสีดินไม่ได้',409);
  const values = [
    positiveNumber(body.width, 'ความกว้าง'),
    positiveNumber(body.length, 'ความยาว'),
    clay,
    pressingText(body.name, 'ชื่อเรียก', false),
    used?.used?current.clay_color:identity.clay_color_name,
    integer(body.pieces_per_rack, 'จำนวนแผ่นต่อไม้'),
    integer(body.rest_days, 'จำนวนวันพัก', 0),
    body.destination,
    body.pieces_per_sqm == null ? null : positiveNumber(body.pieces_per_sqm, 'จำนวนแผ่นต่อ ตร.ม.'),
  ];
  if(id){
    const current=await one(db,'SELECT * FROM pressing_types WHERE id=$1',[id]);
    const used=await one(db,`SELECT EXISTS(SELECT 1 FROM pressing_orders WHERE type_id=$1) OR EXISTS(SELECT 1 FROM pressing_stock_sources WHERE type_id=$1) OR EXISTS(SELECT 1 FROM pressing_sort_results WHERE type_id=$1) AS used`,[id]);
    if(current&&used.used&&['width','length','clay','clay_color'].some((key,i)=>current[key]!==values[[0,1,2,4][i]!]))fail('ประเภทผลิตมีประวัติแล้ว เปลี่ยนขนาดหรือดินไม่ได้',409);
  }
  const row = id === undefined
    ? await one(db, `INSERT INTO pressing_types(width,length,clay,name,clay_color,pieces_per_rack,
        rest_days,destination,pieces_per_sqm) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, values)
    : await one(db, `UPDATE pressing_types SET width=$1,length=$2,clay=$3,name=$4,clay_color=$5,
        pieces_per_rack=$6,rest_days=$7,destination=$8,pieces_per_sqm=$9 WHERE id=$10 RETURNING id`, [...values, id]);
  if (!row) fail('ไม่พบประเภทกระเบื้อง', 404);
  await db.query('UPDATE pressing_types SET clay_type_id=$2,clay_color_id=$3 WHERE id=$1',[row.id,identity.clay_type_id,identity.clay_color_id]);
  return row.id;
}

export async function removeType(db: Db, id: number): Promise<boolean> {
  const { referenced } = await one(db, `SELECT EXISTS (SELECT 1 FROM pressing_orders WHERE type_id=$1)
    OR EXISTS (SELECT 1 FROM pressing_stock_sources WHERE type_id=$1)
    OR EXISTS (SELECT 1 FROM pressing_sort_results WHERE type_id=$1)
    OR EXISTS (SELECT 1 FROM finished_stock_movements WHERE type_id=$1) AS referenced`, [id]);
  const query = referenced ? 'UPDATE pressing_types SET active=false WHERE id=$1 RETURNING id'
    : 'DELETE FROM pressing_types WHERE id=$1 RETURNING id';
  if (!(await one(db, query, [id]))) fail('ไม่พบประเภทกระเบื้อง', 404);
  return referenced;
}

function orderNoteText(value: unknown): string | null {
  const normalized = text(value ?? undefined, 'หมายเหตุใบสั่งผลิต', false, 500);
  if (/[\u0000\uD800-\uDFFF]/u.test(normalized)) fail('กรุณาระบุหมายเหตุใบสั่งผลิตให้ถูกต้อง');
  return normalized || null;
}

function orderCustomerNameText(value: unknown): string | null {
  const normalized = text(value ?? undefined, 'ชื่อลูกค้า', false, 160);
  if (/[\u0000\uD800-\uDFFF]/u.test(normalized)) fail('กรุณาระบุชื่อลูกค้าให้ถูกต้อง');
  return normalized || null;
}

const orderBaseCte = `totals AS (
    SELECT order_id, sum(effective_pieces)::double precision AS pieces FROM pressing_effective_entries GROUP BY order_id
  ),
  group_counts AS (
    SELECT group_id, count(*)::integer AS line_count FROM pressing_orders WHERE group_id IS NOT NULL GROUP BY group_id
  ),
  base AS (
    SELECT o.id,o.group_id,o.line_no,o.type_id,o.target_pieces,o.purpose,o.customer_reference,
      coalesce(nullif(btrim(o.customer_name),''), nullif(btrim(g.customer_name),'')) AS customer_name,
      g.note AS group_note,g.created_at AS group_created_at,
      coalesce(gc.line_count,1) AS group_line_count,
      o.customer_pieces,o.allowance_percent,o.allowance_pieces,o.color_id,o.color_name,o.pieces_per_sqm,o.production_clay,
      o.product_id,o.product_snapshot,o.requires_mesh,o.production_clay_color,o.production_pieces_per_rack,o.production_rest_days,o.production_destination,
      o.clay_type_id,o.clay_color_id,o.clay_name_snapshot,o.clay_color_name_snapshot,
      coalesce(tb.recommend_bisque, false) AS recommend_bisque,
      o.product_snapshot->>'name' AS product_name,o.product_snapshot->>'product_code' AS product_code,
      o.target_pieces / o.pieces_per_sqm AS target_square_meters,
      coalesce(t.pieces,0) AS pressed_pieces,
      greatest(o.target_pieces-coalesce(t.pieces,0),0) AS short_pieces,
      greatest(coalesce(t.pieces,0)-o.target_pieces,0) AS over_pieces,
      t.order_id IS NOT NULL AS has_entries,
      EXISTS (SELECT 1 FROM pressing_issues i WHERE i.order_id=o.id) AS has_issues
    FROM pressing_orders o
    LEFT JOIN pressing_order_groups g ON g.id=o.group_id
    LEFT JOIN group_counts gc ON gc.group_id=o.group_id
    LEFT JOIN pressing_types pt ON pt.id=o.type_id
    LEFT JOIN tile_bodies tb ON tb.id=pt.body_id
    LEFT JOIN totals t ON t.order_id=o.id
  )`;

async function queryOrdersSummary(db: Db) {
  const summaryRow = await one(db, `WITH ${orderBaseCte},
    grouped AS (
      SELECT coalesce(group_id, -id) AS group_key,
        bool_or(short_pieces > 0) AS any_short,
        bool_or(over_pieces > 0) AS any_over
      FROM base
      GROUP BY coalesce(group_id, -id)
    )
    SELECT
      (SELECT count(*)::integer FROM base) AS total_orders,
      (SELECT count(*) FILTER (WHERE short_pieces > 0)::integer FROM base) AS short_orders,
      (SELECT count(*) FILTER (WHERE short_pieces = 0 AND over_pieces = 0)::integer FROM base) AS complete_orders,
      (SELECT count(*) FILTER (WHERE over_pieces > 0)::integer FROM base) AS over_orders,
      (SELECT coalesce(sum(target_pieces),0)::bigint FROM base) AS total_target_pieces,
      (SELECT coalesce(sum(pressed_pieces),0)::bigint FROM base) AS total_pressed_pieces,
      (SELECT count(*)::integer FROM grouped) AS total_groups,
      (SELECT count(*) FILTER (WHERE any_short)::integer FROM grouped) AS short_groups,
      (SELECT count(*) FILTER (WHERE NOT any_short AND NOT any_over)::integer FROM grouped) AS complete_groups,
      (SELECT count(*) FILTER (WHERE NOT any_short AND any_over)::integer FROM grouped) AS over_groups`);
  return {
    totalOrders: Number(summaryRow?.total_orders ?? 0),
    shortOrders: Number(summaryRow?.short_orders ?? 0),
    completeOrders: Number(summaryRow?.complete_orders ?? 0),
    overOrders: Number(summaryRow?.over_orders ?? 0),
    totalTargetPieces: Number(summaryRow?.total_target_pieces ?? 0),
    totalPressedPieces: Number(summaryRow?.total_pressed_pieces ?? 0),
    totalGroups: Number(summaryRow?.total_groups ?? 0),
    shortGroups: Number(summaryRow?.short_groups ?? 0),
    completeGroups: Number(summaryRow?.complete_groups ?? 0),
    overGroups: Number(summaryRow?.over_groups ?? 0),
  };
}

export function listOrders(db: Db) {
  return all(db, `WITH ${orderBaseCte} SELECT * FROM base ORDER BY id`);
}

export async function listOrdersPaged(db: Db, query: Record<string, any>) {
  const page = Math.max(1, Math.trunc(Number(query.page) || 1));
  const pageSize = Math.min(100, Math.max(1, Math.trunc(Number(query.pageSize) || 25)));
  const status = typeof query.status === 'string' ? query.status.trim() : '';
  const purpose = typeof query.purpose === 'string' ? query.purpose.trim() : '';
  const search = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';

  const where: string[] = [];
  const values: unknown[] = [];
  if (typeof query.type_id === 'string' && /^[1-9]\d*$/.test(query.type_id)) {
    values.push(Number(query.type_id));
    where.push(`type_id = $${values.length}`);
  }
  if (purpose === 'customer' || purpose === 'stock') {
    values.push(purpose);
    where.push(`purpose = $${values.length}`);
  }
  if (status === 'active' || status === 'short') {
    where.push('short_pieces > 0');
  } else if (status === 'complete') {
    where.push('short_pieces = 0 AND over_pieces = 0');
  } else if (status === 'over') {
    where.push('over_pieces > 0');
  }
  if (search) {
    values.push(`%${search}%`);
    const p = `$${values.length}`;
    where.push(`(lower(coalesce(customer_reference,'')) LIKE ${p} OR lower(coalesce(customer_name,'')) LIKE ${p} OR lower(coalesce(group_note,'')) LIKE ${p} OR lower(coalesce(product_name,'')) LIKE ${p} OR lower(coalesce(product_code,'')) LIKE ${p} OR lower(coalesce(color_name,'')) LIKE ${p} OR lower(coalesce(production_clay,'')) LIKE ${p} OR id::text LIKE ${p} OR coalesce(group_id::text,'') LIKE ${p})`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const offset = (page - 1) * pageSize;

  const [summary, countRow, items] = await Promise.all([
    queryOrdersSummary(db),
    one(db, `WITH ${orderBaseCte} SELECT count(*)::integer AS total FROM base ${whereSql}`, values),
    all(db, `WITH ${orderBaseCte} SELECT * FROM base ${whereSql} ORDER BY id DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`, [...values, pageSize, offset]),
  ]);

  const total = Number(countRow?.total ?? 0);
  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    summary,
  };
}

export async function listOrderGroupsPaged(db: Db, query: Record<string, any>) {
  const page = Math.max(1, Math.trunc(Number(query.page) || 1));
  const pageSize = Math.min(50, Math.max(1, Math.trunc(Number(query.pageSize) || 15)));
  const status = typeof query.status === 'string' ? query.status.trim() : '';
  const purpose = typeof query.purpose === 'string' ? query.purpose.trim() : '';
  const search = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';

  const where: string[] = [];
  const values: unknown[] = [];
  if (typeof query.type_id === 'string' && /^[1-9]\d*$/.test(query.type_id)) {
    values.push(Number(query.type_id));
    where.push(`type_id = $${values.length}`);
  }
  if (purpose === 'customer' || purpose === 'stock') {
    values.push(purpose);
    where.push(`purpose = $${values.length}`);
  }
  if (status === 'active' || status === 'short') {
    where.push('short_lines > 0');
  } else if (status === 'complete') {
    where.push('short_lines = 0 AND over_lines = 0');
  } else if (status === 'over') {
    where.push('short_lines = 0 AND over_lines > 0');
  }
  if (search) {
    values.push(`%${search}%`);
    const p = `$${values.length}`;
    where.push(`search_blob LIKE ${p}`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const offset = (page - 1) * pageSize;

  const groupedCte = `${orderBaseCte},
  grouped AS (
    SELECT
      coalesce(group_id, -id) AS group_key,
      min(group_id) AS group_id,
      min(purpose) AS purpose,
      min(customer_reference) AS customer_reference,
      max(customer_name) AS customer_name,
      max(group_note) AS note,
      max(group_created_at) AS created_at,
      max(id)::integer AS latest_order_id,
      count(*)::integer AS line_count,
      count(*) FILTER (WHERE short_pieces > 0)::integer AS short_lines,
      count(*) FILTER (WHERE short_pieces = 0 AND over_pieces = 0)::integer AS complete_lines,
      count(*) FILTER (WHERE over_pieces > 0)::integer AS over_lines,
      coalesce(sum(target_pieces),0)::bigint AS total_target_pieces,
      coalesce(sum(pressed_pieces),0)::bigint AS total_pressed_pieces,
      coalesce(sum(short_pieces),0)::bigint AS total_short_pieces,
      coalesce(sum(over_pieces),0)::bigint AS total_over_pieces,
      sum(target_square_meters) AS total_target_sqm,
      bool_or(has_entries) AS has_entries,
      bool_or(has_issues) AS has_issues,
      bool_or(requires_mesh) AS has_mesh,
      lower(string_agg(
        concat_ws(' ',
          coalesce(customer_reference,''),
          coalesce(customer_name,''),
          coalesce(group_note,''),
          coalesce(product_name,''),
          coalesce(product_code,''),
          coalesce(color_name,''),
          coalesce(production_clay,''),
          id::text,
          coalesce(group_id::text,'')
        ),
        ' '
      )) AS search_blob
    FROM base
    GROUP BY coalesce(group_id, -id)
  )`;

  const [summary, countRow, groupRows] = await Promise.all([
    queryOrdersSummary(db),
    one(db, `WITH ${groupedCte} SELECT count(*)::integer AS total FROM grouped ${whereSql}`, values),
    all(
      db,
      `WITH ${groupedCte}
       SELECT group_key, group_id, purpose, customer_reference, customer_name, note, created_at, latest_order_id,
         line_count, short_lines, complete_lines, over_lines,
         total_target_pieces, total_pressed_pieces, total_short_pieces, total_over_pieces, total_target_sqm,
         has_entries, has_issues, has_mesh
       FROM grouped ${whereSql}
       ORDER BY latest_order_id DESC
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, pageSize, offset],
    ),
  ]);

  const groupKeys = groupRows.map((row) => Number(row.group_key));
  const childLines = groupKeys.length
    ? await all(
      db,
      `WITH ${orderBaseCte}
       SELECT * FROM base
       WHERE coalesce(group_id, -id) = ANY($1::integer[])
       ORDER BY coalesce(line_no, 1) ASC, id ASC`,
      [groupKeys],
    )
    : [];

  const linesByKey = new Map<number, any[]>();
  for (const line of childLines) {
    const key = line.group_id == null ? -Number(line.id) : Number(line.group_id);
    const list = linesByKey.get(key) ?? [];
    list.push(line);
    linesByKey.set(key, list);
  }

  const items = groupRows.map((row) => {
    const key = Number(row.group_key);
    const hasEntries = Boolean(row.has_entries);
    const hasIssues = Boolean(row.has_issues);
    const used = hasEntries || hasIssues;
    return {
      group_key: key,
      group_id: row.group_id == null ? null : Number(row.group_id),
      purpose: row.purpose as 'customer' | 'stock',
      customer_reference: row.customer_reference as string | null,
      customer_name: row.customer_name as string | null,
      note: row.note as string | null,
      created_at: row.created_at as string | null,
      latest_order_id: Number(row.latest_order_id),
      line_count: Number(row.line_count),
      short_lines: Number(row.short_lines),
      complete_lines: Number(row.complete_lines),
      over_lines: Number(row.over_lines),
      completed_lines: Number(row.line_count) - Number(row.short_lines),
      total_target_pieces: Number(row.total_target_pieces),
      total_pressed_pieces: Number(row.total_pressed_pieces),
      total_short_pieces: Number(row.total_short_pieces),
      total_over_pieces: Number(row.total_over_pieces),
      total_target_sqm: row.total_target_sqm == null ? null : Number(row.total_target_sqm),
      has_entries: hasEntries,
      has_issues: hasIssues,
      has_mesh: Boolean(row.has_mesh),
      can_delete: !used,
      can_edit_reference: row.group_id != null && !used,
      lines: linesByKey.get(key) ?? [],
    };
  });

  const total = Number(countRow?.total ?? 0);
  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    summary,
  };
}

export async function createOrder(db: Db, body: Body, groupMeta?: { groupId: number; lineNo: number }): Promise<number> {
  const typeId = await resolveOrderTypeId(db, body);
  const product=await validateProductOrder(db,body,typeId);
  const purpose = body.purpose;
  if (purpose !== 'customer' && purpose !== 'stock') fail('กรุณาเลือกที่มาของใบสั่งผลิต');
  const reference = purpose === 'customer'
    ? pressingText(body.customer_reference, 'เลขอ้างอิงออเดอร์', true)
    : pressingText(body.customer_reference, 'เลขอ้างอิงออเดอร์', false);
  const customerName = orderCustomerNameText(body.customer_name);
  const groupId = groupMeta?.groupId ?? null;
  const lineNo = groupMeta?.lineNo ?? null;
  const type = await one(db, 'SELECT active,destination,clay,pieces_per_sqm FROM pressing_types WHERE id=$1', [typeId]);
  if (!type) fail('ไม่พบประเภทกระเบื้องที่เลือก');
  if (!type.active) fail('ประเภทกระเบื้องที่เลือกหยุดใช้แล้ว', 409);
  const requestedDestination = body.production_destination;
  if (requestedDestination !== undefined && requestedDestination !== null && requestedDestination !== 'color' && requestedDestination !== 'kiln') {
    fail('เส้นทางผลิตของใบสั่งไม่ถูกต้อง');
  }
  const effectiveDestination: 'color' | 'kiln' =
    requestedDestination === 'color' || requestedDestination === 'kiln'
      ? requestedDestination
      : (type.destination as 'color' | 'kiln');
  const production = !!product || body.customer_pieces !== undefined || body.allowance_percent !== undefined || body.color_id !== undefined || requestedDestination !== undefined;
  if (!production) {
    const target = integer(body.target_pieces, 'ยอดสั่งปั๊ม');
    const saved=(await one(db, `INSERT INTO pressing_orders(type_id,target_pieces,purpose,customer_reference,customer_name,group_id,line_no)
      VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [typeId, target, purpose, reference, customerName, groupId, lineNo])).id;
    return snapshotOrder(db,saved,product);
  }
  if (purpose === 'stock') {
    if (body.customer_pieces !== undefined || body.allowance_percent !== undefined) fail('งานสั่งเก็บสต็อกใช้ยอดเป้าหมาย ไม่ระบุยอดลูกค้าหรือยอดเผื่อ');
    const target=integer(body.target_pieces,'ยอดสั่งผลิตเก็บสต็อก');
    const color=effectiveDestination==='color' && (product || body.color_id != null) ? await one(db,'SELECT id,name FROM color_chart_entries WHERE id=$1',[integer(body.color_id,'สีเคลือบ')]) : null;
    if(effectiveDestination==='color'&&(product || body.color_id != null)&&!color)fail('ไม่พบสีเคลือบที่เลือก');
    const saved=(await one(db,`INSERT INTO pressing_orders(type_id,target_pieces,purpose,customer_reference,customer_name,color_id,color_name,pieces_per_sqm,production_destination,production_clay,group_id,line_no)
      VALUES($1,$2,'stock',$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,[typeId,target,reference,customerName,color?.id??null,color?.name??null,type.pieces_per_sqm,effectiveDestination,type.clay,groupId,lineNo])).id;
    return snapshotOrder(db,saved,product);
  }
  const details = await orderProductionDetails(db, effectiveDestination, body);
  const saved=(await one(db, `INSERT INTO pressing_orders(type_id,target_pieces,purpose,customer_reference,customer_name,
    customer_pieces,allowance_percent,allowance_pieces,color_id,color_name,pieces_per_sqm,production_destination,production_clay,group_id,line_no)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
  [typeId, details.target, purpose, reference, customerName, details.customer, details.percent, details.allowance,
    details.color?.id ?? null, details.color?.name ?? null, type.pieces_per_sqm,effectiveDestination,type.clay,groupId,lineNo])).id;
  return snapshotOrder(db,saved,product);
}

function validateOrderItemsArray(items: unknown): Body[] {
  if (!Array.isArray(items) || items.length < 1) fail('กรุณาระบุรายการสินค้าอย่างน้อย 1 รายการ');
  if (items.length > 50) fail('เพิ่มได้สูงสุด 50 รายการต่อครั้ง');
  return items.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      fail(`รายการที่ ${index + 1}: ข้อมูลรายการไม่ถูกต้อง`);
    }
    return item as Body;
  });
}

export async function createOrderGroup(db: Db, body: Body, actorId: number): Promise<{ groupId: number; orderIds: number[] }> {
  const purpose = body.purpose;
  if (purpose !== 'customer' && purpose !== 'stock') fail('กรุณาเลือกที่มาของใบสั่งผลิต');
  const reference = purpose === 'customer'
    ? pressingText(body.customer_reference, 'เลขอ้างอิงออเดอร์', true)
    : pressingText(body.customer_reference, 'เลขอ้างอิงออเดอร์', false);
  const customerName = orderCustomerNameText(body.customer_name);
  const note = orderNoteText(body.note);
  const items = validateOrderItemsArray(body.items);

  const groupRow = await one(
    db,
    `INSERT INTO pressing_order_groups(purpose,customer_reference,customer_name,note,created_by)
     VALUES($1,$2,$3,$4,$5) RETURNING id`,
    [purpose, reference, customerName, note, actorId],
  );
  const groupId = Number(groupRow.id);
  const orderIds: number[] = [];
  for (let i = 0; i < items.length; i += 1) {
    try {
      const orderId = await createOrder(
        db,
        { ...items[i], purpose, customer_reference: reference, customer_name: customerName },
        { groupId, lineNo: i + 1 },
      );
      orderIds.push(orderId);
    } catch (cause) {
      if (cause instanceof ApiError) {
        fail(`รายการที่ ${i + 1}: ${cause.message}`, cause.status);
      }
      throw cause;
    }
  }
  return { groupId, orderIds };
}

export async function addOrderGroupItems(db: Db, groupId: number, body: Body): Promise<{ groupId: number; orderIds: number[] }> {
  const group = await one(
    db,
    'SELECT id, purpose, customer_reference, customer_name FROM pressing_order_groups WHERE id=$1 FOR UPDATE',
    [groupId],
  );
  if (!group) fail('ไม่พบใบสั่งผลิต', 404);
  const items = validateOrderItemsArray(body.items);
  const lineRow = await one(
    db,
    'SELECT coalesce(max(line_no), 0)::integer AS max_line FROM pressing_orders WHERE group_id=$1',
    [groupId],
  );
  const startLine = Number(lineRow?.max_line ?? 0);
  const orderIds: number[] = [];
  for (let i = 0; i < items.length; i += 1) {
    try {
      const orderId = await createOrder(
        db,
        { ...items[i], purpose: group.purpose, customer_reference: group.customer_reference, customer_name: group.customer_name },
        { groupId, lineNo: startLine + i + 1 },
      );
      orderIds.push(orderId);
    } catch (cause) {
      if (cause instanceof ApiError) {
        fail(`รายการที่ ${i + 1}: ${cause.message}`, cause.status);
      }
      throw cause;
    }
  }
  return { groupId, orderIds };
}

export async function updateOrderGroup(db: Db, groupId: number, body: Body): Promise<{
  groupId: number;
  previousReference: string | null;
  customerReference: string | null;
  previousCustomerName: string | null;
  customerName: string | null;
  previousNote: string | null;
  note: string | null;
}> {
  const group = await one(
    db,
    'SELECT id, purpose, customer_reference, customer_name, note FROM pressing_order_groups WHERE id=$1 FOR UPDATE',
    [groupId],
  );
  if (!group) fail('ไม่พบใบสั่งผลิต', 404);
  await all(db, 'SELECT id FROM pressing_orders WHERE group_id=$1 FOR UPDATE', [groupId]);

  const nextNote = body.note === undefined ? (group.note as string | null) : orderNoteText(body.note);
  const nextCustomerName = body.customer_name === undefined
    ? (group.customer_name as string | null)
    : orderCustomerNameText(body.customer_name);
  const nextRef = body.customer_reference === undefined
    ? (group.customer_reference as string | null)
    : group.purpose === 'customer'
      ? pressingText(body.customer_reference, 'เลขอ้างอิงออเดอร์', true)
      : pressingText(body.customer_reference, 'เลขอ้างอิงออเดอร์', false);

  const refChanged = nextRef !== (group.customer_reference ?? null);
  const customerNameChanged = nextCustomerName !== (group.customer_name ?? null);
  if (refChanged) {
    const usage = await one(
      db,
      `SELECT
        EXISTS (SELECT 1 FROM pressing_entries e JOIN pressing_orders o ON o.id=e.order_id WHERE o.group_id=$1) AS has_entries,
        EXISTS (SELECT 1 FROM pressing_issues i JOIN pressing_orders o ON o.id=i.order_id WHERE o.group_id=$1) AS has_issues`,
      [groupId],
    );
    if (usage?.has_entries || usage?.has_issues) {
      fail('แก้เลขอ้างอิงออเดอร์ไม่ได้ เพราะมีรายการในใบสั่งนี้เริ่มปั๊มหรือเบิกแล้ว', 409);
    }
  }

  await db.query(
    'UPDATE pressing_order_groups SET customer_reference=$1, customer_name=$2, note=$3 WHERE id=$4',
    [nextRef, nextCustomerName, nextNote, groupId],
  );
  if (refChanged || customerNameChanged) {
    await db.query(
      'UPDATE pressing_orders SET customer_reference=$1, customer_name=$2 WHERE group_id=$3',
      [nextRef, nextCustomerName, groupId],
    );
  }
  return {
    groupId,
    previousReference: group.customer_reference as string | null,
    customerReference: nextRef,
    previousCustomerName: group.customer_name as string | null,
    customerName: nextCustomerName,
    previousNote: group.note as string | null,
    note: nextNote,
  };
}

export async function removeOrderGroup(db: Db, groupId: number): Promise<string> {
  const group = await one(
    db,
    'SELECT id, purpose, customer_reference FROM pressing_order_groups WHERE id=$1 FOR UPDATE',
    [groupId],
  );
  if (!group) fail('ไม่พบใบสั่งผลิต', 404);
  const childRows = await all(db, 'SELECT id FROM pressing_orders WHERE group_id=$1 FOR UPDATE', [groupId]);
  const usage = await one(
    db,
    `SELECT
      EXISTS (SELECT 1 FROM pressing_entries e JOIN pressing_orders o ON o.id=e.order_id WHERE o.group_id=$1) AS has_entries,
      EXISTS (SELECT 1 FROM pressing_issues i JOIN pressing_orders o ON o.id=i.order_id WHERE o.group_id=$1) AS has_issues`,
    [groupId],
  );
  if (usage?.has_entries && usage?.has_issues) {
    fail('ลบทั้งใบสั่งไม่ได้ เพราะมีรายการปั๊มและรายการเบิกอ้างถึงแล้ว', 409);
  }
  if (usage?.has_entries) {
    fail('ลบทั้งใบสั่งไม่ได้ เพราะมีรายการปั๊มอ้างถึงแล้ว', 409);
  }
  if (usage?.has_issues) {
    fail('ลบทั้งใบสั่งไม่ได้ เพราะมีรายการเบิกอ้างถึงแล้ว', 409);
  }
  await db.query('DELETE FROM pressing_orders WHERE group_id=$1', [groupId]);
  await db.query('DELETE FROM pressing_order_groups WHERE id=$1', [groupId]);
  return [
    `ชุดใบสั่งผลิต #G${groupId}`,
    `${childRows.length} รายการ`,
    ...(group.customer_reference ? [`ออเดอร์ ${group.customer_reference}`] : []),
  ].join(' · ');
}

async function orderProductionDetails(db: Db, destination: string, body: Body) {
  const customer = integer(body.customer_pieces, 'ยอดลูกค้าสั่ง');
  const percent = integer(body.allowance_percent, 'เปอร์เซ็นต์เผื่อ', 5);
  if (percent > 20) fail('เปอร์เซ็นต์เผื่อต้องอยู่ระหว่าง 5–20');
  const allowance = Math.ceil(customer * percent / 100);
  const target = integer(customer + allowance, 'ยอดสั่งปั๊ม');
  const color = destination === 'color'
    ? await one(db, 'SELECT id,name FROM color_chart_entries WHERE id=$1', [integer(body.color_id, 'สีเคลือบ')])
    : null;
  if (destination === 'color' && !color) fail('ไม่พบสีเคลือบที่เลือก');
  return { customer, percent, allowance, target, color };
}

export async function prepareLegacyOrder(db: Db, id: number, body: Body) {
  const order = await one(db, `SELECT o.*,t.destination,t.clay,t.pieces_per_sqm AS type_rate
    FROM pressing_orders o JOIN pressing_types t ON t.id=o.type_id WHERE o.id=$1`, [id]);
  if (!order) fail('ไม่พบใบสั่งผลิต', 404);
  if (order.purpose !== 'customer' || order.customer_pieces !== null) fail('ใบนี้ไม่มีข้อมูลออเดอร์ค้างให้เติม', 409);
  const destination=order.production_destination??order.destination;
  const details = await orderProductionDetails(db, destination, body);
  const { released } = await one(db, `SELECT EXISTS (
    SELECT 1 FROM pressing_entries e JOIN pressing_stock_sources s ON s.entry_id=e.id
    JOIN pressing_releases r ON r.source_id=s.id WHERE e.order_id=$1) AS released`, [id]);
  if (released && details.target > order.target_pieces) fail('มีการปล่อยส่วนเกินแล้ว กรุณาตรวจยอดที่จัดสรรก่อนเพิ่มเป้าปั๊ม', 409);
  await db.query(`UPDATE pressing_orders SET target_pieces=$2,customer_pieces=$3,allowance_percent=$4,
    allowance_pieces=$5,color_id=$6,color_name=$7,pieces_per_sqm=$8,production_destination=$9,production_clay=$10 WHERE id=$1`,
  [id, details.target, details.customer, details.percent, details.allowance, details.color?.id ?? null,
    details.color?.name ?? null, order.pieces_per_sqm??order.type_rate, destination, order.production_clay??order.clay]);
  return id;
}

export async function updateOrderTarget(db: Db, id: number, body: Body) {
  const target = integer(body.target_pieces, 'ยอดสั่งปั๊ม');
  const order = await one(db, 'SELECT type_id,purpose,customer_reference,target_pieces,customer_pieces FROM pressing_orders WHERE id=$1', [id]);
  if (!order) fail('ไม่พบใบสั่งผลิต', 404);
  if (order.customer_pieces !== null) fail('ยอดสั่งปั๊มคำนวณจากยอดลูกค้าสั่งและเปอร์เซ็นต์เผื่อ', 409);
  for (const field of ['type_id', 'purpose', 'customer_reference','product_id','requires_mesh']) {
    if (body[field] !== undefined && body[field] !== order[field])
      fail('แก้ไขได้เฉพาะยอดสั่งปั๊ม', 409);
  }
  await db.query('UPDATE pressing_orders SET target_pieces=$1 WHERE id=$2', [target, id]);
  return { previous: order.target_pieces as number, target };
}

export async function removeOrder(db: Db, id: number): Promise<string> {
  const order = await one(db, `SELECT o.group_id,o.type_id,o.target_pieces,o.customer_reference,
    t.width,t.length,t.clay,t.name
    FROM pressing_orders o JOIN pressing_types t ON t.id=o.type_id
    WHERE o.id=$1 FOR UPDATE OF o`, [id]);
  if (!order) fail('ไม่พบใบสั่งผลิต', 404);
  const { has_entries, has_issues } = await one(db, `SELECT
    EXISTS (SELECT 1 FROM pressing_entries WHERE order_id=$1) AS has_entries,
    EXISTS (SELECT 1 FROM pressing_issues WHERE order_id=$1) AS has_issues`, [id]);
  if (has_entries && has_issues) fail('ลบไม่ได้ เพราะมีรายการปั๊มและรายการเบิกอ้างถึงใบนี้แล้ว', 409);
  if (has_entries) fail('ลบไม่ได้ เพราะมีรายการปั๊มอ้างถึงใบนี้แล้ว', 409);
  if (has_issues) fail('ลบไม่ได้ เพราะมีรายการเบิกอ้างถึงใบนี้แล้ว', 409);
  await db.query('DELETE FROM pressing_orders WHERE id=$1', [id]);
  if (order.group_id != null) {
    await db.query(
      'DELETE FROM pressing_order_groups WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM pressing_orders WHERE group_id=$1)',
      [order.group_id],
    );
  }
  const tile = `${order.width} × ${order.length} ดิน${order.clay}${order.name ? ` ${order.name}` : ''}`;
  return [`ใบสั่งผลิต #${id}`, `ประเภท #${order.type_id} ${tile}`, `${order.target_pieces} แผ่น`,
    ...(order.customer_reference ? [`ออเดอร์ ${order.customer_reference}`] : [])].join(' · ');
}

export async function listWorkers(db: Db) {
  const { employees } = await listSelectableEmployeesForSlot(db, 'pressing.worker');
  return employees;
}

export function listWorkersWithRule(db: Db) {
  return listSelectableEmployeesForSlot(db, 'pressing.worker');
}
