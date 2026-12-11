import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import pg from 'pg';
import { createApplication } from '../src/app.js';
import { migrate } from '../src/database.js';
import { resolveExecutiveRange } from '../src/executive/time.js';
import { executivePermissions } from '../src/executive/routes.js';
import {
  computeDeltaPct,
  computeExecutiveOverview,
  normalizeExecutiveClay,
  type ExecutiveOverviewInput,
} from '../src/executive/metrics.js';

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

function emptyOverviewInput(): ExecutiveOverviewInput {
  return {
    clayTypes: [
      { id: 1, code: 'WHITE', name: 'ดินขาว' },
      { id: 2, code: 'COLORED', name: 'ดินสี' },
      { id: 3, code: 'RED', name: 'ดินแดง' },
      { id: 4, code: 'LATERITE', name: 'ศิลาแลง' },
    ],
    suppliers: [],
    rawClayDocuments: [],
    rawClayMerges: [],
    pressingTypes: [],
    pressingOrders: [],
    pressingOpeningSources: [],
    pressingEntries: [],
    pressingAdjustments: [],
    pressingIssueLines: [],
    pressingReversalLines: [],
    pressingIssuesMeta: [],
    glazingBatches: [],
    kilnState: {
      version: 1,
      nextId: 1,
      items: [],
      kilns: [
        { id: 1, name: 'เตา 1', capacitySqm: 30, rails: 2, active: true },
        { id: 2, name: 'เตา 2', capacitySqm: 30, rails: 2, active: true },
        { id: 5, name: 'เตา 5', capacitySqm: 30, rails: 2, active: false },
      ],
      plans: [],
      reservations: [],
      rounds: [],
      qcs: [],
      repairReady: [],
      allocations: [],
      stockGrades: ['A+'],
      railsReady: [],
      qcDocuments: [],
    },
    kilnDebits: [],
    legacyFiringRounds: [],
    legacyFiringLoads: [],
    legacyFiringQcs: [],
    legacyFiringQcAllocations: [],
    legacyFinishedStockReceipts: [],
    meshEntries: [],
    finishedStockMovements: [],
    stockCategories: [],
    stockItems: [],
    stockMovements: [],
  };
}

test('normalizeExecutiveClay maps legacy laterite and registry codes cleanly', () => {
  assert.equal(normalizeExecutiveClay('จ้อ'), 'ศิลาแลง');
  assert.equal(normalizeExecutiveClay('LATERITE'), 'ศิลาแลง');
  assert.equal(normalizeExecutiveClay('RED'), 'แดง');
  assert.equal(normalizeExecutiveClay('ดินแดง'), 'แดง');
  assert.equal(normalizeExecutiveClay('WHITE'), 'ขาว');
  assert.equal(normalizeExecutiveClay('COLORED'), 'สี');
  assert.equal(normalizeExecutiveClay(null), null);
});

test('computeDeltaPct handles zero baselines cleanly without NaN or Infinity', () => {
  assert.equal(computeDeltaPct(0, 0), 0);
  assert.equal(computeDeltaPct(100, 0), null);
  assert.equal(computeDeltaPct(112.5, 100), 12.5);
  assert.equal(computeDeltaPct(96, 100), -4);
});

test('computeExecutiveOverview returns finite zeros on empty input with experimental meta', () => {
  const now = new Date('2026-12-02T15:00:00+07:00');
  const range = resolveExecutiveRange({ preset: 'today' }, now);
  const result = computeExecutiveOverview(emptyOverviewInput(), range, 'all', now);

  assert.equal(result.meta.experimental, true);
  assert.match(result.meta.notice, /รุ่นทดลอง/);
  assert.equal(result.kpis.rawClayReceivedKg.value, 0);
  assert.equal(result.kpis.rawClayReceivedKg.deltaPct, 0);
  assert.equal(result.kpis.qcPassedGood.passRatePct, null);
  for (const stage of Object.values(result.stages)) {
    assert.equal(stage.opening + stage.received - stage.deducted - stage.transferred, stage.closing);
    assert.equal(Number.isFinite(stage.closing), true);
  }
});

test('computeExecutiveOverview reconciles all 6 stages, cross-period reversals/adjustments, legacy grades, and clay filters', () => {
  const now = new Date('2026-12-02T18:00:00+07:00');
  const range = resolveExecutiveRange({ preset: 'today' }, now);
  const input = emptyOverviewInput();

  input.suppliers = [{ id: 10, name: 'บ่อดินลำปาง' }];
  // Raw clay: Day 1 receive 1000kg RED, issue 200kg; Day 2 receive 500kg RED, issue 300kg, adjust counted 950kg (-50kg deducted)
  input.rawClayDocuments = [
    {
      id: 1, number: 'RC-1', kind: 'receipt', status: 'confirmed', version: 1, sequence: 1, imageIds: [],
      createdAt: '2026-12-01T09:00:00+07:00', updatedAt: '2026-12-01T09:00:00+07:00', actor: 'admin',
      data: { clayTypeId: 3, clayColorId: null, supplierId: 10, occurredAt: '2026-12-01T09:00:00+07:00', netKg: '1000.000' },
    },
    {
      id: 2, number: 'RI-1', kind: 'issue', status: 'confirmed', version: 1, sequence: 2, imageIds: [],
      createdAt: '2026-12-01T11:00:00+07:00', updatedAt: '2026-12-01T11:00:00+07:00', actor: 'admin',
      data: { clayTypeId: 3, clayColorId: null, supplierId: 10, occurredAt: '2026-12-01T11:00:00+07:00', quantityKg: '200.000' },
    },
    {
      id: 3, number: 'RC-2', kind: 'receipt', status: 'confirmed', version: 1, sequence: 3, imageIds: [],
      createdAt: '2026-12-02T09:00:00+07:00', updatedAt: '2026-12-02T09:00:00+07:00', actor: 'admin',
      data: { clayTypeId: 3, clayColorId: null, supplierId: 10, occurredAt: '2026-12-02T09:00:00+07:00', netKg: '500.000' },
    },
    {
      id: 4, number: 'RI-2', kind: 'issue', status: 'confirmed', version: 1, sequence: 4, imageIds: [],
      createdAt: '2026-12-02T10:00:00+07:00', updatedAt: '2026-12-02T10:00:00+07:00', actor: 'admin',
      data: { clayTypeId: 3, clayColorId: null, supplierId: 10, occurredAt: '2026-12-02T10:00:00+07:00', quantityKg: '300.000' },
    },
    {
      id: 5, number: 'RA-1', kind: 'adjustment', status: 'confirmed', version: 1, sequence: 5, imageIds: [],
      createdAt: '2026-12-02T12:00:00+07:00', updatedAt: '2026-12-02T12:00:00+07:00', actor: 'admin',
      data: { clayTypeId: 3, clayColorId: null, supplierId: 10, occurredAt: '2026-12-02T12:00:00+07:00', countedKg: '950.000' },
    },
  ];

  // Pressing types: type 1 = RED (25 pcs/sqm), type 2 = legacy 'จ้อ' (no pieces_per_sqm)
  input.pressingTypes = [
    { id: 1, name: 'สี่เหลี่ยม 4x4', clay: 'แดง', piecesPerSqm: 25, destination: 'color' },
    { id: 2, name: 'บรีสศิลาแลง', clay: 'จ้อ', piecesPerSqm: null, destination: 'kiln' },
  ];
  input.pressingOrders = [
    {
      id: 101, typeId: 1, clay: 'แดง', purpose: 'customer', customerReference: 'OD-101',
      customerPieces: 150, targetPieces: 200, colorId: 1, colorName: 'เขียวไข่กา',
      piecesPerSqm: 25, productName: 'กระเบื้อง 4x4', productCode: 'T-44', requiresMesh: true,
    },
    {
      id: 102, typeId: 2, clay: 'จ้อ', purpose: 'stock', customerReference: null,
      customerPieces: null, targetPieces: 100, colorId: null, colorName: null,
      piecesPerSqm: null, productName: 'บรีส 2x2', productCode: 'B-22', requiresMesh: false,
    },
  ];
  // Opening stock added ON Day 2 (should NOT inflate kpis.pressedPieces!)
  input.pressingOpeningSources = [
    { id: 1, typeId: 1, clay: 'แดง', asOf: '2026-12-02', openingPieces: 100, readyOn: '2026-12-01', readyConfirmed: true, readyConfirmedLater: false, piecesPerSqm: 25 },
  ];
  // Pressing entries: Day 1 = 300 pcs RED, Day 2 = 200 pcs RED + 50 pcs legacy 'จ้อ'
  input.pressingEntries = [
    { id: 1, sourceId: 2, orderId: 101, typeId: 1, clay: 'แดง', pressedOn: '2026-12-01', recordedAt: '2026-12-01T14:00:00+07:00', readyOn: '2026-12-02', pieces: 300, piecesPerSqm: 25 },
    { id: 2, sourceId: 3, orderId: 101, typeId: 1, clay: 'แดง', pressedOn: '2026-12-02', recordedAt: '2026-12-02T09:30:00+07:00', readyOn: '2026-12-05', pieces: 200, piecesPerSqm: 25 },
    { id: 3, sourceId: 4, orderId: 102, typeId: 2, clay: 'จ้อ', pressedOn: '2026-12-02', recordedAt: '2026-12-02T10:30:00+07:00', readyOn: '2026-12-02', pieces: 50, piecesPerSqm: null },
  ];
  // Post-movement adjustment on entry 1 (300 -> 280, delta = -20) on Day 2 (NO double-counting!)
  input.pressingAdjustments = [
    { id: 1, entryId: 1, typeId: 1, clay: 'แดง', previousPieces: 300, correctedPieces: 280, correctedAt: '2026-12-02T11:00:00+07:00', piecesPerSqm: 25 },
  ];
  // Issues: Day 1 issued 200 to glazing; Day 2 issued 150 to glazing + 40 breeze to kiln; Day 2 reversed 30 from Day 1's glazing issue!
  input.pressingIssuesMeta = [
    { id: 10, typeId: 1, orderId: 101, clay: 'แดง', destination: 'color', issuedAt: '2026-12-01T16:00:00+07:00', finishingReady: true, finishingConfirmedPieces: 200, piecesPerSqm: 25 },
    { id: 11, typeId: 1, orderId: 101, clay: 'แดง', destination: 'color', issuedAt: '2026-12-02T10:00:00+07:00', finishingReady: false, finishingConfirmedPieces: null, piecesPerSqm: 25 },
    { id: 12, typeId: 2, orderId: 102, clay: 'จ้อ', destination: 'kiln', issuedAt: '2026-12-02T11:00:00+07:00', finishingReady: true, finishingConfirmedPieces: 40, piecesPerSqm: null },
  ];
  input.pressingIssueLines = [
    { id: 100, issueId: 10, sourceId: 2, pieces: 200 },
    { id: 101, issueId: 11, sourceId: 1, pieces: 100 },
    { id: 103, issueId: 11, sourceId: 2, pieces: 50 },
    { id: 102, issueId: 12, sourceId: 4, pieces: 40 },
  ];
  input.pressingReversalLines = [
    { issueId: 10, issueLineId: 100, sourceId: 2, pieces: 30, reversedAt: '2026-12-02T10:15:00+07:00' },
  ];

  // Glazing batch on Day 2: worked 170 pcs (10 pressing waste, 5 glazing waste, 155 good)
  input.glazingBatches = [
    {
      id: 20, issueId: 10, orderId: 101, typeId: 1, clay: 'แดง', colorName: 'เขียวไข่กา',
      workedOn: '2026-12-02', recordedAt: '2026-12-02T11:30:00+07:00',
      pieces: 170, pressingWaste: 10, glazingWaste: 5, goodPieces: 155, piecesPerSqm: 25,
    },
  ];

  // Kiln workflow: load 140 from glazing + 20 from breeze on Day 2, unload 140 on Day 2; 20 breeze still waiting!
  input.kilnState.items = [
    {
      id: 'order:101', orderKey: 'order:101', reference: 'OD-101', name: 'T-44 · กระเบื้อง 4x4', clay: 'แดง', color: 'เขียวไข่กา',
      purpose: 'customer', target: 150, rate: 25, ready: 155, readyOn: '2026-12-02', accepted: ['A+'], synthetic: false,
      typeId: 1, colorId: 1, requiresMesh: true,
    },
    {
      id: 'order:102', orderKey: 'order:102', reference: 'สั่งเก็บสต็อก #102', name: 'B-22 · บรีส 2x2', clay: 'ศิลาแลง', color: '',
      purpose: 'stock', target: 100, rate: 0, ready: 40, readyOn: '2026-12-02', accepted: [], synthetic: false,
      typeId: 2, colorId: null, requiresMesh: false,
    },
  ];
  input.kilnState.reservations = [
    { id: 1, planId: 1, sourceId: 'order:101', kilnId: 1, rail: 1, pieces: 140, status: 'loaded' },
    { id: 2, planId: 2, sourceId: 'order:102', kilnId: 2, rail: 1, pieces: 20, status: 'loaded' },
  ];
  input.kilnDebits = [
    { reservationId: 1, sourceId: 'order:101', issueId: 10, batchId: 20, pieces: 140, status: 'loaded' },
    { reservationId: 2, sourceId: 'order:102', issueId: 12, batchId: null, pieces: 20, status: 'loaded' },
  ];
  input.kilnState.rounds = [
    {
      id: 50, kilnId: 1, rail: 1, startedAt: '2026-12-02T12:00:00+07:00', unloadedAt: '2026-12-02T15:00:00+07:00',
      logs: [], loads: [{ id: 501, reservationId: 1, sourceId: 'order:101', pieces: 140, criteria: {} }],
    },
    {
      id: 51, kilnId: 2, rail: 1, startedAt: '2026-12-02T13:00:00+07:00',
      logs: [], loads: [{ id: 502, reservationId: 2, sourceId: 'order:102', pieces: 20, criteria: {} }],
    },
  ];
  // QC confirmed at 15:30 on Day 2 (with A+: 110, A-: 10, waste: 10, underfired: 6, touchup: 4 => total 140)
  input.kilnState.qcs = [
    {
      id: 601, loadId: 501, at: '2026-12-02T15:30:00+07:00',
      counts: { 'A+': 110, 'A-': 10, B: 0, waste: 10, underfired: 6, touchup: 4 },
      defects: [{ name: 'ร้าวหลัง', pieces: 7 }, { name: 'หัก', pieces: 3 }], note: '',
    },
  ];
  // Allocations on Day 2: 90 to order, 20 to stock (leaves 10 good unallocated)
  input.kilnState.allocations = [
    { id: 701, qcId: 601, grade: 'A+', pieces: 90, destination: 'order', at: '2026-12-02T16:00:00+07:00' },
    { id: 702, qcId: 601, grade: 'A+', pieces: 20, destination: 'stock', at: '2026-12-02T16:05:00+07:00' },
  ];
  // Mesh completed: 50 pcs out of 90 allocated -> 40 waiting mesh
  input.meshEntries = [
    { id: 1, orderId: 101, clay: 'แดง', pieces: 50, recordedAt: '2026-12-02T16:30:00+07:00' },
  ];
  // Finished stock movements: opening 30 on Day 1, out 15 on Day 2
  input.finishedStockMovements = [
    { id: 1, typeId: 1, clay: 'แดง', colorName: 'เขียวไข่กา', grade: 'A+', movementType: 'opening', piecesDelta: 30, occurredAt: '2026-12-01T10:00:00+07:00', piecesPerSqm: 25, label: 'T-44 · กระเบื้อง 4x4' },
    { id: 2, typeId: 1, clay: 'แดง', colorName: 'เขียวไข่กา', grade: 'A+', movementType: 'out', piecesDelta: -15, occurredAt: '2026-12-02T17:00:00+07:00', piecesPerSqm: 25, label: 'T-44 · กระเบื้อง 4x4' },
  ];

  const allRes = computeExecutiveOverview(input, range, 'all', now);

  // 1. Raw clay: opening 800, received 500, deducted 50, transferred 300, closing 950
  assert.equal(allRes.stages.rawClay.opening, 800);
  assert.equal(allRes.stages.rawClay.received, 500);
  assert.equal(allRes.stages.rawClay.deducted, 50);
  assert.equal(allRes.stages.rawClay.transferred, 300);
  assert.equal(allRes.stages.rawClay.closing, 950);
  assert.equal(allRes.stages.rawClay.liveBalance, 950);

  // 2. Pressing: opening = 300 - 200 = 100; received = 200 + 50 + 100(opening) = 350; deducted = 20; transferred = (150-30) + 40 = 160; closing = 100 + 350 - 20 - 160 = 270
  assert.equal(allRes.stages.pressing.opening, 100);
  assert.equal(allRes.stages.pressing.received, 350);
  assert.equal(allRes.stages.pressing.deducted, 20);
  assert.equal(allRes.stages.pressing.transferred, 160);
  assert.equal(allRes.stages.pressing.closing, 270);
  assert.equal(allRes.stages.pressing.liveBalance, 270);
  assert.equal(allRes.stages.pressing.breakdown.pressedOnly, 250);
  assert.equal(allRes.stages.pressing.breakdown.openingAdded, 100);
  // KPI pressedPieces excludes opening stock!
  assert.equal(allRes.kpis.pressedPieces.value, 250);

  // 3. Glazing handoff equality: Stage 2 toGlazing (120) === Stage 3 received (120)!
  assert.equal(allRes.stages.pressing.breakdown.toGlazing, 120);
  assert.equal(allRes.stages.glazing.received, 120);
  assert.equal(allRes.stages.glazing.opening, 200);
  assert.equal(allRes.stages.glazing.deducted, 15); // 10 pressing + 5 glazing
  assert.equal(allRes.stages.glazing.transferred, 140);
  assert.equal(allRes.stages.glazing.closing, 165); // 200 + 120 - 15 - 140
  assert.equal(allRes.stages.glazing.breakdown.waitingConfirmPieces, 150);

  // 4. Kiln: opening 0, received 160 (140 glazing + 20 breeze), transferred 140, closing 20; breezeWaiting = 20, repairWaiting = 10
  assert.equal(allRes.stages.kiln.opening, 0);
  assert.equal(allRes.stages.kiln.received, 160);
  assert.equal(allRes.stages.kiln.transferred, 140);
  assert.equal(allRes.stages.kiln.closing, 20);
  assert.equal(allRes.stages.kiln.breakdown.breezeWaiting, 20);
  assert.equal(allRes.stages.kiln.breakdown.repairWaiting, 10);

  // 5. QC: received 140, deducted 20 (10 waste + 6 underfired + 4 touchup), transferred 110 (90 order + 20 stock), closing 10 (10 A- unallocated)
  assert.equal(allRes.stages.qc.received, 140);
  assert.equal(allRes.stages.qc.deducted, 20);
  assert.equal(allRes.stages.qc.transferred, 110);
  assert.equal(allRes.stages.qc.closing, 10);
  assert.equal(allRes.stages.qc.breakdown.passedGood, 120);
  assert.equal(allRes.stages.qc.breakdown.aPlus, 110);
  assert.equal(allRes.stages.qc.breakdown.otherGrades, 10);
  assert.equal(allRes.stages.qc.breakdown.meshCompleted, 50);
  assert.equal(allRes.stages.qc.breakdown.meshWaiting, 40);
  assert.equal(allRes.alerts.topDefects[0].name, 'ร้าวหลัง');
  assert.equal(allRes.alerts.topDefects[0].pieces, 7);

  // 6. Finished stock: opening 30, received 20, deducted 0, transferred 15, closing 35
  assert.equal(allRes.stages.finishedStock.opening, 30);
  assert.equal(allRes.stages.finishedStock.received, 20);
  assert.equal(allRes.stages.finishedStock.transferred, 15);
  assert.equal(allRes.stages.finishedStock.closing, 35);
  // KPI #4 combines orderAllocated (90) + stockDispatched (15) = 105
  assert.equal(allRes.kpis.finishedDelivered.value, 105);
  assert.equal(allRes.kpis.finishedDelivered.orderAllocated, 90);
  assert.equal(allRes.kpis.finishedDelivered.stockDispatched, 15);

  // Every stage satisfies exact mass-balance conservation
  for (const stage of Object.values(allRes.stages)) {
    assert.equal(stage.opening + stage.received - stage.deducted - stage.transferred, stage.closing);
  }

  // Clay filter: 'ศิลาแลง' matches legacy 'จ้อ' records!
  const lateriteRes = computeExecutiveOverview(input, range, 'ศิลาแลง', now);
  assert.equal(lateriteRes.kpis.pressedPieces.value, 50);
  assert.equal(lateriteRes.stages.kiln.received, 20);
  assert.equal(lateriteRes.stages.kiln.breakdown.breezeWaiting, 20);
  assert.equal(lateriteRes.stages.rawClay.received, 0);
});

test('computeExecutiveOverview applies hybrid full-day vs intraday timestamps for pressing and glazing', () => {
  const now = new Date('2026-12-02T18:00:00+07:00');
  const input = emptyOverviewInput();
  input.pressingTypes = [{ id: 1, name: '4x4', clay: 'แดง', piecesPerSqm: 25, destination: 'color' }];
  input.pressingOrders = [{
    id: 1, typeId: 1, clay: 'แดง', purpose: 'stock', customerReference: null,
    customerPieces: null, targetPieces: 100, colorId: null, colorName: null,
    piecesPerSqm: 25, productName: '4x4', productCode: 'T1', requiresMesh: false,
  }];
  // Keyed on Dec 2 at 10:00 for work date Dec 1!
  input.pressingEntries = [{
    id: 1, sourceId: 1, orderId: 1, typeId: 1, clay: 'แดง',
    pressedOn: '2026-12-01', recordedAt: '2026-12-02T10:00:00+07:00',
    readyOn: '2026-12-02', pieces: 80, piecesPerSqm: 25,
  }];

  const fullDay = resolveExecutiveRange({ preset: 'today' }, now);
  const fullDayRes = computeExecutiveOverview(input, fullDay, 'all', now);
  assert.equal(fullDayRes.kpis.pressedPieces.value, 0); // attributed to Dec 1 (opening)
  assert.equal(fullDayRes.stages.pressing.opening, 80);

  const intraday = resolveExecutiveRange({
    preset: 'custom',
    from: '2026-12-02T08:00:00+07:00',
    to: '2026-12-02T12:00:59.999+07:00',
  }, now);
  const intradayRes = computeExecutiveOverview(input, intraday, 'all', now);
  assert.equal(intradayRes.kpis.pressedPieces.value, 80); // matched by recordedAt 10:00!
  assert.equal(intradayRes.stages.pressing.opening, 0);
});

const databaseUrl = process.env.DATABASE_URL;

async function apiFixture(t: TestContext) {
  assert.ok(databaseUrl, 'DATABASE_URL is required for executive integration tests');
  const schema = `exec_test_${randomUUID().replaceAll('-', '')}`;
  const control = new pg.Pool({ connectionString: databaseUrl });
  await control.query(`CREATE SCHEMA ${schema}`);
  const pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
  const { server } = createApplication(pool);
  t.after(async () => {
    if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
    await control.query(`DROP SCHEMA ${schema} CASCADE`);
    await control.end();
  });
  await migrate(pool);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api`;

  async function call(path: string, method = 'GET', data?: unknown, cookie = '') {
    const response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', cookie },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    return {
      status: response.status,
      body: (await response.json()) as any,
      cookie: response.headers.get('set-cookie')?.split(';')[0] || '',
    };
  }

  const password = 'test-password-long-enough';
  assert.equal((await call('/setup', 'POST', { username: 'admin', name: 'ผู้ดูแล', password })).status, 201);
  async function login(username: string) {
    const response = await call('/login', 'POST', { username, password });
    assert.equal(response.status, 200);
    return response.cookie;
  }
  return { pool, call, password, login, admin: await login('admin') };
}

test('GET /api/executive/overview enforces 401/403, allows executive.read-only without PII leakage, and reconciles live DB data', async (t) => {
  if (!databaseUrl) {
    t.skip('DATABASE_URL not set');
    return;
  }
  const { pool, call, password, login, admin } = await apiFixture(t);

  // Create an employee with PII that must NEVER appear in executive response
  const empRes = await call('/employees', 'POST', {
    code: 'EMP-EXEC-1',
    prefix: 'นาย',
    first_name: 'สมชาย',
    last_name: 'ทดลอง',
    department: 'ผลิต',
    phone: '0891234567',
    social_security_number: '1100100100101',
    taxpayer_id: '1100100100102',
    active: true,
  }, admin);
  assert.equal(empRes.status, 201);

  // Create viewer role without executive.read and exec-only role with ONLY executive.read
  const plainRole = await call('/roles', 'POST', { name: 'ดูพนักงาน', permissions: ['employees.read'] }, admin);
  assert.equal(plainRole.status, 201);
  assert.equal((await call('/users', 'POST', { username: 'plain', name: 'ทั่วไป', role_id: plainRole.body.id, password }, admin)).status, 201);
  const plainCookie = await login('plain');

  const execRole = await call('/roles', 'POST', { name: 'ผู้บริหาร', permissions: ['executive.read'] }, admin);
  assert.equal(execRole.status, 201);
  assert.equal((await call('/users', 'POST', { username: 'boss', name: 'ผู้บริหาร', role_id: execRole.body.id, password }, admin)).status, 201);
  const bossCookie = await login('boss');

  assert.equal((await call('/executive/overview')).status, 401);
  assert.equal((await call('/executive/overview', 'GET', undefined, plainCookie)).status, 403);

  // Seed real DB records across raw clay, pressing, glazing, kiln, QC, finished stock, and general stock
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  const nowIso = `${today}T10:00:00+07:00`;

  // 1. Raw clay supplier + receipt (1200 kg RED) + issue (400 kg RED)
  const supRow = await pool.query(`INSERT INTO raw_clay_suppliers(name) VALUES('บ่อดินทดสอบ') RETURNING id`);
  const supplierId = supRow.rows[0].id;
  const clayTypes = (await pool.query("SELECT id, code FROM clay_types")).rows;
  const redClayTypeId = clayTypes.find((r) => r.code === 'RED')!.id;
  const doc1 = {
    id: 1, number: 'RC-TEST-1', kind: 'receipt', status: 'confirmed', version: 1, sequence: 1, imageIds: [],
    createdAt: nowIso, updatedAt: nowIso, actor: 'admin',
    data: {
      clayTypeId: redClayTypeId, clayColorId: null, supplierId, employeeId: empRes.body.id,
      occurredAt: nowIso, billNumber: 'B-001', documentDate: today, tradeName: 'ดินแดง A', netKg: '1200.000', missingNote: 'ทดสอบ',
    },
  };
  const doc2 = {
    id: 2, number: 'RI-TEST-1', kind: 'issue', status: 'confirmed', version: 1, sequence: 2, imageIds: [],
    createdAt: `${today}T10:30:00+07:00`, updatedAt: `${today}T10:30:00+07:00`, actor: 'admin',
    data: {
      clayTypeId: redClayTypeId, clayColorId: null, supplierId, employeeId: empRes.body.id,
      occurredAt: `${today}T10:30:00+07:00`, quantityKg: '400.000',
    },
  };
  await pool.query('INSERT INTO raw_clay_documents(id, document) VALUES(1, $1::jsonb), (2, $2::jsonb)', [JSON.stringify(doc1), JSON.stringify(doc2)]);
  await pool.query('UPDATE raw_clay_state SET revision = 2 WHERE id = 1');

  // 2. General stock item (low stock + movement in/out)
  const cats = (await pool.query("SELECT id FROM stock_categories WHERE code='FUEL'")).rows;
  const fuelCatId = cats[0].id;
  const itemRes = await call('/stock/items', 'POST', {
    category_id: fuelCatId,
    name: 'น้ำมันดีเซลทดสอบ',
    unit: 'ลิตร',
    opening_quantity: 50,
    min_quantity: 60,
  }, admin);
  assert.equal(itemRes.status, 201);

  // 3. Pressing type + order + entry (200 pcs RED, 25 pcs/sqm)
  const ptRes = await pool.query(
    `INSERT INTO pressing_types(width, length, clay, name, pieces_per_rack, rest_days, destination, pieces_per_sqm, clay_type_id)
     VALUES (10, 10, 'แดง', 'สี่เหลี่ยมทดสอบ', 20, 0, 'color', 25, $1) RETURNING id`,
    [redClayTypeId],
  );
  const typeId = ptRes.rows[0].id;
  const ordRes = await pool.query(
    `INSERT INTO pressing_orders(type_id, target_pieces, purpose, customer_reference, customer_pieces, production_clay, clay_type_id, pieces_per_sqm)
     VALUES ($1, 200, 'customer', 'OD-EXEC-1', 150, 'แดง', $2, 25) RETURNING id`,
    [typeId, redClayTypeId],
  );
  const orderId = ordRes.rows[0].id;
  const entryRes = await pool.query(
    `INSERT INTO pressing_entries(request_id, order_id, pressed_on, employee_id, full_racks, loose_pieces, pieces, pieces_per_rack, rest_days, pieces_per_sqm, square_meters, recorded_by, recorded_at)
     VALUES ($1, $2, $3, $4, 10, 0, 200, 20, 0, 25, 8, 1, $5) RETURNING id`,
    [randomUUID(), orderId, today, empRes.body.id, `${today}T11:00:00+07:00`],
  );
  await pool.query(
    `INSERT INTO pressing_stock_sources(type_id, entry_id, ready_on, destination, source_clay)
     VALUES ($1, $2, $3, 'color', 'แดง')`,
    [typeId, entryRes.rows[0].id, today],
  );

  // Query as executive.read-only user
  const res = await call('/executive/overview?preset=today&clay=all', 'GET', undefined, bossCookie);
  assert.equal(res.status, 200);
  const serialized = JSON.stringify(res.body);
  assert.equal(serialized.includes('1100100100101'), false);
  assert.equal(serialized.includes('1100100100102'), false);
  assert.equal(serialized.includes('0891234567'), false);

  assert.equal(res.body.meta.experimental, true);
  assert.equal(res.body.stages.rawClay.received, 1200);
  assert.equal(res.body.stages.rawClay.transferred, 400);
  assert.equal(res.body.stages.rawClay.closing, 800);
  assert.equal(res.body.kpis.pressedPieces.value, 200);
  assert.equal(res.body.stages.pressing.closing, 200);
  assert.equal(res.body.alerts.openOrders.length, 1);
  assert.equal(res.body.alerts.openOrders[0].reference, 'OD-EXEC-1');
  assert.equal(res.body.generalStock.lowStockItems.length, 1);
  assert.equal(res.body.generalStock.lowStockItems[0].name, 'น้ำมันดีเซลทดสอบ');

  // Filter by clay=ขาว -> zero for RED data
  const whiteRes = await call('/executive/overview?preset=today&clay=' + encodeURIComponent('ขาว'), 'GET', undefined, bossCookie);
  assert.equal(whiteRes.status, 200);
  assert.equal(whiteRes.body.stages.rawClay.received, 0);
  assert.equal(whiteRes.body.kpis.pressedPieces.value, 0);

  // Intraday custom query -> timeMode intraday + fallback notice
  const intraRes = await call(
    `/executive/overview?preset=custom&from=${encodeURIComponent(`${today}T08:00:00+07:00`)}&to=${encodeURIComponent(`${today}T12:00:59.999+07:00`)}`,
    'GET',
    undefined,
    bossCookie,
  );
  assert.equal(intraRes.status, 200);
  assert.equal(intraRes.body.meta.range.timeMode, 'intraday');
  assert.deepEqual(intraRes.body.meta.range.intradayFallbackStages, ['pressing', 'glazing']);
  assert.equal(intraRes.body.kpis.pressedPieces.value, 200);
});

test('Final Review Important #1: mesh orders do not split glazing/finished drill-downs into negative closing rows and legacy QC updates drill-down', () => {
  const now = new Date('2026-12-02T18:00:00+07:00');
  const range = resolveExecutiveRange({ preset: 'today' }, now);
  const input = emptyOverviewInput();

  input.pressingTypes = [{ id: 1, name: 'โมเสก 2x2', clay: 'แดง', piecesPerSqm: 25, destination: 'color' }];
  input.pressingOrders = [{
    id: 201, typeId: 1, clay: 'แดง', purpose: 'customer', customerReference: 'OD-MESH-201',
    customerPieces: 100, targetPieces: 120, colorId: 1, colorName: 'น้ำเงิน',
    piecesPerSqm: 25, productName: 'โมเสก 2x2', productCode: 'M-22', requiresMesh: true,
  }];
  input.pressingIssuesMeta = [{
    id: 301, typeId: 1, orderId: 201, clay: 'แดง', destination: 'color',
    issuedAt: '2026-12-02T09:00:00+07:00', finishingReady: true, finishingConfirmedPieces: 100, piecesPerSqm: 25,
  }];
  input.pressingIssueLines = [{ id: 1, issueId: 301, sourceId: 1, pieces: 100 }];
  input.glazingBatches = [{
    id: 401, issueId: 301, orderId: 201, typeId: 1, clay: 'แดง', colorName: 'น้ำเงิน',
    workedOn: '2026-12-02', recordedAt: '2026-12-02T10:00:00+07:00',
    pieces: 100, pressingWaste: 5, glazingWaste: 5, goodPieces: 90, piecesPerSqm: 25,
  }];
  // Kiln item label carries ' · ติดตาข่าย' suffix (exact kiln-workflow/store.ts behavior)
  input.kilnState.items = [{
    id: 'order:201', orderKey: 'order:201', reference: 'OD-MESH-201', name: 'M-22 · โมเสก 2x2 · ติดตาข่าย',
    clay: 'แดง', color: 'น้ำเงิน', purpose: 'customer', target: 100, rate: 25, ready: 90, readyOn: '2026-12-02',
    accepted: ['A+'], synthetic: false, typeId: 1, colorId: 1, requiresMesh: true,
  }];
  input.kilnState.reservations = [{ id: 1, planId: 1, sourceId: 'order:201', kilnId: 1, rail: 1, pieces: 80, status: 'loaded' }];
  input.kilnDebits = [{ reservationId: 1, sourceId: 'order:201', issueId: 301, batchId: 401, pieces: 80, status: 'loaded' }];
  input.kilnState.rounds = [{
    id: 501, kilnId: 1, rail: 1, startedAt: '2026-12-02T11:00:00+07:00', unloadedAt: '2026-12-02T14:00:00+07:00',
    logs: [], loads: [{ id: 601, reservationId: 1, sourceId: 'order:201', pieces: 80, criteria: {} }],
  }];
  input.kilnState.qcs = [{
    id: 701, loadId: 601, at: '2026-12-02T15:00:00+07:00',
    counts: { 'A+': 80, 'A-': 0, B: 0, waste: 0, underfired: 0, touchup: 0 }, defects: [], note: '',
  }];
  input.kilnState.allocations = [{
    id: 801, qcId: 701, grade: 'A+', pieces: 50, destination: 'stock', at: '2026-12-02T15:30:00+07:00',
  }];
  // Finished stock movement uses product label without ' · ติดตาข่าย'
  input.finishedStockMovements = [{
    id: 901, typeId: 1, clay: 'แดง', colorName: 'น้ำเงิน', grade: 'A+', movementType: 'out',
    piecesDelta: -20, occurredAt: '2026-12-02T16:00:00+07:00', piecesPerSqm: 25, label: 'M-22 · โมเสก 2x2',
  }];
  // Legacy firing QC + allocation
  input.legacyFiringQcs = [{
    id: 99, roundId: 9, sortedOn: '2026-12-02', recordedAt: '2026-12-02T15:00:00+07:00',
    goodPieces: 40, wastePieces: 0, clay: 'ขาว', colorName: 'ใส', label: 'รุ่นเก่า', piecesPerSqm: 20,
  }];
  input.legacyFiringQcAllocations = [{
    id: 991, qcId: 99, orderId: 201, clay: 'ขาว', pieces: 30, recordedAt: '2026-12-02T15:10:00+07:00', piecesPerSqm: 20,
  }];

  const res = computeExecutiveOverview(input, range, 'all', now);

  // Stage 3 glazing drill-down must have ONE merged row with closingPieces = 100 - 10 - 80 = 10 (never split / negative!)
  assert.equal(res.drilldowns.glazing.length, 1);
  assert.equal(res.drilldowns.glazing[0].receivedPieces, 100);
  assert.equal(res.drilldowns.glazing[0].toKiln, 80);
  assert.equal(res.drilldowns.glazing[0].closingPieces, 10);

  // Stage 6 finished stock drill-down must merge stock allocation (50) and stock dispatch (-20) into ONE row (closing = 30)
  assert.equal(res.drilldowns.finishedStock.length, 1);
  assert.equal(res.drilldowns.finishedStock[0].received, 50);
  assert.equal(res.drilldowns.finishedStock[0].dispatched, 20);
  assert.equal(res.drilldowns.finishedStock[0].closing, 30);

  // Legacy QC allocation updates qc drill-down toOrder
  const legacyQcRow = res.drilldowns.qc.find((r) => r.clay === 'ขาว');
  assert.ok(legacyQcRow);
  assert.equal(legacyQcRow.toOrder, 30);
});

test('v1.1 charts payload auto-buckets hourly/daily/monthly trends, QC donut, and all-clay mix donut', () => {
  const now = new Date('2026-12-02T18:00:00+07:00');
  const input = emptyOverviewInput();
  input.suppliers = [{ id: 1, name: 'บ่อดิน' }];
  input.rawClayDocuments = [
    {
      id: 1, number: 'RC-1', kind: 'receipt', status: 'confirmed', version: 1, sequence: 1, imageIds: [],
      createdAt: '2026-12-02T09:00:00+07:00', updatedAt: '2026-12-02T09:00:00+07:00', actor: 'admin',
      data: { clayTypeId: 3, clayColorId: null, supplierId: 1, occurredAt: '2026-12-02T09:00:00+07:00', netKg: '1000.000' },
    },
  ];
  input.pressingTypes = [
    { id: 1, name: '4x4', clay: 'แดง', piecesPerSqm: 25, destination: 'color' },
    { id: 2, name: '2x2', clay: 'ขาว', piecesPerSqm: 25, destination: 'color' },
  ];
  input.pressingOrders = [
    { id: 1, typeId: 1, clay: 'แดง', purpose: 'customer', customerReference: 'OD-1', customerPieces: 200, targetPieces: 200, colorId: 1, colorName: 'เขียว', piecesPerSqm: 25, productName: '4x4', productCode: 'T1', requiresMesh: false },
    { id: 2, typeId: 2, clay: 'ขาว', purpose: 'stock', customerReference: null, customerPieces: null, targetPieces: 100, colorId: null, colorName: null, piecesPerSqm: 25, productName: '2x2', productCode: 'T2', requiresMesh: false },
  ];
  input.pressingEntries = [
    { id: 1, sourceId: 1, orderId: 1, typeId: 1, clay: 'แดง', pressedOn: '2026-12-02', recordedAt: '2026-12-02T09:30:00+07:00', readyOn: '2026-12-02', pieces: 150, piecesPerSqm: 25 },
    { id: 2, sourceId: 2, orderId: 2, typeId: 2, clay: 'ขาว', pressedOn: '2026-12-02', recordedAt: '2026-12-02T14:15:00+07:00', readyOn: '2026-12-02', pieces: 50, piecesPerSqm: 25 },
  ];
  input.kilnState.items = [
    { id: 'order:1', orderKey: 'order:1', reference: 'OD-1', name: 'T1 · 4x4', clay: 'แดง', color: 'เขียว', purpose: 'customer', target: 200, rate: 25, ready: 150, readyOn: '2026-12-02', accepted: ['A+'], synthetic: false, typeId: 1, colorId: 1 },
  ];
  input.kilnState.rounds = [
    { id: 1, kilnId: 1, rail: 1, startedAt: '2026-12-02T10:00:00+07:00', unloadedAt: '2026-12-02T13:00:00+07:00', logs: [], loads: [{ id: 1, reservationId: 1, sourceId: 'order:1', pieces: 100, criteria: {} }] },
  ];
  input.kilnState.qcs = [
    { id: 1, loadId: 1, at: '2026-12-02T14:00:00+07:00', counts: { 'A+': 80, 'A-': 0, B: 0, waste: 10, underfired: 6, touchup: 4 }, defects: [], note: '' },
  ];
  input.kilnState.allocations = [
    { id: 1, qcId: 1, grade: 'A+', pieces: 70, destination: 'order', at: '2026-12-02T15:00:00+07:00' },
  ];

  // Hourly for single day
  const todayRes = computeExecutiveOverview(input, resolveExecutiveRange({ preset: 'today' }, now), 'แดง', now);
  assert.equal(todayRes.meta.version, '1.1');
  assert.match(todayRes.meta.notice, /1\.1/);
  assert.equal(todayRes.charts.granularity, 'hour');
  assert.equal(todayRes.charts.trend.length, 24);
  assert.equal(todayRes.charts.trend[9].rawClayKg, 1000);
  assert.equal(todayRes.charts.trend[9].pressedPieces, 150);
  assert.equal(todayRes.charts.trend[14].qcPassedPieces, 80);
  assert.equal(todayRes.charts.trend[15].deliveredPieces, 70);
  assert.equal(todayRes.charts.qcQuality.total, 100);
  assert.equal(todayRes.charts.qcQuality.passRatePct, 80);
  assert.equal(todayRes.charts.qcQuality.slices.find((s) => s.key === 'passedGood')?.value, 80);
  assert.equal(todayRes.charts.qcQuality.slices.find((s) => s.key === 'waste')?.value, 10);
  // Clay mix stays across ALL clays (150 RED + 50 WHITE = 200) even when filtered by RED!
  assert.equal(todayRes.charts.clayMix.basis, 'pressed');
  assert.equal(todayRes.charts.clayMix.total, 200);
  assert.equal(todayRes.charts.clayMix.slices.find((s) => s.key === 'แดง')?.value, 150);
  assert.equal(todayRes.charts.clayMix.slices.find((s) => s.key === 'ขาว')?.value, 50);

  // Daily for week (7 buckets) & Monthly for year (12 buckets)
  const weekRes = computeExecutiveOverview(input, resolveExecutiveRange({ preset: 'week' }, now), 'all', now);
  assert.equal(weekRes.charts.granularity, 'day');
  assert.equal(weekRes.charts.trend.length, 7);

  const yearRes = computeExecutiveOverview(input, resolveExecutiveRange({ preset: 'year' }, now), 'all', now);
  assert.equal(yearRes.charts.granularity, 'month');
  assert.equal(yearRes.charts.trend.length, 12);
  assert.equal(yearRes.charts.trend[11].pressedPieces, 200);
});

test('Stage 2 milling maintains exact mass balance across pending, negative/positive variance, Q21 adjustment, and transfer to pressing', () => {
  const now = new Date('2026-12-10T18:00:00+07:00');
  const input = emptyOverviewInput();
  input.suppliers = [{ id: 1, name: 'บ่อ A' }, { id: 2, name: 'บ่อ B' }];
  input.rawClayDocuments = [
    {
      id: 1, number: 'RC-1', kind: 'receipt', status: 'confirmed', version: 1, sequence: 1, imageIds: [], createdAt: '', updatedAt: '', actor: 'admin',
      data: { clayTypeId: 1, clayColorId: null, supplierId: 1, occurredAt: '2026-12-09T08:00:00+07:00', netKg: '1000.000' },
    },
    {
      id: 2, number: 'RI-1', kind: 'issue', status: 'confirmed', version: 1, sequence: 2, imageIds: [], createdAt: '', updatedAt: '', actor: 'admin',
      data: { clayTypeId: 1, clayColorId: null, supplierId: 1, occurredAt: '2026-12-09T10:00:00+07:00', quantityKg: '200.000' },
    },
    {
      id: 3, number: 'RI-2', kind: 'issue', status: 'confirmed', version: 1, sequence: 3, imageIds: [], createdAt: '', updatedAt: '', actor: 'admin',
      data: { clayTypeId: 1, clayColorId: null, supplierId: 1, occurredAt: '2026-12-10T09:00:00+07:00', quantityKg: '300.000' },
    },
  ];
  input.millingDocuments = [
    {
      id: 1, number: 'MB-2569-000001', kind: 'batch', status: 'confirmed', version: 1, sequence: 4, createdAt: '', updatedAt: '', actor: 'admin',
      data: {
        clayTypeId: 1, clayColorId: null, employeeId: 1, employeeName: 'นายโม่',
        occurredAt: '2026-12-10T10:00:00+07:00',
        sourceIssueIds: [2, 3],
        sources: [
          { issueId: 2, issueNumber: 'RI-1', supplierId: 1, supplierName: 'บ่อ A', employeeId: 1, employeeName: 'นายเบิก', issuedAt: '2026-12-09T10:00:00+07:00', issuedKg: '200.000' },
          { issueId: 3, issueNumber: 'RI-2', supplierId: 1, supplierName: 'บ่อ A', employeeId: 1, employeeName: 'นายเบิก', issuedAt: '2026-12-10T09:00:00+07:00', issuedKg: '300.000' },
        ],
        inputKg: '500.000', outputKg: '485.000', varianceKg: '-15.000', varianceReason: 'กากตะกอนทิ้ง',
      },
    },
    {
      id: 2, number: 'MI-2569-000002', kind: 'issue', status: 'confirmed', version: 1, sequence: 5, createdAt: '', updatedAt: '', actor: 'admin',
      data: { clayTypeId: 1, clayColorId: null, employeeId: 1, occurredAt: '2026-12-10T11:00:00+07:00', quantityKg: '250.000' },
    },
    {
      id: 3, number: 'MA-2569-000003', kind: 'adjustment', status: 'confirmed', version: 1, sequence: 6, createdAt: '', updatedAt: '', actor: 'admin',
      data: { clayTypeId: 1, clayColorId: null, employeeId: 1, occurredAt: '2026-12-10T15:00:00+07:00', countedKg: '240.000', reason: 'ตรวจนับจริง' },
    },
  ];

  const res = computeExecutiveOverview(input, resolveExecutiveRange({ preset: 'today' }, now), 'ขาว', now);
  assert.equal(res.stages.rawClay.transferred, 300);
  assert.equal(res.stages.milling.received, 300);
  // Opening = 200 (RI-1 from yesterday still pending at 00:00)
  assert.equal(res.stages.milling.opening, 200);
  // Variance = -15, Q21 adjust = 240 - (485 - 250) = +5 => net variance+adj = -10 => deducted = +10
  assert.equal(res.stages.milling.deducted, 10);
  assert.equal(res.stages.milling.transferred, 250);
  // Closing = 200 + 300 - 10 - 250 = 240
  assert.equal(res.stages.milling.closing, 240);
  assert.equal(
    res.stages.milling.opening + res.stages.milling.received - res.stages.milling.deducted - res.stages.milling.transferred,
    res.stages.milling.closing,
  );
  assert.equal(res.stages.milling.breakdown.varianceNetKg, -15);
  assert.equal(res.stages.milling.breakdown.adjustmentNetKg, 5);
  assert.equal(res.stages.milling.breakdown.pendingMillingKg, 0);
  assert.equal(res.stages.milling.breakdown.milledReadyKg, 240);
  assert.equal(res.drilldowns.milling.batches.length, 1);
  assert.equal(res.drilldowns.milling.batches[0].varianceReason, 'กากตะกอนทิ้ง');
  assert.equal(res.charts.trend[9].rawClayIssuedKg, 300);
  assert.equal(res.charts.trend[10].milledOutputKg, 485);
  assert.equal(res.charts.trend[11].milledToPressingKg, 250);
});
