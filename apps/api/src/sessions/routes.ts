import type { Request, Response } from 'express';
import { fail } from '../auth.js';
import type { Db } from '../database.js';
import {
  extendCurrentSession,
  getSessionPolicy,
  listAllActiveSessions,
  listOwnSessions,
  revokeAllTargetUserSessions,
  revokeOtherOwnSessions,
  revokeSessionById,
  updateSessionPolicy,
} from './service.js';

export interface SessionRouteContext {
  db: Db;
  tokenHash: string;
  user: { id: number; username: string; permissions: string[] };
  has(permission: string): boolean;
  require(permission: string): void;
  mutateAny<T>(run: (db: Db, actor: { id: number; username: string; permissions: string[] }) => Promise<T>): Promise<T>;
  mutateManage<T>(run: (db: Db, actor: { id: number; username: string; permissions: string[] }) => Promise<T>): Promise<T>;
  refreshCookie(maxAgeMs: number): void;
  clearCookie(): void;
}

export async function handleSessionRoute(
  req: Request,
  res: Response,
  ctx: SessionRouteContext,
): Promise<boolean> {
  const path = req.path;
  const method = req.method;
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;

  if (path === '/sessions/extend' && method === 'POST') {
    const result = await ctx.mutateAny((db) => extendCurrentSession(db, ctx.tokenHash));
    ctx.refreshCookie(result.cookieMaxAgeMs);
    res.json({ ok: true, session: result.session });
    return true;
  }

  if (path === '/sessions/mine' && method === 'GET') {
    const [items, policy] = await Promise.all([
      listOwnSessions(ctx.db, ctx.user.id, ctx.tokenHash),
      getSessionPolicy(ctx.db),
    ]);
    res.json({ items, max_sessions_per_user: policy.max_sessions_per_user });
    return true;
  }

  if (path === '/sessions/mine/others' && method === 'DELETE') {
    const revokedCount = await ctx.mutateAny((db, actor) =>
      revokeOtherOwnSessions(db, {
        userId: actor.id,
        username: actor.username,
        currentTokenHash: ctx.tokenHash,
      }),
    );
    res.json({ ok: true, revoked_count: revokedCount });
    return true;
  }

  const mineIdMatch = path.match(/^\/sessions\/mine\/([1-9]\d*)$/);
  if (mineIdMatch && method === 'DELETE') {
    const sessionId = Number(mineIdMatch[1]);
    if (!Number.isSafeInteger(sessionId)) fail('รหัสเซสชันไม่ถูกต้อง');
    const result = await ctx.mutateAny((db, actor) =>
      revokeSessionById(db, { sessionId, actor, allowOtherUsers: false }),
    );
    if (result.tokenHash === ctx.tokenHash) ctx.clearCookie();
    res.json({ ok: true, revoked_current: result.tokenHash === ctx.tokenHash });
    return true;
  }

  if (path === '/sessions/policy' && method === 'GET') {
    ctx.require('sessions.manage');
    const policy = await getSessionPolicy(ctx.db);
    res.json({ policy });
    return true;
  }

  if (path === '/sessions/policy' && method === 'PUT') {
    const policy = await ctx.mutateManage((db, actor) =>
      updateSessionPolicy(db, body, actor.username),
    );
    res.json({ ok: true, policy });
    return true;
  }

  if (path === '/sessions' && method === 'GET') {
    ctx.require('sessions.manage');
    const [listing, policy] = await Promise.all([
      listAllActiveSessions(ctx.db, ctx.tokenHash),
      getSessionPolicy(ctx.db),
    ]);
    res.json({ ...listing, policy });
    return true;
  }

  const userRevokeMatch = path.match(/^\/sessions\/user\/([1-9]\d*)$/);
  if (userRevokeMatch && method === 'DELETE') {
    const targetUserId = Number(userRevokeMatch[1]);
    if (!Number.isSafeInteger(targetUserId)) fail('รหัสบัญชีผู้ใช้ไม่ถูกต้อง');
    const result = await ctx.mutateManage((db, actor) =>
      revokeAllTargetUserSessions(db, { targetUserId, actorUsername: actor.username }),
    );
    if (targetUserId === ctx.user.id) ctx.clearCookie();
    res.json({ ok: true, revoked_count: result.count, revoked_current: targetUserId === ctx.user.id });
    return true;
  }

  const adminIdMatch = path.match(/^\/sessions\/([1-9]\d*)$/);
  if (adminIdMatch && method === 'DELETE') {
    const sessionId = Number(adminIdMatch[1]);
    if (!Number.isSafeInteger(sessionId)) fail('รหัสเซสชันไม่ถูกต้อง');
    const result = await ctx.mutateManage((db, actor) =>
      revokeSessionById(db, { sessionId, actor, allowOtherUsers: true }),
    );
    if (result.tokenHash === ctx.tokenHash) ctx.clearCookie();
    res.json({ ok: true, revoked_current: result.tokenHash === ctx.tokenHash });
    return true;
  }

  return false;
}
