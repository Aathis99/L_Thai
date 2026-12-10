import { randomBytes } from 'node:crypto';
import { all, audit as log, one, type Db } from '../database.js';
import { digest, fail } from '../auth.js';
import { DEFAULT_SESSION_POLICY } from './schema.js';
import { parseDeviceLabel, sanitizeUserAgent } from './client-info.js';

export const SLIDING_TOUCH_INTERVAL_MS = 60_000;
const PRUNE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export type SessionErrorCode =
  | 'session_missing'
  | 'session_idle_expired'
  | 'session_absolute_expired'
  | 'admin_revoked'
  | 'user_revoked'
  | 'evicted_max_sessions'
  | 'password_changed'
  | 'account_disabled'
  | 'logout';

export interface SessionPolicy {
  idle_timeout_minutes: number;
  absolute_timeout_hours: number;
  remember_me_enabled: boolean;
  remember_me_days: number;
  remember_me_idle_hours: number;
  max_sessions_per_user: number;
  warning_before_minutes: number;
  updated_by: string;
  updated_at: string;
}

export interface SessionMeta {
  id: number;
  created_at: string;
  last_seen_at: string;
  expires_at: number;
  absolute_expires_at: number;
  remember_me: boolean;
  device_label: string;
  ip_address: string;
  idle_timeout_minutes: number;
  warning_before_minutes: number;
}

export interface ActiveSessionActor {
  id: number;
  username: string;
  name: string;
  role_id: number;
  employee_id: number | null;
  role_name: string;
  permissions: string[];
}

export type SessionResolution =
  | {
      ok: true;
      user: ActiveSessionActor;
      session: SessionMeta;
      tokenHash: string;
      cookieRefreshed: boolean;
      cookieMaxAgeMs: number;
    }
  | {
      ok: false;
      code: SessionErrorCode;
      message: string;
      shouldClearCookie: boolean;
    };

function mapPolicyRow(row: any): SessionPolicy {
  if (!row) {
    return {
      ...DEFAULT_SESSION_POLICY,
      updated_by: 'system',
      updated_at: new Date().toISOString(),
    };
  }
  return {
    idle_timeout_minutes: Number(row.idle_timeout_minutes ?? DEFAULT_SESSION_POLICY.idle_timeout_minutes),
    absolute_timeout_hours: Number(row.absolute_timeout_hours ?? DEFAULT_SESSION_POLICY.absolute_timeout_hours),
    remember_me_enabled: Boolean(row.remember_me_enabled ?? DEFAULT_SESSION_POLICY.remember_me_enabled),
    remember_me_days: Number(row.remember_me_days ?? DEFAULT_SESSION_POLICY.remember_me_days),
    remember_me_idle_hours: Number(row.remember_me_idle_hours ?? DEFAULT_SESSION_POLICY.remember_me_idle_hours),
    max_sessions_per_user: Number(row.max_sessions_per_user ?? DEFAULT_SESSION_POLICY.max_sessions_per_user),
    warning_before_minutes: Number(row.warning_before_minutes ?? DEFAULT_SESSION_POLICY.warning_before_minutes),
    updated_by: String(row.updated_by || ''),
    updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at || ''),
  };
}

export function effectiveIdleMinutes(policy: SessionPolicy, rememberMe: boolean): number {
  return rememberMe ? policy.remember_me_idle_hours * 60 : policy.idle_timeout_minutes;
}

export function effectiveAbsoluteMs(policy: SessionPolicy, rememberMe: boolean): number {
  return rememberMe
    ? policy.remember_me_days * 24 * 60 * 60 * 1000
    : policy.absolute_timeout_hours * 60 * 60 * 1000;
}

export function messageForRevokedReason(reason: string): { code: SessionErrorCode; message: string } {
  switch (reason) {
    case 'admin_revoked':
      return { code: 'admin_revoked', message: 'เซสชันนี้ถูกยกเลิกโดยผู้ดูแลระบบ กรุณาเข้าสู่ระบบใหม่' };
    case 'user_revoked':
      return { code: 'user_revoked', message: 'เซสชันนี้ถูกออกจากระบบจากอุปกรณ์อื่น กรุณาเข้าสู่ระบบใหม่' };
    case 'evicted_max_sessions':
      return { code: 'evicted_max_sessions', message: 'บัญชีนี้เข้าสู่ระบบครบจำนวนอุปกรณ์สูงสุดแล้ว ระบบจึงออกจากอุปกรณ์นี้' };
    case 'password_changed':
      return { code: 'password_changed', message: 'รหัสผ่านของบัญชีถูกเปลี่ยนแปลง กรุณาเข้าสู่ระบบใหม่' };
    case 'account_disabled':
      return { code: 'account_disabled', message: 'บัญชีผู้ใช้นี้ถูกปิดใช้งานหรือถูกลบแล้ว' };
    case 'logout':
      return { code: 'logout', message: 'ออกจากระบบแล้ว กรุณาเข้าสู่ระบบใหม่' };
    default:
      return { code: 'session_missing', message: 'กรุณาเข้าสู่ระบบใหม่' };
  }
}

export async function getSessionPolicy(db: Db): Promise<SessionPolicy> {
  const row = await one(db, 'SELECT * FROM session_policies WHERE id = 1');
  return mapPolicyRow(row);
}

function parseIntRange(value: unknown, label: string, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(num) || num < min || num > max) {
    fail(`${label}ต้องเป็นจำนวนเต็มระหว่าง ${min} ถึง ${max}`);
  }
  return num;
}

export async function updateSessionPolicy(
  db: Db,
  input: Record<string, unknown>,
  actorUsername: string,
): Promise<SessionPolicy> {
  const idle_timeout_minutes = parseIntRange(input.idle_timeout_minutes, 'เวลาหมดอายุเมื่อไม่ใช้งาน (นาที)', 15, 480);
  const absolute_timeout_hours = parseIntRange(input.absolute_timeout_hours, 'อายุเซสชันสูงสุด (ชั่วโมง)', 1, 72);
  if (typeof input.remember_me_enabled !== 'boolean') {
    fail('สถานะตัวเลือกจดจำอุปกรณ์นี้ต้องเป็นเปิดหรือปิด');
  }
  const remember_me_enabled = input.remember_me_enabled;
  const remember_me_days = parseIntRange(input.remember_me_days, 'อายุโหมดจดจำอุปกรณ์ (วัน)', 1, 30);
  const remember_me_idle_hours = parseIntRange(input.remember_me_idle_hours, 'เวลาไม่ใช้งานของโหมดจดจำอุปกรณ์ (ชั่วโมง)', 1, 168);
  const max_sessions_per_user = parseIntRange(input.max_sessions_per_user, 'จำนวนอุปกรณ์สูงสุดต่อบัญชี', 0, 20);
  const warning_before_minutes = parseIntRange(input.warning_before_minutes, 'เวลาแจ้งเตือนก่อนหมดอายุ (นาที)', 1, 30);

  if (warning_before_minutes >= idle_timeout_minutes) {
    fail('เวลาแจ้งเตือนก่อนหมดอายุต้องน้อยกว่าเวลาหมดอายุเมื่อไม่ใช้งาน');
  }
  if (idle_timeout_minutes > absolute_timeout_hours * 60) {
    fail('เวลาหมดอายุเมื่อไม่ใช้งานต้องไม่เกินอายุเซสชันสูงสุด');
  }
  if (remember_me_idle_hours > remember_me_days * 24) {
    fail('เวลาไม่ใช้งานของโหมดจดจำอุปกรณ์ต้องไม่เกินอายุโหมดจดจำอุปกรณ์');
  }

  const row = await one(
    db,
    `UPDATE session_policies
     SET idle_timeout_minutes = $1,
         absolute_timeout_hours = $2,
         remember_me_enabled = $3,
         remember_me_days = $4,
         remember_me_idle_hours = $5,
         max_sessions_per_user = $6,
         warning_before_minutes = $7,
         updated_by = $8,
         updated_at = now()
     WHERE id = 1
     RETURNING *`,
    [
      idle_timeout_minutes,
      absolute_timeout_hours,
      remember_me_enabled,
      remember_me_days,
      remember_me_idle_hours,
      max_sessions_per_user,
      warning_before_minutes,
      actorUsername,
    ],
  );
  const summary = `idle=${idle_timeout_minutes}m, abs=${absolute_timeout_hours}h, remember=${remember_me_enabled ? `${remember_me_days}d/${remember_me_idle_hours}h` : 'off'}, max=${max_sessions_per_user === 0 ? 'unlimited' : max_sessions_per_user}, warn=${warning_before_minutes}m`;
  await log(db, actorUsername, 'แก้ไขนโยบายเซสชัน', summary);
  return mapPolicyRow(row);
}

export async function pruneOldSessions(db: Db, now = Date.now()): Promise<void> {
  const cutoffMs = now - PRUNE_RETENTION_MS;
  await db.query(
    `DELETE FROM sessions
     WHERE (revoked_at IS NOT NULL AND revoked_at < to_timestamp($1 / 1000.0))
        OR (revoked_at IS NULL AND COALESCE(absolute_expires, expires) < $2)`,
    [cutoffMs, cutoffMs],
  );
}

export async function createUserSession(
  db: Db,
  params: {
    userId: number;
    rememberMe?: boolean;
    ipAddress: string;
    userAgent: string;
    now?: number;
  },
): Promise<{
  token: string;
  tokenHash: string;
  sessionId: number;
  expiresAt: number;
  absoluteExpiresAt: number;
  rememberMe: boolean;
  cookieMaxAgeMs: number;
  evictedCount: number;
  policy: SessionPolicy;
}> {
  const now = params.now ?? Date.now();
  const policy = await getSessionPolicy(db);
  await pruneOldSessions(db, now);

  const rememberMe = Boolean(params.rememberMe) && policy.remember_me_enabled;
  const idleMs = effectiveIdleMinutes(policy, rememberMe) * 60_000;
  const absoluteMs = effectiveAbsoluteMs(policy, rememberMe);
  const absoluteExpiresAt = now + absoluteMs;
  const expiresAt = Math.min(absoluteExpiresAt, now + idleMs);

  let evictedCount = 0;
  if (policy.max_sessions_per_user > 0) {
    const activeRows = await all(
      db,
      `SELECT token_hash
       FROM sessions
       WHERE user_id = $1
         AND revoked_at IS NULL
         AND expires > $2
         AND COALESCE(absolute_expires, expires) > $2
       ORDER BY last_seen_at ASC, created_at ASC, id ASC`,
      [params.userId, now],
    );
    const overflow = activeRows.length - (policy.max_sessions_per_user - 1);
    if (overflow > 0) {
      const toEvict = activeRows.slice(0, overflow).map((row) => String(row.token_hash));
      await db.query(
        `UPDATE sessions
         SET revoked_at = now(), revoked_reason = 'evicted_max_sessions'
         WHERE token_hash = ANY($1::text[]) AND revoked_at IS NULL`,
        [toEvict],
      );
      evictedCount = toEvict.length;
    }
  }

  const token = randomBytes(32).toString('hex');
  const tokenHash = digest(token);
  const cleanUa = sanitizeUserAgent(params.userAgent);
  const deviceLabel = parseDeviceLabel(cleanUa);

  const inserted = await one(
    db,
    `INSERT INTO sessions (
       token_hash, user_id, expires, absolute_expires, remember_me,
       user_agent, device_label, ip_address, created_at, last_seen_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, to_timestamp($9 / 1000.0), to_timestamp($9 / 1000.0))
     RETURNING id`,
    [
      tokenHash,
      params.userId,
      expiresAt,
      absoluteExpiresAt,
      rememberMe,
      cleanUa,
      deviceLabel,
      params.ipAddress,
      now,
    ],
  );

  return {
    token,
    tokenHash,
    sessionId: Number(inserted.id),
    expiresAt,
    absoluteExpiresAt,
    rememberMe,
    cookieMaxAgeMs: Math.max(60_000, absoluteExpiresAt - now),
    evictedCount,
    policy,
  };
}

export async function resolveSessionState(
  db: Db,
  token: string | undefined,
  options: { touch?: boolean; now?: number } = {},
): Promise<SessionResolution> {
  if (!token) {
    return { ok: false, code: 'session_missing', message: 'กรุณาเข้าสู่ระบบใหม่', shouldClearCookie: false };
  }
  const now = options.now ?? Date.now();
  const tokenHash = digest(token);
  const row = await one(
    db,
    `SELECT
       s.id AS session_id,
       s.token_hash,
       s.expires,
       s.absolute_expires,
       s.remember_me,
       s.device_label,
       s.ip_address,
       s.created_at,
       s.last_seen_at,
       s.revoked_at,
       s.revoked_reason,
       u.id AS user_id,
       u.username,
       u.name,
       u.role_id,
       u.employee_id,
       u.active AS user_active,
       u.deleted AS user_deleted,
       r.name AS role_name,
       r.permissions,
       p.idle_timeout_minutes,
       p.absolute_timeout_hours,
       p.remember_me_enabled,
       p.remember_me_days,
       p.remember_me_idle_hours,
       p.max_sessions_per_user,
       p.warning_before_minutes,
       p.updated_by AS policy_updated_by,
       p.updated_at AS policy_updated_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN session_policies p ON p.id = 1
     WHERE s.token_hash = $1`,
    [tokenHash],
  );

  if (!row) {
    return { ok: false, code: 'session_missing', message: 'กรุณาเข้าสู่ระบบใหม่', shouldClearCookie: true };
  }
  if (row.revoked_at) {
    const info = messageForRevokedReason(String(row.revoked_reason || ''));
    return { ok: false, code: info.code, message: info.message, shouldClearCookie: true };
  }
  if (!row.user_active || row.user_deleted) {
    return { ok: false, code: 'account_disabled', message: 'บัญชีผู้ใช้นี้ถูกปิดใช้งานหรือถูกลบแล้ว', shouldClearCookie: true };
  }

  const expires = Number(row.expires);
  const absoluteExpires = Number(row.absolute_expires ?? row.expires);
  if (now >= absoluteExpires) {
    return {
      ok: false,
      code: 'session_absolute_expired',
      message: 'ครบระยะเวลาการเข้าสู่ระบบสูงสุดแล้ว กรุณาเข้าสู่ระบบใหม่',
      shouldClearCookie: true,
    };
  }
  if (now >= expires) {
    return {
      ok: false,
      code: 'session_idle_expired',
      message: 'เซสชันหมดอายุเนื่องจากไม่มีการใช้งานเกินเวลาที่กำหนด กรุณาเข้าสู่ระบบใหม่',
      shouldClearCookie: true,
    };
  }

  const policy = mapPolicyRow({
    idle_timeout_minutes: row.idle_timeout_minutes,
    absolute_timeout_hours: row.absolute_timeout_hours,
    remember_me_enabled: row.remember_me_enabled,
    remember_me_days: row.remember_me_days,
    remember_me_idle_hours: row.remember_me_idle_hours,
    max_sessions_per_user: row.max_sessions_per_user,
    warning_before_minutes: row.warning_before_minutes,
    updated_by: row.policy_updated_by,
    updated_at: row.policy_updated_at,
  });

  const rememberMe = Boolean(row.remember_me);
  const idleMinutes = effectiveIdleMinutes(policy, rememberMe);
  const lastSeenMs = row.last_seen_at instanceof Date
    ? row.last_seen_at.getTime()
    : new Date(row.last_seen_at).getTime();

  let currentExpires = expires;
  let currentLastSeenIso = row.last_seen_at instanceof Date
    ? row.last_seen_at.toISOString()
    : String(row.last_seen_at);
  let cookieRefreshed = false;

  if (options.touch !== false && now - lastSeenMs >= SLIDING_TOUCH_INTERVAL_MS) {
    const nextExpires = Math.min(absoluteExpires, now + idleMinutes * 60_000);
    await db.query(
      `UPDATE sessions
       SET last_seen_at = to_timestamp($1 / 1000.0),
           expires = GREATEST(expires, $2)
       WHERE token_hash = $3 AND revoked_at IS NULL`,
      [now, nextExpires, tokenHash],
    );
    currentExpires = Math.max(expires, nextExpires);
    currentLastSeenIso = new Date(now).toISOString();
    cookieRefreshed = true;
  }

  return {
    ok: true,
    tokenHash,
    cookieRefreshed,
    cookieMaxAgeMs: Math.max(60_000, absoluteExpires - now),
    user: {
      id: Number(row.user_id),
      username: String(row.username),
      name: String(row.name),
      role_id: Number(row.role_id),
      employee_id: row.employee_id === null ? null : Number(row.employee_id),
      role_name: String(row.role_name),
      permissions: JSON.parse(String(row.permissions)),
    },
    session: {
      id: Number(row.session_id),
      created_at: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      last_seen_at: currentLastSeenIso,
      expires_at: currentExpires,
      absolute_expires_at: absoluteExpires,
      remember_me: rememberMe,
      device_label: String(row.device_label || 'ไม่ระบุอุปกรณ์'),
      ip_address: String(row.ip_address || ''),
      idle_timeout_minutes: idleMinutes,
      warning_before_minutes: policy.warning_before_minutes,
    },
  };
}

export async function extendCurrentSession(
  db: Db,
  tokenHash: string,
  now = Date.now(),
): Promise<{ session: SessionMeta; cookieMaxAgeMs: number }> {
  const row = await one(
    db,
    `SELECT s.*, p.idle_timeout_minutes, p.absolute_timeout_hours, p.remember_me_enabled,
            p.remember_me_days, p.remember_me_idle_hours, p.max_sessions_per_user,
            p.warning_before_minutes, p.updated_by AS policy_updated_by, p.updated_at AS policy_updated_at
     FROM sessions s
     LEFT JOIN session_policies p ON p.id = 1
     WHERE s.token_hash = $1 AND s.revoked_at IS NULL`,
    [tokenHash],
  );
  if (!row) fail('กรุณาเข้าสู่ระบบใหม่', 401);
  const absoluteExpires = Number(row.absolute_expires ?? row.expires);
  if (now >= absoluteExpires) {
    fail('ครบระยะเวลาการเข้าสู่ระบบสูงสุดแล้ว กรุณาเข้าสู่ระบบใหม่', 401);
  }
  const policy = mapPolicyRow({
    idle_timeout_minutes: row.idle_timeout_minutes,
    absolute_timeout_hours: row.absolute_timeout_hours,
    remember_me_enabled: row.remember_me_enabled,
    remember_me_days: row.remember_me_days,
    remember_me_idle_hours: row.remember_me_idle_hours,
    max_sessions_per_user: row.max_sessions_per_user,
    warning_before_minutes: row.warning_before_minutes,
    updated_by: row.policy_updated_by,
    updated_at: row.policy_updated_at,
  });
  const rememberMe = Boolean(row.remember_me);
  const idleMinutes = effectiveIdleMinutes(policy, rememberMe);
  const nextExpires = Math.min(absoluteExpires, now + idleMinutes * 60_000);
  await db.query(
    `UPDATE sessions
     SET last_seen_at = to_timestamp($1 / 1000.0),
         expires = $2
     WHERE token_hash = $3 AND revoked_at IS NULL`,
    [now, nextExpires, tokenHash],
  );
  return {
    cookieMaxAgeMs: Math.max(60_000, absoluteExpires - now),
    session: {
      id: Number(row.id),
      created_at: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      last_seen_at: new Date(now).toISOString(),
      expires_at: nextExpires,
      absolute_expires_at: absoluteExpires,
      remember_me: rememberMe,
      device_label: String(row.device_label || 'ไม่ระบุอุปกรณ์'),
      ip_address: String(row.ip_address || ''),
      idle_timeout_minutes: idleMinutes,
      warning_before_minutes: policy.warning_before_minutes,
    },
  };
}

export async function revokeSessionByTokenHash(
  db: Db,
  tokenHash: string,
  reason: SessionErrorCode,
): Promise<void> {
  await db.query(
    `UPDATE sessions
     SET revoked_at = now(), revoked_reason = $2
     WHERE token_hash = $1 AND revoked_at IS NULL`,
    [tokenHash, reason],
  );
}

export async function revokeAllUserSessions(
  db: Db,
  userId: number,
  reason: SessionErrorCode,
): Promise<number> {
  const result = await db.query(
    `UPDATE sessions
     SET revoked_at = now(), revoked_reason = $2
     WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId, reason],
  );
  return result.rowCount ?? 0;
}

export async function revokeEmployeeUserSessions(
  db: Db,
  employeeId: number,
  reason: SessionErrorCode,
): Promise<number> {
  const result = await db.query(
    `UPDATE sessions
     SET revoked_at = now(), revoked_reason = $2
     WHERE user_id IN (SELECT id FROM users WHERE employee_id = $1)
       AND revoked_at IS NULL`,
    [employeeId, reason],
  );
  return result.rowCount ?? 0;
}

export async function listOwnSessions(
  db: Db,
  userId: number,
  currentTokenHash: string,
  now = Date.now(),
) {
  const rows = await all(
    db,
    `SELECT id, token_hash, created_at, last_seen_at, expires, absolute_expires,
            remember_me, device_label, ip_address
     FROM sessions
     WHERE user_id = $1
       AND revoked_at IS NULL
       AND expires > $2
       AND COALESCE(absolute_expires, expires) > $2
     ORDER BY (token_hash = $3) DESC, last_seen_at DESC, id DESC`,
    [userId, now, currentTokenHash],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    is_current: String(row.token_hash) === currentTokenHash,
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    last_seen_at: row.last_seen_at instanceof Date ? row.last_seen_at.toISOString() : String(row.last_seen_at),
    expires_at: Number(row.expires),
    absolute_expires_at: Number(row.absolute_expires ?? row.expires),
    remember_me: Boolean(row.remember_me),
    device_label: String(row.device_label || 'ไม่ระบุอุปกรณ์'),
    ip_address: String(row.ip_address || ''),
  }));
}

export async function listAllActiveSessions(
  db: Db,
  currentTokenHash: string,
  now = Date.now(),
) {
  const rows = await all(
    db,
    `SELECT s.id, s.token_hash, s.user_id, s.created_at, s.last_seen_at, s.expires,
            s.absolute_expires, s.remember_me, s.device_label, s.ip_address,
            u.username, u.name AS user_name, r.name AS role_name
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     JOIN roles r ON r.id = u.role_id
     WHERE s.revoked_at IS NULL
       AND s.expires > $1
       AND COALESCE(s.absolute_expires, s.expires) > $1
       AND u.active = 1 AND u.deleted = 0
     ORDER BY s.last_seen_at DESC, s.id DESC`,
    [now],
  );

  const items = rows.map((row) => ({
    id: Number(row.id),
    user_id: Number(row.user_id),
    username: String(row.username),
    user_name: String(row.user_name),
    role_name: String(row.role_name),
    is_current: String(row.token_hash) === currentTokenHash,
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    last_seen_at: row.last_seen_at instanceof Date ? row.last_seen_at.toISOString() : String(row.last_seen_at),
    expires_at: Number(row.expires),
    absolute_expires_at: Number(row.absolute_expires ?? row.expires),
    remember_me: Boolean(row.remember_me),
    device_label: String(row.device_label || 'ไม่ระบุอุปกรณ์'),
    ip_address: String(row.ip_address || ''),
  }));

  const uniqueUsers = new Set(items.map((item) => item.user_id));
  const rememberCount = items.filter((item) => item.remember_me).length;

  return {
    items,
    summary: {
      activeSessions: items.length,
      onlineUsers: uniqueUsers.size,
      rememberMeSessions: rememberCount,
      standardSessions: items.length - rememberCount,
    },
  };
}

export async function revokeSessionById(
  db: Db,
  params: {
    sessionId: number;
    actor: { id: number; username: string };
    allowOtherUsers: boolean;
  },
): Promise<{ targetUsername: string; revokedSelf: boolean; tokenHash: string }> {
  const row = await one(
    db,
    `SELECT s.id, s.token_hash, s.user_id, s.device_label, u.username
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.id = $1 AND s.revoked_at IS NULL`,
    [params.sessionId],
  );
  if (!row) fail('ไม่พบเซสชันที่ต้องการยกเลิกหรือเซสชันสิ้นสุดแล้ว', 404);

  const isOwn = Number(row.user_id) === params.actor.id;
  if (!isOwn && !params.allowOtherUsers) {
    fail('คุณไม่มีสิทธิ์ยกเลิกเซสชันของผู้ใช้อื่น', 403);
  }
  const reason: SessionErrorCode = isOwn ? 'user_revoked' : 'admin_revoked';
  await db.query(
    `UPDATE sessions SET revoked_at = now(), revoked_reason = $2 WHERE id = $1 AND revoked_at IS NULL`,
    [params.sessionId, reason],
  );
  const label = `${row.username} (#${params.sessionId} · ${row.device_label || 'อุปกรณ์'})`;
  await log(
    db,
    params.actor.username,
    isOwn ? 'ยกเลิกเซสชันของตนเอง' : 'ยกเลิกเซสชันผู้ใช้',
    label,
  );
  return {
    targetUsername: String(row.username),
    revokedSelf: isOwn,
    tokenHash: String(row.token_hash),
  };
}

export async function revokeOtherOwnSessions(
  db: Db,
  params: { userId: number; username: string; currentTokenHash: string },
): Promise<number> {
  const result = await db.query(
    `UPDATE sessions
     SET revoked_at = now(), revoked_reason = 'user_revoked'
     WHERE user_id = $1
       AND token_hash <> $2
       AND revoked_at IS NULL`,
    [params.userId, params.currentTokenHash],
  );
  const count = result.rowCount ?? 0;
  if (count > 0) {
    await log(db, params.username, 'ออกจากระบบทุกอุปกรณ์อื่น', `${params.username} (${count} เซสชัน)`);
  }
  return count;
}

export async function revokeAllTargetUserSessions(
  db: Db,
  params: { targetUserId: number; actorUsername: string },
): Promise<{ count: number; targetUsername: string }> {
  const target = await one(db, 'SELECT id, username FROM users WHERE id = $1 AND deleted = 0', [params.targetUserId]);
  if (!target) fail('ไม่พบบัญชีผู้ใช้ที่ระบุ', 404);
  const count = await revokeAllUserSessions(db, params.targetUserId, 'admin_revoked');
  if (count > 0) {
    await log(
      db,
      params.actorUsername,
      'ยกเลิกทุกเซสชันของผู้ใช้',
      `${target.username} (${count} เซสชัน)`,
    );
  }
  return { count, targetUsername: String(target.username) };
}
