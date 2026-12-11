import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { productInput, tileFixture } from './tile-test-helpers.js';

const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok', dateStyle: 'short' }).format(new Date());
const bkk = (hhmm: string) => `${today}T${hhmm}:00+07:00`;

test('two-fire bisque workflow, shared raw-clay stock, direct unglazed fire, and executive overview integrity', async (t) => {
  const f = await tileFixture(t);
  const api = (path: string, method = 'GET', body?: unknown) => f.call(path, method, body);
  const { pool } = f;

  const posId = (await api('/positions', 'POST', { name: 'พนักงานผลิต' })).body.id;
  const workerId = (
    await api('/employees', 'POST', { code: 'B01', first_name: 'มานะ', last_name: 'ตั้งใจ', position_id: posId })
  ).body.id;

  const clearGlazeColor = (await api('/color-chart', 'POST', { name: 'ดินแดงเคลือบใส' })).body.id;
  const catalogBefore = await f.state();
  const redClay = catalogBefore.clay_types.find((c: any) => c.code === 'RED');
  assert.ok(redClay);

  // 1. Create product + configure body with recommend_bisque = true (no forced kiln destination)
  const boatProductId = (
    await api('/catalog/products', 'POST', {
      ...productInput,
      product_code: 'LT-W54',
      name: 'เรือใบ',
      shape: 'เรือใบ',
      size_1: 4,
      size_2: 8,
      size_unit: 'in',
    })
  ).body.id;

  const prodSettings = await api(`/catalog/products/${boatProductId}/production-settings`, 'POST', {
    expected_body_id: null,
    body_id: null,
    new_body_name: 'LT-W54 · เรือใบ',
    production: {
      pieces_per_rack: 100,
      rest_days: 0,
      pieces_per_sqm: 50,
      recommend_bisque: true,
    },
  });
  assert.equal(prodSettings.status, 201);

  const catalogAfter = await f.state();
  const savedBody = catalogAfter.bodies.find((b: any) => b.name === 'LT-W54 · เรือใบ');
  assert.equal(savedBody.recommend_bisque, true);
  assert.equal(savedBody.destination, 'color');

  // 2. Create multi-item order group: Line 1 = glazed (color), Line 2 = unglazed direct fire (kiln)
  const groupRes = await api('/pressing/order-groups', 'POST', {
    request_id: randomUUID(),
    purpose: 'customer',
    customer_reference: 'OD-BISQUE-01',
    items: [
      {
        product_id: boatProductId,
        clay_type_id: redClay.id,
        color_id: clearGlazeColor,
        production_destination: 'color',
        customer_pieces: 400,
        allowance_percent: 10,
      },
      {
        product_id: boatProductId,
        clay_type_id: redClay.id,
        color_id: null,
        production_destination: 'kiln',
        customer_pieces: 100,
        allowance_percent: 10,
      },
    ],
  });
  assert.equal(groupRes.status, 201);
  const glazedOrderId: number = groupRes.body.order_ids[0];
  const unglazedOrderId: number = groupRes.body.order_ids[1];

  const ordersList = (await api('/pressing/orders')).body.items;
  const glazedOrder = ordersList.find((o: any) => o.id === glazedOrderId);
  const unglazedOrder = ordersList.find((o: any) => o.id === unglazedOrderId);
  assert.equal(glazedOrder.production_destination, 'color');
  assert.equal(glazedOrder.recommend_bisque, true);
  assert.equal(glazedOrder.color_name, 'ดินแดงเคลือบใส');
  assert.equal(unglazedOrder.production_destination, 'kiln');
  assert.equal(unglazedOrder.color_id, null);
  assert.equal(unglazedOrder.color_name, null);

  // 3. Press clay for both orders (same type_id & clay)
  assert.equal(
    (
      await api('/pressing/entries', 'POST', {
        request_id: randomUUID(),
        order_id: glazedOrderId,
        pressed_on: '2026-11-01',
        employee_id: workerId,
        full_racks: 5,
        loose_pieces: 0,
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await api('/pressing/entries', 'POST', {
        request_id: randomUUID(),
        order_id: unglazedOrderId,
        pressed_on: '2026-11-01',
        employee_id: workerId,
        full_racks: 2,
        loose_pieces: 0,
      })
    ).status,
    201,
  );

  const stockRows = (await api('/pressing/stock')).body.items;
  const glazedSource = stockRows.find((s: any) => s.order_id === glazedOrderId);
  const unglazedSource = stockRows.find((s: any) => s.order_id === unglazedOrderId);
  assert.ok(glazedSource);
  assert.ok(unglazedSource);

  // 4. Verify order-route guards and Q3 shared stock (split same source into bisque 300 + color 100)
  assert.equal(
    (
      await api('/pressing/issues', 'POST', {
        request_id: randomUUID(),
        type_id: glazedOrder.type_id,
        order_id: glazedOrderId,
        destination: 'kiln',
        confirmed_ready: true,
        lines: [{ source_id: glazedSource.id, allocation: 'order', pieces: 50 }],
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await api('/pressing/issues', 'POST', {
        request_id: randomUUID(),
        type_id: unglazedOrder.type_id,
        order_id: unglazedOrderId,
        destination: 'bisque',
        confirmed_ready: true,
        lines: [{ source_id: unglazedSource.id, allocation: 'order', pieces: 50 }],
      })
    ).status,
    409,
  );

  // Issue 300 pcs to bisque (Round 1) and 100 pcs directly to color from the SAME source
  const bisqueIssue = await api('/pressing/issues', 'POST', {
    request_id: randomUUID(),
    type_id: glazedOrder.type_id,
    order_id: glazedOrderId,
    destination: 'bisque',
    confirmed_ready: true,
    lines: [{ source_id: glazedSource.id, allocation: 'order', pieces: 300 }],
  });
  assert.equal(bisqueIssue.status, 201);

  const directColorIssue = await api('/pressing/issues', 'POST', {
    request_id: randomUUID(),
    type_id: glazedOrder.type_id,
    order_id: glazedOrderId,
    destination: 'color',
    confirmed_ready: true,
    lines: [{ source_id: glazedSource.id, allocation: 'order', pieces: 100 }],
  });
  assert.equal(directColorIssue.status, 201);

  // Issue 100 pcs for unglazed direct fire
  const unglazedIssue = await api('/pressing/issues', 'POST', {
    request_id: randomUUID(),
    type_id: unglazedOrder.type_id,
    order_id: unglazedOrderId,
    destination: 'kiln',
    confirmed_ready: true,
    lines: [{ source_id: unglazedSource.id, allocation: 'order', pieces: 100 }],
  });
  assert.equal(unglazedIssue.status, 201);

  // Helper to run kiln workflow commands via HTTP
  let kilnRev = (await api('/kiln/state')).body.revision;
  const kilnMutate = async (command: Record<string, unknown>) => {
    const current = (await api('/kiln/state')).body;
    const res = await api('/kiln/action', 'POST', {
      request_id: randomUUID(),
      revision: kilnRev,
      catalog_version: current.catalogVersion,
      command,
    });
    assert.equal(res.status, 201, `kiln command ${command.op} failed: ${JSON.stringify(res.body)}`);
    kilnRev = res.body.revision;
    return res.body;
  };

  // 5. Verify kiln catalog exposes bisque:<glazedOrderId> (300 pcs) and order:<unglazedOrderId> (100 pcs, unglazed)
  const initialKiln = (await api('/kiln/state')).body;
  const bisqueSrc = initialKiln.sources.find((s: any) => s.sourceId === `bisque:${glazedOrderId}`);
  const unglazedSrc = initialKiln.sources.find((s: any) => s.sourceId === `order:${unglazedOrderId}`);
  assert.ok(bisqueSrc);
  assert.equal(bisqueSrc.stage, 'bisque');
  assert.equal(bisqueSrc.intendedColor, 'ดินแดงเคลือบใส');
  assert.equal(bisqueSrc.available, 300);
  assert.ok(unglazedSrc);
  assert.equal(unglazedSrc.stage, 'unglazed');
  assert.equal(unglazedSrc.available, 100);

  // 6. Fire Round 1 (Bisque only, 300 pcs) and unload with good=290, waste=10
  let kf = await kilnMutate({
    op: 'plan',
    sourceId: `bisque:${glazedOrderId}`,
    kilnId: 1,
    rail: 1,
    date: today,
    unit: 'pieces',
    input: 300,
    pieces: 300,
  });
  const bisquePlanId = kf.state.plans.at(-1).id;
  kf = await kilnMutate({
    op: 'start',
    kilnId: 1,
    rail: 1,
    at: bkk('08:00'),
    planLoads: [{ planId: bisquePlanId, pieces: 300 }],
  });
  const round1 = kf.state.rounds.at(-1);
  const bisqueLoadId = round1.loads[0].id;

  // Unload validation rejects mismatched good + waste != 300
  const currentBeforeUnload = (await api('/kiln/state')).body;
  const badUnload = await api('/kiln/action', 'POST', {
    request_id: randomUUID(),
    revision: kilnRev,
    catalog_version: currentBeforeUnload.catalogVersion,
    command: {
      op: 'unload-summary',
      roundId: round1.id,
      at: bkk('14:00'),
      overall: 'good',
      bisqueResults: [{ loadId: bisqueLoadId, goodPieces: 280, wastePieces: 10 }],
    },
  });
  assert.equal(badUnload.status, 400);

  // Valid Round 1 bisque unload (no colorResult needed for bisque-only round)
  kf = await kilnMutate({
    op: 'unload-summary',
    roundId: round1.id,
    at: bkk('14:00'),
    overall: 'good',
    bisqueResults: [{ loadId: bisqueLoadId, goodPieces: 290, wastePieces: 10 }],
    note: 'บรีสรอบ 1 สมบูรณ์',
  });

  // Assert NO QC document and NO QC candidate for Round 1 bisque!
  assert.equal((kf.state.qcDocuments ?? []).length, 0);
  assert.equal((kf.qcCandidates ?? []).length, 0);
  assert.equal(kf.summary.waitingQc, 0);

  // Verify kiln_bisque_outputs persisted atomically
  const boRows = (await pool.query('SELECT * FROM kiln_bisque_outputs')).rows;
  assert.equal(boRows.length, 1);
  assert.equal(boRows[0].good_pieces, 290);
  assert.equal(boRows[0].waste_pieces, 10);
  assert.equal(boRows[0].round_id, round1.id);
  const bisqueOutputId: number = boRows[0].id;

  // 7. Verify 290 good bisque pieces appear in Glazing queue with source_kind='bisque'
  const glazingQueue = (await api('/finishing/issues?status=active')).body.items;
  const bisqueQueueItem = glazingQueue.find((i: any) => i.source_kind === 'bisque' && i.bisque_output_id === bisqueOutputId);
  assert.ok(bisqueQueueItem, 'Expected bisque output to appear in finishing issues queue');
  assert.equal(bisqueQueueItem.unglazed_pieces, 290);
  assert.equal(bisqueQueueItem.bisque_round_id, round1.id);
  assert.equal(bisqueQueueItem.color_name, 'ดินแดงเคลือบใส');

  // Record glazing batch from bisque_output_id (290 -> 285 good, 5 glazing waste)
  const glazeRes = await api('/finishing/glazing', 'POST', {
    request_id: randomUUID(),
    bisque_output_id: bisqueOutputId,
    worked_on: today,
    worker_ids: [workerId],
    pieces: 290,
    pressing_waste: 0,
    glazing_waste: 5,
    good_pieces: 285,
  });
  assert.equal(glazeRes.status, 201);

  const glazingBatches = (await api('/finishing/glazing')).body.items;
  const bisqueBatch = glazingBatches.find((b: any) => b.id === glazeRes.body.id);
  assert.equal(bisqueBatch.from_bisque, true);
  assert.equal(bisqueBatch.bisque_output_id, bisqueOutputId);
  assert.equal(bisqueBatch.bisque_round_id, round1.id);
  assert.equal(bisqueBatch.issue_id, null);

  // 8. Fire Round 2 (Glazed 285 pcs) + Unglazed Direct Fire (100 pcs) -> BOTH generate QC A4
  const kilnBeforeRound2 = (await api('/kiln/state')).body;
  const glazedRound2Src = kilnBeforeRound2.sources.find((s: any) => s.sourceId === `order:${glazedOrderId}`);
  assert.equal(glazedRound2Src.stage, 'glaze');
  assert.equal(glazedRound2Src.available, 285);

  kf = await kilnMutate({
    op: 'plan',
    sourceId: `order:${glazedOrderId}`,
    kilnId: 1,
    rail: 2,
    date: today,
    unit: 'pieces',
    input: 285,
    pieces: 285,
  });
  const round2PlanId = kf.state.plans.at(-1).id;
  kf = await kilnMutate({
    op: 'plan',
    sourceId: `order:${unglazedOrderId}`,
    kilnId: 1,
    rail: 2,
    date: today,
    unit: 'pieces',
    input: 100,
    pieces: 100,
  });
  const unglazedPlanId = kf.state.plans.at(-1).id;
  kf = await kilnMutate({
    op: 'start',
    kilnId: 1,
    rail: 2,
    at: bkk('15:00'),
    planLoads: [
      { planId: round2PlanId, pieces: 285 },
      { planId: unglazedPlanId, pieces: 100 },
    ],
  });
  const round2 = kf.state.rounds.at(-1);
  kf = await kilnMutate({
    op: 'unload-summary',
    roundId: round2.id,
    at: bkk('18:00'),
    overall: 'good',
    colorResult: 'match',
  });

  // Both glazed Round 2 and unglazed direct fire must now be QC candidates (385 pcs total, NOT 685!)
  assert.equal(kf.qcCandidates.length, 2);
  assert.equal(kf.summary.waitingQc, 385);

  // Open & confirm QC document for Round 2 glazed load
  const round2GlazedLoad = round2.loads.find((l: any) => l.sourceId === `order:${glazedOrderId}`);
  kf = await kilnMutate({ op: 'qc-document-open', loadId: round2GlazedLoad.id });
  const doc = kf.state.qcDocuments.find((d: any) => d.roundId === round2.id);
  assert.ok(doc);
  kf = await kilnMutate({
    op: 'qc-draft-save',
    documentId: doc.id,
    at: bkk('18:30'),
    workerIds: [workerId],
    lines: [{ loadId: round2GlazedLoad.id, counts: { 'A+': 280, 'A-': 0, B: 0, waste: 5, underfired: 0, touchup: 0 }, defects: [{ name: 'บิ่น', pieces: 5 }] }],
  });
  const entryId = kf.state.qcDocuments.find((d: any) => d.id === doc.id).entries.at(-1).id;
  kf = await kilnMutate({ op: 'qc-draft-confirm', documentId: doc.id, entryId });
  assert.equal(kf.state.qcs.length, 1);

  // 9. Verify Executive Overview reports clean numbers without double-counting Round 1 bisque in QC
  const exec = await api('/executive/overview?preset=today&refresh=1');
  assert.equal(exec.status, 200);
  // Stage 5 Kiln fired 300 (Round 1 bisque: 290 good + 10 waste) + 285 (Round 2 glaze) + 100 (Unglazed) = 685
  assert.equal(exec.body.stages.kiln.received, 685);
  assert.equal(exec.body.stages.kiln.deducted, 10);
  assert.equal(exec.body.stages.kiln.transferred, 675);
  assert.equal(exec.body.stages.kiln.breakdown.bisqueGood, 290);
  assert.equal(exec.body.stages.kiln.breakdown.bisqueWaste, 10);
  // Stage 6 QC received ONLY 285 + 100 = 385 (Round 1 bisque 300 excluded!)
  assert.equal(exec.body.stages.qc.received, 385);
  // Stage 4 Glazing received 100 (direct color issue) + 290 (bisque good output) = 390
  assert.equal(exec.body.stages.glazing.received, 390);
  assert.equal(exec.body.stages.glazing.breakdown.fromPressing, 100);
  assert.equal(exec.body.stages.glazing.breakdown.fromBisque, 290);
});
