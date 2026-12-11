import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import sharp from 'sharp';
import { createTestSupplier } from './raw-clay-test-helpers.js';
import { productInput, tileFixture } from './tile-test-helpers.js';

function bangkokDateShift(daysDelta: number): string {
  const now = new Date();
  const bkkNow = new Date(now.getTime() + 7 * 3600_000 + daysDelta * 86_400_000);
  return bkkNow.toISOString().slice(0, 10);
}

const today = bangkokDateShift(0);
const yesterday = bangkokDateShift(-1);
const bkk = (hhmm: string, date = today) => `${date}T${hhmm}:00+07:00`;

test('Full 8-Stage E2E (5 Production Routes + 4 Clays + Cross-Day + Reversals/Voids + 5 Integrity Guards + Executive 8-Stage Reconciliation)', async (t) => {
  const f = await tileFixture(t);
  const api = (path: string, method = 'GET', body?: unknown) => f.call(path, method, body);

  // --- Master Setup: Position, Employees, Color Chart, Clay Color, Suppliers, Products ---
  const posWorker = (await api('/positions', 'POST', { name: 'คนงานผลิต' })).body.id as number;
  const emp1 = (await api('/employees', 'POST', { code: 'E8-01', first_name: 'สมชาย', last_name: 'สายพาน', position_id: posWorker })).body.id as number;
  const emp2 = (await api('/employees', 'POST', { code: 'E8-02', first_name: 'สมหญิง', last_name: 'ตรวจคุณภาพ', position_id: posWorker })).body.id as number;

  const colorBlue = (await api('/color-chart', 'POST', { name: 'น้ำเงินโคบอลต์' })).body.id as number;
  const colorGreen = (await api('/color-chart', 'POST', { name: 'เขียวหยก' })).body.id as number;

  const clayColorRes = await api('/catalog/clay-colors', 'POST', { code: 'PINK', name: 'ชมพูพาสเทล', active: true });
  assert.ok([200, 201].includes(clayColorRes.status), `create clay color failed: ${JSON.stringify(clayColorRes.body)}`);
  const clayColorId = Number(clayColorRes.body.id ?? clayColorRes.body.color?.id);
  assert.ok(clayColorId > 0, `clayColorId missing: ${JSON.stringify(clayColorRes.body)}`);

  const rawInit = await api('/raw-clay/state');
  assert.equal(rawInit.status, 200);
  let rawRev: number = rawInit.body.revision;
  const clayTypes = rawInit.body.clay_types as Array<{ id: number; code: string; name: string }>;
  const whiteClay = clayTypes.find((c) => c.code === 'WHITE')!;
  const redClay = clayTypes.find((c) => c.code === 'RED')!;
  const lateriteClay = clayTypes.find((c) => c.code === 'LATERITE')!;
  const coloredClay = clayTypes.find((c) => c.code === 'COLORED')!;

  const supA = await createTestSupplier(f, rawRev, 'บ่อดินลำปางกลาง');
  rawRev = supA.revision;
  const supB = await createTestSupplier(f, rawRev, 'เหมืองแร่สระบุรี');
  rawRev = supB.revision;

  const pngBase64 = (
    await sharp({ create: { width: 120, height: 80, channels: 3, background: 'white' } }).png().toBuffer()
  ).toString('base64');

  const rawCmd = async (action: string, payload: unknown) => {
    const res = await api('/raw-clay/action', 'POST', { requestId: randomUUID(), revision: rawRev, action, payload });
    if (res.status === 200 && res.body?.revision != null) rawRev = res.body.revision;
    return res;
  };
  const millCmd = async (action: string, payload: unknown) => {
    const res = await api('/raw-clay/milling/action', 'POST', { requestId: randomUUID(), revision: rawRev, action, payload });
    if (res.status === 200 && res.body?.revision != null) rawRev = res.body.revision;
    return res;
  };

  // =========================================================================
  // STAGE 1 & 2: RAW CLAY (4 CLAYS, 2 SUPPLIERS, CROSS-DAY) -> MILLING 2-STEP
  // =========================================================================
  const confirmReceipt = async (
    clayTypeId: number,
    clayColor: number | null,
    supplierId: number,
    billNumber: string,
    netKg: string,
    occurredAt: string,
  ) => {
    const draft = await rawCmd('save', {
      kind: 'receipt',
      data: {
        clayTypeId,
        clayColorId: clayColor,
        supplierId,
        employeeId: emp1,
        billNumber,
        documentDate: occurredAt.slice(0, 10),
        tradeName: `TR-${billNumber}`,
        netKg,
        occurredAt,
        missingNote: 'ทดสอบ 8 ขั้นตอน',
      },
      images: [{ data: pngBase64, contentType: 'image/png' }],
    });
    assert.equal(draft.status, 200, `receipt draft ${billNumber} failed: ${JSON.stringify(draft.body)}`);
    const conf = await rawCmd('confirm', { id: draft.body.document.id });
    assert.equal(conf.status, 200, `receipt confirm ${billNumber} failed: ${JSON.stringify(conf.body)}`);
    return conf.body.document.id as number;
  };

  const confirmRawIssue = async (
    clayTypeId: number,
    clayColor: number | null,
    supplierId: number,
    quantityKg: string,
    occurredAt: string,
    notes: string,
  ) => {
    const draft = await rawCmd('save', {
      kind: 'issue',
      data: { clayTypeId, clayColorId: clayColor, supplierId, employeeId: emp1, quantityKg, occurredAt, notes },
    });
    assert.equal(draft.status, 200, `raw issue draft failed: ${JSON.stringify(draft.body)}`);
    const conf = await rawCmd('confirm', { id: draft.body.document.id });
    assert.equal(conf.status, 200, `raw issue confirm failed: ${JSON.stringify(conf.body)}`);
    return conf.body.document.id as number;
  };

  // Yesterday receipts (opening balances for today!)
  await confirmReceipt(whiteClay.id, null, supA.id, 'RC-W-Y1', '1000', bkk('08:00', yesterday));
  await confirmReceipt(whiteClay.id, null, supB.id, 'RC-W-Y2', '600', bkk('08:15', yesterday));
  await confirmReceipt(redClay.id, null, supA.id, 'RC-R-Y1', '800', bkk('08:30', yesterday));
  await confirmReceipt(lateriteClay.id, null, supA.id, 'RC-L-Y1', '500', bkk('08:45', yesterday));
  await confirmReceipt(coloredClay.id, clayColorId, supB.id, 'RC-C-Y1', '400', bkk('09:00', yesterday));

  // Yesterday raw issue: WHITE 200 kg stays pending overnight -> today's milling.opening = 200 kg!
  const whiteIssYesterday = await confirmRawIssue(whiteClay.id, null, supA.id, '200', bkk('16:00', yesterday), 'เบิกค้างรอโม่ข้ามวัน');

  // Today receipt: WHITE +500 kg from Sup A + 1 DRAFT receipt (250 kg, must NOT be counted!)
  await confirmReceipt(whiteClay.id, null, supA.id, 'RC-W-T1', '500', bkk('08:00', today));
  const draftRc = await rawCmd('save', {
    kind: 'receipt',
    data: {
      clayTypeId: whiteClay.id,
      clayColorId: null,
      supplierId: supA.id,
      employeeId: emp1,
      billNumber: 'RC-DRAFT-ONLY',
      documentDate: today,
      tradeName: 'DRAFT',
      netKg: '250',
      occurredAt: bkk('08:05', today),
      missingNote: 'ร่างไม่นับยอด',
    },
  });
  assert.equal(draftRc.status, 200);

  // Today raw issues to mill across all 4 clays:
  // WHITE: 300 (Sup B) + 100 (Sup A, stays pending) = 400 issued today
  const whiteIssToday = await confirmRawIssue(whiteClay.id, null, supB.id, '300', bkk('08:10', today), 'เบิกดินขาว Sup B');
  await confirmRawIssue(whiteClay.id, null, supA.id, '100', bkk('09:40', today), 'รอโม่รอบบ่าย');
  // RED: 400 (Sup A)
  const redIssToday = await confirmRawIssue(redClay.id, null, supA.id, '400', bkk('08:20', today), 'เบิกดินแดงบรีส');
  // LATERITE: 200 (Sup A)
  const latIssToday = await confirmRawIssue(lateriteClay.id, null, supA.id, '200', bkk('08:30', today), 'เบิกศิลาแลงเผาตรง');
  // COLORED: 200 (Sup B)
  const colIssToday = await confirmRawIssue(coloredClay.id, clayColorId, supB.id, '200', bkk('08:40', today), 'เบิกดินสีชมพู');
  // Total Stage 1 transferred today = 400 + 400 + 200 + 200 = 1200 kg

  // Stage 2 Milling batches:
  // 1) WHITE combines yesterday(200, SupA) + today(300, SupB) = 500 -> output 485 (-15 kg variance)
  const mbWhite = await millCmd('confirm', {
    kind: 'batch',
    data: {
      sourceIssueIds: [whiteIssYesterday, whiteIssToday],
      employeeId: emp2,
      occurredAt: bkk('09:00', today),
      outputKg: '485',
      varianceReason: 'กากตะกอนทิ้งจากการโม่',
      notes: 'รวม 2 ผู้ขายดินขาว',
    },
  });
  assert.equal(mbWhite.status, 200, `mbWhite failed: ${JSON.stringify(mbWhite.body)}`);

  // 2) RED: 400 -> output 412 (+12 kg positive variance from water!)
  const mbRed = await millCmd('confirm', {
    kind: 'batch',
    data: {
      sourceIssueIds: [redIssToday],
      employeeId: emp1,
      occurredAt: bkk('09:10', today),
      outputKg: '412',
      varianceReason: 'เติมน้ำผสมดินโม่',
    },
  });
  assert.equal(mbRed.status, 200, `mbRed failed: ${JSON.stringify(mbRed.body)}`);

  // 3) LATERITE: 200 -> output 200 (0 variance, no reason needed)
  const mbLat = await millCmd('confirm', {
    kind: 'batch',
    data: {
      sourceIssueIds: [latIssToday],
      employeeId: emp1,
      occurredAt: bkk('09:15', today),
      outputKg: '200',
    },
  });
  assert.equal(mbLat.status, 200, `mbLat failed: ${JSON.stringify(mbLat.body)}`);

  // 4) COLORED: 200 -> output 195 (-5 kg variance)
  const mbCol = await millCmd('confirm', {
    kind: 'batch',
    data: {
      sourceIssueIds: [colIssToday],
      employeeId: emp2,
      occurredAt: bkk('09:20', today),
      outputKg: '195',
      varianceReason: 'ติดผนังเครื่องโม่',
    },
  });
  assert.equal(mbCol.status, 200, `mbCol failed: ${JSON.stringify(mbCol.body)}`);

  // Stage 2 Milled issues to pressing (total 300 + 250 + 150 + 100 = 800 kg) + 1 DRAFT issue (50 kg, must NOT count)
  assert.equal((await millCmd('confirm', { kind: 'issue', data: { clayTypeId: whiteClay.id, employeeId: emp1, occurredAt: bkk('09:30', today), quantityKg: '300', notes: 'ส่งปั๊มดินขาว' } })).status, 200);
  assert.equal((await millCmd('confirm', { kind: 'issue', data: { clayTypeId: redClay.id, employeeId: emp1, occurredAt: bkk('09:35', today), quantityKg: '250', notes: 'ส่งปั๊มดินแดง' } })).status, 200);
  assert.equal((await millCmd('confirm', { kind: 'issue', data: { clayTypeId: lateriteClay.id, employeeId: emp1, occurredAt: bkk('09:40', today), quantityKg: '150', notes: 'ส่งปั๊มศิลาแลง' } })).status, 200);
  assert.equal((await millCmd('confirm', { kind: 'issue', data: { clayTypeId: coloredClay.id, clayColorId, employeeId: emp2, occurredAt: bkk('09:45', today), quantityKg: '100', notes: 'ส่งปั๊มดินสี' } })).status, 200);
  assert.equal((await millCmd('save', { kind: 'issue', data: { clayTypeId: whiteClay.id, employeeId: emp1, occurredAt: bkk('09:50', today), quantityKg: '50', notes: 'ร่างเบิกดินโม่' } })).status, 200);

  // Q21 Physical Count Adjustment on COLORED milled pile: before = 195 - 100 = 95 -> counted = 100 (+5 kg adjustNet)
  const maCol = await millCmd('confirm', {
    kind: 'adjustment',
    data: {
      clayTypeId: coloredClay.id,
      clayColorId,
      employeeId: emp2,
      countedKg: '100',
      reason: 'ตรวจนับกองดินสีโม่แล้ว',
    },
  });
  assert.equal(maCol.status, 200, `maCol failed: ${JSON.stringify(maCol.body)}`);

  // Integrity Guard #1: Raw Clay <-> Milling (cannot edit/cancel raw clay issue linked to MB-...)
  const guardRawCancel = await rawCmd('cancel', { id: whiteIssToday, reason: 'ลองยกเลิกใบที่โม่แล้ว' });
  assert.equal(guardRawCancel.status, 409, 'Guard #1 raw-clay cancel must be blocked 409');

  // =========================================================================
  // STAGE 3: CATALOG & PRODUCTION ORDERS (5 ROUTES ACROSS 4 CLAYS)
  // =========================================================================
  const prodStd = (await api('/catalog/products', 'POST', { ...productInput, product_code: 'E8-STD', name: '4*4 มาตรฐาน' })).body.id as number;
  assert.equal((await api(`/catalog/products/${prodStd}/production-settings`, 'POST', {
    expected_body_id: null, body_id: null, new_body_name: 'E8-STD body',
    production: { pieces_per_rack: 100, rest_days: 0, pieces_per_sqm: 100, recommend_bisque: false },
  })).status, 201);

  const prodMesh = (await api('/catalog/products', 'POST', { ...productInput, product_code: 'E8-MESH', name: '1*1 ติดตาข่าย', mounting_type: 'mesh' })).body.id as number;
  assert.equal((await api(`/catalog/products/${prodMesh}/production-settings`, 'POST', {
    expected_body_id: null, body_id: null, new_body_name: 'E8-MESH body',
    production: { pieces_per_rack: 100, rest_days: 0, pieces_per_sqm: 100, recommend_bisque: true },
  })).status, 201);

  // Multi-item OD Order Group: R1 (WHITE glazed), R2 (RED bisque+mesh), R3 (LATERITE unglazed direct kiln)
  const grpOd = await api('/pressing/order-groups', 'POST', {
    request_id: randomUUID(),
    purpose: 'customer',
    customer_reference: 'OD-8STAGE',
    customer_name: 'บจก.ลูกค้าครบแปดขั้น',
    items: [
      { product_id: prodStd, clay_type_id: whiteClay.id, color_id: colorBlue, production_destination: 'color', customer_pieces: 130, allowance_percent: 15 },
      { product_id: prodMesh, clay_type_id: redClay.id, color_id: colorGreen, production_destination: 'color', customer_pieces: 175, allowance_percent: 15 },
      { product_id: prodStd, clay_type_id: lateriteClay.id, color_id: null, production_destination: 'kiln', customer_pieces: 115, allowance_percent: 10 },
    ],
  });
  assert.equal(grpOd.status, 201, `grpOd failed: ${JSON.stringify(grpOd.body)}`);
  const [r1OrderId, r2OrderId, r3OrderId] = grpOd.body.order_ids as number[];

  // OS Order Group: R5 (COLORED + clayColor, glazed -> finished stock)
  const grpOs = await api('/pressing/order-groups', 'POST', {
    request_id: randomUUID(),
    purpose: 'stock',
    customer_reference: 'OS-8STAGE',
    items: [
      { product_id: prodStd, clay_type_id: coloredClay.id, clay_color_id: clayColorId, color_id: colorBlue, production_destination: 'color', target_pieces: 100 },
    ],
  });
  assert.equal(grpOs.status, 201, `grpOs failed: ${JSON.stringify(grpOs.body)}`);
  const r5OrderId = grpOs.body.order_ids[0] as number;

  // Pressing entries:
  // R1 (WHITE): 100 pcs YESTERDAY (opening!) + 200 pcs TODAY -> then adjust today's entry 200 -> 190 (-10 deducted!)
  const r1EntYesterday = await api('/pressing/entries', 'POST', {
    request_id: randomUUID(), order_id: r1OrderId, pressed_on: yesterday, employee_id: emp1, full_racks: 1, loose_pieces: 0,
  });
  assert.equal(r1EntYesterday.status, 201);
  const r1EntToday = await api('/pressing/entries', 'POST', {
    request_id: randomUUID(), order_id: r1OrderId, pressed_on: today, employee_id: emp1, full_racks: 2, loose_pieces: 0,
  });
  assert.equal(r1EntToday.status, 201);

  // R2 (RED): 200 pcs TODAY
  assert.equal((await api('/pressing/entries', 'POST', {
    request_id: randomUUID(), order_id: r2OrderId, pressed_on: today, employee_id: emp1, full_racks: 2, loose_pieces: 0,
  })).status, 201);
  // R3 (LATERITE): 120 pcs TODAY
  assert.equal((await api('/pressing/entries', 'POST', {
    request_id: randomUUID(), order_id: r3OrderId, pressed_on: today, employee_id: emp1, full_racks: 1, loose_pieces: 20,
  })).status, 201);
  // R5 (COLORED): 100 pcs TODAY
  assert.equal((await api('/pressing/entries', 'POST', {
    request_id: randomUUID(), order_id: r5OrderId, pressed_on: today, employee_id: emp2, full_racks: 1, loose_pieces: 0,
  })).status, 201);

  const allOrders = (await api('/pressing/orders')).body.items as any[];
  const allStock = (await api('/pressing/stock')).body.items as any[];
  const orderOf = (id: number) => allOrders.find((o) => o.id === id);

  // Issue R1 (WHITE): 250 pcs to 'color' (100 from yesterday source + 150 from today source), then reverse 30 pcs (net = 220)!
  const r1Sources = allStock.filter((s) => s.order_id === r1OrderId).sort((a, b) => a.id - b.id);
  const r1IssRes = await api('/pressing/issues', 'POST', {
    request_id: randomUUID(),
    type_id: orderOf(r1OrderId).type_id,
    order_id: r1OrderId,
    destination: 'color',
    confirmed_ready: true,
    lines: [
      { source_id: r1Sources[0].id, allocation: 'order', pieces: 100 },
      { source_id: r1Sources[1].id, allocation: 'order', pieces: 150 },
    ],
  });
  assert.equal(r1IssRes.status, 201, `r1 issue failed: ${JSON.stringify(r1IssRes.body)}`);
  const r1IssueId = r1IssRes.body.id as number;

  // Post-movement adjustment on R1 today's entry: 200 -> 190 (-10 deducted in Stage 3!)
  const r1AdjRes = await api(`/pressing/entries/${r1EntToday.body.id}/adjustments`, 'POST', {
    request_id: randomUUID(), corrected_pieces: 190, reason: 'แผ่นแตกหน้าแท่นปั๊ม',
  });
  assert.equal(r1AdjRes.status, 201, `r1 adjust failed: ${JSON.stringify(r1AdjRes.body)}`);

  // Reverse 30 pcs from R1 issue (250 -> net 220 to glazing!)
  const r1IssueRow = (await api('/pressing/issues')).body.items.find((x: any) => x.id === r1IssueId);
  const r1IssueLineId = r1IssueRow.lines[1].id;
  const r1RevRes = await api(`/pressing/issues/${r1IssueId}/reversals`, 'POST', {
    request_id: randomUUID(), lines: [{ issue_line_id: r1IssueLineId, pieces: 30 }], reason: 'ส่งคืนกองปั๊ม 30 แผ่น',
  });
  assert.equal(r1RevRes.status, 201, `r1 reversal failed: ${JSON.stringify(r1RevRes.body)}`);

  // Issue R2 (RED): 200 to 'bisque' (Round 1!)
  const r2Src = allStock.find((s) => s.order_id === r2OrderId);
  const r2IssRes = await api('/pressing/issues', 'POST', {
    request_id: randomUUID(), type_id: orderOf(r2OrderId).type_id, order_id: r2OrderId, destination: 'bisque', confirmed_ready: true,
    lines: [{ source_id: r2Src.id, allocation: 'order', pieces: 200 }],
  });
  assert.equal(r2IssRes.status, 201);

  // Issue R3 (LATERITE): 120 to 'kiln' (unglazed direct!)
  const r3Src = allStock.find((s) => s.order_id === r3OrderId);
  const r3IssRes = await api('/pressing/issues', 'POST', {
    request_id: randomUUID(), type_id: orderOf(r3OrderId).type_id, order_id: r3OrderId, destination: 'kiln', confirmed_ready: true,
    lines: [{ source_id: r3Src.id, allocation: 'order', pieces: 120 }],
  });
  assert.equal(r3IssRes.status, 201);

  // Issue R5 (COLORED OS): 100 to 'color' (allocation: 'general')
  const r5Src = allStock.find((s) => s.order_id === r5OrderId);
  const r5IssRes = await api('/pressing/issues', 'POST', {
    request_id: randomUUID(), type_id: orderOf(r5OrderId).type_id, order_id: r5OrderId, destination: 'color', confirmed_ready: true,
    lines: [{ source_id: r5Src.id, allocation: 'general', pieces: 100 }],
  });
  assert.equal(r5IssRes.status, 201);
  const r5IssueId = r5IssRes.body.id as number;

  // =========================================================================
  // STAGE 4 & 5: GLAZING + BISQUE ROUND 1 + GLAZING CORRECTION + KILN ROUNDS
  // =========================================================================
  // Glaze R1: 200 of 220 (20 left waiting to glaze!), pressing_waste 8, glazing_waste 7, good 185
  const r1Glaze = await api('/finishing/glazing', 'POST', {
    request_id: randomUUID(), issue_id: r1IssueId, worked_on: today, worker_ids: [emp1, emp2],
    pieces: 200, pressing_waste: 8, glazing_waste: 7, good_pieces: 185,
  });
  assert.equal(r1Glaze.status, 201, `r1Glaze failed: ${JSON.stringify(r1Glaze.body)}`);

  // Integrity Guard #2: Pressing <-> Glazing (cannot reverse R1 issue by 25 when only 20 remain unglazed!)
  const guardPressRev = await api(`/pressing/issues/${r1IssueId}/reversals`, 'POST', {
    request_id: randomUUID(), lines: [{ issue_line_id: r1IssueLineId, pieces: 25 }], reason: 'ลองย้อนเกินที่เหลือ',
  });
  assert.equal(guardPressRev.status, 409, 'Guard #2 pressing reversal below glazed must fail 409');

  // Glazing correction on R1 before kiln: good 185 -> 180 (glazing_waste 7 -> 12, total waste = 20)
  const r1GlazeCorr = await api('/finishing/glazing-correction', 'POST', {
    request_id: randomUUID(), batch_id: r1Glaze.body.id, pieces: 200, pressing_waste: 8, glazing_waste: 12, good_pieces: 180, reason: 'เคลือบเป็นฟองเพิ่ม 5 แผ่น',
  });
  assert.equal(r1GlazeCorr.status, 201, `r1GlazeCorr failed: ${JSON.stringify(r1GlazeCorr.body)}`);

  // Glaze R5 (COLORED): 100 -> good 96, glazing_waste 4
  assert.equal((await api('/finishing/glazing', 'POST', {
    request_id: randomUUID(), issue_id: r5IssueId, worked_on: today, worker_ids: [emp2],
    pieces: 100, pressing_waste: 0, glazing_waste: 4, good_pieces: 96,
  })).status, 201);

  let kilnRev = (await api('/kiln/state')).body.revision as number;
  const km = async (command: Record<string, unknown>) => {
    const cur = (await api('/kiln/state')).body;
    const r = await api('/kiln/action', 'POST', {
      request_id: randomUUID(), revision: kilnRev, catalog_version: cur.catalogVersion, command,
    });
    assert.equal(r.status, 201, `km ${String(command.op)} failed: ${JSON.stringify(r.body)}`);
    kilnRev = r.body.revision;
    return r.body;
  };

  // --- Route 2 BISQUE ROUND 1 (Kiln 2 Rail 1, 08:30-09:30): 200 -> 190 good, 10 bisque waste! ---
  let kf = await km({ op: 'plan', sourceId: `bisque:${r2OrderId}`, kilnId: 2, rail: 1, date: today, unit: 'pieces', input: 200, pieces: 200 });
  kf = await km({ op: 'start', kilnId: 2, rail: 1, at: bkk('08:30'), planLoads: [{ planId: kf.state.plans.at(-1).id, pieces: 200 }] });
  const r2BisqueRound = kf.state.rounds.at(-1);
  kf = await km({
    op: 'unload-summary', roundId: r2BisqueRound.id, at: bkk('09:30'), overall: 'good',
    bisqueResults: [{ loadId: r2BisqueRound.loads[0].id, goodPieces: 190, wastePieces: 10 }],
  });
  assert.equal((kf.state.qcDocuments ?? []).length, 0, 'Bisque Round 1 must NOT create any QC document');

  // Glaze Route 2 from bisque good (190 -> good 185, glazing_waste 5)
  const glazeQueue = (await api('/finishing/issues')).body.items as any[];
  const r2BisqueSrc = glazeQueue.find((x) => x.source_kind === 'bisque' && Number(x.order_id) === r2OrderId);
  assert.ok(r2BisqueSrc, 'Route 2 bisque output must appear in glazing queue');
  assert.equal(Number(r2BisqueSrc.unglazed_pieces), 190);
  const r2Glaze = await api('/finishing/glazing', 'POST', {
    request_id: randomUUID(), bisque_output_id: r2BisqueSrc.bisque_output_id, worked_on: today, worker_ids: [emp1],
    pieces: 190, pressing_waste: 0, glazing_waste: 5, good_pieces: 185,
  });
  assert.equal(r2Glaze.status, 201, `r2Glaze failed: ${JSON.stringify(r2Glaze.body)}`);

  // --- Main Final Firing Round (Kiln 1 Rail 1, 10:00-11:30): R1(180) + R2(185) + R3(120) + R5(96) = 581 pcs ---
  const mainPlanLoads: Array<{ planId: number; pieces: number }> = [];
  for (const [oid, pcs] of [[r1OrderId, 180], [r2OrderId, 185], [r3OrderId, 120], [r5OrderId, 96]] as const) {
    kf = await km({ op: 'plan', sourceId: `order:${oid}`, kilnId: 1, rail: 1, date: today, unit: 'pieces', input: pcs, pieces: pcs });
    mainPlanLoads.push({ planId: kf.state.plans.at(-1).id, pieces: pcs });
  }
  kf = await km({ op: 'start', kilnId: 1, rail: 1, at: bkk('10:00'), planLoads: mainPlanLoads });
  const mainRound = kf.state.rounds.at(-1);

  // Integrity Guard #3: Glazing <-> Kiln (cannot reduce R1 glazing good_pieces below 180 already loaded in kiln!)
  const guardGlazeCorr = await api('/finishing/glazing-correction', 'POST', {
    request_id: randomUUID(), batch_id: r1Glaze.body.id, pieces: 200, pressing_waste: 8, glazing_waste: 22, good_pieces: 170, reason: 'ลองลดต่ำกว่าเข้าเตา',
  });
  assert.equal(guardGlazeCorr.status, 409, 'Guard #3 glazing correction below kiln-loaded must fail 409');

  kf = await km({ op: 'unload-summary', roundId: mainRound.id, at: bkk('11:30'), overall: 'good', colorResult: 'match' });

  // =========================================================================
  // STAGE 6: QC + DRAFT QC + REPAIR ROUND (ROUTE 4) + ALLOCATIONS + PARTIAL MESH
  // =========================================================================
  const loadForOrder = (round: any, oid: number) => round.loads.find((l: any) => l.sourceId === `order:${oid}`);

  const confirmQcLoad = async (
    round: any,
    loadId: number,
    at: string,
    counts: Record<string, number>,
    defects: Array<{ name: string; pieces: number }>,
  ) => {
    kf = await km({ op: 'qc-document-open', loadId });
    const doc = kf.state.qcDocuments.find((d: any) => d.roundId === round.id && d.loads.some((x: any) => x.id === loadId));
    assert.ok(doc, `QC doc not found for load ${loadId}`);
    kf = await km({ op: 'qc-draft-save', documentId: doc.id, at, workerIds: [emp2], lines: [{ loadId, counts, defects }] });
    const entryId = kf.state.qcDocuments.find((d: any) => d.id === doc.id).entries.at(-1).id;
    kf = await km({ op: 'qc-draft-confirm', documentId: doc.id, entryId });
    return kf.state.qcs.find((q: any) => q.loadId === loadId);
  };

  // R1 (WHITE, 180): A+ 150, waste 12 (ร้าวหลัง 8, หัก 4), underfired 10, touchup 8
  const r1Load = loadForOrder(mainRound, r1OrderId);
  const r1Qc = await confirmQcLoad(
    mainRound, r1Load.id, bkk('12:00'),
    { 'A+': 150, underfired: 10, touchup: 8 },
    [{ name: 'ร้าวหลัง', pieces: 8 }, { name: 'หัก', pieces: 4 }],
  );
  // R2 (RED bisque+mesh, 185): A+ 175, waste 10 (ฟองอากาศ 10)
  const r2Load = loadForOrder(mainRound, r2OrderId);
  const r2Qc = await confirmQcLoad(
    mainRound, r2Load.id, bkk('12:05'),
    { 'A+': 175, underfired: 0, touchup: 0 },
    [{ name: 'ฟองอากาศ', pieces: 10 }],
  );
  // R3 (LATERITE unglazed, 120): A+ 115, waste 5 (บิ่น 5)
  const r3Load = loadForOrder(mainRound, r3OrderId);
  const r3Qc = await confirmQcLoad(
    mainRound, r3Load.id, bkk('12:10'),
    { 'A+': 115, underfired: 0, touchup: 0 },
    [{ name: 'บิ่น', pieces: 5 }],
  );
  // R5 (COLORED OS, 96): A+ 90, waste 6 (ร้าวหลัง 6)
  const r5Load = loadForOrder(mainRound, r5OrderId);
  const r5Qc = await confirmQcLoad(
    mainRound, r5Load.id, bkk('12:15'),
    { 'A+': 90, underfired: 0, touchup: 0 },
    [{ name: 'ร้าวหลัง', pieces: 6 }],
  );

  // Allocations:
  // R1: 130 A+ -> order, 20 A+ -> stock
  await km({ op: 'allocate', qcId: r1Qc.id, grade: 'A+', destination: 'order', pieces: 130, at: bkk('12:20') });
  await km({ op: 'allocate', qcId: r1Qc.id, grade: 'A+', destination: 'stock', pieces: 20, at: bkk('12:22') });
  // R2: 175 A+ -> order (mesh required!)
  const r2AllocRes = await km({ op: 'allocate', qcId: r2Qc.id, grade: 'A+', destination: 'order', pieces: 175, at: bkk('12:25') });
  const r2AllocId = r2AllocRes.state.allocations.at(-1).id as number;
  // R3: 115 A+ -> order
  await km({ op: 'allocate', qcId: r3Qc.id, grade: 'A+', destination: 'order', pieces: 115, at: bkk('12:26') });
  // R5: 90 A+ -> stock
  await km({ op: 'allocate', qcId: r5Qc.id, grade: 'A+', destination: 'stock', pieces: 90, at: bkk('12:27') });

  // --- Route 4: REPAIR / REFIRE (from R1's underfired=10 + touchup=8 = 18 pcs) ---
  kf = await km({ op: 'repair-ready', qcId: r1Qc.id, kind: 'underfired', pieces: 10, at: bkk('12:35') });
  kf = await km({ op: 'repair-ready', qcId: r1Qc.id, kind: 'touchup', pieces: 8, at: bkk('12:36') });
  const repairSources = [
    { id: `repair:${r1Qc.id}:underfired`, ready: 10 },
    { id: `repair:${r1Qc.id}:touchup`, ready: 8 },
  ];
  const repairPlanLoads: Array<{ planId: number; pieces: number }> = [];
  for (const rs of repairSources) {
    kf = await km({ op: 'plan', sourceId: rs.id, kilnId: 3, rail: 1, date: today, unit: 'pieces', input: rs.ready, pieces: rs.ready });
    repairPlanLoads.push({ planId: kf.state.plans.at(-1).id, pieces: rs.ready });
  }
  kf = await km({ op: 'start', kilnId: 3, rail: 1, at: bkk('12:40'), planLoads: repairPlanLoads });
  const repairRound = kf.state.rounds.at(-1);
  kf = await km({ op: 'unload-summary', roundId: repairRound.id, at: bkk('13:20'), overall: 'good', colorResult: 'match' });

  // Confirm QC on underfired repair load (10 -> 9 A+, 1 waste) and leave touchup repair load (8) as DRAFT QC (must NOT count in confirmed QC!)
  const repLoadUnder = repairRound.loads.find((l: any) => String(l.sourceId).includes(':underfired'));
  const repLoadTouch = repairRound.loads.find((l: any) => String(l.sourceId).includes(':touchup'));
  const repUnderQc = await confirmQcLoad(
    repairRound, repLoadUnder.id, bkk('13:30'),
    { 'A+': 9, underfired: 0, touchup: 0 },
    [{ name: 'สีเพี้ยน', pieces: 1 }],
  );
  await km({ op: 'allocate', qcId: repUnderQc.id, grade: 'A+', destination: 'stock', pieces: 9, at: bkk('13:35') });
  // Save DRAFT QC for touchup load (8 pcs) without confirming!
  kf = await km({ op: 'qc-document-open', loadId: repLoadTouch.id });
  const repTouchDoc = kf.state.qcDocuments.find((d: any) => d.roundId === repairRound.id && d.loads.some((x: any) => x.id === repLoadTouch.id));
  kf = await km({
    op: 'qc-draft-save', documentId: repTouchDoc.id, at: bkk('13:40'), workerIds: [emp2],
    lines: [{ loadId: repLoadTouch.id, counts: { 'A+': 8, underfired: 0, touchup: 0 }, defects: [] }],
  });

  // Partial Mesh on Route 2 (120 of 175 -> 55 still waiting mesh!)
  const meshRes = await api('/finishing/mesh', 'POST', {
    request_id: randomUUID(), order_id: r2OrderId, lines: [{ key: `workflow:${r2AllocId}`, pieces: 120 }],
  });
  assert.equal(meshRes.status, 201, `mesh failed: ${JSON.stringify(meshRes.body)}`);
  const meshEntryId = meshRes.body.id as number;

  // =========================================================================
  // STAGE 7 & 8: FINISHED STOCK + GENERAL STOCK + SHIPPING TRANSFERS + VOIDS
  // =========================================================================
  const shipOv = (await api('/shipping/overview')).body;
  const r2QueueRow = shipOv.orderQueue.find((q: any) => q.order_id === r2OrderId);
  assert.equal(r2QueueRow.available_pieces, 120, 'Mesh order must expose only meshed 120 pcs to shipping');

  const r5Sku = shipOv.stockQueue.find((s: any) => s.clay === 'สี');
  assert.equal(r5Sku.balance, 90);

  // Direct finished stock out (10) & adjust (-5) on R5 SKU (90 - 10 - 5 = 75)
  assert.equal((await api('/stock/finished/movements', 'POST', {
    movement_type: 'out', product_id: r5Sku.product_id, type_id: r5Sku.type_id, clay: r5Sku.clay,
    color_id: r5Sku.color_id, color_name: r5Sku.color_name, grade: r5Sku.grade, pieces: 10, occurred_at: bkk('13:45'), note: 'เบิกสต็อกตรง 10 แผ่น',
  })).status, 201);
  assert.equal((await api('/stock/finished/movements', 'POST', {
    movement_type: 'adjust', product_id: r5Sku.product_id, type_id: r5Sku.type_id, clay: r5Sku.clay,
    color_id: r5Sku.color_id, color_name: r5Sku.color_name, grade: r5Sku.grade, actual_pieces: 75, occurred_at: bkk('13:50'), note: 'แตกในคลัง 5 แผ่น',
  })).status, 201);

  // General Stock: 1 low-stock item + 1 out-of-stock item
  const catFuel = (await api('/stock/categories', 'POST', { code: 'FUEL-QA', name: 'เชื้อเพลิงทดสอบ' })).body.id as number;
  const itemGas = (await api('/stock/items', 'POST', { category_id: catFuel, code: 'GAS-1', name: 'แก๊ส LPG', unit: 'ถัง', opening_quantity: 12, min_quantity: 10 })).body.id as number;
  assert.equal((await api('/stock/movements', 'POST', { item_id: itemGas, movement_type: 'out', quantity: 5, occurred_at: bkk('13:00'), department: 'ฝ่ายผลิต', purpose: 'เผาเตา' })).status, 201);
  assert.equal((await api('/stock/items', 'POST', { category_id: catFuel, code: 'OIL-0', name: 'น้ำมันหล่อลื่น', unit: 'ลิตร', opening_quantity: 0, min_quantity: 5 })).status, 201);

  // Shipping Transfer 1 (dispatched -> received with sales bill): R1 partial 80 + R2 mesh 100 + R3 unglazed 115 + R5 stock 30 + manual 15 = 340 pcs
  const tr1 = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_at: bkk('14:00'), destination_name: 'สำนักงานใหญ่ กทม.', carrier_name: 'ขนส่งไทย', shipping_cost: 3500,
    items: [
      { source_kind: 'order', order_id: r1OrderId, boxes: 1, loose_pieces: 0, pieces: 80 },
      { source_kind: 'order', order_id: r2OrderId, boxes: 1, loose_pieces: 0, pieces: 100 },
      { source_kind: 'order', order_id: r3OrderId, boxes: 1, loose_pieces: 15, pieces: 115 },
      {
        source_kind: 'finished_stock', product_id: r5Sku.product_id, type_id: r5Sku.type_id,
        clay: r5Sku.clay, color_id: r5Sku.color_id, color_name: r5Sku.color_name, grade: r5Sku.grade,
        boxes: 0, loose_pieces: 30, pieces: 30,
      },
      { source_kind: 'manual', product_label: 'ตัวอย่างโชว์รูม', clay: 'ขาว', boxes: 0, loose_pieces: 15, pieces: 15 },
    ],
  });
  assert.equal(tr1.status, 201, `tr1 failed: ${JSON.stringify(tr1.body)}`);
  const tr1Conf = await api(`/shipping/transfers/${tr1.body.id}/confirm`, 'POST', { dispatched_at: bkk('14:10') });
  assert.equal(tr1Conf.status, 200, `tr1 confirm failed: ${JSON.stringify(tr1Conf.body)}`);
  assert.equal((await api(`/shipping/transfers/${tr1.body.id}/followup`, 'PATCH', {
    sales_bill_no: 'INV-6912-001', sales_bill_date: today, received_on: today, received_at: bkk('16:30'),
    receiver_name: 'ผู้รับ กทม.', mark_all_received: true,
  })).status, 200);

  // Integrity Guard #4: Mesh <-> Shipping (cannot void mesh entry of 120 when 100 already shipped!)
  const guardMeshVoid = await api(`/finishing/mesh/${meshEntryId}/void`, 'POST', { request_id: randomUUID(), reason: 'ลองยกเลิกตาข่ายที่ส่งแล้ว' });
  assert.equal(guardMeshVoid.status, 409, `Guard #4 mesh void below shipped must fail 409, got ${guardMeshVoid.status}: ${JSON.stringify(guardMeshVoid.body)}`);

  // Integrity Guard #5: Finished Stock <-> Shipping (cannot void stock movement linked to transfer!)
  const tr1Detail = (await api(`/shipping/transfers/${tr1.body.id}`)).body;
  const linkedMovId = tr1Detail.items.find((it: any) => it.source_kind === 'finished_stock').finished_stock_movement_id;
  assert.ok(linkedMovId);
  const guardStockVoid = await api(`/stock/finished/movements/${linkedMovId}/void`, 'POST', { reason: 'ลองยกเลิกเบิกที่ผูกใบโอน' });
  assert.equal(guardStockVoid.status, 409, `Guard #5 linked finished_stock void must fail 409, got ${guardStockVoid.status}: ${JSON.stringify(guardStockVoid.body)}`);

  // Shipping Transfer 2: R1 remaining 50 pcs (dispatched, still pending receive)
  const tr2 = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_at: bkk('14:30'), destination_name: 'สำนักงานใหญ่ กทม.',
    items: [{ source_kind: 'order', order_id: r1OrderId, boxes: 0, loose_pieces: 50, pieces: 50 }],
  });
  assert.equal(tr2.status, 201);
  assert.equal((await api(`/shipping/transfers/${tr2.body.id}/confirm`, 'POST', { dispatched_at: bkk('14:35') })).status, 200);

  // Shipping Transfer 3: confirm 10 pcs from R5 stock -> VOID it (must return stock & not count in Executive!)
  const tr3 = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(), transfer_at: bkk('14:40'),
    items: [{
      source_kind: 'finished_stock', product_id: r5Sku.product_id, type_id: r5Sku.type_id,
      clay: r5Sku.clay, color_id: r5Sku.color_id, color_name: r5Sku.color_name, grade: r5Sku.grade,
      boxes: 0, loose_pieces: 10, pieces: 10,
    }],
  });
  assert.equal(tr3.status, 201);
  assert.equal((await api(`/shipping/transfers/${tr3.body.id}/confirm`, 'POST', { dispatched_at: bkk('14:45') })).status, 200);
  assert.equal((await api(`/shipping/transfers/${tr3.body.id}/void`, 'POST', { reason: 'ส่งผิดรายการ' })).status, 200);

  // =========================================================================
  // EXECUTIVE OVERVIEW 8-STAGE COMPLETE RECONCILIATION
  // =========================================================================
  const execToday = (await api('/executive/overview?preset=today&refresh=1')).body;

  // 1) Exact Mass-Balance Equation across ALL 8 STAGES!
  const stageKeys = ['rawClay', 'milling', 'pressing', 'glazing', 'kiln', 'qc', 'finishedStock', 'shipping'] as const;
  for (const key of stageKeys) {
    const s = execToday.stages[key];
    assert.ok(s, `Stage ${key} must exist`);
    const calc = Math.round((s.opening + s.received - s.deducted - s.transferred) * 1000) / 1000;
    assert.equal(
      calc,
      s.closing,
      `Mass-balance mismatch on stage ${key}: ${s.opening} + ${s.received} - ${s.deducted} - ${s.transferred} = ${calc} != ${s.closing}`,
    );
  }

  // Stage 1 (Raw Clay): opening = 3300 - 200 = 3100, received = 500 (draft 250 excluded), transferred = 1200, closing = 2400
  assert.equal(execToday.stages.rawClay.opening, 3100);
  assert.equal(execToday.stages.rawClay.received, 500);
  assert.equal(execToday.stages.rawClay.transferred, 1200);
  assert.equal(execToday.stages.rawClay.closing, 2400);

  // Stage 2 (Milling): opening = 200, received = 1200 (=== Stage 1 transferred!), variance = -15 + 12 + 0 - 5 = -8, adjust = +5 => deducted = 3, transferred = 800 (draft 50 excluded), closing = 597 (100 pending + 497 ready)
  assert.equal(execToday.stages.milling.opening, 200);
  assert.equal(execToday.stages.milling.received, 1200);
  assert.equal(execToday.stages.milling.deducted, 3);
  assert.equal(execToday.stages.milling.transferred, 800);
  assert.equal(execToday.stages.milling.closing, 597);
  assert.equal(execToday.stages.milling.breakdown.pendingMillingKg, 100);
  assert.equal(execToday.stages.milling.breakdown.milledReadyKg, 497);
  assert.equal(execToday.drilldowns.milling.batches.length, 4);

  // Stage 3 (Pressing): opening = 100, received = 200+200+120+100 = 620, deducted = 10, transferred = 220(color) + 200(bisque) + 120(kiln) + 100(color) = 640, closing = 70
  assert.equal(execToday.stages.pressing.opening, 100);
  assert.equal(execToday.stages.pressing.received, 620);
  assert.equal(execToday.stages.pressing.deducted, 10);
  assert.equal(execToday.stages.pressing.transferred, 640);
  assert.equal(execToday.stages.pressing.closing, 70);
  assert.equal(execToday.stages.pressing.breakdown.toGlazing, 320);
  assert.equal(execToday.stages.pressing.breakdown.toBisque, 200);
  assert.equal(execToday.stages.pressing.breakdown.toUnglazedKiln, 120);

  // Stage 4 (Glazing): received = 320 (from pressing) + 190 (from bisque R1) = 510, deducted = 20 (R1) + 5 (R2) + 4 (R5) = 29, transferred = 180 + 185 + 96 = 461, closing = 20 (R1 unglazed!)
  assert.equal(execToday.stages.glazing.received, 510);
  assert.equal(execToday.stages.glazing.deducted, 29);
  assert.equal(execToday.stages.glazing.transferred, 461);
  assert.equal(execToday.stages.glazing.closing, 20);
  assert.equal(execToday.stages.glazing.breakdown.fromPressing, 320);
  assert.equal(execToday.stages.glazing.breakdown.fromBisque, 190);

  // Stage 5 (Kiln): received = 200 (bisque R1) + 581 (main) + 18 (repair) = 799, deducted = 10 (bisque R1 waste!), transferred = 190 (bisque good -> glazing) + 599 (final+repair -> QC) = 789, closing = 0
  assert.equal(execToday.stages.kiln.received, 799);
  assert.equal(execToday.stages.kiln.deducted, 10);
  assert.equal(execToday.stages.kiln.transferred, 789);
  assert.equal(execToday.stages.kiln.closing, 0);
  assert.equal(execToday.stages.kiln.breakdown.bisqueGood, 190);
  assert.equal(execToday.stages.kiln.breakdown.bisqueWaste, 10);
  assert.equal(execToday.stages.kiln.breakdown.fromGlazing, 461);
  assert.equal(execToday.stages.kiln.breakdown.fromBisque, 200);
  assert.equal(execToday.stages.kiln.breakdown.fromUnglazed, 120);
  assert.equal(execToday.stages.kiln.breakdown.fromRepair, 18);

  // Stage 6 (QC): received = 581 (main) + 18 (repair) = 599 (bisque R1 NOT counted!), deducted = waste(12+10+5+6+1=34) + underfired(10) + touchup(8) = 52, transferred = order(130+175+115=420) + stock(20+90+9=119) = 539, closing = 8 (touchup draft NOT confirmed!)
  assert.equal(execToday.stages.qc.received, 599);
  assert.equal(execToday.stages.qc.deducted, 52);
  assert.equal(execToday.stages.qc.transferred, 539);
  assert.equal(execToday.stages.qc.closing, 8);
  assert.equal(execToday.stages.qc.breakdown.draftPieces, 8);
  assert.equal(execToday.stages.qc.breakdown.meshCompleted, 120);
  assert.equal(execToday.stages.qc.breakdown.meshWaiting, 55);

  // Stage 7 (Finished Stock): received = 119 (from QC), deducted = 5 (adjust -5), transferred = 10 (direct out) + 30 (transfer 1; tr3 voided!) = 40, closing = 74
  assert.equal(execToday.stages.finishedStock.received, 119);
  assert.equal(execToday.stages.finishedStock.deducted, 5);
  assert.equal(execToday.stages.finishedStock.transferred, 40);
  assert.equal(execToday.stages.finishedStock.closing, 74);

  // Stage 8 (Shipping): received = readyOrder(130 + 120 meshed + 115 = 365) + fromStock(30) + manual(15) = 410, transferred = tr1(340) + tr2(50) = 390, closing = 20 (R2 meshed unshipped!)
  assert.equal(execToday.stages.shipping.received, 410);
  assert.equal(execToday.stages.shipping.transferred, 390);
  assert.equal(execToday.stages.shipping.closing, 20);
  assert.equal(execToday.stages.shipping.breakdown.fromOrderPieces, 345);
  assert.equal(execToday.stages.shipping.breakdown.fromStockPieces, 30);
  assert.equal(execToday.stages.shipping.breakdown.manualPieces, 15);
  assert.equal(execToday.stages.shipping.breakdown.directStockOutPieces, 10);
  assert.equal(execToday.stages.shipping.breakdown.transferDocs, 2);
  assert.equal(execToday.stages.shipping.breakdown.receivedDocs, 1);

  // Alerts: wasteSummary must include bisque_waste (10 / 200 = 5%), topDefects has ร้าวหลัง = 14, generalStock has 2 alerts
  const bisqueWasteAlert = execToday.alerts.wasteSummary.find((w: any) => w.stageKey === 'bisque_waste');
  assert.ok(bisqueWasteAlert, 'alerts.wasteSummary must include bisque_waste');
  assert.equal(bisqueWasteAlert.pieces, 10);
  assert.equal(bisqueWasteAlert.basePieces, 200);
  assert.equal(execToday.alerts.topDefects[0].name, 'ร้าวหลัง');
  assert.equal(execToday.alerts.topDefects[0].pieces, 14);
  assert.equal(execToday.generalStock.lowStockItems.length, 2);

  // 4 Clay Filters + Intraday Range (08:00-13:00) all satisfy 8-stage conservation
  for (const clay of ['ขาว', 'แดง', 'ศิลาแลง', 'สี']) {
    const filtered = (await api(`/executive/overview?preset=today&refresh=1&clay=${encodeURIComponent(clay)}`)).body;
    for (const key of stageKeys) {
      const s = filtered.stages[key];
      const calc = Math.round((s.opening + s.received - s.deducted - s.transferred) * 1000) / 1000;
      assert.equal(calc, s.closing, `Clay filter "${clay}" mismatch on ${key}`);
    }
    assert.equal(filtered.stages.rawClay.transferred, filtered.stages.milling.received, `Clay "${clay}" S1->S2 handoff`);
  }

  const intraday = (await api(`/executive/overview?preset=custom&from=${encodeURIComponent(bkk('08:00'))}&to=${encodeURIComponent(bkk('13:00'))}&refresh=1`)).body;
  assert.equal(intraday.meta.range.timeMode, 'intraday');
  for (const key of stageKeys) {
    const s = intraday.stages[key];
    const calc = Math.round((s.opening + s.received - s.deducted - s.transferred) * 1000) / 1000;
    assert.equal(calc, s.closing, `Intraday mismatch on ${key}`);
  }
});
