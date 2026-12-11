import { fail, text } from '../auth.js';
import { all, audit, one, type Db } from '../database.js';
import { integer } from '../pressing/catalog.js';
import { formatEmployeeName } from '../employee-names.js';
import { assertFinishedMovementNotLinkedToShipping } from '../shipping/guards.js';
import { validateEmployeeForSlot } from '../employee-selection/service.js';

type Body = Record<string, unknown>;
type Actor = { id: number; username: string };

const ALLOWED_CLAYS = new Set(['แดง', 'ขาว', 'ศิลาแลง', 'สี']);

const FINISHED_LEDGER_UNION_SQL = `
  SELECT
    o.product_id,
    r.type_id,
    r.clay,
    r.color_id,
    nullif(btrim(coalesce(r.color_name, '')), '') AS color_name,
    NULL::text AS grade,
    r.pieces::integer AS delta,
    o.product_snapshot->>'name' AS product_name,
    o.product_snapshot->>'product_code' AS product_code,
    o.production_clay_color
  FROM finished_stock_receipts r
  LEFT JOIN LATERAL (
    SELECT l.order_id
    FROM firing_qc_loads x
    JOIN firing_loads l ON l.id = x.load_id
    WHERE x.qc_id = r.qc_id
    ORDER BY l.id
    LIMIT 1
  ) origin ON true
  LEFT JOIN pressing_orders o ON o.id = origin.order_id
  WHERE r.voided_at IS NULL

  UNION ALL

  SELECT
    o.product_id,
    a.type_id,
    a.clay,
    a.color_id,
    nullif(btrim(coalesce(a.color_name, '')), '') AS color_name,
    nullif(btrim(coalesce(a.grade, '')), '') AS grade,
    a.pieces::integer AS delta,
    o.product_snapshot->>'name' AS product_name,
    o.product_snapshot->>'product_code' AS product_code,
    o.production_clay_color
  FROM kiln_workflow_allocations a
  JOIN pressing_orders o ON o.id = a.order_id
  WHERE a.destination = 'stock'

  UNION ALL

  SELECT
    m.product_id,
    m.type_id,
    m.clay,
    m.color_id,
    nullif(btrim(coalesce(m.color_name, '')), '') AS color_name,
    nullif(btrim(coalesce(m.grade, '')), '') AS grade,
    m.pieces_delta::integer AS delta,
    tp.name AS product_name,
    tp.product_code AS product_code,
    pt.clay_color AS production_clay_color
  FROM finished_stock_movements m
  LEFT JOIN tile_products tp ON tp.id = m.product_id
  LEFT JOIN pressing_types pt ON pt.id = m.type_id
  WHERE m.voided_at IS NULL
`;

function normalizeOptionalText(value: unknown, label: string, maxLength = 120): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') fail(`${label}ไม่ถูกต้อง`);
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) fail(`${label}ยาวเกิน ${maxLength} ตัวอักษร`);
  return trimmed;
}

function parseOccurredAt(value: unknown): string {
  if (value === undefined || value === null || value === '') return new Date().toISOString();
  if (typeof value !== 'string') fail('วันเวลาไม่ถูกต้อง');
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) fail('วันเวลาไม่ถูกต้อง');
  return new Date(ms).toISOString();
}

function validateClay(value: unknown): string {
  if (typeof value !== 'string' || !ALLOWED_CLAYS.has(value)) {
    fail('กรุณาเลือกประเภทดินให้ถูกต้อง (แดง, ขาว, ศิลาแลง หรือ สี)');
  }
  return value;
}

async function resolveEmployeeAndDepartment(
  db: Db,
  movementType: 'opening' | 'out' | 'adjust',
  employeeIdInput: unknown,
  departmentInput: unknown,
  skipSlotPolicyCheck = false,
): Promise<{ employeeId: number | null; department: string }> {
  const customDepartment = text(departmentInput, 'แผนก', false, 80);
  if (employeeIdInput === undefined || employeeIdInput === null || employeeIdInput === '') {
    return { employeeId: null, department: customDepartment };
  }
  if (skipSlotPolicyCheck) {
    const employeeId = integer(employeeIdInput, 'พนักงาน');
    const employee = await one(db, 'SELECT id, department, active, archived FROM employees WHERE id = $1', [employeeId]);
    if (!employee || employee.archived) fail('ไม่พบพนักงานที่เลือก');
    return {
      employeeId,
      department: customDepartment || String(employee.department ?? ''),
    };
  }
  const label = movementType === 'out' ? 'ผู้ขอเบิก' : 'ผู้ตรวจนับ / ผู้รับผิดชอบ';
  const employee = await validateEmployeeForSlot(db, 'stock.finished.handler', employeeIdInput, label, {
    required: false,
  });
  return {
    employeeId: employee ? employee.id : null,
    department: customDepartment || String(employee?.department ?? ''),
  };
}

export async function getFinishedSkuBalance(
  db: Db,
  sku: {
    product_id: number | null;
    type_id: number;
    clay: string;
    color_id: number | null;
    color_name: string | null;
    grade: string | null;
  },
): Promise<number> {
  const row = await one(
    db,
    `SELECT coalesce(sum(delta), 0)::integer AS pieces
     FROM (${FINISHED_LEDGER_UNION_SQL}) ledger
     WHERE product_id IS NOT DISTINCT FROM $1
       AND type_id = $2
       AND clay = $3
       AND color_id IS NOT DISTINCT FROM $4
       AND color_name IS NOT DISTINCT FROM $5
       AND grade IS NOT DISTINCT FROM $6`,
    [sku.product_id, sku.type_id, sku.clay, sku.color_id, sku.color_name, sku.grade],
  );
  return Number(row?.pieces ?? 0);
}

export async function assertFinishedStockNonNegative(db: Db): Promise<void> {
  const negative = await one(
    db,
    `SELECT type_id, clay, color_name, grade, sum(delta)::integer AS pieces
     FROM (${FINISHED_LEDGER_UNION_SQL}) ledger
     GROUP BY product_id, type_id, clay, color_id, color_name, grade
     HAVING sum(delta) < 0
     LIMIT 1`,
  );
  if (negative) {
    fail('ไม่สามารถลดยอดรับเข้าสต็อกได้ เพราะมีการเบิกสต็อกกระเบื้องออกไปแล้วจนยอดจะติดลบ', 409);
  }
}

export async function listFinishedBalances(db: Db) {
  return all(
    db,
    `WITH grouped AS (
       SELECT
         product_id,
         type_id,
         clay,
         color_id,
         color_name,
         grade,
         sum(delta)::integer AS pieces,
         max(product_name) AS product_name,
         max(product_code) AS product_code,
         max(production_clay_color) AS production_clay_color
       FROM (${FINISHED_LEDGER_UNION_SQL}) ledger
       GROUP BY product_id, type_id, clay, color_id, color_name, grade
     )
     SELECT
       g.product_id,
       g.type_id,
       g.clay,
       g.color_id,
       g.color_name,
       g.grade,
       g.pieces,
       g.product_name,
       g.product_code,
       coalesce(g.production_clay_color, pt.clay_color) AS production_clay_color,
       pt.width AS type_width,
       pt.length AS type_length,
       pt.name AS type_name,
       pt.pieces_per_sqm::double precision AS pieces_per_sqm,
       (ci.entry_id IS NOT NULL) AS has_color_image,
       CASE WHEN ci.entry_id IS NOT NULL THEN md5(ci.image_bytes) ELSE NULL END AS color_image_etag
     FROM grouped g
     JOIN pressing_types pt ON pt.id = g.type_id
     LEFT JOIN color_chart_images ci ON ci.entry_id = g.color_id
     WHERE g.pieces > 0
     ORDER BY g.pieces DESC, g.type_id ASC, g.clay ASC, g.color_name NULLS LAST, g.grade NULLS LAST`,
  );
}

export async function listFinishedMovements(db: Db, limit = 300) {
  const rows = await all(
    db,
    `SELECT
       m.id,
       m.product_id,
       m.type_id,
       m.clay,
       m.color_id,
       m.color_name,
       m.grade,
       m.movement_type,
       m.pieces_delta::integer AS pieces_delta,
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
       tp.name AS product_name,
       tp.product_code AS product_code,
       pt.width AS type_width,
       pt.length AS type_length,
       pt.name AS type_name,
       pt.clay_color AS production_clay_color,
       e.prefix AS emp_prefix,
       e.first_name AS emp_first_name,
       e.last_name AS emp_last_name,
       e.code AS emp_code,
       st.transfer_no AS linked_transfer_no
     FROM finished_stock_movements m
     JOIN pressing_types pt ON pt.id = m.type_id
     JOIN users u ON u.id = m.recorded_by
     LEFT JOIN tile_products tp ON tp.id = m.product_id
     LEFT JOIN users vu ON vu.id = m.voided_by
     LEFT JOIN employees e ON e.id = m.employee_id
     LEFT JOIN shipping_transfer_items sti ON sti.finished_stock_movement_id = m.id
     LEFT JOIN shipping_transfers st ON st.id = sti.transfer_id AND st.status IN ('dispatched', 'received')
     ORDER BY m.occurred_at DESC, m.id DESC
     LIMIT $1`,
    [limit],
  );
  return rows.map((row) => ({
    id: row.id,
    product_id: row.product_id,
    product_name: row.product_name,
    product_code: row.product_code,
    production_clay_color: row.production_clay_color,
    type_id: row.type_id,
    type_width: row.type_width,
    type_length: row.type_length,
    type_name: row.type_name,
    clay: row.clay,
    color_id: row.color_id,
    color_name: row.color_name,
    grade: row.grade,
    movement_type: row.movement_type,
    pieces_delta: Number(row.pieces_delta),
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
    linked_transfer_no: row.linked_transfer_no ?? null,
  }));
}

export async function recordFinishedMovement(
  db: Db,
  body: Body,
  actor: Actor,
  options?: { skipEmployeeSlotPolicy?: boolean },
): Promise<{ id: number; balance_after: number }> {
  const movementType = body.movement_type;
  if (movementType !== 'opening' && movementType !== 'out' && movementType !== 'adjust') {
    fail('ประเภทการเคลื่อนไหวสต็อกกระเบื้องไม่ถูกต้อง');
  }
  const typeId = integer(body.type_id, 'ประเภทกระเบื้อง');
  const typeRow = await one(db, 'SELECT id, clay FROM pressing_types WHERE id = $1', [typeId]);
  if (!typeRow) fail('ไม่พบประเภทกระเบื้องที่เลือก');

  const productId = body.product_id === undefined || body.product_id === null || body.product_id === ''
    ? null
    : integer(body.product_id, 'แบบกระเบื้อง');
  if (productId !== null) {
    const product = await one(db, 'SELECT id FROM tile_products WHERE id = $1', [productId]);
    if (!product) fail('ไม่พบแบบกระเบื้องที่เลือก');
  }

  const clay = validateClay(body.clay);
  const colorId = body.color_id === undefined || body.color_id === null || body.color_id === ''
    ? null
    : integer(body.color_id, 'สีเคลือบ');
  let colorName = normalizeOptionalText(body.color_name, 'ชื่อสี', 120);
  const grade = normalizeOptionalText(body.grade, 'เกรด', 40);

  if (movementType === 'opening' && colorId !== null) {
    const color = await one(db, 'SELECT id, name FROM color_chart_entries WHERE id = $1', [colorId]);
    if (!color) fail('ไม่พบสีที่เลือกในชาร์ตสี');
    if (!colorName) colorName = color.name;
  }

  const occurredAt = parseOccurredAt(body.occurred_at);
  const reference = text(body.reference, 'อ้างอิง/วัตถุประสงค์', false, 160);
  const note = text(body.note, 'หมายเหตุ', movementType === 'adjust', 500);
  const { employeeId, department } = await resolveEmployeeAndDepartment(
    db,
    movementType,
    body.employee_id,
    body.department,
    options?.skipEmployeeSlotPolicy ?? false,
  );

  const sku = { product_id: productId, type_id: typeId, clay, color_id: colorId, color_name: colorName, grade };
  const current = await getFinishedSkuBalance(db, sku);

  let piecesDelta: number;
  if (movementType === 'opening') {
    piecesDelta = integer(body.pieces, 'จำนวนแผ่นตั้งต้น', 1);
  } else if (movementType === 'out') {
    const pieces = integer(body.pieces, 'จำนวนแผ่นที่เบิก', 1);
    if (pieces > current) {
      fail(`สต็อกกระเบื้องคงเหลือไม่พอ (คงเหลือ ${current.toLocaleString('th-TH')} แผ่น)`, 409);
    }
    piecesDelta = -pieces;
  } else {
    const actualPieces = integer(body.actual_pieces, 'ยอดตรวจนับจริง (แผ่น)', 0);
    piecesDelta = actualPieces - current;
    if (piecesDelta === 0) fail('ยอดตรวจนับตรงกับยอดคงเหลือปัจจุบันอยู่แล้ว');
  }

  const balanceAfter = current + piecesDelta;
  if (balanceAfter < 0) fail('ยอดคงเหลือกระเบื้องต้องไม่ติดลบ', 409);

  const inserted = await one(
    db,
    `INSERT INTO finished_stock_movements(
       product_id, type_id, clay, color_id, color_name, grade,
       movement_type, pieces_delta, occurred_at, employee_id, department,
       reference, note, recorded_by
     ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     RETURNING id`,
    [
      productId,
      typeId,
      clay,
      colorId,
      colorName,
      grade,
      movementType,
      piecesDelta,
      occurredAt,
      employeeId,
      department,
      reference,
      note,
      actor.id,
    ],
  );
  const actionLabel =
    movementType === 'opening'
      ? 'ตั้งยอดยกมาสต็อกกระเบื้อง'
      : movementType === 'out'
        ? 'เบิกสต็อกกระเบื้อง'
        : 'ปรับยอดสต็อกกระเบื้อง';
  await audit(db, actor.username, actionLabel, `${inserted.id} (${piecesDelta > 0 ? '+' : ''}${piecesDelta} แผ่น)`);
  return { id: inserted.id, balance_after: balanceAfter };
}

export async function voidFinishedMovement(
  db: Db,
  id: number,
  body: Body,
  actor: Actor,
): Promise<{ id: number; balance_after: number }> {
  const reason = text(body.reason, 'เหตุผลในการยกเลิก', true, 500);
  const movement = await one(db, 'SELECT * FROM finished_stock_movements WHERE id = $1 FOR UPDATE', [id]);
  if (!movement) fail('ไม่พบรายการเคลื่อนไหวสต็อกกระเบื้อง', 404);
  if (movement.voided_at) fail('รายการนี้ถูกยกเลิกไปแล้ว', 409);
  await assertFinishedMovementNotLinkedToShipping(db, id);

  const sku = {
    product_id: movement.product_id ?? null,
    type_id: movement.type_id,
    clay: movement.clay,
    color_id: movement.color_id ?? null,
    color_name: movement.color_name ?? null,
    grade: movement.grade ?? null,
  };
  const current = await getFinishedSkuBalance(db, sku);
  const reverted = current - Number(movement.pieces_delta);
  if (reverted < 0) {
    fail('ไม่สามารถยกเลิกรายการนี้ได้ เพราะจะทำให้ยอดคงเหลือติดลบ', 409);
  }

  await db.query(
    'UPDATE finished_stock_movements SET voided_at = now(), voided_by = $2, void_reason = $3 WHERE id = $1',
    [id, actor.id, reason],
  );
  await audit(db, actor.username, 'ยกเลิกรายการสต็อกกระเบื้อง', `${id} · ${reason}`);
  return { id, balance_after: reverted };
}
