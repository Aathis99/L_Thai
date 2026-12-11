import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import {
  calculateMilledLedger,
  validateMillingData,
  type MillingDocument,
} from '../src/raw-clay/milling-model.js';
import { createTestSupplier } from './raw-clay-test-helpers.js';
import { tileFixture } from './tile-test-helpers.js';

const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('milling-model validates 24h dates, variance, and Q21 physical count ledger', () => {
  assert.throws(
    () =>
      validateMillingData(
        'issue',
        { clayTypeId: 1, employeeId: 1, occurredAt: '2026-02-31T10:00:00+07:00', quantityKg: '100' },
        true,
      ),
    /เวลาไทย/,
  );

  const docs: MillingDocument[] = [
    {
      id: 1,
      number: 'MB-2569-000001',
      kind: 'batch',
      status: 'confirmed',
      version: 1,
      sequence: 1,
      data: {
        clayTypeId: 1,
        clayColorId: null,
        employeeId: 1,
        occurredAt: '2026-12-10T09:00:00+07:00',
        sourceIssueIds: [10],
        inputKg: '500.000',
        outputKg: '480.000',
        varianceKg: '-20.000',
        varianceReason: 'กากตะกอนทิ้ง',
      },
      createdAt: '2026-12-10T09:00:00Z',
      updatedAt: '2026-12-10T09:00:00Z',
      actor: 'admin',
    },
    {
      id: 2,
      number: 'MI-2569-000002',
      kind: 'issue',
      status: 'confirmed',
      version: 1,
      sequence: 2,
      data: {
        clayTypeId: 1,
        clayColorId: null,
        employeeId: 1,
        occurredAt: '2026-12-10T10:00:00+07:00',
        quantityKg: '200.000',
      },
      createdAt: '2026-12-10T10:00:00Z',
      updatedAt: '2026-12-10T10:00:00Z',
      actor: 'admin',
    },
    {
      id: 3,
      number: 'MA-2569-000003',
      kind: 'adjustment',
      status: 'confirmed',
      version: 1,
      sequence: 3,
      data: {
        clayTypeId: 1,
        clayColorId: null,
        employeeId: 1,
        occurredAt: '2026-12-10T11:00:00+07:00',
        countedKg: '300.000',
        reason: 'ตรวจนับจริงหลังเติมเศษดินคืน',
      },
      createdAt: '2026-12-10T11:00:00Z',
      updatedAt: '2026-12-10T11:00:00Z',
      actor: 'admin',
    },
  ];

  const ledger = calculateMilledLedger(docs);
  assert.equal(ledger.stock.length, 1);
  assert.equal(ledger.stock[0].milledKg, '480.000');
  assert.equal(ledger.stock[0].varianceNetKg, '-20.000');
  assert.equal(ledger.stock[0].issuedKg, '200.000');
  assert.equal(ledger.stock[0].adjustmentKg, '20.000');
  assert.equal(ledger.stock[0].balanceKg, '300.000');

  // Q21 check: editing earlier batch output to 500 still keeps countedKg = 300 with adjustment = 0
  const edited = docs.map((d) =>
    d.id === 1 ? { ...d, data: { ...d.data, outputKg: '500.000', varianceKg: '0.000' } } : d,
  );
  const replayed = calculateMilledLedger(edited);
  assert.equal(replayed.stock[0].balanceKg, '300.000');
  assert.equal(replayed.stock[0].adjustmentKg, '0.000');

  // Negative balance must reject with 409
  assert.throws(
    () =>
      calculateMilledLedger([
        docs[0],
        { ...docs[1], data: { ...docs[1].data, quantityKg: '481.000' } },
      ]),
    { status: 409 },
  );
});

test('end-to-end 2-step milling, pooled stock, integrity guard, and executive Stage 2 mass balance', async (t) => {
  const f = await tileFixture(t);
  if (!f) return;

  const empRes = await f.call('/employees', 'POST', {
    code: 'M-001',
    first_name: 'สมชาย',
    last_name: 'โม่ดิน',
    department: 'ฝ่ายผลิต',
    active: true,
  });
  assert.equal(empRes.status, 201, JSON.stringify(empRes.body));

  const init = await f.call('/raw-clay/state');
  assert.equal(init.status, 200);
  const whiteType = init.body.clay_types.find((c: { code: string }) => c.code === 'WHITE');
  const employee = init.body.employees[0];
  assert.ok(whiteType && employee);

  let rev: number = init.body.revision;
  const supA = await createTestSupplier(f, rev, 'บ่อดินลำปาง');
  rev = supA.revision;
  const supB = await createTestSupplier(f, rev, 'เหมืองสระบุรี');
  rev = supB.revision;

  const postRaw = async (action: string, payload: Record<string, unknown>) => {
    const res = await f.call('/raw-clay/action', 'POST', {
      requestId: randomUUID(),
      revision: rev,
      action,
      payload,
    });
    if (res.status === 200) rev = res.body.revision;
    return res;
  };
  const postMilling = async (
    action: string,
    payload: Record<string, unknown>,
    requestId = randomUUID(),
  ) => {
    const res = await f.call('/raw-clay/milling/action', 'POST', {
      requestId,
      revision: rev,
      action,
      payload,
    });
    if (res.status === 200) rev = res.body.revision;
    return res;
  };

  // 1. Receive raw clay from two suppliers (Supplier A: 1000 kg, Supplier B: 600 kg)
  const rcASave = await postRaw('save', {
    kind: 'receipt',
    data: {
      clayTypeId: whiteType.id,
      supplierId: supA.id,
      employeeId: employee.id,
      billNumber: 'MILL-A-1',
      documentDate: '2026-12-10',
      tradeName: 'WHITE-A',
      netKg: '1000',
      occurredAt: '2026-12-10T08:00:00+07:00',
      missingNote: 'ทดสอบโม่',
    },
    images: [{ data: PNG_1X1, contentType: 'image/png' }],
  });
  assert.equal(rcASave.status, 200);
  assert.equal((await postRaw('confirm', { id: rcASave.body.document.id })).status, 200);

  const rcBSave = await postRaw('save', {
    kind: 'receipt',
    data: {
      clayTypeId: whiteType.id,
      supplierId: supB.id,
      employeeId: employee.id,
      billNumber: 'MILL-B-1',
      documentDate: '2026-12-10',
      tradeName: 'WHITE-B',
      netKg: '600',
      occurredAt: '2026-12-10T08:15:00+07:00',
      missingNote: 'ทดสอบโม่',
    },
    images: [{ data: PNG_1X1, contentType: 'image/png' }],
  });
  assert.equal(rcBSave.status, 200);
  assert.equal((await postRaw('confirm', { id: rcBSave.body.document.id })).status, 200);

  // 2. Issue raw clay to mill from both suppliers (A: 300 kg, B: 200 kg) + 1 more pending issue (A: 100 kg)
  const iss1 = await postRaw('save', {
    kind: 'issue',
    data: {
      clayTypeId: whiteType.id,
      supplierId: supA.id,
      employeeId: employee.id,
      quantityKg: '300',
      occurredAt: '2026-12-10T09:00:00+07:00',
      notes: 'เบิกกอง A เข้าโม่',
    },
  });
  assert.equal((await postRaw('confirm', { id: iss1.body.document.id })).status, 200);

  const iss2 = await postRaw('save', {
    kind: 'issue',
    data: {
      clayTypeId: whiteType.id,
      supplierId: supB.id,
      employeeId: employee.id,
      quantityKg: '200',
      occurredAt: '2026-12-10T09:10:00+07:00',
      notes: 'เบิกกอง B เข้าโม่',
    },
  });
  assert.equal((await postRaw('confirm', { id: iss2.body.document.id })).status, 200);

  const iss3 = await postRaw('save', {
    kind: 'issue',
    data: {
      clayTypeId: whiteType.id,
      supplierId: supA.id,
      employeeId: employee.id,
      quantityKg: '100',
      occurredAt: '2026-12-10T09:30:00+07:00',
      notes: 'รอโม่รอบบ่าย',
    },
  });
  assert.equal((await postRaw('confirm', { id: iss3.body.document.id })).status, 200);

  // 3. Pending queue should list all 3 confirmed issues
  const mStateBefore = await f.call('/raw-clay/milling/state');
  assert.equal(mStateBefore.status, 200);
  assert.equal(mStateBefore.body.pendingIssues.length, 3);

  // 4. Reject batch with variance when varianceReason is missing
  const missingReason = await postMilling('confirm', {
    kind: 'batch',
    data: {
      sourceIssueIds: [iss1.body.document.id, iss2.body.document.id],
      employeeId: employee.id,
      occurredAt: '2026-12-10T10:30:00+07:00',
      outputKg: '485',
      varianceReason: '',
    },
  });
  assert.equal(missingReason.status, 400);

  // 5. Reject batch completed before source issue timestamp
  const earlyTime = await postMilling('confirm', {
    kind: 'batch',
    data: {
      sourceIssueIds: [iss1.body.document.id, iss2.body.document.id],
      employeeId: employee.id,
      occurredAt: '2026-12-10T09:05:00+07:00',
      outputKg: '500',
    },
  });
  assert.equal(earlyTime.status, 400);

  // 6. Confirm combined batch from Supplier A + Supplier B (500 kg -> 520 kg, +20 kg water added)
  const batchReqId = randomUUID();
  const batchRes = await postMilling(
    'confirm',
    {
      kind: 'batch',
      data: {
        sourceIssueIds: [iss1.body.document.id, iss2.body.document.id],
        employeeId: employee.id,
        occurredAt: '2026-12-10T10:30:00+07:00',
        outputKg: '520',
        varianceReason: 'เติมน้ำผสมดินโม่',
        notes: 'รวม 2 ผู้ขายลงหม้อเดียวกัน',
      },
    },
    batchReqId,
  );
  assert.equal(batchRes.status, 200, JSON.stringify(batchRes.body));
  assert.equal(batchRes.body.document.data.inputKg, '500.000');
  assert.equal(batchRes.body.document.data.outputKg, '520.000');
  assert.equal(batchRes.body.document.data.varianceKg, '20.000');
  assert.equal(batchRes.body.document.data.sources.length, 2);

  // 7. Integrity Guard (Q8/Q9): cannot cancel or edit linked raw-clay issue!
  const blockedCancel = await postRaw('cancel', {
    id: iss1.body.document.id,
    reason: 'ลองยกเลิกใบที่โม่แล้ว',
  });
  assert.equal(blockedCancel.status, 409);
  assert.match(blockedCancel.body.error, /MB-/);

  const blockedCorrect = await postRaw('correct', {
    id: iss1.body.document.id,
    data: {
      clayTypeId: whiteType.id,
      supplierId: supA.id,
      employeeId: employee.id,
      quantityKg: '250',
      occurredAt: '2026-12-10T09:00:00+07:00',
    },
    reason: 'ลองแก้จำนวนใบที่โม่แล้ว',
  });
  assert.equal(blockedCorrect.status, 409);

  // 8. Issue milled clay to pressing (300 kg from pooled 520 kg -> 220 kg left)
  const milledIssue = await postMilling('confirm', {
    kind: 'issue',
    data: {
      clayTypeId: whiteType.id,
      employeeId: employee.id,
      occurredAt: '2026-12-10T11:15:00+07:00',
      quantityKg: '300',
      notes: 'เบิกดินขาวโม่แล้วไปปั๊ม',
    },
  });
  assert.equal(milledIssue.status, 200, JSON.stringify(milledIssue.body));

  // Over-issuing beyond 220 kg must fail 409
  const overIssue = await postMilling('confirm', {
    kind: 'issue',
    data: {
      clayTypeId: whiteType.id,
      employeeId: employee.id,
      occurredAt: '2026-12-10T11:30:00+07:00',
      quantityKg: '250',
    },
  });
  assert.equal(overIssue.status, 409);

  // 9. Verify pooled stock & pending queue (only iss3 = 100 kg remains pending)
  const mStateAfter = await f.call('/raw-clay/milling/state');
  assert.equal(mStateAfter.status, 200);
  assert.equal(mStateAfter.body.pendingIssues.length, 1);
  assert.equal(mStateAfter.body.pendingIssues[0].issueId, iss3.body.document.id);
  assert.equal(mStateAfter.body.stock.length, 1);
  assert.equal(mStateAfter.body.stock[0].balanceKg, '220.000');

  // 10. Verify raw-clay state attaches millingLink on issue docs
  const rawState = await f.call('/raw-clay/state?kind=issue');
  assert.equal(rawState.status, 200);
  const iss1Row = rawState.body.documents.find((d: { id: number }) => d.id === iss1.body.document.id);
  const iss3Row = rawState.body.documents.find((d: { id: number }) => d.id === iss3.body.document.id);
  assert.equal(iss1Row.millingLink.batchNumber, batchRes.body.document.number);
  assert.equal(iss3Row.millingLink, null);

  // 11. Verify Executive Overview Stage 2 mass balance & boundary with Stage 1!
  const execRes = await f.call(
    '/executive/overview?preset=custom&from=2026-12-10T00%3A00%3A00%2B07%3A00&to=2026-12-10T23%3A59%3A59.999%2B07%3A00&clay=all&refresh=1',
  );
  assert.equal(execRes.status, 200, JSON.stringify(execRes.body));
  const s1 = execRes.body.stages.rawClay;
  const s2 = execRes.body.stages.milling;

  // Exact boundary: Stage 1 transferred (600) === Stage 2 received (600)
  assert.equal(s1.transferred, 600);
  assert.equal(s2.received, 600);
  // Positive variance (+20 kg water) => deducted = -20
  assert.equal(s2.deducted, -20);
  assert.equal(s2.transferred, 300);
  // Closing = 0 + 600 - (-20) - 300 = 320 (100 pending + 220 ready)
  assert.equal(s2.closing, 320);
  assert.equal(s2.opening + s2.received - s2.deducted - s2.transferred, s2.closing);
  assert.equal(s2.breakdown.pendingMillingKg, 100);
  assert.equal(s2.breakdown.milledReadyKg, 220);
  assert.equal(s2.breakdown.varianceNetKg, 20);
  assert.equal(s2.breakdown.batchDocs, 1);
  assert.equal(s2.breakdown.pendingIssueDocs, 1);
  assert.equal(execRes.body.drilldowns.milling.batches.length, 1);
  assert.equal(execRes.body.drilldowns.milling.batches[0].varianceReason, 'เติมน้ำผสมดินโม่');
  assert.equal(execRes.body.drilldowns.milling.batches[0].sourceSuppliers.length, 2);
});
