import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import {
  authNoticeFromCode,
  formatBangkokDateTime24h,
  formatBangkokTime24h,
  formatCountdownMmSs,
  formatDurationThai,
  isNearAbsoluteExpiry,
  type SessionMeta,
} from '../src/lib/sessions.ts';

test('session time formatters strictly enforce 24-hour Thailand time without AM/PM', () => {
  // 2026-12-10T16:05:00Z = 2026-12-10 23:05 Asia/Bangkok
  const lateEvening = '2026-12-10T16:05:00.000Z';
  const formatted = formatBangkokDateTime24h(lateEvening);
  assert.match(formatted, /23:05/);
  assert.doesNotMatch(formatted, /AM|PM/i);

  // 2026-12-09T17:08:00Z = 2026-12-10 00:08 Asia/Bangkok
  const midnight = '2026-12-09T17:08:00.000Z';
  const timeOnly = formatBangkokTime24h(midnight);
  assert.match(timeOnly, /00:08/);
  assert.doesNotMatch(timeOnly, /AM|PM/i);
});

test('countdown and duration formatting helpers', () => {
  assert.equal(formatCountdownMmSs(0), '00:00');
  assert.equal(formatCountdownMmSs(5 * 60_000), '05:00');
  assert.equal(formatCountdownMmSs(65_100), '01:06');
  assert.equal(formatDurationThai(45), '45 นาที');
  assert.equal(formatDurationThai(120), '2 ชั่วโมง');
  assert.equal(formatDurationThai(135), '2 ชม. 15 นาที');
});

test('authNoticeFromCode maps every session revocation and expiry code clearly', () => {
  assert.equal(authNoticeFromCode('session_idle_expired')?.tone, 'warning');
  assert.equal(authNoticeFromCode('session_absolute_expired')?.tone, 'warning');
  assert.equal(authNoticeFromCode('admin_revoked')?.tone, 'error');
  assert.equal(authNoticeFromCode('evicted_max_sessions')?.tone, 'warning');
  assert.equal(authNoticeFromCode('cross_tab_logout')?.tone, 'info');
  assert.equal(authNoticeFromCode('password_changed')?.tone, 'info');
  assert.equal(authNoticeFromCode('account_disabled')?.tone, 'error');
  assert.equal(authNoticeFromCode(undefined, undefined), null);
});

test('isNearAbsoluteExpiry distinguishes idle expiry from absolute ceiling', () => {
  const now = 1_700_000_000_000;
  const base: SessionMeta = {
    id: 1,
    created_at: new Date(now).toISOString(),
    last_seen_at: new Date(now).toISOString(),
    expires_at: now + 3 * 60_000,
    absolute_expires_at: now + 6 * 3_600_000,
    remember_me: false,
    device_label: 'Chrome · Windows',
    ip_address: '127.0.0.1',
    idle_timeout_minutes: 120,
    warning_before_minutes: 5,
  };
  assert.equal(isNearAbsoluteExpiry(base, now), false);
  assert.equal(
    isNearAbsoluteExpiry({ ...base, absolute_expires_at: now + 3 * 60_000 + 20_000 }, now),
    true,
  );
});

test('session UI components obey 24-hour time rule (no datetime-local or time inputs)', () => {
  const files = [
    '../src/components/sessions/panel.tsx',
    '../src/components/sessions/my-sessions-dialog.tsx',
    '../src/components/sessions/session-warning-dialog.tsx',
  ];
  for (const rel of files) {
    const src = readFileSync(resolve(import.meta.dirname, rel), 'utf8');
    assert.doesNotMatch(src, /type\s*=\s*["'](datetime-local|time)["']/);
  }
});
