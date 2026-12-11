import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import sharp from 'sharp';
import { createTestSupplier } from './raw-clay-test-helpers.js';
import { bodyInput, productInput, profileInput, tileFixture } from './tile-test-helpers.js';

const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok', dateStyle: 'short' }).format(new Date());
const bkk = (hhmm: string, date = today) => `${date}T${hhmm}:00+07:00`;

async function createUserCookie(
  f: Awaited<ReturnType<typeof tileFixture>>,
  username: string,
  permissions: string[],
) {
  const roleRes = await f.call('/roles', 'POST', { name: `role-${username}-${randomUUID().slice(0, 6)}`, permissions });
  assert.equal(roleRes.status, 201, `create role failed: ${JSON.stringify(roleRes.body)}`);
  const password = 'QaBugHuntPassword#2026';
  const userRes = await f.call('/users', 'POST', {
    username,
    name: username,
    role_id: roleRes.body.id,
    password,
  });
  assert.equal(userRes.status, 201, `create user failed: ${JSON.stringify(userRes.body)}`);
  const loginRes = await f.call('/login', 'POST', { username, password }, '');
  assert.equal(loginRes.status, 200, `login failed: ${JSON.stringify(loginRes.body)}`);
  return { userId: userRes.body.id as number, cookie: loginRes.cookie };
}

test('Suite A (TC-RC-01..10): Raw Clay boundary, midnight 24h, duplicates, over-issue, split adjustment, supplier deactivate & merge', async (t) => {
  const f = await tileFixture(t);
  const initial = await f.call('/raw-clay/state');
  assert.equal(initial.status, 200);
  let revision = initial.body.revision;

  const whiteClay = initial.body.clay_types.find((c: any) => c.code === 'WHITE').id;
  const empId = (await f.pool.query("INSERT INTO employees(code,first_name) VALUES('RC-01','สมชาย') RETURNING id")).rows[0].id;
  const supA = await createTestSupplier(f, revision, 'หจก.ดินขาวสยาม');
  revision = supA.revision;
  const supB = await createTestSupplier(f, revision, 'บจก.แร่แดงลำปาง');
  revision = supB.revision;

  const img = (await sharp({ create: { width: 320, height: 180, channels: 3, background: 'white' } }).png().toBuffer()).toString('base64');
  const cmd = async (action: string, payload: unknown) => {
    const res = await f.call('/raw-clay/action', 'POST', { requestId: randomUUID(), revision, action, payload });
    if (res.status === 200 && res.body?.revision != null) revision = res.body.revision;
    return res;
  };

  // TC-RC-01 & TC-RC-02: Draft -> confirm without image (400) -> confirm with image + midnight crossing 23:55 -> 00:05
  const receiptData = {
    clayTypeId: whiteClay,
    supplierId: supA.id,
    clayColorId: null,
    occurredAt: '2026-06-02T00:20:00+07:00',
    weighInAt: '2026-06-01T23:55:00+07:00',
    weighOutAt: '2026-06-02T00:05:00+07:00',
    tareKg: '1000',
    grossKg: '1100',
    netKg: '100',
    plateIn: '80-1234',
    plateOut: '80-1234',
    employeeId: empId,
    supplier: 'หจก.ดินขาวสยาม',
    billNumber: 'B-DUP-01',
    documentDate: '2026-06-01',
    tradeName: 'ดินขาว 1',
  };
  const draft = await cmd('save', { kind: 'receipt', data: receiptData });
  assert.equal(draft.status, 200, `TC-RC-01/02 draft failed: ${JSON.stringify(draft.body)}`);
  const receiptId = draft.body.document.id;
  assert.equal((await f.call('/raw-clay/state')).body.stock.length, 0, 'TC-RC-01 draft must not affect stock');
  assert.equal((await cmd('confirm', { id: receiptId })).status, 400, 'TC-RC-01 confirm without image must fail 400');
  const confirmed = await cmd('confirm', { id: receiptId, images: [{ data: img, contentType: 'image/png' }] });
  assert.equal(confirmed.status, 200, `TC-RC-01 confirm failed: ${JSON.stringify(confirmed.body)}`);
  assert.equal((await f.call('/raw-clay/state')).body.stock[0].balanceKg, '100.000');

  // TC-RC-03: weighOutAt before weighInAt AND occurredAt before weighOutAt must fail 400
  const badWeighOrder = await cmd('save', {
    kind: 'receipt',
    data: { ...receiptData, billNumber: 'B-BAD-1', weighInAt: '2026-06-02T08:00:00+07:00', weighOutAt: '2026-06-02T07:55:00+07:00', occurredAt: '2026-06-02T08:10:00+07:00' },
  });
  assert.equal(badWeighOrder.status, 400, 'TC-RC-03 weighOutAt < weighInAt must return 400');
  const badArriveOrder = await cmd('save', {
    kind: 'receipt',
    data: { ...receiptData, billNumber: 'B-BAD-2', weighInAt: '2026-06-02T08:00:00+07:00', weighOutAt: '2026-06-02T08:15:00+07:00', occurredAt: '2026-06-02T08:10:00+07:00' },
  });
  assert.equal(badArriveOrder.status, 400, 'TC-RC-03 occurredAt < weighOutAt must return 400');

  // TC-RC-04: duplicate bill detection
  const dup = await f.call(`/raw-clay/duplicates?supplierId=${supA.id}&billNumber=B-DUP-01&documentDate=2026-06-01&plate=80-1234`);
  assert.equal(dup.status, 200);
  assert.ok((dup.body.documents?.length ?? 0) >= 1, `TC-RC-04 expected duplicate warning: ${JSON.stringify(dup.body)}`);

  // TC-RC-05: over-issue (100.001 > 100) must fail 409
  const overIssueDraft = await cmd('save', {
    kind: 'issue',
    data: { clayTypeId: whiteClay, supplierId: supA.id, employeeId: empId, occurredAt: '2026-06-02T10:00:00+07:00', quantityKg: '100.001' },
  });
  assert.equal(overIssueDraft.status, 200);
  const overIssueConfirm = await cmd('confirm', { id: overIssueDraft.body.document.id });
  assert.equal(overIssueConfirm.status, 409, `TC-RC-05 expected 409 over-issue, got ${overIssueConfirm.status}`);

  // TC-RC-06 & TC-RC-07: issue 20 -> adjustment to 50 -> correct receipt to 120 (anchor holds 50) -> invalid historical correct to 10 (409) -> cancel receipt (409) vs cancel issue (200)
  const issue20 = await cmd('save', {
    kind: 'issue',
    data: { clayTypeId: whiteClay, supplierId: supA.id, employeeId: empId, occurredAt: '2026-06-02T11:00:00+07:00', quantityKg: '20' },
  });
  assert.equal((await cmd('confirm', { id: issue20.body.document.id })).status, 200);
  const adj50 = await cmd('save', {
    kind: 'adjustment',
    data: { clayTypeId: whiteClay, supplierId: supA.id, employeeId: empId, occurredAt: '2026-06-02T12:00:00+07:00', countedKg: '50', reason: 'ตรวจนับกลางวัน' },
  });
  assert.equal((await cmd('confirm', { id: adj50.body.document.id })).status, 200);
  const corr120 = await cmd('correct', { id: receiptId, data: { ...receiptData, grossKg: '1120', netKg: '120' }, reason: 'แก้บิลชั่ง' });
  assert.equal(corr120.status, 200);
  assert.equal((await f.call('/raw-clay/state')).body.stock[0].balanceKg, '50.000');
  const corrBad = await cmd('correct', { id: receiptId, data: { ...receiptData, grossKg: '1010', netKg: '10' }, reason: 'ทำยอดติดลบ' });
  assert.equal(corrBad.status, 409, 'TC-RC-06 historical negative correction must return 409');
  assert.equal((await cmd('cancel', { id: receiptId, reason: 'ลองยกเลิกใบรับที่ใช้แล้ว' })).status, 409, 'TC-RC-07 cancel used receipt must return 409');

  // TC-RC-08 & TC-RC-09: deactivate supplier blocks new receipt; merge supplier B into A
  const recB = await cmd('save', {
    kind: 'receipt',
    data: { ...receiptData, supplierId: supB.id, supplier: 'บจก.แร่แดงลำปาง', billNumber: 'B-SUP-B', occurredAt: '2026-06-02T13:00:00+07:00', weighInAt: '2026-06-02T12:30:00+07:00', weighOutAt: '2026-06-02T12:45:00+07:00' },
  });
  assert.equal((await cmd('confirm', { id: recB.body.document.id, images: [{ data: img, contentType: 'image/png' }] })).status, 200);

  const preview = await f.call(`/raw-clay/suppliers/merge-preview?id=${supB.id}&targetId=${supA.id}`);
  assert.equal(preview.status, 200, `TC-RC-09 merge-preview failed: ${JSON.stringify(preview.body)}`);

  const merged = await f.call('/raw-clay/suppliers/action', 'POST', {
    requestId: randomUUID(),
    revision,
    action: 'merge',
    payload: { id: supB.id, targetId: supA.id, reason: 'รวมชื่อซ้ำ', previewToken: preview.body.previewToken },
  });
  assert.equal(merged.status, 200, `TC-RC-09 merge failed: ${JSON.stringify(merged.body)}`);
  revision = merged.body.revision;

  const supHistory = await f.call(`/raw-clay/suppliers/${supA.id}/history`);
  assert.equal(supHistory.status, 200);
  assert.ok(Array.isArray(supHistory.body.items ?? supHistory.body.history ?? supHistory.body));

  // Deactivate supA (set-accepting: false) and try confirming receipt
  const deactivate = await f.call('/raw-clay/suppliers/action', 'POST', {
    requestId: randomUUID(),
    revision,
    action: 'set-accepting',
    payload: { id: supA.id, accepting: false },
  });
  assert.equal(deactivate.status, 200, `TC-RC-08 deactivate failed: ${JSON.stringify(deactivate.body)}`);
  revision = deactivate.body.revision;
  const blockedDraft = await cmd('save', {
    kind: 'receipt',
    data: { ...receiptData, billNumber: 'B-INACTIVE', occurredAt: '2026-06-03T10:00:00+07:00', weighInAt: '2026-06-03T09:00:00+07:00', weighOutAt: '2026-06-03T09:30:00+07:00' },
  });
  assert.ok(blockedDraft.status === 400 || blockedDraft.status === 409, `TC-RC-08 expected 400/409 for inactive supplier, got ${blockedDraft.status}: ${JSON.stringify(blockedDraft.body)}`);

  // TC-RC-10: invalid image base64 / contentType
  const reactivate = await f.call('/raw-clay/suppliers/action', 'POST', {
    requestId: randomUUID(),
    revision,
    action: 'set-accepting',
    payload: { id: supA.id, accepting: true },
  });
  assert.equal(reactivate.status, 200);
  revision = reactivate.body.revision;
  const imgDraft = await cmd('save', {
    kind: 'receipt',
    data: { ...receiptData, billNumber: 'B-BAD-IMG', occurredAt: '2026-06-03T11:00:00+07:00', weighInAt: '2026-06-03T10:00:00+07:00', weighOutAt: '2026-06-03T10:30:00+07:00' },
  });
  assert.equal(imgDraft.status, 200);
  const badImgConfirm = await cmd('confirm', {
    id: imgDraft.body.document.id,
    images: [{ data: Buffer.from('not-a-real-image').toString('base64'), contentType: 'image/png' }],
  });
  assert.ok(badImgConfirm.status === 400 || badImgConfirm.status === 415, `TC-RC-10 expected 400/415 for corrupt image, got ${badImgConfirm.status}: ${JSON.stringify(badImgConfirm.body)}`);
});

test('Suite B (TC-PR-01..12): Pressing order groups, OS+mesh guard, allowance 4/5/20/21, edit header lock, rest_days, shared bisque/color issue, route guard, reversal & release', async (t) => {
  const f = await tileFixture(t);
  const api = (path: string, method = 'GET', body?: unknown) => f.call(path, method, body);

  const posId = (await api('/positions', 'POST', { name: 'คนงาน' })).body.id;
  const workerId = (await api('/employees', 'POST', { code: 'P01', first_name: 'ป้อม', last_name: 'ปั๊มเก่ง', position_id: posId })).body.id;
  const colorId = (await api('/color-chart', 'POST', { name: 'เขียวหยก' })).body.id;
  const state = await f.state();
  const whiteClay = state.clay_types.find((c: any) => c.code === 'WHITE');
  const redClay = state.clay_types.find((c: any) => c.code === 'RED');

  const prodStd = (await api('/catalog/products', 'POST', { ...productInput, product_code: 'PR-STD', name: '4*4 มาตรฐาน' })).body.id;
  assert.equal((await api(`/catalog/products/${prodStd}/production-settings`, 'POST', {
    expected_body_id: null, body_id: null, new_body_name: 'PR-STD body',
    production: { pieces_per_rack: 100, rest_days: 3, pieces_per_sqm: 100, recommend_bisque: true },
  })).status, 201);

  const prodMesh = (await api('/catalog/products', 'POST', { ...productInput, product_code: 'PR-MESH', name: '1*1 ตาข่าย', mounting_type: 'mesh' })).body.id;
  assert.equal((await api(`/catalog/products/${prodMesh}/production-settings`, 'POST', {
    expected_body_id: null, body_id: null, new_body_name: 'PR-MESH body',
    production: { pieces_per_rack: 100, rest_days: 0, pieces_per_sqm: 100 },
  })).status, 201);

  // TC-PR-01 & TC-PR-05: Multi-item OD (color + unglazed kiln) with customer_name
  const g1 = await api('/pressing/order-groups', 'POST', {
    request_id: randomUUID(),
    purpose: 'customer',
    customer_reference: 'JOB-PR-01',
    customer_name: 'บจ.ลูกค้าเอ',
    items: [
      { product_id: prodStd, clay_type_id: whiteClay.id, color_id: colorId, production_destination: 'color', customer_pieces: 200, allowance_percent: 5 },
      { product_id: prodStd, clay_type_id: redClay.id, color_id: null, production_destination: 'kiln', customer_pieces: 100, allowance_percent: 20 },
    ],
  });
  assert.equal(g1.status, 201, `TC-PR-01 failed: ${JSON.stringify(g1.body)}`);
  const [colorOrderId, kilnOrderId] = g1.body.order_ids as number[];

  // TC-PR-02: OS normal passes (uses target_pieces), OS + mesh must fail 400
  const osOk = await api('/pressing/order-groups', 'POST', {
    request_id: randomUUID(),
    purpose: 'stock',
    customer_reference: 'OS-PR-01',
    items: [{ product_id: prodStd, clay_type_id: whiteClay.id, color_id: colorId, production_destination: 'color', target_pieces: 100 }],
  });
  assert.equal(osOk.status, 201, `TC-PR-02 OS normal failed: ${JSON.stringify(osOk.body)}`);
  const osMeshBad = await api('/pressing/order-groups', 'POST', {
    request_id: randomUUID(),
    purpose: 'stock',
    customer_reference: 'OS-MESH-BAD',
    items: [{ product_id: prodMesh, clay_type_id: whiteClay.id, color_id: colorId, production_destination: 'color', target_pieces: 100 }],
  });
  assert.equal(osMeshBad.status, 400, `TC-PR-02 OS+mesh must fail 400, got ${osMeshBad.status}`);

  // TC-PR-03: Allowance 4% and 21% rejected (5% & 20% already passed above)
  for (const badPct of [4, 21]) {
    const r = await api('/pressing/order-groups', 'POST', {
      request_id: randomUUID(),
      purpose: 'customer',
      customer_reference: `ALLOW-${badPct}`,
      items: [{ product_id: prodStd, clay_type_id: whiteClay.id, color_id: colorId, production_destination: 'color', customer_pieces: 100, allowance_percent: badPct }],
    });
    assert.equal(r.status, 400, `TC-PR-03 allowance ${badPct}% must fail 400, got ${r.status}`);
  }

  // TC-PR-06: Record pressing entry (5 racks + 0 loose = 500 pcs) -> edit -> adjust
  const ent1 = await api('/pressing/entries', 'POST', {
    request_id: randomUUID(),
    order_id: colorOrderId,
    pressed_on: today,
    employee_id: workerId,
    full_racks: 4,
    loose_pieces: 50,
  });
  assert.equal(ent1.status, 201);
  const editEnt = await api(`/pressing/entries/${ent1.body.id}`, 'PUT', {
    pressed_on: today,
    employee_id: workerId,
    full_racks: 5,
    loose_pieces: 20,
    note: 'นับแผงใหม่',
  });
  assert.equal(editEnt.status, 200, `TC-PR-06 editEntry failed: ${JSON.stringify(editEnt.body)}`);

  // TC-PR-04: After pressing started, can edit customer_name; check if customer_reference is locked
  const editName = await api(`/pressing/order-groups/${g1.body.id}`, 'PUT', {
    customer_name: 'บจ.ลูกค้าเอ (แก้ไข)',
    note: 'อัปเดตหมายเหตุ',
  });
  assert.equal(editName.status, 200, `TC-PR-04 edit customer_name failed: ${JSON.stringify(editName.body)}`);

  const tryChangeJobNo = await api(`/pressing/order-groups/${g1.body.id}`, 'PUT', {
    customer_reference: 'JOB-CHANGED-AFTER-PRESS',
    customer_name: 'บจ.ลูกค้าเอ (แก้ไข)',
  });
  assert.equal(tryChangeJobNo.status, 409, `TC-PR-04 changing JOB NO after pressing must return 409, got ${tryChangeJobNo.status}`);
  const groupAfter = (await api('/pressing/order-groups?page=1&pageSize=20')).body.items.find((x: any) => Number(x.id ?? x.group_id) === g1.body.id);
  assert.ok(groupAfter, 'group must exist in order-groups list');
  assert.equal(groupAfter.customer_reference, 'JOB-PR-01');
  assert.equal(groupAfter.customer_name, 'บจ.ลูกค้าเอ (แก้ไข)');

  // TC-PR-10: recommend_bisque flag present
  const ordersNow = (await api('/pressing/orders')).body.items;
  const colorOrder = ordersNow.find((o: any) => o.id === colorOrderId);
  const kilnOrder = ordersNow.find((o: any) => o.id === kilnOrderId);
  assert.equal(colorOrder.recommend_bisque, true, 'TC-PR-10 recommend_bisque must be true');

  // TC-PR-09: rest_days = 3 -> issuing without confirmed_ready must fail (400/409)
  const stockSources = (await api('/pressing/stock')).body.items;
  const srcColor = stockSources.find((s: any) => s.order_id === colorOrderId);
  assert.ok(srcColor && Number(srcColor.remaining_pieces) === 520);

  const issueUnready = await api('/pressing/issues', 'POST', {
    request_id: randomUUID(),
    type_id: colorOrder.type_id,
    order_id: colorOrderId,
    destination: 'color',
    confirmed_ready: false,
    lines: [{ source_id: srcColor.id, allocation: 'order', pieces: 100 }],
  });
  assert.ok(issueUnready.status === 400 || issueUnready.status === 409, `TC-PR-09 unready rest_days issue should fail, got ${issueUnready.status}`);

  // Update entry pressed_on to 5 days ago so rest_days=3 is satisfied for TC-PR-07/08/11/12
  assert.equal((await api(`/pressing/entries/${ent1.body.id}`, 'PUT', {
    pressed_on: '2026-01-01', employee_id: workerId, full_racks: 5, loose_pieces: 20, note: 'ครบวันพักแล้ว',
  })).status, 200);

  // TC-PR-08: Cross-destination issue guard (color order -> kiln must fail)
  const badDest = await api('/pressing/issues', 'POST', {
    request_id: randomUUID(),
    type_id: colorOrder.type_id,
    order_id: colorOrderId,
    destination: 'kiln',
    confirmed_ready: true,
    lines: [{ source_id: srcColor.id, allocation: 'order', pieces: 100 }],
  });
  assert.ok(badDest.status === 400 || badDest.status === 409, `TC-PR-08 color->kiln must fail, got ${badDest.status}`);

  // Press for kiln order and test kiln -> color guard
  await api('/pressing/entries', 'POST', {
    request_id: randomUUID(), order_id: kilnOrderId, pressed_on: '2026-01-01', employee_id: workerId, full_racks: 2, loose_pieces: 0,
  });
  const srcKiln = (await api('/pressing/stock')).body.items.find((s: any) => s.order_id === kilnOrderId);
  const badDest2 = await api('/pressing/issues', 'POST', {
    request_id: randomUUID(),
    type_id: kilnOrder.type_id,
    order_id: kilnOrderId,
    destination: 'color',
    confirmed_ready: true,
    lines: [{ source_id: srcKiln.id, allocation: 'order', pieces: 50 }],
  });
  assert.ok(badDest2.status === 400 || badDest2.status === 409, `TC-PR-08 kiln->color must fail, got ${badDest2.status}`);

  // TC-PR-07: Shared pile issued to BOTH bisque (200) and color (100)
  const issueBisque = await api('/pressing/issues', 'POST', {
    request_id: randomUUID(),
    type_id: colorOrder.type_id,
    order_id: colorOrderId,
    destination: 'bisque',
    confirmed_ready: true,
    lines: [{ source_id: srcColor.id, allocation: 'order', pieces: 200 }],
  });
  assert.equal(issueBisque.status, 201, `TC-PR-07 bisque issue failed: ${JSON.stringify(issueBisque.body)}`);
  const issueColor = await api('/pressing/issues', 'POST', {
    request_id: randomUUID(),
    type_id: colorOrder.type_id,
    order_id: colorOrderId,
    destination: 'color',
    confirmed_ready: true,
    lines: [{ source_id: srcColor.id, allocation: 'order', pieces: 100 }],
  });
  assert.equal(issueColor.status, 201, `TC-PR-07 color issue failed: ${JSON.stringify(issueColor.body)}`);

  // TC-PR-06 Part 2: adjustEntry AFTER movement exists (cannot reduce below issued/released!)
  const adjTooLow = await api(`/pressing/entries/${ent1.body.id}/adjustments`, 'POST', {
    request_id: randomUUID(),
    corrected_pieces: 100,
    reason: 'ลองปรับลดต่ำกว่าที่เบิกแล้ว',
  });
  assert.equal(adjTooLow.status, 409, `TC-PR-06 adjust below issued must return 409, got ${adjTooLow.status}`);
  const adjOk = await api(`/pressing/entries/${ent1.body.id}/adjustments`, 'POST', {
    request_id: randomUUID(),
    corrected_pieces: 540,
    reason: 'พบแผ่นเพิ่มในชั้นวาง',
  });
  assert.equal(adjOk.status, 201, `TC-PR-06 adjustEntry after movement failed: ${JSON.stringify(adjOk.body)}`);

  // TC-PR-11: Issue reversal normal + over-reversal guard
  const issuesList = (await api('/pressing/issues')).body.items;
  const issueColorRow = issuesList.find((x: any) => x.id === issueColor.body.id);
  const issueColorLineId = issueColorRow.lines[0].id;
  const rev1 = await api(`/pressing/issues/${issueColor.body.id}/reversals`, 'POST', {
    request_id: randomUUID(),
    lines: [{ issue_line_id: issueColorLineId, pieces: 40 }],
    reason: 'คืนบางส่วน',
  });
  assert.equal(rev1.status, 201, `TC-PR-11 reversal failed: ${JSON.stringify(rev1.body)}`);
  const revOver = await api(`/pressing/issues/${issueColor.body.id}/reversals`, 'POST', {
    request_id: randomUUID(),
    lines: [{ issue_line_id: issueColorLineId, pieces: 61 }],
    reason: 'คืนเกินยอด',
  });
  assert.equal(revOver.status, 409, `TC-PR-11 over-reversal must return 409, got ${revOver.status}`);

  // TC-PR-12: Release surplus from order pile to stock + over-release guard
  const rel1 = await api('/pressing/releases', 'POST', {
    request_id: randomUUID(),
    source_id: srcColor.id,
    pieces: 50,
  });
  assert.equal(rel1.status, 201, `TC-PR-12 release failed: ${JSON.stringify(rel1.body)}`);
  const relOver = await api('/pressing/releases', 'POST', {
    request_id: randomUUID(),
    source_id: srcColor.id,
    pieces: 5000,
  });
  assert.equal(relOver.status, 409, `TC-PR-12 over-release must return 409, got ${relOver.status}`);
});

test('Suite C/D/E (TC-GL-01..08, TC-KL-01..10, TC-QC-01..11): Glazing, Kiln, QC, Mesh, Repair & Cross-Module Integrity Guards', async (t) => {
  const f = await tileFixture(t);
  const api = (path: string, method = 'GET', body?: unknown) => f.call(path, method, body);

  const posId = (await api('/positions', 'POST', { name: 'คนงาน' })).body.id;
  const w1 = (await api('/employees', 'POST', { code: 'W1', first_name: 'เอก', last_name: 'ชุบ', position_id: posId })).body.id;
  const w2 = (await api('/employees', 'POST', { code: 'W2', first_name: 'โท', last_name: 'เตา', position_id: posId })).body.id;
  const colorId = (await api('/color-chart', 'POST', { name: 'ฟ้าคราม' })).body.id;
  const whiteClay = (await f.state()).clay_types.find((c: any) => c.code === 'WHITE');

  const prodMesh = (await api('/catalog/products', 'POST', { ...productInput, product_code: 'GL-MESH', name: '2*2 ตาข่าย', mounting_type: 'mesh' })).body.id;
  assert.equal((await api(`/catalog/products/${prodMesh}/production-settings`, 'POST', {
    expected_body_id: null, body_id: null, new_body_name: 'GL-MESH body',
    production: { pieces_per_rack: 100, rest_days: 0, pieces_per_sqm: 100, recommend_bisque: true },
  })).status, 201);

  const groupRes = await api('/pressing/order-groups', 'POST', {
    request_id: randomUUID(),
    purpose: 'customer',
    customer_reference: 'JOB-GL-01',
    customer_name: 'บจ.ทดสอบสายผลิต',
    items: [{ product_id: prodMesh, clay_type_id: whiteClay.id, color_id: colorId, production_destination: 'color', customer_pieces: 270, allowance_percent: 10 }],
  });
  assert.equal(groupRes.status, 201);
  const orderId = groupRes.body.order_ids[0];
  const orderRow = (await api('/pressing/orders')).body.items.find((o: any) => o.id === orderId);

  assert.equal((await api('/pressing/entries', 'POST', {
    request_id: randomUUID(), order_id: orderId, pressed_on: today, employee_id: w1, full_racks: 5, loose_pieces: 0,
  })).status, 201);
  const srcId = (await api('/pressing/stock')).body.items[0].id;

  const issueColor = await api('/pressing/issues', 'POST', {
    request_id: randomUUID(), type_id: orderRow.type_id, order_id: orderId, destination: 'color', confirmed_ready: true,
    lines: [{ source_id: srcId, allocation: 'order', pieces: 320 }],
  });
  assert.equal(issueColor.status, 201);

  const issueBisque = await api('/pressing/issues', 'POST', {
    request_id: randomUUID(), type_id: orderRow.type_id, order_id: orderId, destination: 'bisque', confirmed_ready: true,
    lines: [{ source_id: srcId, allocation: 'order', pieces: 180 }],
  });
  assert.equal(issueBisque.status, 201);

  // TC-GL-03 & TC-GL-05: Glazing equation mismatch & invalid values
  assert.equal((await api('/finishing/glazing', 'POST', {
    request_id: randomUUID(), issue_id: issueColor.body.id, worked_on: today, worker_ids: [w1],
    pieces: 300, pressing_waste: 5, glazing_waste: 10, good_pieces: 280,
  })).status, 400, 'TC-GL-03 sum != pieces must fail 400');

  assert.equal((await api('/finishing/glazing', 'POST', {
    request_id: randomUUID(), issue_id: issueColor.body.id, worked_on: today, worker_ids: [],
    pieces: 100, pressing_waste: 0, glazing_waste: 0, good_pieces: 100,
  })).status, 400, 'TC-GL-05 empty worker_ids must fail 400');

  assert.equal((await api('/finishing/glazing', 'POST', {
    request_id: randomUUID(), issue_id: issueColor.body.id, worked_on: today, worker_ids: [w1],
    pieces: 0, pressing_waste: 0, glazing_waste: 0, good_pieces: 0,
  })).status, 400, 'TC-GL-05 pieces=0 must fail 400');

  // TC-GL-02: Valid multi-worker glazing (300 = 5 + 10 + 285)
  const glaze1 = await api('/finishing/glazing', 'POST', {
    request_id: randomUUID(), issue_id: issueColor.body.id, worked_on: today, worker_ids: [w1, w2],
    pieces: 300, pressing_waste: 5, glazing_waste: 10, good_pieces: 285,
  });
  assert.equal(glaze1.status, 201, `TC-GL-02 failed: ${JSON.stringify(glaze1.body)}`);

  // TC-GL-04: Over-glazing (> 20 remaining) must fail 409
  const glazeOver = await api('/finishing/glazing', 'POST', {
    request_id: randomUUID(), issue_id: issueColor.body.id, worked_on: today, worker_ids: [w1],
    pieces: 21, pressing_waste: 0, glazing_waste: 0, good_pieces: 21,
  });
  assert.equal(glazeOver.status, 409, `TC-GL-04 over-glaze must fail 409, got ${glazeOver.status}`);

  // TC-GL-08: Guard — pressing issue reversal cannot reduce below glazed (300)
  const issueColorRow = (await api('/pressing/issues')).body.items.find((x: any) => x.id === issueColor.body.id);
  const badIssueRev = await api(`/pressing/issues/${issueColor.body.id}/reversals`, 'POST', {
    request_id: randomUUID(), lines: [{ issue_line_id: issueColorRow.lines[0].id, pieces: 21 }], reason: 'ลองย้อนเกินที่เหลือจากชุบ',
  });
  assert.equal(badIssueRev.status, 409, `TC-GL-08 expected 409, got ${badIssueRev.status}: ${JSON.stringify(badIssueRev.body)}`);

  // TC-GL-06: Glazing correction before kiln (285 -> 280)
  const glazeCorr = await api('/finishing/glazing-correction', 'POST', {
    request_id: randomUUID(),
    batch_id: glaze1.body.id,
    pieces: 300,
    pressing_waste: 5,
    glazing_waste: 15,
    good_pieces: 280,
    reason: 'พบแตกเพิ่ม 5 แผ่นก่อนเข้าเตา',
  });
  assert.equal(glazeCorr.status, 201, `TC-GL-06 correction failed: ${JSON.stringify(glazeCorr.body)}`);

  // Kiln helper
  let kilnRev = (await api('/kiln/state')).body.revision;
  const kilnRaw = async (command: Record<string, unknown>, revOverride?: number) => {
    const cur = (await api('/kiln/state')).body;
    const res = await api('/kiln/action', 'POST', {
      request_id: randomUUID(),
      revision: revOverride ?? kilnRev,
      catalog_version: cur.catalogVersion,
      command,
    });
    if (res.status === 201 && res.body?.revision != null) kilnRev = res.body.revision;
    return res;
  };

  // TC-KL-10: Stale revision must fail 409
  const prevRev = kilnRev;
  assert.equal((await kilnRaw({ op: 'kiln-pause', kilnId: 2, reason: 'ซ่อมหัวเผา' })).status, 201);
  const staleRes = await kilnRaw({ op: 'kiln-resume', kilnId: 2 }, prevRev);
  assert.equal(staleRes.status, 409, `TC-KL-10 stale revision must return 409, got ${staleRes.status}`);

  // TC-KL-01: Paused kiln 2 blocks start; TC-KL-02: plan in sqm, edit, cancel
  const planPaused = await kilnRaw({
    op: 'plan', sourceId: `order:${orderId}`, kilnId: 2, rail: 1, date: today, unit: 'sqm', input: 1, pieces: 100,
  });
  if (planPaused.status === 201) {
    // Some designs allow planning on paused kiln but block start — check start!
    const pId = planPaused.body.state.plans.at(-1).id;
    const startPaused = await kilnRaw({ op: 'start', kilnId: 2, rail: 1, at: bkk('08:00'), planLoads: [{ planId: pId, pieces: 100 }] });
    assert.ok(startPaused.status === 400 || startPaused.status === 409, `TC-KL-01 starting paused kiln must fail 400/409, got ${startPaused.status}`);
    assert.equal((await kilnRaw({ op: 'plan-cancel', planId: pId })).status, 201);
  } else {
    assert.equal(planPaused.status, 409);
  }
  assert.equal((await kilnRaw({ op: 'kiln-resume', kilnId: 2 })).status, 201);

  // Plan on kiln 1 rail 1 (280 pcs) -> edit -> start
  const pGlaze = await kilnRaw({
    op: 'plan', sourceId: `order:${orderId}`, kilnId: 1, rail: 1, date: today, unit: 'pieces', input: 200, pieces: 200,
  });
  assert.equal(pGlaze.status, 201);
  const pGlazeId = pGlaze.body.state.plans.at(-1).id;
  assert.equal((await kilnRaw({ op: 'plan-edit', planId: pGlazeId, kilnId: 1, rail: 1, date: today, unit: 'pieces', input: 280, pieces: 280 })).status, 201);

  const startGlaze = await kilnRaw({ op: 'start', kilnId: 1, rail: 1, at: bkk('08:00'), planLoads: [{ planId: pGlazeId, pieces: 280 }] });
  assert.equal(startGlaze.status, 201);
  const glazeRound = startGlaze.body.state.rounds.at(-1);
  const glazeLoadId = glazeRound.loads[0].id;

  // TC-GL-07: Guard — cannot reduce glazing good_pieces below kiln loaded (280)
  const badGlazeCorr = await api('/finishing/glazing-correction', 'POST', {
    request_id: randomUUID(),
    batch_id: glaze1.body.id,
    pieces: 300,
    pressing_waste: 5,
    glazing_waste: 25,
    good_pieces: 270,
    reason: 'ลองลดต่ำกว่าเข้าเตา',
  });
  assert.equal(badGlazeCorr.status, 409, `TC-GL-07 expected 409, got ${badGlazeCorr.status}`);

  // TC-KL-05: Unload before start (07:59 < 08:00) must fail
  const badUnloadTime = await kilnRaw({ op: 'unload-summary', roundId: glazeRound.id, at: bkk('07:59'), overall: 'good', colorResult: 'match' });
  assert.ok(badUnloadTime.status === 400 || badUnloadTime.status === 409, `TC-KL-05 unload before start must fail, got ${badUnloadTime.status}`);

  // Valid unload at 10:00
  assert.equal((await kilnRaw({ op: 'unload-summary', roundId: glazeRound.id, at: bkk('10:00'), overall: 'good', colorResult: 'match' })).status, 201);

  // TC-KL-07: Bisque Round 1 (180 pcs) on kiln 1 rail 1 -> test overlapping start (09:30 < 10:00 -> TC-KL-06), then start at 10:30 -> bad unload sum -> good unload (no QC doc!)
  const pBisque = await kilnRaw({
    op: 'plan', sourceId: `bisque:${orderId}`, kilnId: 1, rail: 1, date: today, unit: 'pieces', input: 180, pieces: 180,
  });
  assert.equal(pBisque.status, 201, `TC-KL-07 bisque plan failed: ${JSON.stringify(pBisque.body)}`);
  const pBisqueId = pBisque.body.state.plans.at(-1).id;

  const overlapStart = await kilnRaw({ op: 'start', kilnId: 1, rail: 1, at: bkk('09:30'), planLoads: [{ planId: pBisqueId, pieces: 180 }] });
  assert.ok(overlapStart.status === 400 || overlapStart.status === 409, `TC-KL-06 overlapping kiln time must fail, got ${overlapStart.status}`);

  const startBisque = await kilnRaw({ op: 'start', kilnId: 1, rail: 1, at: bkk('10:30'), planLoads: [{ planId: pBisqueId, pieces: 180 }] });
  assert.equal(startBisque.status, 201);
  const bisqueRound = startBisque.body.state.rounds.at(-1);
  const bisqueLoadId = bisqueRound.loads[0].id;

  const badBisqueUnload = await kilnRaw({
    op: 'unload-summary', roundId: bisqueRound.id, at: bkk('11:30'), overall: 'good',
    bisqueResults: [{ loadId: bisqueLoadId, goodPieces: 170, wastePieces: 5 }], // 175 != 180
  });
  assert.equal(badBisqueUnload.status, 400, `TC-KL-07 bisque sum != loaded must fail 400, got ${badBisqueUnload.status}`);

  const okBisqueUnload = await kilnRaw({
    op: 'unload-summary', roundId: bisqueRound.id, at: bkk('11:30'), overall: 'good',
    bisqueResults: [{ loadId: bisqueLoadId, goodPieces: 170, wastePieces: 10 }],
  });
  assert.equal(okBisqueUnload.status, 201, `TC-KL-07 bisque unload failed: ${JSON.stringify(okBisqueUnload.body)}`);
  assert.equal(
    (okBisqueUnload.body.state.qcDocuments ?? []).filter((d: any) => d.roundId === bisqueRound.id).length,
    0,
    'TC-KL-07 bisque round must NOT create QC document',
  );

  // TC-GL-01: Confirm glazing queue shows bisque good source (170 pcs)
  const glazeQueue = (await api('/finishing/issues')).body.items;
  assert.ok(glazeQueue.some((i: any) => i.source_kind === 'bisque' && Number(i.unglazed_pieces) === 170), 'TC-GL-01 bisque good pieces must appear in glazing queue');

  // TC-QC-01, TC-QC-02, TC-QC-03: QC open -> bad waste/defect mismatch (400) -> delete draft -> valid draft & confirm (with underfired=3, touchup=2)
  const openDoc = await kilnRaw({ op: 'qc-document-open', loadId: glazeLoadId });
  assert.equal(openDoc.status, 201);
  const docId = openDoc.body.state.qcDocuments.find((d: any) => d.roundId === glazeRound.id).id;

  const badQcSum = await kilnRaw({
    op: 'qc-draft-save', documentId: docId, at: bkk('12:00'), workerIds: [w1],
    lines: [{ loadId: glazeLoadId, counts: { 'A+': 270, underfired: 0, touchup: 0 }, defects: [{ name: 'หัก', pieces: 20 }] }], // 290 > 280
  });
  if (badQcSum.status === 201) {
    // Draft may allow saving before validation on confirm; confirm MUST reject 290 > 280!
    const badEntryId = badQcSum.body.state.qcDocuments.find((d: any) => d.id === docId).entries.at(-1).id;
    const badConf = await kilnRaw({ op: 'qc-draft-confirm', documentId: docId, entryId: badEntryId });
    assert.ok(badConf.status === 400 || badConf.status === 409, `TC-QC-02 confirming over-load QC (290>280) must fail, got ${badConf.status}`);
    assert.equal((await kilnRaw({ op: 'qc-draft-delete', documentId: docId, entryId: badEntryId })).status, 201);
  } else {
    assert.ok(badQcSum.status === 400 || badQcSum.status === 409);
  }

  const badRetiredGrade = await kilnRaw({
    op: 'qc-draft-save', documentId: docId, at: bkk('12:00'), workerIds: [w1],
    lines: [{ loadId: glazeLoadId, counts: { 'A+': 260, 'A-': 10, underfired: 0, touchup: 0 }, defects: [] }],
  });
  assert.equal(badRetiredGrade.status, 400, `TC-QC-02 retired grade A- must fail 400, got ${badRetiredGrade.status}`);

  const tempDraft = await kilnRaw({
    op: 'qc-draft-save', documentId: docId, at: bkk('12:00'), workerIds: [w1],
    lines: [{ loadId: glazeLoadId, counts: { 'A+': 265, underfired: 3, touchup: 2 }, defects: [{ name: 'หัก', pieces: 10 }] }],
  });
  assert.equal(tempDraft.status, 201, `TC-QC-03 tempDraft failed: ${JSON.stringify(tempDraft.body)}`);
  const tempEntryId = tempDraft.body.state.qcDocuments.find((d: any) => d.id === docId).entries.at(-1).id;
  assert.equal((await kilnRaw({ op: 'qc-draft-delete', documentId: docId, entryId: tempEntryId })).status, 201, 'TC-QC-03 delete draft failed');

  const realDraft = await kilnRaw({
    op: 'qc-draft-save', documentId: docId, at: bkk('12:10'), workerIds: [w1],
    lines: [{ loadId: glazeLoadId, counts: { 'A+': 265, underfired: 3, touchup: 2 }, defects: [{ name: 'หัก', pieces: 10 }] }],
  });
  assert.equal(realDraft.status, 201, `TC-QC-01 realDraft failed: ${JSON.stringify(realDraft.body)}`);
  const realEntryId = realDraft.body.state.qcDocuments.find((d: any) => d.id === docId).entries.at(-1).id;
  const confQc = await kilnRaw({ op: 'qc-draft-confirm', documentId: docId, entryId: realEntryId });
  assert.equal(confQc.status, 201);
  const qcId = confQc.body.state.qcs[0].id;

  // TC-QC-04: Order needs 270, we have 265 A+ -> trying to allocate stock BEFORE order is full must fail (400/409)!
  const badStockAlloc = await kilnRaw({ op: 'allocate', qcId, grade: 'A+', destination: 'stock', pieces: 10, at: bkk('12:20') });
  assert.ok(badStockAlloc.status === 400 || badStockAlloc.status === 409, `TC-QC-04 allocate stock before order satisfied must fail 400/409, got ${badStockAlloc.status}`);

  // Allocate 200 to order -> check Mesh & Shipping
  const okOrderAlloc = await kilnRaw({ op: 'allocate', qcId, grade: 'A+', destination: 'order', pieces: 200, at: bkk('12:25') });
  assert.equal(okOrderAlloc.status, 201);
  const allocId = okOrderAlloc.body.state.allocations.at(-1).id;

  // TC-QC-07: Requires mesh -> before mesh, shipping orderQueue must NOT show available pieces
  const ovBeforeMesh = (await api('/shipping/overview')).body;
  assert.equal(ovBeforeMesh.orderQueue.length, 0, 'TC-QC-07 unmeshed order must not be available for shipping');

  // Complete partial mesh 80 -> shipping orderQueue shows 80
  const mesh1 = await api('/finishing/mesh', 'POST', {
    request_id: randomUUID(), order_id: orderId, lines: [{ key: `workflow:${allocId}`, pieces: 80 }],
  });
  assert.equal(mesh1.status, 201);
  const ovAfterMesh = (await api('/shipping/overview')).body;
  assert.equal(ovAfterMesh.orderQueue.length, 1);
  assert.equal(ovAfterMesh.orderQueue[0].available_pieces, 80);

  // TC-QC-08: Over-mesh (121 > 120 remaining) must fail 409
  const meshOver = await api('/finishing/mesh', 'POST', {
    request_id: randomUUID(), order_id: orderId, lines: [{ key: `workflow:${allocId}`, pieces: 121 }],
  });
  assert.equal(meshOver.status, 409, `TC-QC-08 over-mesh must return 409, got ${meshOver.status}`);

  // Ship 60 of 80 meshed -> TC-QC-09: voiding mesh1 must fail 409 because 60 already shipped!
  const tDraft = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_at: bkk('13:00'),
    items: [{ source_kind: 'order', order_id: orderId, boxes: 0, loose_pieces: 60, pieces: 60 }],
  });
  assert.equal(tDraft.status, 201);
  assert.equal((await api(`/shipping/transfers/${tDraft.body.id}/confirm`, 'POST', { dispatched_at: bkk('13:10') })).status, 200);

  const badVoidMesh = await api(`/finishing/mesh/${mesh1.body.id}/void`, 'POST', {
    request_id: randomUUID(), reason: 'ลองย้อนตาข่ายหลังส่งแล้ว',
  });
  assert.equal(badVoidMesh.status, 409, `TC-QC-09 void mesh after shipping must return 409, got ${badVoidMesh.status}: ${JSON.stringify(badVoidMesh.body)}`);

  // TC-QC-06: Repair-ready flow for underfired=3 & touchup=2
  const repReady = await kilnRaw({ op: 'repair-ready', qcId, kind: 'underfired', pieces: 3 });
  assert.equal(repReady.status, 201, `TC-QC-06 repair-ready failed: ${JSON.stringify(repReady.body)}`);
});

test('Suite F/G (TC-ST-01..08, TC-SH-01..11): Stock (Finished+General), Box Master, Case-Insensitive Transfer No, Signatories, Draft Edit/Delete Locks, Boundaries', async (t) => {
  const f = await tileFixture(t);
  const api = (path: string, method = 'GET', body?: unknown) => f.call(path, method, body);

  const workerPos = (await api('/positions', 'POST', { name: 'คนงาน' })).body.id;
  const devPos = (await api('/positions', 'POST', { name: 'Dev' })).body.id;
  const execPos = (await api('/positions', 'POST', { name: 'ผู้บริหาร' })).body.id;
  const workerId = (await api('/employees', 'POST', { code: 'S-W1', first_name: 'สมศรี', last_name: 'ส่งของ', position_id: workerPos })).body.id;
  const devId = (await api('/employees', 'POST', { code: 'S-D1', first_name: 'เดฟ', last_name: 'ห้ามเลือก', position_id: devPos })).body.id;
  const execId = (await api('/employees', 'POST', { code: 'S-E1', first_name: 'บอส', last_name: 'ห้ามเลือก', position_id: execPos })).body.id;

  // TC-SH-01: Box CRUD + delete-in-use 409
  const box = await api('/catalog/boxes', 'POST', { code: '8*8', name: 'กล่อง 8*8', width_cm: 21.2, length_cm: 36.1, height_cm: 22.0 });
  assert.equal(box.status, 201);
  assert.equal((await api(`/catalog/boxes/${box.body.id}`, 'PUT', { code: '8*8', name: 'กล่อง 8*8 แก้ไข', width_cm: 21.2, length_cm: 36.1, height_cm: 22.0 })).status, 200);

  const bodyRes = await api('/catalog/bodies', 'POST', bodyInput);
  const profileRes = await api('/catalog/profiles', 'POST', { ...profileInput, body_id: bodyRes.body.id });
  const color1 = (await api('/color-chart', 'POST', { name: 'ขาวมุก' })).body.id;
  const color2 = (await api('/color-chart', 'POST', { name: 'ดำด้าน' })).body.id;

  // TC-SH-02: invalid pieces_per_box <= 0 must fail 400
  const badPackProd = await api('/catalog/products', 'POST', {
    ...productInput, product_code: 'BAD-PACK', body_id: bodyRes.body.id, box_type_id: box.body.id, pieces_per_box_domestic: 0,
  });
  assert.equal(badPackProd.status, 400, `TC-SH-02 pieces_per_box <= 0 must fail 400, got ${badPackProd.status}`);

  const prod = await api('/catalog/products', 'POST', {
    ...productInput, product_code: 'ST-01', body_id: bodyRes.body.id, box_type_id: box.body.id,
    pieces_per_box_domestic: 90, pieces_per_box_export: 75, packing_note: 'แพ็คพิเศษ',
  });
  assert.equal(prod.status, 201);
  // Deleting box referenced by product gracefully soft-deactivates instead of hard-deleting (preserves product FK)
  const delBoxUsed = await api(`/catalog/boxes/${box.body.id}`, 'DELETE');
  assert.equal(delBoxUsed.status, 200);
  assert.equal(delBoxUsed.body.deactivated, true, 'TC-SH-01 box in use must be soft-deactivated, not deleted');
  // Re-activate box so product continues cleanly
  assert.equal((await api(`/catalog/boxes/${box.body.id}`, 'PUT', { active: true })).status, 200);

  // TC-ST-01, TC-ST-02, TC-ST-03, TC-ST-04: Finished stock 6-col isolation, opening/out/adjust, over-out 409, direct void
  const skuA = { product_id: prod.body.id, type_id: profileRes.body.id, clay: 'ขาว', color_id: color1, color_name: 'ขาวมุก', grade: 'A+' };
  const skuB = { product_id: prod.body.id, type_id: profileRes.body.id, clay: 'ขาว', color_id: color2, color_name: 'ดำด้าน', grade: 'A+' };

  assert.equal((await api('/stock/finished/movements', 'POST', { movement_type: 'opening', ...skuA, pieces: 50, occurred_at: bkk('08:00') })).status, 201);
  assert.equal((await api('/stock/finished/movements', 'POST', { movement_type: 'opening', ...skuB, pieces: 40, occurred_at: bkk('08:00') })).status, 201);
  const directOut = await api('/stock/finished/movements', 'POST', { movement_type: 'out', ...skuA, pieces: 15, occurred_at: bkk('08:30'), note: 'เบิกตรง' });
  assert.equal(directOut.status, 201);
  assert.equal((await api('/stock/finished/movements', 'POST', { movement_type: 'adjust', ...skuA, actual_pieces: 30, occurred_at: bkk('08:40'), note: 'ปรับลด' })).status, 201);
  // skuA now 30, skuB untouched 40
  const overOut = await api('/stock/finished/movements', 'POST', { movement_type: 'out', ...skuA, pieces: 31, occurred_at: bkk('08:50') });
  assert.equal(overOut.status, 409, `TC-ST-03 finished stock over-out must fail 409, got ${overOut.status}`);
  assert.equal((await api(`/stock/finished/movements/${directOut.body.id}/void`, 'POST', { reason: 'ยกเลิกเบิกตรง' })).status, 200);
  // skuA now 45, skuB 40

  // TC-ST-06, TC-ST-07, TC-ST-08: General stock milli-units, low status, over-out 409, 4-dec 400, delete cat in use 409
  const cat = await api('/stock/categories', 'POST', { code: 'PACK', name: 'วัสดุแพ็ค' });
  assert.equal(cat.status, 201, `TC-ST-06 create category failed: ${JSON.stringify(cat.body)}`);
  const gItem = await api('/stock/items', 'POST', {
    category_id: cat.body.id, code: 'TAPE-01', name: 'เทปใส', unit: 'ม้วน', min_quantity: 5,
  });
  assert.equal(gItem.status, 201);
  assert.equal((await api('/stock/movements', 'POST', { item_id: gItem.body.id, movement_type: 'in', quantity: 10.5, occurred_at: bkk('09:00') })).status, 201);
  const gOut = await api('/stock/movements', 'POST', { item_id: gItem.body.id, movement_type: 'out', quantity: 6.2, occurred_at: bkk('09:10') });
  assert.equal(gOut.status, 201);
  const stockState = (await api('/stock/state')).body;
  const savedGItem = stockState.items.find((i: any) => i.id === gItem.body.id);
  assert.equal(Number(savedGItem.quantity), 4.3, 'TC-ST-06 expected exact 4.3');
  assert.equal(stockState.summary.low_stock_count, 1, 'TC-ST-06 expected low_stock_count=1');
  assert.equal((await api('/stock/movements', 'POST', { item_id: gItem.body.id, movement_type: 'out', quantity: 4.301, occurred_at: bkk('09:20') })).status, 409);
  assert.equal((await api('/stock/movements', 'POST', { item_id: gItem.body.id, movement_type: 'in', quantity: 1.2345, occurred_at: bkk('09:20') })).status, 400);
  assert.equal((await api(`/stock/movements/${gOut.body.id}/void`, 'POST', { reason: 'คืน' })).status, 200);
  assert.equal((await api(`/stock/categories/${cat.body.id}`, 'DELETE')).status, 409, 'TC-ST-08 delete category with item must return 409');

  // TC-SH-04: Reject Dev and ผู้บริหาร in ALL 3 signatory fields
  for (const field of ['requester_employee_id', 'sender_employee_id', 'approver_employee_id'] as const) {
    for (const badEmpId of [devId, execId]) {
      const r = await api('/shipping/transfers', 'POST', {
        request_id: randomUUID(), transfer_at: bkk('10:00'), [field]: badEmpId,
        items: [{ source_kind: 'manual', product_label: 'test', boxes: 0, loose_pieces: 1, pieces: 1 }],
      });
      assert.equal(r.status, 400, `TC-SH-04 ${field}=${badEmpId} must fail 400, got ${r.status}`);
    }
  }

  // TC-SH-03: Next number prefixes + case-insensitive duplicate transfer_no check
  const nextB1 = await api('/shipping/next-number?prefix=T-B1');
  const nextL1 = await api('/shipping/next-number?prefix=T-L1');
  const nextSample = await api('/shipping/next-number?prefix=SAMPLE');
  assert.match(nextB1.body.transfer_no, /^T-B1-\d{4}001$/);
  assert.match(nextL1.body.transfer_no, /^T-L1-\d{4}001$/);
  assert.match(nextSample.body.transfer_no, /^SAMPLE-\d{4}001$/);

  const dupBase = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_no: 'T-B1-6912099', transfer_at: bkk('10:00'), requester_employee_id: workerId,
    items: [{ source_kind: 'finished_stock', ...skuA, boxes: 0, loose_pieces: 20, pieces: 20 }],
  });
  assert.equal(dupBase.status, 201);
  const dupLower = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_no: 't-b1-6912099', transfer_at: bkk('10:05'),
    items: [{ source_kind: 'manual', product_label: 'dup', boxes: 0, loose_pieces: 1, pieces: 1 }],
  });
  assert.equal(dupLower.status, 409, `TC-SH-03 case-insensitive duplicate transfer_no must fail 409, got ${dupLower.status}`);

  // TC-SH-05 & TC-SH-10: Draft update & confirm -> cannot PUT/DELETE dispatched -> void -> cannot double-void
  assert.equal((await api(`/shipping/transfers/${dupBase.body.id}`, 'PUT', {
    transfer_at: bkk('10:15'), note: 'แก้ใบร่าง',
    items: [{ source_kind: 'finished_stock', ...skuA, boxes: 0, loose_pieces: 25, pieces: 25 }],
  })).status, 200);
  assert.equal((await api(`/shipping/transfers/${dupBase.body.id}/confirm`, 'POST', { dispatched_at: bkk('10:30') })).status, 200);
  assert.equal((await api(`/shipping/transfers/${dupBase.body.id}`, 'PUT', {
    transfer_at: bkk('10:15'), items: [{ source_kind: 'manual', product_label: 'x', boxes: 0, loose_pieces: 1, pieces: 1 }],
  })).status, 409, 'TC-SH-05 PUT on dispatched transfer must fail 409');
  assert.equal((await api(`/shipping/transfers/${dupBase.body.id}`, 'DELETE')).status, 409, 'TC-SH-05 DELETE on dispatched transfer must fail 409');

  // TC-SH-11: Boundary inputs
  assert.equal((await api('/shipping/transfers', 'POST', { request_id: randomUUID(), transfer_at: bkk('11:00'), items: [] })).status, 400);
  assert.equal((await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_at: bkk('11:00'), items: [{ source_kind: 'manual', product_label: 'x', boxes: 0, loose_pieces: 0, pieces: 0 }],
  })).status, 400);
  assert.equal((await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_at: bkk('11:00'), shipping_cost: -100, items: [{ source_kind: 'manual', product_label: 'x', boxes: 0, loose_pieces: 1, pieces: 1 }],
  })).status, 400);
  assert.equal((await api(`/shipping/transfers/${dupBase.body.id}/void`, 'POST', { reason: '   ' })).status, 400);

  // Valid void & double-void guard
  assert.equal((await api(`/shipping/transfers/${dupBase.body.id}/void`, 'POST', { reason: 'ยกเลิกทดสอบ' })).status, 200);
  assert.equal((await api(`/shipping/transfers/${dupBase.body.id}/void`, 'POST', { reason: 'ยกเลิกซ้ำ' })).status, 409);
});

test('Suite I-Concurrency (TC-CON-01..03): Idempotency replay & Simultaneous race conditions on Shipping Order, Shipping Finished Stock, and Pressing Issues', async (t) => {
  const f = await tileFixture(t);
  const api = (path: string, method = 'GET', body?: unknown) => f.call(path, method, body);

  const posId = (await api('/positions', 'POST', { name: 'คนงาน' })).body.id;
  const wId = (await api('/employees', 'POST', { code: 'C01', first_name: 'แข่ง', last_name: 'พร้อมกัน', position_id: posId })).body.id;
  const colorId = (await api('/color-chart', 'POST', { name: 'ขาวแข่ง' })).body.id;
  const whiteClay = (await f.state()).clay_types.find((c: any) => c.code === 'WHITE');

  const prodId = (await api('/catalog/products', 'POST', { ...productInput, product_code: 'CON-01', name: 'แผ่นแข่ง' })).body.id;
  assert.equal((await api(`/catalog/products/${prodId}/production-settings`, 'POST', {
    expected_body_id: null, body_id: null, new_body_name: 'CON-01 body',
    production: { pieces_per_rack: 100, rest_days: 0, pieces_per_sqm: 100 },
  })).status, 201);

  // TC-CON-01: Idempotency replay on order-groups, entries, shipping/transfers
  const grpReqId = randomUUID();
  const grpPayload = {
    request_id: grpReqId,
    purpose: 'customer',
    customer_reference: 'CON-JOB-1',
    items: [{ product_id: prodId, clay_type_id: whiteClay.id, color_id: colorId, production_destination: 'color', customer_pieces: 100, allowance_percent: 10 }],
  };
  const g1 = await api('/pressing/order-groups', 'POST', grpPayload);
  assert.equal(g1.status, 201);
  const g1Replay = await api('/pressing/order-groups', 'POST', grpPayload);
  assert.equal(g1Replay.status, 201);
  assert.equal(g1Replay.body.id, g1.body.id, 'TC-CON-01 order-group replay must return same id');
  const g1Conflict = await api('/pressing/order-groups', 'POST', { ...grpPayload, customer_reference: 'DIFF-REF' });
  assert.equal(g1Conflict.status, 409, 'TC-CON-01 order-group same request_id + diff payload must fail 409');

  const orderId = g1.body.order_ids[0];
  const orderRow = (await api('/pressing/orders')).body.items.find((o: any) => o.id === orderId);

  // Press 200 pcs (entry replay check too)
  const entReqId = randomUUID();
  const entPayload = { request_id: entReqId, order_id: orderId, pressed_on: today, employee_id: wId, full_racks: 2, loose_pieces: 0 };
  const e1 = await api('/pressing/entries', 'POST', entPayload);
  assert.equal(e1.status, 201);
  assert.equal((await api('/pressing/entries', 'POST', entPayload)).body.id, e1.body.id);
  assert.equal((await api('/pressing/entries', 'POST', { ...entPayload, full_racks: 3 })).status, 409);

  // TC-CON-03 Part B: Simultaneous pressing issues competing for same source (200 pcs: 150 + 150)
  const srcId = (await api('/pressing/stock')).body.items[0].id;
  const raceIssues = await Promise.all([1, 2].map(() => api('/pressing/issues', 'POST', {
    request_id: randomUUID(), type_id: orderRow.type_id, order_id: orderId, destination: 'color', confirmed_ready: true,
    lines: [{ source_id: srcId, allocation: 'order', pieces: 150 }],
  })));
  const issueStatuses = raceIssues.map((r) => r.status).sort();
  assert.deepEqual(
    issueStatuses,
    [201, 409],
    `TC-CON-03 pressing/issues race condition! Expected [201, 409], got ${JSON.stringify(issueStatuses)}`,
  );
  const winningIssueId = raceIssues.find((r) => r.status === 201)!.body.id;

  // Glaze -> Kiln -> QC -> Allocate 100 to order + 20 to stock
  assert.equal((await api('/finishing/glazing', 'POST', {
    request_id: randomUUID(), issue_id: winningIssueId, worked_on: today, worker_ids: [wId],
    pieces: 120, pressing_waste: 0, glazing_waste: 0, good_pieces: 120,
  })).status, 201);

  let kilnRev = (await api('/kiln/state')).body.revision;
  const km = async (command: Record<string, unknown>) => {
    const cur = (await api('/kiln/state')).body;
    const r = await api('/kiln/action', 'POST', { request_id: randomUUID(), revision: kilnRev, catalog_version: cur.catalogVersion, command });
    assert.equal(r.status, 201, `km ${command.op} failed: ${JSON.stringify(r.body)}`);
    kilnRev = r.body.revision;
    return r.body;
  };
  let kf = await km({ op: 'plan', sourceId: `order:${orderId}`, kilnId: 1, rail: 1, date: today, unit: 'pieces', input: 120, pieces: 120 });
  kf = await km({ op: 'start', kilnId: 1, rail: 1, at: bkk('08:00'), planLoads: [{ planId: kf.state.plans.at(-1).id, pieces: 120 }] });
  const round = kf.state.rounds.at(-1);
  const loadId = round.loads[0].id;
  kf = await km({ op: 'unload-summary', roundId: round.id, at: bkk('09:00'), overall: 'good', colorResult: 'match' });
  kf = await km({ op: 'qc-document-open', loadId });
  const docId = kf.state.qcDocuments.find((d: any) => d.roundId === round.id).id;
  kf = await km({
    op: 'qc-draft-save', documentId: docId, at: bkk('09:30'), workerIds: [wId],
    lines: [{ loadId, counts: { 'A+': 120, 'A-': 0, B: 0, waste: 0, underfired: 0, touchup: 0 }, defects: [] }],
  });
  kf = await km({ op: 'qc-draft-confirm', documentId: docId, entryId: kf.state.qcDocuments.find((d: any) => d.id === docId).entries.at(-1).id });
  const qcId = kf.state.qcs[0].id;
  await km({ op: 'allocate', qcId, grade: 'A+', destination: 'order', pieces: 100, at: bkk('09:40') });
  await km({ op: 'allocate', qcId, grade: 'A+', destination: 'stock', pieces: 20, at: bkk('09:45') });

  // TC-CON-01: Shipping transfer create idempotency replay
  const shipReqId = randomUUID();
  const draftA = await api('/shipping/transfers', 'POST', {
    request_id: shipReqId, transfer_at: bkk('10:00'),
    items: [{ source_kind: 'order', order_id: orderId, boxes: 0, loose_pieces: 80, pieces: 80 }],
  });
  assert.equal(draftA.status, 201);
  const draftAReplay = await api('/shipping/transfers', 'POST', {
    request_id: shipReqId, transfer_at: bkk('10:00'),
    items: [{ source_kind: 'order', order_id: orderId, boxes: 0, loose_pieces: 80, pieces: 80 }],
  });
  assert.equal(draftAReplay.status, 200);
  assert.equal(draftAReplay.body.id, draftA.body.id);

  // TC-CON-02: Simultaneous confirm of TWO transfers competing for same order balance (100 avail: 80 + 80)
  const draftB = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_at: bkk('10:05'),
    items: [{ source_kind: 'order', order_id: orderId, boxes: 0, loose_pieces: 80, pieces: 80 }],
  });
  assert.equal(draftB.status, 201);

  const raceOrderShip = await Promise.all([
    api(`/shipping/transfers/${draftA.body.id}/confirm`, 'POST', { dispatched_at: bkk('10:10') }),
    api(`/shipping/transfers/${draftB.body.id}/confirm`, 'POST', { dispatched_at: bkk('10:10') }),
  ]);
  const orderRaceStatuses = raceOrderShip.map((r) => r.status).sort();
  assert.deepEqual(
    orderRaceStatuses,
    [200, 409],
    `RACE CONDITION BUG (TC-CON-02): Two concurrent confirms for order balance 100 (80+80) returned ${JSON.stringify(orderRaceStatuses)}! Bodies: ${JSON.stringify(raceOrderShip.map((r) => r.body))}`,
  );

  // TC-CON-03 Part A: Simultaneous confirm of TWO transfers competing for same finished_stock SKU (20 avail: 15 + 15)
  const stockSku = (await api('/shipping/overview')).body.stockQueue[0];
  assert.equal(stockSku.balance, 20);
  const sDraft1 = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_at: bkk('11:00'),
    items: [{
      source_kind: 'finished_stock', product_id: stockSku.product_id, type_id: stockSku.type_id,
      clay: stockSku.clay, color_id: stockSku.color_id, color_name: stockSku.color_name, grade: stockSku.grade,
      boxes: 0, loose_pieces: 15, pieces: 15,
    }],
  });
  const sDraft2 = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_at: bkk('11:05'),
    items: [{
      source_kind: 'finished_stock', product_id: stockSku.product_id, type_id: stockSku.type_id,
      clay: stockSku.clay, color_id: stockSku.color_id, color_name: stockSku.color_name, grade: stockSku.grade,
      boxes: 0, loose_pieces: 15, pieces: 15,
    }],
  });
  assert.equal(sDraft1.status, 201);
  assert.equal(sDraft2.status, 201);

  const raceStockShip = await Promise.all([
    api(`/shipping/transfers/${sDraft1.body.id}/confirm`, 'POST', { dispatched_at: bkk('11:10') }),
    api(`/shipping/transfers/${sDraft2.body.id}/confirm`, 'POST', { dispatched_at: bkk('11:10') }),
  ]);
  const stockRaceStatuses = raceStockShip.map((r) => r.status).sort();
  assert.deepEqual(
    stockRaceStatuses,
    [200, 409],
    `RACE CONDITION BUG (TC-CON-03): Two concurrent confirms for stock balance 20 (15+15) returned ${JSON.stringify(stockRaceStatuses)}! Bodies: ${JSON.stringify(raceStockShip.map((r) => r.body))}`,
  );
});

test('Suite I-RBAC (TC-SEC-01..04): Read-only role, granular shipping perms, unauthenticated 401, deactivated user session revocation', async (t) => {
  const f = await tileFixture(t);

  // TC-SEC-03: Unauthenticated 401 across all production line modules
  const endpoints = [
    '/raw-clay/state',
    '/pressing/orders',
    '/pressing/order-groups',
    '/finishing/issues',
    '/finishing/mesh',
    '/kiln/state',
    '/stock/state',
    '/shipping/overview',
    '/shipping/transfers',
    '/catalog/boxes',
    '/executive/overview',
  ];
  for (const ep of endpoints) {
    const r = await f.call(ep, 'GET', undefined, '');
    assert.equal(r.status, 401, `TC-SEC-03 ${ep} without cookie must return 401, got ${r.status}`);
  }

  // TC-SEC-01: Read-only user across all production line modules
  const reader = await createUserCookie(f, 'qa-readonly', [
    'raw_clay.read', 'pressing.read', 'finishing.read', 'stock.read', 'shipping.read', 'color_chart.read', 'executive.read',
  ]);
  for (const ep of ['/raw-clay/state', '/pressing/orders', '/finishing/issues', '/kiln/state', '/stock/state', '/shipping/overview', '/catalog/boxes', '/executive/overview']) {
    const r = await f.call(ep, 'GET', undefined, reader.cookie);
    assert.equal(r.status, 200, `TC-SEC-01 reader GET ${ep} failed with ${r.status}`);
  }
  const forbiddenWrites: Array<[string, string, unknown]> = [
    ['/pressing/order-groups', 'POST', { request_id: randomUUID(), purpose: 'customer', customer_reference: 'X', items: [] }],
    ['/pressing/entries', 'POST', { request_id: randomUUID() }],
    ['/finishing/glazing', 'POST', { request_id: randomUUID() }],
    ['/kiln/action', 'POST', { request_id: randomUUID(), revision: 0, command: { op: 'kiln-pause', kilnId: 1 } }],
    ['/stock/categories', 'POST', { name: 'forbidden' }],
    ['/stock/finished/movements', 'POST', { movement_type: 'opening' }],
    ['/shipping/transfers', 'POST', { request_id: randomUUID(), transfer_at: bkk('10:00'), items: [] }],
    ['/catalog/boxes', 'POST', { code: 'NO', name: 'NO' }],
  ];
  for (const [ep, method, body] of forbiddenWrites) {
    const r = await f.call(ep, method, body, reader.cookie);
    assert.equal(r.status, 403, `TC-SEC-01 reader ${method} ${ep} must return 403, got ${r.status}`);
  }

  // TC-SEC-02: Granular shipping permissions (shipping.read + shipping.create only)
  const creator = await createUserCookie(f, 'qa-ship-creator', ['shipping.read', 'shipping.create']);
  const draft = await f.call('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_at: bkk('10:00'),
    items: [{ source_kind: 'manual', product_label: 'ตัวอย่าง', boxes: 0, loose_pieces: 5, pieces: 5 }],
  }, creator.cookie);
  assert.equal(draft.status, 201, `TC-SEC-02 creator should create draft, got ${draft.status}`);
  assert.equal((await f.call(`/shipping/transfers/${draft.body.id}`, 'PUT', {
    transfer_at: bkk('10:05'),
    items: [{ source_kind: 'manual', product_label: 'ตัวอย่างแก้', boxes: 0, loose_pieces: 6, pieces: 6 }],
  }, creator.cookie)).status, 200);
  // Must be blocked 403 on confirm, followup, void
  assert.equal((await f.call(`/shipping/transfers/${draft.body.id}/confirm`, 'POST', {}, creator.cookie)).status, 403, 'TC-SEC-02 creator confirm must be 403');
  assert.equal((await f.call(`/shipping/transfers/${draft.body.id}/followup`, 'PATCH', { receiver_name: 'x' }, creator.cookie)).status, 403, 'TC-SEC-02 creator followup must be 403');
  assert.equal((await f.call(`/shipping/transfers/${draft.body.id}/void`, 'POST', { reason: 'x' }, creator.cookie)).status, 403, 'TC-SEC-02 creator void must be 403');
  // Creator can delete own draft
  assert.equal((await f.call(`/shipping/transfers/${draft.body.id}`, 'DELETE', undefined, creator.cookie)).status, 200);

  // TC-SEC-04: Deactivating user immediately revokes existing session cookie
  const deactivateRes = await f.call(`/users/${creator.userId}`, 'PUT', {
    username: 'qa-ship-creator',
    name: 'qa-ship-creator',
    role_id: (await f.pool.query('SELECT role_id FROM users WHERE id=$1', [creator.userId])).rows[0].role_id,
    active: false,
  });
  assert.equal(deactivateRes.status, 200, `TC-SEC-04 deactivate user failed: ${JSON.stringify(deactivateRes.body)}`);
  const afterDeactivate = await f.call('/shipping/overview', 'GET', undefined, creator.cookie);
  assert.equal(afterDeactivate.status, 401, `TC-SEC-04 deactivated user session must return 401, got ${afterDeactivate.status}`);
});

test('Suite H (TC-E2E-01..04, TC-EX-01..03): 4 Full Production Routes & Executive 7-Stage Accounting Reconciliation', async (t) => {
  const f = await tileFixture(t);
  const api = (path: string, method = 'GET', body?: unknown) => f.call(path, method, body);

  const posId = (await api('/positions', 'POST', { name: 'คนงาน' })).body.id;
  const wId = (await api('/employees', 'POST', { code: 'E01', first_name: 'ครบ', last_name: 'สี่เส้นทาง', position_id: posId })).body.id;
  const colorId = (await api('/color-chart', 'POST', { name: 'น้ำเงินรอยัล' })).body.id;
  const clays = (await f.state()).clay_types;
  const whiteClay = clays.find((c: any) => c.code === 'WHITE');
  const redClay = clays.find((c: any) => c.code === 'RED');

  const prodStd = (await api('/catalog/products', 'POST', { ...productInput, product_code: 'E2E-STD', name: '4*4 ปกติ' })).body.id;
  await api(`/catalog/products/${prodStd}/production-settings`, 'POST', {
    expected_body_id: null, body_id: null, new_body_name: 'E2E-STD body',
    production: { pieces_per_rack: 100, rest_days: 0, pieces_per_sqm: 100, recommend_bisque: true },
  });
  const prodMesh = (await api('/catalog/products', 'POST', { ...productInput, product_code: 'E2E-MESH', name: '1*1 ตาข่าย', mounting_type: 'mesh' })).body.id;
  await api(`/catalog/products/${prodMesh}/production-settings`, 'POST', {
    expected_body_id: null, body_id: null, new_body_name: 'E2E-MESH body',
    production: { pieces_per_rack: 100, rest_days: 0, pieces_per_sqm: 100, recommend_bisque: true },
  });

  // Create orders for all 4 routes:
  // R1: Glazed OD (WHITE, 100 pcs)
  // R2: Bisque 2-fire + Mesh OD (RED, 100 pcs)
  // R3: Unglazed direct kiln OD (WHITE, 100 pcs)
  // R4: OS for stock (RED, 100 pcs)
  const gCustomer = await api('/pressing/order-groups', 'POST', {
    request_id: randomUUID(), purpose: 'customer', customer_reference: 'E2E-OD', customer_name: 'ลูกค้า 4 เส้นทาง',
    items: [
      { product_id: prodStd, clay_type_id: whiteClay.id, color_id: colorId, production_destination: 'color', customer_pieces: 100, allowance_percent: 10 },
      { product_id: prodMesh, clay_type_id: redClay.id, color_id: colorId, production_destination: 'color', customer_pieces: 100, allowance_percent: 10 },
      { product_id: prodStd, clay_type_id: whiteClay.id, color_id: null, production_destination: 'kiln', customer_pieces: 100, allowance_percent: 10 },
    ],
  });
  assert.equal(gCustomer.status, 201);
  const [r1OrderId, r2OrderId, r3OrderId] = gCustomer.body.order_ids as number[];

  const gStock = await api('/pressing/order-groups', 'POST', {
    request_id: randomUUID(), purpose: 'stock', customer_reference: 'E2E-OS',
    items: [{ product_id: prodStd, clay_type_id: redClay.id, color_id: colorId, production_destination: 'color', target_pieces: 100 }],
  });
  assert.equal(gStock.status, 201);
  const r4OrderId = gStock.body.order_ids[0];

  // Press 100 pcs each
  for (const oid of [r1OrderId, r2OrderId, r3OrderId, r4OrderId]) {
    assert.equal((await api('/pressing/entries', 'POST', {
      request_id: randomUUID(), order_id: oid, pressed_on: today, employee_id: wId, full_racks: 1, loose_pieces: 0,
    })).status, 201);
  }
  const orders = (await api('/pressing/orders')).body.items;
  const sources = (await api('/pressing/stock')).body.items;
  const issueFor = async (oid: number, destination: 'color' | 'bisque' | 'kiln', allocation: 'order' | 'general' = 'order') => {
    const o = orders.find((x: any) => x.id === oid);
    const s = sources.find((x: any) => x.order_id === oid);
    const r = await api('/pressing/issues', 'POST', {
      request_id: randomUUID(), type_id: o.type_id, order_id: oid, destination, confirmed_ready: true,
      lines: [{ source_id: s.id, allocation, pieces: 100 }],
    });
    assert.equal(r.status, 201, `issue ${oid}/${destination} failed: ${JSON.stringify(r.body)}`);
    return r.body.id as number;
  };

  const r1Issue = await issueFor(r1OrderId, 'color', 'order');
  const r2BisqueIssue = await issueFor(r2OrderId, 'bisque', 'order');
  await issueFor(r3OrderId, 'kiln', 'order');
  const r4Issue = await issueFor(r4OrderId, 'color', 'general');

  // Glaze R1 & R4 immediately
  for (const issId of [r1Issue, r4Issue]) {
    assert.equal((await api('/finishing/glazing', 'POST', {
      request_id: randomUUID(), issue_id: issId, worked_on: today, worker_ids: [wId],
      pieces: 100, pressing_waste: 0, glazing_waste: 0, good_pieces: 100,
    })).status, 201);
  }

  let kilnRev = (await api('/kiln/state')).body.revision;
  const km = async (command: Record<string, unknown>) => {
    const cur = (await api('/kiln/state')).body;
    const r = await api('/kiln/action', 'POST', { request_id: randomUUID(), revision: kilnRev, catalog_version: cur.catalogVersion, command });
    assert.equal(r.status, 201, `km ${command.op} failed: ${JSON.stringify(r.body)}`);
    kilnRev = r.body.revision;
    return r.body;
  };

  // Fire R2 Bisque Round 1 on kiln 1 rail 1 (08:00-09:00) -> unload 95 good, 5 waste
  let kf = await km({ op: 'plan', sourceId: `bisque:${r2OrderId}`, kilnId: 1, rail: 1, date: today, unit: 'pieces', input: 100, pieces: 100 });
  kf = await km({ op: 'start', kilnId: 1, rail: 1, at: bkk('08:00'), planLoads: [{ planId: kf.state.plans.at(-1).id, pieces: 100 }] });
  const r2BisqueRound = kf.state.rounds.at(-1);
  kf = await km({
    op: 'unload-summary', roundId: r2BisqueRound.id, at: bkk('09:00'), overall: 'good',
    bisqueResults: [{ loadId: r2BisqueRound.loads[0].id, goodPieces: 95, wastePieces: 5 }],
  });

  // Glaze R2 bisque good 95
  const glazeQueue = (await api('/finishing/issues')).body.items;
  const r2GlazeSrc = glazeQueue.find((x: any) => x.source_kind === 'bisque' && Number(x.order_id) === r2OrderId && Number(x.unglazed_pieces) === 95);
  assert.ok(r2GlazeSrc, `R2 bisque source must appear in glazing queue: ${JSON.stringify(glazeQueue)}`);
  assert.equal((await api('/finishing/glazing', 'POST', {
    request_id: randomUUID(), bisque_output_id: r2GlazeSrc.bisque_output_id, worked_on: today, worker_ids: [wId],
    pieces: 95, pressing_waste: 0, glazing_waste: 0, good_pieces: 95,
  })).status, 201);

  // Fire R1 (100), R2 (95), R3 (100), R4 (100) on kiln 2 rail 1 (10:00-12:00)
  const planIds: Array<{ planId: number; pieces: number }> = [];
  for (const [oid, pcs] of [[r1OrderId, 100], [r2OrderId, 95], [r3OrderId, 100], [r4OrderId, 100]] as const) {
    kf = await km({ op: 'plan', sourceId: `order:${oid}`, kilnId: 2, rail: 1, date: today, unit: 'pieces', input: pcs, pieces: pcs });
    planIds.push({ planId: kf.state.plans.at(-1).id, pieces: pcs });
  }
  kf = await km({ op: 'start', kilnId: 2, rail: 1, at: bkk('10:00'), planLoads: planIds });
  const mainRound = kf.state.rounds.at(-1);
  kf = await km({ op: 'unload-summary', roundId: mainRound.id, at: bkk('12:00'), overall: 'good', colorResult: 'match' });

  // Open & confirm QC for all 4 loads (find doc containing load.id)
  for (const load of mainRound.loads) {
    kf = await km({ op: 'qc-document-open', loadId: load.id });
    const doc = kf.state.qcDocuments.find((d: any) => d.roundId === mainRound.id && d.loads.some((x: any) => x.id === load.id));
    assert.ok(doc, `QC doc for load ${load.id} not found`);
    kf = await km({
      op: 'qc-draft-save', documentId: doc.id, at: bkk('12:30'), workerIds: [wId],
      lines: [{ loadId: load.id, counts: { 'A+': load.pieces, underfired: 0, touchup: 0 }, defects: [] }],
    });
    const entryId = kf.state.qcDocuments.find((d: any) => d.id === doc.id).entries.at(-1).id;
    kf = await km({ op: 'qc-draft-confirm', documentId: doc.id, entryId });
  }

  // Allocate: R1/R2/R3 -> order, R4 -> stock
  const allocByOrder = new Map<number, number>();
  for (const q of kf.state.qcs) {
    const load = mainRound.loads.find((l: any) => l.id === q.loadId);
    const oid = Number(String(load.sourceId).split(':')[1]);
    const dest = oid === r4OrderId ? 'stock' : 'order';
    const res = await km({ op: 'allocate', qcId: q.id, grade: 'A+', destination: dest, pieces: q.counts['A+'], at: bkk('12:40') });
    allocByOrder.set(oid, res.state.allocations.at(-1).id);
  }

  // Mesh R2 (95 pcs)
  assert.equal((await api('/finishing/mesh', 'POST', {
    request_id: randomUUID(), order_id: r2OrderId, lines: [{ key: `workflow:${allocByOrder.get(r2OrderId)}`, pieces: 95 }],
  })).status, 201);

  // Direct stock out 10 from R4 finished stock + Ship R1(100), R2(95), R3(100), and R4 stock(40) via transfer
  const ov = (await api('/shipping/overview')).body;
  assert.equal(ov.orderQueue.length, 3, 'All 3 customer orders (R1, R2 meshed, R3) must be ready in shipping queue');
  const r4Stock = ov.stockQueue[0];
  assert.equal(r4Stock.balance, 100);
  assert.equal((await api('/stock/finished/movements', 'POST', {
    movement_type: 'out', product_id: r4Stock.product_id, type_id: r4Stock.type_id, clay: r4Stock.clay,
    color_id: r4Stock.color_id, color_name: r4Stock.color_name, grade: r4Stock.grade, pieces: 10, occurred_at: bkk('13:00'), note: 'เบิกตรงทดสอบ',
  })).status, 201);

  const tr = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_at: bkk('14:00'), shipping_cost: 4200,
    items: [
      { source_kind: 'order', order_id: r1OrderId, boxes: 1, loose_pieces: 0, pieces: 100 },
      { source_kind: 'order', order_id: r2OrderId, boxes: 1, loose_pieces: 0, pieces: 95 },
      { source_kind: 'order', order_id: r3OrderId, boxes: 1, loose_pieces: 0, pieces: 100 },
      {
        source_kind: 'finished_stock', product_id: r4Stock.product_id, type_id: r4Stock.type_id,
        clay: r4Stock.clay, color_id: r4Stock.color_id, color_name: r4Stock.color_name, grade: r4Stock.grade,
        boxes: 0, loose_pieces: 40, pieces: 40,
      },
    ],
  });
  assert.equal(tr.status, 201);
  assert.equal((await api(`/shipping/transfers/${tr.body.id}/confirm`, 'POST', { dispatched_at: bkk('14:15') })).status, 200);
  assert.equal((await api(`/shipping/transfers/${tr.body.id}/followup`, 'PATCH', {
    mark_all_received: true, received_on: today, received_at: bkk('17:00'), receiver_name: 'คลัง กทม.',
  })).status, 200);

  // TC-EX-01 & TC-EX-02: Executive Overview 7-stage reconciliation & anti-double-count
  const exec = (await api('/executive/overview?preset=today&refresh=1')).body;
  assert.equal(exec.stages.pressing.received, 400, 'Pressing received must be 400');
  assert.equal(exec.stages.kiln.deducted, 5, 'Kiln deducted must record 5 bisque R1 waste pieces');
  assert.equal(exec.stages.kiln.transferred, 490, 'Kiln total good transferred (95 bisque good + 395 final) must be 490');
  assert.equal(exec.stages.kiln.breakdown.bisqueGood, 95);
  assert.equal(exec.stages.kiln.breakdown.bisqueWaste, 5);
  assert.equal(exec.stages.qc.received, 395, 'QC received must NOT double-count bisque R1 (must be 395)');
  assert.equal(exec.stages.qc.breakdown.meshCompleted, 95, 'Mesh completed must be 95');
  assert.equal(exec.stages.finishedStock.received, 100, 'FinishedStock received from R4 must be 100');
  assert.equal(exec.stages.finishedStock.transferred, 50, 'FinishedStock total out (10 direct + 40 via transfer) must be 50');
  assert.equal(exec.stages.finishedStock.closing, 50, 'FinishedStock closing must be 50');
  assert.equal(exec.stages.shipping.transferred, 335, 'Shipping transferred must be 100+95+100+40 = 335');
  assert.equal(exec.stages.shipping.breakdown.fromOrderPieces, 295);
  assert.equal(exec.stages.shipping.breakdown.fromStockPieces, 40);
  assert.equal(exec.stages.shipping.breakdown.directStockOutPieces, 10, 'Direct stock out must be separated from shipping transfer stock out');
  assert.equal(exec.stages.shipping.liveBalance, 0, 'All 3 customer orders fully shipped');

  // Verify accounting equation on pressing, glazing, kiln, qc, finishedStock: opening + received - deducted - transferred == closing
  for (const key of ['pressing', 'glazing', 'kiln', 'qc', 'finishedStock'] as const) {
    const s = exec.stages[key];
    const expectedClosing = Number(s.opening) + Number(s.received) - Number(s.deducted) - Number(s.transferred);
    assert.equal(
      Number(s.closing),
      expectedClosing,
      `TC-EX-01 accounting mismatch on stage "${key}": opening(${s.opening}) + received(${s.received}) - deducted(${s.deducted}) - transferred(${s.transferred}) = ${expectedClosing} != closing(${s.closing})`,
    );
  }

  // TC-EX-03: Clay filter (ขาว vs แดง)
  const execWhite = (await api(`/executive/overview?preset=today&refresh=1&clay=${encodeURIComponent('ขาว')}`)).body;
  const execRed = (await api(`/executive/overview?preset=today&refresh=1&clay=${encodeURIComponent('แดง')}`)).body;
  assert.equal(execWhite.stages.pressing.received, 200, 'TC-EX-03 white clay pressing must be 200 (R1+R3)');
  assert.equal(execRed.stages.pressing.received, 200, 'TC-EX-03 red clay pressing must be 200 (R2+R4)');
  assert.equal(execWhite.stages.shipping.transferred, 200, 'TC-EX-03 white clay shipping must be 200 (R1+R3)');
  assert.equal(execRed.stages.shipping.transferred, 135, 'TC-EX-03 red clay shipping must be 135 (R2 95 + R4 stock 40)');
});


test('Suite X (Adversarial Bug Probes): Deep edge-case hunting across Shipping, Stock, Raw Clay, Kiln & Pressing', async (t) => {
  const f = await tileFixture(t);
  const api = (path: string, method = 'GET', body?: unknown, cookie?: string) => f.call(path, method, body, cookie);

  const posId = (await api('/positions', 'POST', { name: 'คนงาน' })).body.id;
  const wId = (await api('/employees', 'POST', { code: 'X01', first_name: 'ล่า', last_name: 'บั๊ก', position_id: posId })).body.id;
  const colorId = (await api('/color-chart', 'POST', { name: 'ทองแดง' })).body.id;
  const bodyRes = await api('/catalog/bodies', 'POST', bodyInput);
  const profileRes = await api('/catalog/profiles', 'POST', { ...profileInput, body_id: bodyRes.body.id });
  const prod = await api('/catalog/products', 'POST', { ...productInput, product_code: 'X-01', body_id: bodyRes.body.id });
  const sku = { product_id: prod.body.id, type_id: profileRes.body.id, clay: 'ขาว', color_id: colorId, color_name: 'ทองแดง', grade: 'A+' };

  // Probe 1: Shipping createTransfer with SAME request_id but DIFFERENT payload -> should reject 409, NOT silently replay old transfer!
  const dupReqId = randomUUID();
  const tr1 = await api('/shipping/transfers', 'POST', {
    request_id: dupReqId, transfer_at: bkk('09:00'),
    items: [{ source_kind: 'manual', product_label: 'A', boxes: 0, loose_pieces: 10, pieces: 10 }],
  });
  assert.equal(tr1.status, 201);
  const tr1DiffPayload = await api('/shipping/transfers', 'POST', {
    request_id: dupReqId, transfer_at: bkk('09:00'),
    items: [{ source_kind: 'manual', product_label: 'B-DIFFERENT', boxes: 0, loose_pieces: 99, pieces: 99 }],
  });

  // Probe 2: Two lines in the SAME transfer referencing the SAME finished_stock SKU whose sum exceeds balance (balance=20, lines=15+15)
  const openMov = await api('/stock/finished/movements', 'POST', {
    movement_type: 'opening', ...sku, pieces: 20, occurred_at: bkk('08:00'),
  });
  assert.equal(openMov.status, 201);
  const splitDraft = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_at: bkk('10:00'),
    items: [
      { source_kind: 'finished_stock', ...sku, boxes: 0, loose_pieces: 15, pieces: 15 },
      { source_kind: 'finished_stock', ...sku, boxes: 0, loose_pieces: 15, pieces: 15 },
    ],
  });
  assert.equal(splitDraft.status, 201);
  const splitConfirm = await api(`/shipping/transfers/${splitDraft.body.id}/confirm`, 'POST', { dispatched_at: bkk('10:10') });

  // Probe 3: Followup on a DRAFT transfer must be rejected 409
  const followupDraft = await api(`/shipping/transfers/${splitDraft.body.id}/followup`, 'PATCH', {
    mark_all_received: true, received_on: today, receiver_name: 'ไม่ควรรับได้',
  });

  // Probe 4: Updating an EXPORT draft without resending packing_market — does it preserve 'export' or silently reset to 'domestic'?
  const expDraft = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), packing_market: 'export', transfer_at: bkk('10:30'),
    items: [{ source_kind: 'manual', product_label: 'EXP', boxes: 1, loose_pieces: 0, pieces: 75 }],
  });
  assert.equal(expDraft.status, 201);
  assert.equal((await api(`/shipping/transfers/${expDraft.body.id}`, 'PUT', {
    note: 'แก้เฉพาะหมายเหตุ',
    items: [{ source_kind: 'manual', product_label: 'EXP', boxes: 1, loose_pieces: 0, pieces: 75 }],
  })).status, 200);
  const expAfter = (await api(`/shipping/transfers/${expDraft.body.id}`)).body;

  // Probe 5: Voiding finished_stock OPENING movement after 15 pcs have already been shipped -> must NOT make balance negative!
  const ship15 = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_at: bkk('11:00'),
    items: [{ source_kind: 'finished_stock', ...sku, boxes: 0, loose_pieces: 15, pieces: 15 }],
  });
  assert.equal(ship15.status, 201);
  assert.equal((await api(`/shipping/transfers/${ship15.body.id}/confirm`, 'POST', { dispatched_at: bkk('11:05') })).status, 200);
  const voidOpeningAfterShip = await api(`/stock/finished/movements/${openMov.body.id}/void`, 'POST', { reason: 'ลองยกเลิกยอดยกมาหลังส่งแล้ว' });

  // Probe 6: Raw-clay supplier action with read-only user (only raw_clay.read)
  const rcReader = await createUserCookie(f, 'qa-rc-ro', ['raw_clay.read']);
  const rcRev = (await api('/raw-clay/state', 'GET', undefined, rcReader.cookie)).body.revision;
  const rcRoCreate = await api('/raw-clay/suppliers/action', 'POST', {
    requestId: randomUUID(), revision: rcRev, action: 'create', payload: { name: 'ห้ามสร้าง' },
  }, rcReader.cookie);

  // Probe 7: Dispatched transfer with dispatched_at BEFORE transfer_at must fail 400
  const shipTimeTest = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_at: bkk('14:00'),
    items: [{ source_kind: 'manual', product_label: 'T', boxes: 0, loose_pieces: 1, pieces: 1 }],
  });
  assert.equal(shipTimeTest.status, 201);
  const earlyDispatch = await api(`/shipping/transfers/${shipTimeTest.body.id}/confirm`, 'POST', { dispatched_at: bkk('12:00') });

  // Probe 8: Validly confirm at 14:30, then try followup received_at BEFORE dispatched_at (14:00 < 14:30) -> must fail 400
  assert.equal((await api(`/shipping/transfers/${shipTimeTest.body.id}/confirm`, 'POST', { dispatched_at: bkk('14:30') })).status, 200);
  const earlyReceive = await api(`/shipping/transfers/${shipTimeTest.body.id}/followup`, 'PATCH', {
    mark_all_received: true, received_on: today, received_at: bkk('14:00'), receiver_name: 'รับก่อนส่ง',
  });

  // Probe 9: Shipping transfer confirm with NEGATIVE or decimal manual loose_pieces/boxes edge
  const negBoxes = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_at: bkk('15:00'),
    items: [{ source_kind: 'manual', product_label: 'NB', boxes: -1, loose_pieces: 10, pieces: 10 }],
  });

  // Probe 10: Impossible calendar date '2026-02-31' in sales_bill_date -> does it return 400 or crash with 500?
  const badCalDate = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_at: bkk('15:00'),
    items: [{ source_kind: 'manual', product_label: 'CAL', boxes: 0, loose_pieces: 1, pieces: 1, sales_bill_date: '2026-02-31' }],
  });

  // Log all probe results clearly for bug triage!
  const findings: string[] = [];
  if (tr1DiffPayload.status !== 409) {
    findings.push(`PROBE-1 (Shipping request_id conflict): expected 409 on different payload with same request_id, got ${tr1DiffPayload.status} (${JSON.stringify(tr1DiffPayload.body)})`);
  }
  if (splitConfirm.status !== 409) {
    findings.push(`PROBE-2 (Duplicate stock lines in 1 transfer): expected 409 when 15+15 > 20, got ${splitConfirm.status} (${JSON.stringify(splitConfirm.body)})`);
  }
  if (followupDraft.status !== 409) {
    findings.push(`PROBE-3 (Followup on draft): expected 409, got ${followupDraft.status} (${JSON.stringify(followupDraft.body)})`);
  }
  if (expAfter.packing_market !== 'export') {
    findings.push(`PROBE-4 (Update export draft without packing_market): packing_market silently reset to "${expAfter.packing_market}" instead of preserving "export"!`);
  }
  if (voidOpeningAfterShip.status !== 409) {
    findings.push(`PROBE-5 (Void finished_stock opening after shipping): expected 409, got ${voidOpeningAfterShip.status} (${JSON.stringify(voidOpeningAfterShip.body)})`);
  }
  if (rcRoCreate.status !== 403) {
    findings.push(`PROBE-6 (Raw-clay read-only supplier create): expected 403, got ${rcRoCreate.status} (${JSON.stringify(rcRoCreate.body)})`);
  }
  if (earlyDispatch.status !== 400 && earlyDispatch.status !== 409) {
    findings.push(`PROBE-7 (Confirm dispatched_at < transfer_at): allowed dispatching at 12:00 when transfer_at is 14:00 (status=${earlyDispatch.status})`);
  }
  if (earlyReceive.status !== 400 && earlyReceive.status !== 409) {
    findings.push(`PROBE-8 (Followup received_at < dispatched_at): allowed receiving at 08:00 when dispatched_at is 12:00 (status=${earlyReceive.status})`);
  }
  if (negBoxes.status !== 400) {
    findings.push(`PROBE-9 (Negative boxes on shipping item): expected 400, got ${negBoxes.status}`);
  }
  if (badCalDate.status !== 400) {
    findings.push(`PROBE-10 (Impossible calendar date '2026-02-31' in sales_bill_date): expected 400, got ${badCalDate.status} (${JSON.stringify(badCalDate.body)})`);
  }

  console.log('=== ADVERSARIAL PROBE FINDINGS ===\n' + (findings.length ? findings.join('\n') : 'NONE'));
  // Assert zero findings so any real bug shows up clearly in test output!
  assert.equal(findings.length, 0, `Adversarial probes discovered ${findings.length} bug(s):\n${findings.join('\n')}`);
});
