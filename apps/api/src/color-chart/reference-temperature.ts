import { fail } from '../auth.js';
import { one, type Db } from '../database.js';

type ReferenceTemperature = { temperature_c: number | null; temperature_max_c: number | null };

export function parseReferenceTemperature(body: Record<string, unknown>): ReferenceTemperature {
  if (!body || Array.isArray(body) || !Object.hasOwn(body, 'temperature_c') ||
      Object.keys(body).some(key => key !== 'temperature_c' && key !== 'temperature_max_c'))
    fail('กรุณาระบุอุณหภูมิอ้างอิงให้ถูกต้อง');
  const lower = body.temperature_c;
  const upper = body.temperature_max_c ?? null;
  if (lower !== null && (typeof lower !== 'number' || !Number.isFinite(lower) || lower <= 0))
    fail('อุณหภูมิอ้างอิงต้องมากกว่า 0 หรือเว้นว่าง');
  if (upper !== null && (typeof upper !== 'number' || !Number.isFinite(upper) || lower === null || upper <= lower))
    fail('อุณหภูมิสูงสุดต้องมากกว่าอุณหภูมิเริ่มต้น');
  return { temperature_c: lower, temperature_max_c: upper };
}

export async function saveReferenceTemperature(db: Db, id: number, value: ReferenceTemperature) {
  if (!await one(db, 'SELECT id FROM color_chart_entries WHERE id=$1 FOR UPDATE', [id]))
    fail('ไม่พบรายการชาร์ตสี', 404);
  const before = await one(db, 'SELECT temperature_c,temperature_max_c FROM color_reference_temperatures WHERE color_id=$1', [id]);
  if (value.temperature_c === null) {
    await db.query('DELETE FROM color_reference_temperatures WHERE color_id=$1', [id]);
  } else {
    await db.query(`INSERT INTO color_reference_temperatures(color_id,temperature_c,temperature_max_c) VALUES($1,$2,$3)
      ON CONFLICT(color_id) DO UPDATE SET temperature_c=excluded.temperature_c,temperature_max_c=excluded.temperature_max_c`,
    [id, value.temperature_c, value.temperature_max_c]);
  }
  return { before: before ?? null, after: value.temperature_c === null ? null : value };
}
