import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { fail } from '../auth.js';
import { one, type Db } from '../database.js';

export const STOCK_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const STOCK_IMAGE_UPLOAD_MAX_BYTES = 8 * 1024 * 1024;
export const STOCK_IMAGE_MAX_BYTES = 512 * 1024;
const INPUT_PIXEL_LIMIT = 40_000_000;
const JPEG_SIGNATURE = Buffer.from('ffd8ff', 'hex');
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');

function matchesSignature(input: Buffer, contentType: string): boolean {
  switch (contentType) {
    case 'image/jpeg':
      return input.subarray(0, JPEG_SIGNATURE.length).equals(JPEG_SIGNATURE);
    case 'image/png':
      return input.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
    case 'image/webp':
      return input.toString('ascii', 0, 4) === 'RIFF' && input.toString('ascii', 8, 12) === 'WEBP';
    default:
      return false;
  }
}

function hasPngAnimation(input: Buffer): boolean {
  for (let offset = PNG_SIGNATURE.length; offset + 12 <= input.length;) {
    const type = input.toString('ascii', offset + 4, offset + 8);
    if (type === 'acTL') return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    offset += 12 + input.readUInt32BE(offset);
  }
  return false;
}

export function computeEtag(bytes: Buffer): string {
  return `"${createHash('md5').update(bytes).digest('hex')}"`;
}

export async function encodeStockItemImage(input: Buffer, contentType: string): Promise<Buffer> {
  if (!STOCK_IMAGE_TYPES.includes(contentType)) fail('รองรับเฉพาะภาพ JPEG, PNG และ WebP', 415);
  if (input.length === 0) fail('กรุณาเลือกไฟล์ภาพ');
  if (input.length > STOCK_IMAGE_UPLOAD_MAX_BYTES) fail('ไฟล์ภาพต้องไม่เกิน 8 MiB', 413);
  if (!matchesSignature(input, contentType)) fail('ข้อมูลภาพไม่ตรงกับชนิดไฟล์');
  if (contentType === 'image/png' && hasPngAnimation(input)) fail('รองรับเฉพาะภาพนิ่ง');

  const image = sharp(input, { limitInputPixels: INPUT_PIXEL_LIMIT, failOn: 'warning' });
  const metadata = await image.metadata().catch(() => fail('ไม่สามารถเปิดไฟล์ภาพได้'));
  if (metadata.mediaType !== contentType) fail('ข้อมูลภาพไม่ตรงกับชนิดไฟล์');
  if ((metadata.pages ?? 1) > 1) fail('รองรับเฉพาะภาพนิ่ง');

  for (const quality of [85, 75, 65]) {
    const encoded = await image
      .clone()
      .autoOrient()
      .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality })
      .toBuffer()
      .catch(() => fail('ไม่สามารถเปิดไฟล์ภาพได้'));
    if (encoded.length <= STOCK_IMAGE_MAX_BYTES) return encoded;
  }
  return fail('ไฟล์ภาพหลังบีบอัดยังใหญ่เกิน 512 KiB กรุณาเลือกภาพใหม่');
}

export async function saveStockItemImage(
  db: Db,
  itemId: number,
  bytes: Buffer,
): Promise<{ item_id: number; byte_size: number; updated_at: string }> {
  const row = await one(
    db,
    `INSERT INTO stock_item_images(item_id, content_type, image_data, byte_size, updated_at)
     SELECT id, 'image/webp', $2, $3, now() FROM stock_items WHERE id = $1
     ON CONFLICT (item_id) DO UPDATE
       SET content_type = 'image/webp',
           image_data = EXCLUDED.image_data,
           byte_size = EXCLUDED.byte_size,
           updated_at = now()
     RETURNING item_id, byte_size, updated_at`,
    [itemId, bytes, bytes.length],
  );
  if (!row) fail('ไม่พบรายการสินค้าในคลัง', 404);
  return {
    item_id: row.item_id,
    byte_size: Number(row.byte_size),
    updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

export async function readStockItemImage(
  db: Db,
  itemId: number,
): Promise<{ bytes: Buffer; etag: string; contentType: string }> {
  const row = await one(db, 'SELECT content_type, image_data FROM stock_item_images WHERE item_id = $1', [itemId]);
  if (!row) fail('ไม่พบรูปภาพสินค้า', 404);
  const bytes: Buffer = row.image_data;
  return {
    bytes,
    etag: computeEtag(bytes),
    contentType: row.content_type || 'image/webp',
  };
}

export async function deleteStockItemImage(db: Db, itemId: number): Promise<boolean> {
  const item = await one(db, 'SELECT id FROM stock_items WHERE id = $1', [itemId]);
  if (!item) fail('ไม่พบรายการสินค้าในคลัง', 404);
  const result = await db.query('DELETE FROM stock_item_images WHERE item_id = $1', [itemId]);
  return (result.rowCount ?? 0) > 0;
}

export async function readColorSwatchImage(
  db: Db,
  colorId: number,
): Promise<{ bytes: Buffer; etag: string; contentType: string }> {
  const row = await one(db, 'SELECT image_bytes FROM color_chart_images WHERE entry_id = $1', [colorId]);
  if (!row) fail('ไม่พบภาพตัวอย่างสี', 404);
  const bytes: Buffer = row.image_bytes;
  return {
    bytes,
    etag: computeEtag(bytes),
    contentType: 'image/webp',
  };
}
