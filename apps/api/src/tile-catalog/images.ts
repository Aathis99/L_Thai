import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { fail } from '../auth.js';
import { one, type Db } from '../database.js';

export const TILE_PRODUCT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const TILE_PRODUCT_IMAGE_UPLOAD_MAX_BYTES = 8 * 1024 * 1024;
export const TILE_PRODUCT_IMAGE_MAX_BYTES = 256 * 1024;
const INPUT_PIXEL_LIMIT = 40_000_000;
const JPEG_SIGNATURE = Buffer.from('ffd8ff', 'hex');
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');

const OUTPUT_SETTINGS = [
  { dimension: 1200, quality: 82 },
  { dimension: 1024, quality: 75 },
  { dimension: 800, quality: 68 },
  { dimension: 640, quality: 60 },
  { dimension: 512, quality: 55 },
  { dimension: 384, quality: 55 },
];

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

export function computeTileImageEtag(bytes: Buffer): string {
  return `"${createHash('md5').update(bytes).digest('hex')}"`;
}

export async function encodeTileProductImage(input: Buffer, contentType: string): Promise<Buffer> {
  if (!TILE_PRODUCT_IMAGE_TYPES.includes(contentType)) fail('รองรับเฉพาะภาพ JPEG, PNG และ WebP', 415);
  if (input.length === 0) fail('กรุณาเลือกไฟล์ภาพ');
  if (input.length > TILE_PRODUCT_IMAGE_UPLOAD_MAX_BYTES) fail('ไฟล์ภาพต้องไม่เกิน 8 MiB', 413);
  if (!matchesSignature(input, contentType)) fail('ข้อมูลภาพไม่ตรงกับชนิดไฟล์');
  if (contentType === 'image/png' && hasPngAnimation(input)) fail('รองรับเฉพาะภาพนิ่ง');

  const image = sharp(input, { limitInputPixels: INPUT_PIXEL_LIMIT, failOn: 'warning' });
  const metadata = await image.metadata().catch(() => fail('ไม่สามารถเปิดไฟล์ภาพได้'));
  if (metadata.mediaType !== contentType) fail('ข้อมูลภาพไม่ตรงกับชนิดไฟล์');
  if ((metadata.pages ?? 1) > 1) fail('รองรับเฉพาะภาพนิ่ง');

  for (const { dimension, quality } of OUTPUT_SETTINGS) {
    const encoded = await image
      .clone()
      .autoOrient()
      .resize(dimension, dimension, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality, alphaQuality: 80 })
      .toBuffer()
      .catch(() => fail('ไม่สามารถเปิดไฟล์ภาพได้'));
    if (encoded.length <= TILE_PRODUCT_IMAGE_MAX_BYTES) return encoded;
  }
  return fail('ไฟล์ภาพหลังบีบอัดยังใหญ่เกิน 256 KiB กรุณาเลือกภาพใหม่');
}

export async function saveTileProductImage(
  db: Db,
  productId: number,
  bytes: Buffer,
): Promise<{ id: number; product_id: number; byte_size: number; updated_at: string }> {
  const row = await one(
    db,
    `INSERT INTO tile_product_images(product_id, content_type, image_data, byte_size, updated_at)
     SELECT id, 'image/webp', $2, $3, now() FROM tile_products WHERE id = $1
     ON CONFLICT (product_id) DO UPDATE
       SET content_type = 'image/webp',
           image_data = EXCLUDED.image_data,
           byte_size = EXCLUDED.byte_size,
           updated_at = now()
     RETURNING product_id, byte_size, updated_at`,
    [productId, bytes, bytes.length],
  );
  if (!row) fail('ไม่พบสินค้า', 404);
  return {
    id: Number(row.product_id),
    product_id: Number(row.product_id),
    byte_size: Number(row.byte_size),
    updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

export async function readTileProductImage(
  db: Db,
  productId: number,
): Promise<{ bytes: Buffer; etag: string; contentType: string }> {
  const row = await one(
    db,
    'SELECT content_type, image_data FROM tile_product_images WHERE product_id = $1',
    [productId],
  );
  if (!row) fail('ไม่พบรูปภาพกระเบื้อง', 404);
  const bytes: Buffer = row.image_data;
  return {
    bytes,
    etag: computeTileImageEtag(bytes),
    contentType: row.content_type || 'image/webp',
  };
}

export async function deleteTileProductImage(db: Db, productId: number): Promise<boolean> {
  const product = await one(db, 'SELECT id FROM tile_products WHERE id = $1', [productId]);
  if (!product) fail('ไม่พบสินค้า', 404);
  const result = await db.query('DELETE FROM tile_product_images WHERE product_id = $1', [productId]);
  return (result.rowCount ?? 0) > 0;
}
