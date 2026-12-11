import { createHash } from 'node:crypto';
import { all, audit, one, type Db } from '../database.js';
import { listSelectableEmployeesBySlots, validateEmployeeForSlot } from '../employee-selection/service.js';
import { fail, text } from '../auth.js';
import { formatKg, kg } from './model.js';
import {
  calculateMilledLedger,
  computePendingRawIssues,
  milledPileKey,
  validateMillingData,
  type MillingData,
  type MillingDocument,
  type MillingKind,
  type MillingMovement,
  type MillingSourceSnapshot,
  type MillingStock,
} from './milling-model.js';
import { readLedger } from './supplier-ledger.js';

export interface MillingIssueLink {
  batchId: number;
  batchNumber: string;
  batchStatus: 'draft' | 'confirmed';
}

export async function readMillingDocuments(db: Db): Promise<MillingDocument[]> {
  const rows = await all(db, 'SELECT document FROM milling_documents ORDER BY id');
  return rows.map((r) => r.document as MillingDocument);
}

export async function findActiveMillingBatchForRawIssue(
  db: Db,
  rawIssueId: number,
): Promise<MillingIssueLink | null> {
  const row = await one(
    db,
    `SELECT s.milling_doc_id AS batch_id, d.document->>'number' AS batch_number, s.status AS batch_status
     FROM milling_batch_sources s
     JOIN milling_documents d ON d.id = s.milling_doc_id
     WHERE s.raw_issue_doc_id = $1 AND s.status <> 'cancelled'
     LIMIT 1`,
    [rawIssueId],
  );
  if (!row) return null;
  return {
    batchId: Number(row.batch_id),
    batchNumber: String(row.batch_number || `MB-#${row.batch_id}`),
    batchStatus: row.batch_status === 'confirmed' ? 'confirmed' : 'draft',
  };
}

export async function findActiveMillingLinksByRawIssueIds(
  db: Db,
  rawIssueIds: number[],
): Promise<Map<number, MillingIssueLink>> {
  const map = new Map<number, MillingIssueLink>();
  if (!rawIssueIds.length) return map;
  const rows = await all(
    db,
    `SELECT s.raw_issue_doc_id, s.milling_doc_id AS batch_id, d.document->>'number' AS batch_number, s.status AS batch_status
     FROM milling_batch_sources s
     JOIN milling_documents d ON d.id = s.milling_doc_id
     WHERE s.raw_issue_doc_id = ANY($1) AND s.status <> 'cancelled'`,
    [rawIssueIds],
  );
  for (const r of rows) {
    map.set(Number(r.raw_issue_doc_id), {
      batchId: Number(r.batch_id),
      batchNumber: String(r.batch_number || `MB-#${r.batch_id}`),
      batchStatus: r.batch_status === 'confirmed' ? 'confirmed' : 'draft',
    });
  }
  return map;
}

export async function millingState(db: Db, q: Record<string, any>) {
  const [rawSnapshot, millingDocs, clay_types, clay_colors, employees, selectable] = await Promise.all([
    readLedger(db),
    readMillingDocuments(db),
    all(db, 'SELECT id,code,name,active FROM clay_types ORDER BY id'),
    all(db, 'SELECT id,code,name,active FROM clay_colors ORDER BY id'),
    all(
      db,
      `SELECT e.id,e.code,concat_ws(' ',nullif(e.prefix,''),e.first_name,nullif(e.last_name,'')) name,e.department,coalesce(p.name,'') position_name,e.active
       FROM employees e LEFT JOIN positions p ON p.id=e.position_id WHERE e.archived=0 ORDER BY e.code`,
    ),
    listSelectableEmployeesBySlots(db, ['milling.batch', 'milling.issue', 'milling.adjustment']),
  ]);

  const page = Math.max(1, Math.trunc(Number(q.page) || 1));
  const pageSize = Math.min(100, Math.max(1, Math.trunc(Number(q.pageSize) || 25)));
  for (const field of ['from', 'to']) {
    if (q[field] && !/^\d{4}-\d{2}-\d{2}$/.test(q[field])) fail('ช่วงวันที่ไม่ถูกต้อง');
  }
  const search = String(q.search || '').trim().toLowerCase();
  const clayTypeId = q.clayTypeId ? Number(q.clayTypeId) : 0;
  if (q.clayTypeId && (!Number.isSafeInteger(clayTypeId) || clayTypeId <= 0)) {
    fail('รหัสประเภทดินไม่ถูกต้อง');
  }

  const supplierMap = new Map<number, string>(rawSnapshot.suppliers.map((s) => [s.id, s.name]));
  const clayTypeMap = new Map<number, string>(clay_types.map((c) => [Number(c.id), String(c.name)]));
  const clayColorMap = new Map<number, string>(clay_colors.map((c) => [Number(c.id), String(c.name)]));
  const employeeMap = new Map<number, string>(employees.map((e) => [Number(e.id), String(e.name)]));

  const pendingIssues = computePendingRawIssues(rawSnapshot.documents, millingDocs, {
    suppliers: supplierMap,
    clayTypes: clayTypeMap,
    clayColors: clayColorMap,
    employees: employeeMap,
  }).filter((item) => (!clayTypeId || item.clayTypeId === clayTypeId));

  const allEmployeeSearchRows = search
    ? await all(db, `SELECT id,code,concat_ws(' ',nullif(prefix,''),first_name,nullif(last_name,'')) AS name FROM employees`)
    : [];
  const empSearchById = new Map<number, string>(
    allEmployeeSearchRows.map((e: any) => [Number(e.id), `${String(e.code || '')} ${String(e.name || '')}`.toLowerCase()]),
  );

  const filtered = millingDocs
    .filter(
      (d) =>
        (!q.kind || d.kind === q.kind) &&
        (!q.status || d.status === q.status) &&
        (!clayTypeId || Number(d.data.clayTypeId) === clayTypeId) &&
        (!search ||
          d.number.toLowerCase().includes(search) ||
          JSON.stringify(d.data).toLowerCase().includes(search) ||
          (d.data.employeeId != null && (empSearchById.get(Number(d.data.employeeId)) ?? '').includes(search))) &&
        (!q.from || String(d.data.occurredAt || '').slice(0, 10) >= q.from) &&
        (!q.to || String(d.data.occurredAt || '').slice(0, 10) <= q.to),
    )
    .reverse();

  let draftCount = 0;
  let confirmedCount = 0;
  let cancelledCount = 0;
  for (const d of filtered) {
    if (d.status === 'draft') draftCount++;
    else if (d.status === 'confirmed') confirmedCount++;
    else cancelledCount++;
  }

  const stockFilter = (s: MillingStock) => !clayTypeId || s.clayTypeId === clayTypeId;
  const fullStock = calculateMilledLedger(millingDocs).stock.filter(stockFilter);
  const periodSummary =
    !q.from && !q.to
      ? fullStock
      : calculateMilledLedger(millingDocs, q.from, q.to).stock.filter(stockFilter);

  return {
    revision: rawSnapshot.revision,
    stock: fullStock,
    summary: periodSummary,
    pendingIssues,
    documents: filtered.slice((page - 1) * pageSize, page * pageSize),
    total: filtered.length,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
    counts: {
      total: filtered.length,
      draft: draftCount,
      confirmed: confirmedCount,
      cancelled: cancelledCount,
    },
    clay_types,
    clay_colors,
    employees,
    selectableEmployees: {
      batch: selectable.bySlot['milling.batch'],
      issue: selectable.bySlot['milling.issue'],
      adjustment: selectable.bySlot['milling.adjustment'],
    },
    slotRules: {
      batch: selectable.rules['milling.batch'],
      issue: selectable.rules['milling.issue'],
      adjustment: selectable.rules['milling.adjustment'],
    },
  };
}

export async function millingDetail(db: Db, id: number) {
  const [stateRow, millingDocs] = await Promise.all([
    one(db, 'SELECT revision FROM raw_clay_state WHERE id = 1'),
    readMillingDocuments(db),
  ]);
  const doc = millingDocs.find((d) => d.id === id);
  if (!doc) fail('ไม่พบเอกสารงานโม่ดิน', 404);
  const history = await all(
    db,
    'SELECT version,document,actor,at,reason,movements FROM milling_revisions WHERE document_id=$1 ORDER BY version',
    [id],
  );
  const createdBy = doc.createdBy ?? history[0]?.actor ?? doc.actor;
  const changes = await all(
    db,
    `SELECT document_id,version,actor,at,reason,
      (SELECT jsonb_agg(value) FROM jsonb_array_elements(movements) WHERE value->>'documentId'=$2) AS relevant
     FROM milling_revisions WHERE movements @> $1::jsonb ORDER BY id`,
    [JSON.stringify([{ documentId: id }]), String(id)],
  );

  type Cause = {
    sourceDocumentId: number;
    version: number;
    actor: string;
    at: Date;
    reason: string;
  };
  const movementHistory: (Cause & { movement: MillingMovement })[] = [];
  let previous = new Map<string, string>();
  for (const h of changes) {
    const current = new Map<string, string>();
    for (const m of (h.relevant ?? []) as MillingMovement[]) {
      const k = milledPileKey(m);
      const sig = JSON.stringify([m.clayTypeId, m.clayColorId, m.beforeKg, m.deltaKg, m.afterKg]);
      current.set(k, sig);
      if (previous.get(k) !== sig) {
        movementHistory.push({
          sourceDocumentId: h.document_id,
          version: h.version,
          actor: h.actor,
          at: h.at,
          reason: h.reason,
          movement: m,
        });
      }
    }
    previous = current;
  }

  const currentMovements = calculateMilledLedger(millingDocs).movements.filter(
    (m) => m.documentId === id,
  );

  return {
    revision: Number(stateRow?.revision ?? 0),
    document: { ...doc, createdBy },
    history: history.map((h) => ({
      ...h,
      document: { ...h.document, createdBy },
      movements: h.movements as MillingMovement[],
    })),
    currentMovement: currentMovements.length === 1 ? currentMovements[0] : null,
    currentMovements,
    movementHistory,
  };
}

async function prepareMillingDocumentData(
  db: Db,
  mode: string,
  kind: MillingKind,
  old: MillingDocument | undefined,
  proposed: Record<string, any> | undefined,
  allMillingDocs: MillingDocument[],
): Promise<MillingData> {
  if (mode === 'cancel') return { ...old!.data };
  const rawInput = { ...(proposed ?? old?.data ?? {}) };
  if (kind === 'adjustment') {
    rawInput.occurredAt =
      old?.status === 'confirmed'
        ? old.data.occurredAt
        : new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }).replace(' ', 'T').slice(0, 16) +
          ':00+07:00';
  }
  const confirmingOrCorrecting = mode === 'confirm' || mode === 'correct';
  const data = validateMillingData(kind, rawInput, confirmingOrCorrecting);

  if (kind === 'batch') {
    const sourceIds = data.sourceIssueIds ?? [];
    if (sourceIds.length > 0) {
      // Sequential awaits on transactional PoolClient (avoids pg@9 concurrent client.query deprecation)
      const rawSnapshot = await readLedger(db);
      const employees = await all(
        db,
        `SELECT id,concat_ws(' ',nullif(prefix,''),first_name,nullif(last_name,'')) name FROM employees`,
      );
      const suppliers = await all(db, 'SELECT id,name FROM raw_clay_suppliers');
      const rawById = new Map(rawSnapshot.documents.map((d) => [d.id, d]));
      const empById = new Map(employees.map((e) => [Number(e.id), String(e.name)]));
      const supById = new Map(suppliers.map((s) => [Number(s.id), String(s.name)]));

      // Check another non-cancelled batch has not claimed any sourceIssueId
      const claimedByOther = new Map<number, string>();
      for (const mDoc of allMillingDocs) {
        if (mDoc.kind !== 'batch' || mDoc.status === 'cancelled' || mDoc.id === old?.id) continue;
        for (const sid of mDoc.data.sourceIssueIds ?? []) {
          claimedByOther.set(Number(sid), mDoc.number);
        }
      }

      const snapshots: MillingSourceSnapshot[] = [];
      let totalInputG = 0;
      let expectedClayTypeId: number | null = null;
      let expectedClayColorId: number | null = null;
      let latestIssuedMs = -Infinity;

      for (const issueId of sourceIds) {
        const otherBatch = claimedByOther.get(issueId);
        if (otherBatch) {
          fail(`ใบเบิกเข้าโม่ #${issueId} ถูกผูกในรายการผลโม่ ${otherBatch} แล้ว`, 409);
        }
        const src = rawById.get(issueId);
        if (!src || src.kind !== 'issue' || src.status !== 'confirmed') {
          fail(`ใบเบิกเข้าโม่ #${issueId} ไม่อยู่ในสถานะยืนยันแล้ว`, 409);
        }
        const cTypeId = Number(src.data.clayTypeId);
        const cColorId = src.data.clayColorId ? Number(src.data.clayColorId) : null;
        if (expectedClayTypeId === null) {
          expectedClayTypeId = cTypeId;
          expectedClayColorId = cColorId;
        } else if (expectedClayTypeId !== cTypeId || expectedClayColorId !== cColorId) {
          fail('ใบเบิกเข้าโม่ที่นำมารวมโม่รอบเดียวกันต้องเป็นประเภทดินและสีดินเดียวกันทั้งหมด');
        }
        const issuedG = kg(String(src.data.quantityKg));
        totalInputG += issuedG;
        const issuedMs = Date.parse(String(src.data.occurredAt || ''));
        if (Number.isFinite(issuedMs) && issuedMs > latestIssuedMs) {
          latestIssuedMs = issuedMs;
        }
        const supId = src.data.supplierId ? Number(src.data.supplierId) : null;
        const srcEmpId = Number(src.data.employeeId);
        snapshots.push({
          issueId: src.id,
          issueNumber: src.number,
          supplierId: supId,
          supplierName: String(src.data.supplier || (supId ? supById.get(supId) : '') || 'ไม่ระบุผู้ขาย'),
          employeeId: srcEmpId,
          employeeName: String(src.data.employeeName || empById.get(srcEmpId) || `#${srcEmpId}`),
          issuedAt: String(src.data.occurredAt || ''),
          issuedKg: formatKg(issuedG),
        });
      }

      data.clayTypeId = expectedClayTypeId!;
      data.clayColorId = expectedClayColorId;
      data.sources = snapshots;
      data.inputKg = formatKg(totalInputG);

      if (data.outputKg) {
        const outputG = kg(data.outputKg);
        const varianceG = outputG - totalInputG;
        data.varianceKg = formatKg(varianceG);
        if (confirmingOrCorrecting && varianceG !== 0 && !String(data.varianceReason || '').trim()) {
          fail('น้ำหนักหลังโม่ต่างจากน้ำหนักเบิกเข้าโม่ กรุณาระบุเหตุผลส่วนต่างจากการโม่');
        }
      }
      if (confirmingOrCorrecting && data.occurredAt) {
        const batchMs = Date.parse(data.occurredAt);
        if (Number.isFinite(latestIssuedMs) && batchMs < latestIssuedMs) {
          fail('วันเวลาโม่เสร็จต้องไม่ก่อนเวลาเบิกเข้าโม่ของใบเบิกต้นทาง');
        }
      }
    }
  }

  if (confirmingOrCorrecting) {
    const clay = await one(db, 'SELECT id,code,name,active FROM clay_types WHERE id=$1', [
      data.clayTypeId,
    ]);
    if (!clay || (!clay.active && old?.data.clayTypeId !== data.clayTypeId)) {
      fail('ประเภทดินไม่พร้อมใช้งาน');
    }
    data.clayTypeName =
      old?.status === 'confirmed' && old.data.clayTypeId === data.clayTypeId
        ? old.data.clayTypeName
        : String(clay.name);

    if (clay.code === 'COLORED') {
      const color = await one(db, 'SELECT id,name,active FROM clay_colors WHERE id=$1', [
        data.clayColorId,
      ]);
      if (!color || (!color.active && old?.data.clayColorId !== data.clayColorId)) {
        fail('กรุณาเลือกสีดินที่ใช้งาน');
      }
      data.clayColorName =
        old?.status === 'confirmed' &&
        old.data.clayTypeId === data.clayTypeId &&
        old.data.clayColorId === data.clayColorId
          ? old.data.clayColorName
          : String(color.name);
    } else if (data.clayColorId) {
      fail('ดินประเภทนี้ไม่ใช้สีดิน');
    } else {
      data.clayColorName = null;
    }

    const slotKey =
      kind === 'batch' ? 'milling.batch' : kind === 'issue' ? 'milling.issue' : 'milling.adjustment';
    const empLabel =
      kind === 'batch'
        ? 'ผู้ปฏิบัติงานโม่จริง'
        : kind === 'issue'
          ? 'ผู้เบิกดินโม่ไปปั๊มจริง'
          : 'ผู้ตรวจนับดินโม่แล้ว';
    const emp = await validateEmployeeForSlot(db, slotKey, data.employeeId, empLabel, {
      allowExistingId: old?.status === 'confirmed' ? old.data.employeeId : null,
      required: true,
    });
    data.employeeName =
      old?.status === 'confirmed' && old.data.employeeId === data.employeeId
        ? old.data.employeeName
        : String(emp!.name);
  }

  return data;
}

export async function millingPreview(
  db: Db,
  body: any,
  requireAdjustment: () => void,
) {
  if (
    !body ||
    !Number.isSafeInteger(body.revision) ||
    body.revision < 0 ||
    !Number.isSafeInteger(body.id) ||
    body.id <= 0 ||
    !body.data ||
    typeof body.data !== 'object' ||
    Array.isArray(body.data)
  ) {
    fail('คำขอไม่ถูกต้อง');
  }
  const [stateRow, docs] = await Promise.all([
    one(db, 'SELECT revision FROM raw_clay_state WHERE id = 1'),
    readMillingDocuments(db),
  ]);
  const revision = Number(stateRow?.revision ?? 0);
  const old = docs.find((d) => d.id === body.id);
  if (!old) fail('ไม่พบเอกสารงานโม่ดิน', 404);
  if (old.kind === 'adjustment') requireAdjustment();
  if (body.revision !== revision) {
    fail('ข้อมูลเปลี่ยนแล้ว กรุณาโหลดข้อมูลล่าสุด โดยเก็บค่าที่กรอกไว้', 409);
  }
  if (old.status !== 'confirmed') fail('สถานะเอกสารเปลี่ยนแล้ว', 409);

  const data = await prepareMillingDocumentData(db, 'correct', old.kind, old, body.data, docs);
  const proposed: MillingDocument = { ...old, data };
  const previous = calculateMilledLedger(docs);
  const next = calculateMilledLedger(docs.filter((d) => d.id !== old.id).concat(proposed));

  const before: MillingStock[] = [];
  const after: MillingStock[] = [];
  const prevMap = new Map(previous.stock.map((s) => [milledPileKey(s), s]));
  const nextMap = new Map(next.stock.map((s) => [milledPileKey(s), s]));
  const emptyStock = ({ clayTypeId, clayColorId }: MillingStock): MillingStock => ({
    clayTypeId,
    clayColorId,
    openingKg: '0.000',
    milledKg: '0.000',
    issuedKg: '0.000',
    adjustmentKg: '0.000',
    varianceNetKg: '0.000',
    balanceKg: '0.000',
  });
  for (const key of new Set([...prevMap.keys(), ...nextMap.keys()])) {
    const a = prevMap.get(key);
    const b = nextMap.get(key);
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    before.push(a ?? emptyStock(b!));
    after.push(b ?? emptyStock(a!));
  }

  const counts = new Set(docs.filter((d) => d.kind === 'adjustment').map((d) => d.id));
  const mKey = (m: MillingMovement) => `${m.documentId}:${milledPileKey(m)}`;
  const prevMovMap = new Map(previous.movements.map((m) => [mKey(m), JSON.stringify(m)]));
  const movements = next.movements.filter(
    (m) => m.documentId === old.id || (counts.has(m.documentId) && prevMovMap.get(mKey(m)) !== JSON.stringify(m)),
  );
  return { revision, before, after, movements };
}

function millingActionPermission(actionName: string, kind: MillingKind): string {
  if (actionName === 'correct' || actionName === 'cancel') return 'raw_clay.correct';
  if (actionName === 'confirm') return 'raw_clay.confirm';
  return kind === 'adjustment' ? 'raw_clay.adjust' : 'raw_clay.record';
}

export async function millingAction(
  db: Db,
  body: any,
  actor: { id: number; username: string; permissions: string[] },
) {
  if (
    !body ||
    !/^[-a-fA-F0-9]{36}$/.test(body.requestId || '') ||
    !['save', 'confirm', 'correct', 'cancel'].includes(body.action) ||
    !body.payload ||
    typeof body.payload !== 'object'
  ) {
    fail('คำขอไม่ถูกต้อง');
  }
  const fingerprint = createHash('sha256')
    .update(JSON.stringify({ revision: body.revision, action: body.action, payload: body.payload }))
    .digest('hex');

  const current = await one(db, 'SELECT revision FROM raw_clay_state WHERE id = 1 FOR UPDATE');
  const docs = await readMillingDocuments(db);
  const p = body.payload;
  let old: MillingDocument | undefined;
  if (p.id !== undefined) {
    if (!Number.isInteger(p.id) || p.id <= 0) fail('รหัสเอกสารไม่ถูกต้อง');
    old = docs.find((d) => d.id === p.id);
    if (!old) fail('ไม่พบเอกสารงานโม่ดิน', 404);
  }
  const kind: MillingKind = old?.kind || p.kind;
  if (!['batch', 'issue', 'adjustment'].includes(kind)) fail('ประเภทเอกสารงานโม่ไม่ถูกต้อง');

  if (!actor.permissions.includes(millingActionPermission(body.action, kind))) {
    fail('คุณไม่มีสิทธิ์ทำรายการนี้', 403);
  }
  if (kind === 'adjustment' && !actor.permissions.includes('raw_clay.adjust')) {
    fail('คุณไม่มีสิทธิ์ปรับยอด', 403);
  }

  const prior = await one(db, 'SELECT * FROM milling_requests WHERE request_id=$1', [
    body.requestId,
  ]);
  if (prior) {
    if (prior.actor_id !== actor.id || prior.fingerprint !== fingerprint) {
      fail('รหัสคำขอนี้ใช้กับข้อมูลอื่นแล้ว', 409);
    }
    return prior.response;
  }

  if (body.revision !== Number(current.revision)) {
    fail('ข้อมูลเปลี่ยนแล้ว กรุณาโหลดข้อมูลล่าสุด โดยเก็บค่าที่กรอกไว้', 409);
  }

  const mode = body.action as 'save' | 'confirm' | 'correct' | 'cancel';
  if (
    mode === 'confirm' &&
    (!old || p.data !== undefined) &&
    !actor.permissions.includes(kind === 'adjustment' ? 'raw_clay.adjust' : 'raw_clay.record')
  ) {
    fail('คุณไม่มีสิทธิ์บันทึกข้อมูลขณะยืนยัน', 403);
  }
  const reason = mode === 'correct' || mode === 'cancel' ? text(p.reason, 'เหตุผล', true, 2000) : '';

  // Allow 1-step confirm on new doc (!old) OR confirm on existing draft
  if (
    (mode === 'save' && old && old.status !== 'draft') ||
    (mode === 'confirm' && old && old.status !== 'draft') ||
    (mode === 'correct' && old?.status !== 'confirmed') ||
    (mode === 'cancel' && (!old || old.status === 'cancelled'))
  ) {
    fail('สถานะเอกสารเปลี่ยนแล้ว', 409);
  }

  const data = await prepareMillingDocumentData(db, mode, kind, old, p.data, docs);
  const now = new Date().toISOString();
  const id: number =
    old?.id ?? (await one(db, "INSERT INTO milling_documents(document) VALUES('{}') RETURNING id")).id;

  const prefix = kind === 'batch' ? 'MB' : kind === 'issue' ? 'MI' : 'MA';
  const thaiYear = new Date().getFullYear() + 543;
  const originalCreator =
    old?.createdBy ??
    (old
      ? (
          await one(
            db,
            'SELECT actor FROM milling_revisions WHERE document_id=$1 ORDER BY version LIMIT 1',
            [old.id],
          )
        )?.actor
      : undefined) ??
    old?.actor ??
    actor.username;

  const doc: MillingDocument = {
    id,
    number: old?.number ?? `${prefix}-${thaiYear}-${String(id).padStart(6, '0')}`,
    kind,
    status:
      mode === 'cancel'
        ? 'cancelled'
        : mode === 'confirm' || mode === 'correct'
          ? 'confirmed'
          : 'draft',
    version: (old?.version || 0) + 1,
    sequence: old?.sequence ?? (mode === 'confirm' ? Number(current.revision) + 1 : null),
    data,
    createdAt: old?.createdAt || now,
    updatedAt: now,
    actor: actor.username,
    createdBy: originalCreator,
    ...(old?.confirmedBy
      ? { confirmedBy: old.confirmedBy }
      : mode === 'confirm'
        ? { confirmedBy: actor.username }
        : {}),
  };

  const prevLedger = calculateMilledLedger(docs);
  const prevByKey = new Map(
    prevLedger.movements.map((m) => [`${m.documentId}:${milledPileKey(m)}`, JSON.stringify(m)]),
  );
  const nextDocs = docs.filter((d) => d.id !== id).concat(doc);
  const { movements: allMovements } = calculateMilledLedger(nextDocs);
  const changedMovements = allMovements.filter(
    (m) =>
      m.documentId === id ||
      prevByKey.get(`${m.documentId}:${milledPileKey(m)}`) !== JSON.stringify(m),
  );

  await db.query('UPDATE milling_documents SET document=$2 WHERE id=$1', [id, JSON.stringify(doc)]);

  if (kind === 'batch') {
    await db.query('DELETE FROM milling_batch_sources WHERE milling_doc_id=$1', [id]);
    if (doc.status !== 'cancelled') {
      for (const rawIssueId of doc.data.sourceIssueIds ?? []) {
        await db.query(
          'INSERT INTO milling_batch_sources(milling_doc_id, raw_issue_doc_id, status) VALUES($1, $2, $3)',
          [id, rawIssueId, doc.status],
        );
      }
    }
  }

  await db.query(
    'INSERT INTO milling_revisions(document_id,version,document,actor,reason,movements) VALUES($1,$2,$3,$4,$5,$6)',
    [
      id,
      doc.version,
      JSON.stringify(doc),
      actor.username,
      reason || data.reason || data.varianceReason || '',
      JSON.stringify(changedMovements),
    ],
  );
  await db.query('UPDATE raw_clay_state SET revision=revision+1 WHERE id=1');
  const response = { revision: Number(current.revision) + 1, document: doc };
  await db.query(
    'INSERT INTO milling_requests(request_id,actor_id,fingerprint,response) VALUES($1,$2,$3,$4)',
    [body.requestId, actor.id, fingerprint, JSON.stringify(response)],
  );
  await audit(db, actor.username, `milling.${mode}`, doc.number);
  return response;
}
