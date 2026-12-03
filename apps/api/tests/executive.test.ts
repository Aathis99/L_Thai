import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveExecutiveRange } from '../src/executive/time.js';
import { executivePermissions } from '../src/executive/routes.js';

test('executivePermissions defines read-only executive overview permission', () => {
  assert.deepEqual(Object.keys(executivePermissions), ['executive.read']);
});

test('resolveExecutiveRange resolves today, week, month, quarter, and year in +07:00', () => {
  const now = new Date('2026-12-02T15:30:00+07:00');

  const today = resolveExecutiveRange({ preset: 'today' }, now);
  assert.equal(today.preset, 'today');
  assert.equal(today.from, '2026-12-02T00:00:00+07:00');
  assert.equal(today.to, '2026-12-02T23:59:59.999+07:00');
  assert.equal(today.previousFrom, '2026-12-01T00:00:00+07:00');
  assert.equal(today.previousTo, '2026-12-01T23:59:59.999+07:00');
  assert.equal(today.timeMode, 'full-day');
  assert.deepEqual(today.intradayFallbackStages, []);

  // 2026-12-02 is Wednesday -> ISO week Mon 2026-11-30 to Sun 2026-12-06
  const week = resolveExecutiveRange({ preset: 'week' }, now);
  assert.equal(week.fromDay, '2026-11-30');
  assert.equal(week.toDay, '2026-12-06');
  assert.equal(week.previousFromDay, '2026-11-23');
  assert.equal(week.previousToDay, '2026-11-29');
  assert.equal(week.timeMode, 'full-day');

  // March 2026 -> previous month is February 2026 (28 days)
  const march = resolveExecutiveRange({ preset: 'month' }, new Date('2026-03-15T10:00:00+07:00'));
  assert.equal(march.fromDay, '2026-03-01');
  assert.equal(march.toDay, '2026-03-31');
  assert.equal(march.previousFromDay, '2026-02-01');
  assert.equal(march.previousToDay, '2026-02-28');

  // Q4 2026 -> previous quarter is Q3 2026
  const quarter = resolveExecutiveRange({ preset: 'quarter' }, now);
  assert.equal(quarter.fromDay, '2026-10-01');
  assert.equal(quarter.toDay, '2026-12-31');
  assert.equal(quarter.previousFromDay, '2026-07-01');
  assert.equal(quarter.previousToDay, '2026-09-30');

  const year = resolveExecutiveRange({ preset: 'year' }, now);
  assert.equal(year.fromDay, '2026-01-01');
  assert.equal(year.toDay, '2026-12-31');
  assert.equal(year.previousFromDay, '2025-01-01');
  assert.equal(year.previousToDay, '2025-12-31');
});

test('resolveExecutiveRange handles custom intraday same-day and multi-day ranges', () => {
  const intraday = resolveExecutiveRange({
    preset: 'custom',
    from: '2026-12-02T08:00:00+07:00',
    to: '2026-12-02T12:00:59.999+07:00',
  });
  assert.equal(intraday.timeMode, 'intraday');
  assert.deepEqual(intraday.intradayFallbackStages, ['pressing', 'glazing']);
  assert.equal(intraday.previousFrom, '2026-12-01T08:00:00+07:00');
  assert.equal(intraday.previousTo, '2026-12-01T12:00:59.999+07:00');

  const multiDay = resolveExecutiveRange({
    preset: 'custom',
    from: '2026-12-01T00:00:00+07:00',
    to: '2026-12-03T23:59:59.999+07:00',
  });
  assert.equal(multiDay.timeMode, 'full-day');
  assert.deepEqual(multiDay.intradayFallbackStages, []);
  assert.equal(multiDay.previousFromDay, '2026-11-28');
  assert.equal(multiDay.previousToDay, '2026-11-30');
});

test('resolveExecutiveRange rejects invalid presets, missing custom bounds, inverted ranges, and non-+07:00 timestamps', () => {
  assert.throws(() => resolveExecutiveRange({ preset: 'decade' }), { status: 400 });
  assert.throws(() => resolveExecutiveRange({ preset: 'custom', from: '2026-12-02T08:00:00+07:00' }), { status: 400 });
  assert.throws(() => resolveExecutiveRange({
    preset: 'custom',
    from: '2026-12-02T15:00:00+07:00',
    to: '2026-12-02T08:00:00+07:00',
  }), { status: 400 });
  assert.throws(() => resolveExecutiveRange({
    preset: 'custom',
    from: '2026-12-02T08:00:00Z',
    to: '2026-12-02T12:00:00Z',
  }), { status: 400 });
});
