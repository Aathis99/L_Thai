import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bangkokDaysAgo,
  bangkokTodayDate,
  buildPaginationSlots,
  paginateSlice,
  resolveQuickRange,
} from '../src/lib/pagination.ts';

test('bangkokTodayDate and resolveQuickRange compute Asia/Bangkok (+07:00) calendar dates', () => {
  // 2026-12-03T18:30:00Z is 2026-12-04T01:30:00+07:00 in Bangkok
  const utcEvening = new Date('2026-12-03T18:30:00Z');
  assert.equal(bangkokTodayDate(utcEvening), '2026-12-04');
  assert.equal(bangkokDaysAgo(7, utcEvening), '2026-11-28');
  assert.deepEqual(resolveQuickRange('7d', utcEvening), { from: '2026-11-28', to: '2026-12-04' });
  assert.deepEqual(resolveQuickRange('30d', utcEvening), { from: '2026-11-05', to: '2026-12-04' });
  assert.deepEqual(resolveQuickRange('all', utcEvening), { from: '', to: '' });
});

test('buildPaginationSlots produces compact slots with ellipses for large page counts', () => {
  assert.deepEqual(buildPaginationSlots(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(buildPaginationSlots(1, 20), [1, 2, 'ellipsis', 20]);
  assert.deepEqual(buildPaginationSlots(10, 20), [1, 'ellipsis', 9, 10, 11, 'ellipsis', 20]);
  assert.deepEqual(buildPaginationSlots(20, 20), [1, 'ellipsis', 19, 20]);
});

test('paginateSlice slices and clamps out-of-range pages accurately', () => {
  const rows = Array.from({ length: 53 }, (_, i) => i + 1);
  const p1 = paginateSlice(rows, 1, 25);
  assert.equal(p1.page, 1);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.items.length, 25);
  assert.equal(p1.items[0], 1);
  assert.equal(p1.items[24], 25);

  const pClamped = paginateSlice(rows, 99, 25);
  assert.equal(pClamped.page, 3);
  assert.deepEqual(pClamped.items, [51, 52, 53]);
});
