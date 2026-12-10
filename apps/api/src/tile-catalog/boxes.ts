import { fail, text } from '../auth.js';
import { all, one, type Db } from '../database.js';

type Body = Record<string, unknown>;

function positiveDimension(value: unknown, label: string): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'string' ? Number(value.trim()) : value;
  if (typeof num !== 'number' || !Number.isFinite(num) || num <= 0) {
    fail(`กรุณาระบุ${label}เป็นตัวเลขมากกว่า 0`);
  }
  return Math.round(num * 100) / 100;
}

export function formatBoxDimensions(
  widthCm: number | null | undefined,
  lengthCm: number | null | undefined,
  heightCm: number | null | undefined,
): string {
  if (widthCm == null || lengthCm == null || heightCm == null) return '';
  const fmt = (n: number) => (Number.isInteger(n) ? `${n}.0` : String(n));
  return `${fmt(widthCm)} × ${fmt(lengthCm)} × ${fmt(heightCm)} ซม.`;
}

export async function listBoxTypes(db: Db) {
  const rows = await all(
    db,
    `SELECT b.*,
      (SELECT count(*)::integer FROM tile_products p WHERE p.box_type_id = b.id) AS product_count
     FROM box_types b
     ORDER BY b.active DESC, b.id ASC`,
  );
  return rows.map((row) => ({
    ...row,
    dimensions_label: formatBoxDimensions(row.width_cm, row.length_cm, row.height_cm),
  }));
}

export async function saveBoxType(db: Db, body: Body, id?: number): Promise<number> {
  if (id && Object.keys(body).length === 1 && typeof body.active === 'boolean') {
    const updated = await one(
      db,
      'UPDATE box_types SET active = $1, updated_at = now() WHERE id = $2 RETURNING id',
      [body.active, id],
    );
    if (!updated) fail('ไม่พบขนาดกล่องบรรจุ', 404);
    return Number(updated.id);
  }

  const code = text(body.code, 'รหัสขนาดกล่อง', true, 60);
  const name = text(body.name ?? code, 'ชื่อขนาดกล่อง', true, 120) || code;
  const widthCm = positiveDimension(body.width_cm, 'ความกว้างกล่อง (ซม.)');
  const lengthCm = positiveDimension(body.length_cm, 'ความยาวกล่อง (ซม.)');
  const heightCm = positiveDimension(body.height_cm, 'ความสูงกล่อง (ซม.)');
  const note = text(body.note, 'หมายเหตุขนาดกล่อง', false, 300) || null;
  if (body.active !== undefined && typeof body.active !== 'boolean') {
    fail('สถานะการใช้งานไม่ถูกต้อง');
  }
  const active = body.active ?? true;

  const duplicate = await one(
    db,
    'SELECT id FROM box_types WHERE lower(btrim(code)) = lower(btrim($1)) AND ($2::integer IS NULL OR id <> $2)',
    [code, id ?? null],
  );
  if (duplicate) fail(`มีรหัสขนาดกล่อง "${code}" อยู่ในระบบแล้ว`, 409);

  if (id) {
    const updated = await one(
      db,
      `UPDATE box_types
       SET code = $1, name = $2, width_cm = $3, length_cm = $4, height_cm = $5, note = $6, active = $7, updated_at = now()
       WHERE id = $8 RETURNING id`,
      [code, name, widthCm, lengthCm, heightCm, note, active, id],
    );
    if (!updated) fail('ไม่พบขนาดกล่องบรรจุ', 404);
    return Number(updated.id);
  }

  const inserted = await one(
    db,
    `INSERT INTO box_types(code, name, width_cm, length_cm, height_cm, note, active)
     VALUES($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [code, name, widthCm, lengthCm, heightCm, note, active],
  );
  return Number(inserted.id);
}

export async function deleteBoxType(db: Db, id: number): Promise<{ id: number; deactivated: boolean }> {
  const existing = await one(db, 'SELECT id FROM box_types WHERE id = $1', [id]);
  if (!existing) fail('ไม่พบขนาดกล่องบรรจุ', 404);
  const used = await one(
    db,
    `SELECT EXISTS (SELECT 1 FROM tile_products WHERE box_type_id = $1) AS used`,
    [id],
  );
  if (used?.used) {
    await db.query('UPDATE box_types SET active = false, updated_at = now() WHERE id = $1', [id]);
    return { id, deactivated: true };
  }
  await db.query('DELETE FROM box_types WHERE id = $1', [id]);
  return { id, deactivated: false };
}
