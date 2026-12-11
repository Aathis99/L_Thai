import { fail, text } from '../auth.js';
import { all, audit, one, type Db } from '../database.js';
import { formatEmployeeName } from '../employee-names.js';
import { listReceipts } from '../finishing/qc.js';
import { integer } from '../pressing/catalog.js';
import { listStock as listPressingStock } from '../pressing/stock.js';
import { listFinishedBalances, listFinishedMovements } from './finished.js';
import { listSelectableEmployeesBySlots, validateEmployeeForSlot } from '../employee-selection/service.js';
import { dbNumericToMillis, millisToNumber, millisToNumericString, parseMillis } from './numbers.js';

type Body = Record<string, unknown>;
type Actor = { id: number; username: string };

function parseOccurredAt(value: unknown): string {
  if (value === undefined || value === null || value === '') return new Date().toISOString();
  if (typeof value !== 'string') fail('วันเวลาไม่ถูกต้อง');
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) fail('วันเวลาไม่ถูกต้อง');
  return new Date(ms).toISOString();
}

function parseBoolean(value: unknown, label: string, defaultValue: boolean): boolean {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'boolean') fail(`${label}ไม่ถูกต้อง`);
  return value;
}

function parseSortOrder(value: unknown, defaultValue = 100): number {
  if (value === undefined || value === null || value === '') return defaultValue;
  return integer(value, 'ลำดับแสดงผล', 0);
}

function normalizeCategoryCode(value: unknown): string {
  const code = text(value, 'รหัสหมวดหมู่', true, 30).toUpperCase();
  if (!/^[A-Z0-9_-]+$/.test(code)) {
    fail('รหัสหมวดหมู่ต้องเป็นตัวอักษรภาษาอังกฤษ ตัวเลข ขีดกลาง หรือขีดล่างเท่านั้น');
  }
  return code;
}

async function generateNextItemCode(db: Db, categoryId: number, categoryCode: string): Promise<string> {
  const prefix = categoryCode.toUpperCase();
  const rows = await all(
    db,
    'SELECT code FROM stock_items WHERE category_id = $1',
    [categoryId],
  );
  const pattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)$`, 'i');
  let maxNumber = 0;
  for (const row of rows) {
    const match = String(row.code ?? '').match(pattern);
    if (match) {
      const n = Number(match[1]);
      if (Number.isSafeInteger(n) && n > maxNumber) maxNumber = n;
    }
  }
  return `${prefix}-${String(maxNumber + 1).padStart(3, '0')}`;
}

async function resolveEmployeeAndDepartment(
  db: Db,
  movementType: 'in' | 'out' | 'adjust',
  employeeIdInput: unknown,
  departmentInput: unknown,
): Promise<{ employeeId: number | null; department: string }> {
  const customDepartment = text(departmentInput, 'แผนก', false, 80);
  if (employeeIdInput === undefined || employeeIdInput === null || employeeIdInput === '') {
    return { employeeId: null, department: customDepartment };
  }
  const slotKey = movementType === 'out' ? 'stock.general.requester' : 'stock.general.handler';
  const label =
    movementType === 'out'
      ? 'ผู้ขอเบิก'
      : movementType === 'in'
        ? 'ผู้นำเข้า / ผู้รับของ'
        : 'ผู้ตรวจนับ';
  const employee = await validateEmployeeForSlot(db, slotKey, employeeIdInput, label, { required: false });
  return {
    employeeId: employee ? employee.id : null,
    department: customDepartment || String(employee?.department ?? ''),
  };
}

export async function createCategory(db: Db, body: Body, actor: Actor): Promise<number> {
  const code = normalizeCategoryCode(body.code);
  const name = text(body.name, 'ชื่อหมวดหมู่', true, 80);
  const description = text(body.description, 'คำอธิบายหมวดหมู่', false, 240);
  const sortOrder = parseSortOrder(body.sort_order, 100);
  const active = parseBoolean(body.active, 'สถานะหมวดหมู่', true);
  const row = await one(
    db,
    `INSERT INTO stock_categories(code, name, description, sort_order, active)
     VALUES($1, $2, $3, $4, $5) RETURNING id`,
    [code, name, description, sortOrder, active],
  );
  await audit(db, actor.username, 'เพิ่มหมวดหมู่สต็อก', `${code} · ${name}`);
  return row.id;
}

export async function updateCategory(db: Db, id: number, body: Body, actor: Actor): Promise<number> {
  const existing = await one(db, 'SELECT * FROM stock_categories WHERE id = $1', [id]);
  if (!existing) fail('ไม่พบหมวดหมู่สต็อก', 404);
  const code = body.code === undefined ? existing.code : normalizeCategoryCode(body.code);
  const name = body.name === undefined ? existing.name : text(body.name, 'ชื่อหมวดหมู่', true, 80);
  const description = body.description === undefined ? existing.description : text(body.description, 'คำอธิบายหมวดหมู่', false, 240);
  const sortOrder = body.sort_order === undefined ? existing.sort_order : parseSortOrder(body.sort_order, existing.sort_order);
  const active = parseBoolean(body.active, 'สถานะหมวดหมู่', existing.active);
  await db.query(
    `UPDATE stock_categories
     SET code = $1, name = $2, description = $3, sort_order = $4, active = $5, updated_at = now()
     WHERE id = $6`,
    [code, name, description, sortOrder, active, id],
  );
  await audit(db, actor.username, 'แก้ไขหมวดหมู่สต็อก', `${code} · ${name}`);
  return id;
}

export async function deleteCategory(db: Db, id: number, actor: Actor): Promise<number> {
  const existing = await one(db, 'SELECT id, code, name FROM stock_categories WHERE id = $1', [id]);
  if (!existing) fail('ไม่พบหมวดหมู่สต็อก', 404);
  const hasItems = await one(db, 'SELECT 1 FROM stock_items WHERE category_id = $1 LIMIT 1', [id]);
  if (hasItems) fail('ลบหมวดหมู่ไม่ได้ เพราะยังมีรายการสินค้าผูกอยู่ในหมวดนี้ กรุณาปิดใช้งานแทน', 409);
  await db.query('DELETE FROM stock_categories WHERE id = $1', [id]);
  await audit(db, actor.username, 'ลบหมวดหมู่สต็อก', `${existing.code} · ${existing.name}`);
  return id;
}

export async function createItem(db: Db, body: Body, actor: Actor): Promise<{ id: number; code: string }> {
  const categoryId = integer(body.category_id, 'หมวดหมู่สต็อก');
  const category = await one(db, 'SELECT id, code, active FROM stock_categories WHERE id = $1', [categoryId]);
  if (!category) fail('ไม่พบหมวดหมู่ที่เลือก');

  const rawCode = text(body.code, 'รหัสสินค้า', false, 40);
  const code = rawCode || (await generateNextItemCode(db, category.id, category.code));
  const name = text(body.name, 'ชื่อสินค้า', true, 160);
  const tags = text(body.tags, 'หมวดย่อย/คำค้นหา', false, 240);
  const unit = text(body.unit, 'หน่วยนับ', true, 40);
  const openingMillis =
    body.opening_quantity === undefined || body.opening_quantity === null || body.opening_quantity === ''
      ? 0
      : parseMillis(body.opening_quantity, 'ยอดตั้งต้น', { allowZero: true });
  const minMillis =
    body.min_quantity === undefined || body.min_quantity === null || body.min_quantity === ''
      ? 0
      : parseMillis(body.min_quantity, 'จุดแจ้งเตือนใกล้หมด', { allowZero: true });
  const location = text(body.location, 'จุดเก็บ/ชั้นวาง', false, 120);
  const note = text(body.note, 'หมายเหตุ', false, 500);
  const active = parseBoolean(body.active, 'สถานะรายการ', true);

  const row = await one(
    db,
    `INSERT INTO stock_items(
       category_id, code, name, tags, unit, quantity, min_quantity, location, note, active, created_by
     ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING id, code`,
    [
      categoryId,
      code,
      name,
      tags,
      unit,
      millisToNumericString(openingMillis),
      millisToNumericString(minMillis),
      location,
      note,
      active,
      actor.id,
    ],
  );

  if (openingMillis > 0) {
    const qtyStr = millisToNumericString(openingMillis);
    await db.query(
      `INSERT INTO stock_movements(
         item_id, movement_type, quantity_delta, balance_after, employee_id, department, reference, note, recorded_by
       ) VALUES($1, 'in', $2, $2, NULL, '', 'ยอดตั้งต้น', '', $3)`,
      [row.id, qtyStr, actor.id],
    );
  }
  await audit(db, actor.username, 'เพิ่มรายการสต็อก', `${row.code} · ${name}`);
  return { id: row.id, code: row.code };
}

export async function updateItem(db: Db, id: number, body: Body, actor: Actor): Promise<number> {
  const existing = await one(db, 'SELECT * FROM stock_items WHERE id = $1', [id]);
  if (!existing) fail('ไม่พบรายการสินค้าในคลัง', 404);

  const categoryId = body.category_id === undefined ? existing.category_id : integer(body.category_id, 'หมวดหมู่สต็อก');
  if (categoryId !== existing.category_id) {
    const cat = await one(db, 'SELECT id FROM stock_categories WHERE id = $1', [categoryId]);
    if (!cat) fail('ไม่พบหมวดหมู่ที่เลือก');
  }

  const code = body.code === undefined ? existing.code : text(body.code, 'รหัสสินค้า', true, 40);
  const name = body.name === undefined ? existing.name : text(body.name, 'ชื่อสินค้า', true, 160);
  const tags = body.tags === undefined ? existing.tags : text(body.tags, 'หมวดย่อย/คำค้นหา', false, 240);
  const unit = body.unit === undefined ? existing.unit : text(body.unit, 'หน่วยนับ', true, 40);
  const minMillis =
    body.min_quantity === undefined
      ? dbNumericToMillis(existing.min_quantity)
      : parseMillis(body.min_quantity, 'จุดแจ้งเตือนใกล้หมด', { allowZero: true });
  const location = body.location === undefined ? existing.location : text(body.location, 'จุดเก็บ/ชั้นวาง', false, 120);
  const note = body.note === undefined ? existing.note : text(body.note, 'หมายเหตุ', false, 500);
  const active = parseBoolean(body.active, 'สถานะรายการ', existing.active);

  await db.query(
    `UPDATE stock_items
     SET category_id = $1, code = $2, name = $3, tags = $4, unit = $5,
         min_quantity = $6, location = $7, note = $8, active = $9, updated_at = now()
     WHERE id = $10`,
    [categoryId, code, name, tags, unit, millisToNumericString(minMillis), location, note, active, id],
  );
  await audit(db, actor.username, 'แก้ไขรายการสต็อก', `${code} · ${name}`);
  return id;
}

export async function deleteItem(db: Db, id: number, actor: Actor): Promise<number> {
  const existing = await one(db, 'SELECT id, code, name FROM stock_items WHERE id = $1 FOR UPDATE', [id]);
  if (!existing) fail('ไม่พบรายการสินค้าในคลัง', 404);
  const hasMovements = await one(db, 'SELECT 1 FROM stock_movements WHERE item_id = $1 LIMIT 1', [id]);
  if (hasMovements) {
    fail('ลบถาวรไม่ได้ เพราะรายการนี้มีประวัติรับ–เบิกแล้ว กรุณาใช้การปิดใช้งานแทน', 409);
  }
  await db.query('DELETE FROM stock_items WHERE id = $1', [id]);
  await audit(db, actor.username, 'ลบรายการสต็อก', `${existing.code} · ${existing.name}`);
  return id;
}

export async function recordStockMovement(
  db: Db,
  body: Body,
  actor: Actor,
): Promise<{ id: number; balance_after: number }> {
  const itemId = integer(body.item_id, 'รายการสินค้า');
  const movementType = body.movement_type;
  if (movementType !== 'in' && movementType !== 'out' && movementType !== 'adjust') {
    fail('ประเภทการเคลื่อนไหวไม่ถูกต้อง');
  }

  const item = await one(db, 'SELECT * FROM stock_items WHERE id = $1 FOR UPDATE', [itemId]);
  if (!item) fail('ไม่พบรายการสินค้าในคลัง', 404);

  const currentMillis = dbNumericToMillis(item.quantity);
  const occurredAt = parseOccurredAt(body.occurred_at);
  const reference = text(body.reference, 'อ้างอิง/วัตถุประสงค์', false, 160);
  const note = text(body.note, 'หมายเหตุ', movementType === 'adjust', 500);
  const { employeeId, department } = await resolveEmployeeAndDepartment(db, movementType, body.employee_id, body.department);

  let deltaMillis: number;
  if (movementType === 'in') {
    deltaMillis = parseMillis(body.quantity, 'จำนวนรับเข้า');
  } else if (movementType === 'out') {
    const outMillis = parseMillis(body.quantity, 'จำนวนเบิกออก');
    if (outMillis > currentMillis) {
      fail(`ยอดคงเหลือไม่พอ (คงเหลือ ${millisToNumber(currentMillis)} ${item.unit})`, 409);
    }
    deltaMillis = -outMillis;
  } else {
    const actualMillis = parseMillis(body.actual_quantity, 'ยอดตรวจนับจริง', { allowZero: true });
    deltaMillis = actualMillis - currentMillis;
    if (deltaMillis === 0) fail('ยอดตรวจนับตรงกับยอดคงเหลือปัจจุบันอยู่แล้ว');
  }

  const nextMillis = currentMillis + deltaMillis;
  if (nextMillis < 0) fail('ยอดคงเหลือต้องไม่ติดลบ', 409);

  await db.query('UPDATE stock_items SET quantity = $1, updated_at = now() WHERE id = $2', [
    millisToNumericString(nextMillis),
    itemId,
  ]);
  const inserted = await one(
    db,
    `INSERT INTO stock_movements(
       item_id, movement_type, quantity_delta, balance_after,
       occurred_at, employee_id, department, reference, note, recorded_by
     ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING id`,
    [
      itemId,
      movementType,
      millisToNumericString(deltaMillis),
      millisToNumericString(nextMillis),
      occurredAt,
      employeeId,
      department,
      reference,
      note,
      actor.id,
    ],
  );
  const actionLabel =
    movementType === 'in'
      ? 'รับเข้าสต็อก'
      : movementType === 'out'
        ? 'เบิกออกสต็อก'
        : 'ปรับยอดสต็อก';
  await audit(
    db,
    actor.username,
    actionLabel,
    `${item.code} (${deltaMillis > 0 ? '+' : ''}${millisToNumber(deltaMillis)} ${item.unit})`,
  );
  return { id: inserted.id, balance_after: millisToNumber(nextMillis) };
}

export async function voidStockMovement(
  db: Db,
  id: number,
  body: Body,
  actor: Actor,
): Promise<{ id: number; balance_after: number }> {
  const reason = text(body.reason, 'เหตุผลในการยกเลิก', true, 500);
  const movement = await one(db, 'SELECT * FROM stock_movements WHERE id = $1 FOR UPDATE', [id]);
  if (!movement) fail('ไม่พบรายการเคลื่อนไหวสต็อก', 404);
  if (movement.voided_at) fail('รายการนี้ถูกยกเลิกไปแล้ว', 409);

  const item = await one(db, 'SELECT * FROM stock_items WHERE id = $1 FOR UPDATE', [movement.item_id]);
  if (!item) fail('ไม่พบรายการสินค้าในคลัง', 404);

  const currentMillis = dbNumericToMillis(item.quantity);
  const deltaMillis = dbNumericToMillis(movement.quantity_delta);
  const revertedMillis = currentMillis - deltaMillis;
  if (revertedMillis < 0) {
    fail('ไม่สามารถยกเลิกรายการนี้ได้ เพราะจะทำให้ยอดคงเหลือติดลบ', 409);
  }

  await db.query('UPDATE stock_items SET quantity = $1, updated_at = now() WHERE id = $2', [
    millisToNumericString(revertedMillis),
    item.id,
  ]);
  await db.query(
    'UPDATE stock_movements SET voided_at = now(), voided_by = $2, void_reason = $3 WHERE id = $1',
    [id, actor.id, reason],
  );
  await audit(db, actor.username, 'ยกเลิกรายการเคลื่อนไหวสต็อก', `${item.code} #${id} · ${reason}`);
  return { id, balance_after: millisToNumber(revertedMillis) };
}

async function listGeneralMovements(db: Db, limit = 300) {
  const rows = await all(
    db,
    `SELECT
       m.id,
       m.item_id,
       i.code AS item_code,
       i.name AS item_name,
       i.unit AS item_unit,
       i.category_id,
       c.name AS category_name,
       m.movement_type,
       m.quantity_delta::double precision AS quantity_delta,
       m.balance_after::double precision AS balance_after,
       m.occurred_at,
       m.employee_id,
       m.department,
       m.reference,
       m.note,
       m.recorded_by,
       u.username AS recorded_by_username,
       m.recorded_at,
       m.voided_at,
       m.voided_by,
       vu.username AS voided_by_username,
       m.void_reason,
       e.prefix AS emp_prefix,
       e.first_name AS emp_first_name,
       e.last_name AS emp_last_name,
       e.code AS emp_code
     FROM stock_movements m
     JOIN stock_items i ON i.id = m.item_id
     JOIN stock_categories c ON c.id = i.category_id
     JOIN users u ON u.id = m.recorded_by
     LEFT JOIN users vu ON vu.id = m.voided_by
     LEFT JOIN employees e ON e.id = m.employee_id
     ORDER BY m.occurred_at DESC, m.id DESC
     LIMIT $1`,
    [limit],
  );
  return rows.map((row) => ({
    id: row.id,
    item_id: row.item_id,
    item_code: row.item_code,
    item_name: row.item_name,
    item_unit: row.item_unit,
    category_id: row.category_id,
    category_name: row.category_name,
    movement_type: row.movement_type,
    quantity_delta: Number(row.quantity_delta),
    balance_after: Number(row.balance_after),
    occurred_at: row.occurred_at,
    employee_id: row.employee_id,
    employee_code: row.emp_code ?? null,
    employee_name: row.emp_first_name
      ? formatEmployeeName({ prefix: row.emp_prefix, first_name: row.emp_first_name, last_name: row.emp_last_name })
      : null,
    department: row.department,
    reference: row.reference,
    note: row.note,
    recorded_by: row.recorded_by,
    recorded_by_username: row.recorded_by_username,
    recorded_at: row.recorded_at,
    voided_at: row.voided_at,
    voided_by: row.voided_by,
    voided_by_username: row.voided_by_username ?? null,
    void_reason: row.void_reason,
  }));
}

export async function readStockState(
  db: Db,
  access: { stockRead: boolean; finishingRead: boolean; pressingRead: boolean },
) {
  const [
    finished_balances,
    finished_receipts,
    finished_movements,
    tile_types,
    color_chart_options,
    tile_products,
  ] = await Promise.all([
    listFinishedBalances(db),
    listReceipts(db),
    listFinishedMovements(db, 300),
    all(
      db,
      `SELECT id, width, length, clay, name, clay_color, pieces_per_sqm::double precision AS pieces_per_sqm, active
       FROM pressing_types ORDER BY id`,
    ),
    all(
      db,
      `SELECT c.id, c.name, (ci.entry_id IS NOT NULL) AS has_image,
         CASE WHEN ci.entry_id IS NOT NULL THEN md5(ci.image_bytes) ELSE NULL END AS image_etag
       FROM color_chart_entries c
       LEFT JOIN color_chart_images ci ON ci.entry_id = c.id
       ORDER BY c.display_order, c.id`,
    ),
    all(
      db,
      `SELECT id, product_code, name, active FROM tile_products ORDER BY id`,
    ),
  ]);

  if (!access.stockRead) {
    return {
      finished_balances,
      finished_receipts,
      finished_movements,
      tile_types,
      color_chart_options,
      tile_products,
    };
  }

  const [categories, items, employees, movements, todayCounts, pressingStock] = await Promise.all([
    all(
      db,
      `SELECT c.id, c.code, c.name, c.description, c.sort_order, c.active,
         (SELECT count(*)::integer FROM stock_items i WHERE i.category_id = c.id) AS total_items,
         (SELECT count(*)::integer FROM stock_items i WHERE i.category_id = c.id AND i.active) AS active_items
       FROM stock_categories c
       ORDER BY c.sort_order, c.id`,
    ),
    all(
      db,
      `SELECT
         i.id,
         i.category_id,
         i.code,
         i.name,
         i.tags,
         i.unit,
         i.quantity::double precision AS quantity,
         i.min_quantity::double precision AS min_quantity,
         i.location,
         i.note,
         i.active,
         i.created_at,
         i.updated_at,
         (img.item_id IS NOT NULL) AS has_image,
         img.updated_at AS image_updated_at,
         (SELECT count(*)::integer FROM stock_movements m WHERE m.item_id = i.id) AS movement_count
       FROM stock_items i
       LEFT JOIN stock_item_images img ON img.item_id = i.id
       ORDER BY i.active DESC, i.name ASC, i.id ASC`,
    ),
    listSelectableEmployeesBySlots(db, [
      'stock.general.requester',
      'stock.general.handler',
      'stock.finished.handler',
    ]),
    listGeneralMovements(db, 100),
    one(
      db,
      `WITH bkk_day AS (
         SELECT (date_trunc('day', now() AT TIME ZONE 'Asia/Bangkok') AT TIME ZONE 'Asia/Bangkok') AS day_start
       )
       SELECT
         (SELECT count(*)::integer FROM stock_movements, bkk_day
          WHERE voided_at IS NULL AND occurred_at >= bkk_day.day_start) +
         (SELECT count(*)::integer FROM finished_stock_movements, bkk_day
          WHERE voided_at IS NULL AND occurred_at >= bkk_day.day_start)
         AS today_movements`,
    ),
    access.pressingRead ? listPressingStock(db, { onlyRemaining: true }) : Promise.resolve(null),
  ]);

  const activeItems = items.filter((item) => item.active);
  const outCount = activeItems.filter((item) => Number(item.quantity) === 0).length;
  const lowCount = activeItems.filter(
    (item) => Number(item.quantity) > 0 && Number(item.min_quantity) > 0 && Number(item.quantity) <= Number(item.min_quantity),
  ).length;

  const summary = {
    active_items: activeItems.length,
    low_stock_count: lowCount,
    out_of_stock_count: outCount,
    today_movements: Number(todayCounts?.today_movements ?? 0),
    finished_sku_count: finished_balances.length,
    finished_total_pieces: finished_balances.reduce((sum, row) => sum + Number(row.pieces), 0),
  };

  const result: Record<string, unknown> = {
    categories,
    items,
    employees: employees.union.map(({ id, code, prefix, first_name, last_name, department }) => ({
      id,
      code,
      prefix,
      first_name,
      last_name,
      department,
    })),
    selectableEmployees: {
      generalRequester: employees.bySlot['stock.general.requester'],
      generalHandler: employees.bySlot['stock.general.handler'],
      finishedHandler: employees.bySlot['stock.finished.handler'],
    },
    slotRules: {
      generalRequester: employees.rules['stock.general.requester'],
      generalHandler: employees.rules['stock.general.handler'],
      finishedHandler: employees.rules['stock.finished.handler'],
    },
    movements,
    summary,
    finished_balances,
    finished_receipts,
    finished_movements,
    tile_types,
    color_chart_options,
    tile_products,
  };

  if (pressingStock) {
    const activeSources = pressingStock.filter((s: any) => Number(s.remaining_pieces) > 0);
    result.pressing_summary = {
      source_count: activeSources.length,
      total_pieces: activeSources.reduce((sum: number, s: any) => sum + Number(s.remaining_pieces), 0),
      ready_pieces: activeSources
        .filter((s: any) => s.ready)
        .reduce((sum: number, s: any) => sum + Number(s.remaining_pieces), 0),
      resting_pieces: activeSources
        .filter((s: any) => !s.ready)
        .reduce((sum: number, s: any) => sum + Number(s.remaining_pieces), 0),
    };
  }

  return result;
}

export async function searchStockMovements(db: Db, query: Record<string, unknown>) {
  const scope = typeof query.scope === 'string' && ['all', 'general', 'finished'].includes(query.scope)
    ? query.scope
    : 'all';
  const typeFilter = typeof query.type === 'string' && ['in', 'out', 'adjust', 'opening'].includes(query.type)
    ? query.type
    : '';
  const categoryId = typeof query.category_id === 'string' && /^[1-9]\d*$/.test(query.category_id)
    ? Number(query.category_id)
    : null;
  const search = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';
  const includeVoided = query.include_voided === 'true' || query.include_voided === '1';
  const from = typeof query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.from) ? query.from : '';
  const to = typeof query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.to) ? query.to : '';

  const isPaged = query.page !== undefined || query.pageSize !== undefined;
  const page = Math.max(1, Math.trunc(Number(query.page) || 1));
  const pageSize = Math.min(200, Math.max(1, Math.trunc(Number(query.pageSize) || 50)));
  const rawLimit = typeof query.limit === 'string' && /^[1-9]\d*$/.test(query.limit) ? Number(query.limit) : 200;
  const limit = Math.min(Math.max(rawLimit, 1), 500);

  const gWhere: string[] = [];
  const gVals: unknown[] = [];
  if (!includeVoided) gWhere.push('m.voided_at IS NULL');
  if (typeFilter) { gVals.push(typeFilter); gWhere.push(`m.movement_type = $${gVals.length}`); }
  if (categoryId !== null) { gVals.push(categoryId); gWhere.push(`i.category_id = $${gVals.length}`); }
  if (from) { gVals.push(`${from}T00:00:00+07:00`); gWhere.push(`m.occurred_at >= $${gVals.length}`); }
  if (to) { gVals.push(`${to}T23:59:59.999+07:00`); gWhere.push(`m.occurred_at <= $${gVals.length}`); }
  if (search) {
    gVals.push(`%${search}%`);
    const p = `$${gVals.length}`;
    gWhere.push(`(lower(i.code) LIKE ${p} OR lower(i.name) LIKE ${p} OR lower(c.name) LIKE ${p} OR lower(m.department) LIKE ${p} OR lower(m.reference) LIKE ${p} OR lower(m.note) LIKE ${p} OR lower(u.username) LIKE ${p} OR lower(coalesce(e.code,'')) LIKE ${p} OR lower(concat_ws(' ', nullif(e.prefix,''), e.first_name, nullif(e.last_name,''))) LIKE ${p} OR lower(coalesce(e.first_name,'') || ' ' || coalesce(e.last_name,'')) LIKE ${p})`);
  }
  const gWhereSql = gWhere.length ? `WHERE ${gWhere.join(' AND ')}` : '';

  const fWhere: string[] = [];
  const fVals: unknown[] = [];
  if (!includeVoided) fWhere.push('m.voided_at IS NULL');
  if (typeFilter) { fVals.push(typeFilter); fWhere.push(`m.movement_type = $${fVals.length}`); }
  if (categoryId !== null) fWhere.push('FALSE');
  if (from) { fVals.push(`${from}T00:00:00+07:00`); fWhere.push(`m.occurred_at >= $${fVals.length}`); }
  if (to) { fVals.push(`${to}T23:59:59.999+07:00`); fWhere.push(`m.occurred_at <= $${fVals.length}`); }
  if (search) {
    fVals.push(`%${search}%`);
    const p = `$${fVals.length}`;
    fWhere.push(`(lower(coalesce(p.product_code,'')) LIKE ${p} OR lower(coalesce(p.name,'')) LIKE ${p} OR lower(coalesce(t.name,'')) LIKE ${p} OR lower(m.clay) LIKE ${p} OR lower(coalesce(m.color_name,'')) LIKE ${p} OR lower(m.department) LIKE ${p} OR lower(m.reference) LIKE ${p} OR lower(m.note) LIKE ${p} OR lower(u.username) LIKE ${p} OR lower(coalesce(e.code,'')) LIKE ${p} OR lower(concat_ws(' ', nullif(e.prefix,''), e.first_name, nullif(e.last_name,''))) LIKE ${p} OR lower(coalesce(e.first_name,'') || ' ' || coalesce(e.last_name,'')) LIKE ${p})`);
  }
  const fWhereSql = fWhere.length ? `WHERE ${fWhere.join(' AND ')}` : '';

  const fetchCap = isPaged ? page * pageSize : limit;

  const [gCountRow, fCountRow, general, finished] = await Promise.all([
    scope === 'finished'
      ? Promise.resolve({ total: 0 })
      : one(db, `SELECT count(*)::integer AS total
          FROM stock_movements m
          JOIN stock_items i ON i.id = m.item_id
          JOIN stock_categories c ON c.id = i.category_id
          JOIN users u ON u.id = m.recorded_by
          LEFT JOIN employees e ON e.id = m.employee_id
          ${gWhereSql}`, gVals),
    scope === 'general'
      ? Promise.resolve({ total: 0 })
      : one(db, `SELECT count(*)::integer AS total
          FROM finished_stock_movements m
          JOIN pressing_types t ON t.id = m.type_id
          LEFT JOIN tile_products p ON p.id = m.product_id
          JOIN users u ON u.id = m.recorded_by
          LEFT JOIN employees e ON e.id = m.employee_id
          ${fWhereSql}`, fVals),
    scope === 'finished'
      ? Promise.resolve([])
      : all(db, `SELECT m.id, m.item_id, m.movement_type, m.quantity_delta::double precision AS quantity_delta,
          m.balance_after::double precision AS balance_after, m.occurred_at, m.employee_id, m.department,
          m.reference, m.note, m.recorded_by, m.recorded_at, m.voided_at, m.voided_by, m.void_reason,
          i.code AS item_code, i.name AS item_name, i.unit AS item_unit, i.category_id, c.name AS category_name,
          u.username AS recorded_by_username, vu.username AS voided_by_username,
          concat_ws(' ', nullif(e.prefix,''), nullif(e.first_name,''), nullif(e.last_name,'')) AS employee_name
        FROM stock_movements m
        JOIN stock_items i ON i.id = m.item_id
        JOIN stock_categories c ON c.id = i.category_id
        JOIN users u ON u.id = m.recorded_by
        LEFT JOIN users vu ON vu.id = m.voided_by
        LEFT JOIN employees e ON e.id = m.employee_id
        ${gWhereSql}
        ORDER BY m.occurred_at DESC, m.id DESC
        LIMIT $${gVals.length + 1}`, [...gVals, fetchCap]),
    scope === 'general'
      ? Promise.resolve([])
      : all(db, `SELECT m.id, m.product_id, m.type_id, m.clay, m.color_id, m.color_name, m.grade, m.movement_type,
          m.pieces_delta, m.occurred_at, m.employee_id, m.department, m.reference, m.note, m.recorded_by,
          m.recorded_at, m.voided_at, m.voided_by, m.void_reason,
          p.product_code, p.name AS product_name, t.width AS type_width, t.length AS type_length, t.name AS type_name,
          u.username AS recorded_by_username, vu.username AS voided_by_username,
          concat_ws(' ', nullif(e.prefix,''), nullif(e.first_name,''), nullif(e.last_name,'')) AS employee_name
        FROM finished_stock_movements m
        JOIN pressing_types t ON t.id = m.type_id
        LEFT JOIN tile_products p ON p.id = m.product_id
        JOIN users u ON u.id = m.recorded_by
        LEFT JOIN users vu ON vu.id = m.voided_by
        LEFT JOIN employees e ON e.id = m.employee_id
        ${fWhereSql}
        ORDER BY m.occurred_at DESC, m.id DESC
        LIMIT $${fVals.length + 1}`, [...fVals, fetchCap]),
  ]);

  const combined = [
    ...general.map((row: any) => ({
      scope: 'general' as const,
      id: row.id,
      movement_type: row.movement_type,
      category_id: row.category_id,
      category_name: row.category_name,
      item_id: row.item_id,
      code: row.item_code,
      title: row.item_name,
      subtitle: '',
      quantity_delta: row.quantity_delta,
      balance_after: row.balance_after,
      unit: row.item_unit,
      occurred_at: row.occurred_at,
      employee_id: row.employee_id,
      employee_name: row.employee_name,
      department: row.department,
      reference: row.reference,
      note: row.note,
      recorded_by_username: row.recorded_by_username,
      voided_at: row.voided_at,
      voided_by_username: row.voided_by_username,
      void_reason: row.void_reason,
    })),
    ...finished.map((row: any) => ({
      scope: 'finished' as const,
      id: row.id,
      movement_type: row.movement_type,
      category_id: null,
      category_name: 'สต็อกกระเบื้อง',
      item_id: null,
      code: row.product_code ?? `TYPE-${row.type_id}`,
      title: row.product_name ?? `${row.type_width ?? ''}×${row.type_length ?? ''} ${row.type_name ?? ''}`.trim(),
      subtitle: [
        `ดิน${row.clay}`,
        row.color_name ?? 'บรีส',
        row.grade ? `เกรด ${row.grade}` : null,
      ].filter(Boolean).join(' · '),
      quantity_delta: row.pieces_delta,
      balance_after: null,
      unit: 'แผ่น',
      occurred_at: row.occurred_at,
      employee_id: row.employee_id,
      employee_name: row.employee_name,
      department: row.department,
      reference: row.reference,
      note: row.note,
      recorded_by_username: row.recorded_by_username,
      voided_at: row.voided_at,
      voided_by_username: row.voided_by_username,
      void_reason: row.void_reason,
    })),
  ].sort((a, b) => Date.parse(String(b.occurred_at)) - Date.parse(String(a.occurred_at)) || b.id - a.id);

  const total = Number(gCountRow?.total ?? 0) + Number(fCountRow?.total ?? 0);
  if (isPaged) {
    const start = (page - 1) * pageSize;
    return {
      items: combined.slice(start, start + pageSize),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }
  return { items: combined.slice(0, limit), total };
}
