import type { KilnTab } from "../components/kiln/panel";
import type { SessionsTab } from "../components/sessions/panel";
import type { CategoryTab } from "./category";
import type { ClayKind } from "./raw-clay";
import type { StockTab } from "./stock";

export type PressingTab = "orders" | "production";
export type GlazingTab = "issues" | "batches";
export type ShippingTab = "transfers" | "queue";
export type ExecutiveTab = "quantity" | "finance";
export type RawClayTab = ClayKind | "stock" | "milling";
export type QcTabName =
  | "ใบตรวจสอบคุณภาพ (LT-PD-S-01)"
  | "จัดสรรออเดอร์ / รับสต็อก"
  | "ซ่อม / เผาซ้ำ";

const KILN_TO_SLUG: Record<KilnTab, string> = {
  "ภาพรวม": "overview",
  "วางแผน": "planner",
  "ประวัติ": "history",
  "ตั้งค่า": "settings",
};

const SLUG_TO_KILN: Record<string, KilnTab> = {
  overview: "ภาพรวม",
  planner: "วางแผน",
  history: "ประวัติ",
  settings: "ตั้งค่า",
  "ภาพรวม": "ภาพรวม",
  "วางแผน": "วางแผน",
  "ประวัติ": "ประวัติ",
  "ตั้งค่า": "ตั้งค่า",
};

const QC_TO_SLUG: Record<QcTabName, string> = {
  "ใบตรวจสอบคุณภาพ (LT-PD-S-01)": "documents",
  "จัดสรรออเดอร์ / รับสต็อก": "allocations",
  "ซ่อม / เผาซ้ำ": "repair",
};

const SLUG_TO_QC: Record<string, QcTabName> = {
  documents: "ใบตรวจสอบคุณภาพ (LT-PD-S-01)",
  allocations: "จัดสรรออเดอร์ / รับสต็อก",
  repair: "ซ่อม / เผาซ้ำ",
  "ใบตรวจสอบคุณภาพ (LT-PD-S-01)": "ใบตรวจสอบคุณภาพ (LT-PD-S-01)",
  "จัดสรรออเดอร์ / รับสต็อก": "จัดสรรออเดอร์ / รับสต็อก",
  "ซ่อม / เผาซ้ำ": "ซ่อม / เผาซ้ำ",
};

const CATEGORY_TABS = new Set<CategoryTab>(["tiles", "color-chart", "boxes", "clays", "ranges"]);
const PRESSING_TABS = new Set<PressingTab>(["orders", "production"]);
const GLAZING_TABS = new Set<GlazingTab>(["issues", "batches"]);
const SHIPPING_TABS = new Set<ShippingTab>(["transfers", "queue"]);
const EXECUTIVE_TABS = new Set<ExecutiveTab>(["quantity", "finance"]);
const SESSIONS_TABS = new Set<SessionsTab>(["active", "policy"]);
const RAW_CLAY_TABS = new Set<RawClayTab>(["stock", "receipt", "issue", "milling", "adjustment"]);

export function encodeKilnTabSlug(tab: KilnTab): string {
  return KILN_TO_SLUG[tab] ?? "overview";
}

export function decodeKilnTabSlug(slug: string | null | undefined): KilnTab | undefined {
  if (!slug) return undefined;
  return SLUG_TO_KILN[slug];
}

export function encodeQcTabSlug(tab: QcTabName): string {
  return QC_TO_SLUG[tab] ?? "documents";
}

export function decodeQcTabSlug(slug: string | null | undefined): QcTabName | undefined {
  if (!slug) return undefined;
  return SLUG_TO_QC[slug];
}

export function parseCategoryTab(slug: string | null | undefined): CategoryTab | undefined {
  return slug && CATEGORY_TABS.has(slug as CategoryTab) ? (slug as CategoryTab) : undefined;
}

export function parsePressingTab(slug: string | null | undefined): PressingTab | undefined {
  return slug && PRESSING_TABS.has(slug as PressingTab) ? (slug as PressingTab) : undefined;
}

export function parseGlazingTab(slug: string | null | undefined): GlazingTab | undefined {
  return slug && GLAZING_TABS.has(slug as GlazingTab) ? (slug as GlazingTab) : undefined;
}

export function parseShippingTab(slug: string | null | undefined): ShippingTab | undefined {
  return slug && SHIPPING_TABS.has(slug as ShippingTab) ? (slug as ShippingTab) : undefined;
}

export function parseExecutiveTab(slug: string | null | undefined): ExecutiveTab | undefined {
  return slug && EXECUTIVE_TABS.has(slug as ExecutiveTab) ? (slug as ExecutiveTab) : undefined;
}

export function parseSessionsTab(slug: string | null | undefined): SessionsTab | undefined {
  return slug && SESSIONS_TABS.has(slug as SessionsTab) ? (slug as SessionsTab) : undefined;
}

export function parseRawClayTab(slug: string | null | undefined): RawClayTab | undefined {
  return slug && RAW_CLAY_TABS.has(slug as RawClayTab) ? (slug as RawClayTab) : undefined;
}

export function parseStockTab(slug: string | null | undefined): StockTab | undefined {
  if (!slug) return undefined;
  if (slug === "overview" || slug === "pressed" || slug === "finished" || slug === "history") {
    return slug;
  }
  if (/^category:[1-9]\d*$/.test(slug)) {
    return slug as StockTab;
  }
  return undefined;
}
