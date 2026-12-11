import type { SelectableEmployee, SlotRuleSummary } from "./employee-selection";

export type StockTab = "overview" | "finished" | "pressed" | "history" | `category:${number}`;

export type StockStatus = "ok" | "low" | "out" | "inactive";

export interface StockCategory {
  id: number;
  code: string;
  name: string;
  description: string;
  sort_order: number;
  active: boolean;
  total_items: number;
  active_items: number;
}

export interface StockItem {
  id: number;
  category_id: number;
  code: string;
  name: string;
  tags: string;
  unit: string;
  quantity: number;
  min_quantity: number;
  location: string;
  note: string;
  active: boolean;
  has_image: boolean;
  image_updated_at: string | null;
  movement_count: number;
}

export interface StockEmployee {
  id: number;
  code: string;
  prefix: string;
  first_name: string;
  last_name: string;
  name?: string;
  department: string;
  position_name?: string;
}

export interface StockMovement {
  id: number;
  item_id: number;
  item_code: string;
  item_name: string;
  item_unit: string;
  category_id: number;
  category_name: string;
  movement_type: "in" | "out" | "adjust";
  quantity_delta: number;
  balance_after: number;
  occurred_at: string;
  employee_id: number | null;
  employee_code: string | null;
  employee_name: string | null;
  department: string;
  reference: string;
  note: string;
  recorded_by: number;
  recorded_by_username: string;
  recorded_at: string;
  voided_at: string | null;
  voided_by: number | null;
  voided_by_username: string | null;
  void_reason: string;
}

export interface FinishedBalance {
  product_id: number | null;
  type_id: number;
  clay: string;
  color_id: number | null;
  color_name: string | null;
  grade: string | null;
  pieces: number;
  product_name: string | null;
  product_code: string | null;
  production_clay_color: string | null;
  type_width: number | null;
  type_length: number | null;
  type_name: string | null;
  pieces_per_sqm: number | null;
  has_color_image: boolean;
  color_image_etag: string | null;
}

export interface FinishedReceipt {
  id: number;
  qc_id: number;
  type_id: number;
  product_id?: number | null;
  product_name?: string | null;
  product_code?: string | null;
  production_clay_color?: string | null;
  clay: string;
  color_id: number | null;
  color_name: string | null;
  grade?: string | null;
  pieces: number;
  recorded_by_username: string;
  recorded_at: string;
  voided_at: string | null;
  workflow?: boolean;
}

export interface FinishedMovement {
  id: number;
  product_id: number | null;
  product_name: string | null;
  product_code: string | null;
  production_clay_color: string | null;
  type_id: number;
  type_width: number | null;
  type_length: number | null;
  type_name: string | null;
  clay: string;
  color_id: number | null;
  color_name: string | null;
  grade: string | null;
  movement_type: "opening" | "out" | "adjust";
  pieces_delta: number;
  occurred_at: string;
  employee_id: number | null;
  employee_code: string | null;
  employee_name: string | null;
  department: string;
  reference: string;
  note: string;
  recorded_by: number;
  recorded_by_username: string;
  recorded_at: string;
  voided_at: string | null;
  voided_by: number | null;
  voided_by_username: string | null;
  void_reason: string;
  linked_transfer_no?: string | null;
}

export interface UnifiedStockMovement {
  scope: "general" | "finished";
  id: number;
  movement_type: "in" | "out" | "adjust" | "opening";
  category_id: number | null;
  category_name: string;
  item_id: number | null;
  code: string;
  title: string;
  subtitle: string;
  quantity_delta: number;
  balance_after: number | null;
  unit: string;
  occurred_at: string;
  employee_id: number | null;
  employee_name: string | null;
  department: string;
  reference: string;
  note: string;
  recorded_by_username: string;
  voided_at: string | null;
  voided_by_username: string | null;
  void_reason: string;
}

export interface TileTypeOption {
  id: number;
  width: number | null;
  length: number | null;
  clay: string;
  name: string | null;
  clay_color: string | null;
  pieces_per_sqm: number | null;
  active: boolean;
}

export interface ColorChartOption {
  id: number;
  name: string;
  has_image: boolean;
  image_etag: string | null;
}

export interface TileProductOption {
  id: number;
  product_code: string;
  name: string;
  active: boolean;
}

export interface StockSummaryPayload {
  active_items: number;
  low_stock_count: number;
  out_of_stock_count: number;
  today_movements: number;
  finished_sku_count: number;
  finished_total_pieces: number;
}

export interface PressingSummaryPayload {
  source_count: number;
  total_pieces: number;
  ready_pieces: number;
  resting_pieces: number;
}

export interface StockState {
  categories?: StockCategory[];
  items?: StockItem[];
  employees?: StockEmployee[];
  selectableEmployees?: {
    generalRequester: SelectableEmployee[];
    generalHandler: SelectableEmployee[];
    finishedHandler: SelectableEmployee[];
  };
  slotRules?: {
    generalRequester: SlotRuleSummary;
    generalHandler: SlotRuleSummary;
    finishedHandler: SlotRuleSummary;
  };
  movements?: StockMovement[];
  summary?: StockSummaryPayload;
  pressing_summary?: PressingSummaryPayload;
  finished_balances: FinishedBalance[];
  finished_receipts: FinishedReceipt[];
  finished_movements: FinishedMovement[];
  tile_types: TileTypeOption[];
  color_chart_options: ColorChartOption[];
  tile_products: TileProductOption[];
}

export interface StockTabEntry {
  id: StockTab;
  label: string;
  count?: number;
}

export interface StockKpiSummary {
  activeItems: number;
  lowStockCount: number;
  outOfStockCount: number;
  todayMovements: number;
}

export const STOCK_UNIT_PRESETS = ["ชิ้น", "อัน", "ลิตร", "แกลลอน", "ถัง", "กล่อง", "คู่", "ด้าม", "กก.", "ม้วน", "ชุด"] as const;

export const STOCK_CLAY_OPTIONS = ["แดง", "ขาว", "ศิลาแลง", "สี"] as const;

export function visibleStockTabs(
  permissions: readonly string[],
  categories: readonly StockCategory[] = [],
): StockTabEntry[] {
  const hasStockRead = permissions.includes("stock.read");
  const hasPressingRead = permissions.includes("pressing.read");
  const hasFinishingRead = permissions.includes("finishing.read");

  if (!hasStockRead) {
    const legacy: StockTabEntry[] = [];
    if (hasPressingRead) legacy.push({ id: "pressed", label: "สต็อกดินปั๊ม" });
    if (hasFinishingRead) legacy.push({ id: "finished", label: "สต็อกกระเบื้อง" });
    return legacy;
  }

  const tabs: StockTabEntry[] = [
    { id: "overview", label: "ภาพรวมสต็อก" },
    { id: "finished", label: "สต็อกกระเบื้อง" },
  ];
  if (hasPressingRead) {
    tabs.push({ id: "pressed", label: "สต็อกดินปั๊ม" });
  }
  const activeCategories = categories
    .filter((cat) => cat.active)
    .toSorted((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  for (const cat of activeCategories) {
    tabs.push({ id: `category:${cat.id}`, label: cat.name, count: cat.active_items });
  }
  tabs.push({ id: "history", label: "ประวัติรับ–เบิก" });
  return tabs;
}

export function itemStockStatus(item: Pick<StockItem, "active" | "quantity" | "min_quantity">): StockStatus {
  if (!item.active) return "inactive";
  if (item.quantity <= 0) return "out";
  if (item.min_quantity > 0 && item.quantity <= item.min_quantity) return "low";
  return "ok";
}

export function computeStockKpi(items: readonly StockItem[], todayMovements: number): StockKpiSummary {
  let activeItems = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  for (const item of items) {
    if (!item.active) continue;
    activeItems++;
    const status = itemStockStatus(item);
    if (status === "out") outOfStockCount++;
    else if (status === "low") lowStockCount++;
  }
  return { activeItems, lowStockCount, outOfStockCount, todayMovements };
}

export function buildAlertItems(items: readonly StockItem[]): StockItem[] {
  const rank: Record<StockStatus, number> = { out: 0, low: 1, ok: 2, inactive: 3 };
  return items
    .filter((item) => {
      const status = itemStockStatus(item);
      return status === "out" || status === "low";
    })
    .toSorted((a, b) => {
      const diff = rank[itemStockStatus(a)] - rank[itemStockStatus(b)];
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name, "th");
    });
}

export function filterStockItems(
  items: readonly StockItem[],
  options: { categoryId?: number; query?: string; status?: "all" | "low" | "out" | "inactive" },
): StockItem[] {
  const { categoryId, query = "", status = "all" } = options;
  const normalizedQuery = query.trim().toLowerCase();

  return items.filter((item) => {
    if (categoryId !== undefined && item.category_id !== categoryId) return false;
    const currentStatus = itemStockStatus(item);
    if (status === "inactive") {
      if (currentStatus !== "inactive") return false;
    } else if (status === "low") {
      if (currentStatus !== "low") return false;
    } else if (status === "out") {
      if (currentStatus !== "out") return false;
    } else {
      // 'all' defaults to active items so deactivated clutter stays hidden unless specifically viewed
      if (!item.active) return false;
    }

    if (normalizedQuery) {
      const haystack = `${item.code} ${item.name} ${item.tags} ${item.location} ${item.unit}`.toLowerCase();
      if (!haystack.includes(normalizedQuery)) return false;
    }
    return true;
  });
}

export function buildCategoryMap(categories: readonly StockCategory[]): Map<number, StockCategory> {
  return new Map(categories.map((cat) => [cat.id, cat]));
}

export function buildEmployeeMap(employees: readonly StockEmployee[]): Map<number, StockEmployee> {
  return new Map(employees.map((emp) => [emp.id, emp]));
}

export function formatStockEmployee(emp: Pick<StockEmployee, "code" | "prefix" | "first_name" | "last_name" | "department">): string {
  const fullName = [emp.prefix, emp.first_name, emp.last_name].filter(Boolean).join(" ").trim();
  return emp.department ? `${emp.code} · ${fullName} (${emp.department})` : `${emp.code} · ${fullName}`;
}

export function formatStockQty(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return Number.isInteger(value)
    ? value.toLocaleString("th-TH")
    : value.toLocaleString("th-TH", { minimumFractionDigits: 0, maximumFractionDigits: 3 });
}

export interface Clock24hParts {
  date: string;
  hour: string;
  minute: string;
}

export function split24hLocal(date = new Date()): Clock24hParts {
  const bangkok = new Date(date.getTime() + 7 * 3600_000).toISOString();
  return {
    date: bangkok.slice(0, 10),
    hour: bangkok.slice(11, 13),
    minute: bangkok.slice(14, 16),
  };
}

export function compose24hIso(date: string, hour: string, minute: string): string {
  const d = date.trim();
  const h = hour.trim();
  const m = minute.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !/^\d{1,2}$/.test(h) || !/^\d{1,2}$/.test(m)) {
    throw new Error("กรุณาระบุวันและเวลาแบบ 24 ชั่วโมงให้ครบถ้วน");
  }
  const hourNum = Number(h);
  const minuteNum = Number(m);
  if (hourNum < 0 || hourNum > 23 || minuteNum < 0 || minuteNum > 59) {
    throw new Error("เวลาต้องอยู่ในช่วง 00:00–23:59 (รูปแบบ 24 ชั่วโมง)");
  }
  const check = new Date(`${d}T00:00:00Z`);
  if (!Number.isFinite(check.getTime()) || check.toISOString().slice(0, 10) !== d) {
    throw new Error("วันที่ไม่ถูกต้อง");
  }
  return `${d}T${String(hourNum).padStart(2, "0")}:${String(minuteNum).padStart(2, "0")}:00+07:00`;
}

export function formatStockTime(value: string): string {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return value;
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    dateStyle: "short",
    timeStyle: "short",
    hourCycle: "h23",
  }).format(new Date(ms));
}

export function localDateTimeInputValue(date = new Date()): string {
  const parts = split24hLocal(date);
  return `${parts.date}T${parts.hour}:${parts.minute}`;
}

export function stockItemImageUrl(item: Pick<StockItem, "id" | "image_updated_at">): string {
  const version = item.image_updated_at ? `?v=${encodeURIComponent(item.image_updated_at)}` : "";
  return `/api/stock/items/${item.id}/image${version}`;
}

export function colorSwatchImageUrl(colorId: number, etag?: string | null): string {
  const version = etag ? `?v=${encodeURIComponent(etag)}` : "";
  return `/api/stock/color-swatch/${colorId}${version}`;
}

export function finishedSkuKey(item: {
  product_id?: number | null;
  type_id: number;
  clay: string;
  color_id: number | null;
  color_name: string | null;
  grade?: string | null;
}): string {
  return JSON.stringify([
    item.product_id ?? null,
    item.type_id,
    item.clay,
    item.color_id ?? null,
    item.color_name || null,
    item.grade || null,
  ]);
}

type FinishedReceiptLike = {
  type_id: number;
  product_id?: number | null;
  clay: string;
  color_id: number | null;
  color_name: string | null;
  grade?: string | null;
  pieces: number;
  voided_at?: string | null;
};

type FinishedMovementLike = {
  type_id: number;
  product_id?: number | null;
  clay: string;
  color_id: number | null;
  color_name: string | null;
  grade?: string | null;
  pieces_delta: number;
  voided_at?: string | null;
};

export function finishedStockTotals<T extends FinishedReceiptLike>(
  receipts: readonly T[],
  movements: readonly FinishedMovementLike[] = [],
): T[] {
  const totals = new Map<string, T>();
  for (const receipt of receipts) {
    if (receipt.voided_at) continue;
    const key = finishedSkuKey(receipt);
    const previous = totals.get(key);
    if (previous) previous.pieces += receipt.pieces;
    else totals.set(key, { ...receipt });
  }
  for (const move of movements) {
    if (move.voided_at) continue;
    const key = finishedSkuKey(move);
    const previous = totals.get(key);
    if (previous) {
      previous.pieces += move.pieces_delta;
    } else {
      totals.set(key, {
        ...move,
        pieces: move.pieces_delta,
      } as unknown as T);
    }
  }
  return [...totals.values()].filter((row) => row.pieces > 0);
}
