import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  analyzeRailItems,
  buildWeekDays,
  formatColorTemp,
  getKilnStatus,
  partitionKilns,
  selectOverviewRailItems,
  validateUploadFiles,
  type KilnLike,
  type RailDisplayEntry,
} from '../src/lib/kiln.ts';

test('getKilnStatus enforces 4 non-colliding priority statuses (disabled > paused > firing > available)', () => {
  const active: KilnLike = { id: 1, name: 'เตา 1', capacitySqm: 30, rails: 2, active: true };
  const paused: KilnLike = { ...active, paused: { since: '2026-12-01T08:00:00+07:00', reason: 'เช็กเตา', by: 'op' } };
  const disabled: KilnLike = { ...active, id: 5, name: 'เตา 5', active: false };
  const activeRound = { id: 10, kilnId: 1, rail: 1, startedAt: '2026-12-01T08:00:00+07:00', loads: [], logs: [] };

  assert.equal(getKilnStatus(active, []), 'available');
  assert.equal(getKilnStatus(active, [activeRound]), 'firing');
  assert.equal(getKilnStatus(paused, [activeRound]), 'paused');
  assert.equal(getKilnStatus(disabled, []), 'disabled');

  const { active: actList, disabled: disList } = partitionKilns([
    disabled,
    { ...active, id: 7, name: 'เตา 7', active: false },
    { ...active, id: 3, name: 'เตา 3' },
    active,
  ]);
  assert.deepEqual(actList.map((k) => k.id), [1, 3]);
  assert.deepEqual(disList.map((k) => k.id), [5, 7]);
});

test('analyzeRailItems computes sqm vs capacitySqm, missing rate, color temperature mismatch, and O/R mismatch', () => {
  const entryA: RailDisplayEntry = {
    sourceId: 'order:1',
    reference: 'OD-1',
    name: '2×8',
    color: 'ขาวครีม',
    pieces: 1000,
    rate: 50,
    colorTempMin: 1235,
    colorTempMax: null,
    atmosphere: 'O',
  };
  const entryB: RailDisplayEntry = {
    sourceId: 'order:2',
    reference: 'OD-2',
    name: '4×4',
    color: 'ดำ',
    pieces: 600,
    rate: 50,
    colorTempMin: 1180,
    colorTempMax: null,
    atmosphere: 'R',
  };
  // Single entry: 1000 / 50 = 20 sqm <= 30, no warnings
  const single = analyzeRailItems([entryA], 30);
  assert.equal(single.totalPieces, 1000);
  assert.equal(single.totalSqm, 20);
  assert.equal(single.overCapacity, false);
  assert.equal(single.tempMismatch, false);
  assert.equal(single.atmosphereMismatch, false);
  assert.equal(single.warnings.length, 0);

  // Mixed entries: 20 + 12 = 32 sqm > 30, temp mismatch (1235 vs 1180), atmosphere mismatch (O vs R)
  const mixed = analyzeRailItems([entryA, entryB], 30);
  assert.equal(mixed.totalSqm, 32);
  assert.equal(mixed.overCapacity, true);
  assert.equal(mixed.tempMismatch, true);
  assert.equal(mixed.atmosphereMismatch, true);
  assert.equal(mixed.warnings.length, 3);

  // Missing rate flags missingRate warning without NaN
  const noRate = analyzeRailItems([{ ...entryA, rate: 0 }], 30);
  assert.equal(noRate.missingRate, true);
  assert.equal(noRate.totalSqm, 0);
  assert.ok(noRate.warnings.some((w) => w.includes('อัตรา')));

  assert.equal(formatColorTemp(1195, 1200), '1195–1200 °C');
  assert.equal(formatColorTemp(1235, null), '1235 °C');
  assert.equal(formatColorTemp(null, null), 'ไม่ระบุอุณหภูมิ');
});

test('selectOverviewRailItems never sums future dates with today plans or reserved items', () => {
  const sourceMap = new Map([
    ['order:1', { sourceId: 'order:1', reference: 'OD-1', name: '2×8', color: 'ขาวครีม', rate: 50, colorTempMin: 1235, colorTempMax: null, atmosphere: 'O' as const }],
    ['order:2', { sourceId: 'order:2', reference: 'OD-2', name: '4×4', color: 'ดำ', rate: 50, colorTempMin: 1180, colorTempMax: null, atmosphere: 'R' as const }],
  ]);

  // Day 1 (today: 2026-12-01) has 20 sqm of order:1, Day 3 (2026-12-03) has 25 sqm of order:2
  const state: any = {
    rounds: [],
    reservations: [],
    plans: [
      { id: 1, sourceId: 'order:1', kilnId: 1, rail: 2, date: '2026-12-01', pieces: 1000, unit: 'pieces', input: 1000, temperature: 1235 },
      { id: 2, sourceId: 'order:2', kilnId: 1, rail: 2, date: '2026-12-03', pieces: 1250, unit: 'pieces', input: 1250, temperature: 1180 },
    ],
  };

  const todayView = selectOverviewRailItems(state, sourceMap, 1, 2, '2026-12-01');
  assert.equal(todayView.mode, 'today-plans');
  assert.equal(todayView.entries.length, 1);
  assert.equal(todayView.entries[0].sourceId, 'order:1');
  assert.equal(todayView.upcomingPlanCount, 1);
  const analysis = analyzeRailItems(todayView.entries, 30);
  assert.equal(analysis.overCapacity, false);
  assert.equal(analysis.tempMismatch, false);

  // If no today plan exists, shows only the earliest future date (not mixing multiple future dates)
  const futureOnlyState: any = {
    rounds: [],
    reservations: [],
    plans: [
      { id: 2, sourceId: 'order:1', kilnId: 1, rail: 2, date: '2026-12-03', pieces: 1000, unit: 'pieces', input: 1000, temperature: 1235 },
      { id: 3, sourceId: 'order:2', kilnId: 1, rail: 2, date: '2026-12-05', pieces: 1000, unit: 'pieces', input: 1000, temperature: 1180 },
    ],
  };
  const preview = selectOverviewRailItems(futureOnlyState, sourceMap, 1, 2, '2026-12-01');
  assert.equal(preview.mode, 'future-preview');
  assert.equal(preview.dateLabel, '2026-12-03');
  assert.equal(preview.entries.length, 1);
});

test('buildWeekDays returns 7 consecutive ISO dates and validateUploadFiles enforces max 3 images, type, and 8 MiB limit', () => {
  const days = buildWeekDays('2026-12-01', 7);
  assert.equal(days.length, 7);
  assert.equal(days[0].iso, '2026-12-01');
  assert.equal(days[6].iso, '2026-12-07');

  assert.equal(validateUploadFiles([{ type: 'image/jpeg', size: 1024 }], 2), null);
  assert.match(validateUploadFiles([{ type: 'image/jpeg', size: 1024 }], 3) || '', /3/);
  assert.match(validateUploadFiles([{ type: 'application/pdf', size: 1024 }], 0) || '', /JPEG|PNG|WebP/);
  assert.match(validateUploadFiles([{ type: 'image/png', size: 9 * 1024 * 1024 }], 0) || '', /8/);
});

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

test('kiln UI exposes exactly 4 tabs, QC page exposes 3 unified tabs, and none use window.alert/window.confirm', () => {
  const kilnDir = join(import.meta.dirname, '..', 'src', 'components', 'kiln');
  const qcDir = join(import.meta.dirname, '..', 'src', 'components', 'qc-documents');
  const panelSource = readFileSync(join(kilnDir, 'panel.tsx'), 'utf8');
  assert.match(panelSource, /\['ภาพรวม',\s*'วางแผน',\s*'ประวัติ',\s*'ตั้งค่า'\]/);
  assert.doesNotMatch(panelSource, /รอบเผาและไฟ|รายงาน/);

  const qcPageSource = readFileSync(join(qcDir, 'page.tsx'), 'utf8');
  assert.match(qcPageSource, /ใบตรวจสอบคุณภาพ \(LT-PD-S-01\)/);
  assert.match(qcPageSource, /จัดสรรออเดอร์ \/ รับสต็อก/);
  assert.match(qcPageSource, /ซ่อม \/ เผาซ้ำ/);
  assert.match(qcPageSource, /UnloadSummaryCard/);

  const plannerSource = readFileSync(join(kilnDir, 'planner.tsx'), 'utf8');
  assert.match(plannerSource, /min=\{unit === 'sqm' \? '0\.001' : '1'\}/, 'pieces mode must use integer min=1 with step=1');

  for (const dir of [kilnDir, qcDir]) {
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.tsx') && !file.endsWith('.ts')) continue;
      const content = readFileSync(join(dir, file), 'utf8');
      assert.doesNotMatch(content, /\bwindow\.(alert|confirm)\b/, `${file} must use System-Wide Alert`);
    }
  }
});
