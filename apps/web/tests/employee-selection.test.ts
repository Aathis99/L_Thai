import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import {
  computeLiveSlotPreview,
  filterSelectableEmployees,
  formatPolicyUpdatedAtBangkok,
  normalizeEmployeeOption,
  resolveHistoricalOption,
  type PolicyPositionOption,
  type SelectableEmployee,
} from '../src/lib/employee-selection.ts';

const samplePositions: PolicyPositionOption[] = [
  { id: 1, name: 'คนงาน', active_employee_count: 2 },
  { id: 2, name: 'STAFF', active_employee_count: 1 },
  { id: 3, name: 'Dev', active_employee_count: 1 },
  { id: 4, name: 'ผู้บริหาร', active_employee_count: 1 },
];

const sampleEmployees: SelectableEmployee[] = [
  { id: 10, code: 'W001', name: 'นายสมชาย ใจดี', department: 'ฝ่ายผลิต', position_id: 1, position_name: 'คนงาน', active: true },
  { id: 11, code: 'W002', name: 'นางสมหญิง มีสุข', department: 'ฝ่ายผลิต', position_id: 1, position_name: 'คนงาน', active: true },
  { id: 12, code: 'S001', name: 'น.ส.สุภา จัดการ', department: 'STAFF', position_id: 2, position_name: 'STAFF', active: true },
  { id: 13, code: 'D001', name: 'นายเดฟ พัฒนา', department: '', position_id: 3, position_name: 'Dev', active: true },
  { id: 14, code: 'E001', name: 'นายบอส บริหาร', department: 'บริหาร', position_id: 4, position_name: 'ผู้บริหาร', active: true },
  { id: 15, code: 'N001', name: 'นายใหม่ ยังไม่ระบุ', department: '', position_id: null, position_name: '', active: true },
];

test('filterSelectableEmployees matches code, Thai name, position, department, and multi-token queries', () => {
  assert.deepEqual(
    filterSelectableEmployees(sampleEmployees, 'w001').map((e) => e.id),
    [10],
  );
  assert.deepEqual(
    filterSelectableEmployees(sampleEmployees, 'สมชาย คนงาน').map((e) => e.id),
    [10],
  );
  assert.deepEqual(
    filterSelectableEmployees(sampleEmployees, 'STAFF').map((e) => e.id),
    [12],
  );
  assert.equal(filterSelectableEmployees(sampleEmployees, '   ').length, sampleEmployees.length);
  assert.equal(filterSelectableEmployees(sampleEmployees, 'ไม่พบชื่อนี้').length, 0);
});

test('computeLiveSlotPreview enforces global exclusions, allow_positions, position_id=NULL, and overrides', () => {
  // Global mode excludes Dev(3) & ผู้บริหาร(4), retains คนงาน(1), STAFF(2), and unassigned(null)
  const globalPreview = computeLiveSlotPreview(
    [3, 4],
    { slot_key: 'raw_clay.issue', mode: 'global', allowed_position_ids: [] },
    sampleEmployees,
    samplePositions,
  );
  assert.deepEqual(
    globalPreview.employees.map((e) => e.id),
    [10, 11, 12, 15],
  );
  assert.match(globalPreview.ruleLabel, /Dev/);
  assert.match(globalPreview.ruleLabel, /ผู้บริหาร/);
  assert.deepEqual(globalPreview.overridingGlobalPositionNames, []);

  // allow_positions mode restricts strictly to คนงาน(1), excluding unassigned(null) too
  const workersOnly = computeLiveSlotPreview(
    [3, 4],
    { slot_key: 'milling.batch', mode: 'allow_positions', allowed_position_ids: [1] },
    sampleEmployees,
    samplePositions,
  );
  assert.deepEqual(
    workersOnly.employees.map((e) => e.id),
    [10, 11],
  );
  assert.equal(workersOnly.ruleLabel, 'เฉพาะตำแหน่ง: คนงาน');

  // Per-slot override explicitly allowing ผู้บริหาร(4) reports override warning
  const overrideExec = computeLiveSlotPreview(
    [3, 4],
    { slot_key: 'shipping.approver', mode: 'allow_positions', allowed_position_ids: [2, 4] },
    sampleEmployees,
    samplePositions,
  );
  assert.deepEqual(
    overrideExec.employees.map((e) => e.id),
    [12, 14],
  );
  assert.deepEqual(overrideExec.overridingGlobalPositionNames, ['ผู้บริหาร']);
});

test('resolveHistoricalOption and normalizeEmployeeOption preserve historical employee identity', () => {
  const workersOnly = sampleEmployees.slice(0, 2);
  assert.equal(resolveHistoricalOption(workersOnly, 10), null);
  const historical = resolveHistoricalOption(workersOnly, 14, { name: 'นายบอส บริหาร', code: 'E001', position_name: 'ผู้บริหาร' });
  assert.ok(historical);
  assert.equal(historical.id, 14);
  assert.equal(historical.historical, true);
  assert.equal(historical.name, 'นายบอส บริหาร');

  const normalized = normalizeEmployeeOption({ id: 99, code: 'P99', prefix: 'นาย', first_name: 'เอก', last_name: 'ชัย' });
  assert.equal(normalized.name, 'นาย เอก ชัย');
  assert.equal(normalized.code, 'P99');
});

test('policy timestamp formatter strictly uses 24-hour Thailand time without AM/PM and components have no native time inputs', () => {
  const late = formatPolicyUpdatedAtBangkok('2026-12-11T16:45:00.000Z');
  assert.match(late, /23:45/);
  assert.doesNotMatch(late, /AM|PM/i);

  for (const rel of [
    'src/components/ui/employee-picker.tsx',
    'src/components/employee-selection/panel.tsx',
    'src/lib/employee-selection.ts',
  ]) {
    const content = readFileSync(resolve(process.cwd(), rel), 'utf8');
    assert.doesNotMatch(content, /type=["'](time|datetime-local)["']/, `${rel} must not use native time/datetime-local input`);
  }
});
