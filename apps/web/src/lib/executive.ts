export type ExecutivePreset = "today" | "week" | "month" | "quarter" | "year" | "custom";
export type CanonicalClay = "แดง" | "ขาว" | "ศิลาแลง" | "สี";
export type ExecutiveClayFilter = "all" | CanonicalClay;
export type StageKey = "rawClay" | "milling" | "pressing" | "glazing" | "kiln" | "qc" | "finishedStock" | "shipping";

export interface Clock24hValue {
  date: string;
  hour: string;
  minute: string;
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
  unit: "kg" | "pieces";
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
  status: "firing" | "unloaded";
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
  status: "dispatched" | "received";
  destinationName: string;
  carrierName: string | null;
  dispatchedAt: string;
  lineCount: number;
  boxes: number;
  pieces: number;
  shippingCost: number | null;
}

export interface WasteSummaryItem {
  stageKey: "pressing_in_glazing" | "bisque_waste" | "glazing" | "qc_waste" | "qc_repair";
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
  status: "out" | "low";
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

export interface TrendBucket {
  key: string;
  label: string;
  rawClayKg: number;
  rawClayIssuedKg?: number;
  milledOutputKg?: number;
  milledToPressingKg?: number;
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
  granularity: "hour" | "day" | "month";
  trend: TrendBucket[];
  qcQuality: {
    total: number;
    passRatePct: number | null;
    slices: DonutSlice[];
  };
  clayMix: {
    basis: "pressed" | "rawClay";
    total: number;
    slices: DonutSlice[];
  };
}

export interface ExecutiveOverviewResponse {
  meta: {
    experimental: true;
    version: "1.1";
    notice: string;
    generatedAt: string;
    clay: ExecutiveClayFilter;
    missingSqmItems: number;
    range: {
      preset: ExecutivePreset;
      from: string;
      to: string;
      previousFrom: string;
      previousTo: string;
      timeMode: "full-day" | "intraday";
      intradayFallbackStages: ("pressing" | "glazing")[];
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
      shippingDispatched?: number;
      shippingBoxes?: number;
      directStockOut?: number;
      sqm: number;
      prev: number;
      deltaPct: number | null;
    };
  };
  charts: ExecutiveChartsPayload;
  stages: {
    rawClay: StageMetric<{ adjustmentNetKg: number; receiptDocs: number; issueDocs: number }>;
    milling?: StageMetric<{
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
      toBisque?: number;
      toUnglazedKiln?: number;
      liveResting: number;
      liveReady: number;
    }>;
    glazing: StageMetric<{
      issuedGross: number;
      reversed: number;
      fromPressing?: number;
      fromBisque?: number;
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
      fromBisque?: number;
      fromUnglazed?: number;
      fromRepair: number;
      bisqueGood?: number;
      bisqueWaste?: number;
      breezeWaiting: number;
      repairWaiting: number;
      kilnStatus: { idle: number; firing: number; paused: number; disabled: number };
    }>;
    qc: StageMetric<{ passedGood: number; aPlus: number; otherGrades: number; waste: number; underfired: number; touchup: number; toOrder: number; toStock: number; draftPieces: number; passRatePct: number | null; meshCompleted: number; meshWaiting: number }>;
    finishedStock: StageMetric<{ fromQc: number; opening: number; adjustNet: number; dispatched: number }>;
    shipping?: StageMetric<{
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
    milling?: MillingDrilldown;
    pressing: PressingDrillRow[];
    glazing: GlazingDrillRow[];
    kiln: KilnDrillRow[];
    qc: QcDrillRow[];
    finishedStock: FinishedStockDrillRow[];
    shipping?: ShippingDrillRow[];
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

export const EXECUTIVE_PRESETS: { key: ExecutivePreset; label: string }[] = [
  { key: "today", label: "วันนี้" },
  { key: "week", label: "สัปดาห์นี้" },
  { key: "month", label: "เดือนนี้" },
  { key: "quarter", label: "ไตรมาสนี้" },
  { key: "year", label: "ปีนี้" },
  { key: "custom", label: "กำหนดเอง" },
];

export const EXECUTIVE_CLAYS: { key: ExecutiveClayFilter; label: string }[] = [
  { key: "all", label: "ทุกประเภทดิน" },
  { key: "แดง", label: "ดินแดง" },
  { key: "ขาว", label: "ดินขาว" },
  { key: "ศิลาแลง", label: "ศิลาแลง" },
  { key: "สี", label: "ดินสี" },
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseYmd(dateStr: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateStr.split("-").map(Number);
  return { year: y, month: m, day: d };
}

function formatYmd(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function addDays(dateStr: string, delta: number): string {
  const { year, month, day } = parseYmd(dateStr);
  const dt = new Date(Date.UTC(year, month - 1, day + delta));
  return formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function todayBangkokYmd(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(now);
}

export function buildPresetRange(
  preset: Exclude<ExecutivePreset, "custom">,
  anchorDate: string,
): { from: string; to: string } {
  const { year, month, day } = parseYmd(anchorDate);
  if (preset === "today") {
    return {
      from: `${anchorDate}T00:00:00+07:00`,
      to: `${anchorDate}T23:59:59.999+07:00`,
    };
  }
  if (preset === "week") {
    const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const daysSinceMon = dow === 0 ? 6 : dow - 1;
    const mon = addDays(anchorDate, -daysSinceMon);
    const sun = addDays(mon, 6);
    return {
      from: `${mon}T00:00:00+07:00`,
      to: `${sun}T23:59:59.999+07:00`,
    };
  }
  if (preset === "month") {
    const start = formatYmd(year, month, 1);
    const end = formatYmd(year, month, daysInMonth(year, month));
    return {
      from: `${start}T00:00:00+07:00`,
      to: `${end}T23:59:59.999+07:00`,
    };
  }
  if (preset === "quarter") {
    const q = Math.floor((month - 1) / 3);
    const startMonth = q * 3 + 1;
    const endMonth = startMonth + 2;
    const start = formatYmd(year, startMonth, 1);
    const end = formatYmd(year, endMonth, daysInMonth(year, endMonth));
    return {
      from: `${start}T00:00:00+07:00`,
      to: `${end}T23:59:59.999+07:00`,
    };
  }
  return {
    from: `${year}-01-01T00:00:00+07:00`,
    to: `${year}-12-31T23:59:59.999+07:00`,
  };
}

export function shiftPresetAnchor(
  preset: Exclude<ExecutivePreset, "custom">,
  anchorDate: string,
  direction: -1 | 1,
): string {
  if (preset === "today") return addDays(anchorDate, direction);
  if (preset === "week") return addDays(anchorDate, direction * 7);
  const { year, month } = parseYmd(anchorDate);
  if (preset === "month") {
    const totalMonths = year * 12 + (month - 1) + direction;
    const nextYear = Math.floor(totalMonths / 12);
    const nextMonth = (totalMonths % 12) + 1;
    return formatYmd(nextYear, nextMonth, 1);
  }
  if (preset === "quarter") {
    const q = Math.floor((month - 1) / 3);
    const totalQuarters = year * 4 + q + direction;
    const nextYear = Math.floor(totalQuarters / 4);
    const nextMonth = (totalQuarters % 4) * 3 + 1;
    return formatYmd(nextYear, nextMonth, 1);
  }
  return formatYmd(year + direction, 1, 1);
}

export function buildCustomRange(
  fromParts: Clock24hValue,
  toParts: Clock24hValue,
): { from: string; to: string } {
  return {
    from: `${fromParts.date}T${fromParts.hour}:${fromParts.minute}:00+07:00`,
    to: `${toParts.date}T${toParts.hour}:${toParts.minute}:59.999+07:00`,
  };
}

const thDateTime24Formatter = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const thNumberFormatter = new Intl.NumberFormat("th-TH", {
  maximumFractionDigits: 2,
});

const thKgFormatter = new Intl.NumberFormat("th-TH", {
  maximumFractionDigits: 3,
});

const thTime24Formatter = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatExecutiveDateTime24h(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return thDateTime24Formatter.format(new Date(ms));
}

export function formatExecutiveTime24h(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return thTime24Formatter.format(new Date(ms));
}

export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return "0";
  return thNumberFormatter.format(n);
}

export function formatKgWithTon(kg: number): { primary: string; secondary: string | null } {
  const safe = Number.isFinite(kg) ? kg : 0;
  const primary = `${thKgFormatter.format(safe)} กก.`;
  if (Math.abs(safe) >= 1000) {
    const tons = Math.round((safe / 1000) * 100) / 100;
    return { primary, secondary: `${thNumberFormatter.format(tons)} ตัน` };
  }
  return { primary, secondary: null };
}

export function formatPiecesAndSqm(
  pieces: number,
  sqm: number | null | undefined,
): { primary: string; secondary: string | null } {
  const safe = Number.isFinite(pieces) ? pieces : 0;
  const primary = `${thNumberFormatter.format(safe)} แผ่น`;
  if (sqm && Number.isFinite(sqm) && Math.abs(sqm) > 0) {
    return { primary, secondary: `${thNumberFormatter.format(sqm)} ตร.ม.` };
  }
  return { primary, secondary: null };
}

export function formatDeltaBadge(
  deltaPct: number | null,
): { label: string; direction: "up" | "down" | "flat" | "new" } {
  if (deltaPct === null) return { label: "ใหม่", direction: "new" };
  if (deltaPct > 0) return { label: `+${deltaPct.toFixed(1)}%`, direction: "up" };
  if (deltaPct < 0) return { label: `${deltaPct.toFixed(1)}%`, direction: "down" };
  return { label: "0.0%", direction: "flat" };
}

function escapeCsvCell(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "number") return Number.isFinite(raw) ? String(raw) : "";
  let text = String(raw);
  // Neutralize spreadsheet formula prefixes on user-supplied text cells
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

function csvRow(cells: (string | number | null | undefined)[]): string {
  return cells.map(escapeCsvCell).join(",");
}

export function buildExecutiveCsv(data: ExecutiveOverviewResponse): string {
  const lines: string[] = [];
  lines.push(csvRow(["รายงานภาพรวมผู้บริหาร LThai (รุ่นทดลอง 1.1)"]));
  lines.push(csvRow(["หมายเหตุ", data.meta.notice]));
  lines.push(csvRow(["ช่วงเวลาที่เลือก (24 ชม.)", `${formatExecutiveDateTime24h(data.meta.range.from)} - ${formatExecutiveDateTime24h(data.meta.range.to)}`]));
  lines.push(csvRow(["ช่วงเปรียบเทียบก่อนหน้า", `${formatExecutiveDateTime24h(data.meta.range.previousFrom)} - ${formatExecutiveDateTime24h(data.meta.range.previousTo)}`]));
  lines.push(csvRow(["ตัวกรองประเภทดิน", data.meta.clay === "all" ? "ทุกประเภทดิน" : data.meta.clay]));
  lines.push(csvRow(["เวลาที่สร้างรายงาน", formatExecutiveDateTime24h(data.meta.generatedAt)]));
  lines.push("");

  lines.push(csvRow(["สรุปตัวชี้วัดหลัก (KPI)", "ค่าช่วงนี้", "หน่วย/รายละเอียด", "ช่วงก่อนหน้า", "เปลี่ยนแปลง (%)"]));
  lines.push(csvRow(["รับวัตถุดิบดิน", data.kpis.rawClayReceivedKg.value, "กก.", data.kpis.rawClayReceivedKg.prev, data.kpis.rawClayReceivedKg.deltaPct ?? "ใหม่"]));
  lines.push(csvRow(["ปั๊มได้ (ยอดผลิตจริง)", data.kpis.pressedPieces.value, `แผ่น (${data.kpis.pressedPieces.sqm} ตร.ม.)`, data.kpis.pressedPieces.prev, data.kpis.pressedPieces.deltaPct ?? "ใหม่"]));
  lines.push(csvRow(["ผ่าน QC คัดดี", data.kpis.qcPassedGood.value, `แผ่น (A+: ${data.kpis.qcPassedGood.aPlus}, อัตราผ่าน: ${data.kpis.qcPassedGood.passRatePct ?? "-"}%)`, data.kpis.qcPassedGood.prev, data.kpis.qcPassedGood.deltaPct ?? "ใหม่"]));
  lines.push(csvRow(["ยอดส่งมอบรวม", data.kpis.finishedDelivered.value, `แผ่น (ออเดอร์ ${data.kpis.finishedDelivered.orderAllocated} + เบิกสต็อก ${data.kpis.finishedDelivered.stockDispatched})`, data.kpis.finishedDelivered.prev, data.kpis.finishedDelivered.deltaPct ?? "ใหม่"]));
  lines.push("");

  lines.push(csvRow(["สายพานบัญชีปริมาณ 8 ขั้นตอน", "หน่วย", "ยกมาต้นช่วง", "ได้มา/รับเข้า", "หักเสีย/ปรับยอด", "ส่งต่อขั้นถัดไป", "คงเหลือปลายช่วง", "คงค้างปัจจุบัน", "ได้มาเทียบช่วงก่อน (%)"]));
  const stageRows: [string, StageMetric | undefined][] = [
    ["1. วัตถุดิบดิน", data.stages.rawClay],
    ["2. งานโม่ดิน & ดินโม่แล้ว", data.stages.milling],
    ["3. งานปั๊ม & สต็อกดินปั๊ม", data.stages.pressing],
    ["4. งานชุบเคลือบ", data.stages.glazing],
    ["5. งานเตาเผา", data.stages.kiln],
    ["6. ตรวจสอบคุณภาพ (QC)", data.stages.qc],
    ["7. สต็อกสินค้าสำเร็จ", data.stages.finishedStock],
    ["8. งานจัดส่ง", data.stages.shipping],
  ];
  for (const [label, st] of stageRows) {
    if (!st) continue;
    lines.push(csvRow([
      label,
      st.unit === "kg" ? "กก." : "แผ่น",
      st.opening,
      st.received,
      st.deducted,
      st.transferred,
      st.closing,
      st.liveBalance,
      st.comparison.receivedDeltaPct ?? "ใหม่",
    ]));
  }
  lines.push("");

  if (data.drilldowns.rawClay.length > 0) {
    lines.push(csvRow(["รายละเอียดวัตถุดิบดิน", "ประเภทดิน", "ผู้ขาย", "ยกมา (กก.)", "รับเข้า (กก.)", "ปรับยอดสุทธิ (กก.)", "เบิกเข้าโม่ (กก.)", "คงเหลือปลายช่วง (กก.)"]));
    for (const r of data.drilldowns.rawClay) {
      lines.push(csvRow(["วัตถุดิบดิน", r.clay, r.supplierName, r.openingKg, r.receivedKg, r.adjustmentNetKg, r.issuedKg, r.closingKg]));
    }
    lines.push("");
  }

  if ((data.drilldowns.milling?.batches.length ?? 0) > 0) {
    lines.push(csvRow(["รายละเอียดผลโม่ดินในช่วง", "เลขรอบโม่", "วันเวลาโม่เสร็จ (24 ชม.)", "ประเภทดิน", "ใบเบิกต้นทาง", "ผู้ขาย", "ผู้เบิกเข้าโม่", "ผู้โม่", "เบิกเข้าโม่ (กก.)", "หลังโม่ (กก.)", "ส่วนต่าง (กก.)", "เหตุผลส่วนต่าง"]));
    for (const b of data.drilldowns.milling!.batches) {
      lines.push(csvRow([
        "ผลโม่ดิน",
        b.batchNumber,
        formatExecutiveDateTime24h(b.occurredAt),
        b.clayColorName ? `${b.clay} · ${b.clayColorName}` : b.clay,
        b.sourceIssueNumbers.join(" / "),
        b.sourceSuppliers.join(" / "),
        b.sourceIssuers.join(" / "),
        b.millerName,
        b.inputKg,
        b.outputKg,
        b.varianceKg,
        b.varianceReason || "-",
      ]));
    }
    lines.push("");
  }

  if (data.alerts.topDefects.length > 0) {
    lines.push(csvRow(["5 อาการเสีย QC พบบ่อย", "จำนวน (แผ่น)", "สัดส่วน (%)"]));
    for (const d of data.alerts.topDefects) {
      lines.push(csvRow([d.name, d.pieces, d.sharePct ?? "-"]));
    }
    lines.push("");
  }

  if (data.generalStock.categories.length > 0) {
    lines.push(csvRow(["สรุปคลังทั่วไป", "รหัสหมวด", "รายการเปิดใช้", "ใกล้หมด", "หมดสต็อก", "รับเข้า (ครั้ง)", "เบิกออก (ครั้ง)", "ปรับยอด (ครั้ง)"]));
    for (const c of data.generalStock.categories) {
      lines.push(csvRow([c.name, c.code, c.activeItems, c.lowStockCount, c.outOfStockCount, c.inEvents, c.outEvents, c.adjustEvents]));
    }
  }

  return "\uFEFF" + lines.join("\r\n");
}
