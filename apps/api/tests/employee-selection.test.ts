import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import dotenv from 'dotenv';
import { resolve } from 'node:path';

dotenv.config({ path: resolve('../../.env'), quiet: true });

test('employee selection 2-tier policy, 16-slot defaults, backend enforcement, historical retention, and 8-module record search', async (t) => {
  const { createApplication } = await import('../src/app.js');
  const { migrate } = await import('../src/database.js');
  const { EMPLOYEE_SELECTION_SLOTS, migrateEmployeeSelection } = await import('../src/employee-selection/schema.js');

  const schema = 'test_empsel_' + randomUUID().replaceAll('-', '');
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString, 'DATABASE_URL must be configured');

  const adminPool = new pg.Pool({ connectionString });
  await adminPool.query(`CREATE SCHEMA "${schema}"`);
  const pool = new pg.Pool({ connectionString, options: `-c search_path=${schema},public` });
  t.after(async () => {
    await pool.end();
    await adminPool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await adminPool.end();
  });

  // Pre-seed positions before running migrate() to verify real production-like default seeding across all 16 slots.
  await pool.query(`CREATE TABLE positions(id SERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE);`);
  await pool.query(`
    INSERT INTO positions(name) VALUES
      ('คนงาน'),
      ('ธุรการฝ่ายผลิต'),
      ('Dev'),
      ('บัญชี'),
      ('ผู้บริหาร'),
      ('STAFF')
  `);
  await migrate(pool);

  const { server } = createApplication(pool, { origins: ['http://127.0.0.1:3000'] });
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', () => resolveListen()));
  t.after(async () => {
    server.closeAllConnections?.();
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  });
  const { port } = server.address() as any;
  const origin = `http://127.0.0.1:${port}`;

  async function api(path: string, method = 'GET', body?: unknown, cookie = '') {
    const res = await fetch(`${origin}/api${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        Origin: 'http://127.0.0.1:3000',
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    const rawCookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
    return { status: res.status, body: json, cookie: rawCookie };
  }

  // Bootstrap admin user and sign in
  const setup = await api('/setup', 'POST', { username: 'admin', name: 'ผู้ดูแลระบบ', password: 'Password123!' });
  assert.equal(setup.status, 201);
  const adminLogin = await api('/login', 'POST', { username: 'admin', password: 'Password123!' });
  assert.equal(adminLogin.status, 200);
  const adminCookie = adminLogin.cookie;

  // Verify employee_selection.manage permission is auto-granted to admin and restricted for non-admin
  const meRes = await api('/me', 'GET', undefined, adminCookie);
  assert.ok(meRes.body.user.permissions.includes('employee_selection.manage'));

  const viewerRoleRes = await api('/roles', 'POST', { name: 'ดูอย่างเดียว', permissions: ['employees.read'] }, adminCookie);
  assert.equal(viewerRoleRes.status, 201);
  const viewerUserRes = await api(
    '/users',
    'POST',
    { username: 'viewer1', name: 'ผู้ดู', role_id: viewerRoleRes.body.id, password: 'Password123!' },
    adminCookie,
  );
  assert.equal(viewerUserRes.status, 201);
  const viewerLogin = await api('/login', 'POST', { username: 'viewer1', password: 'Password123!' });
  assert.equal(viewerLogin.status, 200);
  const forbiddenPolicy = await api('/employee-selection/policy', 'GET', undefined, viewerLogin.cookie);
  assert.equal(forbiddenPolicy.status, 403);

  // Lookup seeded positions
  const posRes = await api('/positions', 'GET', undefined, adminCookie);
  const posByName = new Map<string, number>(posRes.body.items.map((p: any) => [p.name, p.id]));
  const workerPos = posByName.get('คนงาน')!;
  const staffPos = posByName.get('STAFF')!;
  const devPos = posByName.get('Dev')!;
  const execPos = posByName.get('ผู้บริหาร')!;
  const accountPos = posByName.get('บัญชี')!;
  const clerkPos = posByName.get('ธุรการฝ่ายผลิต')!;

  // Create employees covering every position, inactive, and unassigned position
  const createEmp = async (code: string, firstName: string, lastName: string, positionId: number | null, active = true, department = '') => {
    const r = await api('/employees', 'POST', { code, first_name: firstName, last_name: lastName, position_id: positionId, active, department }, adminCookie);
    assert.equal(r.status, 201, `create employee ${code}: ${JSON.stringify(r.body)}`);
    return r.body.id as number;
  };

  const workerId = await createEmp('W101', 'สมชาย', 'คนปั๊ม', workerPos, true, 'ฝ่ายผลิต');
  const workerInactiveId = await createEmp('W102', 'สมปอง', 'ลาออก', workerPos, false, 'ฝ่ายผลิต');
  const staffId = await createEmp('S201', 'สุภา', 'สตาฟ', staffPos, true, 'STAFF');
  const clerkId = await createEmp('C202', 'วิไล', 'ธุรการ', clerkPos, true, 'ฝ่ายผลิต');
  const accountId = await createEmp('A203', 'กานดา', 'บัญชีลำปาง', accountPos, true, 'บัญชี');
  const devId = await createEmp('D901', 'เดฟ', 'ระบบ', devPos, true, '');
  const execId = await createEmp('E902', 'บอส', 'ผู้บริหาร', execPos, true, 'บริหาร');
  const unassignedId = await createEmp('N301', 'มาใหม่', 'ไร้ตำแหน่ง', null, true, '');

  // 1. Verify default seeded policy has 16 slots and excludes Dev & ผู้บริหาร globally
  const policyRes = await api('/employee-selection/policy', 'GET', undefined, adminCookie);
  assert.equal(policyRes.status, 200);
  assert.equal(policyRes.body.slots.length, EMPLOYEE_SELECTION_SLOTS.length);
  assert.equal(policyRes.body.slots.length, 16);
  assert.deepEqual(
    [...policyRes.body.global_excluded_position_ids].sort((a: number, b: number) => a - b),
    [devPos, execPos].sort((a, b) => a - b),
  );

  // Verify HR & User linking STILL sees and allows linking Dev & ผู้บริหาร
  const allEmpsRes = await api('/employees', 'GET', undefined, adminCookie);
  assert.ok(allEmpsRes.body.items.some((e: any) => e.id === devId));
  assert.ok(allEmpsRes.body.items.some((e: any) => e.id === execId));
  const linkDevUser = await api(
    '/users',
    'POST',
    { username: 'devuser', name: 'Dev Account', role_id: 1, employee_id: devId, password: 'Password123!' },
    adminCookie,
  );
  assert.equal(linkDevUser.status, 201);

  // 2. Verify slot lists and backend enforcement across modules
  // Raw Clay: receipt allows STAFF+ธุรการ, issue allows global (excl Dev/Exec, incl worker/staff/unassigned), adjustment allows STAFF
  const rawState = await api('/raw-clay/state', 'GET', undefined, adminCookie);
  assert.equal(rawState.status, 200);
  assert.deepEqual(rawState.body.selectableEmployees.receipt.map((e: any) => e.id).sort((a: number, b: number) => a - b), [staffId, clerkId].sort((a, b) => a - b));
  assert.ok(rawState.body.selectableEmployees.issue.some((e: any) => e.id === workerId));
  assert.ok(rawState.body.selectableEmployees.issue.some((e: any) => e.id === unassignedId));
  assert.ok(!rawState.body.selectableEmployees.issue.some((e: any) => e.id === devId || e.id === execId || e.id === workerInactiveId));
  assert.deepEqual(rawState.body.selectableEmployees.adjustment.map((e: any) => e.id), [staffId]);

  const clayTypeId = rawState.body.clay_types[0].id;
  const supRes = await api('/raw-clay/suppliers/action', 'POST', { requestId: randomUUID(), revision: rawState.body.revision, action: 'create', payload: { name: 'บ่อดินทดสอบ' } }, adminCookie);
  assert.equal(supRes.status, 200, JSON.stringify(supRes.body));
  const supplierId = supRes.body.suppliers[0].id;
  const tinyPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

  let rawRev = supRes.body.revision as number;
  // Save draft with worker on raw_clay.receipt, then confirm MUST reject worker (only STAFF/ธุรการ)
  const badDraft = await api('/raw-clay/action', 'POST', {
    requestId: randomUUID(),
    revision: rawRev,
    action: 'save',
    payload: {
      kind: 'receipt',
      data: {
        clayTypeId,
        clayColorId: null,
        supplierId,
        employeeId: workerId,
        occurredAt: '2026-12-11T09:00:00+07:00',
        billNumber: 'B-01',
        documentDate: '2026-12-11',
        tradeName: 'ดินทดสอบ',
        netKg: '1000',
        missingNote: 'ทดสอบ',
        notes: '',
      },
      images: [{ data: tinyPng, contentType: 'image/png' }],
    },
  }, adminCookie);
  assert.equal(badDraft.status, 200, JSON.stringify(badDraft.body));
  rawRev = badDraft.body.revision;
  const badRawReceipt = await api('/raw-clay/action', 'POST', {
    requestId: randomUUID(),
    revision: rawRev,
    action: 'confirm',
    payload: { id: badDraft.body.document.id },
  }, adminCookie);
  assert.equal(badRawReceipt.status, 400, JSON.stringify(badRawReceipt.body));

  // Accept STAFF on raw_clay.receipt (update draft to staffId and confirm)
  const goodDraft = await api('/raw-clay/action', 'POST', {
    requestId: randomUUID(),
    revision: rawRev,
    action: 'save',
    payload: {
      id: badDraft.body.document.id,
      kind: 'receipt',
      data: {
        clayTypeId,
        clayColorId: null,
        supplierId,
        employeeId: staffId,
        occurredAt: '2026-12-11T09:00:00+07:00',
        billNumber: 'B-01',
        documentDate: '2026-12-11',
        tradeName: 'ดินทดสอบ',
        netKg: '1000',
        missingNote: 'ทดสอบ',
        notes: '',
      },
      images: [{ data: tinyPng, contentType: 'image/png' }],
    },
  }, adminCookie);
  assert.equal(goodDraft.status, 200, JSON.stringify(goodDraft.body));
  rawRev = goodDraft.body.revision;
  const goodRawReceipt = await api('/raw-clay/action', 'POST', {
    requestId: randomUUID(),
    revision: rawRev,
    action: 'confirm',
    payload: { id: goodDraft.body.document.id },
  }, adminCookie);
  assert.equal(goodRawReceipt.status, 200, JSON.stringify(goodRawReceipt.body));
  rawRev = goodRawReceipt.body.revision;

  // Raw clay record search by employee code 'S201' must find receipt
  const rawSearchByCode = await api('/raw-clay/state?kind=receipt&search=S201', 'GET', undefined, adminCookie);
  assert.equal(rawSearchByCode.status, 200);
  assert.equal(rawSearchByCode.body.documents.length, 1);

  // Raw clay issue -> milling batch enforcement (milling.batch requires คนงาน only, rejects STAFF/Dev)
  const rawIssueDraft = await api('/raw-clay/action', 'POST', {
    requestId: randomUUID(),
    revision: rawRev,
    action: 'save',
    payload: {
      kind: 'issue',
      data: {
        clayTypeId,
        clayColorId: null,
        supplierId,
        employeeId: staffId,
        occurredAt: '2026-12-11T09:30:00+07:00',
        quantityKg: '500',
        notes: '',
      },
    },
  }, adminCookie);
  assert.equal(rawIssueDraft.status, 200, JSON.stringify(rawIssueDraft.body));
  rawRev = rawIssueDraft.body.revision;
  const rawIssue = await api('/raw-clay/action', 'POST', {
    requestId: randomUUID(),
    revision: rawRev,
    action: 'confirm',
    payload: { id: rawIssueDraft.body.document.id },
  }, adminCookie);
  assert.equal(rawIssue.status, 200, JSON.stringify(rawIssue.body));
  rawRev = rawIssue.body.revision;
  const millState = await api('/raw-clay/milling/state', 'GET', undefined, adminCookie);
  assert.deepEqual(millState.body.selectableEmployees.batch.map((e: any) => e.id), [workerId]);
  const issueId = millState.body.pendingIssues[0].issueId;

  const badMillDraft = await api('/raw-clay/milling/action', 'POST', {
    requestId: randomUUID(),
    revision: rawRev,
    action: 'save',
    payload: {
      kind: 'batch',
      data: {
        clayTypeId,
        clayColorId: null,
        sourceIssueIds: [issueId],
        outputKg: '500',
        occurredAt: '2026-12-11T10:00:00+07:00',
        employeeId: staffId,
        notes: '',
      },
    },
  }, adminCookie);
  assert.equal(badMillDraft.status, 200, JSON.stringify(badMillDraft.body));
  rawRev = badMillDraft.body.revision;
  const badMillBatch = await api('/raw-clay/milling/action', 'POST', {
    requestId: randomUUID(),
    revision: rawRev,
    action: 'confirm',
    payload: { id: badMillDraft.body.document.id },
  }, adminCookie);
  assert.equal(badMillBatch.status, 400, JSON.stringify(badMillBatch.body));

  const goodMillDraft = await api('/raw-clay/milling/action', 'POST', {
    requestId: randomUUID(),
    revision: rawRev,
    action: 'save',
    payload: {
      id: badMillDraft.body.document.id,
      kind: 'batch',
      data: {
        clayTypeId,
        clayColorId: null,
        sourceIssueIds: [issueId],
        outputKg: '500',
        occurredAt: '2026-12-11T10:00:00+07:00',
        employeeId: workerId,
        notes: '',
      },
    },
  }, adminCookie);
  assert.equal(goodMillDraft.status, 200, JSON.stringify(goodMillDraft.body));
  rawRev = goodMillDraft.body.revision;
  const goodMillBatch = await api('/raw-clay/milling/action', 'POST', {
    requestId: randomUUID(),
    revision: rawRev,
    action: 'confirm',
    payload: { id: goodMillDraft.body.document.id },
  }, adminCookie);
  assert.equal(goodMillBatch.status, 200, JSON.stringify(goodMillBatch.body));

  // Milling search by employee code W101 finds batch
  const millSearch = await api('/raw-clay/milling/state?kind=batch&search=W101', 'GET', undefined, adminCookie);
  assert.equal(millSearch.body.documents.length, 1);

  // 3. Pressing, Glazing & Stock enforcement + search
  const pressWorkers = await api('/pressing/workers', 'GET', undefined, adminCookie);
  assert.deepEqual(pressWorkers.body.items.map((w: any) => w.id), [workerId]);
  assert.equal(pressWorkers.body.rule.mode, 'allow_positions');

  const glazeWorkers = await api('/finishing/workers', 'GET', undefined, adminCookie);
  assert.deepEqual(glazeWorkers.body.items.map((w: any) => w.id), [workerId]);

  const kilnState = await api('/kiln/state?view=active', 'GET', undefined, adminCookie);
  assert.deepEqual(kilnState.body.qcWorkers.map((w: any) => w.id), [workerId]);
  assert.equal(kilnState.body.qcWorkerRule.mode, 'allow_positions');

  // General Stock: requester allows global (worker + staff), handler allows STAFF only; rejects inactive & Dev
  const stockState = await api('/stock/state', 'GET', undefined, adminCookie);
  assert.ok(stockState.body.selectableEmployees.generalRequester.some((e: any) => e.id === workerId));
  assert.ok(!stockState.body.selectableEmployees.generalRequester.some((e: any) => e.id === devId || e.id === execId));
  assert.deepEqual(stockState.body.selectableEmployees.generalHandler.map((e: any) => e.id), [staffId]);
  assert.deepEqual(stockState.body.selectableEmployees.finishedHandler.map((e: any) => e.id), [staffId]);

  const catRes = await api('/stock/categories', 'POST', { code: 'EQ', name: 'อุปกรณ์' }, adminCookie);
  const itemRes = await api('/stock/items', 'POST', { category_id: catRes.body.id, name: 'ถุงมือผ้า', unit: 'คู่', opening_quantity: 50 }, adminCookie);

  // Reject worker on general stock 'in' (handler = STAFF only)
  const badStockIn = await api('/stock/movements', 'POST', { item_id: itemRes.body.id, movement_type: 'in', quantity: 5, employee_id: workerId }, adminCookie);
  assert.equal(badStockIn.status, 400);
  // Reject inactive worker on general stock 'out' (previously unguarded!)
  const badInactiveStockOut = await api('/stock/movements', 'POST', { item_id: itemRes.body.id, movement_type: 'out', quantity: 2, employee_id: workerInactiveId }, adminCookie);
  assert.equal(badInactiveStockOut.status, 400);
  // Accept active worker on general stock 'out'
  const goodStockOut = await api('/stock/movements', 'POST', { item_id: itemRes.body.id, movement_type: 'out', quantity: 2, employee_id: workerId }, adminCookie);
  assert.equal(goodStockOut.status, 201);

  // General stock history search by employee code 'W101'
  const stockHistSearch = await api('/stock/movements?scope=general&q=W101', 'GET', undefined, adminCookie);
  assert.equal(stockHistSearch.status, 200);
  assert.equal(stockHistSearch.body.items.length, 1);

  // Finished stock: reject worker, accept STAFF, search by employee name/code
  const tileTypeRes = await api('/pressing/types', 'POST', { width: 10, length: 10, clay: 'ขาว', name: 'ทดสอบ', pieces_per_rack: 20, rest_days: 1, destination: 'color' }, adminCookie);
  const badFinMove = await api('/stock/finished/movements', 'POST', {
    movement_type: 'opening',
    type_id: tileTypeRes.body.id,
    clay: 'ขาว',
    grade: 'A+',
    pieces: 100,
    employee_id: workerId,
  }, adminCookie);
  assert.equal(badFinMove.status, 400);
  const goodFinMove = await api('/stock/finished/movements', 'POST', {
    movement_type: 'opening',
    type_id: tileTypeRes.body.id,
    clay: 'ขาว',
    grade: 'A+',
    pieces: 100,
    employee_id: staffId,
  }, adminCookie);
  assert.equal(goodFinMove.status, 201);
  // Verify finished stock record search (BUG FIXED: previously ignored employee name/code!)
  const finHistSearch = await api('/stock/movements?scope=finished&q=S201', 'GET', undefined, adminCookie);
  assert.equal(finHistSearch.status, 200);
  assert.equal(finHistSearch.body.items.length, 1);

  // 4. Shipping 4-slot enforcement + confirmTransfer cross-slot compatibility + search by signatory + historical retention
  const shipOverview = await api('/shipping/overview', 'GET', undefined, adminCookie);
  assert.deepEqual(shipOverview.body.selectableEmployees.requester.map((e: any) => e.id), [staffId]);
  assert.deepEqual(shipOverview.body.selectableEmployees.approver.map((e: any) => e.id), [staffId]);
  assert.deepEqual(
    shipOverview.body.selectableEmployees.lampang_account.map((e: any) => e.id).sort((a: number, b: number) => a - b),
    [staffId, accountId].sort((a, b) => a - b),
  );
  assert.ok(shipOverview.body.selectableEmployees.sender.some((e: any) => e.id === workerId));
  assert.ok(!shipOverview.body.selectableEmployees.sender.some((e: any) => e.id === devId || e.id === execId));

  // Reject worker on shipping.requester (STAFF only) and reject inactive worker on shipping.sender
  const badShipReq = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(),
    transfer_at: '2026-12-11T10:00:00+07:00',
    requester_employee_id: workerId,
    items: [{ source_kind: 'manual', product_label: 'TEST', boxes: 0, loose_pieces: 5, pieces: 5 }],
  }, adminCookie);
  assert.equal(badShipReq.status, 400);

  const badShipInactiveSender = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(),
    transfer_at: '2026-12-11T10:00:00+07:00',
    sender_employee_id: workerInactiveId,
    items: [{ source_kind: 'manual', product_label: 'TEST', boxes: 0, loose_pieces: 5, pieces: 5 }],
  }, adminCookie);
  assert.equal(badShipInactiveSender.status, 400);

  // Create valid transfer with STAFF requester, บัญชี lampang_account, คนงาน sender, and finished_stock item
  const goodShip = await api('/shipping/transfers', 'POST', {
    request_id: randomUUID(),
    transfer_at: '2026-12-11T10:00:00+07:00',
    requester_employee_id: staffId,
    lampang_account_employee_id: accountId,
    sender_employee_id: workerId,
    items: [
      {
        source_kind: 'finished_stock',
        type_id: tileTypeRes.body.id,
        clay: 'ขาว',
        grade: 'A+',
        product_label: 'ทดสอบ',
        boxes: 0,
        loose_pieces: 10,
        pieces: 10,
      },
    ],
  }, adminCookie);
  assert.equal(goodShip.status, 201);

  // Search shipping transfers by signatory code/name ('A203' = กานดา บัญชีลำปาง)
  const shipSearch = await api('/shipping/transfers?q=A203', 'GET', undefined, adminCookie);
  assert.equal(shipSearch.status, 200);
  assert.equal(shipSearch.body.items.length, 1);

  // Confirm transfer succeeds even though sender is คนงาน while stock.finished.handler is STAFF-only!
  const confirmShip = await api(`/shipping/transfers/${goodShip.body.id}/confirm`, 'POST', {
    dispatched_at: '2026-12-11T10:30:00+07:00',
  }, adminCookie);
  assert.equal(confirmShip.status, 200);

  // 5. Update policy via PUT /employee-selection/policy (including override & idempotency across re-migrate) + audit log + historical record preservation
  const updatedSlots = policyRes.body.slots.map((s: any) =>
    s.slot_key === 'shipping.approver'
      ? { slot_key: s.slot_key, mode: 'allow_positions', allowed_position_ids: [staffPos, execPos] }
      : { slot_key: s.slot_key, mode: s.mode, allowed_position_ids: s.allowed_position_ids },
  );
  const putRes = await api('/employee-selection/policy', 'PUT', {
    global_excluded_position_ids: [devPos], // intentionally remove ผู้บริหาร from global exclusion
    slots: updatedSlots,
  }, adminCookie);
  assert.equal(putRes.status, 200);
  assert.deepEqual(putRes.body.global_excluded_position_ids, [devPos]);

  // Re-running migrateEmployeeSelection must NOT overwrite admin's customized policy!
  await migrateEmployeeSelection(pool);
  const afterRemigrate = await api('/employee-selection/policy', 'GET', undefined, adminCookie);
  assert.deepEqual(afterRemigrate.body.global_excluded_position_ids, [devPos]);

  // Verify audit entry recorded
  const auditRes = await api('/audit?q=%E0%B8%99%E0%B9%82%E0%B8%A2%E0%B8%9A%E0%B8%B2%E0%B8%A2', 'GET', undefined, adminCookie);
  assert.ok(auditRes.body.items.some((a: any) => a.action === 'แก้ไขนโยบายเลือกพนักงาน'));

  // Historical preservation: deactivate staffId after they were recorded on raw receipt, verify record search STILL finds them!
  await api(`/employees/${staffId}`, 'PUT', {
    code: 'S201',
    first_name: 'สุภา',
    last_name: 'สตาฟ',
    position_id: staffPos,
    department: 'STAFF',
    active: false,
  }, adminCookie);
  const histRawSearch = await api('/raw-clay/state?kind=receipt&search=%E0%B8%AA%E0%B8%B8%E0%B8%A0%E0%B8%B2', 'GET', undefined, adminCookie);
  assert.equal(histRawSearch.body.documents.length, 1);
});
