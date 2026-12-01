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

import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';
import pg from 'pg';
import sharp from 'sharp';
import { migrate, one, transaction } from '../src/database.js';
import { saveType, createOrder } from '../src/pressing/catalog.js';
import { recordEntry, recordIssue } from '../src/pressing/stock.js';
import { recordGlazing } from '../src/finishing/glazing.js';
import { createApplication } from '../src/app.js';
import { hashPassword } from '../src/auth.js';
import { readWorkflow, saveWorkflow } from '../src/kiln-workflow/store.js';

const liveDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const liveAt = (time: string) => `${liveDay}T${time}:00+07:00`;

async function liveFixture(t: TestContext) {
  const url = process.env.DATABASE_URL;
  assert.ok(url, 'DATABASE_URL must point to an isolated QA database');
  const admin = new pg.Pool({ connectionString: url });
  assert.match((await one(admin, 'SELECT current_database() db')).db, /^lthai_.*_qa$/);
  const schema = 'kiln_redesign_test_' + randomUUID().replaceAll('-', '');
  await admin.query('CREATE SCHEMA ' + schema);
  const pool = new pg.Pool({ connectionString: url, options: '-c search_path=' + schema });
  t.after(async () => {
    await pool.end();
    await admin.query('DROP SCHEMA ' + schema + ' CASCADE');
    await admin.end();
  });
  await migrate(pool);
  const actor = await one(pool, "INSERT INTO users(username,name,password_hash,role_id) VALUES('kiln_op','Kiln Op','unused',1) RETURNING id,username");
  const employee = await one(pool, "INSERT INTO employees(code,first_name,last_name) VALUES('E01','ช่าง','เตา') RETURNING id");
  const type = await saveType(pool, { width: 2, length: 8, clay: 'ขาว', pieces_per_rack: 100, rest_days: 0, destination: 'color', pieces_per_sqm: 50 });
  const color = await one(pool, "INSERT INTO color_chart_entries(display_order,name,normalized_name,atmosphere_code) VALUES(1,'ขาวครีม','ขาวครีม','O') RETURNING id");
  await pool.query('INSERT INTO color_reference_temperatures(color_id,temperature_c,temperature_max_c) VALUES($1,1235,NULL)', [color.id]);
  const order = await createOrder(pool, { type_id: type, purpose: 'customer', customer_reference: 'OD-LIVE-01', customer_pieces: 100, allowance_percent: 20, color_id: color.id });
  await recordEntry(pool, { request_id: 'press-1', order_id: order, pressed_on: '2026-11-01', employee_id: employee.id, full_racks: 2, loose_pieces: 0 }, actor);
  const src = await one(pool, 'SELECT id FROM pressing_stock_sources');
  const issue = await recordIssue(pool, { request_id: 'issue-1', order_id: order, type_id: type, destination: 'color', confirmed_ready: true, lines: [{ source_id: src.id, pieces: 120, allocation: 'order' }] }, actor);
  await recordGlazing(pool, { request_id: 'glaze-1', issue_id: issue, worked_on: liveDay, worker_ids: [employee.id], pieces: 120, pressing_waste: 0, glazing_waste: 0, good_pieces: 120 }, actor);
  return { pool, actor, employee, order, sourceId: 'order:' + order };
}

test('live workflow joins color chart temp/atmosphere, auto-enables A+, saves unload-summary with WebP images, exposes them to QC, and enforces permissions', async (t) => {
  if (!process.env.DATABASE_URL) { t.skip('DATABASE_URL not set'); return; }
  const f = await liveFixture(t);
  await f.pool.query('UPDATE users SET password_hash=$1 WHERE id=$2', [await hashPassword('kiln-pass-123'), f.actor.id]);

  // 1. Initial read: 8 kilns (5 & 7 disabled), color chart temp & O, A+ unconditional
  const initial = await readWorkflow(f.pool);
  assert.deepEqual(initial.state.kilns.map((k) => k.id), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(initial.state.kilns.filter((k) => !k.active).map((k) => k.id), [5, 7]);
  assert.equal(initial.sources[0].colorTempMin, 1235);
  assert.equal(initial.sources[0].colorTempMax, null);
  assert.equal(initial.sources[0].atmosphere, 'O');
  assert.ok(initial.sources[0].accepted.includes('A+'));
  assert.ok(initial.state.stockGrades.includes('A+'));

  const { server } = createApplication(f.pool);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); });
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;

  const login = await fetch(base + '/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: f.actor.username, password: 'kiln-pass-123' }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie')!.split(';')[0];
  const act = async (command: any, requestId = randomUUID()) => {
    const state = await (await fetch(base + '/kiln/state', { headers: { cookie } })).json() as any;
    const res = await fetch(base + '/kiln/action', {
      method: 'POST',
      headers: { cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ request_id: requestId, revision: state.revision, catalog_version: state.catalogVersion, command }),
    });
    return { status: res.status, body: await res.json() as any };
  };

  // 2. Plan & direct start without settings/policy/rail-ready
  let res = await act({ op: 'plan', sourceId: f.sourceId, kilnId: 1, rail: 1, date: liveDay, unit: 'pieces', input: 100, pieces: 100 });
  assert.equal(res.status, 201);
  const planId = res.body.state.plans[0].id;

  res = await act({ op: 'start', kilnId: 1, rail: 1, at: liveAt('08:00'), planLoads: [{ planId, pieces: 100 }] });
  assert.equal(res.status, 201);
  const roundId = res.body.state.rounds[0].id;
  assert.equal(res.body.state.rounds[0].temperature, 1235);
  assert.equal(res.body.state.rounds[0].atmosphere, 'O');

  // 3. Pause & resume
  assert.equal((await act({ op: 'kiln-pause', kilnId: 1, reason: 'เช็กไฟ' })).status, 201);
  assert.equal((await act({ op: 'kiln-resume', kilnId: 1 })).status, 201);

  // 4. Unload-summary with 2 real PNG images (and reject 4 images first)
  const pngBuf = await sharp({ create: { width: 32, height: 32, channels: 3, background: { r: 120, g: 160, b: 140 } } }).png().toBuffer();
  const imgPayload = { data: pngBuf.toString('base64'), contentType: 'image/png' };
  const tooMany = await act({ op: 'unload-summary', roundId, at: liveAt('14:00'), overall: 'good', colorResult: 'match', note: '', images: [imgPayload, imgPayload, imgPayload, imgPayload] });
  assert.equal(tooMany.status, 400);

  const unloadReqId = randomUUID();
  const unloadState = await (await fetch(base + '/kiln/state', { headers: { cookie } })).json() as any;
  const unloadBody = {
    request_id: unloadReqId,
    revision: unloadState.revision,
    catalog_version: unloadState.catalogVersion,
    command: {
      op: 'unload-summary',
      roundId,
      at: liveAt('14:00'),
      overall: 'good',
      colorResult: 'match',
      note: 'สีขาวครีมสวย',
      images: [imgPayload, imgPayload],
    },
  };
  const unloadRes = await fetch(base + '/kiln/action', {
    method: 'POST',
    headers: { cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(unloadBody),
  });
  assert.equal(unloadRes.status, 201);
  const afterUnload = await unloadRes.json() as any;
  const imageIds: number[] = afterUnload.state.rounds[0].unloadSummary.imageIds;
  assert.equal(imageIds.length, 2);

  // Replay with same request_id is idempotent and does not duplicate images
  const replayRes = await fetch(base + '/kiln/action', {
    method: 'POST',
    headers: { cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(unloadBody),
  });
  assert.equal(replayRes.status, 201);
  assert.equal((await replayRes.json() as any).replayed, true);
  assert.equal((await one(f.pool, 'SELECT count(*)::int n FROM kiln_round_images')).n, 2);

  // Audit event payload stripped raw base64
  const lastEvent = await one(f.pool, 'SELECT payload::text raw FROM kiln_workflow_events ORDER BY id DESC LIMIT 1');
  assert.ok(!lastEvent.raw.includes(imgPayload.data), 'Raw base64 must not be stored in kiln_workflow_events');

  // Image endpoint requires auth and serves WebP
  assert.equal((await fetch(`${base}/kiln/images/${imageIds[0]}`)).status, 401);
  const imgRes = await fetch(`${base}/kiln/images/${imageIds[0]}`, { headers: { cookie } });
  assert.equal(imgRes.status, 200);
  assert.match(imgRes.headers.get('content-type') || '', /image\/webp/);

  // QC candidate and opened QC report carry unloadSummary
  assert.equal(afterUnload.qcCandidates.length, 1);
  assert.equal(afterUnload.qcCandidates[0].unloadSummary.overall, 'good');
  assert.deepEqual(afterUnload.qcCandidates[0].unloadSummary.imageIds, imageIds);

  const openQc = await act({ op: 'qc-document-open', loadId: afterUnload.state.rounds[0].loads[0].id });
  assert.equal(openQc.status, 201);
  const docId = openQc.body.state.qcDocuments[0].id;
  assert.equal(openQc.body.qcReports[docId].unloadSummary.colorResult, 'match');
  assert.deepEqual(openQc.body.qcReports[docId].unloadSummary.imageIds, imageIds);

  // Permission check: kiln-config requires finishing.temperature, plan-edit allowed for finishing.fire
  await f.pool.query('UPDATE roles SET permissions=$1 WHERE id=1', [JSON.stringify(['finishing.read', 'finishing.fire'])]);
  const deniedConfig = await act({ op: 'kiln-config', kilnId: 5, active: true });
  assert.equal(deniedConfig.status, 403);
  const allowedPlan = await act({ op: 'plan', sourceId: f.sourceId, kilnId: 2, rail: 1, date: liveDay, unit: 'pieces', input: 20, pieces: 20 });
  assert.equal(allowedPlan.status, 201);
  const allowedEdit = await act({ op: 'plan-edit', planId: allowedPlan.body.state.plans.at(-1).id, kilnId: 2, rail: 2, date: liveDay, pieces: 15 });
  assert.equal(allowedEdit.status, 201);
});
