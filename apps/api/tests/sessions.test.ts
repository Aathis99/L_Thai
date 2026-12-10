import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { parseDeviceLabel, resolveClientIp } from '../src/sessions/client-info.js';

dotenv.config({ path: resolve('../../.env'), quiet: true });

test('client-info resolves proxy IPs safely and parses device labels', () => {
  const fromDockerProxy = {
    socket: { remoteAddress: '::ffff:172.18.0.3' },
    get: (name: string) =>
      name.toLowerCase() === 'x-forwarded-for' ? '9.9.9.9, 192.168.1.42' : undefined,
  };
  assert.equal(resolveClientIp(fromDockerProxy as any, true), '192.168.1.42');
  assert.equal(resolveClientIp(fromDockerProxy as any, false), '172.18.0.3');

  const fromPublicPeer = {
    socket: { remoteAddress: '203.0.113.10' },
    get: (name: string) =>
      name.toLowerCase() === 'x-forwarded-for' ? '192.168.1.99' : undefined,
  };
  // Untrusted public peer cannot spoof X-Forwarded-For even when trustProxy=true.
  assert.equal(resolveClientIp(fromPublicPeer as any, true), '203.0.113.10');

  assert.equal(
    parseDeviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36'),
    'Chrome · Windows',
  );
  assert.equal(
    parseDeviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1'),
    'Safari · iPhone',
  );
  assert.equal(
    parseDeviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36 Edg/128.0.0.0'),
    'Edge · Windows',
  );
});

test('sessions policy, sliding/absolute timeout, remember me, concurrency limits, revoke, and audit', async (t) => {
  const { createApplication } = await import('../src/app.js');
  const { migrate } = await import('../src/database.js');
  const schema = 'test_sess_' + randomUUID().replaceAll('-', '');
  const adminPool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  await adminPool.query(`CREATE SCHEMA ${schema}`);
  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    options: `-c search_path=${schema}`,
  });
  await migrate(pool);
  const { server } = createApplication(pool, {
    origins: ['http://127.0.0.1:3000'],
    trustProxy: true,
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api`;

  async function call(
    path: string,
    method = 'GET',
    data?: unknown,
    cookie = '',
    extraHeaders: Record<string, string> = {},
  ) {
    const response = await fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        cookie,
        ...extraHeaders,
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    const setCookie = response.headers.get('set-cookie') || '';
    return {
      status: response.status,
      body: (await response.json()) as any,
      cookie: setCookie.split(';')[0] || '',
      rawSetCookie: setCookie,
    };
  }

  const password = 'session-test-1234';
  let adminCookie = '';
  let staffCookie = '';
  let staffUserId = 0;

  try {
    await t.test('default policy exposed in setup and enforced for admin/staff permissions', async () => {
      const setupGet = await call('/setup');
      assert.equal(setupGet.status, 200);
      assert.equal(setupGet.body.required, true);
      assert.equal(setupGet.body.remember_me_enabled, true);
      assert.equal(setupGet.body.remember_me_days, 7);

      assert.equal((await call('/setup', 'POST', { username: 'admin', name: 'ผู้ดูแล', password })).status, 201);
      const login = await call('/login', 'POST', { username: 'admin', password }, '', {
        'x-forwarded-for': '192.168.10.11',
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/128.0.0.0 Safari/537.36',
      });
      assert.equal(login.status, 200);
      assert.match(login.rawSetCookie, /HttpOnly/i);
      assert.match(login.rawSetCookie, /SameSite=Strict/i);
      adminCookie = login.cookie;

      const me = await call('/me', 'GET', undefined, adminCookie);
      assert.equal(me.status, 200);
      assert.equal(me.body.session.idle_timeout_minutes, 120);
      assert.equal(me.body.session.warning_before_minutes, 5);
      assert.equal(me.body.session.remember_me, false);
      assert.equal(me.body.session.ip_address, '192.168.10.11');
      assert.equal(me.body.session.device_label, 'Chrome · Windows');

      const policyRes = await call('/sessions/policy', 'GET', undefined, adminCookie);
      assert.equal(policyRes.status, 200);
      assert.equal(policyRes.body.policy.idle_timeout_minutes, 120);
      assert.equal(policyRes.body.policy.absolute_timeout_hours, 12);
      assert.equal(policyRes.body.policy.remember_me_days, 7);
      assert.equal(policyRes.body.policy.remember_me_idle_hours, 24);
      assert.equal(policyRes.body.policy.max_sessions_per_user, 3);

      // Create non-admin staff user (role 3 = ดูข้อมูล, no sessions.manage)
      const created = await call(
        '/users',
        'POST',
        { username: 'staff1', name: 'พนักงาน 1', role_id: 3, active: true, password },
        adminCookie,
      );
      assert.equal(created.status, 201);
      staffUserId = created.body.id;

      const staffLogin = await call('/login', 'POST', { username: 'staff1', password }, '', {
        'x-forwarded-for': '192.168.10.21',
        'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Version/17.5 Mobile Safari/604.1',
      });
      assert.equal(staffLogin.status, 200);
      staffCookie = staffLogin.cookie;

      // Staff cannot view or update global sessions/policy
      assert.equal((await call('/sessions', 'GET', undefined, staffCookie)).status, 403);
      assert.equal((await call('/sessions/policy', 'GET', undefined, staffCookie)).status, 403);
      assert.equal(
        (await call('/sessions/policy', 'PUT', {
          idle_timeout_minutes: 60,
          absolute_timeout_hours: 12,
          remember_me_enabled: true,
          remember_me_days: 7,
          remember_me_idle_hours: 24,
          max_sessions_per_user: 3,
          warning_before_minutes: 5,
        }, staffCookie)).status,
        403,
      );
    });

    await t.test('policy update validation and persistence', async () => {
      // Invalid: warning >= idle
      const bad = await call(
        '/sessions/policy',
        'PUT',
        {
          idle_timeout_minutes: 15,
          absolute_timeout_hours: 12,
          remember_me_enabled: true,
          remember_me_days: 7,
          remember_me_idle_hours: 24,
          max_sessions_per_user: 3,
          warning_before_minutes: 15,
        },
        adminCookie,
      );
      assert.equal(bad.status, 400);

      // Valid update: max_sessions_per_user = 2
      const ok = await call(
        '/sessions/policy',
        'PUT',
        {
          idle_timeout_minutes: 90,
          absolute_timeout_hours: 10,
          remember_me_enabled: true,
          remember_me_days: 14,
          remember_me_idle_hours: 48,
          max_sessions_per_user: 2,
          warning_before_minutes: 5,
        },
        adminCookie,
      );
      assert.equal(ok.status, 200);
      assert.equal(ok.body.policy.idle_timeout_minutes, 90);
      assert.equal(ok.body.policy.max_sessions_per_user, 2);
    });

    await t.test('remember_me mode and max concurrent session eviction', async () => {
      const s2 = await call(
        '/login',
        'POST',
        { username: 'staff1', password, remember_me: true },
        '',
        { 'x-forwarded-for': '192.168.10.22' },
      );
      assert.equal(s2.status, 200);
      assert.equal(s2.body.remember_me, true);
      assert.ok(s2.body.absolute_expires_at - Date.now() > 13 * 24 * 60 * 60 * 1000);

      // Ensure staffCookie (device 1) has an older last_seen_at before logging in device 3
      await pool.query(
        `UPDATE sessions SET last_seen_at = now() - interval '10 minutes'
         WHERE user_id = $1 AND ip_address = '192.168.10.21'`,
        [staffUserId],
      );

      // Policy max_sessions_per_user is 2 -> 3rd login must evict device 1 (192.168.10.21)
      const s3 = await call(
        '/login',
        'POST',
        { username: 'staff1', password, remember_me: false },
        '',
        { 'x-forwarded-for': '192.168.10.23' },
      );
      assert.equal(s3.status, 200);

      const evictedCheck = await call('/me', 'GET', undefined, staffCookie);
      assert.equal(evictedCheck.status, 401);
      assert.equal(evictedCheck.body.code, 'evicted_max_sessions');

      // Device 2 and Device 3 remain active
      assert.equal((await call('/me', 'GET', undefined, s2.cookie)).status, 200);
      assert.equal((await call('/me', 'GET', undefined, s3.cookie)).status, 200);

      // Staff lists own sessions (sees 2) and revokes others
      const mine = await call('/sessions/mine', 'GET', undefined, s3.cookie);
      assert.equal(mine.status, 200);
      assert.equal(mine.body.items.length, 2);
      assert.equal(mine.body.items[0].is_current, true);

      const revokeOthers = await call('/sessions/mine/others', 'DELETE', undefined, s3.cookie);
      assert.equal(revokeOthers.status, 200);
      assert.equal(revokeOthers.body.revoked_count, 1);

      const s2After = await call('/me', 'GET', undefined, s2.cookie);
      assert.equal(s2After.status, 401);
      assert.equal(s2After.body.code, 'user_revoked');

      staffCookie = s3.cookie;
    });

    await t.test('throttled sliding renewal, explicit extend, idle and absolute expiry codes', async () => {
      const before = (await call('/me', 'GET', undefined, staffCookie)).body.session.expires_at;
      // Backdate last_seen_at by 2 minutes and expires by 20 minutes to trigger sliding renewal
      await pool.query(
        `UPDATE sessions SET last_seen_at = now() - interval '2 minutes', expires = $1
         WHERE user_id = $2 AND revoked_at IS NULL`,
        [Date.now() + 20 * 60_000, staffUserId],
      );
      const touched = await call('/me', 'GET', undefined, staffCookie);
      assert.equal(touched.status, 200);
      assert.ok(touched.body.session.expires_at > Date.now() + 60 * 60_000);
      assert.ok(touched.rawSetCookie.includes('session='));

      // Explicit /sessions/extend
      const extended = await call('/sessions/extend', 'POST', {}, staffCookie);
      assert.equal(extended.status, 200);
      assert.ok(extended.body.session.expires_at >= before - 60_000);

      // Idle timeout expired -> session_idle_expired
      await pool.query(
        `UPDATE sessions SET expires = $1 WHERE user_id = $2 AND revoked_at IS NULL`,
        [Date.now() - 1000, staffUserId],
      );
      const idleRes = await call('/me', 'GET', undefined, staffCookie);
      assert.equal(idleRes.status, 401);
      assert.equal(idleRes.body.code, 'session_idle_expired');

      // Absolute timeout expired -> session_absolute_expired
      const freshLogin = await call('/login', 'POST', { username: 'staff1', password });
      staffCookie = freshLogin.cookie;
      await pool.query(
        `UPDATE sessions SET absolute_expires = $1 WHERE user_id = $2 AND revoked_at IS NULL`,
        [Date.now() - 1000, staffUserId],
      );
      const absRes = await call('/me', 'GET', undefined, staffCookie);
      assert.equal(absRes.status, 401);
      assert.equal(absRes.body.code, 'session_absolute_expired');
    });

    await t.test('admin force-revoke session and auth audit trail', async () => {
      const fresh = await call('/login', 'POST', { username: 'staff1', password }, '', {
        'x-forwarded-for': '192.168.10.55',
      });
      staffCookie = fresh.cookie;

      // Trigger one failed login to verify failed-login audit (and no password leak)
      const wrong = await call('/login', 'POST', { username: 'staff1', password: 'wrong-password-123' }, '', {
        'x-forwarded-for': '192.168.10.99',
      });
      assert.equal(wrong.status, 401);

      const allSessions = await call('/sessions', 'GET', undefined, adminCookie);
      assert.equal(allSessions.status, 200);
      const staffSession = allSessions.body.items.find((item: any) => item.username === 'staff1');
      assert.ok(staffSession);
      assert.equal(staffSession.ip_address, '192.168.10.55');

      const kick = await call(`/sessions/${staffSession.id}`, 'DELETE', undefined, adminCookie);
      assert.equal(kick.status, 200);

      const kickedCheck = await call('/me', 'GET', undefined, staffCookie);
      assert.equal(kickedCheck.status, 401);
      assert.equal(kickedCheck.body.code, 'admin_revoked');

      const audit = await call('/audit', 'GET', undefined, adminCookie);
      const actions = new Set(audit.body.items.map((item: any) => item.action));
      assert.ok(actions.has('เข้าสู่ระบบ'));
      assert.ok(actions.has('เข้าสู่ระบบไม่สำเร็จ'));
      assert.ok(actions.has('แก้ไขนโยบายเซสชัน'));
      assert.ok(actions.has('ยกเลิกเซสชันผู้ใช้'));
      assert.ok(!JSON.stringify(audit.body).includes('wrong-password-123'));
    });

    await t.test('rate limit separates client IPs behind trusted proxy', async () => {
      for (let i = 0; i < 10; i++) {
        const res = await call('/login', 'POST', { username: 'staff1', password: 'bad-password-000' }, '', {
          'x-forwarded-for': '192.168.50.1',
        });
        assert.equal(res.status, 401);
      }
      const blocked = await call('/login', 'POST', { username: 'staff1', password }, '', {
        'x-forwarded-for': '192.168.50.1',
      });
      assert.equal(blocked.status, 429);

      // Another factory computer (different X-Forwarded-For IP) is NOT blocked!
      const otherPc = await call('/login', 'POST', { username: 'staff1', password }, '', {
        'x-forwarded-for': '192.168.50.2',
      });
      assert.equal(otherPc.status, 200);
    });
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
    await pool.end();
    await adminPool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await adminPool.end();
  }
});
