import type { Request, Response } from 'express';
import type { SessionRouteAccess } from '../app.js';
import { readExecutiveOverview } from './store.js';
export { executivePermissions } from './time.js';

export async function handleExecutiveRoute(
  req: Request,
  res: Response,
  access: SessionRouteAccess,
): Promise<boolean> {
  if (req.path === '/executive/overview' && req.method === 'GET') {
    access.require('executive.read');
    const result = await readExecutiveOverview(access.db, req.query as Record<string, unknown>);
    res.json(result);
    return true;
  }
  return false;
}
