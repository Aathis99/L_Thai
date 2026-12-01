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
  atmosphere_name_th: string | null;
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

export function filterColorChart(items: ColorChartItem[], query: string) {
  const search = searchKey(query);
  return items.filter((item) => searchKey(item.name).includes(search));
}
