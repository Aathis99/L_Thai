import { createHash } from 'node:crypto';
import { fail, text } from '../auth.js';
import { all, audit, one, type Db } from '../database.js';
import { formatEmployeeName } from '../employee-names.js';
import { integer } from '../pressing/catalog.js';
import { getFinishedSkuBalance, listFinishedBalances, recordFinishedMovement } from '../stock/finished.js';
import { formatBoxDimensions } from '../tile-catalog/boxes.js';
import { listSelectableEmployeesBySlots, validateEmployeeForSlot } from '../employee-selection/service.js';
import type { EmployeeSelectionSlotKey } from '../employee-selection/schema.js';

type Body = Record<string, unknown>;
type Actor = { id: number; username: string };

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const ALLOWED_CLAYS = new Set(['แดง', 'ขาว', 'ศิลาแลง', 'สี']);

const DEFAULT_WAREHOUSES = ['TJ1'];
const DEFAULT_DESTINATIONS = [
  'สำนักงานกรุงเทพฯ PLANT 1',
  'ลูกค้ารับเอง',
  'สำนักงานใหญ่ (สนญ.)',
];
const DEFAULT_PREFIXES = ['T-B1', 'T-L1', 'SAMPLE T-B1'];

function optionalText(value: unknown, label: string, maxLength = 200): string | null {
  if (value === undefined || value === null) return null;
  const cleaned = text(value, label, false, maxLength);
  return cleaned || null;
}

function isValidCalendarDate(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const date = new Date(`${ymd}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === ymd;
}

function parseTimestamp(value: unknown, label: string, fallbackNow = false): string | null {
  if (value === undefined || value === null || value === '') {
    return fallbackNow ? new Date().toISOString() : null;
  }
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) fail(`${label}ไม่ถูกต้อง`);
    return value.toISOString();
  }
  if (typeof value !== 'string') fail(`${label}ไม่ถูกต้อง`);
  const trimmed = value.trim();
  const datePrefix = trimmed.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (datePrefix && !isValidCalendarDate(datePrefix[1])) fail(`${label}ไม่ถูกต้อง`);
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) fail(`${label}ไม่ถูกต้อง`);
  return new Date(ms).toISOString();
}

function parseOptionalDate(value: unknown, label: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') fail(`${label}ไม่ถูกต้อง`);
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) fail(`${label}ต้องอยู่ในรูปแบบ YYYY-MM-DD`);
  if (!isValidCalendarDate(trimmed)) fail(`${label}ไม่ใช่วันที่จริงในปฏิทิน`);
  return trimmed;
}

function parsePackingMarket(value: unknown, fallback: 'domestic' | 'export'): 'domestic' | 'export' {
  if (value === undefined || value === null || value === '') return fallback;
  if (value === 'domestic' || value === 'export') return value;
  fail('ประเภทตลาดบรรจุต้องเป็นในประเทศ (domestic) หรือนอกประเทศ (export)');
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

function hashTransferRequestPayload(body: Body): string {
  const { request_id: _ignored, ...rest } = body;
  return createHash('sha256').update(stableStringify(rest)).digest('hex');
}

function parseOptionalMoney(value: unknown, label: string): number | null {
  if (value === undefined || value === null || value === '') return null;
  const num = typeof value === 'string' ? Number(value.trim().replace(/,/g, '')) : value;
  if (typeof num !== 'number' || !Number.isFinite(num) || num < 0 || num > 100000000) {
    fail(`${label}ต้องเป็นจำนวนเงินตั้งแต่ 0 ขึ้นไป`);
  }
  return Math.round(num * 100) / 100;
}

function bangkokYearMonth(iso: string): { thaiYear2: string; month2: string } {
  const ms = Date.parse(iso);
  const shifted = new Date((Number.isFinite(ms) ? ms : Date.now()) + BANGKOK_OFFSET_MS);
  const thaiYear = shifted.getUTCFullYear() + 543;
  const thaiYear2 = String(thaiYear).slice(-2);
  const month2 = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  return { thaiYear2, month2 };
}

export async function getNextTransferNo(db: Db, rawPrefix?: unknown, rawTransferAt?: unknown): Promise<{
  prefix: string;
  transfer_no: string;
}> {
  const prefix = optionalText(rawPrefix, 'รหัสนำหน้าใบโอน', 30) ?? 'T-B1';
  const transferAt = parseTimestamp(rawTransferAt, 'วันเวลาจัดส่ง', true)!;
  const { thaiYear2, month2 } = bangkokYearMonth(transferAt);
  const stem = `${prefix}-${thaiYear2}${month2}`;
  const rows = await all(
    db,
    `SELECT transfer_no FROM shipping_transfers
     WHERE lower(btrim(transfer_no)) LIKE lower($1) || '%'`,
    [stem],
  );
  let maxSeq = 0;
  for (const row of rows) {
    const no = String(row.transfer_no ?? '').trim();
    const suffix = no.slice(stem.length);
    if (/^\d{3,}$/.test(suffix)) {
      const seq = Number(suffix);
      if (Number.isSafeInteger(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return {
    prefix,
    transfer_no: `${stem}${String(maxSeq + 1).padStart(3, '0')}`,
  };
}

export async function listSelectableShippingEmployees(db: Db) {
  return listSelectableEmployeesBySlots(db, [
    'shipping.requester',
    'shipping.approver',
    'shipping.lampang_account',
    'shipping.sender',
  ]);
}

async function validateSignatoryEmployee(
  db: Db,
  slotKey: EmployeeSelectionSlotKey,
  rawId: unknown,
  label: string,
  allowExistingId?: number | null,
): Promise<number | null> {
  const emp = await validateEmployeeForSlot(db, slotKey, rawId, label, {
    allowExistingId: allowExistingId ?? null,
    required: false,
  });
  return emp ? emp.id : null;
}

export async function listOrderShippingQueue(db: Db) {
  const rows = await all(
    db,
    `WITH mesh_done AS (
       SELECT order_id, sum(pieces)::integer AS completed_pieces
       FROM tile_mesh_entries
       WHERE voided_at IS NULL
       GROUP BY order_id
     ),
     shipped AS (
       SELECT
         i.order_id,
         sum(i.pieces) FILTER (WHERE t.status IN ('dispatched', 'received'))::integer AS shipped_pieces,
         sum(i.pieces) FILTER (WHERE t.status = 'draft')::integer AS draft_pieces
       FROM shipping_transfer_items i
       JOIN shipping_transfers t ON t.id = i.transfer_id
       WHERE i.source_kind = 'order' AND i.order_id IS NOT NULL
       GROUP BY i.order_id
     )
     SELECT
       o.id AS order_id,
       o.group_id,
       o.line_no,
       o.purpose,
       o.customer_reference AS job_no,
       coalesce(nullif(btrim(o.customer_name), ''), nullif(btrim(g.customer_name), '')) AS customer_name,
       o.customer_pieces,
       o.target_pieces,
       o.product_id,
       o.type_id,
       coalesce(o.product_snapshot->>'product_code', tp.product_code) AS product_code,
       coalesce(o.product_snapshot->>'name', tp.name, pt.name, concat(pt.width, '×', pt.length)) AS product_name,
       o.requires_mesh,
       coalesce(o.clay_name_snapshot, o.production_clay, pt.clay) AS clay,
       coalesce(o.clay_color_name_snapshot, o.production_clay_color, pt.clay_color) AS clay_color,
       o.color_id,
       o.color_name,
       o.production_destination,
       o.pieces_per_sqm,
       tp.box_type_id,
       bt.code AS box_code,
       bt.width_cm AS box_width_cm,
       bt.length_cm AS box_length_cm,
       bt.height_cm AS box_height_cm,
       tp.pieces_per_box_domestic,
       tp.pieces_per_box_export,
       tp.packing_note,
       coalesce(b.ready_pieces, 0)::integer AS qc_allocated_pieces,
       coalesce(m.completed_pieces, 0)::integer AS mesh_completed_pieces,
       CASE
         WHEN o.requires_mesh THEN coalesce(m.completed_pieces, 0)
         ELSE coalesce(b.ready_pieces, 0)
       END::integer AS ready_pieces,
       coalesce(s.shipped_pieces, 0)::integer AS shipped_pieces,
       coalesce(s.draft_pieces, 0)::integer AS draft_pieces
     FROM pressing_orders o
     LEFT JOIN pressing_order_groups g ON g.id = o.group_id
     LEFT JOIN tile_products tp ON tp.id = o.product_id
     LEFT JOIN box_types bt ON bt.id = tp.box_type_id
     LEFT JOIN pressing_types pt ON pt.id = o.type_id
     LEFT JOIN finishing_order_balances b ON b.id = o.id
     LEFT JOIN mesh_done m ON m.order_id = o.id
     LEFT JOIN shipped s ON s.order_id = o.id
     WHERE o.purpose = 'customer'
       AND CASE
         WHEN o.requires_mesh THEN coalesce(m.completed_pieces, 0)
         ELSE coalesce(b.ready_pieces, 0)
       END > coalesce(s.shipped_pieces, 0)
     ORDER BY o.id DESC`,
  );

  return rows.map((row) => {
    const readyPieces = Number(row.ready_pieces ?? 0);
    const shippedPieces = Number(row.shipped_pieces ?? 0);
    const availablePieces = Math.max(0, readyPieces - shippedPieces);
    const clayLabel = row.clay === 'สี' && row.clay_color ? `ดินสี (${row.clay_color})` : row.clay ? `ดิน${row.clay}` : '';
    const detailParts = [
      row.color_name || (row.production_destination === 'kiln' ? 'ไม่เคลือบ' : clayLabel),
      row.requires_mesh ? '(ติดตาข่าย)' : '',
    ].filter(Boolean);
    return {
      order_id: Number(row.order_id),
      group_id: row.group_id == null ? null : Number(row.group_id),
      line_no: row.line_no == null ? null : Number(row.line_no),
      job_no: row.job_no ? String(row.job_no) : '',
      customer_name: row.customer_name ? String(row.customer_name) : '',
      customer_pieces: row.customer_pieces == null ? null : Number(row.customer_pieces),
      product_id: row.product_id == null ? null : Number(row.product_id),
      type_id: Number(row.type_id),
      product_code: row.product_code ? String(row.product_code) : '',
      product_name: row.product_name ? String(row.product_name) : '',
      detail_label: detailParts.join(' ').trim() || clayLabel,
      requires_mesh: Boolean(row.requires_mesh),
      clay: row.clay ? String(row.clay) : '',
      clay_color: row.clay_color ? String(row.clay_color) : null,
      color_id: row.color_id == null ? null : Number(row.color_id),
      color_name: row.color_name ? String(row.color_name) : null,
      pieces_per_sqm: row.pieces_per_sqm == null ? null : Number(row.pieces_per_sqm),
      ready_pieces: readyPieces,
      shipped_pieces: shippedPieces,
      draft_pieces: Number(row.draft_pieces ?? 0),
      available_pieces: availablePieces,
      box_type_id: row.box_type_id == null ? null : Number(row.box_type_id),
      box_code: row.box_code ? String(row.box_code) : null,
      box_dimensions_label: formatBoxDimensions(row.box_width_cm, row.box_length_cm, row.box_height_cm),
      pieces_per_box_domestic: row.pieces_per_box_domestic == null ? null : Number(row.pieces_per_box_domestic),
      pieces_per_box_export: row.pieces_per_box_export == null ? null : Number(row.pieces_per_box_export),
      packing_note: row.packing_note ? String(row.packing_note) : null,
    };
  });
}

async function listFinishedStockShippingQueue(db: Db) {
  const [balances, products] = await Promise.all([
    listFinishedBalances(db),
    all(
      db,
      `SELECT p.id, p.product_code, p.name, p.box_type_id,
         b.code AS box_code, b.width_cm AS box_width_cm, b.length_cm AS box_length_cm, b.height_cm AS box_height_cm,
         p.pieces_per_box_domestic, p.pieces_per_box_export, p.packing_note
       FROM tile_products p
       LEFT JOIN box_types b ON b.id = p.box_type_id`,
    ),
  ]);
  const productById = new Map(products.map((p) => [Number(p.id), p]));

  return balances
    .filter((row) => Number(row.pieces ?? 0) > 0)
    .map((row) => {
      const prod = row.product_id != null ? productById.get(Number(row.product_id)) : undefined;
      return {
        ...row,
        balance: Number(row.pieces ?? 0),
        box_type_id: prod?.box_type_id == null ? null : Number(prod.box_type_id),
        box_code: prod?.box_code ? String(prod.box_code) : null,
        box_dimensions_label: prod
          ? formatBoxDimensions(prod.box_width_cm, prod.box_length_cm, prod.box_height_cm)
          : '',
        pieces_per_box_domestic: prod?.pieces_per_box_domestic == null ? null : Number(prod.pieces_per_box_domestic),
        pieces_per_box_export: prod?.pieces_per_box_export == null ? null : Number(prod.pieces_per_box_export),
        packing_note: prod?.packing_note ? String(prod.packing_note) : null,
      };
    });
}

export async function shippingOverview(db: Db) {
  const [orderQueue, stockQueue, employees, products, colors, summaryRow, presetsRows, nextNo] = await Promise.all([
    listOrderShippingQueue(db),
    listFinishedStockShippingQueue(db),
    listSelectableShippingEmployees(db),
    all(
      db,
      `SELECT p.id, p.product_code, p.name, p.mounting_type, p.active,
         p.box_type_id, b.code AS box_code, b.width_cm AS box_width_cm, b.length_cm AS box_length_cm, b.height_cm AS box_height_cm,
         p.pieces_per_box_domestic, p.pieces_per_box_export, p.packing_note
       FROM tile_products p
       LEFT JOIN box_types b ON b.id = p.box_type_id
       WHERE p.active = true
       ORDER BY p.product_code, p.id`,
    ),
    all(db, 'SELECT id, name FROM color_chart_entries ORDER BY display_order, id'),
    one(
      db,
      `SELECT
         count(*) FILTER (WHERE status = 'draft')::integer AS draft_count,
         count(*) FILTER (WHERE status = 'dispatched')::integer AS dispatched_count,
         count(*) FILTER (WHERE status = 'received')::integer AS received_count,
         count(*) FILTER (WHERE status = 'voided')::integer AS voided_count,
         coalesce((
           SELECT sum(i.pieces) FROM shipping_transfer_items i
           JOIN shipping_transfers t ON t.id = i.transfer_id
           WHERE t.status IN ('dispatched', 'received')
         ), 0)::bigint AS total_dispatched_pieces,
         coalesce((
           SELECT sum(i.boxes) FROM shipping_transfer_items i
           JOIN shipping_transfers t ON t.id = i.transfer_id
           WHERE t.status IN ('dispatched', 'received')
         ), 0)::bigint AS total_dispatched_boxes
       FROM shipping_transfers`,
    ),
    all(
      db,
      `SELECT DISTINCT source_warehouse, destination_name, carrier_name, doc_prefix
       FROM shipping_transfers
       ORDER BY source_warehouse, destination_name`,
    ),
    getNextTransferNo(db, 'T-B1'),
  ]);

  const warehouses = Array.from(new Set([...DEFAULT_WAREHOUSES, ...presetsRows.map((r) => r.source_warehouse).filter(Boolean)]));
  const destinations = Array.from(new Set([...DEFAULT_DESTINATIONS, ...presetsRows.map((r) => r.destination_name).filter(Boolean)]));
  const carriers = Array.from(new Set(presetsRows.map((r) => r.carrier_name).filter(Boolean)));
  const prefixes = Array.from(new Set([...DEFAULT_PREFIXES, ...presetsRows.map((r) => r.doc_prefix).filter(Boolean)]));

  return {
    summary: {
      readyOrderCount: orderQueue.length,
      readyOrderPieces: orderQueue.reduce((sum, r) => sum + r.available_pieces, 0),
      readyStockSkuCount: stockQueue.length,
      readyStockPieces: stockQueue.reduce((sum, r) => sum + r.balance, 0),
      draftCount: Number(summaryRow?.draft_count ?? 0),
      dispatchedCount: Number(summaryRow?.dispatched_count ?? 0),
      receivedCount: Number(summaryRow?.received_count ?? 0),
      voidedCount: Number(summaryRow?.voided_count ?? 0),
      totalDispatchedPieces: Number(summaryRow?.total_dispatched_pieces ?? 0),
      totalDispatchedBoxes: Number(summaryRow?.total_dispatched_boxes ?? 0),
    },
    orderQueue,
    stockQueue,
    employees: employees.union,
    selectableEmployees: {
      requester: employees.bySlot['shipping.requester'],
      approver: employees.bySlot['shipping.approver'],
      lampang_account: employees.bySlot['shipping.lampang_account'],
      sender: employees.bySlot['shipping.sender'],
    },
    slotRules: {
      requester: employees.rules['shipping.requester'],
      approver: employees.rules['shipping.approver'],
      lampang_account: employees.rules['shipping.lampang_account'],
      sender: employees.rules['shipping.sender'],
    },
    products: products.map((p) => ({
      id: Number(p.id),
      product_code: String(p.product_code),
      name: String(p.name),
      mounting_type: p.mounting_type ? String(p.mounting_type) : null,
      box_type_id: p.box_type_id == null ? null : Number(p.box_type_id),
      box_code: p.box_code ? String(p.box_code) : null,
      box_dimensions_label: formatBoxDimensions(p.box_width_cm, p.box_length_cm, p.box_height_cm),
      pieces_per_box_domestic: p.pieces_per_box_domestic == null ? null : Number(p.pieces_per_box_domestic),
      pieces_per_box_export: p.pieces_per_box_export == null ? null : Number(p.pieces_per_box_export),
      packing_note: p.packing_note ? String(p.packing_note) : null,
    })),
    colors: colors.map((c) => ({ id: Number(c.id), name: String(c.name) })),
    presets: { warehouses, destinations, carriers, prefixes },
    nextNumber: nextNo,
  };
}

export async function listTransfersPaged(db: Db, query: Record<string, any>) {
  const page = Math.max(1, Math.trunc(Number(query.page) || 1));
  const pageSize = Math.min(100, Math.max(1, Math.trunc(Number(query.pageSize) || 20)));
  const status = typeof query.status === 'string' ? query.status.trim() : '';
  const search = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';
  const from = typeof query.from === 'string' && query.from.trim() ? parseTimestamp(query.from, 'วันที่เริ่มต้น') : null;
  const to = typeof query.to === 'string' && query.to.trim() ? parseTimestamp(query.to, 'วันที่สิ้นสุด') : null;

  const where: string[] = [];
  const values: unknown[] = [];
  if (['draft', 'dispatched', 'received', 'voided'].includes(status)) {
    values.push(status);
    where.push(`t.status = $${values.length}`);
  }
  if (from) {
    values.push(from);
    where.push(`t.transfer_at >= $${values.length}`);
  }
  if (to) {
    values.push(to);
    where.push(`t.transfer_at <= $${values.length}`);
  }
  if (search) {
    values.push(`%${search}%`);
    const p = `$${values.length}`;
    where.push(`(
      lower(t.transfer_no) LIKE ${p}
      OR lower(coalesce(t.destination_name, '')) LIKE ${p}
      OR lower(coalesce(t.carrier_name, '')) LIKE ${p}
      OR lower(coalesce(t.destination_province, '')) LIKE ${p}
      OR lower(coalesce(t.note, '')) LIKE ${p}
      OR lower(coalesce(t.receiver_name, '')) LIKE ${p}
      OR lower(coalesce(t.bkk_account_name, '')) LIKE ${p}
      OR EXISTS (
        SELECT 1 FROM employees e
        WHERE e.id IN (t.requester_employee_id, t.approver_employee_id, t.lampang_account_employee_id, t.sender_employee_id)
          AND (
            lower(coalesce(e.code, '')) LIKE ${p}
            OR lower(concat_ws(' ', nullif(e.prefix, ''), e.first_name, nullif(e.last_name, ''))) LIKE ${p}
          )
      )
      OR EXISTS (
        SELECT 1 FROM shipping_transfer_items i
        WHERE i.transfer_id = t.id AND (
          lower(coalesce(i.job_no, '')) LIKE ${p}
          OR lower(coalesce(i.customer_name, '')) LIKE ${p}
          OR lower(coalesce(i.product_label, '')) LIKE ${p}
          OR lower(coalesce(i.detail_label, '')) LIKE ${p}
          OR lower(coalesce(i.sales_bill_no, '')) LIKE ${p}
        )
      )
    )`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const offset = (page - 1) * pageSize;

  const [countRow, rows] = await Promise.all([
    one(db, `SELECT count(*)::integer AS total FROM shipping_transfers t ${whereSql}`, values),
    all(
      db,
      `SELECT
         t.*,
         cu.username AS created_by_username,
         du.username AS dispatched_by_username,
         ru.username AS received_by_username,
         vu.username AS voided_by_username,
         coalesce(agg.line_count, 0)::integer AS line_count,
         coalesce(agg.total_boxes, 0)::integer AS total_boxes,
         coalesce(agg.total_loose_pieces, 0)::integer AS total_loose_pieces,
         coalesce(agg.total_pieces, 0)::integer AS total_pieces,
         coalesce(agg.received_lines, 0)::integer AS received_lines,
         coalesce(agg.billed_lines, 0)::integer AS billed_lines,
         agg.job_summary,
         agg.customer_summary
       FROM shipping_transfers t
       LEFT JOIN users cu ON cu.id = t.created_by
       LEFT JOIN users du ON du.id = t.dispatched_by
       LEFT JOIN users ru ON ru.id = t.received_by
       LEFT JOIN users vu ON vu.id = t.voided_by
       LEFT JOIN LATERAL (
         SELECT
           count(*)::integer AS line_count,
           coalesce(sum(i.boxes), 0)::integer AS total_boxes,
           coalesce(sum(i.loose_pieces), 0)::integer AS total_loose_pieces,
           coalesce(sum(i.pieces), 0)::integer AS total_pieces,
           count(*) FILTER (WHERE i.received_on IS NOT NULL)::integer AS received_lines,
           count(*) FILTER (WHERE nullif(btrim(coalesce(i.sales_bill_no, '')), '') IS NOT NULL)::integer AS billed_lines,
           string_agg(DISTINCT nullif(btrim(coalesce(i.job_no, '')), ''), ', ') AS job_summary,
           string_agg(DISTINCT nullif(btrim(coalesce(i.customer_name, '')), ''), ', ') AS customer_summary
         FROM shipping_transfer_items i
         WHERE i.transfer_id = t.id
       ) agg ON true
       ${whereSql}
       ORDER BY t.transfer_at DESC, t.id DESC
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, pageSize, offset],
    ),
  ]);

  const total = Number(countRow?.total ?? 0);
  return {
    items: rows.map((row) => ({
      ...row,
      id: Number(row.id),
      shipping_cost: row.shipping_cost == null ? null : Number(row.shipping_cost),
      line_count: Number(row.line_count ?? 0),
      total_boxes: Number(row.total_boxes ?? 0),
      total_loose_pieces: Number(row.total_loose_pieces ?? 0),
      total_pieces: Number(row.total_pieces ?? 0),
      received_lines: Number(row.received_lines ?? 0),
      billed_lines: Number(row.billed_lines ?? 0),
    })),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getTransferDetail(db: Db, id: number) {
  const header = await one(
    db,
    `SELECT
       t.*,
       cu.username AS created_by_username,
       du.username AS dispatched_by_username,
       ru.username AS received_by_username,
       vu.username AS voided_by_username,
       req_e.prefix AS req_prefix, req_e.first_name AS req_first_name, req_e.last_name AS req_last_name,
       app_e.prefix AS app_prefix, app_e.first_name AS app_first_name, app_e.last_name AS app_last_name,
       lp_e.prefix AS lp_prefix, lp_e.first_name AS lp_first_name, lp_e.last_name AS lp_last_name,
       snd_e.prefix AS snd_prefix, snd_e.first_name AS snd_first_name, snd_e.last_name AS snd_last_name
     FROM shipping_transfers t
     LEFT JOIN users cu ON cu.id = t.created_by
     LEFT JOIN users du ON du.id = t.dispatched_by
     LEFT JOIN users ru ON ru.id = t.received_by
     LEFT JOIN users vu ON vu.id = t.voided_by
     LEFT JOIN employees req_e ON req_e.id = t.requester_employee_id
     LEFT JOIN employees app_e ON app_e.id = t.approver_employee_id
     LEFT JOIN employees lp_e ON lp_e.id = t.lampang_account_employee_id
     LEFT JOIN employees snd_e ON snd_e.id = t.sender_employee_id
     WHERE t.id = $1`,
    [id],
  );
  if (!header) fail('ไม่พบใบโอนจัดส่ง', 404);

  const items = await all(
    db,
    `SELECT i.*,
       to_char(i.sales_bill_date, 'YYYY-MM-DD') AS sales_bill_date_str,
       to_char(i.received_on, 'YYYY-MM-DD') AS received_on_str,
       tp.product_code AS catalog_product_code,
       tp.name AS catalog_product_name,
       tp.pieces_per_box_domestic,
       tp.pieces_per_box_export,
       tp.packing_note
     FROM shipping_transfer_items i
     LEFT JOIN tile_products tp ON tp.id = i.product_id
     WHERE i.transfer_id = $1
     ORDER BY i.line_no ASC, i.id ASC`,
    [id],
  );

  const formatEmp = (prefix: any, first: any, last: any) =>
    first ? formatEmployeeName({ prefix, first_name: first, last_name: last }) : null;

  return {
    id: Number(header.id),
    transfer_no: String(header.transfer_no),
    doc_prefix: String(header.doc_prefix),
    packing_market: header.packing_market as 'domestic' | 'export',
    transfer_at: header.transfer_at,
    source_warehouse: String(header.source_warehouse),
    destination_name: String(header.destination_name),
    status: header.status as 'draft' | 'dispatched' | 'received' | 'voided',
    carrier_name: header.carrier_name ?? null,
    destination_province: header.destination_province ?? null,
    shipping_cost: header.shipping_cost == null ? null : Number(header.shipping_cost),
    note: header.note ?? null,
    requester_employee_id: header.requester_employee_id == null ? null : Number(header.requester_employee_id),
    requester_employee_name: formatEmp(header.req_prefix, header.req_first_name, header.req_last_name),
    approver_employee_id: header.approver_employee_id == null ? null : Number(header.approver_employee_id),
    approver_employee_name: formatEmp(header.app_prefix, header.app_first_name, header.app_last_name),
    lampang_account_employee_id: header.lampang_account_employee_id == null ? null : Number(header.lampang_account_employee_id),
    lampang_account_employee_name: formatEmp(header.lp_prefix, header.lp_first_name, header.lp_last_name),
    sender_employee_id: header.sender_employee_id == null ? null : Number(header.sender_employee_id),
    sender_employee_name: formatEmp(header.snd_prefix, header.snd_first_name, header.snd_last_name),
    receiver_name: header.receiver_name ?? null,
    bkk_account_name: header.bkk_account_name ?? null,
    created_by: Number(header.created_by),
    created_by_username: header.created_by_username ?? null,
    created_at: header.created_at,
    updated_at: header.updated_at,
    dispatched_by: header.dispatched_by == null ? null : Number(header.dispatched_by),
    dispatched_by_username: header.dispatched_by_username ?? null,
    dispatched_at: header.dispatched_at ?? null,
    received_by: header.received_by == null ? null : Number(header.received_by),
    received_by_username: header.received_by_username ?? null,
    received_at: header.received_at ?? null,
    voided_by: header.voided_by == null ? null : Number(header.voided_by),
    voided_by_username: header.voided_by_username ?? null,
    voided_at: header.voided_at ?? null,
    void_reason: header.void_reason ?? null,
    items: items.map((item) => ({
      id: Number(item.id),
      transfer_id: Number(item.transfer_id),
      line_no: Number(item.line_no),
      source_warehouse: String(item.source_warehouse),
      source_kind: item.source_kind as 'order' | 'finished_stock' | 'manual',
      order_id: item.order_id == null ? null : Number(item.order_id),
      product_id: item.product_id == null ? null : Number(item.product_id),
      type_id: item.type_id == null ? null : Number(item.type_id),
      clay: item.clay ?? null,
      color_id: item.color_id == null ? null : Number(item.color_id),
      color_name: item.color_name ?? null,
      grade: item.grade ?? null,
      finished_stock_movement_id: item.finished_stock_movement_id == null ? null : Number(item.finished_stock_movement_id),
      product_label: String(item.product_label),
      detail_label: String(item.detail_label ?? ''),
      box_type_id: item.box_type_id == null ? null : Number(item.box_type_id),
      box_label_snapshot: item.box_label_snapshot ?? null,
      pieces_per_box_snapshot: item.pieces_per_box_snapshot == null ? null : Number(item.pieces_per_box_snapshot),
      boxes: Number(item.boxes),
      loose_pieces: Number(item.loose_pieces),
      pieces: Number(item.pieces),
      job_no: item.job_no ?? null,
      customer_name: item.customer_name ?? null,
      line_note: item.line_note ?? null,
      sales_bill_date: item.sales_bill_date_str ?? null,
      sales_bill_no: item.sales_bill_no ?? null,
      received_on: item.received_on_str ?? null,
      received_at: item.received_at ?? null,
      catalog_product_code: item.catalog_product_code ?? null,
      catalog_product_name: item.catalog_product_name ?? null,
      pieces_per_box_domestic: item.pieces_per_box_domestic == null ? null : Number(item.pieces_per_box_domestic),
      pieces_per_box_export: item.pieces_per_box_export == null ? null : Number(item.pieces_per_box_export),
      packing_note: item.packing_note ?? null,
    })),
  };
}

interface ValidatedItem {
  lineNo: number;
  sourceWarehouse: string;
  sourceKind: 'order' | 'finished_stock' | 'manual';
  orderId: number | null;
  productId: number | null;
  typeId: number | null;
  clay: string | null;
  colorId: number | null;
  colorName: string | null;
  grade: string | null;
  productLabel: string;
  detailLabel: string;
  boxTypeId: number | null;
  boxLabelSnapshot: string | null;
  piecesPerBoxSnapshot: number | null;
  boxes: number;
  loosePieces: number;
  pieces: number;
  jobNo: string | null;
  customerName: string | null;
  lineNote: string | null;
  salesBillDate: string | null;
  salesBillNo: string | null;
  receivedOn: string | null;
}

async function parseAndValidateItems(
  db: Db,
  rawItems: unknown,
  defaultWarehouse: string,
  packingMarket: 'domestic' | 'export',
): Promise<ValidatedItem[]> {
  if (!Array.isArray(rawItems) || rawItems.length < 1) {
    fail('กรุณาระบุรายการสินค้าในใบโอนอย่างน้อย 1 รายการ');
  }
  if (rawItems.length > 60) {
    fail('ใบโอนหนึ่งใบรองรับได้สูงสุด 60 รายการ');
  }

  const parsed: ValidatedItem[] = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    const raw = rawItems[i];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      fail(`รายการที่ ${i + 1}: รูปแบบข้อมูลไม่ถูกต้อง`);
    }
    const item = raw as Body;
    const prefix = `รายการที่ ${i + 1}: `;
    const sourceKind = item.source_kind;
    if (sourceKind !== 'order' && sourceKind !== 'finished_stock' && sourceKind !== 'manual') {
      fail(`${prefix}แหล่งที่มาของรายการไม่ถูกต้อง`);
    }

    const sourceWarehouse = optionalText(item.source_warehouse, `${prefix}คลังต้นทาง`, 40) ?? defaultWarehouse;
    const boxes = integer(item.boxes ?? 0, `${prefix}จำนวนกล่อง`, 0);
    const loosePieces = integer(item.loose_pieces ?? 0, `${prefix}จำนวนเศษชิ้น`, 0);
    const pieces = integer(item.pieces, `${prefix}จำนวนชิ้นรวม`, 1);

    let orderId: number | null = null;
    let productId: number | null = item.product_id == null || item.product_id === '' ? null : integer(item.product_id, `${prefix}สินค้า`);
    let typeId: number | null = item.type_id == null || item.type_id === '' ? null : integer(item.type_id, `${prefix}ประเภทกระเบื้อง`);
    let clay: string | null = optionalText(item.clay, `${prefix}ประเภทดิน`, 30);
    let colorId: number | null = item.color_id == null || item.color_id === '' ? null : integer(item.color_id, `${prefix}สีเคลือบ`);
    let colorName: string | null = optionalText(item.color_name, `${prefix}ชื่อสี`, 120);
    let grade: string | null = optionalText(item.grade, `${prefix}เกรด`, 40);
    let productLabel = optionalText(item.product_label, `${prefix}ชื่อสินค้า/ขนาด`, 180) ?? '';
    let detailLabel = optionalText(item.detail_label, `${prefix}สี/รายละเอียด`, 200) ?? '';
    let jobNo = optionalText(item.job_no, `${prefix}JOB NO`, 80);
    let customerName = optionalText(item.customer_name, `${prefix}ลูกค้า`, 200);
    const lineNote = optionalText(item.line_note, `${prefix}หมายเหตุรายการ`, 240);
    const salesBillDate = parseOptionalDate(item.sales_bill_date, `${prefix}วันที่บิลขาย`);
    const salesBillNo = optionalText(item.sales_bill_no, `${prefix}เลขที่บิลขาย`, 80);
    const receivedOn = parseOptionalDate(item.received_on, `${prefix}วันที่รับสินค้า`);

    if (sourceKind === 'order') {
      orderId = integer(item.order_id, `${prefix}ใบสั่งผลิต`);
      const orderRow = await one(
        db,
        `SELECT o.id, o.purpose, o.customer_reference,
           coalesce(nullif(btrim(o.customer_name), ''), nullif(btrim(g.customer_name), '')) AS customer_name,
           o.product_id, o.type_id, o.color_id, o.color_name, o.requires_mesh,
           coalesce(o.clay_name_snapshot, o.production_clay, pt.clay) AS clay,
           coalesce(o.product_snapshot->>'name', tp.name, pt.name, concat(pt.width, '×', pt.length)) AS product_name
         FROM pressing_orders o
         LEFT JOIN pressing_order_groups g ON g.id = o.group_id
         LEFT JOIN tile_products tp ON tp.id = o.product_id
         LEFT JOIN pressing_types pt ON pt.id = o.type_id
         WHERE o.id = $1`,
        [orderId],
      );
      if (!orderRow) fail(`${prefix}ไม่พบใบสั่งผลิต #${orderId}`, 404);
      if (orderRow.purpose !== 'customer') fail(`${prefix}ใบสั่งผลิต #${orderId} ไม่ใช่งานออเดอร์ลูกค้า`);
      productId = orderRow.product_id == null ? null : Number(orderRow.product_id);
      typeId = Number(orderRow.type_id);
      clay = orderRow.clay ? String(orderRow.clay) : null;
      colorId = orderRow.color_id == null ? null : Number(orderRow.color_id);
      colorName = orderRow.color_name ? String(orderRow.color_name) : null;
      if (!productLabel) productLabel = String(orderRow.product_name ?? '');
      if (!detailLabel) {
        const parts = [colorName || (clay ? `ดิน${clay}` : ''), orderRow.requires_mesh ? '(ติดตาข่าย)' : ''].filter(Boolean);
        detailLabel = parts.join(' ');
      }
      if (!jobNo && orderRow.customer_reference) jobNo = String(orderRow.customer_reference);
      if (!customerName && orderRow.customer_name) customerName = String(orderRow.customer_name);
    } else if (sourceKind === 'finished_stock') {
      typeId = integer(item.type_id, `${prefix}ประเภทกระเบื้อง`);
      if (!clay || !ALLOWED_CLAYS.has(clay)) fail(`${prefix}กรุณาระบุประเภทดินของสต็อกสินค้าสำเร็จ`);
      const typeRow = await one(db, 'SELECT id, name, width, length FROM pressing_types WHERE id = $1', [typeId]);
      if (!typeRow) fail(`${prefix}ไม่พบประเภทกระเบื้องในระบบ`, 404);
      if (!productLabel) {
        if (productId) {
          const prod = await one(db, 'SELECT name FROM tile_products WHERE id = $1', [productId]);
          productLabel = prod?.name ? String(prod.name) : String(typeRow.name ?? `${typeRow.width}×${typeRow.length}`);
        } else {
          productLabel = String(typeRow.name ?? `${typeRow.width}×${typeRow.length}`);
        }
      }
      if (!detailLabel) detailLabel = colorName || `ดิน${clay}`;
    } else {
      if (!productLabel) fail(`${prefix}กรุณาระบุชื่อสินค้าหรือขนาด`);
    }

    let boxTypeId: number | null = item.box_type_id == null || item.box_type_id === '' ? null : integer(item.box_type_id, `${prefix}ขนาดกล่อง`);
    let boxLabelSnapshot = optionalText(item.box_label_snapshot, `${prefix}ป้ายขนาดกล่อง`, 100);
    let piecesPerBoxSnapshot = item.pieces_per_box_snapshot == null || item.pieces_per_box_snapshot === ''
      ? null
      : integer(item.pieces_per_box_snapshot, `${prefix}แผ่นต่อกล่อง`, 1);

    if (productId != null) {
      const prod = await one(
        db,
        `SELECT p.id, p.box_type_id, p.pieces_per_box_domestic, p.pieces_per_box_export, b.code AS box_code
         FROM tile_products p
         LEFT JOIN box_types b ON b.id = p.box_type_id
         WHERE p.id = $1`,
        [productId],
      );
      if (!prod) fail(`${prefix}ไม่พบสินค้าในทะเบียน`, 404);
      if (boxTypeId == null && prod.box_type_id != null) boxTypeId = Number(prod.box_type_id);
      if (!boxLabelSnapshot && prod.box_code) boxLabelSnapshot = String(prod.box_code);
      if (piecesPerBoxSnapshot == null) {
        const defaultPerBox = packingMarket === 'export'
          ? (prod.pieces_per_box_export ?? prod.pieces_per_box_domestic)
          : prod.pieces_per_box_domestic;
        if (defaultPerBox != null) piecesPerBoxSnapshot = Number(defaultPerBox);
      }
    }

    parsed.push({
      lineNo: i + 1,
      sourceWarehouse,
      sourceKind,
      orderId,
      productId,
      typeId,
      clay,
      colorId,
      colorName,
      grade,
      productLabel,
      detailLabel,
      boxTypeId,
      boxLabelSnapshot,
      piecesPerBoxSnapshot,
      boxes,
      loosePieces,
      pieces,
      jobNo,
      customerName,
      lineNote,
      salesBillDate,
      salesBillNo,
      receivedOn,
    });
  }
  return parsed;
}

export async function createTransfer(db: Db, body: Body, actor: Actor): Promise<{ id: number; transfer_no: string; replayed: boolean }> {
  const requestId = optionalText(body.request_id, 'รหัสคำขอ', 120);
  const requestPayloadHash = requestId ? hashTransferRequestPayload(body) : null;
  if (requestId) {
    const existing = await one(
      db,
      'SELECT id, transfer_no, request_payload_hash FROM shipping_transfers WHERE request_id = $1',
      [requestId],
    );
    if (existing) {
      if (existing.request_payload_hash && existing.request_payload_hash !== requestPayloadHash) {
        fail('รหัสคำขอนี้ถูกใช้กับข้อมูลใบโอนอื่นแล้ว', 409);
      }
      return { id: Number(existing.id), transfer_no: String(existing.transfer_no), replayed: true };
    }
  }

  const packingMarket = parsePackingMarket(body.packing_market, 'domestic');
  const transferAt = parseTimestamp(body.transfer_at, 'วันเวลาจัดส่ง', true)!;
  const docPrefix = optionalText(body.doc_prefix, 'รหัสนำหน้าใบโอน', 30) ?? 'T-B1';
  let transferNo = optionalText(body.transfer_no, 'เลขที่ใบโอน', 60);
  if (!transferNo) {
    transferNo = (await getNextTransferNo(db, docPrefix, transferAt)).transfer_no;
  }
  const dup = await one(db, 'SELECT id FROM shipping_transfers WHERE lower(btrim(transfer_no)) = lower(btrim($1))', [transferNo]);
  if (dup) fail(`เลขที่ใบโอน "${transferNo}" มีอยู่ในระบบแล้ว`, 409);

  const sourceWarehouse = optionalText(body.source_warehouse, 'คลังต้นทาง', 40) ?? 'TJ1';
  const destinationName = optionalText(body.destination_name, 'ปลายทาง (Customer from)', 160) ?? 'สำนักงานกรุงเทพฯ PLANT 1';
  const carrierName = optionalText(body.carrier_name, 'ผู้ขนส่ง/รถ', 120);
  const destinationProvince = optionalText(body.destination_province, 'จังหวัด/พื้นที่ส่ง', 120);
  const shippingCost = parseOptionalMoney(body.shipping_cost, 'ค่าขนส่ง');
  const note = optionalText(body.note, 'หมายเหตุใบโอน', 500);

  const requesterEmpId = await validateSignatoryEmployee(db, 'shipping.requester', body.requester_employee_id, 'ผู้ขอเบิก');
  const approverEmpId = await validateSignatoryEmployee(db, 'shipping.approver', body.approver_employee_id, 'ผู้อนุมัติ');
  const lampangAccEmpId = await validateSignatoryEmployee(db, 'shipping.lampang_account', body.lampang_account_employee_id, 'บัญชี-ลำปาง');
  const senderEmpId = await validateSignatoryEmployee(db, 'shipping.sender', body.sender_employee_id, 'ผู้ส่งของ');
  const receiverName = optionalText(body.receiver_name, 'ผู้รับของ', 120);
  const bkkAccountName = optionalText(body.bkk_account_name, 'บัญชี-กรุงเทพฯ', 120);

  const items = await parseAndValidateItems(db, body.items, sourceWarehouse, packingMarket);

  const saved = await one(
    db,
    `INSERT INTO shipping_transfers(
       request_id, request_payload_hash, transfer_no, doc_prefix, packing_market, transfer_at,
       source_warehouse, destination_name, status,
       carrier_name, destination_province, shipping_cost, note,
       requester_employee_id, approver_employee_id, lampang_account_employee_id, sender_employee_id,
       receiver_name, bkk_account_name, created_by
     ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'draft',$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
     RETURNING id, transfer_no`,
    [
      requestId, requestPayloadHash, transferNo, docPrefix, packingMarket, transferAt,
      sourceWarehouse, destinationName,
      carrierName, destinationProvince, shippingCost, note,
      requesterEmpId, approverEmpId, lampangAccEmpId, senderEmpId,
      receiverName, bkkAccountName, actor.id,
    ],
  );

  for (const item of items) {
    await db.query(
      `INSERT INTO shipping_transfer_items(
         transfer_id, line_no, source_warehouse, source_kind,
         order_id, product_id, type_id, clay, color_id, color_name, grade,
         product_label, detail_label, box_type_id, box_label_snapshot, pieces_per_box_snapshot,
         boxes, loose_pieces, pieces, job_no, customer_name, line_note,
         sales_bill_date, sales_bill_no, received_on
       ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)`,
      [
        saved.id, item.lineNo, item.sourceWarehouse, item.sourceKind,
        item.orderId, item.productId, item.typeId, item.clay, item.colorId, item.colorName, item.grade,
        item.productLabel, item.detailLabel, item.boxTypeId, item.boxLabelSnapshot, item.piecesPerBoxSnapshot,
        item.boxes, item.loosePieces, item.pieces, item.jobNo, item.customerName, item.lineNote,
        item.salesBillDate, item.salesBillNo, item.receivedOn,
      ],
    );
  }

  await audit(db, actor.username, 'สร้างใบร่างโอนจัดส่ง', `${saved.transfer_no} (${items.length} รายการ)`);
  return { id: Number(saved.id), transfer_no: String(saved.transfer_no), replayed: false };
}

export async function updateTransfer(db: Db, id: number, body: Body, actor: Actor): Promise<{ id: number; transfer_no: string }> {
  const existing = await one(db, 'SELECT * FROM shipping_transfers WHERE id = $1 FOR UPDATE', [id]);
  if (!existing) fail('ไม่พบใบโอนจัดส่ง', 404);
  if (existing.status !== 'draft') {
    fail('แก้ไขรายการสินค้าได้เฉพาะใบโอนที่อยู่ในสถานะร่างเท่านั้น', 409);
  }

  const existingMarket = existing.packing_market === 'export' ? 'export' : 'domestic';
  const packingMarket = parsePackingMarket(body.packing_market, existingMarket);
  const transferAt = parseTimestamp(body.transfer_at ?? existing.transfer_at, 'วันเวลาจัดส่ง', true)!;
  const docPrefix = optionalText(body.doc_prefix, 'รหัสนำหน้าใบโอน', 30) ?? String(existing.doc_prefix);
  const transferNo = optionalText(body.transfer_no, 'เลขที่ใบโอน', 60) ?? String(existing.transfer_no);

  const dup = await one(
    db,
    'SELECT id FROM shipping_transfers WHERE lower(btrim(transfer_no)) = lower(btrim($1)) AND id <> $2',
    [transferNo, id],
  );
  if (dup) fail(`เลขที่ใบโอน "${transferNo}" มีอยู่ในระบบแล้ว`, 409);

  const sourceWarehouse = optionalText(body.source_warehouse, 'คลังต้นทาง', 40) ?? 'TJ1';
  const destinationName = optionalText(body.destination_name, 'ปลายทาง (Customer from)', 160) ?? 'สำนักงานกรุงเทพฯ PLANT 1';
  const carrierName = optionalText(body.carrier_name, 'ผู้ขนส่ง/รถ', 120);
  const destinationProvince = optionalText(body.destination_province, 'จังหวัด/พื้นที่ส่ง', 120);
  const shippingCost = parseOptionalMoney(body.shipping_cost, 'ค่าขนส่ง');
  const note = optionalText(body.note, 'หมายเหตุใบโอน', 500);

  const requesterEmpId = await validateSignatoryEmployee(db, 'shipping.requester', body.requester_employee_id, 'ผู้ขอเบิก', existing.requester_employee_id);
  const approverEmpId = await validateSignatoryEmployee(db, 'shipping.approver', body.approver_employee_id, 'ผู้อนุมัติ', existing.approver_employee_id);
  const lampangAccEmpId = await validateSignatoryEmployee(db, 'shipping.lampang_account', body.lampang_account_employee_id, 'บัญชี-ลำปาง', existing.lampang_account_employee_id);
  const senderEmpId = await validateSignatoryEmployee(db, 'shipping.sender', body.sender_employee_id, 'ผู้ส่งของ', existing.sender_employee_id);
  const receiverName = optionalText(body.receiver_name, 'ผู้รับของ', 120);
  const bkkAccountName = optionalText(body.bkk_account_name, 'บัญชี-กรุงเทพฯ', 120);

  const items = await parseAndValidateItems(db, body.items, sourceWarehouse, packingMarket);

  await db.query(
    `UPDATE shipping_transfers
     SET transfer_no = $1, doc_prefix = $2, packing_market = $3, transfer_at = $4,
       source_warehouse = $5, destination_name = $6,
       carrier_name = $7, destination_province = $8, shipping_cost = $9, note = $10,
       requester_employee_id = $11, approver_employee_id = $12, lampang_account_employee_id = $13, sender_employee_id = $14,
       receiver_name = $15, bkk_account_name = $16, updated_at = now()
     WHERE id = $17`,
    [
      transferNo, docPrefix, packingMarket, transferAt,
      sourceWarehouse, destinationName,
      carrierName, destinationProvince, shippingCost, note,
      requesterEmpId, approverEmpId, lampangAccEmpId, senderEmpId,
      receiverName, bkkAccountName, id,
    ],
  );

  await db.query('DELETE FROM shipping_transfer_items WHERE transfer_id = $1', [id]);
  for (const item of items) {
    await db.query(
      `INSERT INTO shipping_transfer_items(
         transfer_id, line_no, source_warehouse, source_kind,
         order_id, product_id, type_id, clay, color_id, color_name, grade,
         product_label, detail_label, box_type_id, box_label_snapshot, pieces_per_box_snapshot,
         boxes, loose_pieces, pieces, job_no, customer_name, line_note,
         sales_bill_date, sales_bill_no, received_on
       ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)`,
      [
        id, item.lineNo, item.sourceWarehouse, item.sourceKind,
        item.orderId, item.productId, item.typeId, item.clay, item.colorId, item.colorName, item.grade,
        item.productLabel, item.detailLabel, item.boxTypeId, item.boxLabelSnapshot, item.piecesPerBoxSnapshot,
        item.boxes, item.loosePieces, item.pieces, item.jobNo, item.customerName, item.lineNote,
        item.salesBillDate, item.salesBillNo, item.receivedOn,
      ],
    );
  }

  await audit(db, actor.username, 'แก้ไขใบร่างโอนจัดส่ง', `${transferNo} (${items.length} รายการ)`);
  return { id, transfer_no: transferNo };
}

export async function deleteTransfer(db: Db, id: number, actor: Actor): Promise<{ id: number; transfer_no: string }> {
  const existing = await one(db, 'SELECT id, transfer_no, status FROM shipping_transfers WHERE id = $1 FOR UPDATE', [id]);
  if (!existing) fail('ไม่พบใบโอนจัดส่ง', 404);
  if (existing.status !== 'draft') {
    fail('ลบได้เฉพาะใบโอนที่อยู่ในสถานะร่างเท่านั้น หากยืนยันจัดส่งแล้วกรุณาใช้การยกเลิก (Void)', 409);
  }
  await db.query('DELETE FROM shipping_transfers WHERE id = $1', [id]);
  await audit(db, actor.username, 'ลบใบร่างโอนจัดส่ง', String(existing.transfer_no));
  return { id, transfer_no: String(existing.transfer_no) };
}

export async function confirmTransfer(db: Db, id: number, body: Body, actor: Actor): Promise<{ id: number; transfer_no: string }> {
  const transfer = await one(db, 'SELECT * FROM shipping_transfers WHERE id = $1 FOR UPDATE', [id]);
  if (!transfer) fail('ไม่พบใบโอนจัดส่ง', 404);
  if (transfer.status !== 'draft') {
    fail('ยืนยันจัดส่งได้เฉพาะใบโอนที่อยู่ในสถานะร่างเท่านั้น', 409);
  }
  const items = await all(db, 'SELECT * FROM shipping_transfer_items WHERE transfer_id = $1 ORDER BY line_no ASC, id ASC FOR UPDATE', [id]);
  if (!items.length) fail('ใบโอนไม่มีรายการสินค้า');

  const dispatchedAt = parseTimestamp(body.dispatched_at ?? transfer.transfer_at, 'วันเวลายืนยันจัดส่ง', true)!;
  const transferAtMin = Math.floor(Date.parse(String(transfer.transfer_at)) / 60000);
  const dispatchedAtMin = Math.floor(Date.parse(dispatchedAt) / 60000);
  if (Number.isFinite(transferAtMin) && Number.isFinite(dispatchedAtMin) && dispatchedAtMin < transferAtMin) {
    fail('วันเวลายืนยันจัดส่งต้องไม่ก่อนวันเวลาออกใบโอน', 400);
  }

  // 1. Check aggregate order quantities against available ready-to-ship balance
  const neededByOrder = new Map<number, number>();
  for (const item of items) {
    if (item.source_kind === 'order' && item.order_id != null) {
      const orderId = Number(item.order_id);
      neededByOrder.set(orderId, (neededByOrder.get(orderId) ?? 0) + Number(item.pieces));
    }
  }
  for (const [orderId, needed] of neededByOrder) {
    const balanceRow = await one(
      db,
      `WITH mesh_done AS (
         SELECT sum(pieces)::integer AS completed_pieces
         FROM tile_mesh_entries WHERE order_id = $1 AND voided_at IS NULL
       ),
       shipped AS (
         SELECT coalesce(sum(i.pieces), 0)::integer AS shipped_pieces
         FROM shipping_transfer_items i
         JOIN shipping_transfers t ON t.id = i.transfer_id
         WHERE i.source_kind = 'order' AND i.order_id = $1 AND t.status IN ('dispatched', 'received')
       )
       SELECT o.id, o.customer_reference, o.requires_mesh,
         CASE WHEN o.requires_mesh THEN coalesce(m.completed_pieces, 0) ELSE coalesce(b.ready_pieces, 0) END::integer AS ready_pieces,
         s.shipped_pieces
       FROM pressing_orders o
       LEFT JOIN finishing_order_balances b ON b.id = o.id
       LEFT JOIN mesh_done m ON true
       CROSS JOIN shipped s
       WHERE o.id = $1`,
      [orderId],
    );
    if (!balanceRow) fail(`ไม่พบใบสั่งผลิต #${orderId}`, 404);
    const available = Math.max(0, Number(balanceRow.ready_pieces ?? 0) - Number(balanceRow.shipped_pieces ?? 0));
    if (needed > available) {
      const ref = balanceRow.customer_reference ? ` (${balanceRow.customer_reference})` : '';
      fail(
        `ยอดจัดส่งของใบสั่ง #${orderId}${ref} (${needed.toLocaleString('th-TH')} แผ่น) เกินยอดพร้อมส่งคงเหลือ (${available.toLocaleString('th-TH')} แผ่น)`,
        409,
      );
    }
  }

  // 2. Deduct finished_stock lines 1:1 via finished_stock_movements
  for (const item of items) {
    if (item.source_kind !== 'finished_stock') continue;
    const sku = {
      product_id: item.product_id == null ? null : Number(item.product_id),
      type_id: Number(item.type_id),
      clay: String(item.clay),
      color_id: item.color_id == null ? null : Number(item.color_id),
      color_name: item.color_name ? String(item.color_name) : null,
      grade: item.grade ? String(item.grade) : null,
    };
    const current = await getFinishedSkuBalance(db, sku);
    if (Number(item.pieces) > current) {
      fail(
        `รายการที่ ${item.line_no} (${item.product_label}): สต็อกสินค้าสำเร็จคงเหลือไม่พอ (คงเหลือ ${current.toLocaleString('th-TH')} แผ่น ต้องการ ${Number(item.pieces).toLocaleString('th-TH')} แผ่น)`,
        409,
      );
    }
    const mov = await recordFinishedMovement(
      db,
      {
        movement_type: 'out',
        product_id: sku.product_id,
        type_id: sku.type_id,
        clay: sku.clay,
        color_id: sku.color_id,
        color_name: sku.color_name,
        grade: sku.grade,
        pieces: Number(item.pieces),
        occurred_at: dispatchedAt,
        employee_id: transfer.sender_employee_id ?? transfer.requester_employee_id ?? null,
        department: 'งานจัดส่ง',
        reference: `ใบโอนจัดส่ง ${transfer.transfer_no}${item.job_no ? ` · ${item.job_no}` : ''}`,
        note: [transfer.destination_name, item.customer_name, item.line_note].filter(Boolean).join(' · ').slice(0, 500),
      },
      actor,
      { skipEmployeeSlotPolicy: true },
    );
    await db.query(
      'UPDATE shipping_transfer_items SET finished_stock_movement_id = $1 WHERE id = $2',
      [mov.id, item.id],
    );
  }

  const totalPieces = items.reduce((sum, item) => sum + Number(item.pieces), 0);
  await db.query(
    `UPDATE shipping_transfers
     SET status = 'dispatched', dispatched_by = $1, dispatched_at = $2, updated_at = now()
     WHERE id = $3`,
    [actor.id, dispatchedAt, id],
  );
  await audit(db, actor.username, 'ยืนยันใบโอนจัดส่ง', `${transfer.transfer_no} (${items.length} รายการ · ${totalPieces} แผ่น)`);
  return { id, transfer_no: String(transfer.transfer_no) };
}

export async function updateTransferFollowup(db: Db, id: number, body: Body, actor: Actor): Promise<{ id: number; status: string }> {
  const transfer = await one(db, 'SELECT * FROM shipping_transfers WHERE id = $1 FOR UPDATE', [id]);
  if (!transfer) fail('ไม่พบใบโอนจัดส่ง', 404);
  if (transfer.status !== 'dispatched' && transfer.status !== 'received') {
    fail('บันทึกบิลขายหรือวันที่รับสินค้าได้เฉพาะใบโอนที่ยืนยันจัดส่งแล้วเท่านั้น', 409);
  }

  // Optional header follow-up updates (transport metadata + destination signatories)
  const carrierName = body.carrier_name === undefined ? transfer.carrier_name : optionalText(body.carrier_name, 'ผู้ขนส่ง/รถ', 120);
  const destinationProvince = body.destination_province === undefined ? transfer.destination_province : optionalText(body.destination_province, 'จังหวัด/พื้นที่ส่ง', 120);
  const shippingCost = body.shipping_cost === undefined ? transfer.shipping_cost : parseOptionalMoney(body.shipping_cost, 'ค่าขนส่ง');
  const note = body.note === undefined ? transfer.note : optionalText(body.note, 'หมายเหตุใบโอน', 500);
  const receiverName = body.receiver_name === undefined ? transfer.receiver_name : optionalText(body.receiver_name, 'ผู้รับของ', 120);
  const bkkAccountName = body.bkk_account_name === undefined ? transfer.bkk_account_name : optionalText(body.bkk_account_name, 'บัญชี-กรุงเทพฯ', 120);

  await db.query(
    `UPDATE shipping_transfers
     SET carrier_name = $1, destination_province = $2, shipping_cost = $3, note = $4,
       receiver_name = $5, bkk_account_name = $6, updated_at = now()
     WHERE id = $7`,
    [carrierName, destinationProvince, shippingCost, note, receiverName, bkkAccountName, id],
  );

  if (Array.isArray(body.items)) {
    for (const raw of body.items) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('ข้อมูลอัปเดตบรรทัดไม่ถูกต้อง');
      const row = raw as Body;
      const itemId = integer(row.id, 'รหัสรายการ');
      const existingItem = await one(db, 'SELECT id FROM shipping_transfer_items WHERE id = $1 AND transfer_id = $2', [itemId, id]);
      if (!existingItem) fail(`ไม่พบรายการ #${itemId} ในใบโอนนี้`, 404);
      const salesBillDate = row.sales_bill_date === undefined ? undefined : parseOptionalDate(row.sales_bill_date, 'วันที่บิลขาย');
      const salesBillNo = row.sales_bill_no === undefined ? undefined : optionalText(row.sales_bill_no, 'เลขที่บิลขาย', 80);
      const receivedOn = row.received_on === undefined ? undefined : parseOptionalDate(row.received_on, 'วันที่รับสินค้า');
      const receivedAt = row.received_at === undefined ? undefined : parseTimestamp(row.received_at, 'วันเวลารับสินค้า');
      if (
        receivedAt &&
        transfer.dispatched_at &&
        Math.floor(Date.parse(receivedAt) / 60000) < Math.floor(Date.parse(String(transfer.dispatched_at)) / 60000)
      ) {
        fail('วันเวลารับสินค้าต้องไม่ก่อนวันเวลายืนยันจัดส่ง', 400);
      }

      await db.query(
        `UPDATE shipping_transfer_items
         SET sales_bill_date = CASE WHEN $1::boolean THEN $2::date ELSE sales_bill_date END,
             sales_bill_no = CASE WHEN $3::boolean THEN $4::text ELSE sales_bill_no END,
             received_on = CASE WHEN $5::boolean THEN $6::date ELSE received_on END,
             received_at = CASE WHEN $7::boolean THEN $8::timestamptz ELSE received_at END
         WHERE id = $9`,
        [
          salesBillDate !== undefined, salesBillDate ?? null,
          salesBillNo !== undefined, salesBillNo ?? null,
          receivedOn !== undefined, receivedOn ?? null,
          receivedAt !== undefined, receivedAt ?? null,
          itemId,
        ],
      );
    }
  }

  if (body.mark_all_received === true) {
    const receivedAt = parseTimestamp(body.received_at, 'วันเวลารับสินค้า', true)!;
    if (
      transfer.dispatched_at &&
      Math.floor(Date.parse(receivedAt) / 60000) < Math.floor(Date.parse(String(transfer.dispatched_at)) / 60000)
    ) {
      fail('วันเวลารับสินค้าต้องไม่ก่อนวันเวลายืนยันจัดส่ง', 400);
    }
    const receivedOn = parseOptionalDate(body.received_on, 'วันที่รับสินค้า')
      ?? new Date(Date.parse(receivedAt) + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
    await db.query(
      `UPDATE shipping_transfer_items
       SET received_on = coalesce(received_on, $1::date), received_at = coalesce(received_at, $2::timestamptz)
       WHERE transfer_id = $3`,
      [receivedOn, receivedAt, id],
    );
  }

  // Recompute transfer received status based on items
  const counts = await one(
    db,
    `SELECT count(*)::integer AS total, count(*) FILTER (WHERE received_on IS NOT NULL)::integer AS received
     FROM shipping_transfer_items WHERE transfer_id = $1`,
    [id],
  );
  const allReceived = Number(counts?.total ?? 0) > 0 && Number(counts?.total ?? 0) === Number(counts?.received ?? 0);
  const nextStatus = allReceived ? 'received' : 'dispatched';
  const nextReceivedAt = allReceived ? (transfer.received_at ?? parseTimestamp(body.received_at, 'วันเวลารับสินค้า', true)) : null;
  const nextReceivedBy = allReceived ? (transfer.received_by ?? actor.id) : null;

  await db.query(
    `UPDATE shipping_transfers
     SET status = $1, received_at = $2, received_by = $3, updated_at = now()
     WHERE id = $4`,
    [nextStatus, nextReceivedAt, nextReceivedBy, id],
  );
  await audit(db, actor.username, 'อัปเดตบิลขาย/รับสินค้าใบโอน', `${transfer.transfer_no} (${nextStatus})`);
  return { id, status: nextStatus };
}

export async function voidTransfer(db: Db, id: number, body: Body, actor: Actor): Promise<{ id: number; transfer_no: string }> {
  const reason = text(body.reason, 'เหตุผลในการยกเลิกใบโอน', true, 500);
  const transfer = await one(db, 'SELECT * FROM shipping_transfers WHERE id = $1 FOR UPDATE', [id]);
  if (!transfer) fail('ไม่พบใบโอนจัดส่ง', 404);
  if (transfer.status === 'voided') fail('ใบโอนนี้ถูกยกเลิกไปแล้ว', 409);
  if (transfer.status === 'draft') fail('ใบโอนสถานะร่างสามารถลบได้โดยตรง ไม่ต้องยกเลิก', 409);

  const items = await all(db, 'SELECT id, finished_stock_movement_id FROM shipping_transfer_items WHERE transfer_id = $1 FOR UPDATE', [id]);
  for (const item of items) {
    if (item.finished_stock_movement_id != null) {
      await db.query(
        `UPDATE finished_stock_movements
         SET voided_at = now(), voided_by = $2, void_reason = $3
         WHERE id = $1 AND voided_at IS NULL`,
        [item.finished_stock_movement_id, actor.id, `ยกเลิกใบโอนจัดส่ง ${transfer.transfer_no}: ${reason}`],
      );
    }
  }

  await db.query(
    `UPDATE shipping_transfers
     SET status = 'voided', voided_by = $1, voided_at = now(), void_reason = $2, updated_at = now()
     WHERE id = $3`,
    [actor.id, reason, id],
  );
  await audit(db, actor.username, 'ยกเลิกใบโอนจัดส่ง', `${transfer.transfer_no} · ${reason}`);
  return { id, transfer_no: String(transfer.transfer_no) };
}
