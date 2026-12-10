import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { productInput, tileFixture } from './tile-test-helpers.js';

const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok', dateStyle: 'short' }).format(new Date());
const bkk = (hhmm: string) => `${today}T${hhmm}:00+07:00`;

test('shipping module end-to-end: box master, order customer_name, employee filter, 3 sources, guards, followup, void, and executive Stage 7', async (t) => {
  const f = await tileFixture(t);
  const api = (path: string, method = 'GET', body?: unknown) => f.call(path, method, body);

  // 1. Setup positions & employees including Dev & ผู้บริหาร (must be excluded from shipping signatories)
  const workerPosId = (await api('/positions', 'POST', { name: 'คนงาน' })).body.id;
  const staffPosId = (await api('/positions', 'POST', { name: 'STAFF' })).body.id;
  const devPosId = (await api('/positions', 'POST', { name: 'Dev' })).body.id;
  const execPosId = (await api('/positions', 'POST', { name: 'ผู้บริหาร' })).body.id;

  const workerId = (await api('/employees', 'POST', { code: 'W01', first_name: 'สมชาย', last_name: 'ขยัน', position_id: workerPosId })).body.id;
  const staffId = (await api('/employees', 'POST', { code: 'S01', first_name: 'สมหญิง', last_name: 'จัดส่ง', position_id: staffPosId })).body.id;
  const devId = (await api('/employees', 'POST', { code: 'D01', first_name: 'เดฟ', last_name: 'ทดสอบ', position_id: devPosId })).body.id;
  const execId = (await api('/employees', 'POST', { code: 'E01', first_name: 'บอส', last_name: 'ใหญ่', position_id: execPosId })).body.id;

  // 2. Create box_type and attach packaging specs to product
  const boxRes = await api('/catalog/boxes', 'POST', {
    code: '8*8',
    name: 'กล่อง 8*8',
    width_cm: 21.2,
    length_cm: 36.1,
    height_cm: 22.0,
    note: 'กล่องมาตรฐาน',
  });
  assert.equal(boxRes.status, 201);
  const boxId = boxRes.body.id;

  const glazeColorId = (await api('/color-chart', 'POST', { name: 'พีค๊อก' })).body.id;
  const catalogBefore = await f.state();
  const whiteClay = catalogBefore.clay_types.find((c: any) => c.code === 'WHITE');
  assert.ok(whiteClay);

  const productId = (
    await api('/catalog/products', 'POST', {
      ...productInput,
      product_code: 'LT-428',
      name: '2*8',
      size_1: 2,
      size_2: 8,
      size_unit: 'in',
      box_type_id: boxId,
      pieces_per_box_domestic: 90,
      pieces_per_box_export: 75,
      packing_note: 'บรรจุมาตรฐาน 2*8',
    })
  ).body.id;

  const prodSettings = await api(`/catalog/products/${productId}/production-settings`, 'POST', {
    expected_body_id: null,
    body_id: null,
    new_body_name: 'LT-428 · 2*8',
    production: { pieces_per_rack: 100, rest_days: 0, pieces_per_sqm: 90 },
  });
  assert.equal(prodSettings.status, 201);

  // 3. Create production order group with customer_name
  const groupRes = await api('/pressing/order-groups', 'POST', {
    request_id: randomUUID(),
    purpose: 'customer',
    customer_reference: 'J690614',
    customer_name: 'บจ.มั่งคั่งทวีคูณ',
    note: 'ส่งด่วน',
    items: [
      {
        product_id: productId,
        clay_type_id: whiteClay.id,
        color_id: glazeColorId,
        production_destination: 'color',
        customer_pieces: 270,
        allowance_percent: 10,
      },
    ],
  });
  assert.equal(groupRes.status, 201);
  const orderId = groupRes.body.order_ids[0];
  const groupId = groupRes.body.id;

  // Verify customer_name is returned in order-groups list
  const groupsList = await api('/pressing/order-groups?page=1&pageSize=10');
  assert.equal(groupsList.status, 200);
  assert.equal(groupsList.body.items[0].customer_name, 'บจ.มั่งคั่งทวีคูณ');

  // Verify customer_name can be updated on group header
  const editGroup = await api(`/pressing/order-groups/${groupId}`, 'PUT', {
    customer_name: 'บจ.มั่งคั่งทวีคูณ จำกัด',
    note: 'ส่งด่วน กทม.',
  });
  assert.equal(editGroup.status, 200);

  // 4. Press -> Issue -> Glaze -> Kiln -> QC (allocate 270 to order + 30 to stock)
  const entryRes = await api('/pressing/entries', 'POST', {
    request_id: randomUUID(),
    order_id: orderId,
    pressed_on: today,
    employee_id: workerId,
    full_racks: 3,
    loose_pieces: 0,
  });
  assert.equal(entryRes.status, 201);

  const stockSources = (await api('/pressing/stock')).body.items;
  const srcId = stockSources[0].id;
  const ordersNow = (await api('/pressing/orders')).body.items;
  const orderRow = ordersNow.find((o: any) => o.id === orderId);
  const issueRes = await api('/pressing/issues', 'POST', {
    request_id: randomUUID(),
    type_id: orderRow.type_id,
    order_id: orderId,
    destination: 'color',
    confirmed_ready: true,
    lines: [{ source_id: srcId, allocation: 'order', pieces: 300 }],
  });
  assert.equal(issueRes.status, 201);

  const glazeRes = await api('/finishing/glazing', 'POST', {
    request_id: randomUUID(),
    issue_id: issueRes.body.id,
    worked_on: today,
    worker_ids: [workerId],
    pieces: 300,
    pressing_waste: 0,
    glazing_waste: 0,
    good_pieces: 300,
  });
  assert.equal(glazeRes.status, 201);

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

  let kf = await kilnMutate({
    op: 'plan',
    sourceId: `order:${orderId}`,
    kilnId: 1,
    rail: 1,
    date: today,
    unit: 'pieces',
    input: 300,
    pieces: 300,
  });
  const planId = kf.state.plans.at(-1).id;
  kf = await kilnMutate({
    op: 'start',
    kilnId: 1,
    rail: 1,
    at: bkk('08:00'),
    planLoads: [{ planId, pieces: 300 }],
  });
  const round = kf.state.rounds.at(-1);
  const loadId = round.loads[0].id;

  kf = await kilnMutate({
    op: 'unload-summary',
    roundId: round.id,
    at: bkk('10:00'),
    overall: 'good',
    colorResult: 'match',
  });
  kf = await kilnMutate({ op: 'qc-document-open', loadId });
  const doc = kf.state.qcDocuments.find((d: any) => d.roundId === round.id);
  kf = await kilnMutate({
    op: 'qc-draft-save',
    documentId: doc.id,
    at: bkk('11:00'),
    workerIds: [workerId],
    lines: [{ loadId, counts: { 'A+': 300, 'A-': 0, B: 0, waste: 0, underfired: 0, touchup: 0 }, defects: [] }],
  });
  const entryId = kf.state.qcDocuments.find((d: any) => d.id === doc.id).entries.at(-1).id;
  kf = await kilnMutate({ op: 'qc-draft-confirm', documentId: doc.id, entryId });
  const qcId = kf.state.qcs[0].id;

  kf = await kilnMutate({
    op: 'allocate',
    qcId,
    grade: 'A+',
    destination: 'order',
    pieces: 270,
    at: bkk('11:30'),
  });
  kf = await kilnMutate({
    op: 'allocate',
    qcId,
    grade: 'A+',
    destination: 'stock',
    pieces: 30,
    at: bkk('11:35'),
  });

  // 5. Check shipping overview: queue + employee filter (excludes Dev & ผู้บริหาร)
  const overviewRes = await api('/shipping/overview');
  assert.equal(overviewRes.status, 200);
  const overview = overviewRes.body;
  assert.equal(overview.orderQueue.length, 1);
  assert.equal(overview.orderQueue[0].available_pieces, 270);
  assert.equal(overview.orderQueue[0].customer_name, 'บจ.มั่งคั่งทวีคูณ จำกัด');
  assert.equal(overview.orderQueue[0].pieces_per_box_domestic, 90);
  assert.equal(overview.orderQueue[0].pieces_per_box_export, 75);
  assert.equal(overview.stockQueue.length, 1);
  assert.equal(overview.stockQueue[0].balance, 30);

  const empIds = overview.employees.map((e: any) => e.id);
  assert.ok(empIds.includes(workerId));
  assert.ok(empIds.includes(staffId));
  assert.ok(!empIds.includes(devId), 'Dev position must be excluded');
  assert.ok(!empIds.includes(execId), 'ผู้บริหาร position must be excluded');

  // Verify rejecting Dev/ผู้บริหาร on createTransfer
  const badSignatoryRes = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(),
    transfer_at: bkk('13:00'),
    requester_employee_id: devId,
    items: [{ source_kind: 'manual', product_label: '2*8', boxes: 0, loose_pieces: 6, pieces: 6 }],
  });
  assert.equal(badSignatoryRes.status, 400);

  // 6. Create draft transfer combining ALL 3 sources: partial order (180 of 270), finished stock (20 of 30), and manual sample (6)
  const stockItem = overview.stockQueue[0];
  const draftRes = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(),
    doc_prefix: 'T-B1',
    packing_market: 'domestic',
    transfer_at: bkk('13:00'),
    source_warehouse: 'TJ1',
    destination_name: 'สำนักงานกรุงเทพฯ PLANT 1',
    carrier_name: 'วสันต์',
    destination_province: 'กรุงเทพฯ',
    shipping_cost: 3500,
    requester_employee_id: staffId,
    sender_employee_id: workerId,
    items: [
      {
        source_kind: 'order',
        order_id: orderId,
        boxes: 2,
        loose_pieces: 0,
        pieces: 180,
        line_note: 'มาบางส่วน',
      },
      {
        source_kind: 'finished_stock',
        product_id: stockItem.product_id,
        type_id: stockItem.type_id,
        clay: stockItem.clay,
        color_id: stockItem.color_id,
        color_name: stockItem.color_name,
        grade: stockItem.grade,
        boxes: 0,
        loose_pieces: 20,
        pieces: 20,
        job_no: 'S690002',
        customer_name: 'เบิกใช้ในกิจการ',
      },
      {
        source_kind: 'manual',
        product_id: productId,
        product_label: '2*8',
        detail_label: 'พีค๊อก (ตัวอย่าง)',
        boxes: 0,
        loose_pieces: 6,
        pieces: 6,
        job_no: 'SAMPLE',
        customer_name: 'บจ.อินทีเรีย',
      },
    ],
  });
  assert.equal(draftRes.status, 201);
  const transferId = draftRes.body.id;
  assert.match(draftRes.body.transfer_no, /^T-B1-\d{4}001$/);

  // Confirm dispatch -> deducts 180 from order queue and 20 from finished stock
  const confirmRes = await api(`/shipping/transfers/${transferId}/confirm`, 'POST', {
    dispatched_at: bkk('13:30'),
  });
  assert.equal(confirmRes.status, 200);

  const afterConfirm = (await api('/shipping/overview')).body;
  assert.equal(afterConfirm.orderQueue[0].available_pieces, 90);
  assert.equal(afterConfirm.orderQueue[0].shipped_pieces, 180);
  assert.equal(afterConfirm.stockQueue[0].balance, 10);

  // 7. Integrity Guard #1: Direct void of linked finished_stock_movement from Stock must return 409
  const detailAfter = (await api(`/shipping/transfers/${transferId}`)).body;
  const linkedMovementId = detailAfter.items[1].finished_stock_movement_id;
  assert.ok(linkedMovementId);
  const blockStockVoid = await api(`/stock/finished/movements/${linkedMovementId}/void`, 'POST', {
    reason: 'ลองยกเลิกจากหน้าสต็อก',
  });
  assert.equal(blockStockVoid.status, 409);

  // 8. Integrity Guard #2: Over-shipping remaining 90 (trying to ship 100) must fail 409 on confirm
  const overDraft = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(),
    transfer_at: bkk('14:00'),
    items: [{ source_kind: 'order', order_id: orderId, boxes: 1, loose_pieces: 10, pieces: 100 }],
  });
  assert.equal(overDraft.status, 201);
  const overConfirm = await api(`/shipping/transfers/${overDraft.body.id}/confirm`, 'POST', {});
  assert.equal(overConfirm.status, 409);
  const delOver = await api(`/shipping/transfers/${overDraft.body.id}`, 'DELETE');
  assert.equal(delOver.status, 200);

  // 9. Integrity Guard #3: Reducing QC order allocation below shipped (180) must fail 409 via assertShippingOrderBalances
  // Top up 20 opening stock so zeroing stockAlloc passes assertFinishedStockNonNegative and isolates assertShippingOrderBalances
  const openStock = await api('/stock/finished/movements', 'POST', {
    movement_type: 'opening',
    product_id: stockItem.product_id,
    type_id: stockItem.type_id,
    clay: stockItem.clay,
    color_id: stockItem.color_id,
    color_name: stockItem.color_name,
    grade: stockItem.grade,
    pieces: 20,
    occurred_at: bkk('12:00'),
    note: 'ยกยอดทดสอบ guard',
  });
  assert.equal(openStock.status, 201);

  const currentKiln = (await api('/kiln/state')).body;
  const orderAlloc = currentKiln.state.allocations.find((a: any) => a.destination === 'order');
  const stockAlloc = currentKiln.state.allocations.find((a: any) => a.destination === 'stock');
  assert.ok(orderAlloc && stockAlloc);
  const badQcCorrect = await api('/kiln/action', 'POST', {
    request_id: randomUUID(),
    revision: kilnRev,
    catalog_version: currentKiln.catalogVersion,
    command: {
      op: 'correct',
      reason: 'ทดสอบลดยอด QC ต่ำกว่าที่ส่งแล้ว',
      allocations: [
        { id: stockAlloc.id, pieces: 0 },
        { id: orderAlloc.id, pieces: 150 },
      ],
    },
  });
  assert.equal(badQcCorrect.status, 409, `expected 409, got ${badQcCorrect.status}: ${JSON.stringify(badQcCorrect.body)}`);
  assert.match(String(badQcCorrect.body.error ?? ''), /ใบโอนจัดส่ง/);

  // 10. Followup: record sales bill & mark all received -> auto status 'received'
  const followupRes = await api(`/shipping/transfers/${transferId}/followup`, 'PATCH', {
    receiver_name: 'คุณสมศรี กทม.',
    mark_all_received: true,
    received_on: today,
    received_at: bkk('17:00'),
    items: [
      { id: detailAfter.items[0].id, sales_bill_date: today, sales_bill_no: 'INV-6912001' },
    ],
  });
  assert.equal(followupRes.status, 200);
  assert.equal(followupRes.body.status, 'received');

  const detailReceived = (await api(`/shipping/transfers/${transferId}`)).body;
  assert.equal(detailReceived.items[0].sales_bill_no, 'INV-6912001');
  assert.equal(detailReceived.items[0].sales_bill_date, today);
  assert.equal(detailReceived.items[0].received_on, today);

  // 11. Check Executive Overview Stage 7 (no double-counting with stock)
  const execRes = await api('/executive/overview?preset=today&refresh=1');
  assert.equal(execRes.status, 200);
  const execStage = execRes.body.stages.shipping;
  assert.equal(execStage.transferred, 206); // 180 + 20 + 6
  assert.equal(execStage.liveBalance, 90); // 270 - 180 remaining ready order
  assert.equal(execStage.breakdown.transferDocs, 1);
  assert.equal(execStage.breakdown.receivedDocs, 1);
  assert.equal(execStage.breakdown.fromOrderPieces, 180);
  assert.equal(execStage.breakdown.fromStockPieces, 20);
  assert.equal(execStage.breakdown.manualPieces, 6);
  assert.equal(execStage.breakdown.directStockOutPieces, 0);
  assert.equal(execStage.breakdown.shippingCostTotal, 3500);
  assert.equal(execRes.body.drilldowns.shipping.length, 1);

  // 12. Void confirmed transfer -> restores order available balance (270) and finished stock balance (30)
  const voidRes = await api(`/shipping/transfers/${transferId}/void`, 'POST', {
    reason: 'เปลี่ยนคันรถขนส่ง',
  });
  assert.equal(voidRes.status, 200);

  const afterVoid = (await api('/shipping/overview')).body;
  assert.equal(afterVoid.orderQueue[0].available_pieces, 270);
  assert.equal(afterVoid.stockQueue[0].balance, 50); // 30 from QC + 20 opening restored
});
