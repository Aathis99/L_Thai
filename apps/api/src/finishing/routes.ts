import type { Request, Response } from 'express';
import { all, audit } from '../database.js';
import { integer, prepareLegacyOrder } from '../pressing/catalog.js';
import { listSelectableEmployeesForSlot } from '../employee-selection/service.js';
import { fail } from '../auth.js';
import type { PressingAccess } from '../pressing/routes.js';
import { correctLoad, createRound, finishRound, listRanges, listRounds, listSources, loadRound, setRange } from './firing.js';
import { confirmFinishingIssue, correctGlazing, listFinishingIssues, listFinishingIssuesPaged, listGlazing, listGlazingPaged, recordGlazing } from './glazing.js';
import { allocateGood, correctQc, listQc, listReceipts, receiveStock, recordQc, voidAllocation, voidQc, voidReceipt } from './qc.js';
import { finishingRequest } from './requests.js';
import {assertMeshSources} from '../tile-catalog/mesh.js';

const reads = {
  issues: listFinishingIssues,
  glazing: listGlazing,
  sources: listSources,
  rounds: listRounds,
  ranges: listRanges,
  clays: (db:PressingAccess['db'])=>all(db,'SELECT id,code,name,active FROM clay_types ORDER BY id'),
  qc: listQc,
  stock: listReceipts,
  workers: async (db: PressingAccess['db']) => (await listSelectableEmployeesForSlot(db, 'glazing.worker')).employees,
  colors: (db: PressingAccess['db']) => all(db, `SELECT id,name FROM (
    SELECT id,name,display_order FROM color_chart_entries UNION ALL
    SELECT color_id,min(color_name),NULL FROM pressing_orders o WHERE color_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM color_chart_entries c WHERE c.id=o.color_id) GROUP BY color_id
    ) colors ORDER BY display_order NULLS LAST,id`),
  orders: (db: PressingAccess['db']) => all(db, `SELECT o.id,o.customer_reference,o.type_id,o.production_clay AS clay,o.color_name,b.customer_pieces,
    o.product_id,o.product_snapshot->>'name' product_name,o.product_snapshot->>'product_code' product_code,o.requires_mesh,o.production_clay_color,
    b.ready_pieces allocated_pieces,
    CASE WHEN o.requires_mesh THEN coalesce(m.pieces,0) ELSE b.ready_pieces END ready_pieces,
    CASE WHEN o.requires_mesh THEN b.ready_pieces-coalesce(m.pieces,0) ELSE 0 END waiting_mesh_pieces,b.missing_pieces
    FROM finishing_order_balances b JOIN pressing_orders o ON o.id=b.id
    LEFT JOIN (SELECT order_id,sum(pieces)::double precision pieces FROM tile_mesh_entries WHERE voided_at IS NULL GROUP BY order_id) m ON m.order_id=o.id ORDER BY o.id DESC`),
  types: (db: PressingAccess['db']) => all(db, 'SELECT id,width,length,clay,name,clay_color FROM pressing_types ORDER BY id'),
};

const writes = {
  'confirm-issue': ['finishing.prepare', confirmFinishingIssue],
  'prepare-order': ['finishing.prepare', (db, body, actor) => {
    const id = integer(body.order_id, 'ใบสั่งผลิต');
    const payload = { id, customer_pieces: body.customer_pieces, allowance_percent: body.allowance_percent, color_id: body.color_id };
    return finishingRequest(db, 'prepare-order', body, payload, async () => {
      await prepareLegacyOrder(db, id, body);
      await audit(db, actor.username, 'เติมข้อมูลใบสั่งผลิตค้าง', String(id));
      return id;
    });
  }],
  glazing: ['finishing.glaze', recordGlazing],
  'glazing-correction': ['finishing.correct', correctGlazing],
  rounds: ['finishing.fire', createRound],
  loads: ['finishing.fire', loadRound],
  'load-correction': ['finishing.correct', correctLoad],
  finish: ['finishing.fire', finishRound],
  ranges: ['finishing.temperature', setRange],
  qc: ['finishing.qc', recordQc],
  'qc-correction': ['finishing.correct', correctQc],
  'qc-void': ['finishing.correct', voidQc],
  allocations: ['finishing.allocate', allocateGood],
  'allocation-void': ['finishing.allocate', voidAllocation],
  stock: ['finishing.stock', receiveStock],
  'stock-void': ['finishing.stock', voidReceipt],
} satisfies Record<string, [string, typeof recordGlazing]>;

export async function handleFinishingRoute(req: Request, res: Response, access: PressingAccess) {
  const resource = req.path.slice('/finishing/'.length);
  const retired=['rounds','loads','finish','load-correction','qc','qc-correction','qc-void','allocations','allocation-void','stock-void'];
  if(retired.includes(resource)||(resource==='stock'&&req.method!=='GET')){
    access.require('finishing.read');
    fail('ยกเลิกงานเตาและ QC รูปแบบเก่าแล้ว กรุณาใช้งานเตาและใบ QC รูปแบบใหม่',410);
  }
  if (req.method === 'GET' && Object.hasOwn(reads, resource)) {
    access.require('finishing.read');
    if (resource === 'issues' && (req.query.page !== undefined || req.query.pageSize !== undefined || req.query.status !== undefined || req.query.q !== undefined)) {
      res.json(await listFinishingIssuesPaged(access.db, req.query));
      return true;
    }
    if (resource === 'glazing' && (req.query.page !== undefined || req.query.pageSize !== undefined || req.query.from !== undefined || req.query.to !== undefined || req.query.q !== undefined)) {
      res.json(await listGlazingPaged(access.db, req.query));
      return true;
    }
    if (resource === 'workers') {
      const { employees, rule } = await listSelectableEmployeesForSlot(access.db, 'glazing.worker');
      res.json({ items: employees, rule });
      return true;
    }
    res.json({ items: await reads[resource as keyof typeof reads](access.db) });
    return true;
  }
  if (req.method === 'POST' && Object.hasOwn(writes, resource)) {
    const [permission, run] = writes[resource as keyof typeof writes];
    const id = await access.mutate(permission, async (db, actor) => {
      if(resource==='rounds'||resource==='loads')fail('งานเข้าเผาใหม่ให้ใช้แผนและเตรียมลงเบอร์ในหน้างานเตา',410);
      const result=await run(db, req.body ?? {}, actor);
      await assertMeshSources(db);
      return result;
    });
    res.status(201).json({ id });
    return true;
  }
  return false;
}
