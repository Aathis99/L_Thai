export interface ColorReferenceTemperature {
  reference_temperature_c: number | null;
  reference_temperature_max_c: number | null;
}

export interface ColorChartItem extends ColorReferenceTemperature {
  id: number;
  display_order: number;
  name: string;
  note: string | null;
  has_image: boolean;
  atmosphere_code?: string | null;
  atmosphere_name_th: string | null;
}

export type ColorAtmosphereFilter = "all" | "O" | "R";
export const COLOR_CHART_PAGE_SIZES = [12, 15, 20] as const;
export type ColorChartPageSize = (typeof COLOR_CHART_PAGE_SIZES)[number];
export const DEFAULT_COLOR_CHART_PAGE_SIZE: ColorChartPageSize = 15;
export type PaginationSlot = number | "ellipsis";

export function colorAtmosphereCode(
  item: Pick<ColorChartItem, "atmosphere_code" | "atmosphere_name_th">,
): "O" | "R" | null {
  const code = item.atmosphere_code?.trim().toUpperCase();
  if (code === "O" || code === "R") return code;
  const label = item.atmosphere_name_th?.trim();
  if (label === "ออกซิเจน") return "O";
  if (label === "รีดักชัน") return "R";
  return null;
}

export function splitColorChartName(name: string): { primary: string; secondary: string | null } {
  const normalized = name.trim().replace(/\s+/g, " ");
  const match = normalized.match(/^(.+?)\s*\(([^()]+)\)$/);
  if (!match) return { primary: normalized, secondary: null };
  return { primary: match[1].trim(), secondary: match[2].trim() || null };
}

export function canSetColorReferenceTemperature(permissions: string[]) {
  return canOpenColorChart(permissions) && permissions.includes('finishing.temperature');
}
export function referenceTemperatureLabel(value: number | null, maximum: number | null) {
  if (value == null) return 'ยังไม่ระบุ';
  return maximum == null ? `${value} °C` : `${value}–${maximum} °C`;
}

function optionalTemperature(text: string) {
  if (!text.trim()) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) throw new Error('อุณหภูมิอ้างอิงต้องมากกว่า 0 หรือเว้นว่าง');
  return value;
}

export function referenceTemperaturePayload(startText: string, endText: string) {
  const start = optionalTemperature(startText);
  const end = optionalTemperature(endText);
  if (end !== null && start === null) throw new Error('กรุณาระบุอุณหภูมิเริ่มต้นของช่วง');
  if (end !== null && start !== null && end <= start) throw new Error('อุณหภูมิสิ้นสุดต้องสูงกว่าอุณหภูมิเริ่มต้น');
  return { temperature_c: start, temperature_max_c: end };
}

export function canOpenColorChart(permissions: string[]) {
  return permissions.includes("color_chart.read");
}

export function canManageColorChart(permissions: string[]) {
  return canOpenColorChart(permissions) && permissions.includes("color_chart.manage");
}

function searchKey(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function filterColorChart(
  items: ColorChartItem[],
  query: string,
  atmosphere: ColorAtmosphereFilter = "all",
) {
  const search = searchKey(query);
  return items.filter((item) => {
    if (atmosphere !== "all" && colorAtmosphereCode(item) !== atmosphere) return false;
    return !search || searchKey(item.name).includes(search);
  });
}

export function paginateColorChart<T>(items: T[], page: number, pageSize: number) {
  const safeSize = Math.max(1, Math.trunc(pageSize));
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const currentPage = Math.min(Math.max(1, Math.trunc(page || 1)), totalPages);
  const offset = (currentPage - 1) * safeSize;
  const slice = items.slice(offset, offset + safeSize);
  return {
    page: currentPage,
    totalPages,
    pageSize: safeSize,
    totalItems,
    start: totalItems === 0 ? 0 : offset + 1,
    end: totalItems === 0 ? 0 : offset + slice.length,
    items: slice,
  };
}

export function buildPaginationSlots(currentPage: number, totalPages: number): PaginationSlot[] {
  const safeTotal = Math.max(1, Math.trunc(totalPages));
  const safeCurrent = Math.min(Math.max(1, Math.trunc(currentPage || 1)), safeTotal);
  if (safeTotal <= 7) {
    return Array.from({ length: safeTotal }, (_, index) => index + 1);
  }
  if (safeCurrent <= 3) {
    return [1, 2, 3, 4, "ellipsis", safeTotal];
  }
  if (safeCurrent >= safeTotal - 2) {
    return [1, "ellipsis", safeTotal - 3, safeTotal - 2, safeTotal - 1, safeTotal];
  }
  return [1, "ellipsis", safeCurrent - 1, safeCurrent, safeCurrent + 1, "ellipsis", safeTotal];
}
