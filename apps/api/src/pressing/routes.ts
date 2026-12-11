import type { Request, Response } from 'express';
import { finishingRequest } from '../finishing/requests.js';
import { fail } from '../auth.js';
import { all, audit, type Db } from '../database.js';
import {
  addOrderGroupItems, createOrder, createOrderGroup, listOrderGroupsPaged, listOrders, listOrdersPaged,
  listTypes, listWorkersWithRule, removeOrder, removeOrderGroup, removeType, saveType, updateOrderGroup, updateOrderTarget,
} from './catalog.js';
import {
  adjustEntry, confirmOpeningReady, editEntry, listEntries, listEntriesPaged, listEntryAdjustments, listIssueReversals,
  listIssues, listIssuesPaged, listStock, listStockPaged, recordEntry, recordIssue, recordOpening, releaseSurplus, reverseIssue,
} from './stock.js';

export interface PressingAccess {
  db: Db;
  require(permission: string): void;
  mutate<T>(permission: string,
    run: (db: Db, actor: { id: number; username: string; permissions: string[] }) => Promise<T>): Promise<T>;
}

function routeId(value: unknown): number {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value) || Number(value) > 2147483647)
    fail('รหัสรายการไม่ถูกต้อง');
  return Number(value);
}

export async function handlePressingRoute(req: Request, res: Response, access: PressingAccess): Promise<boolean> {
  const { method, body = {} } = req;
  if (method === 'GET' && req.path === '/pressing/colors') {
    access.require('pressing.read');
    res.json({ items: await all(access.db, 'SELECT id,name FROM color_chart_entries ORDER BY display_order') });
    return true;
  }
  if (method === 'GET' && req.path === '/pressing/entries') {
    access.require('pressing.read');
    if (req.query.page !== undefined || req.query.pageSize !== undefined || req.query.from !== undefined || req.query.to !== undefined || req.query.q !== undefined) {
      res.json(await listEntriesPaged(access.db, req.query));
      return true;
    }
    const orderId = req.query.order_id === undefined ? undefined : routeId(req.query.order_id);
    res.json({ items: await listEntries(access.db, orderId) });
    return true;
  }
  if (method === 'GET' && req.path === '/pressing/stock') {
    access.require('pressing.read');
    if (req.query.page !== undefined || req.query.pageSize !== undefined) {
      res.json(await listStockPaged(access.db, req.query));
      return true;
    }
    if (req.query.onlyRemaining === 'true' || req.query.onlyRemaining === '1' || req.query.type_id !== undefined) {
      const typeId = typeof req.query.type_id === 'string' && /^[1-9]\d*$/.test(req.query.type_id) ? Number(req.query.type_id) : undefined;
      res.json({ items: await listStock(access.db, { onlyRemaining: req.query.onlyRemaining === 'true' || req.query.onlyRemaining === '1', typeId }) });
      return true;
    }
    res.json({ items: await listStock(access.db) });
    return true;
  }
  if (method === 'POST' && req.path === '/pressing/entries') {
    const id = await access.mutate('pressing.record', (db, actor) => recordEntry(db, body, actor));
    res.status(201).json({ id });
    return true;
  }
  const entryMatch = req.path.match(/^\/pressing\/entries\/([^/]+)$/);
  if (method === 'PUT' && entryMatch) {
    const id = await access.mutate('pressing.correct', (db, actor) => editEntry(db, routeId(entryMatch[1]), body, actor));
    res.json({ id });
    return true;
  }
  const adjustmentMatch = req.path.match(/^\/pressing\/entries\/([^/]+)\/adjustments$/);
  if (method === 'GET' && adjustmentMatch) {
    access.require('pressing.read');
    res.json({ items: await listEntryAdjustments(access.db, routeId(adjustmentMatch[1])) });
    return true;
  }
  if (method === 'POST' && adjustmentMatch) {
    const id = await access.mutate('pressing.correct',
      (db, actor) => adjustEntry(db, routeId(adjustmentMatch[1]), body, actor));
    res.status(201).json({ id });
    return true;
  }
  if (method === 'POST' && req.path === '/pressing/opening') {
    const id = await access.mutate('pressing.manage', (db, actor) => recordOpening(db, body, actor));
    res.status(201).json({ id });
    return true;
  }

  if (method === 'GET' && req.path === '/pressing/issues') {
    access.require('pressing.read');
    if (req.query.page !== undefined || req.query.pageSize !== undefined || req.query.from !== undefined || req.query.to !== undefined || req.query.q !== undefined || req.query.type_id !== undefined) {
      res.json(await listIssuesPaged(access.db, req.query));
      return true;
    }
    res.json({ items: await listIssues(access.db) });
    return true;
  }
  if (method === 'POST' && req.path === '/pressing/issues') {
    const id = await access.mutate('pressing.issue', (db, actor) => recordIssue(db, body, actor));
    res.status(201).json({ id });
    return true;
  }
  const reversalMatch = req.path.match(/^\/pressing\/issues\/([^/]+)\/reversals$/);
  if (method === 'GET' && reversalMatch) {
    access.require('pressing.read');
    res.json({ items: await listIssueReversals(access.db, routeId(reversalMatch[1])) });
    return true;
  }
  if (method === 'POST' && reversalMatch) {
    const id = await access.mutate('pressing.correct',
      (db, actor) => reverseIssue(db, routeId(reversalMatch[1]), body, actor));
    res.status(201).json({ id });
    return true;
  }
  if (method === 'POST' && req.path === '/pressing/releases') {
    const id = await access.mutate('pressing.release', (db, actor) => releaseSurplus(db, body, actor));
    res.status(201).json({ id });
    return true;
  }
  const readyMatch = req.path.match(/^\/pressing\/stock\/([^/]+)\/ready$/);
  if (method === 'POST' && readyMatch) {
    const id = await access.mutate('pressing.issue',
      (db, actor) => confirmOpeningReady(db, routeId(readyMatch[1]), body, actor));
    res.json({ id });
    return true;
  }

  const resultsMatch = req.path.match(/^\/pressing\/kiln-jobs\/([^/]+)\/results$/);
  if ((method === 'GET' || method === 'POST') && (req.path === '/pressing/kiln-jobs' || resultsMatch)) {
    fail('ยกเลิกหน้าผลคัดเดิมแล้ว กรุณาใช้งานชุบ เตา และ QC', 410);
  }

  if (method === 'GET' && req.path === '/pressing/order-groups') {
    access.require('pressing.read');
    res.json(await listOrderGroupsPaged(access.db, req.query));
    return true;
  }
  if (method === 'POST' && req.path === '/pressing/order-groups') {
    const result = await access.mutate('pressing.manage', async (db, actor) => {
      const save = async () => {
        const created = await createOrderGroup(db, body, actor.id);
        await audit(
          db,
          actor.username,
          'เพิ่มใบสั่งผลิตแบบชุด',
          `ชุด #G${created.groupId} (${created.orderIds.length} รายการ: ${created.orderIds.map((id) => `#${id}`).join(', ')})`,
        );
        return created.groupId;
      };
      const { request_id, ...payload } = body;
      const groupId = request_id === undefined
        ? await save()
        : await finishingRequest(db, 'create-order-group', body, payload, save);
      const orderRows = await all(db, 'SELECT id FROM pressing_orders WHERE group_id=$1 ORDER BY line_no ASC, id ASC', [groupId]);
      return { id: groupId, order_ids: orderRows.map((row) => Number(row.id)) };
    });
    res.status(201).json(result);
    return true;
  }
  const groupItemsMatch = req.path.match(/^\/pressing\/order-groups\/([^/]+)\/items$/);
  if (method === 'POST' && groupItemsMatch) {
    const groupId = routeId(groupItemsMatch[1]);
    const result = await access.mutate('pressing.manage', async (db, actor) => {
      const save = async () => {
        const added = await addOrderGroupItems(db, groupId, body);
        await audit(
          db,
          actor.username,
          'เพิ่มรายการในใบสั่งผลิต',
          `ชุด #G${groupId} (+${added.orderIds.length} รายการ: ${added.orderIds.map((id) => `#${id}`).join(', ')})`,
        );
        return groupId;
      };
      const { request_id, ...payload } = body;
      await (request_id === undefined
        ? save()
        : finishingRequest(db, `add-order-group-items:${groupId}`, body, payload, save));
      const orderRows = await all(db, 'SELECT id FROM pressing_orders WHERE group_id=$1 ORDER BY line_no ASC, id ASC', [groupId]);
      return { id: groupId, order_ids: orderRows.map((row) => Number(row.id)) };
    });
    res.status(201).json(result);
    return true;
  }
  const groupMatch = req.path.match(/^\/pressing\/order-groups\/([^/]+)$/);
  if (method === 'PUT' && groupMatch) {
    const groupId = routeId(groupMatch[1]);
    await access.mutate('pressing.manage', async (db, actor) => {
      const updated = await updateOrderGroup(db, groupId, body);
      const parts: string[] = [`ชุด #G${groupId}`];
      if (updated.previousReference !== updated.customerReference) {
        parts.push(`เลขอ้างอิง ${updated.previousReference ?? '-'} → ${updated.customerReference ?? '-'}`);
      }
      if (updated.previousNote !== updated.note) {
        parts.push('แก้ไขหมายเหตุ');
      }
      if (parts.length > 1) {
        await audit(db, actor.username, 'แก้ไขหัวใบสั่งผลิต', parts.join(' · '));
      }
      return groupId;
    });
    res.json({ id: groupId });
    return true;
  }
  if (method === 'DELETE' && groupMatch) {
    const groupId = routeId(groupMatch[1]);
    await access.mutate('pressing.manage', async (db, actor) => {
      const target = await removeOrderGroup(db, groupId);
      await audit(db, actor.username, 'ลบใบสั่งผลิตทั้งชุด', target);
      return groupId;
    });
    res.json({ id: groupId });
    return true;
  }

  const match = req.path.match(/^\/pressing\/(types|orders|workers)(?:\/([^/]+))?$/);
  if (!match) return false;
  const [, resource, rawId] = match;

  if (method === 'GET' && rawId === undefined) {
    access.require('pressing.read');
    if (resource === 'orders' && (req.query.page !== undefined || req.query.pageSize !== undefined || req.query.status !== undefined || req.query.purpose !== undefined || req.query.q !== undefined || req.query.type_id !== undefined)) {
      res.json(await listOrdersPaged(access.db, req.query));
      return true;
    }
    if (resource === 'workers') {
      const { employees, rule } = await listWorkersWithRule(access.db);
      const items = employees.map(({ id, code, prefix, first_name, last_name }) => ({
        id,
        code,
        prefix,
        first_name,
        last_name,
      }));
      res.json({ items, selectableEmployees: employees, rule });
      return true;
    }
    const list = { types: listTypes, orders: listOrders }[resource as 'types' | 'orders'];
    res.json({ items: await list(access.db) });
    return true;
  }
  if (resource === 'workers') return false;
  const create = method === 'POST' && rawId === undefined;
  const update = method === 'PUT' && rawId !== undefined;
  const remove = method === 'DELETE' && rawId !== undefined;
  if (!create && !update && !remove) return false;

  const id = await access.mutate('pressing.manage', async (db, actor) => {
    if (resource === 'types') {
      if (remove) {
        const id = routeId(rawId);
        const retired = await removeType(db, id);
        await audit(db, actor.username, retired ? 'หยุดใช้ประเภทกระเบื้อง' : 'ลบประเภทกระเบื้อง', String(id));
        return id;
      }
      const id = await saveType(db, body, update ? routeId(rawId) : undefined);
      await audit(db, actor.username, create ? 'เพิ่มประเภทกระเบื้อง' : 'แก้ไขประเภทกระเบื้อง', String(id));
      return id;
    }
    if (create) {
      const save = async () => {
        const id = await createOrder(db, body);
        await audit(db, actor.username, 'เพิ่มใบสั่งผลิต', String(id));
        return id;
      };
      const { request_id, ...payload } = body;
      return request_id === undefined ? save() : finishingRequest(db, 'create-order', body, payload, save);
    }
    const id = routeId(rawId);
    if (remove) {
      const target = await removeOrder(db, id);
      await audit(db, actor.username, 'ลบใบสั่งผลิต', target);
      return id;
    }
    const { previous, target } = await updateOrderTarget(db, id, body);
    if (previous !== target)
      await audit(db, actor.username, `แก้ยอดสั่งปั๊มจาก ${previous} เป็น ${target}`, String(id));
    return id;
  });
  res.status(create ? 201 : 200).json({ id });
  return true;
}
