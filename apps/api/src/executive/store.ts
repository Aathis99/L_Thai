import { fail } from '../auth.js';
import { all, one, type Db } from '../database.js';
import { emptyState, normalizeKilnState, type Model } from '../kiln-prototype/model.js';
import { readLedger } from '../raw-clay/supplier-ledger.js';
import { readMillingDocuments } from '../raw-clay/milling-store.js';
import {
  computeExecutiveOverview,
  type ExecutiveClayFilter,
  type ExecutiveOverviewInput,
  type ExecutiveOverviewResponse,
} from './metrics.js';
import { resolveExecutiveRange } from './time.js';

const ALLOWED_CLAY_FILTERS = new Set<ExecutiveClayFilter>(['all', 'แดง', 'ขาว', 'ศิลาแลง', 'สี']);
const CACHE_TTL_MS = 15_000;
const CACHE_MAX_ENTRIES = 32;

interface CacheEntry {
  expiresAt: number;
  data: ExecutiveOverviewResponse;
}

const overviewCacheByDb = new WeakMap<Db, Map<string, CacheEntry>>();

function getDbCache(db: Db): Map<string, CacheEntry> {
  let cache = overviewCacheByDb.get(db);
  if (!cache) {
    cache = new Map();
    overviewCacheByDb.set(db, cache);
  }
  return cache;
}

function parseClayFilter(raw: unknown): ExecutiveClayFilter {
  if (raw === undefined || raw === null || String(raw).trim() === '') return 'all';
  const val = String(raw).trim();
  if (ALLOWED_CLAY_FILTERS.has(val as ExecutiveClayFilter)) return val as ExecutiveClayFilter;
  fail('ตัวกรองประเภทดินไม่ถูกต้อง (ต้องเป็น all, แดง, ขาว, ศิลาแลง หรือ สี)');
}

function isoString(value: unknown): string {
  if (!value) return '';
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function optionalNum(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function readExecutiveOverview(
  db: Db,
  query: Record<string, unknown>,
  now: Date = new Date(),
): Promise<ExecutiveOverviewResponse> {
  const range = resolveExecutiveRange(
    { preset: query.preset, from: query.from, to: query.to },
    now,
  );
  const clayFilter = parseClayFilter(query.clay);
  const bypassCache = String(query.refresh ?? '') === '1' || String(query.refresh ?? '') === 'true';
  const cacheKey = `${range.preset}|${range.from}|${range.to}|${clayFilter}`;
  const cache = getDbCache(db);
  const nowMs = now.getTime();
  if (!bypassCache) {
    const cached = cache.get(cacheKey);
    if (cached && cached.expiresAt > nowMs) {
      return cached.data;
    }
  }

  // Execute all read queries in parallel (zero client/server waterfalls, zero PII columns).
  const [
    rawLedger,
    millingDocuments,
    clayTypes,
    clayColors,
    pressingTypes,
    pressingOrders,
    pressingOpeningSources,
    pressingEntries,
    pressingAdjustments,
    pressingIssuesMeta,
    pressingIssueLines,
    pressingReversalLines,
    glazingBatches,
    bisqueOutputs,
    kilnStateRow,
    kilnDebits,
    legacyFiringRounds,
    legacyFiringLoads,
    legacyFiringQcs,
    legacyFiringQcAllocations,
    legacyFinishedStockReceipts,
    meshEntries,
    finishedStockMovements,
    stockCategories,
    stockItems,
    stockMovements,
    shippingItems,
  ] = await Promise.all([
    readLedger(db),
    readMillingDocuments(db),
    all(db, 'SELECT id, code, name FROM clay_types ORDER BY id'),
    all(db, 'SELECT id, code, name FROM clay_colors ORDER BY id'),
    all(
      db,
      `SELECT id, coalesce(nullif(btrim(name), ''), concat_ws('×', width, length)) AS name,
              clay, pieces_per_sqm::double precision AS pieces_per_sqm, destination
       FROM pressing_types ORDER BY id`,
    ),
    all(
      db,
      `SELECT o.id, o.type_id, coalesce(o.production_clay, t.clay) AS clay, o.purpose,
              o.customer_reference, o.customer_pieces, o.target_pieces, o.color_id, o.color_name,
              coalesce(o.pieces_per_sqm, t.pieces_per_sqm)::double precision AS pieces_per_sqm,
              o.product_snapshot->>'name' AS product_name,
              o.product_snapshot->>'product_code' AS product_code,
              coalesce(o.requires_mesh, false) AS requires_mesh
       FROM pressing_orders o
       JOIN pressing_types t ON t.id = o.type_id
       ORDER BY o.id`,
    ),
    all(
      db,
      `SELECT s.id, s.type_id, coalesce(s.source_clay, t.clay) AS clay,
              to_char(s.as_of, 'YYYY-MM-DD') AS as_of,
              s.opening_pieces::integer AS opening_pieces,
              to_char(s.ready_on, 'YYYY-MM-DD') AS ready_on,
              coalesce(s.ready_confirmed, false) AS ready_confirmed,
              coalesce(s.ready_confirmed_later, false) AS ready_confirmed_later,
              t.pieces_per_sqm::double precision AS pieces_per_sqm
       FROM pressing_stock_sources s
       JOIN pressing_types t ON t.id = s.type_id
       WHERE s.entry_id IS NULL
       ORDER BY s.id`,
    ),
    all(
      db,
      `SELECT e.id, s.id AS source_id, e.order_id, o.type_id,
              coalesce(s.source_clay, o.production_clay, t.clay) AS clay,
              to_char(e.pressed_on, 'YYYY-MM-DD') AS pressed_on,
              e.recorded_at,
              to_char(s.ready_on, 'YYYY-MM-DD') AS ready_on,
              e.pieces::integer AS pieces,
              coalesce(e.pieces_per_sqm, o.pieces_per_sqm, t.pieces_per_sqm)::double precision AS pieces_per_sqm
       FROM pressing_entries e
       JOIN pressing_stock_sources s ON s.entry_id = e.id
       JOIN pressing_orders o ON o.id = e.order_id
       JOIN pressing_types t ON t.id = o.type_id
       ORDER BY e.id`,
    ),
    all(
      db,
      `SELECT a.id, a.entry_id, o.type_id,
              coalesce(s.source_clay, o.production_clay, t.clay) AS clay,
              a.previous_pieces::integer AS previous_pieces,
              a.corrected_pieces::integer AS corrected_pieces,
              a.corrected_at,
              coalesce(e.pieces_per_sqm, o.pieces_per_sqm, t.pieces_per_sqm)::double precision AS pieces_per_sqm
       FROM pressing_entry_adjustments a
       JOIN pressing_entries e ON e.id = a.entry_id
       JOIN pressing_stock_sources s ON s.entry_id = e.id
       JOIN pressing_orders o ON o.id = e.order_id
       JOIN pressing_types t ON t.id = o.type_id
       WHERE a.request_id IS NOT NULL
       ORDER BY a.id`,
    ),
    all(
      db,
      `SELECT i.id, i.type_id, i.order_id,
              coalesce(i.finishing_clay, o.production_clay, t.clay) AS clay,
              i.destination, i.issued_at,
              coalesce(i.finishing_ready, false) AS finishing_ready,
              i.finishing_confirmed_pieces::integer AS finishing_confirmed_pieces,
              coalesce(o.pieces_per_sqm, t.pieces_per_sqm)::double precision AS pieces_per_sqm
       FROM pressing_issues i
       JOIN pressing_types t ON t.id = i.type_id
       LEFT JOIN pressing_orders o ON o.id = i.order_id
       ORDER BY i.id`,
    ),
    all(
      db,
      `SELECT id, issue_id, source_id, pieces::integer AS pieces
       FROM pressing_issue_lines
       ORDER BY id`,
    ),
    all(
      db,
      `SELECT r.issue_id, rl.issue_line_id, l.source_id, rl.pieces::integer AS pieces, r.reversed_at
       FROM pressing_issue_reversal_lines rl
       JOIN pressing_issue_reversals r ON r.id = rl.reversal_id
       JOIN pressing_issue_lines l ON l.id = rl.issue_line_id
       ORDER BY r.id, rl.issue_line_id`,
    ),
    all(
      db,
      `SELECT b.id, b.issue_id, b.bisque_output_id,
              coalesce(i.order_id, bo.order_id) AS order_id,
              coalesce(i.type_id, bo.type_id) AS type_id,
              b.clay, o.color_name,
              to_char(b.worked_on, 'YYYY-MM-DD') AS worked_on,
              b.recorded_at,
              b.pieces::integer AS pieces,
              b.pressing_waste::integer AS pressing_waste,
              b.glazing_waste::integer AS glazing_waste,
              b.good_pieces::integer AS good_pieces,
              coalesce(b.pieces_per_sqm, bo.pieces_per_sqm, o.pieces_per_sqm, t.pieces_per_sqm)::double precision AS pieces_per_sqm
       FROM glazing_batches b
       LEFT JOIN pressing_issues i ON i.id = b.issue_id
       LEFT JOIN kiln_bisque_outputs bo ON bo.id = b.bisque_output_id
       JOIN pressing_types t ON t.id = coalesce(i.type_id, bo.type_id)
       LEFT JOIN pressing_orders o ON o.id = coalesce(i.order_id, bo.order_id)
       ORDER BY b.id`,
    ),
    all(
      db,
      `SELECT bo.id, bo.round_id, bo.load_id, bo.order_id, bo.type_id,
              bo.clay, o.color_name,
              bo.pieces_per_sqm::double precision AS pieces_per_sqm,
              bo.loaded_pieces::integer AS loaded_pieces,
              bo.good_pieces::integer AS good_pieces,
              bo.waste_pieces::integer AS waste_pieces,
              bo.unloaded_at
       FROM kiln_bisque_outputs bo
       LEFT JOIN pressing_orders o ON o.id = bo.order_id
       ORDER BY bo.id`,
    ),
    one(db, 'SELECT state FROM kiln_workflow_state WHERE id = 1'),
    all(
      db,
      `SELECT reservation_id, source_id, issue_id, batch_id, pieces::integer AS pieces, status
       FROM kiln_workflow_debits
       ORDER BY id`,
    ),
    all(
      db,
      `SELECT id, kiln, to_char(started_on, 'YYYY-MM-DD') AS started_on,
              to_char(finished_on, 'YYYY-MM-DD') AS finished_on
       FROM firing_rounds
       ORDER BY id`,
    ),
    all(
      db,
      `SELECT id, round_id, issue_id, batch_id, type_id, order_id, clay, color_name,
              pieces_per_sqm::double precision AS pieces_per_sqm, pieces::integer AS pieces
       FROM firing_loads
       ORDER BY id`,
    ),
    all(
      db,
      `SELECT q.id, q.round_id, to_char(q.sorted_on, 'YYYY-MM-DD') AS sorted_on, q.recorded_at,
              q.good_pieces::integer AS good_pieces, q.waste_pieces::integer AS waste_pieces,
              coalesce(origin.clay, 'แดง') AS clay,
              origin.color_name,
              coalesce(origin.label, concat('รอบเผา #', q.round_id)) AS label,
              origin.pieces_per_sqm::double precision AS pieces_per_sqm
       FROM firing_qc q
       LEFT JOIN LATERAL (
         SELECT l.clay, l.color_name, l.pieces_per_sqm,
                coalesce(o.product_snapshot->>'name', t.name) AS label
         FROM firing_qc_loads x
         JOIN firing_loads l ON l.id = x.load_id
         LEFT JOIN pressing_orders o ON o.id = l.order_id
         LEFT JOIN pressing_types t ON t.id = l.type_id
         WHERE x.qc_id = q.id
         ORDER BY l.id
         LIMIT 1
       ) origin ON true
       WHERE q.voided_at IS NULL
       ORDER BY q.id`,
    ),
    all(
      db,
      `SELECT a.id, a.qc_id, a.order_id,
              coalesce(o.production_clay, t.clay) AS clay,
              a.pieces::integer AS pieces, a.recorded_at,
              coalesce(o.pieces_per_sqm, t.pieces_per_sqm)::double precision AS pieces_per_sqm
       FROM firing_qc_allocations a
       JOIN pressing_orders o ON o.id = a.order_id
       JOIN pressing_types t ON t.id = o.type_id
       WHERE a.voided_at IS NULL
       ORDER BY a.id`,
    ),
    all(
      db,
      `SELECT r.id, r.qc_id, r.type_id, r.clay, r.color_name,
              r.pieces::integer AS pieces, r.recorded_at,
              coalesce(t.pieces_per_sqm)::double precision AS pieces_per_sqm,
              coalesce(nullif(btrim(t.name), ''), concat_ws('×', t.width, t.length)) AS label
       FROM finished_stock_receipts r
       JOIN pressing_types t ON t.id = r.type_id
       WHERE r.voided_at IS NULL
       ORDER BY r.id`,
    ),
    all(
      db,
      `SELECT m.id, m.order_id, coalesce(o.production_clay, t.clay) AS clay,
              m.pieces::integer AS pieces, m.recorded_at
       FROM tile_mesh_entries m
       JOIN pressing_orders o ON o.id = m.order_id
       JOIN pressing_types t ON t.id = o.type_id
       WHERE m.voided_at IS NULL
       ORDER BY m.id`,
    ),
    all(
      db,
      `SELECT m.id, m.type_id, m.clay, m.color_name, m.grade, m.movement_type,
              m.pieces_delta::integer AS pieces_delta, m.occurred_at,
              t.pieces_per_sqm::double precision AS pieces_per_sqm,
              coalesce(
                CASE WHEN tp.product_code IS NOT NULL THEN tp.product_code || ' · ' || tp.name ELSE tp.name END,
                nullif(btrim(t.name), ''),
                concat_ws('×', t.width, t.length)
              ) AS label
       FROM finished_stock_movements m
       JOIN pressing_types t ON t.id = m.type_id
       LEFT JOIN tile_products tp ON tp.id = m.product_id
       WHERE m.voided_at IS NULL
       ORDER BY m.id`,
    ),
    all(
      db,
      `SELECT id, code, name, active FROM stock_categories ORDER BY sort_order, id`,
    ),
    all(
      db,
      `SELECT id, category_id, code, name, unit,
              quantity::double precision AS quantity,
              min_quantity::double precision AS min_quantity,
              active
       FROM stock_items
       ORDER BY id`,
    ),
    all(
      db,
      `SELECT m.id, m.item_id, i.category_id, m.movement_type,
              m.quantity_delta::double precision AS quantity_delta,
              m.occurred_at
       FROM stock_movements m
       JOIN stock_items i ON i.id = m.item_id
       WHERE m.voided_at IS NULL
       ORDER BY m.id`,
    ),
    all(
      db,
      `SELECT
         i.id,
         t.id AS transfer_id,
         t.transfer_no,
         t.status,
         t.destination_name,
         t.carrier_name,
         t.shipping_cost::double precision AS shipping_cost,
         coalesce(t.dispatched_at, t.transfer_at) AS dispatched_at,
         i.source_kind,
         i.order_id,
         i.finished_stock_movement_id,
         coalesce(i.clay, o.production_clay, pt.clay) AS clay,
         i.boxes::integer AS boxes,
         i.loose_pieces::integer AS loose_pieces,
         i.pieces::integer AS pieces,
         coalesce(o.pieces_per_sqm, pt.pieces_per_sqm)::double precision AS pieces_per_sqm
       FROM shipping_transfer_items i
       JOIN shipping_transfers t ON t.id = i.transfer_id
       LEFT JOIN pressing_orders o ON o.id = i.order_id
       LEFT JOIN pressing_types pt ON pt.id = coalesce(i.type_id, o.type_id)
       WHERE t.status IN ('dispatched', 'received')
       ORDER BY t.id, i.line_no, i.id`,
    ),
  ]);

  const rawKilnState: Model = kilnStateRow?.state
    ? normalizeKilnState(kilnStateRow.state as Model)
    : emptyState();

  // Enrich kilnState.items from pressingOrders so item lookup matches live catalog metadata
  const existingItemMap = new Map(rawKilnState.items.map((it) => [it.id, it]));
  for (const o of pressingOrders) {
    const id = `order:${o.id}`;
    if (!existingItemMap.has(id)) {
      const label = o.product_name
        ? `${o.product_code ? `${o.product_code} · ` : ''}${o.product_name}${o.requires_mesh ? ' · ติดตาข่าย' : ''}`
        : (pressingTypes.find((t) => t.id === o.type_id)?.name ?? `แบบ #${o.type_id}`);
      existingItemMap.set(id, {
        id,
        orderKey: id,
        reference: o.customer_reference || `สั่งเก็บสต็อก #${o.id}`,
        name: label,
        clay: o.clay,
        color: o.color_name ?? '',
        purpose: o.purpose === 'customer' ? 'customer' : 'stock',
        target: Number(o.customer_pieces ?? o.target_pieces ?? 0),
        rate: Number(o.pieces_per_sqm ?? 0),
        ready: 0,
        readyOn: range.fromDay,
        accepted: ['A+'],
        synthetic: false,
        typeId: o.type_id,
        colorId: o.color_id,
        requiresMesh: Boolean(o.requires_mesh),
      });
    }
  }
  const kilnState: Model = { ...rawKilnState, items: [...existingItemMap.values()] };

  const input: ExecutiveOverviewInput = {
    clayTypes: clayTypes.map((r) => ({ id: Number(r.id), code: String(r.code), name: String(r.name) })),
    clayColors: clayColors.map((r) => ({ id: Number(r.id), code: String(r.code), name: String(r.name) })),
    suppliers: rawLedger.suppliers.map((s) => ({ id: s.id, name: s.name })),
    rawClayDocuments: rawLedger.documents,
    rawClayMerges: rawLedger.merges,
    millingDocuments,
    pressingTypes: pressingTypes.map((r) => ({
      id: Number(r.id),
      name: String(r.name ?? ''),
      clay: String(r.clay),
      piecesPerSqm: optionalNum(r.pieces_per_sqm),
      destination: String(r.destination),
    })),
    pressingOrders: pressingOrders.map((r) => ({
      id: Number(r.id),
      typeId: Number(r.type_id),
      clay: String(r.clay),
      purpose: String(r.purpose),
      customerReference: r.customer_reference ? String(r.customer_reference) : null,
      customerPieces: optionalNum(r.customer_pieces),
      targetPieces: Number(r.target_pieces),
      colorId: optionalNum(r.color_id),
      colorName: r.color_name ? String(r.color_name) : null,
      piecesPerSqm: optionalNum(r.pieces_per_sqm),
      productName: r.product_name ? String(r.product_name) : null,
      productCode: r.product_code ? String(r.product_code) : null,
      requiresMesh: Boolean(r.requires_mesh),
    })),
    pressingOpeningSources: pressingOpeningSources.map((r) => ({
      id: Number(r.id),
      typeId: Number(r.type_id),
      clay: String(r.clay),
      asOf: String(r.as_of),
      openingPieces: Number(r.opening_pieces),
      readyOn: r.ready_on ? String(r.ready_on) : null,
      readyConfirmed: Boolean(r.ready_confirmed),
      readyConfirmedLater: Boolean(r.ready_confirmed_later),
      piecesPerSqm: optionalNum(r.pieces_per_sqm),
    })),
    pressingEntries: pressingEntries.map((r) => ({
      id: Number(r.id),
      sourceId: Number(r.source_id),
      orderId: Number(r.order_id),
      typeId: Number(r.type_id),
      clay: String(r.clay),
      pressedOn: String(r.pressed_on),
      recordedAt: isoString(r.recorded_at),
      readyOn: String(r.ready_on),
      pieces: Number(r.pieces),
      piecesPerSqm: optionalNum(r.pieces_per_sqm),
    })),
    pressingAdjustments: pressingAdjustments.map((r) => ({
      id: Number(r.id),
      entryId: Number(r.entry_id),
      typeId: Number(r.type_id),
      clay: String(r.clay),
      previousPieces: Number(r.previous_pieces),
      correctedPieces: Number(r.corrected_pieces),
      correctedAt: isoString(r.corrected_at),
      piecesPerSqm: optionalNum(r.pieces_per_sqm),
    })),
    pressingIssuesMeta: pressingIssuesMeta.map((r) => ({
      id: Number(r.id),
      typeId: Number(r.type_id),
      orderId: optionalNum(r.order_id),
      clay: String(r.clay),
      destination: r.destination === 'kiln' ? 'kiln' : r.destination === 'bisque' ? 'bisque' : 'color',
      issuedAt: isoString(r.issued_at),
      finishingReady: Boolean(r.finishing_ready),
      finishingConfirmedPieces: optionalNum(r.finishing_confirmed_pieces),
      piecesPerSqm: optionalNum(r.pieces_per_sqm),
    })),
    pressingIssueLines: pressingIssueLines.map((r) => ({
      id: Number(r.id),
      issueId: Number(r.issue_id),
      sourceId: Number(r.source_id),
      pieces: Number(r.pieces),
    })),
    pressingReversalLines: pressingReversalLines.map((r) => ({
      issueId: Number(r.issue_id),
      issueLineId: Number(r.issue_line_id),
      sourceId: Number(r.source_id),
      pieces: Number(r.pieces),
      reversedAt: isoString(r.reversed_at),
    })),
    glazingBatches: glazingBatches.map((r) => ({
      id: Number(r.id),
      issueId: optionalNum(r.issue_id),
      bisqueOutputId: optionalNum(r.bisque_output_id),
      orderId: optionalNum(r.order_id),
      typeId: Number(r.type_id),
      clay: String(r.clay),
      colorName: r.color_name ? String(r.color_name) : null,
      workedOn: String(r.worked_on),
      recordedAt: isoString(r.recorded_at),
      pieces: Number(r.pieces),
      pressingWaste: Number(r.pressing_waste),
      glazingWaste: Number(r.glazing_waste),
      goodPieces: Number(r.good_pieces),
      piecesPerSqm: optionalNum(r.pieces_per_sqm),
    })),
    bisqueOutputs: bisqueOutputs.map((r) => ({
      id: Number(r.id),
      roundId: Number(r.round_id),
      loadId: Number(r.load_id),
      orderId: optionalNum(r.order_id),
      typeId: Number(r.type_id),
      clay: String(r.clay),
      colorName: r.color_name ? String(r.color_name) : null,
      piecesPerSqm: optionalNum(r.pieces_per_sqm),
      loadedPieces: Number(r.loaded_pieces),
      goodPieces: Number(r.good_pieces),
      wastePieces: Number(r.waste_pieces),
      unloadedAt: isoString(r.unloaded_at),
    })),
    kilnState,
    kilnDebits: kilnDebits.map((r) => ({
      reservationId: Number(r.reservation_id),
      sourceId: String(r.source_id),
      issueId: optionalNum(r.issue_id),
      batchId: optionalNum(r.batch_id),
      pieces: Number(r.pieces),
      status: String(r.status),
    })),
    legacyFiringRounds: legacyFiringRounds.map((r) => ({
      id: Number(r.id),
      kiln: String(r.kiln),
      startedOn: String(r.started_on),
      finishedOn: r.finished_on ? String(r.finished_on) : null,
    })),
    legacyFiringLoads: legacyFiringLoads.map((r) => ({
      id: Number(r.id),
      roundId: Number(r.round_id),
      issueId: Number(r.issue_id),
      batchId: optionalNum(r.batch_id),
      typeId: Number(r.type_id),
      orderId: Number(r.order_id),
      clay: String(r.clay),
      colorName: r.color_name ? String(r.color_name) : null,
      piecesPerSqm: optionalNum(r.pieces_per_sqm),
      pieces: Number(r.pieces),
    })),
    legacyFiringQcs: legacyFiringQcs.map((r) => ({
      id: Number(r.id),
      roundId: Number(r.round_id),
      sortedOn: String(r.sorted_on),
      recordedAt: isoString(r.recorded_at),
      goodPieces: Number(r.good_pieces),
      wastePieces: Number(r.waste_pieces),
      clay: String(r.clay),
      colorName: r.color_name ? String(r.color_name) : null,
      label: String(r.label ?? ''),
      piecesPerSqm: optionalNum(r.pieces_per_sqm),
    })),
    legacyFiringQcAllocations: legacyFiringQcAllocations.map((r) => ({
      id: Number(r.id),
      qcId: Number(r.qc_id),
      orderId: Number(r.order_id),
      clay: String(r.clay),
      pieces: Number(r.pieces),
      recordedAt: isoString(r.recorded_at),
      piecesPerSqm: optionalNum(r.pieces_per_sqm),
    })),
    legacyFinishedStockReceipts: legacyFinishedStockReceipts.map((r) => ({
      id: Number(r.id),
      qcId: Number(r.qc_id),
      typeId: Number(r.type_id),
      clay: String(r.clay),
      colorName: r.color_name ? String(r.color_name) : null,
      pieces: Number(r.pieces),
      recordedAt: isoString(r.recorded_at),
      piecesPerSqm: optionalNum(r.pieces_per_sqm),
      label: String(r.label ?? ''),
    })),
    meshEntries: meshEntries.map((r) => ({
      id: Number(r.id),
      orderId: Number(r.order_id),
      clay: String(r.clay),
      pieces: Number(r.pieces),
      recordedAt: isoString(r.recorded_at),
    })),
    finishedStockMovements: finishedStockMovements.map((r) => ({
      id: Number(r.id),
      typeId: Number(r.type_id),
      clay: String(r.clay),
      colorName: r.color_name ? String(r.color_name) : null,
      grade: r.grade ? String(r.grade) : null,
      movementType: r.movement_type as 'opening' | 'out' | 'adjust',
      piecesDelta: Number(r.pieces_delta),
      occurredAt: isoString(r.occurred_at),
      piecesPerSqm: optionalNum(r.pieces_per_sqm),
      label: String(r.label ?? ''),
    })),
    stockCategories: stockCategories.map((r) => ({
      id: Number(r.id),
      code: String(r.code),
      name: String(r.name),
      active: Boolean(r.active),
    })),
    stockItems: stockItems.map((r) => ({
      id: Number(r.id),
      categoryId: Number(r.category_id),
      code: String(r.code),
      name: String(r.name),
      unit: String(r.unit),
      quantity: Number(r.quantity),
      minQuantity: Number(r.min_quantity),
      active: Boolean(r.active),
    })),
    stockMovements: stockMovements.map((r) => ({
      id: Number(r.id),
      itemId: Number(r.item_id),
      categoryId: Number(r.category_id),
      movementType: r.movement_type as 'in' | 'out' | 'adjust',
      quantityDelta: Number(r.quantity_delta),
      occurredAt: isoString(r.occurred_at),
    })),
    shippingItems: shippingItems.map((r) => ({
      id: Number(r.id),
      transferId: Number(r.transfer_id),
      transferNo: String(r.transfer_no),
      status: r.status as 'dispatched' | 'received',
      destinationName: String(r.destination_name ?? ''),
      carrierName: r.carrier_name ? String(r.carrier_name) : null,
      shippingCost: optionalNum(r.shipping_cost),
      dispatchedAt: isoString(r.dispatched_at),
      sourceKind: r.source_kind as 'order' | 'finished_stock' | 'manual',
      orderId: optionalNum(r.order_id),
      finishedStockMovementId: optionalNum(r.finished_stock_movement_id),
      clay: r.clay ? String(r.clay) : null,
      boxes: Number(r.boxes ?? 0),
      loosePieces: Number(r.loose_pieces ?? 0),
      pieces: Number(r.pieces ?? 0),
      piecesPerSqm: optionalNum(r.pieces_per_sqm),
    })),
  };

  const computed = computeExecutiveOverview(input, range, clayFilter, now);
  if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(cacheKey, { expiresAt: nowMs + CACHE_TTL_MS, data: computed });
  return computed;
}
