import { compareLedgerPosition, kg, type Allocation as RawClayAllocation, type Document as RawClayDocument, type Merge as RawClayMerge } from '../raw-clay/model.js';
import type { MillingDocument } from '../raw-clay/milling-model.js';
import type { Model as KilnModel } from '../kiln-prototype/model.js';
import { bangkokDateParts, formatBangkokIso, type ResolvedTimeRange, type TimeMode } from './time.js';

export type CanonicalClay = 'แดง' | 'ขาว' | 'ศิลาแลง' | 'สี';
export type ExecutiveClayFilter = 'all' | CanonicalClay;

export const EXPERIMENTAL_NOTICE =
  'ส่วนงานผู้บริหาร (รุ่นทดลอง 1.1) — สรุปปริมาณจากข้อมูลหน้างานจริงครบ 8 ขั้นตอน ใช้ทดลองใช้งานและปรับปรุงต่อยอดในอนาคต (ยังไม่รวมข้อมูลการเงิน)';

export interface TrendBucket {
  key: string;
  label: string;
  rawClayKg: number;
  rawClayIssuedKg: number;
  milledOutputKg: number;
  milledToPressingKg: number;
  pressedPieces: number;
  qcPassedPieces: number;
  deliveredPieces: number;
}

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  pct: number;
}

export interface ExecutiveChartsPayload {
  granularity: 'hour' | 'day' | 'month';
  trend: TrendBucket[];
  qcQuality: {
    total: number;
    passRatePct: number | null;
    slices: DonutSlice[];
  };
  clayMix: {
    basis: 'pressed' | 'rawClay';
    total: number;
    slices: DonutSlice[];
  };
}

export interface StageSqm {
  opening: number;
  received: number;
  deducted: number;
  transferred: number;
  closing: number;
  liveBalance: number;
}

export interface StageComparison {
  receivedPrev: number;
  receivedDeltaPct: number | null;
  transferredPrev: number;
  transferredDeltaPct: number | null;
}

export interface StageMetric<TBreakdown = Record<string, unknown>> {
  unit: 'kg' | 'pieces';
  opening: number;
  received: number;
  deducted: number;
  transferred: number;
  closing: number;
  liveBalance: number;
  sqm: StageSqm | null;
  comparison: StageComparison;
  breakdown: TBreakdown;
  gapNote?: string;
}

export interface RawClayDrillRow {
  key: string;
  clay: CanonicalClay;
  supplierName: string;
  openingKg: number;
  receivedKg: number;
  adjustmentNetKg: number;
  issuedKg: number;
  closingKg: number;
  liveBalanceKg: number;
}

export interface MillingPileDrillRow {
  key: string;
  clay: CanonicalClay;
  clayColorName: string | null;
  openingKg: number;
  rawIssuedInKg: number;
  batchOutputKg: number;
  varianceNetKg: number;
  adjustmentNetKg: number;
  issuedToPressingKg: number;
  closingPendingKg: number;
  closingMilledKg: number;
  closingTotalKg: number;
  livePendingKg: number;
  liveMilledKg: number;
}

export interface MillingBatchDrillRow {
  batchId: number;
  batchNumber: string;
  occurredAt: string;
  clay: CanonicalClay;
  clayColorName: string | null;
  sourceIssueNumbers: string[];
  sourceSuppliers: string[];
  sourceIssuers: string[];
  millerName: string;
  inputKg: number;
  outputKg: number;
  varianceKg: number;
  varianceReason: string;
}

export interface MillingDrilldown {
  piles: MillingPileDrillRow[];
  batches: MillingBatchDrillRow[];
}

export interface PressingDrillRow {
  key: string;
  typeId: number;
  label: string;
  clay: CanonicalClay;
  pressedPieces: number;
  openingAdded: number;
  adjustedNet: number;
  toGlazing: number;
  toKilnBreeze: number;
  liveResting: number;
  liveReady: number;
  sqmPressed: number;
}

export interface GlazingDrillRow {
  key: string;
  label: string;
  clay: CanonicalClay;
  colorName: string;
  receivedPieces: number;
  glazedGood: number;
  pressingWaste: number;
  glazingWaste: number;
  toKiln: number;
  closingPieces: number;
}

export interface KilnDrillRow {
  key: string;
  roundId: number;
  kilnLabel: string;
  startedAt: string;
  unloadedAt: string | null;
  pieces: number;
  sqm: number;
  status: 'firing' | 'unloaded';
  overall: string | null;
}

export interface QcDrillRow {
  key: string;
  label: string;
  clay: CanonicalClay;
  colorName: string;
  unloadedPieces: number;
  confirmedPieces: number;
  passedGood: number;
  aPlus: number;
  otherGrades: number;
  waste: number;
  underfired: number;
  touchup: number;
  toOrder: number;
  toStock: number;
  passRatePct: number | null;
}

export interface FinishedStockDrillRow {
  key: string;
  label: string;
  clay: CanonicalClay;
  colorName: string;
  grade: string;
  opening: number;
  received: number;
  adjustNet: number;
  dispatched: number;
  closing: number;
  liveBalance: number;
}

export interface ShippingDrillRow {
  transferId: number;
  transferNo: string;
  status: 'dispatched' | 'received';
  destinationName: string;
  carrierName: string | null;
  dispatchedAt: string;
  lineCount: number;
  boxes: number;
  pieces: number;
  shippingCost: number | null;
}

export interface ExecutiveShippingItemInput {
  id: number;
  transferId: number;
  transferNo: string;
  status: 'dispatched' | 'received';
  destinationName: string;
  carrierName: string | null;
  shippingCost: number | null;
  dispatchedAt: string;
  sourceKind: 'order' | 'finished_stock' | 'manual';
  orderId: number | null;
  finishedStockMovementId: number | null;
  clay: string | null;
  boxes: number;
  loosePieces: number;
  pieces: number;
  piecesPerSqm: number | null;
}

export interface WasteSummaryItem {
  stageKey: 'pressing_in_glazing' | 'bisque_waste' | 'glazing' | 'qc_waste' | 'qc_repair';
  label: string;
  pieces: number;
  basePieces: number;
  ratePct: number | null;
}

export interface DefectSummaryItem {
  name: string;
  pieces: number;
  sharePct: number | null;
}

export interface OpenOrderItem {
  orderId: number;
  reference: string;
  productLabel: string;
  clay: CanonicalClay;
  colorName: string;
  customerPieces: number;
  readyPieces: number;
  missingPieces: number;
  requiresMesh: boolean;
  meshWaitingPieces: number;
}

export interface GeneralStockCategorySummary {
  id: number;
  code: string;
  name: string;
  activeItems: number;
  lowStockCount: number;
  outOfStockCount: number;
  inEvents: number;
  outEvents: number;
  adjustEvents: number;
}

export interface GeneralStockLowItem {
  id: number;
  code: string;
  name: string;
  categoryName: string;
  unit: string;
  quantity: number;
  minQuantity: number;
  status: 'out' | 'low';
}

export interface GeneralStockTopMovement {
  itemId: number;
  code: string;
  name: string;
  categoryName: string;
  unit: string;
  inQuantity: number;
  outQuantity: number;
  eventCount: number;
  currentQuantity: number;
}

export interface ExecutiveOverviewResponse {
  meta: {
    experimental: true;
    version: '1.1';
    notice: string;
    generatedAt: string;
    clay: ExecutiveClayFilter;
    missingSqmItems: number;
    range: {
      preset: ResolvedTimeRange['preset'];
      from: string;
      to: string;
      previousFrom: string;
      previousTo: string;
      timeMode: TimeMode;
      intradayFallbackStages: ResolvedTimeRange['intradayFallbackStages'];
    };
  };
  kpis: {
    rawClayReceivedKg: { value: number; prev: number; deltaPct: number | null };
    pressedPieces: { value: number; sqm: number; prev: number; deltaPct: number | null };
    qcPassedGood: { value: number; aPlus: number; sqm: number; passRatePct: number | null; prev: number; deltaPct: number | null };
    finishedDelivered: {
      value: number;
      orderAllocated: number;
      stockDispatched: number;
      shippingDispatched: number;
      shippingBoxes: number;
      directStockOut: number;
      sqm: number;
      prev: number;
      deltaPct: number | null;
    };
  };
  charts: ExecutiveChartsPayload;
  stages: {
    rawClay: StageMetric<{ adjustmentNetKg: number; receiptDocs: number; issueDocs: number }>;
    milling: StageMetric<{
      pendingMillingKg: number;
      milledReadyKg: number;
      closingPendingKg: number;
      closingMilledKg: number;
      batchInputKg: number;
      batchOutputKg: number;
      varianceNetKg: number;
      adjustmentNetKg: number;
      batchDocs: number;
      issueToPressingDocs: number;
      pendingIssueDocs: number;
    }>;
    pressing: StageMetric<{
      pressedOnly: number;
      openingAdded: number;
      toGlazing: number;
      toKilnBreeze: number;
      toBisque: number;
      toUnglazedKiln: number;
      liveResting: number;
      liveReady: number;
    }>;
    glazing: StageMetric<{
      issuedGross: number;
      reversed: number;
      fromPressing: number;
      fromBisque: number;
      pressingWaste: number;
      glazingWaste: number;
      glazedGood: number;
      waitingGlaze: number;
      waitingKiln: number;
      waitingConfirmPieces: number;
    }>;
    kiln: StageMetric<{
      fromGlazing: number;
      fromBreeze: number;
      fromBisque: number;
      fromUnglazed: number;
      fromRepair: number;
      bisqueGood: number;
      bisqueWaste: number;
      breezeWaiting: number;
      repairWaiting: number;
      kilnStatus: { idle: number; firing: number; paused: number; disabled: number };
    }>;
    qc: StageMetric<{ passedGood: number; aPlus: number; otherGrades: number; waste: number; underfired: number; touchup: number; toOrder: number; toStock: number; draftPieces: number; passRatePct: number | null; meshCompleted: number; meshWaiting: number }>;
    finishedStock: StageMetric<{ fromQc: number; opening: number; adjustNet: number; dispatched: number }>;
    shipping: StageMetric<{
      transferDocs: number;
      receivedDocs: number;
      pendingReceiveDocs: number;
      totalBoxes: number;
      fromOrderPieces: number;
      fromStockPieces: number;
      manualPieces: number;
      directStockOutPieces: number;
      shippingCostTotal: number;
    }>;
  };
  drilldowns: {
    rawClay: RawClayDrillRow[];
    milling: MillingDrilldown;
    pressing: PressingDrillRow[];
    glazing: GlazingDrillRow[];
    kiln: KilnDrillRow[];
    qc: QcDrillRow[];
    finishedStock: FinishedStockDrillRow[];
    shipping: ShippingDrillRow[];
  };
  alerts: {
    wasteSummary: WasteSummaryItem[];
    topDefects: DefectSummaryItem[];
    openOrders: OpenOrderItem[];
  };
  generalStock: {
    categories: GeneralStockCategorySummary[];
    lowStockItems: GeneralStockLowItem[];
    topMovements: GeneralStockTopMovement[];
  };
}

export interface ExecutiveOverviewInput {
  clayTypes: { id: number; code: string; name: string }[];
  clayColors?: { id: number; code: string; name: string }[];
  suppliers: { id: number; name: string }[];
  rawClayDocuments: RawClayDocument[];
  rawClayMerges: RawClayMerge[];
  millingDocuments?: MillingDocument[];
  pressingTypes: { id: number; name: string; clay: string; piecesPerSqm: number | null; destination: string }[];
  pressingOrders: {
    id: number;
    typeId: number;
    clay: string;
    purpose: string;
    customerReference: string | null;
    customerPieces: number | null;
    targetPieces: number;
    colorId: number | null;
    colorName: string | null;
    piecesPerSqm: number | null;
    productName: string | null;
    productCode: string | null;
    requiresMesh: boolean;
  }[];
  pressingOpeningSources: {
    id: number;
    typeId: number;
    clay: string;
    asOf: string;
    openingPieces: number;
    readyOn: string | null;
    readyConfirmed: boolean;
    readyConfirmedLater: boolean;
    piecesPerSqm: number | null;
  }[];
  pressingEntries: {
    id: number;
    sourceId: number;
    orderId: number;
    typeId: number;
    clay: string;
    pressedOn: string;
    recordedAt: string;
    readyOn: string;
    pieces: number;
    piecesPerSqm: number | null;
  }[];
  pressingAdjustments: {
    id: number;
    entryId: number;
    typeId: number;
    clay: string;
    previousPieces: number;
    correctedPieces: number;
    correctedAt: string;
    piecesPerSqm: number | null;
  }[];
  pressingIssuesMeta: {
    id: number;
    typeId: number;
    orderId: number | null;
    clay: string;
    destination: 'color' | 'bisque' | 'kiln';
    issuedAt: string;
    finishingReady: boolean;
    finishingConfirmedPieces: number | null;
    piecesPerSqm: number | null;
  }[];
  pressingIssueLines: { id: number; issueId: number; sourceId: number; pieces: number }[];
  pressingReversalLines: { issueId: number; issueLineId: number; sourceId: number; pieces: number; reversedAt: string }[];
  glazingBatches: {
    id: number;
    issueId: number | null;
    bisqueOutputId?: number | null;
    orderId: number | null;
    typeId: number;
    clay: string;
    colorName: string | null;
    workedOn: string;
    recordedAt: string;
    pieces: number;
    pressingWaste: number;
    glazingWaste: number;
    goodPieces: number;
    piecesPerSqm: number | null;
  }[];
  bisqueOutputs?: {
    id: number;
    roundId: number;
    loadId: number;
    orderId: number | null;
    typeId: number;
    clay: string;
    colorName: string | null;
    piecesPerSqm: number | null;
    loadedPieces: number;
    goodPieces: number;
    wastePieces: number;
    unloadedAt: string;
  }[];
  kilnState: KilnModel;
  kilnDebits: { reservationId: number; sourceId: string; issueId: number | null; batchId: number | null; pieces: number; status: string }[];
  legacyFiringRounds: { id: number; kiln: string; startedOn: string; finishedOn: string | null }[];
  legacyFiringLoads: {
    id: number;
    roundId: number;
    issueId: number;
    batchId: number | null;
    typeId: number;
    orderId: number;
    clay: string;
    colorName: string | null;
    piecesPerSqm: number | null;
    pieces: number;
  }[];
  legacyFiringQcs: {
    id: number;
    roundId: number;
    sortedOn: string;
    recordedAt: string;
    goodPieces: number;
    wastePieces: number;
    clay: string;
    colorName: string | null;
    label: string;
    piecesPerSqm: number | null;
  }[];
  legacyFiringQcAllocations: {
    id: number;
    qcId: number;
    orderId: number;
    clay: string;
    pieces: number;
    recordedAt: string;
    piecesPerSqm: number | null;
  }[];
  legacyFinishedStockReceipts: {
    id: number;
    qcId: number;
    typeId: number;
    clay: string;
    colorName: string | null;
    pieces: number;
    recordedAt: string;
    piecesPerSqm: number | null;
    label: string;
  }[];
  meshEntries: { id: number; orderId: number; clay: string; pieces: number; recordedAt: string }[];
  finishedStockMovements: {
    id: number;
    typeId: number;
    clay: string;
    colorName: string | null;
    grade: string | null;
    movementType: 'opening' | 'out' | 'adjust';
    piecesDelta: number;
    occurredAt: string;
    piecesPerSqm: number | null;
    label: string;
  }[];
  stockCategories: { id: number; code: string; name: string; active: boolean }[];
  stockItems: {
    id: number;
    categoryId: number;
    code: string;
    name: string;
    unit: string;
    quantity: number;
    minQuantity: number;
    active: boolean;
  }[];
  stockMovements: {
    id: number;
    itemId: number;
    categoryId: number;
    movementType: 'in' | 'out' | 'adjust';
    quantityDelta: number;
    occurredAt: string;
  }[];
  shippingItems?: ExecutiveShippingItemInput[];
}

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

export function normalizeExecutiveClay(value: string | null | undefined): CanonicalClay | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const upper = trimmed.toUpperCase();
  if (trimmed === 'แดง' || trimmed === 'ดินแดง' || upper === 'RED') return 'แดง';
  if (trimmed === 'ขาว' || trimmed === 'ดินขาว' || upper === 'WHITE') return 'ขาว';
  if (trimmed === 'ศิลาแลง' || trimmed === 'จ้อ' || upper === 'LATERITE') return 'ศิลาแลง';
  if (trimmed === 'สี' || trimmed === 'ดินสี' || upper === 'COLORED') return 'สี';
  return null;
}

export function computeDeltaPct(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return null;
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function toSqm(pieces: number, rate: number | null | undefined): number {
  if (!rate || !Number.isFinite(rate) || rate <= 0) return 0;
  return pieces / rate;
}

function matchesClay(clay: CanonicalClay | null, filter: ExecutiveClayFilter): boolean {
  if (filter === 'all') return true;
  return clay === filter;
}

function bangkokDayStart(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d, 0, 0, 0, 0) - BANGKOK_OFFSET_MS;
}

function bangkokDayEnd(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d, 23, 59, 59, 999) - BANGKOK_OFFSET_MS;
}

function parseMs(iso: string | null | undefined): number {
  if (!iso) return Number.NaN;
  return Date.parse(iso);
}

interface PeriodWindow {
  fromMs: number;
  toMs: number;
  fromDay: string;
  toDay: string;
  timeMode: TimeMode;
}

function classifyWorkDateOrTimestamp(
  workDay: string,
  recordedAt: string,
  win: PeriodWindow,
): 'before' | 'in' | 'after' {
  if (win.timeMode === 'full-day') {
    if (workDay < win.fromDay) return 'before';
    if (workDay <= win.toDay) return 'in';
    return 'after';
  }
  const ms = parseMs(recordedAt);
  if (ms < win.fromMs) return 'before';
  if (ms <= win.toMs) return 'in';
  return 'after';
}

function classifyTimestamp(iso: string, win: PeriodWindow): 'before' | 'in' | 'after' {
  const ms = parseMs(iso);
  if (ms < win.fromMs) return 'before';
  if (ms <= win.toMs) return 'in';
  return 'after';
}

function classifyDate(day: string, win: PeriodWindow): 'before' | 'in' | 'after' {
  if (win.timeMode === 'full-day') {
    if (day < win.fromDay) return 'before';
    if (day <= win.toDay) return 'in';
    return 'after';
  }
  const startMs = bangkokDayStart(day);
  if (startMs < win.fromMs) return 'before';
  if (startMs <= win.toMs) return 'in';
  return 'after';
}

function computeRawClayWindow(
  input: ExecutiveOverviewInput,
  win: PeriodWindow,
  clayFilter: ExecutiveClayFilter,
  nowMs: number,
) {
  const clayById = new Map<number, CanonicalClay>();
  for (const ct of input.clayTypes) {
    const mapped = normalizeExecutiveClay(ct.code) ?? normalizeExecutiveClay(ct.name);
    if (mapped) clayById.set(ct.id, mapped);
  }
  const supplierById = new Map<number, string>(input.suppliers.map((s) => [s.id, s.name]));

  type PileTotals = {
    clay: CanonicalClay;
    supplierId: number | null;
    openingG: number;
    receivedG: number;
    adjustmentNetG: number;
    issuedG: number;
    closingG: number;
    liveG: number;
  };

  const events = [
    ...input.rawClayDocuments
      .filter((d) => d.status === 'confirmed')
      .map((doc) => ({ at: String(doc.data.occurredAt || ''), sequence: doc.sequence ?? doc.id, doc })),
    ...input.rawClayMerges.map((merge) => ({ at: merge.occurredAt, sequence: merge.sequence, merge })),
  ].sort((a, b) => compareLedgerPosition(a.at, a.sequence, b.at, b.sequence));

  const groups = new Map<string, PileTotals>();
  const merged = new Map<number, number>();
  let receiptDocs = 0;
  let issueDocs = 0;

  const getPile = (clay: CanonicalClay, clayColorId: number | null, supplierId: number | null) => {
    const key = `${clay}:${clayColorId ?? 'null'}:${supplierId ?? 'null'}`;
    let entry = groups.get(key);
    if (!entry) {
      entry = { clay, supplierId, openingG: 0, receivedG: 0, adjustmentNetG: 0, issuedG: 0, closingG: 0, liveG: 0 };
      groups.set(key, entry);
    }
    return entry;
  };

  for (const ev of events) {
    const evMs = parseMs(ev.at);
    if ('merge' in ev) {
      const { sourceId, targetId } = ev.merge;
      merged.set(sourceId, targetId);
      for (const [key, src] of [...groups.entries()]) {
        if (src.supplierId !== sourceId) continue;
        const parts = key.split(':');
        const clayColorId = parts[1] === 'null' ? null : Number(parts[1]);
        const target = getPile(src.clay, clayColorId, targetId);
        target.openingG += src.openingG;
        target.receivedG += src.receivedG;
        target.adjustmentNetG += src.adjustmentNetG;
        target.issuedG += src.issuedG;
        target.closingG += src.closingG;
        target.liveG += src.liveG;
        groups.delete(key);
      }
      continue;
    }

    const d = ev.doc;
    const clay = clayById.get(Number(d.data.clayTypeId)) ?? null;
    if (!clay || !matchesClay(clay, clayFilter)) continue;

    const allocations: RawClayAllocation[] | undefined =
      d.kind === 'adjustment' ? d.data.openingAllocations : undefined;
    const entries = allocations ?? [{ supplierId: d.data.supplierId ?? null, countedKg: d.data.countedKg }];

    const inWindow = evMs >= win.fromMs && evMs <= win.toMs;
    if (inWindow) {
      if (d.kind === 'receipt') receiptDocs++;
      else if (d.kind === 'issue') issueDocs++;
    }

    for (const entry of entries) {
      let supplierId: number | null = entry.supplierId ?? null;
      while (supplierId !== null && merged.has(supplierId)) supplierId = merged.get(supplierId)!;
      const pile = getPile(clay, d.data.clayColorId ?? null, supplierId);
      const before = pile.liveG;
      const amount = kg(d.kind === 'receipt' ? d.data.netKg : d.kind === 'issue' ? d.data.quantityKg : entry.countedKg);
      const delta = d.kind === 'receipt' ? amount : d.kind === 'issue' ? -amount : amount - before;
      if (evMs <= nowMs || Number.isNaN(nowMs)) {
        pile.liveG += delta;
      } else {
        // Still advance live balance for events after now if future-dated
        pile.liveG += delta;
      }

      if (evMs < win.fromMs) {
        pile.openingG += delta;
        pile.closingG += delta;
      } else if (evMs <= win.toMs) {
        if (d.kind === 'receipt') pile.receivedG += amount;
        else if (d.kind === 'issue') pile.issuedG += amount;
        else pile.adjustmentNetG += delta;
        pile.closingG += delta;
      }
    }
  }

  let openingG = 0;
  let receivedG = 0;
  let adjustmentNetG = 0;
  let issuedG = 0;
  let closingG = 0;
  let liveG = 0;

  // Aggregate drill-down by clay + supplier
  const drillMap = new Map<string, RawClayDrillRow>();
  for (const pile of groups.values()) {
    openingG += pile.openingG;
    receivedG += pile.receivedG;
    adjustmentNetG += pile.adjustmentNetG;
    issuedG += pile.issuedG;
    closingG += pile.closingG;
    liveG += pile.liveG;

    const supplierName = pile.supplierId ? supplierById.get(pile.supplierId) ?? `ผู้ขาย #${pile.supplierId}` : 'ไม่ระบุผู้ขาย';
    const dKey = `${pile.clay}:${pile.supplierId ?? 'none'}`;
    let row = drillMap.get(dKey);
    if (!row) {
      row = {
        key: dKey,
        clay: pile.clay,
        supplierName,
        openingKg: 0,
        receivedKg: 0,
        adjustmentNetKg: 0,
        issuedKg: 0,
        closingKg: 0,
        liveBalanceKg: 0,
      };
      drillMap.set(dKey, row);
    }
    row.openingKg = round3(row.openingKg + pile.openingG / 1000);
    row.receivedKg = round3(row.receivedKg + pile.receivedG / 1000);
    row.adjustmentNetKg = round3(row.adjustmentNetKg + pile.adjustmentNetG / 1000);
    row.issuedKg = round3(row.issuedKg + pile.issuedG / 1000);
    row.closingKg = round3(row.closingKg + pile.closingG / 1000);
    row.liveBalanceKg = round3(row.liveBalanceKg + pile.liveG / 1000);
  }

  const opening = round3(openingG / 1000);
  const received = round3(receivedG / 1000);
  const adjustmentNetKg = round3(adjustmentNetG / 1000);
  const deducted = round3(-adjustmentNetG / 1000);
  const transferred = round3(issuedG / 1000);
  const closing = round3(closingG / 1000);
  const liveBalance = round3(liveG / 1000);

  return {
    opening,
    received,
    deducted,
    transferred,
    closing,
    liveBalance,
    breakdown: { adjustmentNetKg, receiptDocs, issueDocs },
    drilldown: [...drillMap.values()].sort((a, b) => b.receivedKg - a.receivedKg || b.liveBalanceKg - a.liveBalanceKg),
  };
}

function computeMillingWindow(
  input: ExecutiveOverviewInput,
  win: PeriodWindow,
  clayFilter: ExecutiveClayFilter,
) {
  const clayById = new Map<number, CanonicalClay>();
  for (const ct of input.clayTypes) {
    const mapped = normalizeExecutiveClay(ct.code) ?? normalizeExecutiveClay(ct.name);
    if (mapped) clayById.set(ct.id, mapped);
  }
  const colorById = new Map<number, string>(
    (input.clayColors ?? []).map((c) => [c.id, c.name]),
  );
  const millingDocs = input.millingDocuments ?? [];

  // Count currently unclaimed raw clay issues matching clayFilter
  const claimedRawIssueIds = new Set<number>();
  for (const doc of millingDocs) {
    if (doc.kind !== 'batch' || doc.status === 'cancelled') continue;
    for (const sid of doc.data.sourceIssueIds ?? []) {
      claimedRawIssueIds.add(Number(sid));
    }
  }
  let pendingIssueDocs = 0;
  for (const doc of input.rawClayDocuments) {
    if (doc.status !== 'confirmed' || doc.kind !== 'issue') continue;
    const clay = clayById.get(Number(doc.data.clayTypeId)) ?? null;
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    if (!claimedRawIssueIds.has(doc.id)) pendingIssueDocs++;
  }

  type MillingEvent =
    | {
        kind: 'raw_issue';
        orderRank: 0;
        at: string;
        sequence: number;
        clay: CanonicalClay;
        clayColorId: number | null;
        clayColorName: string | null;
        amountG: number;
      }
    | {
        kind: 'milling_batch';
        orderRank: 1;
        at: string;
        sequence: number;
        clay: CanonicalClay;
        clayColorId: number | null;
        clayColorName: string | null;
        inputG: number;
        outputG: number;
        doc: MillingDocument;
      }
    | {
        kind: 'milling_issue';
        orderRank: 2;
        at: string;
        sequence: number;
        clay: CanonicalClay;
        clayColorId: number | null;
        clayColorName: string | null;
        amountG: number;
      }
    | {
        kind: 'milling_adjustment';
        orderRank: 3;
        at: string;
        sequence: number;
        clay: CanonicalClay;
        clayColorId: number | null;
        clayColorName: string | null;
        countedG: number;
      };

  const events: MillingEvent[] = [];

  for (const doc of input.rawClayDocuments) {
    if (doc.status !== 'confirmed' || doc.kind !== 'issue') continue;
    const clay = clayById.get(Number(doc.data.clayTypeId)) ?? null;
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    const clayColorId = doc.data.clayColorId ? Number(doc.data.clayColorId) : null;
    const clayColorName = clayColorId
      ? String(doc.data.clayColorName || colorById.get(clayColorId) || `#${clayColorId}`)
      : null;
    events.push({
      kind: 'raw_issue',
      orderRank: 0,
      at: String(doc.data.occurredAt || ''),
      sequence: doc.sequence ?? doc.id,
      clay,
      clayColorId,
      clayColorName,
      amountG: kg(doc.data.quantityKg),
    });
  }

  for (const doc of millingDocs) {
    if (doc.status !== 'confirmed') continue;
    const clay = clayById.get(Number(doc.data.clayTypeId)) ?? null;
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    const clayColorId = doc.data.clayColorId ? Number(doc.data.clayColorId) : null;
    const clayColorName = clayColorId
      ? String(doc.data.clayColorName || colorById.get(clayColorId) || `#${clayColorId}`)
      : null;
    const at = String(doc.data.occurredAt || '');
    const sequence = doc.sequence ?? doc.id;
    if (doc.kind === 'batch') {
      const outputG = kg(doc.data.outputKg);
      const inputG = doc.data.inputKg ? kg(doc.data.inputKg) : outputG;
      events.push({
        kind: 'milling_batch',
        orderRank: 1,
        at,
        sequence,
        clay,
        clayColorId,
        clayColorName,
        inputG,
        outputG,
        doc,
      });
    } else if (doc.kind === 'issue') {
      events.push({
        kind: 'milling_issue',
        orderRank: 2,
        at,
        sequence,
        clay,
        clayColorId,
        clayColorName,
        amountG: kg(doc.data.quantityKg),
      });
    } else {
      events.push({
        kind: 'milling_adjustment',
        orderRank: 3,
        at,
        sequence,
        clay,
        clayColorId,
        clayColorName,
        countedG: kg(doc.data.countedKg),
      });
    }
  }

  events.sort(
    (a, b) =>
      compareLedgerPosition(a.at, a.sequence, b.at, b.sequence) || a.orderRank - b.orderRank,
  );

  type PileState = {
    key: string;
    clay: CanonicalClay;
    clayColorName: string | null;
    openingPendingG: number;
    openingMilledG: number;
    rawIssuedInG: number;
    batchInputG: number;
    batchOutputG: number;
    varianceNetG: number;
    adjustmentNetG: number;
    issuedToPressingG: number;
    closingPendingG: number;
    closingMilledG: number;
    livePendingG: number;
    liveMilledG: number;
  };

  const piles = new Map<string, PileState>();
  const getPile = (clay: CanonicalClay, clayColorId: number | null, clayColorName: string | null) => {
    const key = `${clay}:${clayColorId ?? 'null'}`;
    let p = piles.get(key);
    if (!p) {
      p = {
        key,
        clay,
        clayColorName,
        openingPendingG: 0,
        openingMilledG: 0,
        rawIssuedInG: 0,
        batchInputG: 0,
        batchOutputG: 0,
        varianceNetG: 0,
        adjustmentNetG: 0,
        issuedToPressingG: 0,
        closingPendingG: 0,
        closingMilledG: 0,
        livePendingG: 0,
        liveMilledG: 0,
      };
      piles.set(key, p);
    } else if (!p.clayColorName && clayColorName) {
      p.clayColorName = clayColorName;
    }
    return p;
  };

  let batchDocs = 0;
  let issueToPressingDocs = 0;
  const batches: MillingBatchDrillRow[] = [];

  for (const ev of events) {
    const evMs = parseMs(ev.at);
    const p = getPile(ev.clay, ev.clayColorId, ev.clayColorName);
    const isBefore = evMs < win.fromMs;
    const isIn = evMs >= win.fromMs && evMs <= win.toMs;

    if (ev.kind === 'raw_issue') {
      p.livePendingG += ev.amountG;
      if (isBefore) {
        p.openingPendingG += ev.amountG;
        p.closingPendingG += ev.amountG;
      } else if (isIn) {
        p.rawIssuedInG += ev.amountG;
        p.closingPendingG += ev.amountG;
      }
    } else if (ev.kind === 'milling_batch') {
      const varianceG = ev.outputG - ev.inputG;
      p.livePendingG -= ev.inputG;
      p.liveMilledG += ev.outputG;
      if (isBefore) {
        p.openingPendingG -= ev.inputG;
        p.openingMilledG += ev.outputG;
        p.closingPendingG -= ev.inputG;
        p.closingMilledG += ev.outputG;
      } else if (isIn) {
        batchDocs++;
        p.batchInputG += ev.inputG;
        p.batchOutputG += ev.outputG;
        p.varianceNetG += varianceG;
        p.closingPendingG -= ev.inputG;
        p.closingMilledG += ev.outputG;

        const srcs = ev.doc.data.sources ?? [];
        const sourceIssueNumbers = srcs.map((s) => s.issueNumber);
        const sourceSuppliers = [...new Set(srcs.map((s) => s.supplierName).filter(Boolean))];
        const sourceIssuers = [...new Set(srcs.map((s) => s.employeeName).filter(Boolean))];
        batches.push({
          batchId: ev.doc.id,
          batchNumber: ev.doc.number,
          occurredAt: ev.at,
          clay: ev.clay,
          clayColorName: ev.clayColorName,
          sourceIssueNumbers,
          sourceSuppliers,
          sourceIssuers,
          millerName: String(ev.doc.data.employeeName || `#${ev.doc.data.employeeId}`),
          inputKg: round3(ev.inputG / 1000),
          outputKg: round3(ev.outputG / 1000),
          varianceKg: round3(varianceG / 1000),
          varianceReason: String(ev.doc.data.varianceReason || ''),
        });
      }
    } else if (ev.kind === 'milling_issue') {
      p.liveMilledG -= ev.amountG;
      if (isBefore) {
        p.openingMilledG -= ev.amountG;
        p.closingMilledG -= ev.amountG;
      } else if (isIn) {
        issueToPressingDocs++;
        p.issuedToPressingG += ev.amountG;
        p.closingMilledG -= ev.amountG;
      }
    } else {
      const deltaG = ev.countedG - p.liveMilledG;
      p.liveMilledG += deltaG;
      if (isBefore) {
        p.openingMilledG += deltaG;
        p.closingMilledG += deltaG;
      } else if (isIn) {
        p.adjustmentNetG += deltaG;
        p.closingMilledG += deltaG;
      }
    }
  }

  let openingG = 0;
  let receivedG = 0;
  let batchInputG = 0;
  let batchOutputG = 0;
  let varianceNetG = 0;
  let adjustmentNetG = 0;
  let transferredG = 0;
  let closingPendingG = 0;
  let closingMilledG = 0;
  let livePendingG = 0;
  let liveMilledG = 0;

  const pileRows: MillingPileDrillRow[] = [];
  for (const p of piles.values()) {
    const pOpenG = p.openingPendingG + p.openingMilledG;
    const pCloseG = p.closingPendingG + p.closingMilledG;
    openingG += pOpenG;
    receivedG += p.rawIssuedInG;
    batchInputG += p.batchInputG;
    batchOutputG += p.batchOutputG;
    varianceNetG += p.varianceNetG;
    adjustmentNetG += p.adjustmentNetG;
    transferredG += p.issuedToPressingG;
    closingPendingG += p.closingPendingG;
    closingMilledG += p.closingMilledG;
    livePendingG += p.livePendingG;
    liveMilledG += p.liveMilledG;

    pileRows.push({
      key: p.key,
      clay: p.clay,
      clayColorName: p.clayColorName,
      openingKg: round3(pOpenG / 1000),
      rawIssuedInKg: round3(p.rawIssuedInG / 1000),
      batchOutputKg: round3(p.batchOutputG / 1000),
      varianceNetKg: round3(p.varianceNetG / 1000),
      adjustmentNetKg: round3(p.adjustmentNetG / 1000),
      issuedToPressingKg: round3(p.issuedToPressingG / 1000),
      closingPendingKg: round3(p.closingPendingG / 1000),
      closingMilledKg: round3(p.closingMilledG / 1000),
      closingTotalKg: round3(pCloseG / 1000),
      livePendingKg: round3(p.livePendingG / 1000),
      liveMilledKg: round3(p.liveMilledG / 1000),
    });
  }

  const deductedG = -(varianceNetG + adjustmentNetG);
  const closingG = closingPendingG + closingMilledG;
  const liveBalanceG = livePendingG + liveMilledG;

  return {
    opening: round3(openingG / 1000),
    received: round3(receivedG / 1000),
    deducted: round3(deductedG / 1000),
    transferred: round3(transferredG / 1000),
    closing: round3(closingG / 1000),
    liveBalance: round3(liveBalanceG / 1000),
    breakdown: {
      pendingMillingKg: round3(livePendingG / 1000),
      milledReadyKg: round3(liveMilledG / 1000),
      closingPendingKg: round3(closingPendingG / 1000),
      closingMilledKg: round3(closingMilledG / 1000),
      batchInputKg: round3(batchInputG / 1000),
      batchOutputKg: round3(batchOutputG / 1000),
      varianceNetKg: round3(varianceNetG / 1000),
      adjustmentNetKg: round3(adjustmentNetG / 1000),
      batchDocs,
      issueToPressingDocs,
      pendingIssueDocs,
    },
    drilldown: {
      piles: pileRows.sort(
        (a, b) =>
          b.rawIssuedInKg - a.rawIssuedInKg ||
          b.liveMilledKg + b.livePendingKg - (a.liveMilledKg + a.livePendingKg),
      ),
      batches: batches.sort(
        (a, b) => (b.occurredAt || '').localeCompare(a.occurredAt || '') || b.batchId - a.batchId,
      ),
    },
  };
}

function computeTileStagesWindow(
  input: ExecutiveOverviewInput,
  win: PeriodWindow,
  clayFilter: ExecutiveClayFilter,
  nowDay: string,
) {
  const typeById = new Map(input.pressingTypes.map((t) => [t.id, t]));
  const orderById = new Map(input.pressingOrders.map((o) => [o.id, o]));
  const issueMetaById = new Map(input.pressingIssuesMeta.map((i) => [i.id, i]));
  const batchById = new Map(input.glazingBatches.map((b) => [b.id, b]));
  const itemById = new Map(input.kilnState.items.map((it) => [it.id, it]));
  const missingSqmTypeIds = new Set<number>();

  const orderLabel = (orderId: number | null, typeId: number): string => {
    const o = orderId ? orderById.get(orderId) : undefined;
    if (o?.productName) return o.productCode ? `${o.productCode} · ${o.productName}` : o.productName;
    const t = typeById.get(typeId);
    return t?.name || `แบบ #${typeId}`;
  };

  // ---------------- STAGE 2: PRESSING ----------------
  let pOpen = 0, pRecv = 0, pPressedOnly = 0, pOpeningAdded = 0, pDeduct = 0, pTrans = 0, pToGlazing = 0, pToBreeze = 0, pToBisque = 0, pToUnglazedKiln = 0;
  let pOpenSqm = 0, pRecvSqm = 0, pPressedOnlySqm = 0, pDeductSqm = 0, pTransSqm = 0;

  // Track per-source live balance for liveResting / liveReady
  const sourceRemaining = new Map<number, { typeId: number; clay: CanonicalClay; pieces: number; ready: boolean; rate: number | null }>();
  const pressingDrillMap = new Map<string, PressingDrillRow>();
  const ensurePressDrill = (typeId: number, clay: CanonicalClay): PressingDrillRow => {
    const key = `${typeId}:${clay}`;
    let row = pressingDrillMap.get(key);
    if (!row) {
      const t = typeById.get(typeId);
      row = {
        key,
        typeId,
        label: t?.name || `แบบ #${typeId}`,
        clay,
        pressedPieces: 0,
        openingAdded: 0,
        adjustedNet: 0,
        toGlazing: 0,
        toKilnBreeze: 0,
        liveResting: 0,
        liveReady: 0,
        sqmPressed: 0,
      };
      pressingDrillMap.set(key, row);
    }
    return row;
  };

  for (const s of input.pressingOpeningSources) {
    const clay = normalizeExecutiveClay(s.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    if (!s.piecesPerSqm) missingSqmTypeIds.add(s.typeId);
    const isReady = Boolean(s.readyConfirmed || s.readyConfirmedLater || (s.readyOn && s.readyOn <= nowDay));
    sourceRemaining.set(s.id, { typeId: s.typeId, clay, pieces: s.openingPieces, ready: isReady, rate: s.piecesPerSqm });
    const pos = classifyDate(s.asOf, win);
    const sqm = toSqm(s.openingPieces, s.piecesPerSqm);
    if (pos === 'before') {
      pOpen += s.openingPieces;
      pOpenSqm += sqm;
    } else if (pos === 'in') {
      pRecv += s.openingPieces;
      pOpeningAdded += s.openingPieces;
      pRecvSqm += sqm;
      ensurePressDrill(s.typeId, clay).openingAdded += s.openingPieces;
    }
  }

  // Map entryId -> sourceId so adjustments update sourceRemaining for liveResting/liveReady
  const entrySourceById = new Map<number, number>();
  for (const e of input.pressingEntries) {
    const clay = normalizeExecutiveClay(e.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    if (!e.piecesPerSqm) missingSqmTypeIds.add(e.typeId);
    entrySourceById.set(e.id, e.sourceId);
    const isReady = e.readyOn <= nowDay;
    sourceRemaining.set(e.sourceId, { typeId: e.typeId, clay, pieces: e.pieces, ready: isReady, rate: e.piecesPerSqm });
    const pos = classifyWorkDateOrTimestamp(e.pressedOn, e.recordedAt, win);
    const sqm = toSqm(e.pieces, e.piecesPerSqm);
    if (pos === 'before') {
      pOpen += e.pieces;
      pOpenSqm += sqm;
    } else if (pos === 'in') {
      pRecv += e.pieces;
      pPressedOnly += e.pieces;
      pRecvSqm += sqm;
      pPressedOnlySqm += sqm;
      const drill = ensurePressDrill(e.typeId, clay);
      drill.pressedPieces += e.pieces;
      drill.sqmPressed = round2(drill.sqmPressed + sqm);
    }
  }

  // Post-movement adjustments only (request_id IS NOT NULL) -> zero double-counting!
  for (const adj of input.pressingAdjustments) {
    const clay = normalizeExecutiveClay(adj.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    const delta = adj.correctedPieces - adj.previousPieces; // negative means reduction
    const srcId = entrySourceById.get(adj.entryId);
    if (srcId !== undefined) {
      const src = sourceRemaining.get(srcId);
      if (src) src.pieces += delta;
    }
    const pos = classifyTimestamp(adj.correctedAt, win);
    const sqmDelta = toSqm(delta, adj.piecesPerSqm);
    if (pos === 'before') {
      pOpen += delta;
      pOpenSqm += sqmDelta;
    } else if (pos === 'in') {
      pDeduct += -delta;
      pDeductSqm += -sqmDelta;
      ensurePressDrill(adj.typeId, clay).adjustedNet += delta;
    }
  }

  // Pressing issues & reversals (event-time synchronized between Stage 2 and Stage 3!)
  let gOpen = 0, gRecv = 0, gIssuedGross = 0, gReversed = 0, gFromPressing = 0, gFromBisque = 0, gDeduct = 0, gTrans = 0;
  let gOpenSqm = 0, gRecvSqm = 0, gDeductSqm = 0, gTransSqm = 0;
  let gPressingWaste = 0, gGlazingWaste = 0, gGlazedGood = 0, gGlazedTotal = 0;

  // Track live issue net pieces for waitingConfirmPieces and breezeWaiting
  const issueNetLive = new Map<number, number>();
  let liveGlazingTotalReceivedSqm = 0;
  let liveGlazingTotalDeductedSqm = 0;
  let liveGlazingLoadedToKilnSqm = 0;
  const glazingDrillMap = new Map<string, GlazingDrillRow>();
  const ensureGlazeDrill = (
    orderId: number | null,
    typeId: number | null,
    label: string,
    clay: CanonicalClay,
    colorName: string,
  ): GlazingDrillRow => {
    const idPart = orderId !== null ? `o:${orderId}` : typeId !== null ? `t:${typeId}` : `l:${label}`;
    const key = `${idPart}:${clay}:${colorName || ''}`;
    let row = glazingDrillMap.get(key);
    if (!row) {
      row = {
        key,
        label,
        clay,
        colorName: colorName || 'ไม่ระบุสี',
        receivedPieces: 0,
        glazedGood: 0,
        pressingWaste: 0,
        glazingWaste: 0,
        toKiln: 0,
        closingPieces: 0,
      };
      glazingDrillMap.set(key, row);
    }
    return row;
  };

  for (const line of input.pressingIssueLines) {
    const meta = issueMetaById.get(line.issueId);
    if (!meta) continue;
    const clay = normalizeExecutiveClay(meta.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;

    issueNetLive.set(line.issueId, (issueNetLive.get(line.issueId) ?? 0) + line.pieces);
    const src = sourceRemaining.get(line.sourceId);
    if (src) src.pieces -= line.pieces;

    const pos = classifyTimestamp(meta.issuedAt, win);
    const sqm = toSqm(line.pieces, meta.piecesPerSqm);
    if (pos === 'before') {
      pOpen -= line.pieces;
      pOpenSqm -= sqm;
    } else if (pos === 'in') {
      pTrans += line.pieces;
      pTransSqm += sqm;
      if (meta.destination === 'color') {
        pToGlazing += line.pieces;
        ensurePressDrill(meta.typeId, clay).toGlazing += line.pieces;
      } else {
        pToBreeze += line.pieces;
        if (meta.destination === 'bisque') pToBisque += line.pieces;
        else pToUnglazedKiln += line.pieces;
        ensurePressDrill(meta.typeId, clay).toKilnBreeze += line.pieces;
      }
    }

    if (meta.destination === 'color') {
      const ord = meta.orderId ? orderById.get(meta.orderId) : undefined;
      const drill = ensureGlazeDrill(meta.orderId, meta.typeId, orderLabel(meta.orderId, meta.typeId), clay, ord?.colorName || '');
      if (pos === 'before') {
        gOpen += line.pieces;
        gOpenSqm += sqm;
        drill.closingPieces += line.pieces;
      } else if (pos === 'in') {
        gRecv += line.pieces;
        gIssuedGross += line.pieces;
        gFromPressing += line.pieces;
        gRecvSqm += sqm;
        drill.receivedPieces += line.pieces;
        drill.closingPieces += line.pieces;
      }
    }
  }

  for (const rev of input.pressingReversalLines) {
    const meta = issueMetaById.get(rev.issueId);
    if (!meta) continue;
    const clay = normalizeExecutiveClay(meta.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;

    issueNetLive.set(rev.issueId, (issueNetLive.get(rev.issueId) ?? 0) - rev.pieces);
    const src = sourceRemaining.get(rev.sourceId);
    if (src) src.pieces += rev.pieces;

    const pos = classifyTimestamp(rev.reversedAt, win);
    const sqm = toSqm(rev.pieces, meta.piecesPerSqm);
    if (pos === 'before') {
      pOpen += rev.pieces;
      pOpenSqm += sqm;
    } else if (pos === 'in') {
      pTrans -= rev.pieces;
      pTransSqm -= sqm;
      if (meta.destination === 'color') {
        pToGlazing -= rev.pieces;
        ensurePressDrill(meta.typeId, clay).toGlazing -= rev.pieces;
      } else {
        pToBreeze -= rev.pieces;
        if (meta.destination === 'bisque') pToBisque -= rev.pieces;
        else pToUnglazedKiln -= rev.pieces;
        ensurePressDrill(meta.typeId, clay).toKilnBreeze -= rev.pieces;
      }
    }

    if (meta.destination === 'color') {
      const ord = meta.orderId ? orderById.get(meta.orderId) : undefined;
      const drill = ensureGlazeDrill(meta.orderId, meta.typeId, orderLabel(meta.orderId, meta.typeId), clay, ord?.colorName || '');
      if (pos === 'before') {
        gOpen -= rev.pieces;
        gOpenSqm -= sqm;
        drill.closingPieces -= rev.pieces;
      } else if (pos === 'in') {
        gRecv -= rev.pieces;
        gReversed += rev.pieces;
        gFromPressing -= rev.pieces;
        gRecvSqm -= sqm;
        drill.receivedPieces -= rev.pieces;
        drill.closingPieces -= rev.pieces;
      }
    }
  }

  let pLiveResting = 0, pLiveReady = 0, pLiveSqm = 0;
  for (const src of sourceRemaining.values()) {
    const qty = Math.max(0, src.pieces);
    if (src.ready) {
      pLiveReady += qty;
      ensurePressDrill(src.typeId, src.clay).liveReady += qty;
    } else {
      pLiveResting += qty;
      ensurePressDrill(src.typeId, src.clay).liveResting += qty;
    }
    pLiveSqm += toSqm(qty, src.rate);
  }
  const pClosing = pOpen + pRecv - pDeduct - pTrans;
  const pClosingSqm = pOpenSqm + pRecvSqm - pDeductSqm - pTransSqm;
  const pLive = pLiveResting + pLiveReady;

  // ---------------- STAGE 3: GLAZING ----------------
  const liveGlazedByIssue = new Map<number, number>();
  const liveGlazedByBisque = new Map<number, number>();
  let liveGlazingTotalReceived = 0;
  let liveGlazingTotalDeducted = 0;
  let liveGlazingTotalGlazedGood = 0;
  let waitingConfirmPieces = 0;

  for (const meta of input.pressingIssuesMeta) {
    if (meta.destination !== 'color') continue;
    const clay = normalizeExecutiveClay(meta.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    const net = Math.max(0, issueNetLive.get(meta.id) ?? 0);
    liveGlazingTotalReceived += net;
    liveGlazingTotalReceivedSqm += toSqm(net, meta.piecesPerSqm);
    if (!meta.finishingReady || meta.orderId === null) {
      waitingConfirmPieces += net;
    } else if (meta.finishingConfirmedPieces !== null && meta.finishingConfirmedPieces < net) {
      waitingConfirmPieces += net - meta.finishingConfirmedPieces;
    }
  }

  for (const bo of input.bisqueOutputs ?? []) {
    if (bo.goodPieces <= 0) continue;
    const clay = normalizeExecutiveClay(bo.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    const sqm = toSqm(bo.goodPieces, bo.piecesPerSqm);
    liveGlazingTotalReceived += bo.goodPieces;
    liveGlazingTotalReceivedSqm += sqm;
    const pos = classifyTimestamp(bo.unloadedAt, win);
    const drill = ensureGlazeDrill(bo.orderId, bo.typeId, orderLabel(bo.orderId, bo.typeId), clay, bo.colorName || '');
    if (pos === 'before') {
      gOpen += bo.goodPieces;
      gOpenSqm += sqm;
      drill.closingPieces += bo.goodPieces;
    } else if (pos === 'in') {
      gRecv += bo.goodPieces;
      gIssuedGross += bo.goodPieces;
      gFromBisque += bo.goodPieces;
      gRecvSqm += sqm;
      drill.receivedPieces += bo.goodPieces;
      drill.closingPieces += bo.goodPieces;
    }
  }

  for (const b of input.glazingBatches) {
    const clay = normalizeExecutiveClay(b.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    if (b.issueId !== null) {
      liveGlazedByIssue.set(b.issueId, (liveGlazedByIssue.get(b.issueId) ?? 0) + b.pieces);
    }
    if (b.bisqueOutputId !== null && b.bisqueOutputId !== undefined) {
      liveGlazedByBisque.set(b.bisqueOutputId, (liveGlazedByBisque.get(b.bisqueOutputId) ?? 0) + b.pieces);
    }
    const waste = b.pressingWaste + b.glazingWaste;
    liveGlazingTotalDeducted += waste;
    liveGlazingTotalDeductedSqm += toSqm(waste, b.piecesPerSqm);
    liveGlazingTotalGlazedGood += b.goodPieces;

    const pos = classifyWorkDateOrTimestamp(b.workedOn, b.recordedAt, win);
    const wasteSqm = toSqm(waste, b.piecesPerSqm);
    const drill = ensureGlazeDrill(b.orderId, b.typeId, orderLabel(b.orderId, b.typeId), clay, b.colorName || '');
    if (pos === 'before') {
      gOpen -= waste;
      gOpenSqm -= wasteSqm;
      drill.closingPieces -= waste;
    } else if (pos === 'in') {
      gDeduct += waste;
      gDeductSqm += wasteSqm;
      gPressingWaste += b.pressingWaste;
      gGlazingWaste += b.glazingWaste;
      gGlazedGood += b.goodPieces;
      gGlazedTotal += b.pieces;
      drill.glazedGood += b.goodPieces;
      drill.pressingWaste += b.pressingWaste;
      drill.glazingWaste += b.glazingWaste;
      drill.closingPieces -= waste;
    }
  }

  // ---------------- STAGE 4: KILN (WORKFLOW + LEGACY) ----------------
  let kOpen = 0, kRecv = 0, kDeduct = 0, kTrans = 0, kLive = 0;
  let kOpenSqm = 0, kRecvSqm = 0, kDeductSqm = 0, kTransSqm = 0, kLiveSqm = 0;
  let kFromGlazing = 0, kFromBreeze = 0, kFromBisque = 0, kFromUnglazed = 0, kFromRepair = 0;
  let kBisqueGood = 0, kBisqueWaste = 0, kBisqueUnloadedTotal = 0;
  let liveGlazingLoadedToKiln = 0;
  let liveBreezeLoadedToKiln = 0;
  let liveRepairLoadedToKiln = 0;

  const bisqueByLoadId = new Map<number, { goodPieces: number; wastePieces: number }>();
  for (const bo of input.bisqueOutputs ?? []) {
    const prev = bisqueByLoadId.get(bo.loadId);
    if (prev) {
      prev.goodPieces += bo.goodPieces;
      prev.wastePieces += bo.wastePieces;
    } else {
      bisqueByLoadId.set(bo.loadId, { goodPieces: bo.goodPieces, wastePieces: bo.wastePieces });
    }
  }

  const debitsByReservation = new Map<number, typeof input.kilnDebits>();
  for (const d of input.kilnDebits) {
    const list = debitsByReservation.get(d.reservationId) ?? [];
    list.push(d);
    debitsByReservation.set(d.reservationId, list);
  }

  const kilnNameById = new Map(input.kilnState.kilns.map((k) => [k.id, k.name]));
  const loadMetaById = new Map<
    number,
    { clay: CanonicalClay; label: string; colorName: string; rate: number | null; orderId: number | null; typeId: number | null }
  >();
  const kilnDrillRows: KilnDrillRow[] = [];

  // Stage 5 accumulators initialized here because unloading feeds QC directly
  let qOpen = 0, qRecv = 0, qDeduct = 0, qTrans = 0;
  let qOpenSqm = 0, qRecvSqm = 0, qDeductSqm = 0, qTransSqm = 0;
  let qLiveUnloaded = 0, qLiveDeducted = 0, qLiveTransferred = 0;
  let qLiveUnloadedSqm = 0, qLiveDeductedSqm = 0, qLiveTransferredSqm = 0;
  let qPassedGood = 0, qAPlus = 0, qOtherGrades = 0, qWaste = 0, qUnderfired = 0, qTouchup = 0, qConfirmedTotal = 0;
  let qPassedGoodSqm = 0;
  let qToOrder = 0, qToOrderSqm = 0, qToStock = 0, qToStockSqm = 0;
  let liveRepairGenerated = 0;

  const qcDrillMap = new Map<string, QcDrillRow>();
  const ensureQcDrill = (
    idKey: string,
    label: string,
    clay: CanonicalClay,
    colorName: string,
  ): QcDrillRow => {
    const key = `${idKey}:${clay}:${colorName || ''}`;
    let row = qcDrillMap.get(key);
    if (!row) {
      row = {
        key,
        label,
        clay,
        colorName: colorName || 'ไม่ระบุสี',
        unloadedPieces: 0,
        confirmedPieces: 0,
        passedGood: 0,
        aPlus: 0,
        otherGrades: 0,
        waste: 0,
        underfired: 0,
        touchup: 0,
        toOrder: 0,
        toStock: 0,
        passRatePct: null,
      };
      qcDrillMap.set(key, row);
    }
    return row;
  };

  // Resolve source item metadata for workflow loads (including synthetic repair and bisque Round 1 items)
  const resolveSourceInfo = (
    sourceId: string,
  ): { clay: CanonicalClay | null; label: string; colorName: string; rate: number | null; orderId: number | null; typeId: number | null; isRepair: boolean; isBisque: boolean } => {
    const isBisque = sourceId.startsWith('bisque:');
    const it = itemById.get(sourceId);
    if (it) {
      const orderId = it.orderKey.startsWith('order:') ? Number(it.orderKey.slice(6)) : null;
      const validOrderId = orderId !== null && Number.isFinite(orderId) ? orderId : null;
      const ord = validOrderId !== null ? orderById.get(validOrderId) : undefined;
      const typeId = it.typeId ?? ord?.typeId ?? null;
      return {
        clay: normalizeExecutiveClay(it.clay),
        label: validOrderId !== null && typeId !== null ? orderLabel(validOrderId, typeId) : it.name,
        colorName: it.color || ord?.colorName || '',
        rate: it.rate > 0 ? it.rate : (ord?.piecesPerSqm ?? null),
        orderId: validOrderId,
        typeId,
        isRepair: sourceId.startsWith('repair:'),
        isBisque,
      };
    }
    if (sourceId.startsWith('repair:')) {
      const parts = sourceId.split(':');
      const qcId = Number(parts[1]);
      const qc = input.kilnState.qcs.find((q) => q.id === qcId);
      const loadMeta = qc ? loadMetaById.get(qc.loadId) : undefined;
      if (loadMeta) return { ...loadMeta, isRepair: true, isBisque: false };
    }
    if (sourceId.startsWith('order:') || isBisque) {
      const oid = Number(sourceId.slice(isBisque ? 7 : 6));
      const ord = orderById.get(oid);
      if (ord) {
        return {
          clay: normalizeExecutiveClay(ord.clay),
          label: orderLabel(ord.id, ord.typeId),
          colorName: ord.colorName || '',
          rate: ord.piecesPerSqm,
          orderId: ord.id,
          typeId: ord.typeId,
          isRepair: false,
          isBisque,
        };
      }
    }
    return { clay: null, label: sourceId, colorName: '', rate: null, orderId: null, typeId: null, isRepair: sourceId.startsWith('repair:'), isBisque };
  };

  // Sort rounds chronologically so parent loads resolve before repair loads
  const sortedRounds = [...input.kilnState.rounds].sort((a, b) => parseMs(a.startedAt) - parseMs(b.startedAt));
  for (const round of sortedRounds) {
    const startPos = classifyTimestamp(round.startedAt, win);
    const unloadPos = round.unloadedAt ? classifyTimestamp(round.unloadedAt, win) : 'after';
    let roundMatchedPieces = 0;
    let roundMatchedSqm = 0;

    for (const load of round.loads) {
      const info = resolveSourceInfo(load.sourceId);
      if (!info.clay || !matchesClay(info.clay, clayFilter)) continue;
      loadMetaById.set(load.id, {
        clay: info.clay,
        label: info.label,
        colorName: info.colorName,
        rate: info.rate,
        orderId: info.orderId,
        typeId: info.typeId,
      });

      const sqm = toSqm(load.pieces, info.rate);
      roundMatchedPieces += load.pieces;
      roundMatchedSqm += sqm;

      // Attribute kiln load origin: repair vs bisque vs glazing vs unglazed direct fire
      let glazingPieces = 0;
      let breezePieces = 0;
      let bisquePieces = 0;
      let unglazedPieces = 0;
      let repairPieces = 0;
      if (info.isRepair) {
        repairPieces = load.pieces;
      } else if (info.isBisque) {
        bisquePieces = load.pieces;
        breezePieces = load.pieces;
      } else {
        const debits = debitsByReservation.get(load.reservationId) ?? [];
        const totalDebited = debits.reduce((s, d) => s + d.pieces, 0);
        if (totalDebited > 0) {
          let remaining = load.pieces;
          for (const d of debits) {
            if (remaining <= 0) break;
            const take = Math.min(remaining, d.pieces);
            if (d.batchId !== null) glazingPieces += take;
            else {
              unglazedPieces += take;
              breezePieces += take;
            }
            remaining -= take;
          }
          if (remaining > 0) glazingPieces += remaining;
        } else {
          // Fallback if no debit rows exist
          const ord = info.orderId ? orderById.get(info.orderId) : undefined;
          const t = ord ? typeById.get(ord.typeId) : undefined;
          if (t?.destination === 'kiln') {
            unglazedPieces = load.pieces;
            breezePieces = load.pieces;
          } else {
            glazingPieces = load.pieces;
          }
        }
      }

      liveGlazingLoadedToKiln += glazingPieces;
      liveGlazingLoadedToKilnSqm += toSqm(glazingPieces, info.rate);
      liveBreezeLoadedToKiln += breezePieces;
      liveRepairLoadedToKiln += repairPieces;

      // Stage 3 transfer out when glazing load starts firing
      if (glazingPieces > 0) {
        const gSqm = toSqm(glazingPieces, info.rate);
        const drill = ensureGlazeDrill(info.orderId, info.typeId, info.label, info.clay, info.colorName);
        if (startPos === 'before') {
          gOpen -= glazingPieces;
          gOpenSqm -= gSqm;
          drill.closingPieces -= glazingPieces;
        } else if (startPos === 'in') {
          gTrans += glazingPieces;
          gTransSqm += gSqm;
          drill.toKiln += glazingPieces;
          drill.closingPieces -= glazingPieces;
        }
      }

      // Stage 4 in-kiln balance
      if (startPos === 'before') {
        kOpen += load.pieces;
        kOpenSqm += sqm;
      } else if (startPos === 'in') {
        kRecv += load.pieces;
        kRecvSqm += sqm;
        kFromGlazing += glazingPieces;
        kFromBreeze += breezePieces;
        kFromBisque += bisquePieces;
        kFromUnglazed += unglazedPieces;
        kFromRepair += repairPieces;
      }
      if (round.unloadedAt) {
        if (unloadPos === 'before') {
          kOpen -= load.pieces;
          kOpenSqm -= sqm;
          if (!info.isBisque) {
            qOpen += load.pieces;
            qOpenSqm += sqm;
          }
        } else if (unloadPos === 'in') {
          if (info.isBisque) {
            const bo = bisqueByLoadId.get(load.id);
            const waste = bo ? Math.min(load.pieces, Math.max(0, bo.wastePieces)) : 0;
            const good = load.pieces - waste;
            kDeduct += waste;
            kDeductSqm += toSqm(waste, info.rate);
            kTrans += good;
            kTransSqm += toSqm(good, info.rate);
            kBisqueGood += good;
            kBisqueWaste += waste;
            kBisqueUnloadedTotal += load.pieces;
          } else {
            kTrans += load.pieces;
            kTransSqm += sqm;
            qRecv += load.pieces;
            qRecvSqm += sqm;
            const qcKey = info.orderId !== null ? `o:${info.orderId}` : info.typeId !== null ? `t:${info.typeId}` : `l:${info.label}`;
            ensureQcDrill(qcKey, info.label, info.clay, info.colorName).unloadedPieces += load.pieces;
          }
        }
        if (!info.isBisque) {
          qLiveUnloaded += load.pieces;
          qLiveUnloadedSqm += sqm;
        }
      } else {
        kLive += load.pieces;
        kLiveSqm += sqm;
      }
    }

    if (roundMatchedPieces > 0 && (startPos === 'in' || unloadPos === 'in' || !round.unloadedAt)) {
      kilnDrillRows.push({
        key: `wf:${round.id}`,
        roundId: round.id,
        kilnLabel: `${kilnNameById.get(round.kilnId) ?? `เตา ${round.kilnId}`} / ราง ${round.rail}`,
        startedAt: round.startedAt,
        unloadedAt: round.unloadedAt ?? null,
        pieces: roundMatchedPieces,
        sqm: round2(roundMatchedSqm),
        status: round.unloadedAt ? 'unloaded' : 'firing',
        overall: round.unloadSummary?.overall ?? null,
      });
    }
  }

  // Legacy firing rounds & loads
  const legacyRoundById = new Map(input.legacyFiringRounds.map((r) => [r.id, r]));
  for (const load of input.legacyFiringLoads) {
    const r = legacyRoundById.get(load.roundId);
    if (!r) continue;
    const clay = normalizeExecutiveClay(load.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    const sqm = toSqm(load.pieces, load.piecesPerSqm);
    const startPos = classifyDate(r.startedOn, win);
    const unloadPos = r.finishedOn ? classifyDate(r.finishedOn, win) : 'after';

    if (load.batchId !== null) {
      liveGlazingLoadedToKiln += load.pieces;
      liveGlazingLoadedToKilnSqm += sqm;
      const drill = ensureGlazeDrill(load.orderId, load.typeId, orderLabel(load.orderId, load.typeId), clay, load.colorName || '');
      if (startPos === 'before') {
        gOpen -= load.pieces;
        gOpenSqm -= sqm;
        drill.closingPieces -= load.pieces;
      } else if (startPos === 'in') {
        gTrans += load.pieces;
        gTransSqm += sqm;
        drill.toKiln += load.pieces;
        drill.closingPieces -= load.pieces;
      }
    } else {
      liveBreezeLoadedToKiln += load.pieces;
    }

    if (startPos === 'before') {
      kOpen += load.pieces;
      kOpenSqm += sqm;
    } else if (startPos === 'in') {
      kRecv += load.pieces;
      kRecvSqm += sqm;
      if (load.batchId !== null) kFromGlazing += load.pieces;
      else {
        kFromBreeze += load.pieces;
        kFromUnglazed += load.pieces;
      }
    }
    if (r.finishedOn) {
      if (unloadPos === 'before') {
        kOpen -= load.pieces;
        kOpenSqm -= sqm;
        qOpen += load.pieces;
        qOpenSqm += sqm;
      } else if (unloadPos === 'in') {
        kTrans += load.pieces;
        kTransSqm += sqm;
        qRecv += load.pieces;
        qRecvSqm += sqm;
        ensureQcDrill(`lr:${load.roundId}`, orderLabel(load.orderId, load.typeId), clay, load.colorName || '').unloadedPieces += load.pieces;
      }
      qLiveUnloaded += load.pieces;
      qLiveUnloadedSqm += sqm;
    } else {
      kLive += load.pieces;
      kLiveSqm += sqm;
    }
  }

  // Finalize Stage 3 live balance
  const gClosing = gOpen + gRecv - gDeduct - gTrans;
  const gClosingSqm = gOpenSqm + gRecvSqm - gDeductSqm - gTransSqm;
  let liveWaitingGlaze = 0;
  for (const meta of input.pressingIssuesMeta) {
    if (meta.destination !== 'color') continue;
    const clay = normalizeExecutiveClay(meta.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    const net = Math.max(0, issueNetLive.get(meta.id) ?? 0);
    const glazed = liveGlazedByIssue.get(meta.id) ?? 0;
    liveWaitingGlaze += Math.max(0, net - glazed);
  }
  for (const bo of input.bisqueOutputs ?? []) {
    if (bo.goodPieces <= 0) continue;
    const clay = normalizeExecutiveClay(bo.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    const glazed = liveGlazedByBisque.get(bo.id) ?? 0;
    liveWaitingGlaze += Math.max(0, bo.goodPieces - glazed);
  }
  const liveWaitingKiln = Math.max(0, liveGlazingTotalGlazedGood - liveGlazingLoadedToKiln);
  const gLive = liveGlazingTotalReceived - liveGlazingTotalDeducted - liveGlazingLoadedToKiln;

  // Kiln status counts (1..8)
  const activeFiringKilnIds = new Set(input.kilnState.rounds.filter((r) => !r.unloadedAt).map((r) => r.kilnId));
  const kilnStatus = { idle: 0, firing: 0, paused: 0, disabled: 0 };
  for (const k of input.kilnState.kilns) {
    if (!k.active) kilnStatus.disabled++;
    else if (activeFiringKilnIds.has(k.id)) kilnStatus.firing++;
    else if (k.paused) kilnStatus.paused++;
    else kilnStatus.idle++;
  }

  // Breeze waiting live queue (both Round 1 bisque and unglazed direct fire)
  let liveBreezeIssued = 0;
  for (const meta of input.pressingIssuesMeta) {
    if (meta.destination !== 'kiln' && meta.destination !== 'bisque') continue;
    const clay = normalizeExecutiveClay(meta.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    liveBreezeIssued += Math.max(0, issueNetLive.get(meta.id) ?? 0);
  }
  const breezeWaiting = Math.max(0, liveBreezeIssued - liveBreezeLoadedToKiln);

  // ---------------- STAGE 5: QC & ALLOCATIONS + MESH ----------------
  const defectTotals = new Map<string, number>();
  const qcMetaById = new Map<
    number,
    { clay: CanonicalClay; label: string; colorName: string; rate: number | null; orderId: number | null; typeId: number | null }
  >();
  const legacyQcById = new Map<number, { roundId: number; clay: CanonicalClay; label: string; colorName: string }>();

  // Workflow confirmed QCs (single source of truth: state.qcs using q.at!)
  for (const q of input.kilnState.qcs) {
    const loadMeta = loadMetaById.get(q.loadId);
    if (!loadMeta || !matchesClay(loadMeta.clay, clayFilter)) continue;
    qcMetaById.set(q.id, loadMeta);

    const aPlus = q.counts['A+'] ?? 0;
    const otherGrades = (q.counts['A-'] ?? 0) + (q.counts.B ?? 0);
    const passedGood = aPlus + otherGrades;
    const waste = q.counts.waste ?? 0;
    const underfired = q.counts.underfired ?? 0;
    const touchup = q.counts.touchup ?? 0;
    const nonGood = waste + underfired + touchup;
    const total = passedGood + nonGood;

    liveRepairGenerated += underfired + touchup;
    qLiveDeducted += nonGood;
    qLiveDeductedSqm += toSqm(nonGood, loadMeta.rate);

    const pos = classifyTimestamp(q.at, win);
    const nonGoodSqm = toSqm(nonGood, loadMeta.rate);
    if (pos === 'before') {
      qOpen -= nonGood;
      qOpenSqm -= nonGoodSqm;
    } else if (pos === 'in') {
      qDeduct += nonGood;
      qDeductSqm += nonGoodSqm;
      qPassedGood += passedGood;
      qPassedGoodSqm += toSqm(passedGood, loadMeta.rate);
      qAPlus += aPlus;
      qOtherGrades += otherGrades;
      qWaste += waste;
      qUnderfired += underfired;
      qTouchup += touchup;
      qConfirmedTotal += total;
      const qcKey = loadMeta.orderId !== null ? `o:${loadMeta.orderId}` : loadMeta.typeId !== null ? `t:${loadMeta.typeId}` : `l:${loadMeta.label}`;
      const drill = ensureQcDrill(qcKey, loadMeta.label, loadMeta.clay, loadMeta.colorName);
      drill.confirmedPieces += total;
      drill.passedGood += passedGood;
      drill.aPlus += aPlus;
      drill.otherGrades += otherGrades;
      drill.waste += waste;
      drill.underfired += underfired;
      drill.touchup += touchup;
      for (const def of q.defects ?? []) {
        if (def.pieces > 0) defectTotals.set(def.name, (defectTotals.get(def.name) ?? 0) + def.pieces);
      }
    }
  }

  // Legacy firing_qc
  for (const lq of input.legacyFiringQcs) {
    const clay = normalizeExecutiveClay(lq.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    legacyQcById.set(lq.id, { roundId: lq.roundId, clay, label: lq.label, colorName: lq.colorName || '' });
    qLiveDeducted += lq.wastePieces;
    qLiveDeductedSqm += toSqm(lq.wastePieces, lq.piecesPerSqm);

    const pos = classifyWorkDateOrTimestamp(lq.sortedOn, lq.recordedAt, win);
    const wasteSqm = toSqm(lq.wastePieces, lq.piecesPerSqm);
    if (pos === 'before') {
      qOpen -= lq.wastePieces;
      qOpenSqm -= wasteSqm;
    } else if (pos === 'in') {
      qDeduct += lq.wastePieces;
      qDeductSqm += wasteSqm;
      qPassedGood += lq.goodPieces;
      qPassedGoodSqm += toSqm(lq.goodPieces, lq.piecesPerSqm);
      qOtherGrades += lq.goodPieces;
      qWaste += lq.wastePieces;
      qConfirmedTotal += lq.goodPieces + lq.wastePieces;
      const drill = ensureQcDrill(`lr:${lq.roundId}`, lq.label, clay, lq.colorName || '');
      drill.confirmedPieces += lq.goodPieces + lq.wastePieces;
      drill.passedGood += lq.goodPieces;
      drill.otherGrades += lq.goodPieces;
      drill.waste += lq.wastePieces;
    }
  }

  // Draft QC pieces (informational only, never deducted)
  let draftPieces = 0;
  for (const doc of input.kilnState.qcDocuments ?? []) {
    for (const entry of doc.entries ?? []) {
      if (entry.status !== 'draft') continue;
      for (const line of entry.lines ?? []) {
        const lm = loadMetaById.get(line.loadId);
        if (!lm || !matchesClay(lm.clay, clayFilter)) continue;
        draftPieces +=
          (line.counts['A+'] ?? 0) +
          (line.counts.waste ?? 0) +
          (line.counts.underfired ?? 0) +
          (line.counts.touchup ?? 0);
      }
    }
  }

  // ---------------- STAGE 6: FINISHED STOCK ACCUMULATORS ----------------
  let fOpen = 0, fRecv = 0, fFromQc = 0, fOpeningAdded = 0, fAdjustNet = 0, fDispatched = 0, fLive = 0;
  let fOpenSqm = 0, fRecvSqm = 0, fAdjustNetSqm = 0, fDispatchedSqm = 0, fLiveSqm = 0;
  const finDrillMap = new Map<string, FinishedStockDrillRow>();
  const ensureFinDrill = (
    typeId: number | null,
    label: string,
    clay: CanonicalClay,
    colorName: string,
    grade: string,
  ): FinishedStockDrillRow => {
    const idPart = typeId !== null ? `t:${typeId}` : `l:${label}`;
    const key = `${idPart}:${clay}:${colorName || ''}:${grade || '-'}`;
    let row = finDrillMap.get(key);
    if (!row) {
      row = {
        key,
        label,
        clay,
        colorName: colorName || 'ไม่ระบุสี',
        grade: grade || '-',
        opening: 0,
        received: 0,
        adjustNet: 0,
        dispatched: 0,
        closing: 0,
        liveBalance: 0,
      };
      finDrillMap.set(key, row);
    }
    return row;
  };

  // Track order allocations for openOrders & meshWaiting
  const allocatedByOrderLive = new Map<number, number>();
  const meshCompletedByOrderLive = new Map<number, number>();

  // Workflow allocations
  for (const alloc of input.kilnState.allocations) {
    const qm = qcMetaById.get(alloc.qcId);
    if (!qm || !matchesClay(qm.clay, clayFilter)) continue;
    const sqm = toSqm(alloc.pieces, qm.rate);
    qLiveTransferred += alloc.pieces;
    qLiveTransferredSqm += sqm;

    if (alloc.destination === 'order' && qm.orderId !== null) {
      allocatedByOrderLive.set(qm.orderId, (allocatedByOrderLive.get(qm.orderId) ?? 0) + alloc.pieces);
    }

    const pos = classifyTimestamp(alloc.at, win);
    if (pos === 'before') {
      qOpen -= alloc.pieces;
      qOpenSqm -= sqm;
    } else if (pos === 'in') {
      qTrans += alloc.pieces;
      qTransSqm += sqm;
      const qcKey = qm.orderId !== null ? `o:${qm.orderId}` : qm.typeId !== null ? `t:${qm.typeId}` : `l:${qm.label}`;
      const drill = ensureQcDrill(qcKey, qm.label, qm.clay, qm.colorName);
      if (alloc.destination === 'order') {
        qToOrder += alloc.pieces;
        qToOrderSqm += sqm;
        drill.toOrder += alloc.pieces;
      } else {
        qToStock += alloc.pieces;
        qToStockSqm += sqm;
        drill.toStock += alloc.pieces;
      }
    }

    if (alloc.destination === 'stock') {
      fLive += alloc.pieces;
      fLiveSqm += sqm;
      const fDrill = ensureFinDrill(qm.typeId, qm.label, qm.clay, qm.colorName, alloc.grade);
      fDrill.liveBalance += alloc.pieces;
      if (pos === 'before') {
        fOpen += alloc.pieces;
        fOpenSqm += sqm;
        fDrill.opening += alloc.pieces;
        fDrill.closing += alloc.pieces;
      } else if (pos === 'in') {
        fRecv += alloc.pieces;
        fFromQc += alloc.pieces;
        fRecvSqm += sqm;
        fDrill.received += alloc.pieces;
        fDrill.closing += alloc.pieces;
      }
    }
  }

  // Legacy order allocations
  for (const la of input.legacyFiringQcAllocations) {
    const clay = normalizeExecutiveClay(la.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    const sqm = toSqm(la.pieces, la.piecesPerSqm);
    qLiveTransferred += la.pieces;
    qLiveTransferredSqm += sqm;
    allocatedByOrderLive.set(la.orderId, (allocatedByOrderLive.get(la.orderId) ?? 0) + la.pieces);

    const pos = classifyTimestamp(la.recordedAt, win);
    if (pos === 'before') {
      qOpen -= la.pieces;
      qOpenSqm -= sqm;
    } else if (pos === 'in') {
      qTrans += la.pieces;
      qTransSqm += sqm;
      qToOrder += la.pieces;
      qToOrderSqm += sqm;
      const lqInfo = legacyQcById.get(la.qcId);
      if (lqInfo) {
        ensureQcDrill(`lr:${lqInfo.roundId}`, lqInfo.label, lqInfo.clay, lqInfo.colorName).toOrder += la.pieces;
      }
    }
  }

  // Legacy finished stock receipts
  for (const lr of input.legacyFinishedStockReceipts) {
    const clay = normalizeExecutiveClay(lr.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    const sqm = toSqm(lr.pieces, lr.piecesPerSqm);
    qLiveTransferred += lr.pieces;
    qLiveTransferredSqm += sqm;
    fLive += lr.pieces;
    fLiveSqm += sqm;
    const fDrill = ensureFinDrill(lr.typeId, lr.label, clay, lr.colorName || '', 'เดิม');
    fDrill.liveBalance += lr.pieces;

    const pos = classifyTimestamp(lr.recordedAt, win);
    if (pos === 'before') {
      qOpen -= lr.pieces;
      qOpenSqm -= sqm;
      fOpen += lr.pieces;
      fOpenSqm += sqm;
      fDrill.opening += lr.pieces;
      fDrill.closing += lr.pieces;
    } else if (pos === 'in') {
      qTrans += lr.pieces;
      qTransSqm += sqm;
      qToStock += lr.pieces;
      qToStockSqm += sqm;
      fRecv += lr.pieces;
      fFromQc += lr.pieces;
      fRecvSqm += sqm;
      fDrill.received += lr.pieces;
      fDrill.closing += lr.pieces;
      const lqInfo = legacyQcById.get(lr.qcId);
      if (lqInfo) {
        ensureQcDrill(`lr:${lqInfo.roundId}`, lqInfo.label, lqInfo.clay, lqInfo.colorName).toStock += lr.pieces;
      }
    }
  }

  // Finished stock movements (opening / out / adjust)
  for (const fm of input.finishedStockMovements) {
    const clay = normalizeExecutiveClay(fm.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    const sqm = toSqm(fm.piecesDelta, fm.piecesPerSqm);
    fLive += fm.piecesDelta;
    fLiveSqm += sqm;
    const fDrill = ensureFinDrill(fm.typeId, fm.label, clay, fm.colorName || '', fm.grade || '-');
    fDrill.liveBalance += fm.piecesDelta;

    const pos = classifyTimestamp(fm.occurredAt, win);
    if (pos === 'before') {
      fOpen += fm.piecesDelta;
      fOpenSqm += sqm;
      fDrill.opening += fm.piecesDelta;
      fDrill.closing += fm.piecesDelta;
    } else if (pos === 'in') {
      if (fm.movementType === 'opening') {
        fRecv += fm.piecesDelta;
        fOpeningAdded += fm.piecesDelta;
        fRecvSqm += sqm;
        fDrill.received += fm.piecesDelta;
      } else if (fm.movementType === 'out') {
        const outAbs = Math.abs(fm.piecesDelta);
        fDispatched += outAbs;
        fDispatchedSqm += Math.abs(sqm);
        fDrill.dispatched += outAbs;
      } else {
        fAdjustNet += fm.piecesDelta;
        fAdjustNetSqm += sqm;
        fDrill.adjustNet += fm.piecesDelta;
      }
      fDrill.closing += fm.piecesDelta;
    }
  }

  // Mesh entries
  let meshCompletedInWindow = 0;
  for (const me of input.meshEntries) {
    const clay = normalizeExecutiveClay(me.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    meshCompletedByOrderLive.set(me.orderId, (meshCompletedByOrderLive.get(me.orderId) ?? 0) + me.pieces);
    if (classifyTimestamp(me.recordedAt, win) === 'in') {
      meshCompletedInWindow += me.pieces;
    }
  }

  let meshWaitingTotal = 0;
  const openOrders: OpenOrderItem[] = [];
  for (const ord of input.pressingOrders) {
    if (ord.purpose !== 'customer' || !ord.customerPieces) continue;
    const clay = normalizeExecutiveClay(ord.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    const allocated = allocatedByOrderLive.get(ord.id) ?? 0;
    const meshDone = meshCompletedByOrderLive.get(ord.id) ?? 0;
    const meshWaiting = ord.requiresMesh ? Math.max(0, allocated - meshDone) : 0;
    meshWaitingTotal += meshWaiting;
    const readyPieces = ord.requiresMesh ? meshDone : allocated;
    const missingPieces = Math.max(0, ord.customerPieces - readyPieces);
    if (missingPieces > 0) {
      openOrders.push({
        orderId: ord.id,
        reference: ord.customerReference || `#${ord.id}`,
        productLabel: orderLabel(ord.id, ord.typeId),
        clay,
        colorName: ord.colorName || '-',
        customerPieces: ord.customerPieces,
        readyPieces,
        missingPieces,
        requiresMesh: ord.requiresMesh,
        meshWaitingPieces: meshWaiting,
      });
    }
  }
  openOrders.sort((a, b) => b.missingPieces - a.missingPieces);

  const repairWaiting = Math.max(0, liveRepairGenerated - liveRepairLoadedToKiln);
  const kClosing = kOpen + kRecv - kDeduct - kTrans;
  const kClosingSqm = kOpenSqm + kRecvSqm - kDeductSqm - kTransSqm;
  const qClosing = qOpen + qRecv - qDeduct - qTrans;
  const qClosingSqm = qOpenSqm + qRecvSqm - qDeductSqm - qTransSqm;
  const qLive = qLiveUnloaded - qLiveDeducted - qLiveTransferred;
  const qLiveSqm = qLiveUnloadedSqm - qLiveDeductedSqm - qLiveTransferredSqm;
  const qPassRatePct = qConfirmedTotal > 0 ? Math.round((qPassedGood / qConfirmedTotal) * 1000) / 10 : null;

  const fDeduct = -fAdjustNet;
  const fDeductSqm = -fAdjustNetSqm;
  const fClosing = fOpen + fRecv - fDeduct - fDispatched;
  const fClosingSqm = fOpenSqm + fRecvSqm - fDeductSqm - fDispatchedSqm;

  // Finalize QC drilldown pass rates
  const qcDrillRows = [...qcDrillMap.values()].map((r) => ({
    ...r,
    passRatePct: r.confirmedPieces > 0 ? Math.round((r.passedGood / r.confirmedPieces) * 1000) / 10 : null,
  }));

  const totalDefectPieces = [...defectTotals.values()].reduce((a, b) => a + b, 0);
  const topDefects: DefectSummaryItem[] = [...defectTotals.entries()]
    .map(([name, pieces]) => ({
      name,
      pieces,
      sharePct: totalDefectPieces > 0 ? Math.round((pieces / totalDefectPieces) * 1000) / 10 : null,
    }))
    .sort((a, b) => b.pieces - a.pieces)
    .slice(0, 5);

  const wasteSummary: WasteSummaryItem[] = [
    {
      stageKey: 'pressing_in_glazing',
      label: 'เสียจากงานปั๊ม (พบตอนชุบ)',
      pieces: gPressingWaste,
      basePieces: gGlazedTotal,
      ratePct: gGlazedTotal > 0 ? Math.round((gPressingWaste / gGlazedTotal) * 1000) / 10 : null,
    },
    {
      stageKey: 'bisque_waste',
      label: 'เสียเผาบรีส (รอบ 1)',
      pieces: kBisqueWaste,
      basePieces: kBisqueUnloadedTotal,
      ratePct: kBisqueUnloadedTotal > 0 ? Math.round((kBisqueWaste / kBisqueUnloadedTotal) * 1000) / 10 : null,
    },
    {
      stageKey: 'glazing',
      label: 'เสียจากงานชุบเคลือบ',
      pieces: gGlazingWaste,
      basePieces: gGlazedTotal,
      ratePct: gGlazedTotal > 0 ? Math.round((gGlazingWaste / gGlazedTotal) * 1000) / 10 : null,
    },
    {
      stageKey: 'qc_waste',
      label: 'เสียเตา (หลังเผา QC)',
      pieces: qWaste,
      basePieces: qConfirmedTotal,
      ratePct: qConfirmedTotal > 0 ? Math.round((qWaste / qConfirmedTotal) * 1000) / 10 : null,
    },
    {
      stageKey: 'qc_repair',
      label: 'ส่งซ่อม/เผาซ้ำ (ไม่สุก + แต้ม)',
      pieces: qUnderfired + qTouchup,
      basePieces: qConfirmedTotal,
      ratePct: qConfirmedTotal > 0 ? Math.round(((qUnderfired + qTouchup) / qConfirmedTotal) * 1000) / 10 : null,
    },
  ];

  return {
    missingSqmItems: missingSqmTypeIds.size,
    pressing: {
      opening: pOpen,
      received: pRecv,
      deducted: pDeduct,
      transferred: pTrans,
      closing: pClosing,
      liveBalance: pLive,
      sqm: {
        opening: round2(pOpenSqm),
        received: round2(pRecvSqm),
        deducted: round2(pDeductSqm),
        transferred: round2(pTransSqm),
        closing: round2(pClosingSqm),
        liveBalance: round2(pLiveSqm),
      },
      pressedOnlySqm: round2(pPressedOnlySqm),
      breakdown: {
        pressedOnly: pPressedOnly,
        openingAdded: pOpeningAdded,
        toGlazing: pToGlazing,
        toKilnBreeze: pToBreeze,
        toBisque: pToBisque,
        toUnglazedKiln: pToUnglazedKiln,
        liveResting: pLiveResting,
        liveReady: pLiveReady,
      },
      drilldown: [...pressingDrillMap.values()].sort((a, b) => b.pressedPieces - a.pressedPieces || b.liveReady - a.liveReady),
    },
    glazing: {
      opening: gOpen,
      received: gRecv,
      deducted: gDeduct,
      transferred: gTrans,
      closing: gClosing,
      liveBalance: gLive,
      sqm: {
        opening: round2(gOpenSqm),
        received: round2(gRecvSqm),
        deducted: round2(gDeductSqm),
        transferred: round2(gTransSqm),
        closing: round2(gClosingSqm),
        liveBalance: round2(liveGlazingTotalReceivedSqm - liveGlazingTotalDeductedSqm - liveGlazingLoadedToKilnSqm),
      },
      breakdown: {
        issuedGross: gIssuedGross,
        reversed: gReversed,
        fromPressing: gFromPressing,
        fromBisque: gFromBisque,
        pressingWaste: gPressingWaste,
        glazingWaste: gGlazingWaste,
        glazedGood: gGlazedGood,
        waitingGlaze: liveWaitingGlaze,
        waitingKiln: liveWaitingKiln,
        waitingConfirmPieces,
      },
      drilldown: [...glazingDrillMap.values()].sort((a, b) => b.receivedPieces - a.receivedPieces || b.glazedGood - a.glazedGood),
    },
    kiln: {
      opening: kOpen,
      received: kRecv,
      deducted: kDeduct,
      transferred: kTrans,
      closing: kClosing,
      liveBalance: kLive,
      sqm: {
        opening: round2(kOpenSqm),
        received: round2(kRecvSqm),
        deducted: round2(kDeductSqm),
        transferred: round2(kTransSqm),
        closing: round2(kClosingSqm),
        liveBalance: round2(kLiveSqm),
      },
      breakdown: {
        fromGlazing: kFromGlazing,
        fromBreeze: kFromBreeze,
        fromBisque: kFromBisque,
        fromUnglazed: kFromUnglazed,
        fromRepair: kFromRepair,
        bisqueGood: kBisqueGood,
        bisqueWaste: kBisqueWaste,
        breezeWaiting,
        repairWaiting,
        kilnStatus,
      },
      drilldown: kilnDrillRows.sort((a, b) => parseMs(b.startedAt) - parseMs(a.startedAt)),
    },
    qc: {
      opening: qOpen,
      received: qRecv,
      deducted: qDeduct,
      transferred: qTrans,
      closing: qClosing,
      liveBalance: qLive,
      sqm: {
        opening: round2(qOpenSqm),
        received: round2(qRecvSqm),
        deducted: round2(qDeductSqm),
        transferred: round2(qTransSqm),
        closing: round2(qClosingSqm),
        liveBalance: round2(qLiveSqm),
      },
      passedGoodSqm: round2(qPassedGoodSqm),
      toOrderSqm: round2(qToOrderSqm),
      breakdown: {
        passedGood: qPassedGood,
        aPlus: qAPlus,
        otherGrades: qOtherGrades,
        waste: qWaste,
        underfired: qUnderfired,
        touchup: qTouchup,
        toOrder: qToOrder,
        toStock: qToStock,
        draftPieces,
        passRatePct: qPassRatePct,
        meshCompleted: meshCompletedInWindow,
        meshWaiting: meshWaitingTotal,
      },
      drilldown: qcDrillRows.sort((a, b) => b.confirmedPieces - a.confirmedPieces || b.unloadedPieces - a.unloadedPieces),
    },
    finishedStock: {
      opening: fOpen,
      received: fRecv,
      deducted: fDeduct,
      transferred: fDispatched,
      closing: fClosing,
      liveBalance: fLive,
      sqm: {
        opening: round2(fOpenSqm),
        received: round2(fRecvSqm),
        deducted: round2(fDeductSqm),
        transferred: round2(fDispatchedSqm),
        closing: round2(fClosingSqm),
        liveBalance: round2(fLiveSqm),
      },
      dispatchedSqm: round2(fDispatchedSqm),
      breakdown: {
        fromQc: fFromQc,
        opening: fOpeningAdded,
        adjustNet: fAdjustNet,
        dispatched: fDispatched,
      },
      drilldown: [...finDrillMap.values()].sort((a, b) => b.liveBalance - a.liveBalance || b.dispatched - a.dispatched),
    },
    alerts: {
      wasteSummary,
      topDefects,
      openOrders,
    },
  };
}

function computeGeneralStockSummary(input: ExecutiveOverviewInput, win: PeriodWindow) {
  const catNameById = new Map(input.stockCategories.map((c) => [c.id, c.name]));
  const itemById = new Map(input.stockItems.map((i) => [i.id, i]));

  const catSummaryMap = new Map<number, GeneralStockCategorySummary>();
  for (const cat of input.stockCategories) {
    if (!cat.active) continue;
    catSummaryMap.set(cat.id, {
      id: cat.id,
      code: cat.code,
      name: cat.name,
      activeItems: 0,
      lowStockCount: 0,
      outOfStockCount: 0,
      inEvents: 0,
      outEvents: 0,
      adjustEvents: 0,
    });
  }

  const lowStockItems: GeneralStockLowItem[] = [];
  for (const item of input.stockItems) {
    if (!item.active) continue;
    const cs = catSummaryMap.get(item.categoryId);
    if (cs) cs.activeItems++;
    const isOut = item.quantity <= 0;
    const isLow = !isOut && item.minQuantity > 0 && item.quantity <= item.minQuantity;
    if (isOut) {
      if (cs) cs.outOfStockCount++;
      lowStockItems.push({
        id: item.id,
        code: item.code,
        name: item.name,
        categoryName: catNameById.get(item.categoryId) ?? '-',
        unit: item.unit,
        quantity: round3(item.quantity),
        minQuantity: round3(item.minQuantity),
        status: 'out',
      });
    } else if (isLow) {
      if (cs) cs.lowStockCount++;
      lowStockItems.push({
        id: item.id,
        code: item.code,
        name: item.name,
        categoryName: catNameById.get(item.categoryId) ?? '-',
        unit: item.unit,
        quantity: round3(item.quantity),
        minQuantity: round3(item.minQuantity),
        status: 'low',
      });
    }
  }

  const moveByItem = new Map<number, GeneralStockTopMovement>();
  for (const m of input.stockMovements) {
    if (classifyTimestamp(m.occurredAt, win) !== 'in') continue;
    const cs = catSummaryMap.get(m.categoryId);
    if (cs) {
      if (m.movementType === 'in') cs.inEvents++;
      else if (m.movementType === 'out') cs.outEvents++;
      else cs.adjustEvents++;
    }
    const item = itemById.get(m.itemId);
    if (!item) continue;
    let agg = moveByItem.get(item.id);
    if (!agg) {
      agg = {
        itemId: item.id,
        code: item.code,
        name: item.name,
        categoryName: catNameById.get(item.categoryId) ?? '-',
        unit: item.unit,
        inQuantity: 0,
        outQuantity: 0,
        eventCount: 0,
        currentQuantity: round3(item.quantity),
      };
      moveByItem.set(item.id, agg);
    }
    if (m.movementType === 'in') agg.inQuantity = round3(agg.inQuantity + Math.abs(m.quantityDelta));
    else if (m.movementType === 'out') agg.outQuantity = round3(agg.outQuantity + Math.abs(m.quantityDelta));
    agg.eventCount++;
  }

  lowStockItems.sort((a, b) => (a.status === b.status ? a.quantity - b.quantity : a.status === 'out' ? -1 : 1));
  const topMovements = [...moveByItem.values()]
    .sort((a, b) => b.eventCount - a.eventCount || b.outQuantity - a.outQuantity)
    .slice(0, 10);

  return {
    categories: [...catSummaryMap.values()],
    lowStockItems: lowStockItems.slice(0, 15),
    topMovements,
  };
}

const THAI_SHORT_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'] as const;
const CANONICAL_CLAYS: CanonicalClay[] = ['แดง', 'ขาว', 'ศิลาแลง', 'สี'];
const CLAY_LABELS: Record<CanonicalClay, string> = {
  แดง: 'ดินแดง',
  ขาว: 'ดินขาว',
  ศิลาแลง: 'ศิลาแลง',
  สี: 'ดินสี',
};

function computeChartsPayload(
  input: ExecutiveOverviewInput,
  win: PeriodWindow,
  clayFilter: ExecutiveClayFilter,
  qcBreakdown: { passedGood: number; waste: number; underfired: number; touchup: number; passRatePct: number | null },
): ExecutiveChartsPayload {
  const fromStart = bangkokDayStart(win.fromDay);
  const toStart = bangkokDayStart(win.toDay);
  const daySpan = Math.max(1, Math.round((toStart - fromStart) / (24 * 60 * 60 * 1000)) + 1);
  const granularity: 'hour' | 'day' | 'month' =
    win.fromDay === win.toDay ? 'hour' : daySpan <= 45 ? 'day' : 'month';

  const trend: TrendBucket[] = [];
  const bucketMap = new Map<string, TrendBucket>();

  if (granularity === 'hour') {
    for (let h = 0; h < 24; h++) {
      const key = String(h).padStart(2, '0');
      const bucket: TrendBucket = {
        key,
        label: `${key}:00`,
        rawClayKg: 0,
        rawClayIssuedKg: 0,
        milledOutputKg: 0,
        milledToPressingKg: 0,
        pressedPieces: 0,
        qcPassedPieces: 0,
        deliveredPieces: 0,
      };
      trend.push(bucket);
      bucketMap.set(key, bucket);
    }
  } else if (granularity === 'day') {
    const [y0, m0, d0] = win.fromDay.split('-').map(Number);
    for (let i = 0; i < daySpan; i++) {
      const dt = new Date(Date.UTC(y0, m0 - 1, d0 + i));
      const y = dt.getUTCFullYear();
      const m = dt.getUTCMonth() + 1;
      const d = dt.getUTCDate();
      const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const bucket: TrendBucket = {
        key,
        label: `${d} ${THAI_SHORT_MONTHS[m - 1]}`,
        rawClayKg: 0,
        rawClayIssuedKg: 0,
        milledOutputKg: 0,
        milledToPressingKg: 0,
        pressedPieces: 0,
        qcPassedPieces: 0,
        deliveredPieces: 0,
      };
      trend.push(bucket);
      bucketMap.set(key, bucket);
    }
  } else {
    const [y0, m0] = win.fromDay.split('-').map(Number);
    const [y1, m1] = win.toDay.split('-').map(Number);
    const startIdx = y0 * 12 + (m0 - 1);
    const endIdx = y1 * 12 + (m1 - 1);
    for (let idx = startIdx; idx <= endIdx; idx++) {
      const y = Math.floor(idx / 12);
      const m = (idx % 12) + 1;
      const key = `${y}-${String(m).padStart(2, '0')}`;
      const bucket: TrendBucket = {
        key,
        label: `${THAI_SHORT_MONTHS[m - 1]}${y0 !== y1 ? ` ${String(y).slice(-2)}` : ''}`,
        rawClayKg: 0,
        rawClayIssuedKg: 0,
        milledOutputKg: 0,
        milledToPressingKg: 0,
        pressedPieces: 0,
        qcPassedPieces: 0,
        deliveredPieces: 0,
      };
      trend.push(bucket);
      bucketMap.set(key, bucket);
    }
  }

  const bucketForTimestamp = (iso: string): TrendBucket | undefined => {
    const ms = parseMs(iso);
    if (!Number.isFinite(ms)) return undefined;
    const parts = bangkokDateParts(ms);
    if (granularity === 'hour') return bucketMap.get(String(parts.hour).padStart(2, '0'));
    if (granularity === 'day') return bucketMap.get(parts.dayStr);
    return bucketMap.get(parts.dayStr.slice(0, 7));
  };

  const bucketForWorkDay = (workDay: string, recordedAt: string): TrendBucket | undefined => {
    if (granularity === 'hour') {
      const rec = bucketForTimestamp(recordedAt);
      return rec ?? bucketMap.get('08');
    }
    if (granularity === 'day') return bucketMap.get(workDay);
    return bucketMap.get(workDay.slice(0, 7));
  };

  // Maps for clay & kiln lookup
  const clayByTypeId = new Map<number, CanonicalClay>();
  for (const ct of input.clayTypes) {
    const mapped = normalizeExecutiveClay(ct.code) ?? normalizeExecutiveClay(ct.name);
    if (mapped) clayByTypeId.set(ct.id, mapped);
  }
  const orderById = new Map(input.pressingOrders.map((o) => [o.id, o]));
  const itemById = new Map(input.kilnState.items.map((it) => [it.id, it]));

  const clayPressedTotals = new Map<CanonicalClay, number>(CANONICAL_CLAYS.map((c) => [c, 0]));
  const clayRawTotalsG = new Map<CanonicalClay, number>(CANONICAL_CLAYS.map((c) => [c, 0]));

  // 1. Raw clay receipts & issues to mill
  for (const doc of input.rawClayDocuments) {
    if (doc.status !== 'confirmed') continue;
    if (doc.kind !== 'receipt' && doc.kind !== 'issue') continue;
    const clay = clayByTypeId.get(Number(doc.data.clayTypeId)) ?? null;
    if (!clay) continue;
    const occurredAt = String(doc.data.occurredAt || '');
    if (classifyTimestamp(occurredAt, win) !== 'in') continue;
    if (doc.kind === 'receipt') {
      const grams = kg(doc.data.netKg);
      clayRawTotalsG.set(clay, (clayRawTotalsG.get(clay) ?? 0) + grams);
      if (!matchesClay(clay, clayFilter)) continue;
      const b = bucketForTimestamp(occurredAt);
      if (b) b.rawClayKg = round3(b.rawClayKg + grams / 1000);
    } else {
      if (!matchesClay(clay, clayFilter)) continue;
      const grams = kg(doc.data.quantityKg);
      const b = bucketForTimestamp(occurredAt);
      if (b) b.rawClayIssuedKg = round3(b.rawClayIssuedKg + grams / 1000);
    }
  }

  // 1b. Milling batches & milled issues to pressing
  for (const doc of input.millingDocuments ?? []) {
    if (doc.status !== 'confirmed') continue;
    if (doc.kind !== 'batch' && doc.kind !== 'issue') continue;
    const clay = clayByTypeId.get(Number(doc.data.clayTypeId)) ?? null;
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    const occurredAt = String(doc.data.occurredAt || '');
    if (classifyTimestamp(occurredAt, win) !== 'in') continue;
    const b = bucketForTimestamp(occurredAt);
    if (!b) continue;
    if (doc.kind === 'batch') {
      b.milledOutputKg = round3(b.milledOutputKg + kg(doc.data.outputKg) / 1000);
    } else {
      b.milledToPressingKg = round3(b.milledToPressingKg + kg(doc.data.quantityKg) / 1000);
    }
  }

  // 2. Pressing entries
  for (const e of input.pressingEntries) {
    const clay = normalizeExecutiveClay(e.clay);
    if (!clay) continue;
    if (classifyWorkDateOrTimestamp(e.pressedOn, e.recordedAt, win) !== 'in') continue;
    clayPressedTotals.set(clay, (clayPressedTotals.get(clay) ?? 0) + e.pieces);
    if (!matchesClay(clay, clayFilter)) continue;
    const b = bucketForWorkDay(e.pressedOn, e.recordedAt);
    if (b) b.pressedPieces += e.pieces;
  }

  // 3. Workflow QCs & allocations
  const loadClayById = new Map<number, CanonicalClay>();
  const resolveLoadClay = (sourceId: string): CanonicalClay | null => {
    const it = itemById.get(sourceId);
    if (it) return normalizeExecutiveClay(it.clay);
    if (sourceId.startsWith('order:')) {
      const ord = orderById.get(Number(sourceId.slice(6)));
      if (ord) return normalizeExecutiveClay(ord.clay);
    }
    if (sourceId.startsWith('repair:')) {
      const qcId = Number(sourceId.split(':')[1]);
      const qc = input.kilnState.qcs.find((q) => q.id === qcId);
      if (qc) return loadClayById.get(qc.loadId) ?? null;
    }
    return null;
  };
  for (const round of [...input.kilnState.rounds].sort((a, b) => parseMs(a.startedAt) - parseMs(b.startedAt))) {
    for (const load of round.loads) {
      const c = resolveLoadClay(load.sourceId);
      if (c) loadClayById.set(load.id, c);
    }
  }

  const qcClayById = new Map<number, CanonicalClay>();
  for (const q of input.kilnState.qcs) {
    const clay = loadClayById.get(q.loadId) ?? null;
    if (!clay) continue;
    qcClayById.set(q.id, clay);
    if (!matchesClay(clay, clayFilter)) continue;
    if (classifyTimestamp(q.at, win) !== 'in') continue;
    const passed = (q.counts['A+'] ?? 0) + (q.counts['A-'] ?? 0) + (q.counts.B ?? 0);
    const b = bucketForTimestamp(q.at);
    if (b) b.qcPassedPieces += passed;
  }
  for (const lq of input.legacyFiringQcs) {
    const clay = normalizeExecutiveClay(lq.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    if (classifyWorkDateOrTimestamp(lq.sortedOn, lq.recordedAt, win) !== 'in') continue;
    const b = bucketForWorkDay(lq.sortedOn, lq.recordedAt);
    if (b) b.qcPassedPieces += lq.goodPieces;
  }

  // 4. Deliveries (order allocations + finished stock out movements)
  for (const alloc of input.kilnState.allocations) {
    if (alloc.destination !== 'order') continue;
    const clay = qcClayById.get(alloc.qcId) ?? null;
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    if (classifyTimestamp(alloc.at, win) !== 'in') continue;
    const b = bucketForTimestamp(alloc.at);
    if (b) b.deliveredPieces += alloc.pieces;
  }
  for (const la of input.legacyFiringQcAllocations) {
    const clay = normalizeExecutiveClay(la.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    if (classifyTimestamp(la.recordedAt, win) !== 'in') continue;
    const b = bucketForTimestamp(la.recordedAt);
    if (b) b.deliveredPieces += la.pieces;
  }
  for (const fm of input.finishedStockMovements) {
    if (fm.movementType !== 'out') continue;
    const clay = normalizeExecutiveClay(fm.clay);
    if (!clay || !matchesClay(clay, clayFilter)) continue;
    if (classifyTimestamp(fm.occurredAt, win) !== 'in') continue;
    const b = bucketForTimestamp(fm.occurredAt);
    if (b) b.deliveredPieces += Math.abs(fm.piecesDelta);
  }

  // QC Quality Donut
  const qcTotal = qcBreakdown.passedGood + qcBreakdown.waste + qcBreakdown.underfired + qcBreakdown.touchup;
  const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
  const qcSlices: DonutSlice[] = [
    { key: 'passedGood', label: 'ผ่านคัดดี (A+/อื่น)', value: qcBreakdown.passedGood, pct: pct(qcBreakdown.passedGood, qcTotal) },
    { key: 'waste', label: 'เสียเตา', value: qcBreakdown.waste, pct: pct(qcBreakdown.waste, qcTotal) },
    { key: 'underfired', label: 'ไม่สุก (เผาซ้ำ)', value: qcBreakdown.underfired, pct: pct(qcBreakdown.underfired, qcTotal) },
    { key: 'touchup', label: 'แต้มซ่อม', value: qcBreakdown.touchup, pct: pct(qcBreakdown.touchup, qcTotal) },
  ];

  // Clay Mix Donut (always across ALL clays so users can click any slice to filter!)
  const totalPressedAll = [...clayPressedTotals.values()].reduce((a, b) => a + b, 0);
  const usePressed = totalPressedAll > 0;
  const basis: 'pressed' | 'rawClay' = usePressed ? 'pressed' : 'rawClay';
  const rawTotalKg = round3([...clayRawTotalsG.values()].reduce((a, b) => a + b, 0) / 1000);
  const clayTotal = usePressed ? totalPressedAll : rawTotalKg;
  const claySlices: DonutSlice[] = CANONICAL_CLAYS.map((c) => {
    const val = usePressed ? (clayPressedTotals.get(c) ?? 0) : round3((clayRawTotalsG.get(c) ?? 0) / 1000);
    return {
      key: c,
      label: CLAY_LABELS[c],
      value: val,
      pct: pct(val, clayTotal),
    };
  });

  return {
    granularity,
    trend,
    qcQuality: {
      total: qcTotal,
      passRatePct: qcBreakdown.passRatePct,
      slices: qcSlices,
    },
    clayMix: {
      basis,
      total: clayTotal,
      slices: claySlices,
    },
  };
}

export function computeExecutiveOverview(
  input: ExecutiveOverviewInput,
  range: ResolvedTimeRange,
  clayFilter: ExecutiveClayFilter,
  now: Date = new Date(),
): ExecutiveOverviewResponse {
  const nowMs = now.getTime();
  const nowDay = bangkokDateParts(nowMs).dayStr;

  const currWin: PeriodWindow = {
    fromMs: range.fromMs,
    toMs: range.toMs,
    fromDay: range.fromDay,
    toDay: range.toDay,
    timeMode: range.timeMode,
  };
  const prevWin: PeriodWindow = {
    fromMs: range.previousFromMs,
    toMs: range.previousToMs,
    fromDay: range.previousFromDay,
    toDay: range.previousToDay,
    timeMode: range.timeMode,
  };

function computeShippingWindow(
  input: ExecutiveOverviewInput,
  win: PeriodWindow,
  clayFilter: ExecutiveClayFilter,
  receivedReadyInWindow: number,
) {
  const allItems = input.shippingItems ?? [];
  const linkedMovementIds = new Set<number>();
  for (const item of allItems) {
    if (item.finishedStockMovementId != null) {
      linkedMovementIds.add(item.finishedStockMovementId);
    }
  }

  const clayMatches = (rawClay: string | null) => {
    if (clayFilter === 'all') return true;
    return matchesClay(normalizeExecutiveClay(rawClay), clayFilter);
  };

  // Compute live ready-to-ship balance across customer orders (matching clay filter)
  const orderById = new Map(input.pressingOrders.map((o) => [o.id, o]));
  const readyByOrder = new Map<number, number>();
  const readyBeforeWin = new Map<number, number>();
  const readyUpToWin = new Map<number, number>();

  const addOrderReady = (orderId: number, pieces: number, ts: string) => {
    const order = orderById.get(orderId);
    if (!order || order.purpose !== 'customer' || !clayMatches(order.clay)) return;
    if (order.requiresMesh) return; // Mesh orders become ready only via meshEntries
    const ms = parseMs(ts);
    readyByOrder.set(orderId, (readyByOrder.get(orderId) ?? 0) + pieces);
    if (Number.isFinite(ms) && ms < win.fromMs) readyBeforeWin.set(orderId, (readyBeforeWin.get(orderId) ?? 0) + pieces);
    if (Number.isFinite(ms) && ms <= win.toMs) readyUpToWin.set(orderId, (readyUpToWin.get(orderId) ?? 0) + pieces);
  };

  const loadOrderIdById = new Map<number, number>();
  for (const round of input.kilnState.rounds ?? []) {
    for (const load of round.loads ?? []) {
      const match = (load.sourceId ?? '').match(/^order:(\d+)$/);
      if (match) loadOrderIdById.set(load.id, Number(match[1]));
    }
  }
  const qcOrderIdById = new Map<number, number>();
  for (const qc of input.kilnState.qcs ?? []) {
    const orderId = loadOrderIdById.get(qc.loadId);
    if (orderId) qcOrderIdById.set(qc.id, orderId);
  }

  for (const alloc of input.kilnState.allocations ?? []) {
    if (alloc.destination !== 'order') continue;
    const orderId = qcOrderIdById.get(alloc.qcId);
    if (!orderId) continue;
    addOrderReady(orderId, Number(alloc.pieces ?? 0), alloc.at ?? '');
  }
  for (const alloc of input.legacyFiringQcAllocations) {
    addOrderReady(alloc.orderId, alloc.pieces, alloc.recordedAt);
  }
  for (const mesh of input.meshEntries) {
    const order = orderById.get(mesh.orderId);
    if (!order || order.purpose !== 'customer' || !order.requiresMesh || !clayMatches(order.clay)) continue;
    const ms = parseMs(mesh.recordedAt);
    readyByOrder.set(mesh.orderId, (readyByOrder.get(mesh.orderId) ?? 0) + mesh.pieces);
    if (Number.isFinite(ms) && ms < win.fromMs) readyBeforeWin.set(mesh.orderId, (readyBeforeWin.get(mesh.orderId) ?? 0) + mesh.pieces);
    if (Number.isFinite(ms) && ms <= win.toMs) readyUpToWin.set(mesh.orderId, (readyUpToWin.get(mesh.orderId) ?? 0) + mesh.pieces);
  }

  let orderShippedAll = 0;
  let orderShippedBeforeWin = 0;
  let orderShippedUpToWin = 0;

  let dispatchedPieces = 0;
  let dispatchedBoxes = 0;
  let dispatchedSqm = 0;
  let fromOrderPieces = 0;
  let fromStockPieces = 0;
  let manualPieces = 0;

  const transferAgg = new Map<number, ShippingDrillRow>();

  for (const item of allItems) {
    if (!clayMatches(item.clay)) continue;
    const ms = parseMs(item.dispatchedAt);
    if (item.sourceKind === 'order' && item.orderId != null) {
      orderShippedAll += item.pieces;
      if (Number.isFinite(ms) && ms < win.fromMs) orderShippedBeforeWin += item.pieces;
      if (Number.isFinite(ms) && ms <= win.toMs) orderShippedUpToWin += item.pieces;
    }
    if (Number.isFinite(ms) && ms >= win.fromMs && ms <= win.toMs) {
      dispatchedPieces += item.pieces;
      dispatchedBoxes += item.boxes;
      if (item.piecesPerSqm && item.piecesPerSqm > 0) {
        dispatchedSqm += item.pieces / item.piecesPerSqm;
      }
      if (item.sourceKind === 'order') fromOrderPieces += item.pieces;
      else if (item.sourceKind === 'finished_stock') fromStockPieces += item.pieces;
      else manualPieces += item.pieces;

      const existing = transferAgg.get(item.transferId);
      if (existing) {
        existing.lineCount += 1;
        existing.boxes += item.boxes;
        existing.pieces += item.pieces;
      } else {
        transferAgg.set(item.transferId, {
          transferId: item.transferId,
          transferNo: item.transferNo,
          status: item.status,
          destinationName: item.destinationName,
          carrierName: item.carrierName,
          dispatchedAt: item.dispatchedAt,
          lineCount: 1,
          boxes: item.boxes,
          pieces: item.pieces,
          shippingCost: item.shippingCost,
        });
      }
    }
  }

  let directStockOutPieces = 0;
  for (const mov of input.finishedStockMovements) {
    if (mov.movementType !== 'out') continue;
    if (linkedMovementIds.has(mov.id)) continue;
    if (!clayMatches(mov.clay)) continue;
    const ms = parseMs(mov.occurredAt);
    if (Number.isFinite(ms) && ms >= win.fromMs && ms <= win.toMs) {
      directStockOutPieces += Math.abs(mov.piecesDelta);
    }
  }

  const totalReadyAll = [...readyByOrder.values()].reduce((s, v) => s + v, 0);
  const totalReadyBefore = [...readyBeforeWin.values()].reduce((s, v) => s + v, 0);
  const totalReadyUpTo = [...readyUpToWin.values()].reduce((s, v) => s + v, 0);

  const drilldown = [...transferAgg.values()].sort((a, b) => (b.dispatchedAt || '').localeCompare(a.dispatchedAt || '') || b.transferId - a.transferId);
  const receivedDocs = drilldown.filter((d) => d.status === 'received').length;
  const pendingReceiveDocs = drilldown.filter((d) => d.status === 'dispatched').length;
  const shippingCostTotal = round2(drilldown.reduce((sum, d) => sum + (d.shippingCost ?? 0), 0));

  return {
    opening: Math.max(0, totalReadyBefore - orderShippedBeforeWin),
    received: Math.max(0, totalReadyUpTo - totalReadyBefore) + fromStockPieces + manualPieces,
    deducted: 0,
    transferred: dispatchedPieces,
    closing: Math.max(0, totalReadyUpTo - orderShippedUpToWin),
    liveBalance: Math.max(0, totalReadyAll - orderShippedAll),
    sqm: {
      opening: 0,
      received: 0,
      deducted: 0,
      transferred: round2(dispatchedSqm),
      closing: 0,
      liveBalance: 0,
    },
    breakdown: {
      transferDocs: drilldown.length,
      receivedDocs,
      pendingReceiveDocs,
      totalBoxes: dispatchedBoxes,
      fromOrderPieces,
      fromStockPieces,
      manualPieces,
      directStockOutPieces,
      shippingCostTotal,
    },
    drilldown,
  };
}

  const currRaw = computeRawClayWindow(input, currWin, clayFilter, nowMs);
  const prevRaw = computeRawClayWindow(input, prevWin, clayFilter, nowMs);

  const currMilling = computeMillingWindow(input, currWin, clayFilter);
  const prevMilling = computeMillingWindow(input, prevWin, clayFilter);

  const currTiles = computeTileStagesWindow(input, currWin, clayFilter, nowDay);
  const prevTiles = computeTileStagesWindow(input, prevWin, clayFilter, nowDay);

  const currShip = computeShippingWindow(input, currWin, clayFilter, currTiles.qc.breakdown.toOrder);
  const prevShip = computeShippingWindow(input, prevWin, clayFilter, prevTiles.qc.breakdown.toOrder);

  const generalStock = computeGeneralStockSummary(input, currWin);
  const charts = computeChartsPayload(input, currWin, clayFilter, currTiles.qc.breakdown);

  const deliveredCurr = currTiles.qc.breakdown.toOrder + currTiles.finishedStock.transferred;
  const deliveredPrev = prevTiles.qc.breakdown.toOrder + prevTiles.finishedStock.transferred;
  const deliveredSqm = round2(currTiles.qc.toOrderSqm + currTiles.finishedStock.dispatchedSqm);

  return {
    meta: {
      experimental: true,
      version: '1.1',
      notice: EXPERIMENTAL_NOTICE,
      generatedAt: formatBangkokIso(nowMs),
      clay: clayFilter,
      missingSqmItems: currTiles.missingSqmItems,
      range: {
        preset: range.preset,
        from: range.from,
        to: range.to,
        previousFrom: range.previousFrom,
        previousTo: range.previousTo,
        timeMode: range.timeMode,
        intradayFallbackStages: range.intradayFallbackStages,
      },
    },
    kpis: {
      rawClayReceivedKg: {
        value: currRaw.received,
        prev: prevRaw.received,
        deltaPct: computeDeltaPct(currRaw.received, prevRaw.received),
      },
      pressedPieces: {
        value: currTiles.pressing.breakdown.pressedOnly,
        sqm: currTiles.pressing.pressedOnlySqm,
        prev: prevTiles.pressing.breakdown.pressedOnly,
        deltaPct: computeDeltaPct(currTiles.pressing.breakdown.pressedOnly, prevTiles.pressing.breakdown.pressedOnly),
      },
      qcPassedGood: {
        value: currTiles.qc.breakdown.passedGood,
        aPlus: currTiles.qc.breakdown.aPlus,
        sqm: currTiles.qc.passedGoodSqm,
        passRatePct: currTiles.qc.breakdown.passRatePct,
        prev: prevTiles.qc.breakdown.passedGood,
        deltaPct: computeDeltaPct(currTiles.qc.breakdown.passedGood, prevTiles.qc.breakdown.passedGood),
      },
      finishedDelivered: {
        value: deliveredCurr,
        orderAllocated: currTiles.qc.breakdown.toOrder,
        stockDispatched: currTiles.finishedStock.transferred,
        shippingDispatched: currShip.transferred,
        shippingBoxes: currShip.breakdown.totalBoxes,
        directStockOut: currShip.breakdown.directStockOutPieces,
        sqm: deliveredSqm,
        prev: deliveredPrev,
        deltaPct: computeDeltaPct(deliveredCurr, deliveredPrev),
      },
    },
    charts,
    stages: {
      rawClay: {
        unit: 'kg',
        opening: currRaw.opening,
        received: currRaw.received,
        deducted: currRaw.deducted,
        transferred: currRaw.transferred,
        closing: currRaw.closing,
        liveBalance: currRaw.liveBalance,
        sqm: null,
        comparison: {
          receivedPrev: prevRaw.received,
          receivedDeltaPct: computeDeltaPct(currRaw.received, prevRaw.received),
          transferredPrev: prevRaw.transferred,
          transferredDeltaPct: computeDeltaPct(currRaw.transferred, prevRaw.transferred),
        },
        breakdown: currRaw.breakdown,
      },
      milling: {
        unit: 'kg',
        opening: currMilling.opening,
        received: currMilling.received,
        deducted: currMilling.deducted,
        transferred: currMilling.transferred,
        closing: currMilling.closing,
        liveBalance: currMilling.liveBalance,
        sqm: null,
        comparison: {
          receivedPrev: prevMilling.received,
          receivedDeltaPct: computeDeltaPct(currMilling.received, prevMilling.received),
          transferredPrev: prevMilling.transferred,
          transferredDeltaPct: computeDeltaPct(currMilling.transferred, prevMilling.transferred),
        },
        breakdown: currMilling.breakdown,
        gapNote: 'เบิกดินโม่ไปปั๊มเป็น กก. — เริ่มนับเป็นแผ่นที่งานปั๊ม (ไม่แปลง กก. ↔ แผ่นอัตโนมัติ)',
      },
      pressing: {
        unit: 'pieces',
        opening: currTiles.pressing.opening,
        received: currTiles.pressing.received,
        deducted: currTiles.pressing.deducted,
        transferred: currTiles.pressing.transferred,
        closing: currTiles.pressing.closing,
        liveBalance: currTiles.pressing.liveBalance,
        sqm: currTiles.pressing.sqm,
        comparison: {
          receivedPrev: prevTiles.pressing.received,
          receivedDeltaPct: computeDeltaPct(currTiles.pressing.received, prevTiles.pressing.received),
          transferredPrev: prevTiles.pressing.transferred,
          transferredDeltaPct: computeDeltaPct(currTiles.pressing.transferred, prevTiles.pressing.transferred),
        },
        breakdown: currTiles.pressing.breakdown,
      },
      glazing: {
        unit: 'pieces',
        opening: currTiles.glazing.opening,
        received: currTiles.glazing.received,
        deducted: currTiles.glazing.deducted,
        transferred: currTiles.glazing.transferred,
        closing: currTiles.glazing.closing,
        liveBalance: currTiles.glazing.liveBalance,
        sqm: currTiles.glazing.sqm,
        comparison: {
          receivedPrev: prevTiles.glazing.received,
          receivedDeltaPct: computeDeltaPct(currTiles.glazing.received, prevTiles.glazing.received),
          transferredPrev: prevTiles.glazing.transferred,
          transferredDeltaPct: computeDeltaPct(currTiles.glazing.transferred, prevTiles.glazing.transferred),
        },
        breakdown: currTiles.glazing.breakdown,
      },
      kiln: {
        unit: 'pieces',
        opening: currTiles.kiln.opening,
        received: currTiles.kiln.received,
        deducted: currTiles.kiln.deducted,
        transferred: currTiles.kiln.transferred,
        closing: currTiles.kiln.closing,
        liveBalance: currTiles.kiln.liveBalance,
        sqm: currTiles.kiln.sqm,
        comparison: {
          receivedPrev: prevTiles.kiln.received,
          receivedDeltaPct: computeDeltaPct(currTiles.kiln.received, prevTiles.kiln.received),
          transferredPrev: prevTiles.kiln.transferred,
          transferredDeltaPct: computeDeltaPct(currTiles.kiln.transferred, prevTiles.kiln.transferred),
        },
        breakdown: currTiles.kiln.breakdown,
      },
      qc: {
        unit: 'pieces',
        opening: currTiles.qc.opening,
        received: currTiles.qc.received,
        deducted: currTiles.qc.deducted,
        transferred: currTiles.qc.transferred,
        closing: currTiles.qc.closing,
        liveBalance: currTiles.qc.liveBalance,
        sqm: currTiles.qc.sqm,
        comparison: {
          receivedPrev: prevTiles.qc.received,
          receivedDeltaPct: computeDeltaPct(currTiles.qc.received, prevTiles.qc.received),
          transferredPrev: prevTiles.qc.transferred,
          transferredDeltaPct: computeDeltaPct(currTiles.qc.transferred, prevTiles.qc.transferred),
        },
        breakdown: currTiles.qc.breakdown,
      },
      finishedStock: {
        unit: 'pieces',
        opening: currTiles.finishedStock.opening,
        received: currTiles.finishedStock.received,
        deducted: currTiles.finishedStock.deducted,
        transferred: currTiles.finishedStock.transferred,
        closing: currTiles.finishedStock.closing,
        liveBalance: currTiles.finishedStock.liveBalance,
        sqm: currTiles.finishedStock.sqm,
        comparison: {
          receivedPrev: prevTiles.finishedStock.received,
          receivedDeltaPct: computeDeltaPct(currTiles.finishedStock.received, prevTiles.finishedStock.received),
          transferredPrev: prevTiles.finishedStock.transferred,
          transferredDeltaPct: computeDeltaPct(currTiles.finishedStock.transferred, prevTiles.finishedStock.transferred),
        },
        breakdown: currTiles.finishedStock.breakdown,
      },
      shipping: {
        unit: 'pieces',
        opening: currShip.opening,
        received: currShip.received,
        deducted: currShip.deducted,
        transferred: currShip.transferred,
        closing: currShip.closing,
        liveBalance: currShip.liveBalance,
        sqm: currShip.sqm,
        comparison: {
          receivedPrev: prevShip.received,
          receivedDeltaPct: computeDeltaPct(currShip.received, prevShip.received),
          transferredPrev: prevShip.transferred,
          transferredDeltaPct: computeDeltaPct(currShip.transferred, prevShip.transferred),
        },
        breakdown: currShip.breakdown,
      },
    },
    drilldowns: {
      rawClay: currRaw.drilldown,
      milling: currMilling.drilldown,
      pressing: currTiles.pressing.drilldown,
      glazing: currTiles.glazing.drilldown,
      kiln: currTiles.kiln.drilldown,
      qc: currTiles.qc.drilldown,
      finishedStock: currTiles.finishedStock.drilldown,
      shipping: currShip.drilldown,
    },
    alerts: currTiles.alerts,
    generalStock,
  };
}
