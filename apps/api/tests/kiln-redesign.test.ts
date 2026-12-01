import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  emptyState,
  normalizeKilnState,
  transition,
  sourceInfo,
  type Item,
  type Model,
} from '../src/kiln-prototype/model.js';

const day = '2026-12-01';
const at = (time: string) => `${day}T${time}:00+07:00`;

function liveItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'order:1',
    orderKey: 'order:1',
    reference: 'OD-2569-001',
    name: '2×8 แผ่นเรียบ',
    clay: 'ขาว',
    color: 'ขาวครีม',
    purpose: 'customer',
    target: 1000,
    rate: 50,
    ready: 1000,
    readyOn: '2026-11-30',
    accepted: ['A+'],
    synthetic: false,
    colorTempMin: 1235,
    colorTempMax: null,
    atmosphere: 'O',
    ...overrides,
  };
}

function liveState(items: Item[] = [liveItem()]): Model {
  return normalizeKilnState(emptyState(items));
}

test('normalizeKilnState upgrades legacy 7-kiln state to kilns 1-8 with 30 sqm, 2 rails, 5 & 7 disabled, and A+ stock grade', () => {
  const legacy: any = {
    version: 1,
    nextId: 1,
    items: [liveItem()],
    kilns: [1, 2, 3, 4, 5, 6, 8].map((id) => ({ id, name: `เตา ${id}` })),
    plans: [],
    reservations: [],
    rounds: [],
    qcs: [],
    repairReady: [],
    allocations: [],
    stockGrades: [],
    railsReady: [],
  };
  const next = normalizeKilnState(legacy);
  assert.deepEqual(next.kilns.map((k) => k.id), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(
    next.kilns.filter((k) => !k.active).map((k) => k.id),
    [5, 7],
  );
  for (const kiln of next.kilns) {
    assert.equal(kiln.capacitySqm, 30);
    assert.equal(kiln.rails, 2);
  }
  assert.ok(next.stockGrades.includes('A+'));

  // Preserves custom configuration once already configured
  const customized = transition(next, { op: 'kiln-config', kilnId: 5, active: true, capacitySqm: 35 });
  const normalizedAgain = normalizeKilnState(customized);
  const kiln5 = normalizedAgain.kilns.find((k) => k.id === 5)!;
  assert.equal(kiln5.active, true);
  assert.equal(kiln5.capacitySqm, 35);
});

test('kiln-config updates capacity and active flag, and rejects disabling with active round, reservations, or uncancelled plans', () => {
  let s = liveState();
  // Reject invalid capacity
  assert.throws(() => transition(s, { op: 'kiln-config', kilnId: 1, capacitySqm: 0 }), /ความจุ|ขนาด/);
  assert.throws(() => transition(s, { op: 'kiln-config', kilnId: 1, capacitySqm: -5 }), /ความจุ|ขนาด/);

  // Update capacity
  s = transition(s, { op: 'kiln-config', kilnId: 1, capacitySqm: 28.5 });
  assert.equal(s.kilns.find((k) => k.id === 1)!.capacitySqm, 28.5);

  // Plan on kiln 2 blocks disabling kiln 2
  s = transition(s, { op: 'plan', sourceId: 'order:1', kilnId: 2, rail: 1, date: day, unit: 'pieces', input: 100, pieces: 100 });
  assert.throws(() => transition(s, { op: 'kiln-config', kilnId: 2, active: false }), /แผน|ค้าง|ปิดใช้งาน/);

  // Cancel plan -> now disabling succeeds
  s = transition(s, { op: 'plan-cancel', planId: s.plans[0].id });
  s = transition(s, { op: 'kiln-config', kilnId: 2, active: false });
  assert.equal(s.kilns.find((k) => k.id === 2)!.active, false);

  // Cannot plan on disabled kiln
  assert.throws(
    () => transition(s, { op: 'plan', sourceId: 'order:1', kilnId: 5, rail: 1, date: day, unit: 'pieces', input: 100, pieces: 100 }),
    /ปิดใช้งาน/,
  );

  // Active firing round blocks disabling kiln
  let firing = liveState();
  firing = transition(firing, { op: 'plan', sourceId: 'order:1', kilnId: 1, rail: 1, date: day, unit: 'pieces', input: 200, pieces: 200 });
  firing = transition(firing, { op: 'start', kilnId: 1, rail: 1, at: at('08:00'), planLoads: [{ planId: firing.plans[0].id, pieces: 200 }] });
  assert.throws(() => transition(firing, { op: 'kiln-config', kilnId: 1, active: false }), /กำลังเผา|ค้าง|ปิดใช้งาน/);
});

test('kiln-pause and kiln-resume allow planning/reserving while paused, block start and unload-summary, and restore prior status', () => {
  let s = liveState();
  s = transition(s, { op: 'kiln-pause', kilnId: 1, reason: 'ตรวจหัวเตา' }, { actor: 'chief', now: at('07:30') });
  assert.equal(s.kilns.find((k) => k.id === 1)!.paused?.reason, 'ตรวจหัวเตา');
  assert.equal(s.kilns.find((k) => k.id === 1)!.paused?.by, 'chief');

  // Cannot pause a disabled kiln
  assert.throws(() => transition(s, { op: 'kiln-pause', kilnId: 5, reason: 'test' }), /ปิดใช้งาน/);

  // Planning and reserving on paused kiln are still allowed
  s = transition(s, { op: 'plan', sourceId: 'order:1', kilnId: 1, rail: 1, date: day, unit: 'pieces', input: 150, pieces: 150 });
  s = transition(s, { op: 'reserve', planId: s.plans[0].id, pieces: 150 });

  // Start is blocked while paused
  assert.throws(() => transition(s, { op: 'start', kilnId: 1, rail: 1, at: at('08:00') }), /หยุดเตา|พัก/);

  // Resume allows start
  s = transition(s, { op: 'kiln-resume', kilnId: 1 });
  assert.equal(s.kilns.find((k) => k.id === 1)!.paused, undefined);
  s = transition(s, { op: 'start', kilnId: 1, rail: 1, at: at('08:00') });
  const roundId = s.rounds[0].id;

  // Pause while firing blocks unload-summary until resumed
  s = transition(s, { op: 'kiln-pause', kilnId: 1, reason: 'เช็กอุณหภูมิ' }, { actor: 'chief', now: at('10:00') });
  assert.throws(
    () => transition(s, { op: 'unload-summary', roundId, at: at('14:00'), overall: 'good', colorResult: 'match', note: '' }, { actor: 'chief', now: at('14:00') }),
    /หยุดเตา|พัก/,
  );

  s = transition(s, { op: 'kiln-resume', kilnId: 1 });
  s = transition(
    s,
    { op: 'unload-summary', roundId, at: at('14:00'), overall: 'good', colorResult: 'match', note: 'สีสวยสม่ำเสมอ' },
    { actor: 'chief', now: at('14:00'), imageIds: [11, 12] },
  );
  assert.equal(s.rounds[0].stoppedAt, at('14:00'));
  assert.equal(s.rounds[0].withdrawnAt, at('14:00'));
  assert.equal(s.rounds[0].unloadedAt, at('14:00'));
  assert.deepEqual(s.rounds[0].unloadSummary, {
    overall: 'good',
    colorResult: 'match',
    note: 'สีสวยสม่ำเสมอ',
    imageIds: [11, 12],
    recordedAt: at('14:00'),
    recordedBy: 'chief',
  });
});

test('plan-edit allows changing kiln/rail when unreserved, rejects when reserved, and live start combines reserved + planLoads without thermal range blocking', () => {
  let s = liveState([
    liveItem({ id: 'order:1', orderKey: 'order:1', colorTempMin: 1235, atmosphere: 'O', ready: 600 }),
    liveItem({ id: 'order:2', orderKey: 'order:2', reference: 'OD-2569-002', color: 'ดำด้าน', colorTempMin: 1180, atmosphere: 'R', ready: 400 }),
  ]);

  // Plan without temperature field and with NO clayRange/colorRange/shapeRange
  s = transition(s, { op: 'plan', sourceId: 'order:1', kilnId: 1, rail: 1, date: day, unit: 'pieces', input: 300, pieces: 300 });
  assert.equal(s.plans[0].kilnId, 1);

  // Move unreserved plan to kiln 2 rail 2 via plan-edit
  s = transition(s, { op: 'plan-edit', planId: s.plans[0].id, kilnId: 2, rail: 2, date: day, pieces: 350 });
  assert.equal(s.plans[0].kilnId, 2);
  assert.equal(s.plans[0].rail, 2);
  assert.equal(s.plans[0].pieces, 350);

  // Reject moving plan to disabled kiln
  assert.throws(
    () => transition(s, { op: 'plan-edit', planId: s.plans[0].id, kilnId: 7, rail: 1, date: day, pieces: 350 }),
    /ปิดใช้งาน/,
  );

  // Reserve 100 of plan 1 -> now plan-edit cannot change kiln/rail
  s = transition(s, { op: 'reserve', planId: s.plans[0].id, pieces: 100 });
  assert.throws(
    () => transition(s, { op: 'plan-edit', planId: s.plans[0].id, kilnId: 3, rail: 1, date: day, pieces: 350 }),
    /ย้ายราง|เตรียม/,
  );

  // Plan order:2 (different temp & atmosphere) on same rail 2/2
  s = transition(s, { op: 'plan', sourceId: 'order:2', kilnId: 2, rail: 2, date: day, unit: 'pieces', input: 200, pieces: 200 });
  const plan1Id = s.plans[0].id;
  const plan2Id = s.plans[1].id;

  // Reject exceeding plan remainder in planLoads without mutating state
  const beforeInvalid = JSON.stringify(s);
  assert.throws(
    () => transition(s, { op: 'start', kilnId: 2, rail: 2, at: at('09:00'), planLoads: [{ planId: plan1Id, pieces: 251 }] }),
    /เกินแผน/,
  );
  assert.equal(JSON.stringify(s), beforeInvalid);

  // Direct start combining existing reserved (100 of order:1) + 150 more from plan 1 + 200 from plan 2 (mixed temp/O-R is non-blocking!)
  s = transition(s, {
    op: 'start',
    kilnId: 2,
    rail: 2,
    at: at('09:00'),
    planLoads: [
      { planId: plan1Id, pieces: 150 },
      { planId: plan2Id, pieces: 200 },
    ],
  });
  assert.equal(s.rounds.length, 1);
  assert.equal(s.rounds[0].loads.reduce((sum, l) => sum + l.pieces, 0), 450);
  assert.equal(s.rounds[0].atmosphere, 'mixed');
  assert.equal(sourceInfo(s, 'order:1').available, 350);
  assert.equal(sourceInfo(s, 'order:2').available, 200);
});

test('unload-summary validates timestamp, enum fields, and max 3 images', () => {
  let s = liveState();
  s = transition(s, { op: 'plan', sourceId: 'order:1', kilnId: 1, rail: 1, date: day, unit: 'pieces', input: 100, pieces: 100 });
  s = transition(s, { op: 'start', kilnId: 1, rail: 1, at: at('10:00'), planLoads: [{ planId: s.plans[0].id, pieces: 100 }] });
  const roundId = s.rounds[0].id;

  assert.throws(
    () => transition(s, { op: 'unload-summary', roundId, at: at('09:59'), overall: 'good', colorResult: 'match' }),
    /เวลา/,
  );
  assert.throws(
    () => transition(s, { op: 'unload-summary', roundId, at: at('12:00'), overall: 'bad', colorResult: 'match' }),
    /ผลรวม/,
  );
  assert.throws(
    () => transition(s, { op: 'unload-summary', roundId, at: at('12:00'), overall: 'fair', colorResult: 'wrong' }),
    /สี/,
  );
  assert.throws(
    () => transition(s, { op: 'unload-summary', roundId, at: at('12:00'), overall: 'fair', colorResult: 'slight' }, { imageIds: [1, 2, 3, 4] }),
    /3/,
  );
});
