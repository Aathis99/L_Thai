import type { Request, Response } from 'express';
import { fail } from '../auth.js';
import type { SessionRouteAccess } from '../app.js';
import { SLOT_DEFINITION_MAP, type EmployeeSelectionSlotKey } from './schema.js';
import {
  getEmployeeSelectionPolicy,
  listSelectableEmployeesForSlot,
  updateEmployeeSelectionPolicy,
} from './service.js';

export async function handleEmployeeSelectionRoute(
  req: Request,
  res: Response,
  access: SessionRouteAccess,
): Promise<boolean> {
  const path = req.path;
  const method = req.method;

  if (path === '/employee-selection/policy' && method === 'GET') {
    access.require('employee_selection.manage');
    const policy = await getEmployeeSelectionPolicy(access.db);
    res.json(policy);
    return true;
  }

  if (path === '/employee-selection/policy' && method === 'PUT') {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const policy = await access.mutate('employee_selection.manage', (db, actor) =>
      updateEmployeeSelectionPolicy(db, body, actor.username),
    );
    res.json({ ok: true, ...policy });
    return true;
  }

  if (path === '/employee-selection/preview' && method === 'GET') {
    access.require('employee_selection.manage');
    const slotKey = String(req.query.slot ?? '').trim() as EmployeeSelectionSlotKey;
    if (!SLOT_DEFINITION_MAP.has(slotKey)) fail('ไม่พบจุดลงชื่อที่ระบุ');
    const result = await listSelectableEmployeesForSlot(access.db, slotKey);
    res.json(result);
    return true;
  }

  return false;
}
