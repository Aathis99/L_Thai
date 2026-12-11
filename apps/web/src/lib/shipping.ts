import type { SelectableEmployee, SlotRuleSummary } from "./employee-selection";

export type PackingMarket = "domestic" | "export";
export type ShippingStatus = "draft" | "dispatched" | "received" | "voided";
export type ShippingSourceKind = "order" | "finished_stock" | "manual";

export interface ShippingOrderQueueItem {
  order_id: number;
  group_id: number | null;
  line_no: number | null;
  job_no: string;
  customer_name: string;
  customer_pieces: number | null;
  product_id: number | null;
  type_id: number;
  product_code: string;
  product_name: string;
  detail_label: string;
  requires_mesh: boolean;
  clay: string;
  clay_color: string | null;
  color_id: number | null;
  color_name: string | null;
  pieces_per_sqm: number | null;
  ready_pieces: number;
  shipped_pieces: number;
  draft_pieces: number;
  available_pieces: number;
  box_type_id: number | null;
  box_code: string | null;
  box_dimensions_label: string;
  pieces_per_box_domestic: number | null;
  pieces_per_box_export: number | null;
  packing_note: string | null;
}

export interface ShippingStockQueueItem {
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
  balance: number;
  box_type_id: number | null;
  box_code: string | null;
  box_dimensions_label: string;
  pieces_per_box_domestic: number | null;
  pieces_per_box_export: number | null;
  packing_note: string | null;
}

export interface ShippingEmployeeOption {
  id: number;
  code: string;
  name: string;
  department: string;
  position_name: string;
}

export interface ShippingProductOption {
  id: number;
  product_code: string;
  name: string;
  mounting_type: string | null;
  box_type_id: number | null;
  box_code: string | null;
  box_dimensions_label: string;
  pieces_per_box_domestic: number | null;
  pieces_per_box_export: number | null;
  packing_note: string | null;
}

export interface ShippingOverviewResponse {
  summary: {
    readyOrderCount: number;
    readyOrderPieces: number;
    readyStockSkuCount: number;
    readyStockPieces: number;
    draftCount: number;
    dispatchedCount: number;
    receivedCount: number;
    voidedCount: number;
    totalDispatchedPieces: number;
    totalDispatchedBoxes: number;
  };
  orderQueue: ShippingOrderQueueItem[];
  stockQueue: ShippingStockQueueItem[];
  employees: ShippingEmployeeOption[];
  selectableEmployees?: {
    requester: SelectableEmployee[];
    approver: SelectableEmployee[];
    lampang_account: SelectableEmployee[];
    sender: SelectableEmployee[];
  };
  slotRules?: {
    requester: SlotRuleSummary;
    approver: SlotRuleSummary;
    lampang_account: SlotRuleSummary;
    sender: SlotRuleSummary;
  };
  products: ShippingProductOption[];
  colors: { id: number; name: string }[];
  presets: {
    warehouses: string[];
    destinations: string[];
    carriers: string[];
    prefixes: string[];
  };
  nextNumber: { prefix: string; transfer_no: string };
}

export interface ShippingTransferSummary {
  id: number;
  transfer_no: string;
  doc_prefix: string;
  packing_market: PackingMarket;
  transfer_at: string;
  source_warehouse: string;
  destination_name: string;
  status: ShippingStatus;
  carrier_name: string | null;
  destination_province: string | null;
  shipping_cost: number | null;
  note: string | null;
  created_by_username: string | null;
  dispatched_at: string | null;
  received_at: string | null;
  voided_at: string | null;
  void_reason: string | null;
  line_count: number;
  total_boxes: number;
  total_loose_pieces: number;
  total_pieces: number;
  received_lines: number;
  billed_lines: number;
  job_summary: string | null;
  customer_summary: string | null;
}

export interface ShippingTransferItem {
  id: number;
  transfer_id: number;
  line_no: number;
  source_warehouse: string;
  source_kind: ShippingSourceKind;
  order_id: number | null;
  product_id: number | null;
  type_id: number | null;
  clay: string | null;
  color_id: number | null;
  color_name: string | null;
  grade: string | null;
  finished_stock_movement_id: number | null;
  product_label: string;
  detail_label: string;
  box_type_id: number | null;
  box_label_snapshot: string | null;
  pieces_per_box_snapshot: number | null;
  boxes: number;
  loose_pieces: number;
  pieces: number;
  job_no: string | null;
  customer_name: string | null;
  line_note: string | null;
  sales_bill_date: string | null;
  sales_bill_no: string | null;
  received_on: string | null;
  received_at: string | null;
  catalog_product_code?: string | null;
  catalog_product_name?: string | null;
  pieces_per_box_domestic?: number | null;
  pieces_per_box_export?: number | null;
  packing_note?: string | null;
}

export interface ShippingTransferDetail {
  id: number;
  transfer_no: string;
  doc_prefix: string;
  packing_market: PackingMarket;
  transfer_at: string;
  source_warehouse: string;
  destination_name: string;
  status: ShippingStatus;
  carrier_name: string | null;
  destination_province: string | null;
  shipping_cost: number | null;
  note: string | null;
  requester_employee_id: number | null;
  requester_employee_name: string | null;
  approver_employee_id: number | null;
  approver_employee_name: string | null;
  lampang_account_employee_id: number | null;
  lampang_account_employee_name: string | null;
  sender_employee_id: number | null;
  sender_employee_name: string | null;
  receiver_name: string | null;
  bkk_account_name: string | null;
  created_by: number;
  created_by_username: string | null;
  created_at: string;
  updated_at: string;
  dispatched_by: number | null;
  dispatched_by_username: string | null;
  dispatched_at: string | null;
  received_by: number | null;
  received_by_username: string | null;
  received_at: string | null;
  voided_by: number | null;
  voided_by_username: string | null;
  voided_at: string | null;
  void_reason: string | null;
  items: ShippingTransferItem[];
}

export interface ShippingTransferDraftLine {
  key: string;
  source_warehouse: string;
  source_kind: ShippingSourceKind;
  order_id: number | null;
  product_id: number | null;
  type_id: number | null;
  clay: string | null;
  color_id: number | null;
  color_name: string | null;
  grade: string | null;
  product_label: string;
  detail_label: string;
  box_type_id: number | null;
  box_label_snapshot: string;
  pieces_per_box_domestic: number | null;
  pieces_per_box_export: number | null;
  packing_note: string | null;
  pieces_per_box: number | null;
  boxes: string;
  loose_pieces: string;
  pieces: string;
  job_no: string;
  customer_name: string;
  line_note: string;
  max_available: number | null;
}

export const shippingStatusLabels: Record<ShippingStatus, string> = {
  draft: "ร่าง",
  dispatched: "จัดส่งแล้ว",
  received: "รับสินค้าแล้ว",
  voided: "ยกเลิก",
};

export const shippingSourceLabels: Record<ShippingSourceKind, string> = {
  order: "ออเดอร์พร้อมส่ง",
  finished_stock: "สต็อกสินค้าสำเร็จ",
  manual: "รายการอิสระ / ตัวอย่าง",
};

export const packingMarketLabels: Record<PackingMarket, string> = {
  domestic: "ในประเทศ",
  export: "นอกประเทศ",
};

export function resolvePiecesPerBox(
  packingMarket: PackingMarket,
  domestic: number | null | undefined,
  exp: number | null | undefined,
): number | null {
  if (packingMarket === "export") {
    return (exp ?? domestic ?? null);
  }
  return (domestic ?? null);
}

export function computeBoxesFromPieces(
  pieces: number,
  piecesPerBox: number | null | undefined,
): { boxes: number; loosePieces: number } {
  if (!Number.isFinite(pieces) || pieces <= 0) return { boxes: 0, loosePieces: 0 };
  const whole = Math.trunc(pieces);
  if (!piecesPerBox || piecesPerBox <= 0) return { boxes: 0, loosePieces: whole };
  return {
    boxes: Math.floor(whole / piecesPerBox),
    loosePieces: whole % piecesPerBox,
  };
}

export function computePiecesFromBoxes(
  boxes: number,
  loosePieces: number,
  piecesPerBox: number | null | undefined,
): number {
  const b = Number.isFinite(boxes) && boxes > 0 ? Math.trunc(boxes) : 0;
  const l = Number.isFinite(loosePieces) && loosePieces > 0 ? Math.trunc(loosePieces) : 0;
  if (!piecesPerBox || piecesPerBox <= 0) return l;
  return b * piecesPerBox + l;
}

export function formatBoxFraction(boxes: number, loosePieces: number): string {
  const b = Number.isFinite(boxes) && boxes > 0 ? Math.trunc(boxes) : 0;
  const l = Number.isFinite(loosePieces) && loosePieces > 0 ? Math.trunc(loosePieces) : 0;
  return `${b}/${String(l).padStart(2, "0")}`;
}

const thDateTime24 = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const thDateShort = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

export function formatShippingDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  return thDateTime24.format(new Date(ms));
}

export function formatThaiDate(dateOrIso: string | null | undefined): string {
  if (!dateOrIso) return "";
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(dateOrIso)
    ? `${dateOrIso}T12:00:00+07:00`
    : dateOrIso;
  const ms = Date.parse(normalized);
  if (!Number.isFinite(ms)) return dateOrIso;
  return thDateShort.format(new Date(ms));
}

export function createShippingRequestKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `ship-${crypto.randomUUID()}`;
  }
  return `ship-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function stockQueueKey(item: Pick<ShippingStockQueueItem, "product_id" | "type_id" | "clay" | "color_id" | "color_name" | "grade">): string {
  return [item.product_id ?? "", item.type_id, item.clay, item.color_id ?? "", item.color_name ?? "", item.grade ?? ""].join("|");
}

export function orderQueueToDraftLine(
  item: ShippingOrderQueueItem,
  key: string,
  warehouse: string,
  market: PackingMarket,
): ShippingTransferDraftLine {
  const perBox = resolvePiecesPerBox(market, item.pieces_per_box_domestic, item.pieces_per_box_export);
  const { boxes, loosePieces } = computeBoxesFromPieces(item.available_pieces, perBox);
  return {
    key,
    source_warehouse: warehouse,
    source_kind: "order",
    order_id: item.order_id,
    product_id: item.product_id,
    type_id: item.type_id,
    clay: item.clay,
    color_id: item.color_id,
    color_name: item.color_name,
    grade: "A+",
    product_label: item.product_name || item.product_code || `ใบสั่ง #${item.order_id}`,
    detail_label: item.detail_label,
    box_type_id: item.box_type_id,
    box_label_snapshot: item.box_code ?? "",
    pieces_per_box_domestic: item.pieces_per_box_domestic,
    pieces_per_box_export: item.pieces_per_box_export,
    packing_note: item.packing_note,
    pieces_per_box: perBox,
    boxes: String(boxes),
    loose_pieces: String(loosePieces),
    pieces: String(item.available_pieces),
    job_no: item.job_no,
    customer_name: item.customer_name,
    line_note: "",
    max_available: item.available_pieces,
  };
}

export function stockQueueToDraftLine(
  item: ShippingStockQueueItem,
  key: string,
  warehouse: string,
  market: PackingMarket,
): ShippingTransferDraftLine {
  const perBox = resolvePiecesPerBox(market, item.pieces_per_box_domestic, item.pieces_per_box_export);
  const { boxes, loosePieces } = computeBoxesFromPieces(item.balance, perBox);
  const label = item.product_name || item.type_name || (item.type_width && item.type_length ? `${item.type_width}×${item.type_length}` : `แบบ #${item.type_id}`);
  const detail = [item.color_name || `ดิน${item.clay}`, item.grade ? `(${item.grade})` : ""].filter(Boolean).join(" ");
  return {
    key,
    source_warehouse: warehouse,
    source_kind: "finished_stock",
    order_id: null,
    product_id: item.product_id,
    type_id: item.type_id,
    clay: item.clay,
    color_id: item.color_id,
    color_name: item.color_name,
    grade: item.grade,
    product_label: label,
    detail_label: detail,
    box_type_id: item.box_type_id,
    box_label_snapshot: item.box_code ?? "",
    pieces_per_box_domestic: item.pieces_per_box_domestic,
    pieces_per_box_export: item.pieces_per_box_export,
    packing_note: item.packing_note,
    pieces_per_box: perBox,
    boxes: String(boxes),
    loose_pieces: String(loosePieces),
    pieces: String(item.balance),
    job_no: "",
    customer_name: "",
    line_note: "",
    max_available: item.balance,
  };
}

export function createEmptyManualDraftLine(key: string, warehouse: string): ShippingTransferDraftLine {
  return {
    key,
    source_warehouse: warehouse,
    source_kind: "manual",
    order_id: null,
    product_id: null,
    type_id: null,
    clay: null,
    color_id: null,
    color_name: null,
    grade: null,
    product_label: "",
    detail_label: "",
    box_type_id: null,
    box_label_snapshot: "",
    pieces_per_box_domestic: null,
    pieces_per_box_export: null,
    packing_note: null,
    pieces_per_box: null,
    boxes: "0",
    loose_pieces: "0",
    pieces: "",
    job_no: "",
    customer_name: "",
    line_note: "",
    max_available: null,
  };
}
