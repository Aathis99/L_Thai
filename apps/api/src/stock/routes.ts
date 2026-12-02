import express, { type Request, type Response } from 'express';
import type { SessionRouteAccess } from '../app.js';
import { fail } from '../auth.js';
import { audit } from '../database.js';
import { recordFinishedMovement, voidFinishedMovement } from './finished.js';
import {
  deleteStockItemImage,
  encodeStockItemImage,
  readColorSwatchImage,
  readStockItemImage,
  saveStockItemImage,
  STOCK_IMAGE_TYPES,
  STOCK_IMAGE_UPLOAD_MAX_BYTES,
} from './images.js';
import {
  createCategory,
  createItem,
  deleteCategory,
  deleteItem,
  readStockState,
  recordStockMovement,
  searchStockMovements,
  updateCategory,
  updateItem,
  voidStockMovement,
} from './store.js';

export const STOCK_ITEM_IMAGE_PATH = /^\/stock\/items\/([^/]+)\/image$/;

const parseImageBody = express.raw({
  type: STOCK_IMAGE_TYPES,
  limit: STOCK_IMAGE_UPLOAD_MAX_BYTES,
  inflate: false,
});

function routeId(value: string): number {
  if (!/^[1-9]\d*$/.test(value) || Number(value) > 2147483647) fail('รหัสรายการไม่ถูกต้อง');
  return Number(value);
}

function sendCachedImage(req: Request, res: Response, image: { bytes: Buffer; etag: string; contentType: string }) {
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

async function handleStockItemImageRoute(
  req: Request,
  res: Response,
  access: SessionRouteAccess,
  rawId: string,
): Promise<boolean> {
  if (!['GET', 'PUT', 'DELETE'].includes(req.method)) return false;
  access.require('stock.read');
  const id = routeId(rawId);

  if (req.method === 'GET') {
    const image = await readStockItemImage(access.db, id);
    sendCachedImage(req, res, image);
    return true;
  }

  access.require('stock.manage');
  let encoded: Buffer | undefined;
  if (req.method === 'PUT') {
    const contentType = req.is(STOCK_IMAGE_TYPES);
    if (!contentType) fail('รองรับเฉพาะภาพ JPEG, PNG และ WebP', 415);
    if ((req.get('content-encoding') ?? 'identity').toLowerCase() !== 'identity') {
      fail('กรุณาส่งไฟล์ภาพโดยตรง', 415);
    }
    await new Promise<void>((resolve, reject) => {
      parseImageBody(req, res, (error) => (error ? reject(error) : resolve()));
    });
    if (!Buffer.isBuffer(req.body)) fail('กรุณาเลือกไฟล์ภาพ');
    encoded = await encodeStockItemImage(req.body, contentType);
  }

  const result = await access.mutate('stock.manage', async (db, actor) => {
    if (encoded) {
      const saved = await saveStockItemImage(db, id, encoded);
      await audit(db, actor.username, 'บันทึกรูปภาพสินค้าสต็อก', String(id));
      return saved;
    }
    const removed = await deleteStockItemImage(db, id);
    if (removed) await audit(db, actor.username, 'ลบรูปภาพสินค้าสต็อก', String(id));
    return { item_id: id, removed };
  });
  res.json(result);
  return true;
}

export async function handleStockRoute(
  req: Request,
  res: Response,
  access: SessionRouteAccess,
): Promise<boolean> {
  const { path, method } = req;
  const body: Record<string, unknown> = req.body ?? {};

  // GET /api/stock/state (stock.read OR finishing.read)
  if (path === '/stock/state' && method === 'GET') {
    const stockRead = access.has('stock.read');
    const finishingRead = access.has('finishing.read');
    if (!stockRead && !finishingRead) fail('คุณไม่มีสิทธิ์ทำรายการนี้', 403);
    const pressingRead = access.has('pressing.read');
    res.json(await readStockState(access.db, { stockRead, finishingRead, pressingRead }));
    return true;
  }

  // GET /api/stock/color-swatch/:colorId (stock.read OR finishing.read)
  const swatchMatch = path.match(/^\/stock\/color-swatch\/([^/]+)$/);
  if (swatchMatch && method === 'GET') {
    if (!access.has('stock.read') && !access.has('finishing.read')) {
      fail('คุณไม่มีสิทธิ์ทำรายการนี้', 403);
    }
    const image = await readColorSwatchImage(access.db, routeId(swatchMatch[1]));
    sendCachedImage(req, res, image);
    return true;
  }

  // /api/stock/items/:id/image
  const imageMatch = path.match(STOCK_ITEM_IMAGE_PATH);
  if (imageMatch) return handleStockItemImageRoute(req, res, access, imageMatch[1]);

  // GET /api/stock/movements
  if (path === '/stock/movements' && method === 'GET') {
    access.require('stock.read');
    res.json(await searchStockMovements(access.db, req.query as Record<string, unknown>));
    return true;
  }

  // POST /api/stock/movements
  if (path === '/stock/movements' && method === 'POST') {
    const saved = await access.mutate('stock.manage', (db, actor) => recordStockMovement(db, body, actor));
    res.status(201).json(saved);
    return true;
  }

  // POST /api/stock/movements/:id/void
  const voidMoveMatch = path.match(/^\/stock\/movements\/([^/]+)\/void$/);
  if (voidMoveMatch && method === 'POST') {
    const id = routeId(voidMoveMatch[1]);
    const saved = await access.mutate('stock.manage', (db, actor) => voidStockMovement(db, id, body, actor));
    res.json(saved);
    return true;
  }

  // POST /api/stock/finished/movements
  if (path === '/stock/finished/movements' && method === 'POST') {
    const saved = await access.mutate('stock.manage', (db, actor) => recordFinishedMovement(db, body, actor));
    res.status(201).json(saved);
    return true;
  }

  // POST /api/stock/finished/movements/:id/void
  const voidFinishedMatch = path.match(/^\/stock\/finished\/movements\/([^/]+)\/void$/);
  if (voidFinishedMatch && method === 'POST') {
    const id = routeId(voidFinishedMatch[1]);
    const saved = await access.mutate('stock.manage', (db, actor) => voidFinishedMovement(db, id, body, actor));
    res.json(saved);
    return true;
  }

  // /api/stock/categories[/:id]
  const catMatch = path.match(/^\/stock\/categories(?:\/([^/]+))?$/);
  if (catMatch) {
    const rawId = catMatch[1];
    if (method === 'POST' && rawId === undefined) {
      const id = await access.mutate('stock.manage', (db, actor) => createCategory(db, body, actor));
      res.status(201).json({ id });
      return true;
    }
    if (method === 'PUT' && rawId !== undefined) {
      const id = routeId(rawId);
      await access.mutate('stock.manage', (db, actor) => updateCategory(db, id, body, actor));
      res.json({ id });
      return true;
    }
    if (method === 'DELETE' && rawId !== undefined) {
      const id = routeId(rawId);
      await access.mutate('stock.manage', (db, actor) => deleteCategory(db, id, actor));
      res.json({ id });
      return true;
    }
  }

  // /api/stock/items[/:id]
  const itemMatch = path.match(/^\/stock\/items(?:\/([^/]+))?$/);
  if (itemMatch) {
    const rawId = itemMatch[1];
    if (method === 'POST' && rawId === undefined) {
      const saved = await access.mutate('stock.manage', (db, actor) => createItem(db, body, actor));
      res.status(201).json(saved);
      return true;
    }
    if (method === 'PUT' && rawId !== undefined) {
      const id = routeId(rawId);
      await access.mutate('stock.manage', (db, actor) => updateItem(db, id, body, actor));
      res.json({ id });
      return true;
    }
    if (method === 'DELETE' && rawId !== undefined) {
      const id = routeId(rawId);
      await access.mutate('stock.manage', (db, actor) => deleteItem(db, id, actor));
      res.json({ id });
      return true;
    }
  }

  return false;
}
