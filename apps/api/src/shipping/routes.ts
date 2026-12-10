import type { Request, Response } from 'express';
import type { SessionRouteAccess } from '../app.js';
import { fail } from '../auth.js';
import {
  confirmTransfer,
  createTransfer,
  deleteTransfer,
  getNextTransferNo,
  getTransferDetail,
  listTransfersPaged,
  shippingOverview,
  updateTransfer,
  updateTransferFollowup,
  voidTransfer,
} from './service.js';

function routeId(value: string): number {
  if (!/^[1-9]\d*$/.test(value) || Number(value) > 2147483647) fail('รหัสใบโอนไม่ถูกต้อง');
  return Number(value);
}

export async function handleShippingRoute(
  req: Request,
  res: Response,
  access: SessionRouteAccess,
): Promise<boolean> {
  const { method, path } = req;

  if (method === 'GET' && path === '/shipping/overview') {
    access.require('shipping.read');
    res.json(await shippingOverview(access.db));
    return true;
  }

  if (method === 'GET' && path === '/shipping/next-number') {
    access.require('shipping.read');
    res.json(await getNextTransferNo(access.db, req.query.prefix, req.query.transfer_at));
    return true;
  }

  if (method === 'GET' && path === '/shipping/transfers') {
    access.require('shipping.read');
    res.json(await listTransfersPaged(access.db, req.query));
    return true;
  }

  if (method === 'POST' && path === '/shipping/transfers') {
    const created = await access.mutate('shipping.create', (db, actor) =>
      createTransfer(db, req.body ?? {}, actor),
    );
    res.status(created.replayed ? 200 : 201).json(created);
    return true;
  }

  const detailMatch = path.match(/^\/shipping\/transfers\/([^/]+)$/);
  if (detailMatch) {
    const id = routeId(detailMatch[1]);
    if (method === 'GET') {
      access.require('shipping.read');
      res.json(await getTransferDetail(access.db, id));
      return true;
    }
    if (method === 'PUT') {
      const updated = await access.mutate('shipping.create', (db, actor) =>
        updateTransfer(db, id, req.body ?? {}, actor),
      );
      res.json(updated);
      return true;
    }
    if (method === 'DELETE') {
      const deleted = await access.mutate('shipping.create', (db, actor) =>
        deleteTransfer(db, id, actor),
      );
      res.json(deleted);
      return true;
    }
    return false;
  }

  const actionMatch = path.match(/^\/shipping\/transfers\/([^/]+)\/(confirm|followup|void)$/);
  if (actionMatch) {
    const id = routeId(actionMatch[1]);
    const action = actionMatch[2];
    if (action === 'confirm' && method === 'POST') {
      const confirmed = await access.mutate('shipping.confirm', (db, actor) =>
        confirmTransfer(db, id, req.body ?? {}, actor),
      );
      res.json(confirmed);
      return true;
    }
    if (action === 'followup' && (method === 'PATCH' || method === 'POST')) {
      const updated = await access.mutate('shipping.confirm', (db, actor) =>
        updateTransferFollowup(db, id, req.body ?? {}, actor),
      );
      res.json(updated);
      return true;
    }
    if (action === 'void' && method === 'POST') {
      const voided = await access.mutate('shipping.void', (db, actor) =>
        voidTransfer(db, id, req.body ?? {}, actor),
      );
      res.json(voided);
      return true;
    }
  }

  return false;
}
