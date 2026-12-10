import express, { type Request, type Response } from 'express';
import type { SessionRouteAccess } from '../app.js';
import { audit } from '../database.js';
import { fail } from '../auth.js';
import { catalogState, saveBody, saveProduct, saveProfile, saveProductProduction } from './catalog.js';
import { deleteBoxType, listBoxTypes, saveBoxType } from './boxes.js';
import {
  deleteTileProductImage,
  encodeTileProductImage,
  readTileProductImage,
  saveTileProductImage,
  TILE_PRODUCT_IMAGE_TYPES,
  TILE_PRODUCT_IMAGE_UPLOAD_MAX_BYTES,
} from './images.js';
import { meshState, recordMesh, voidMesh } from './mesh.js';

export const TILE_PRODUCT_IMAGE_PATH = /^\/catalog\/products\/([^/]+)\/image$/;

const parseImageBody = express.raw({
  type: TILE_PRODUCT_IMAGE_TYPES,
  limit: TILE_PRODUCT_IMAGE_UPLOAD_MAX_BYTES,
  inflate: false,
});

function routeId(value: string): number {
  if (!/^[1-9]\d*$/.test(value) || Number(value) > 2147483647) fail('รหัสรายการไม่ถูกต้อง');
  return Number(value);
}

function sendCachedImage(
  req: Request,
  res: Response,
  image: { bytes: Buffer; etag: string; contentType: string },
) {
  res.set({
    'Cache-Control': 'private, max-age=60',
    ETag: image.etag,
  });
  const incoming = req.get('if-none-match');
  if (incoming && incoming.split(',').map((part) => part.trim()).includes(image.etag)) {
    res.status(304).end();
    return;
  }
  res.type(image.contentType).send(image.bytes);
}

async function handleTileProductImageRoute(
  req: Request,
  res: Response,
  access: SessionRouteAccess,
  rawId: string,
): Promise<boolean> {
  if (!['GET', 'PUT', 'DELETE'].includes(req.method)) return false;
  access.require('pressing.read');
  const id = routeId(rawId);

  if (req.method === 'GET') {
    const image = await readTileProductImage(access.db, id);
    sendCachedImage(req, res, image);
    return true;
  }

  access.require('pressing.manage');
  let encoded: Buffer | undefined;
  if (req.method === 'PUT') {
    const contentType = req.is(TILE_PRODUCT_IMAGE_TYPES);
    if (!contentType) fail('รองรับเฉพาะภาพ JPEG, PNG และ WebP', 415);
    if ((req.get('content-encoding') ?? 'identity').toLowerCase() !== 'identity') {
      fail('กรุณาส่งไฟล์ภาพโดยตรง', 415);
    }
    await new Promise<void>((resolve, reject) => {
      parseImageBody(req, res, (error) => (error ? reject(error) : resolve()));
    });
    if (!Buffer.isBuffer(req.body)) fail('กรุณาเลือกไฟล์ภาพ');
    encoded = await encodeTileProductImage(req.body, contentType);
  }

  const result = await access.mutate('pressing.manage', async (db, actor) => {
    if (encoded) {
      const saved = await saveTileProductImage(db, id, encoded);
      await audit(db, actor.username, 'บันทึกรูปภาพกระเบื้อง', String(id));
      return saved;
    }
    const removed = await deleteTileProductImage(db, id);
    if (removed) await audit(db, actor.username, 'ลบรูปภาพกระเบื้อง', String(id));
    return { id, product_id: id, removed };
  });
  res.json(result);
  return true;
}

export async function handleMeshRoute(req: Request, res: Response, access: SessionRouteAccess) {
  if (req.path === '/finishing/mesh' && req.method === 'GET') {
    access.require('finishing.read');
    res.json(await meshState(access.db));
    return true;
  }
  const reverse = req.path.match(/^\/finishing\/mesh\/([1-9]\d*)\/void$/);
  if (req.method !== 'POST' || (req.path !== '/finishing/mesh' && !reverse)) return false;
  const id = await access.mutate(reverse ? 'finishing.correct' : 'finishing.allocate', (db, actor) =>
    reverse ? voidMesh(db, Number(reverse[1]), req.body ?? {}, actor) : recordMesh(db, req.body ?? {}, actor),
  );
  res.status(201).json({ id });
  return true;
}

export async function handleCatalogRoute(req: Request, res: Response, access: SessionRouteAccess) {
  const imageMatch = req.path.match(TILE_PRODUCT_IMAGE_PATH);
  if (imageMatch) return handleTileProductImageRoute(req, res, access, imageMatch[1]);

  const production = req.path.match(/^\/catalog\/products\/([1-9]\d*)\/production-settings$/);
  if (production && req.method === 'POST') {
    const productId = Number(production[1]);
    if (!Number.isSafeInteger(productId)) fail('รหัสสินค้าไม่ถูกต้อง');
    const id = await access.mutate('pressing.manage', async (db, actor) => {
      const saved = await saveProductProduction(db, productId, req.body ?? {});
      await audit(db, actor.username, 'ตั้งค่าผลิตสินค้า', String(productId));
      return saved;
    });
    res.status(201).json({ id });
    return true;
  }
  if (req.method === 'GET' && req.path === '/catalog/state') {
    access.require('pressing.read');
    res.json(await catalogState(access.db));
    return true;
  }
  if (req.method === 'GET' && req.path === '/catalog/boxes') {
    access.require('pressing.read');
    res.json({ items: await listBoxTypes(access.db) });
    return true;
  }
  const boxMatch = req.path.match(/^\/catalog\/boxes(?:\/([1-9]\d*))?$/);
  if (boxMatch) {
    const boxId = boxMatch[1] ? routeId(boxMatch[1]) : undefined;
    if (req.method === 'POST' && !boxId) {
      const id = await access.mutate('pressing.manage', async (db, actor) => {
        const saved = await saveBoxType(db, req.body ?? {});
        await audit(db, actor.username, 'เพิ่มขนาดกล่องบรรจุ', String(saved));
        return saved;
      });
      res.status(201).json({ id });
      return true;
    }
    if (req.method === 'PUT' && boxId) {
      const id = await access.mutate('pressing.manage', async (db, actor) => {
        const saved = await saveBoxType(db, req.body ?? {}, boxId);
        await audit(db, actor.username, 'แก้ไขขนาดกล่องบรรจุ', String(saved));
        return saved;
      });
      res.json({ id });
      return true;
    }
    if (req.method === 'DELETE' && boxId) {
      const result = await access.mutate('pressing.manage', async (db, actor) => {
        const removed = await deleteBoxType(db, boxId);
        await audit(db, actor.username, removed.deactivated ? 'ปิดใช้งานขนาดกล่องบรรจุ' : 'ลบขนาดกล่องบรรจุ', String(boxId));
        return removed;
      });
      res.json(result);
      return true;
    }
    return false;
  }
  const match = req.path.match(/^\/catalog\/(products|bodies|profiles)(?:\/([1-9]\d*))?$/);
  if (!match) return false;
  const [, kind, rawId] = match;
  const id = rawId ? Number(rawId) : undefined;
  if (id && !Number.isSafeInteger(id)) fail('รหัสรายการไม่ถูกต้อง');
  if (!((req.method === 'POST' && !id) || (req.method === 'PUT' && id) || (req.method === 'DELETE' && id && kind === 'profiles'))) return false;
  const result = await access.mutate('pressing.manage', async (db, actor) => {
    const save = { products: saveProduct, bodies: saveBody, profiles: saveProfile }[kind as 'products' | 'bodies' | 'profiles'];
    const saved = await save(db, req.method === 'DELETE' ? { active: false } : req.body ?? {}, id);
    await audit(db, actor.username, 'ทะเบียนกระเบื้อง ' + kind, String(saved));
    return saved;
  });
  res.status(id ? 200 : 201).json({ id: result });
  return true;
}
