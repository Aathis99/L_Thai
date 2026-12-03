import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import {
  addHoursBangkok,
  assertBenchDatabase,
  assertConnectedDatabase,
  bangkokDateOffset,
  bangkokIso,
  createRng,
  hashPasswordScrypt,
  makeSyntheticWebp,
  parseArgs,
} from './safety.mjs';

const SYMPTOM_NAMES = [
  'เศษ', 'มุมเข้า', 'มุมออก', 'ฉีกข้าง', 'อลูมิน่า', 'งอ', 'เปิด', 'แอ่น', 'หัก', 'ฉีก',
  'แร่', 'เศษไม้', 'รู', 'กระจก', 'ดิน', 'เหล็ก', 'ร้าวหลัง', 'ฟอง', 'เศษชุบ', 'หยด',
  'ซิลิกอน', 'หด', 'ไม่สุก',
];

const ACTIVE_KILN_IDS = [1, 2, 3, 4, 6, 8];
const DEPARTMENTS = ['แผนกปั๊ม', 'แผนกชุบเคลือบ', 'แผนกเตาเผา', 'แผนก QC', 'แผนกคลังสินค้า', 'ซ่อมบำรุง'];
const CONES = ['0.5', '0.9', '5', '6', '7', '8', '9'];
const UNLOAD_OVERALLS = ['good', 'good', 'good', 'fair', 'issue'];
const UNLOAD_COLORS = ['match', 'match', 'match', 'slight', 'mismatch'];

function formatKg(milliKg) {
  const neg = milliKg < 0 ? '-' : '';
  const abs = Math.abs(Math.round(milliKg));
  return `${neg}${Math.floor(abs / 1000)}.${String(abs % 1000).padStart(3, '0')}`;
}

async function batchInsert(client, table, columns, rows, chunkSize = 500) {
  if (!rows.length) return;
  const colList = columns.join(',');
  for (let start = 0; start < rows.length; start += chunkSize) {
    const chunk = rows.slice(start, start + chunkSize);
    const values = [];
    const placeholders = [];
    let idx = 1;
    for (const row of chunk) {
      const ph = [];
      for (const col of columns) {
        ph.push(`$${idx++}`);
        values.push(row[col]);
      }
      placeholders.push(`(${ph.join(',')})`);
    }
    await client.query(`INSERT INTO ${table}(${colList}) VALUES ${placeholders.join(',')}`, values);
  }
}

async function batchInsertReturningIds(client, table, columns, rows, chunkSize = 500) {
  const ids = [];
  if (!rows.length) return ids;
  const colList = columns.join(',');
  for (let start = 0; start < rows.length; start += chunkSize) {
    const chunk = rows.slice(start, start + chunkSize);
    const values = [];
    const placeholders = [];
    let idx = 1;
    for (const row of chunk) {
      const ph = [];
      for (const col of columns) {
        ph.push(`$${idx++}`);
        values.push(row[col]);
      }
      placeholders.push(`(${ph.join(',')})`);
    }
    const res = await client.query(
      `INSERT INTO ${table}(${colList}) VALUES ${placeholders.join(',')} RETURNING id`,
      values,
    );
    for (const r of res.rows) ids.push(r.id);
  }
  return ids;
}

async function ensureBenchUser(client, username, password) {
  const existing = await client.query(
    'SELECT id, username FROM users WHERE lower(username) = lower($1) AND deleted = 0',
    [username],
  );
  const hash = await hashPasswordScrypt(password);
  if (existing.rows.length > 0) {
    await client.query('UPDATE users SET password_hash = $1, active = 1, role_id = 1 WHERE id = $2', [
      hash,
      existing.rows[0].id,
    ]);
    return { id: existing.rows[0].id, username: existing.rows[0].username };
  }
  const inserted = await client.query(
    `INSERT INTO users(username, name, password_hash, role_id, active, deleted)
     VALUES($1, $2, $3, 1, 1, 0) RETURNING id, username`,
    [username, 'QA Benchmark Admin', hash],
  );
  return inserted.rows[0];
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const scale = Math.max(1, Number(args.scale ?? 1));
  const seed = Number(args.seed ?? 20261203);
  const imagesEnabled = (args.images ?? 'on') !== 'off';
  const kilnEventsTarget = Math.max(0, Number(args['kiln-events'] ?? 150));
  const endDate = args['end-date'] ?? '2026-12-03';
  const benchUser = args['bench-user'] ?? process.env.BENCH_USER ?? 'qa_bench';
  const benchPass = args['bench-pass'] ?? process.env.BENCH_PASSWORD ?? 'BenchPass!2026';
  const outPath = args.out ?? null;
  const totalDays = Math.round(365 * scale);

  const dbUrl = process.env.DATABASE_URL;
  const target = assertBenchDatabase(dbUrl, { requireConfirm: true });
  const rng = createRng(seed);

  const pool = new pg.Pool({ connectionString: dbUrl, max: 4 });
  const t0 = performance.now();
  const client = await pool.connect();

  try {
    const dbName = await assertConnectedDatabase(client);
    console.log(`[bench:seed] Connected safely to ${dbName} (${target.host}:${target.port}) scale=${scale}x days=${totalDays} images=${imagesEnabled ? 'on' : 'off'}`);

    const user = await ensureBenchUser(client, benchUser, benchPass);
    const { rows: employees } = await client.query(
      'SELECT id, code, prefix, first_name, last_name FROM employees WHERE archived = 0 ORDER BY id',
    );
    const { rows: clayTypes } = await client.query('SELECT id, code, name FROM clay_types ORDER BY id');
    const { rows: colorEntries } = await client.query(
      `SELECT ce.id, ce.name, ce.atmosphere_code, crt.temperature_c, crt.temperature_max_c
       FROM color_chart_entries ce
       LEFT JOIN color_reference_temperatures crt ON crt.color_id = ce.id
       ORDER BY ce.display_order, ce.id`,
    );
    const { rows: tileProducts } = await client.query(
      'SELECT id, product_code, name, shape, size_1, size_2, size_unit, thickness_mm, mounting_type, body_id FROM tile_products WHERE active = true ORDER BY id',
    );
    const { rows: stockCategories } = await client.query(
      'SELECT id, code, name FROM stock_categories WHERE active = true ORDER BY sort_order, id',
    );

    if (!employees.length || !clayTypes.length || !colorEntries.length || !stockCategories.length) {
      throw new Error('Base backup appears incomplete (missing employees, clay_types, colors, or stock_categories).');
    }

    const clayByCode = new Map(clayTypes.map((c) => [c.code, c]));
    const legacyClayMap = {
      WHITE: 'ขาว',
      RED: 'แดง',
      LATERITE: 'ศิลาแลง',
      COLORED: 'สี',
    };

    // 1. Enrich master data inside QA DB for rich multi-clay & mesh coverage
    let { rows: clayColors } = await client.query('SELECT id, code, name FROM clay_colors WHERE active = true ORDER BY id');
    if (clayColors.length < 2) {
      const added = await client.query(
        `INSERT INTO clay_colors(code, name, notes, active)
         VALUES('CC-GRAY', 'เทาเข้ม', 'สีดินจำลอง', true),
               ('CC-CREAM', 'ครีมงาช้าง', 'สีดินจำลอง', true)
         ON CONFLICT DO NOTHING RETURNING id, code, name`,
      );
      clayColors = [...clayColors, ...added.rows];
    }

    let { rows: suppliers } = await client.query(
      'SELECT id, name FROM raw_clay_suppliers WHERE merged_into IS NULL ORDER BY id',
    );
    const extraSupplierNames = [
      'บจ.ดินแดงลำปาง จำกัด',
      'หจก.ศิลาแลงภาคเหนือ',
      'บจ.เกาลีนสยาม 2020',
    ];
    for (const sName of extraSupplierNames) {
      if (suppliers.length >= 6) break;
      if (!suppliers.some((s) => s.name === sName)) {
        const res = await client.query(
          'INSERT INTO raw_clay_suppliers(name, accepting) VALUES($1, true) RETURNING id, name',
          [sName],
        );
        suppliers.push(res.rows[0]);
      }
    }

    let { rows: pressingTypes } = await client.query('SELECT * FROM pressing_types WHERE active = true ORDER BY id');
    const desiredTypes = [
      { width: 2, length: 8, clayCode: 'WHITE', name: 'แผ่นเรียบ 2×8 ขาว', ppr: 50, rest: 3, dest: 'color', sqm: 96 },
      { width: 2, length: 8, clayCode: 'RED', name: 'แผ่นเรียบ 2×8 แดง', ppr: 50, rest: 3, dest: 'color', sqm: 96 },
      { width: 4, length: 4, clayCode: 'WHITE', name: 'สี่เหลี่ยม 4×4 ขาว', ppr: 40, rest: 3, dest: 'color', sqm: 96 },
      { width: 4, length: 4, clayCode: 'RED', name: 'สี่เหลี่ยม 4×4 แดง', ppr: 40, rest: 4, dest: 'kiln', sqm: 96 },
      { width: 6, length: 6, clayCode: 'LATERITE', name: 'แผ่น 6×6 ศิลาแลง', ppr: 25, rest: 5, dest: 'kiln', sqm: 42 },
      { width: 6, length: 6, clayCode: 'WHITE', name: 'แผ่น 6×6 ขาว', ppr: 25, rest: 4, dest: 'color', sqm: 42 },
      { width: 3, length: 6, clayCode: 'RED', name: 'ซับเวย์ 3×6 แดง', ppr: 45, rest: 3, dest: 'color', sqm: 84 },
      { width: 3, length: 6, clayCode: 'LATERITE', name: 'ซับเวย์ 3×6 ศิลาแลง', ppr: 45, rest: 4, dest: 'color', sqm: 84 },
      { width: 4, length: 8, clayCode: 'WHITE', name: 'แผ่นยาว 4×8 ขาว', ppr: 30, rest: 4, dest: 'color', sqm: 48 },
      { width: 4, length: 8, clayCode: 'RED', name: 'แผ่นยาว 4×8 แดง', ppr: 30, rest: 4, dest: 'kiln', sqm: 48 },
      { width: 1, length: 1, clayCode: 'WHITE', name: 'โมเสก 1×1 ขาว (ตาข่าย)', ppr: 100, rest: 2, dest: 'color', sqm: 144 },
      { width: 2, length: 2, clayCode: 'COLORED', name: 'โมเสก 2×2 ดินสี', ppr: 80, rest: 3, dest: 'kiln', sqm: 100 },
      { width: 4, length: 4, clayCode: 'COLORED', name: 'สี่เหลี่ยม 4×4 ดินสี', ppr: 40, rest: 3, dest: 'color', sqm: 96 },
      { width: 2, length: 8, clayCode: 'LATERITE', name: 'แผ่นเรียบ 2×8 ศิลาแลง', ppr: 50, rest: 4, dest: 'color', sqm: 96 },
    ];
    for (const dt of desiredTypes) {
      if (pressingTypes.length >= 16) break;
      const clayType = clayByCode.get(dt.clayCode);
      const legacyClay = legacyClayMap[dt.clayCode];
      const clayColor = dt.clayCode === 'COLORED' ? clayColors[0] : null;
      const res = await client.query(
        `INSERT INTO pressing_types(width, length, clay, name, clay_color, pieces_per_rack, rest_days, destination, pieces_per_sqm, active, clay_type_id, clay_color_id)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,true,$10,$11) RETURNING *`,
        [dt.width, dt.length, legacyClay, dt.name, clayColor?.name ?? null, dt.ppr, dt.rest, dt.dest, dt.sqm, clayType.id, clayColor?.id ?? null],
      );
      pressingTypes.push(res.rows[0]);
    }

    // Ensure firing_clay_ranges exist for all 4 clays
    for (const [clay, minT, maxT] of [['ขาว', 1050, 1280], ['แดง', 980, 1220], ['ศิลาแลง', 1000, 1250], ['สี', 1050, 1260]]) {
      await client.query(
        'INSERT INTO firing_clay_ranges(clay, minimum, maximum) VALUES($1,$2,$3) ON CONFLICT (clay) DO NOTHING',
        [clay, minT, maxT],
      );
    }

    // Reusable synthetic WebP pool (vary slightly per image so TOAST stores distinct payloads)
    const webpPoolSmall = imagesEnabled ? Array.from({ length: 8 }, () => makeSyntheticWebp(rng.int(90_000, 140_000), rng)) : [];
    const webpPoolPhoto = imagesEnabled ? Array.from({ length: 12 }, () => makeSyntheticWebp(rng.int(170_000, 250_000), rng)) : [];

    // -------------------------------------------------------------------------
    // STAGE 1: RAW CLAY (raw_clay_documents, raw_clay_images, raw_clay_revisions)
    // -------------------------------------------------------------------------
    console.log('[bench:seed] Seeding Stage 1: Raw Clay...');
    const rawClayExisting = await client.query('SELECT id, document FROM raw_clay_documents ORDER BY id');
    const maxRawDocId = rawClayExisting.rows.reduce((m, r) => Math.max(m, r.id), 0);
    const openingAllocsRes = await client.query('SELECT document_id, allocations FROM raw_clay_opening_allocations');
    const existingOpeningByDoc = new Map(openingAllocsRes.rows.map((r) => [r.document_id, r.allocations]));

    const rawReceiptsTarget = Math.round(200 * scale);
    const rawIssuesTarget = Math.round(750 * scale);
    const rawAdjustsTarget = Math.round(24 * scale);

    // Track pile balances per clayTypeId:clayColorId:supplierId in milli-kg
    const pileBal = new Map();
    const pKey = (ctId, ccId, sId) => `${ctId}:${ccId ?? 'null'}:${sId}`;

    // Build chronological raw clay event schedule
    const rawEvents = [];
    // Initial generous opening receipts on day 0 for each active pile so balances never go negative
    const activePiles = [];
    for (const ct of clayTypes) {
      const ccId = ct.code === 'COLORED' ? clayColors[0].id : null;
      for (let si = 0; si < Math.min(3, suppliers.length); si++) {
        const sup = suppliers[(si + ct.id) % suppliers.length];
        activePiles.push({ clayTypeId: ct.id, clayTypeName: ct.name, clayColorId: ccId, supplierId: sup.id, supplierName: sup.name });
        rawEvents.push({
          kind: 'receipt',
          dayOffset: totalDays - 1,
          hour: 8 + (si % 4),
          minute: rng.int(0, 59),
          pile: { clayTypeId: ct.id, clayTypeName: ct.name, clayColorId: ccId, supplierId: sup.id, supplierName: sup.name },
          kgMilli: 40_000_000, // 40,000 kg opening
          withImages: imagesEnabled,
        });
      }
    }

    for (let i = 0; i < rawReceiptsTarget; i++) {
      rawEvents.push({
        kind: 'receipt',
        dayOffset: rng.int(1, totalDays - 2),
        hour: rng.int(8, 16),
        minute: rng.int(0, 59),
        pile: rng.pick(activePiles),
        kgMilli: rng.int(8_000, 28_000) * 1000,
        withImages: imagesEnabled && i < Math.round(180 * scale),
      });
    }
    for (let i = 0; i < rawIssuesTarget; i++) {
      rawEvents.push({
        kind: 'issue',
        dayOffset: rng.int(0, totalDays - 3),
        hour: rng.int(7, 17),
        minute: rng.int(0, 59),
        pile: rng.pick(activePiles),
        kgMilli: rng.int(800, 2_800) * 1000,
        withImages: false,
      });
    }
    for (let i = 0; i < rawAdjustsTarget; i++) {
      rawEvents.push({
        kind: 'adjustment',
        dayOffset: rng.int(15, totalDays - 20),
        hour: 17,
        minute: rng.int(0, 45),
        pile: rng.pick(activePiles),
        kgMilli: 0,
        withImages: false,
      });
    }

    // Sort oldest -> newest (larger dayOffset = older)
    rawEvents.sort((a, b) => b.dayOffset - a.dayOffset || a.hour - b.hour || a.minute - b.minute);

    // Note existing adjustment doc(s) (e.g., id=1 on 2026-11-26) so we reset pile balance accurately at that date!
    const existingAdjustDates = rawClayExisting.rows
      .filter((r) => r.document?.kind === 'adjustment' && r.document?.status === 'confirmed')
      .map((r) => ({
        at: r.document.data.occurredAt,
        clayTypeId: r.document.data.clayTypeId,
        clayColorId: r.document.data.clayColorId ?? null,
        allocations: existingOpeningByDoc.get(r.id) ?? [{ supplierId: r.document.data.supplierId ?? null, countedKg: r.document.data.countedKg }],
      }))
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    let existingAdjPtr = 0;

    let nextRawId = maxRawDocId + 1;
    let rawSeq = 10;
    const rawDocRows = [];
    const rawImgRows = [];
    const rawRevRows = [];
    const runningMovements = [];
    let nextRawImgId = 1;
    let rawDocCounters = { receipt: 10, issue: 10, adjustment: 10 };

    for (const ev of rawEvents) {
      const dateStr = bangkokDateOffset(endDate, ev.dayOffset);
      const occurredAt = bangkokIso(dateStr, ev.hour, ev.minute, 0);

      // Apply any existing backup adjustment occurring before this event
      while (existingAdjPtr < existingAdjustDates.length && Date.parse(existingAdjustDates[existingAdjPtr].at) <= Date.parse(occurredAt)) {
        const ex = existingAdjustDates[existingAdjPtr++];
        for (const al of ex.allocations) {
          const k = pKey(ex.clayTypeId, ex.clayColorId, al.supplierId);
          const counted = Math.round(Number(al.countedKg) * 1000);
          pileBal.set(k, counted);
        }
      }

      const key = pKey(ev.pile.clayTypeId, ev.pile.clayColorId, ev.pile.supplierId);
      const before = pileBal.get(key) ?? 0;
      let delta = 0;
      let kind = ev.kind;

      // Avoid crossing existing adjustment date with an adjustment on same day
      if (kind === 'issue') {
        if (before < ev.kgMilli + 3_000_000) {
          // Ensure pile never runs negative (convert to receipt if low)
          kind = 'receipt';
          delta = rng.int(12_000, 22_000) * 1000;
        } else {
          delta = -ev.kgMilli;
        }
      } else if (kind === 'receipt') {
        delta = ev.kgMilli;
      } else {
        // Small realistic stocktake adjustment +/- 1-2%
        const adj = Math.max(5_000_000, before + rng.int(-250, 250) * 1000);
        delta = adj - before;
      }

      const after = before + delta;
      pileBal.set(key, after);

      const docId = nextRawId++;
      const seq = rawSeq++;
      const emp = rng.pick(employees);
      const empName = `${emp.prefix || ''} ${emp.first_name} ${emp.last_name}`.trim();
      const prefix = kind === 'receipt' ? 'RR' : kind === 'issue' ? 'RI' : 'RA';
      const num = `${prefix}-2569-${String(rawDocCounters[kind]++).padStart(6, '0')}`;

      const imageIds = [];
      if (kind === 'receipt' && ev.withImages && webpPoolPhoto.length) {
        const imgCount = rng.chance(0.55) ? 2 : 1;
        for (let m = 0; m < imgCount; m++) {
          const imgId = nextRawImgId++;
          imageIds.push(imgId);
          rawImgRows.push({
            id: imgId,
            document_id: docId,
            bytes: rng.pick(webpPoolPhoto),
            created_at: occurredAt,
          });
        }
      }

      const data = {
        clayTypeId: ev.pile.clayTypeId,
        clayTypeName: ev.pile.clayTypeName,
        clayColorId: ev.pile.clayColorId,
        supplierId: ev.pile.supplierId,
        supplier: ev.pile.supplierName,
        employeeId: emp.id,
        employeeName: empName,
        occurredAt,
      };
      if (kind === 'receipt') {
        const tare = rng.int(7_500, 11_000) * 1000;
        const gross = tare + delta;
        data.billNumber = `WB-${dateStr.replaceAll('-', '')}-${String(docId).padStart(4, '0')}`;
        data.documentDate = dateStr;
        data.tradeName = `${ev.pile.clayTypeName} เกรดโรงงาน`;
        data.netKg = formatKg(delta);
        data.tareKg = formatKg(tare);
        data.grossKg = formatKg(gross);
        data.weighInAt = bangkokIso(dateStr, Math.max(6, ev.hour - 1), 10, 0);
        data.weighOutAt = bangkokIso(dateStr, Math.max(6, ev.hour - 1), 35, 0);
        data.plateIn = `80-${rng.int(1000, 9999)}`;
        data.plateOut = data.plateIn;
      } else if (kind === 'issue') {
        data.quantityKg = formatKg(-delta);
        data.notes = 'เบิกเข้าโม่ประจำวัน';
      } else {
        data.countedKg = formatKg(after);
        data.reason = 'ตรวจนับกองวัตถุดิบประจำเดือน';
      }

      const docObj = {
        id: docId,
        number: num,
        kind,
        status: 'confirmed',
        version: 1,
        sequence: seq,
        data,
        imageIds,
        createdAt: occurredAt,
        updatedAt: occurredAt,
        actor: user.username,
        createdBy: user.username,
        confirmedBy: user.username,
      };
      rawDocRows.push({ id: docId, document: JSON.stringify(docObj) });

      runningMovements.push({
        clayTypeId: ev.pile.clayTypeId,
        clayColorId: ev.pile.clayColorId,
        supplierId: ev.pile.supplierId,
        documentId: docId,
        beforeKg: formatKg(before),
        deltaKg: formatKg(delta),
        afterKg: formatKg(after),
      });

      // Mirror real raw_clay_revisions O(N^2) movement snapshot at 1x (cap at 1200 for scale>1 memory safety)
      const revMovements = runningMovements.length <= 1200 ? [...runningMovements] : runningMovements.slice(-1200);
      rawRevRows.push({
        document_id: docId,
        version: 1,
        document: JSON.stringify(docObj),
        actor: user.username,
        reason: 'บันทึกและยืนยันเอกสาร',
        at: occurredAt,
        movements: JSON.stringify(revMovements),
      });
    }

    await batchInsert(client, 'raw_clay_documents', ['id', 'document'], rawDocRows, 250);
    await client.query(`SELECT setval(pg_get_serial_sequence('raw_clay_documents', 'id'), (SELECT max(id) FROM raw_clay_documents))`);
    if (rawImgRows.length) {
      await batchInsert(client, 'raw_clay_images', ['id', 'document_id', 'bytes', 'created_at'], rawImgRows, 25);
      await client.query(`SELECT setval(pg_get_serial_sequence('raw_clay_images', 'id'), (SELECT max(id) FROM raw_clay_images))`);
    }
    await batchInsert(client, 'raw_clay_revisions', ['document_id', 'version', 'document', 'actor', 'reason', 'at', 'movements'], rawRevRows, 100);
    await client.query('UPDATE raw_clay_state SET revision = $1 WHERE id = 1', [rawSeq]);

    // -------------------------------------------------------------------------
    // STAGE 2: PRESSING (orders, entries, stock_sources, adjustments, issues)
    // -------------------------------------------------------------------------
    console.log('[bench:seed] Seeding Stage 2: Pressing Orders, Entries & Issues...');
    const ordersTarget = Math.round(1200 * scale);
    const entriesTarget = Math.round(10000 * scale);
    const adjustmentsTarget = Math.round(300 * scale);
    const issuesTarget = Math.round(6000 * scale);

    const meshProducts = tileProducts.filter((p) => p.mounting_type === 'mesh');
    const plainProducts = tileProducts.filter((p) => p.mounting_type !== 'mesh');

    const orderMeta = [];
    const orderRows = [];
    for (let i = 0; i < ordersTarget; i++) {
      const pType = rng.pick(pressingTypes);
      const isCustomer = rng.chance(0.72);
      const requiresMesh = isCustomer && rng.chance(0.15) && meshProducts.length > 0;
      const product = requiresMesh ? rng.pick(meshProducts) : (plainProducts.length ? rng.pick(plainProducts) : null);
      const color = pType.destination === 'color' ? rng.pick(colorEntries) : null;
      const customerPieces = isCustomer ? rng.int(4, 24) * 50 : null;
      const allowancePct = isCustomer ? rng.pick([5, 10, 15]) : null;
      const allowancePieces = isCustomer ? Math.max(10, Math.round((customerPieces * allowancePct) / 100)) : null;
      const targetPieces = isCustomer ? customerPieces + allowancePieces : rng.int(4, 20) * 50;
      const isRecentOpen = i >= Math.floor(ordersTarget * 0.88);
      const orderDayOffset = isRecentOpen
        ? rng.int(0, 18)
        : Math.max(19, Math.round(((ordersTarget - 1 - i) / ordersTarget) * (totalDays - 10)));

      const clayCode = Object.entries(legacyClayMap).find(([, v]) => v === pType.clay)?.[0] ?? 'WHITE';
      const clayType = clayByCode.get(clayCode);
      const ref = isCustomer ? `OD-2569-${String(i + 1).padStart(4, '0')}` : null;

      orderMeta.push({
        idx: i,
        pType,
        isCustomer,
        requiresMesh,
        product,
        color,
        customerPieces,
        targetPieces,
        orderDayOffset,
        isRecentOpen,
        ref,
      });

      orderRows.push({
        type_id: pType.id,
        target_pieces: targetPieces,
        purpose: isCustomer ? 'customer' : 'stock',
        customer_reference: ref,
        customer_pieces: customerPieces,
        allowance_percent: allowancePct,
        allowance_pieces: allowancePieces,
        color_id: color?.id ?? null,
        color_name: color?.name ?? null,
        pieces_per_sqm: pType.pieces_per_sqm ?? 50,
        production_destination: pType.destination,
        production_clay: pType.clay,
        product_id: product?.id ?? null,
        product_snapshot: product ? JSON.stringify({
          product_code: product.product_code,
          name: product.name,
          shape: product.shape,
          size_1: product.size_1,
          size_2: product.size_2,
          size_unit: product.size_unit,
          thickness_mm: product.thickness_mm,
          mounting_type: product.mounting_type,
        }) : null,
        requires_mesh: requiresMesh,
        production_clay_color: pType.clay_color ?? null,
        production_pieces_per_rack: pType.pieces_per_rack,
        production_rest_days: pType.rest_days,
        clay_type_id: clayType?.id ?? pType.clay_type_id,
        clay_color_id: pType.clay_color_id ?? null,
        clay_name_snapshot: clayType?.name ?? pType.clay,
        clay_color_name_snapshot: pType.clay_color ?? null,
      });
    }

    const orderIds = await batchInsertReturningIds(
      client,
      'pressing_orders',
      [
        'type_id', 'target_pieces', 'purpose', 'customer_reference', 'customer_pieces',
        'allowance_percent', 'allowance_pieces', 'color_id', 'color_name', 'pieces_per_sqm',
        'production_destination', 'production_clay', 'product_id', 'product_snapshot',
        'requires_mesh', 'production_clay_color', 'production_pieces_per_rack', 'production_rest_days',
        'clay_type_id', 'clay_color_id', 'clay_name_snapshot', 'clay_color_name_snapshot',
      ],
      orderRows,
      300,
    );
    for (let i = 0; i < orderMeta.length; i++) orderMeta[i].id = orderIds[i];

    // Pressing entries & stock sources
    const entryRows = [];
    const entryMeta = [];
    for (let i = 0; i < entriesTarget; i++) {
      const om = orderMeta[i % orderMeta.length];
      // Spread entries across the order's pressing window
      const dayOff = Math.max(0, om.orderDayOffset - rng.int(0, Math.min(5, om.orderDayOffset)));
      const pressedOn = bangkokDateOffset(endDate, dayOff);
      const recordedAt = bangkokIso(pressedOn, rng.int(8, 17), rng.int(0, 59), rng.int(0, 59));
      const ppr = om.pType.pieces_per_rack;
      const racks = rng.int(1, 5);
      const loose = rng.int(0, Math.min(15, ppr - 1));
      const pieces = racks * ppr + loose;
      const sqmRate = Number(om.pType.pieces_per_sqm ?? 50);
      const sqm = Number((pieces / sqmRate).toFixed(3));
      const emp = rng.pick(employees);

      entryMeta.push({ om, pressedOn, dayOff, pieces, restDays: om.pType.rest_days });
      entryRows.push({
        request_id: `bench-press-${seed}-${i + 1}`,
        order_id: om.id,
        pressed_on: pressedOn,
        employee_id: emp.id,
        full_racks: racks,
        loose_pieces: loose,
        note: i % 15 === 0 ? 'ปั๊มตามแผนผลิต' : null,
        pieces,
        pieces_per_rack: ppr,
        rest_days: om.pType.rest_days,
        pieces_per_sqm: sqmRate,
        square_meters: sqm,
        recorded_by: user.id,
        recorded_at: recordedAt,
      });
    }

    const entryIds = await batchInsertReturningIds(
      client,
      'pressing_entries',
      [
        'request_id', 'order_id', 'pressed_on', 'employee_id', 'full_racks', 'loose_pieces',
        'note', 'pieces', 'pieces_per_rack', 'rest_days', 'pieces_per_sqm', 'square_meters',
        'recorded_by', 'recorded_at',
      ],
      entryRows,
      500,
    );

    const stockSourceRows = [];
    for (let i = 0; i < entryIds.length; i++) {
      const em = entryMeta[i];
      const readyOff = Math.max(0, em.dayOff - em.restDays);
      stockSourceRows.push({
        type_id: em.om.pType.id,
        entry_id: entryIds[i],
        ready_on: bangkokDateOffset(endDate, readyOff),
        destination: em.om.pType.destination,
        source_clay: em.om.pType.clay,
      });
    }
    const sourceIds = await batchInsertReturningIds(
      client,
      'pressing_stock_sources',
      ['type_id', 'entry_id', 'ready_on', 'destination', 'source_clay'],
      stockSourceRows,
      500,
    );

    // Track remaining pieces per pressing_stock_source
    const sourcesByOrder = new Map();
    const allSources = [];
    for (let i = 0; i < sourceIds.length; i++) {
      const src = {
        id: sourceIds[i],
        entryId: entryIds[i],
        om: entryMeta[i].om,
        readyDayOff: Math.max(0, entryMeta[i].dayOff - entryMeta[i].restDays),
        remaining: entryMeta[i].pieces,
        original: entryMeta[i].pieces,
      };
      allSources.push(src);
      let list = sourcesByOrder.get(src.om.id);
      if (!list) { list = []; sourcesByOrder.set(src.om.id, list); }
      list.push(src);
    }

    // Pressing adjustments (~300 * scale) — adjust slightly upwards so issued <= adjusted
    const adjRows = [];
    for (let i = 0; i < adjustmentsTarget; i++) {
      const src = allSources[(i * 29) % allSources.length];
      const delta = rng.int(1, 5);
      const prev = src.original;
      const corrected = prev + delta;
      src.remaining += delta;
      src.original = corrected;
      const adjDate = bangkokDateOffset(endDate, Math.max(0, src.readyDayOff));
      adjRows.push({
        entry_id: src.entryId,
        request_id: `bench-padj-${seed}-${i + 1}`,
        previous_pieces: prev,
        corrected_pieces: corrected,
        reason: 'ตรวจนับยอดแผ่นจริงหลังวางไม้',
        corrected_by: user.id,
        corrected_at: bangkokIso(adjDate, rng.int(15, 18), rng.int(0, 59)),
      });
    }
    await batchInsert(
      client,
      'pressing_entry_adjustments',
      ['entry_id', 'request_id', 'previous_pieces', 'corrected_pieces', 'reason', 'corrected_by', 'corrected_at'],
      adjRows,
      500,
    );

    // Pressing issues (~6000 * scale) + pressing_issue_lines
    const issueRows = [];
    const issuePlans = [];
    for (let i = 0; i < issuesTarget; i++) {
      const src = allSources[i % allSources.length];
      if (src.remaining < 10) continue;
      // Leave some stock remaining on recent sources (~8%) so pressing stock tab has live items
      const keepFactor = src.readyDayOff <= 10 && rng.chance(0.45) ? 0.5 : 0.92;
      const take = Math.max(10, Math.min(src.remaining, Math.floor(src.remaining * keepFactor)));
      src.remaining -= take;

      const issueDayOff = Math.max(0, src.readyDayOff - rng.int(0, Math.min(3, src.readyDayOff)));
      const issuedAt = bangkokIso(bangkokDateOffset(endDate, issueDayOff), rng.int(8, 16), rng.int(0, 59));
      const isBreeze = src.om.pType.destination === 'kiln';
      const isPendingGlaze = !isBreeze && issueDayOff <= 5 && rng.chance(0.5);

      issuePlans.push({
        src,
        om: src.om,
        take,
        issueDayOff,
        issuedAt,
        isBreeze,
        isPendingGlaze,
      });

      issueRows.push({
        request_id: `bench-piss-${seed}-${i + 1}`,
        request_payload: JSON.stringify({ order_id: src.om.id, pieces: take }),
        type_id: src.om.pType.id,
        order_id: src.om.id,
        destination: src.om.pType.destination,
        confirmed_ready: true,
        pooled: false,
        issued_by: user.id,
        issued_at: issuedAt,
        finishing_ready: !isPendingGlaze,
        finishing_confirmed_pieces: !isPendingGlaze ? take : null,
        finishing_clay: src.om.pType.clay,
      });
    }

    const issueIds = await batchInsertReturningIds(
      client,
      'pressing_issues',
      [
        'request_id', 'request_payload', 'type_id', 'order_id', 'destination',
        'confirmed_ready', 'pooled', 'issued_by', 'issued_at',
        'finishing_ready', 'finishing_confirmed_pieces', 'finishing_clay',
      ],
      issueRows,
      500,
    );

    const issueLineRows = [];
    for (let i = 0; i < issueIds.length; i++) {
      issuePlans[i].issueId = issueIds[i];
      issueLineRows.push({
        issue_id: issueIds[i],
        source_id: issuePlans[i].src.id,
        pieces: issuePlans[i].take,
        allocation: 'order',
      });
    }
    await batchInsert(client, 'pressing_issue_lines', ['issue_id', 'source_id', 'pieces', 'allocation'], issueLineRows, 500);

    // -------------------------------------------------------------------------
    // STAGE 3: GLAZING (glazing_batches, glazing_batch_workers)
    // -------------------------------------------------------------------------
    console.log('[bench:seed] Seeding Stage 3: Glazing Batches...');
    const glazingRows = [];
    const glazingMeta = [];
    const kilnReadyPool = []; // { orderId, om, issueId, batchId|null, pieces, readyDayOff }

    for (const ip of issuePlans) {
      if (ip.isBreeze) {
        if (!ip.isPendingGlaze) {
          kilnReadyPool.push({
            orderId: ip.om.id,
            om: ip.om,
            issueId: ip.issueId,
            batchId: null,
            pieces: ip.take,
            readyDayOff: ip.issueDayOff,
            remaining: ip.take,
          });
        }
        continue;
      }
      if (ip.isPendingGlaze) continue;
      // Create 1-2 glazing batches per color issue
      const split = ip.take >= 80 && rng.chance(0.28) ? 2 : 1;
      let left = ip.take;
      for (let b = 0; b < split; b++) {
        const bp = b === split - 1 ? left : Math.floor(left / 2);
        left -= bp;
        if (bp <= 0) continue;
        const pWaste = Math.min(Math.floor(bp * 0.03), rng.int(0, 4));
        const gWaste = Math.min(Math.floor((bp - pWaste) * 0.04), rng.int(0, 5));
        const good = bp - pWaste - gWaste;
        const workedOff = Math.max(0, ip.issueDayOff - rng.int(0, Math.min(2, ip.issueDayOff)));
        const workedOn = bangkokDateOffset(endDate, workedOff);
        glazingMeta.push({ ip, workedOff, good });
        glazingRows.push({
          issue_id: ip.issueId,
          worked_on: workedOn,
          pieces: bp,
          pressing_waste: pWaste,
          glazing_waste: gWaste,
          good_pieces: good,
          clay: ip.om.pType.clay,
          pieces_per_sqm: ip.om.pType.pieces_per_sqm ?? 50,
          recorded_by: user.id,
          recorded_at: bangkokIso(workedOn, rng.int(9, 17), rng.int(0, 59)),
        });
      }
    }

    const batchIds = await batchInsertReturningIds(
      client,
      'glazing_batches',
      [
        'issue_id', 'worked_on', 'pieces', 'pressing_waste', 'glazing_waste',
        'good_pieces', 'clay', 'pieces_per_sqm', 'recorded_by', 'recorded_at',
      ],
      glazingRows,
      500,
    );

    const workerRows = [];
    for (let i = 0; i < batchIds.length; i++) {
      const gm = glazingMeta[i];
      const w1 = rng.pick(employees);
      let w2 = rng.pick(employees);
      if (w2.id === w1.id && employees.length > 1) w2 = employees[(employees.indexOf(w1) + 1) % employees.length];
      workerRows.push({ batch_id: batchIds[i], employee_id: w1.id });
      if (w2.id !== w1.id) workerRows.push({ batch_id: batchIds[i], employee_id: w2.id });

      if (gm.good > 0) {
        kilnReadyPool.push({
          orderId: gm.ip.om.id,
          om: gm.ip.om,
          issueId: gm.ip.issueId,
          batchId: batchIds[i],
          pieces: gm.good,
          readyDayOff: gm.workedOff,
          remaining: gm.good,
        });
      }
    }
    await batchInsert(client, 'glazing_batch_workers', ['batch_id', 'employee_id'], workerRows, 1000);

    // -------------------------------------------------------------------------
    // STAGE 4 & 5: KILN WORKFLOW, QC DOCUMENTS, ALLOCATIONS, MESH & ROUND IMAGES
    // -------------------------------------------------------------------------
    console.log('[bench:seed] Seeding Stage 4 & 5: Kiln Rounds, QC Documents, Allocations & Round Images...');
    const roundsTarget = Math.round(1500 * scale);
    const qcDocsTarget = Math.round(2500 * scale);

    // Sort kilnReadyPool oldest -> newest
    kilnReadyPool.sort((a, b) => b.readyDayOff - a.readyDayOff);

    let nextModelId = 1;
    const plans = [];
    const reservations = [];
    const rounds = [];
    const qcs = [];
    const repairReady = [];
    const allocations = [];
    const qcDocuments = [];

    const kilnSourcesUsed = new Map(); // sourceId -> { orderId, typeId }
    const kilnDebitsRows = [];
    const kilnAllocRows = [];
    const kilnRoundImgRows = [];
    const meshEntryRows = [];
    const finishedStockPool = []; // track stock allocations for Stage 6 finished_stock_movements
    const orderAllocatedTotal = new Map();

    let nextRoundImgId = 1;
    let qcDocSeq = 1;
    let poolPtr = 0;

    const kilnWorkers = employees.slice(0, Math.min(12, employees.length)).map((e) => ({
      id: e.id,
      code: e.code,
      name: `${e.prefix || ''} ${e.first_name} ${e.last_name}`.trim(),
      active: true,
    }));

    for (let r = 0; r < roundsTarget && poolPtr < kilnReadyPool.length; r++) {
      const kilnId = ACTIVE_KILN_IDS[r % ACTIVE_KILN_IDS.length];
      const rail = (Math.floor(r / ACTIVE_KILN_IDS.length) % 2) + 1;
      const isLiveFiring = r >= roundsTarget - 4;
      const loadsPerRound = r < qcDocsTarget - roundsTarget ? 2 : 1;

      const roundLoads = [];
      let roundStartDayOff = totalDays;

      for (let l = 0; l < loadsPerRound && poolPtr < kilnReadyPool.length; l++) {
        const src = kilnReadyPool[poolPtr++];
        if (src.remaining <= 0) continue;
        const pieces = src.remaining;
        src.remaining = 0;
        const sourceId = `order:${src.orderId}`;
        kilnSourcesUsed.set(sourceId, { orderId: src.orderId, typeId: src.om.pType.id });

        const fireDayOff = isLiveFiring ? 0 : Math.max(1, src.readyDayOff - rng.int(0, Math.min(2, src.readyDayOff)));
        roundStartDayOff = Math.min(roundStartDayOff, fireDayOff);

        const planId = nextModelId++;
        const resId = nextModelId++;
        const loadId = nextModelId++;
        const temp = src.om.color?.temperature_c ? Number(src.om.color.temperature_c) : 1180;
        const dateStr = bangkokDateOffset(endDate, fireDayOff);

        plans.push({
          id: planId,
          sourceId,
          kilnId,
          rail,
          date: dateStr,
          pieces,
          unit: 'pieces',
          input: pieces,
          temperature: temp,
        });
        reservations.push({
          id: resId,
          planId,
          sourceId,
          kilnId,
          rail,
          pieces,
          status: 'loaded',
        });
        kilnDebitsRows.push({
          reservation_id: resId,
          source_id: sourceId,
          issue_id: src.issueId,
          batch_id: src.batchId,
          pieces,
          status: 'loaded',
        });
        roundLoads.push({
          id: loadId,
          reservationId: resId,
          sourceId,
          pieces,
          criteria: {
            colorTempMin: src.om.color?.temperature_c ? Number(src.om.color.temperature_c) : null,
            colorTempMax: src.om.color?.temperature_max_c ? Number(src.om.color.temperature_max_c) : null,
            atmosphere: src.om.color?.atmosphere_code ?? null,
          },
          _om: src.om,
        });
      }

      if (!roundLoads.length) continue;

      const roundId = nextModelId++;
      const startDateStr = bangkokDateOffset(endDate, Math.min(totalDays - 1, roundStartDayOff));
      const startedAt = bangkokIso(startDateStr, rng.int(7, 11), rng.int(0, 55));
      const stoppedAt = isLiveFiring ? undefined : addHoursBangkok(startedAt, 14);
      const withdrawnAt = isLiveFiring ? undefined : addHoursBangkok(startedAt, 26);
      const unloadedAt = isLiveFiring ? undefined : addHoursBangkok(startedAt, 32);

      const roundTemp = roundLoads[0]._om.color?.temperature_c ? Number(roundLoads[0]._om.color.temperature_c) : 1180;
      const roundAtm = roundLoads[0]._om.color?.atmosphere_code ?? 'O';

      const logs = [
        { id: nextModelId++, at: addHoursBangkok(startedAt, 4), temperature: Math.round(roundTemp * 0.55), cone: rng.pick(CONES), note: 'เร่งไฟช่วงต้น' },
        { id: nextModelId++, at: addHoursBangkok(startedAt, 9), temperature: Math.round(roundTemp * 0.88), cone: rng.pick(CONES), note: 'ใกล้จุดสุก' },
        { id: nextModelId++, at: addHoursBangkok(startedAt, 13), temperature: roundTemp, cone: rng.pick(CONES), note: 'ได้อุณหภูมิและโคนตามแผน' },
      ];

      let unloadSummary;
      if (!isLiveFiring) {
        const imageIds = [];
        if (imagesEnabled && webpPoolPhoto.length) {
          const photoCount = rng.chance(0.35) ? 2 : 1; // avg ~1.35 photos/round => ~2,025 photos at 1x
          for (let p = 0; p < photoCount; p++) {
            const imgId = nextRoundImgId++;
            imageIds.push(imgId);
            kilnRoundImgRows.push({
              id: imgId,
              round_id: roundId,
              position: p + 1,
              bytes: rng.pick(webpPoolPhoto),
              created_at: unloadedAt,
            });
          }
        }
        unloadSummary = {
          overall: rng.pick(UNLOAD_OVERALLS),
          colorResult: rng.pick(UNLOAD_COLORS),
          note: 'นำกระเบื้องออกจากเตาเรียบร้อย',
          imageIds,
          recordedAt: unloadedAt,
          recordedBy: user.username,
        };
      }

      const cleanLoads = roundLoads.map(({ _om, ...rest }) => rest);
      rounds.push({
        id: roundId,
        kilnId,
        rail,
        temperature: roundTemp,
        atmosphere: roundAtm,
        startedAt,
        ...(stoppedAt ? { stoppedAt } : {}),
        ...(withdrawnAt ? { withdrawnAt } : {}),
        ...(unloadedAt ? { unloadedAt } : {}),
        ...(unloadSummary ? { unloadSummary } : {}),
        logs,
        loads: cleanLoads,
      });

      // Leave the most recent ~15 unloaded rounds as qcCandidates (pending QC!)
      const isPendingCandidate = !isLiveFiring && r >= roundsTarget - 19;
      if (isLiveFiring || isPendingCandidate) continue;

      // Create QC Documents + QC entries + Allocations for each load
      const leaveUnallocated = r >= roundsTarget - 35;
      for (const rl of roundLoads) {
        if (qcDocuments.length >= qcDocsTarget && r > roundsTarget - 50) break;
        const om = rl._om;
        const identity = om.product?.id ?? `type:${om.pType.id}`;
        const groupKey = JSON.stringify([
          roundId,
          identity,
          om.pType.id,
          om.pType.clay_type_id ?? om.pType.clay,
          om.pType.clay_color_id ?? om.pType.clay_color ?? null,
          om.color?.id ?? null,
        ]);

        const docId = nextModelId++;
        const docNumber = `QC-2569-${String(qcDocSeq++).padStart(6, '0')}`;
        const qcAt = addHoursBangkok(unloadedAt, rng.int(2, 16));
        const itemName = om.product
          ? `${om.product.product_code} · ${om.product.name}${om.requiresMesh ? ' · ติดตาข่าย' : ''}`
          : `${om.pType.width}×${om.pType.length} ${om.pType.name ?? ''}`.trim();

        const totalIn = rl.pieces;
        const waste = Math.max(0, Math.min(totalIn - 1, Math.round(totalIn * (0.04 + rng.next() * 0.06))));
        const underfired = rng.chance(0.35) ? Math.min(totalIn - waste - 1, Math.max(0, Math.round(totalIn * 0.03))) : 0;
        const touchup = rng.chance(0.35) ? Math.min(totalIn - waste - underfired - 1, Math.max(0, Math.round(totalIn * 0.03))) : 0;
        const aPlus = Math.max(0, totalIn - waste - underfired - touchup);

        const defects = [];
        if (waste > 0) {
          const d1 = rng.pick(SYMPTOM_NAMES);
          if (waste >= 4 && rng.chance(0.5)) {
            const p1 = Math.ceil(waste * 0.6);
            let d2 = rng.pick(SYMPTOM_NAMES);
            if (d2 === d1) d2 = SYMPTOM_NAMES[(SYMPTOM_NAMES.indexOf(d1) + 1) % SYMPTOM_NAMES.length];
            defects.push({ name: d1, pieces: p1 }, { name: d2, pieces: waste - p1 });
          } else {
            defects.push({ name: d1, pieces: waste });
          }
        }

        // Split into 2 confirmed entries ~40% of the time so entries ~= 3,500 at 1x
        const splitEntries = aPlus >= 20 && rng.chance(0.4) ? 2 : 1;
        const entries = [];
        let leftA = aPlus;
        let leftW = waste;
        let leftU = underfired;
        let leftT = touchup;

        for (let eIdx = 0; eIdx < splitEntries; eIdx++) {
          const isLast = eIdx === splitEntries - 1;
          const eA = isLast ? leftA : Math.floor(leftA / 2);
          const eW = isLast ? leftW : Math.floor(leftW / 2);
          const eU = isLast ? leftU : 0;
          const eT = isLast ? leftT : 0;
          leftA -= eA; leftW -= eW; leftU -= eU; leftT -= eT;

          const eDefects = eW > 0
            ? (isLast ? defects.map((d, idx) => ({ name: d.name, pieces: idx === 0 ? Math.max(1, eW - (defects[1] ? Math.min(d.pieces, Math.floor(eW / 2)) : 0)) : Math.max(1, eW - Math.max(1, eW - Math.min(d.pieces, Math.floor(eW / 2)))) })) : [{ name: defects[0]?.name ?? 'ร้าวหลัง', pieces: eW }])
            : [];
          // Normalize eDefects sum to exactly eW
          if (eW > 0) {
            const sumDef = eDefects.reduce((s, d) => s + d.pieces, 0);
            if (sumDef !== eW) eDefects.splice(0, eDefects.length, { name: defects[0]?.name ?? 'ร้าวหลัง', pieces: eW });
          }

          const qcId = nextModelId++;
          const entryAt = eIdx === 0 ? qcAt : addHoursBangkok(qcAt, 2);
          qcs.push({
            id: qcId,
            loadId: rl.id,
            at: entryAt,
            counts: { 'A+': eA, 'A-': 0, B: 0, waste: eW, underfired: eU, touchup: eT },
            defects: eDefects,
            note: 'ผลคัดคุณภาพตามใบ QC',
          });

          if (eU > 0 && rng.chance(0.25)) repairReady.push({ qcId, kind: 'underfired', pieces: eU });
          if (eT > 0 && rng.chance(0.25)) repairReady.push({ qcId, kind: 'touchup', pieces: eT });

          entries.push({
            id: nextModelId++,
            status: 'confirmed',
            at: entryAt,
            workers: [rng.pick(kilnWorkers)],
            note: '',
            lines: [{
              loadId: rl.id,
              counts: { 'A+': eA, waste: eW, underfired: eU, touchup: eT },
              defects: eDefects,
              qcId,
            }],
            recordedBy: user.username,
            confirmedBy: user.username,
            confirmedAt: entryAt,
          });

          // Allocations for A+ (order first up to customerPieces, remainder to stock)
          if (eA > 0 && !leaveUnallocated) {
            const allocAt = addHoursBangkok(entryAt, 1);
            let remainingA = eA;
            if (om.isCustomer && om.customerPieces) {
              const already = orderAllocatedTotal.get(om.id) ?? 0;
              const need = Math.max(0, om.customerPieces - already);
              const forOrder = Math.min(remainingA, need);
              if (forOrder > 0) {
                const allocId = nextModelId++;
                orderAllocatedTotal.set(om.id, already + forOrder);
                allocations.push({ id: allocId, qcId, grade: 'A+', pieces: forOrder, destination: 'order', at: allocAt });
                kilnAllocRows.push({
                  id: allocId,
                  qc_id: qcId,
                  order_id: om.id,
                  type_id: om.pType.id,
                  clay: om.pType.clay,
                  color_id: om.color?.id ?? null,
                  color_name: om.color?.name ?? null,
                  grade: 'A+',
                  destination: 'order',
                  pieces: forOrder,
                  recorded_at: allocAt,
                  recorded_by: user.id,
                });
                // Mesh completion for ~85% of mesh order allocations
                if (om.requiresMesh && rng.chance(0.85)) {
                  const sig = JSON.stringify([
                    'workflow', allocId, qcId, om.id, om.pType.id, om.pType.clay,
                    om.color?.id ?? null, om.color?.name ?? null, 'A+', om.product?.id ?? null,
                  ]);
                  meshEntryRows.push({
                    order_id: om.id,
                    pieces: forOrder,
                    lines: JSON.stringify([{ key: `workflow:${allocId}`, pieces: forOrder, signature: sig }]),
                    recorded_by: user.id,
                    recorded_at: addHoursBangkok(allocAt, 6),
                  });
                }
                remainingA -= forOrder;
              }
            }
            if (remainingA > 0) {
              const allocId = nextModelId++;
              allocations.push({ id: allocId, qcId, grade: 'A+', pieces: remainingA, destination: 'stock', at: allocAt });
              kilnAllocRows.push({
                id: allocId,
                qc_id: qcId,
                order_id: om.id,
                type_id: om.pType.id,
                clay: om.pType.clay,
                color_id: om.color?.id ?? null,
                color_name: om.color?.name ?? null,
                grade: 'A+',
                destination: 'stock',
                pieces: remainingA,
                recorded_at: allocAt,
                recorded_by: user.id,
              });
              finishedStockPool.push({
                productId: om.product?.id ?? null,
                typeId: om.pType.id,
                clay: om.pType.clay,
                colorId: om.color?.id ?? null,
                colorName: om.color?.name ?? null,
                grade: 'A+',
                pieces: remainingA,
                at: allocAt,
              });
            }
          }
        }

        qcDocuments.push({
          id: docId,
          number: docNumber,
          groupKey,
          roundId,
          createdAt: qcAt,
          createdBy: user.username,
          version: entries.length,
          loads: [{
            id: rl.id,
            sourceId: rl.sourceId,
            orderKey: rl.sourceId,
            reference: om.ref ?? `สั่งเก็บสต็อก #${om.id}`,
            name: itemName,
            clay: om.pType.clay,
            clayColor: om.pType.clay_color ?? null,
            color: om.color?.name ?? '',
            code: om.isCustomer ? 'OD' : 'OS',
          }],
          entries,
          reports: [],
          corrections: [],
        });
      }
    }

    // Add 10 upcoming kiln plans in next 7 days so Planner tab looks alive
    for (let u = 0; u < 10 && poolPtr < kilnReadyPool.length; u++) {
      const src = kilnReadyPool[poolPtr++];
      if (src.remaining <= 0) continue;
      const sourceId = `order:${src.orderId}`;
      kilnSourcesUsed.set(sourceId, { orderId: src.orderId, typeId: src.om.pType.id });
      const kilnId = ACTIVE_KILN_IDS[u % ACTIVE_KILN_IDS.length];
      const rail = (u % 2) + 1;
      const futureDate = bangkokDateOffset(endDate, -(u % 6));
      plans.push({
        id: nextModelId++,
        sourceId,
        kilnId,
        rail,
        date: futureDate,
        pieces: src.remaining,
        unit: 'pieces',
        input: src.remaining,
        temperature: 1180,
      });
    }

    // Persist kiln relational projections + JSONB state
    const kilnSourceRows = [...kilnSourcesUsed.entries()].map(([source_id, v]) => ({
      source_id,
      order_id: v.orderId,
      type_id: v.typeId,
    }));
    await batchInsert(client, 'kiln_workflow_sources', ['source_id', 'order_id', 'type_id'], kilnSourceRows, 500);
    await batchInsert(
      client,
      'kiln_workflow_debits',
      ['reservation_id', 'source_id', 'issue_id', 'batch_id', 'pieces', 'status'],
      kilnDebitsRows,
      500,
    );
    await batchInsert(
      client,
      'kiln_workflow_allocations',
      ['id', 'qc_id', 'order_id', 'type_id', 'clay', 'color_id', 'color_name', 'grade', 'destination', 'pieces', 'recorded_at', 'recorded_by'],
      kilnAllocRows,
      500,
    );
    if (kilnRoundImgRows.length) {
      await batchInsert(client, 'kiln_round_images', ['id', 'round_id', 'position', 'bytes', 'created_at'], kilnRoundImgRows, 25);
      await client.query(`SELECT setval(pg_get_serial_sequence('kiln_round_images', 'id'), (SELECT max(id) FROM kiln_round_images))`);
    }
    if (meshEntryRows.length) {
      await batchInsert(client, 'tile_mesh_entries', ['order_id', 'pieces', 'lines', 'recorded_by', 'recorded_at'], meshEntryRows, 500);
    }

    const kilns = [1, 2, 3, 4, 5, 6, 7, 8].map((kId) => ({
      id: kId,
      name: `เตา ${kId}`,
      capacitySqm: 30,
      rails: 2,
      active: kId !== 5 && kId !== 7,
    }));
    const finalKilnState = {
      version: 1,
      nextId: nextModelId,
      items: [],
      kilns,
      plans,
      reservations,
      rounds,
      qcs,
      repairReady,
      allocations,
      stockGrades: ['A+'],
      railsReady: [],
      qcDocuments,
    };
    const finalStateJson = JSON.stringify(finalKilnState);
    const kilnStateBytes = Buffer.byteLength(finalStateJson, 'utf8');
    const revision = Math.max(1, kilnEventsTarget);
    await client.query(
      'UPDATE kiln_workflow_state SET revision = $1, state = $2::jsonb WHERE id = 1',
      [revision, finalStateJson],
    );

    // Insert controlled number of kiln_workflow_events (default 150) with full before/after state
    // so GET /api/kiln/state exercises the REAL 100-event diff path without filling disk!
    console.log(`[bench:seed] Writing ${kilnEventsTarget} kiln_workflow_events (single state JSON = ${(kilnStateBytes / 1024 / 1024).toFixed(2)} MB)...`);
    if (kilnEventsTarget > 0) {
      const beforeClone = { ...finalKilnState, nextId: finalKilnState.nextId - 1 };
      const beforeJson = JSON.stringify(beforeClone);
      for (let ev = 1; ev <= kilnEventsTarget; ev++) {
        const evDate = bangkokDateOffset(endDate, Math.max(0, Math.floor((kilnEventsTarget - ev) / 4)));
        const evAt = bangkokIso(evDate, 9 + (ev % 9), ev % 60);
        await client.query(
          `INSERT INTO kiln_workflow_events(request_id, payload, revision, actor, recorded_at, before_state, after_state)
           VALUES($1, $2::jsonb, $3, $4, $5, $6::jsonb, $7::jsonb)`,
          [
            `bench-kiln-ev-${seed}-${ev}`,
            JSON.stringify({ revision: ev - 1, command: { op: 'qc-draft-confirm', seq: ev } }),
            ev,
            user.username,
            evAt,
            beforeJson,
            finalStateJson,
          ],
        );
      }
    }

    // -------------------------------------------------------------------------
    // STAGE 6: STOCK HUB (150 items + 80 images + ~6,000 general + ~1,500 finished movements)
    // -------------------------------------------------------------------------
    console.log('[bench:seed] Seeding Stage 6: Stock Hub & Finished Stock Movements...');
    const stockItemsTarget = 150;
    const generalMovementsTarget = Math.round(6000 * scale);
    const finishedMovementsTarget = Math.round(1500 * scale);

    const unitsByCat = {
      FUEL: ['ลิตร', 'ถัง', 'กิโลกรัม'],
      SUPPLIES: ['ชิ้น', 'กล่อง', 'คู่', 'ม้วน'],
      CHEMICALS: ['ลิตร', 'กิโลกรัม', 'แกลลอน'],
      PARTS: ['ชิ้น', 'ชุด', 'เส้น', 'ตลับ'],
    };
    const itemNamePrefixes = {
      FUEL: ['น้ำมันดีเซล', 'แก๊ส LPG', 'น้ำมันหล่อลื่น', 'จาระบีทนความร้อน', 'น้ำมันไฮดรอลิก'],
      SUPPLIES: ['ถุงมือผ้า', 'ไม้กวาดดอกหญ้า', 'หน้ากากกันฝุ่น', 'เทปกาวใส', 'ถุงพลาสติกแพ็ค', 'ฟิล์มยืดพันพาเลท'],
      CHEMICALS: ['น้ำยาเคลือบเงา', 'กาวติดตาข่าย', 'โซเดียมซิลิเกต', 'น้ำยาล้างแม่พิมพ์', 'สีผงเซรามิก'],
      PARTS: ['สายพานเครื่องปั๊ม', 'ตลับลูกปืน 6205', 'น็อตสแตนเลส M10', 'หัวเผาแก๊สเตา', 'เทอร์โมคัปเปิล Type-S', 'ซีลยางกันฝุ่น'],
    };

    const stockItemRows = [];
    const catSeq = new Map();
    for (let i = 0; i < stockItemsTarget; i++) {
      const cat = stockCategories[i % stockCategories.length];
      const seq = (catSeq.get(cat.code) ?? 0) + 1;
      catSeq.set(cat.code, seq);
      const prefixes = itemNamePrefixes[cat.code] ?? ['วัสดุโรงงาน'];
      const units = unitsByCat[cat.code] ?? ['ชิ้น'];
      const name = `${prefixes[seq % prefixes.length]} รุ่น ${String(seq).padStart(2, '0')}`;
      const minQty = rng.int(5, 30);
      stockItemRows.push({
        category_id: cat.id,
        code: `${cat.code}-${String(seq).padStart(3, '0')}`,
        name,
        tags: `${cat.code.toLowerCase()},โรงงาน`,
        unit: rng.pick(units),
        quantity: 0,
        min_quantity: minQty,
        location: `ชั้น ${['A', 'B', 'C', 'D'][i % 4]}-${String((i % 12) + 1).padStart(2, '0')}`,
        note: 'รายการจำลองมาตรฐานโรงงาน',
        active: true,
        created_by: user.id,
      });
    }
    const stockItemIds = await batchInsertReturningIds(
      client,
      'stock_items',
      ['category_id', 'code', 'name', 'tags', 'unit', 'quantity', 'min_quantity', 'location', 'note', 'active', 'created_by'],
      stockItemRows,
      200,
    );

    if (imagesEnabled && webpPoolSmall.length) {
      const stockImgRows = [];
      for (let i = 0; i < Math.min(80, stockItemIds.length); i++) {
        const buf = rng.pick(webpPoolSmall);
        stockImgRows.push({
          item_id: stockItemIds[i],
          content_type: 'image/webp',
          image_data: buf,
          byte_size: buf.length,
        });
      }
      await batchInsert(client, 'stock_item_images', ['item_id', 'content_type', 'image_data', 'byte_size'], stockImgRows, 25);
    }

    // Generate general stock movements chronologically per item to guarantee balance_after >= 0
    const itemBal = new Map(stockItemIds.map((id) => [id, 0]));
    const stockMovRows = [];
    // Initial stock-in for every item on day 0
    for (let i = 0; i < stockItemIds.length; i++) {
      const id = stockItemIds[i];
      const initQty = i < 15 ? rng.int(3, 12) : rng.int(40, 150); // leave first 15 near/below min for alerts
      itemBal.set(id, initQty);
      const dt = bangkokIso(bangkokDateOffset(endDate, totalDays - 1), 8, 30);
      stockMovRows.push({
        item_id: id,
        movement_type: 'in',
        quantity_delta: initQty,
        balance_after: initQty,
        occurred_at: dt,
        employee_id: rng.pick(employees).id,
        department: 'แผนกคลังสินค้า',
        reference: `PO-INIT-${String(i + 1).padStart(3, '0')}`,
        note: 'รับเข้าสต็อกตั้งต้น',
        recorded_by: user.id,
        recorded_at: dt,
      });
    }

    const movSchedule = [];
    for (let i = 0; i < generalMovementsTarget; i++) {
      movSchedule.push({
        dayOff: rng.int(0, totalDays - 2),
        hour: rng.int(7, 17),
        minute: rng.int(0, 59),
        itemIdx: rng.int(0, stockItemIds.length - 1),
      });
    }
    movSchedule.sort((a, b) => b.dayOff - a.dayOff || a.hour - b.hour || a.minute - b.minute);

    for (let i = 0; i < movSchedule.length; i++) {
      const m = movSchedule[i];
      const itemId = stockItemIds[m.itemIdx];
      const cur = itemBal.get(itemId);
      const isLowTarget = m.itemIdx < 15;
      let type = rng.chance(0.62) ? 'out' : (rng.chance(0.92) ? 'in' : 'adjust');
      let delta = 0;
      if (type === 'out') {
        if (cur <= (isLowTarget ? 1 : 8)) {
          type = 'in';
          delta = isLowTarget ? rng.int(2, 6) : rng.int(15, 60);
        } else {
          delta = -rng.int(1, Math.min(12, cur));
        }
      } else if (type === 'in') {
        delta = isLowTarget ? rng.int(2, 8) : rng.int(10, 50);
      } else {
        delta = cur > 5 && rng.chance(0.5) ? -1 : 1;
      }
      const after = cur + delta;
      itemBal.set(itemId, after);
      const dt = bangkokIso(bangkokDateOffset(endDate, m.dayOff), m.hour, m.minute);
      stockMovRows.push({
        item_id: itemId,
        movement_type: type,
        quantity_delta: delta,
        balance_after: after,
        occurred_at: dt,
        employee_id: rng.pick(employees).id,
        department: rng.pick(DEPARTMENTS),
        reference: type === 'in' ? `GR-${String(i + 1).padStart(5, '0')}` : `REQ-${String(i + 1).padStart(5, '0')}`,
        note: type === 'in' ? 'รับของเข้าคลัง' : type === 'out' ? 'เบิกใช้งานหน้างาน' : 'ปรับยอดตรวจนับ',
        recorded_by: user.id,
        recorded_at: dt,
      });
    }
    await batchInsert(
      client,
      'stock_movements',
      ['item_id', 'movement_type', 'quantity_delta', 'balance_after', 'occurred_at', 'employee_id', 'department', 'reference', 'note', 'recorded_by', 'recorded_at'],
      stockMovRows,
      500,
    );
    // Sync stock_items.quantity with final balance
    for (const [id, qty] of itemBal.entries()) {
      await client.query('UPDATE stock_items SET quantity = $1 WHERE id = $2', [qty, id]);
    }

    // Finished stock movements (~1,500 * scale) respecting finished stock pool balances
    const finishedBalByKey = new Map();
    for (const f of finishedStockPool) {
      const fk = `${f.productId ?? ''}|${f.typeId}|${f.clay}|${f.colorId ?? ''}|${f.grade}`;
      const existing = finishedBalByKey.get(fk) ?? { ...f, balance: 0 };
      existing.balance += f.pieces;
      finishedBalByKey.set(fk, existing);
    }
    const finishedKeys = [...finishedBalByKey.values()];
    const finMovRows = [];
    if (finishedKeys.length) {
      for (let i = 0; i < finishedMovementsTarget; i++) {
        const bucket = finishedKeys[i % finishedKeys.length];
        const dayOff = rng.int(0, Math.min(totalDays - 5, 300));
        const dt = bangkokIso(bangkokDateOffset(endDate, dayOff), rng.int(8, 17), rng.int(0, 59));
        let type = rng.chance(0.75) ? 'out' : 'opening';
        let delta = 0;
        if (type === 'out') {
          if (bucket.balance >= 10) {
            delta = -rng.int(5, Math.min(40, Math.floor(bucket.balance * 0.5)));
          } else {
            type = 'opening';
            delta = rng.int(30, 120);
          }
        } else {
          delta = rng.int(20, 100);
        }
        bucket.balance += delta;
        finMovRows.push({
          product_id: bucket.productId,
          type_id: bucket.typeId,
          clay: bucket.clay,
          color_id: bucket.colorId,
          color_name: bucket.colorName,
          grade: bucket.grade,
          movement_type: type,
          pieces_delta: delta,
          occurred_at: dt,
          employee_id: rng.pick(employees).id,
          department: 'แผนกคลังสินค้า',
          reference: `FS-${String(i + 1).padStart(5, '0')}`,
          note: type === 'out' ? 'เบิกจ่ายสินค้าสำเร็จ' : 'ยอดยกมาสต็อกกระเบื้อง',
          recorded_by: user.id,
          recorded_at: dt,
        });
      }
      await batchInsert(
        client,
        'finished_stock_movements',
        ['product_id', 'type_id', 'clay', 'color_id', 'color_name', 'grade', 'movement_type', 'pieces_delta', 'occurred_at', 'employee_id', 'department', 'reference', 'note', 'recorded_by', 'recorded_at'],
        finMovRows,
        500,
      );
    }

    // -------------------------------------------------------------------------
    // AUDIT LOG (~40,000 * scale)
    // -------------------------------------------------------------------------
    console.log('[bench:seed] Seeding Audit Log...');
    const auditTarget = Math.round(40000 * scale);
    const auditActions = [
      'บันทึกยอดปั๊ม', 'เบิกดินปั๊ม', 'บันทึกชุดงานชุบเคลือบ', 'งานเตา start',
      'งานเตา unload-summary', 'งานเตา qc-draft-confirm', 'รับเข้าสต็อก',
      'เบิกออกสต็อก', 'บันทึกวัตถุดิบดิน', 'ยืนยันติดตาข่าย',
    ];
    const auditRows = [];
    for (let i = 0; i < auditTarget; i++) {
      const dayOff = Math.floor(((auditTarget - 1 - i) / auditTarget) * totalDays);
      const dt = bangkokIso(bangkokDateOffset(endDate, dayOff), rng.int(7, 19), rng.int(0, 59), rng.int(0, 59));
      auditRows.push({
        actor: user.username,
        action: auditActions[i % auditActions.length],
        target: `#${i + 1}`,
        created_at: dt,
      });
    }
    await batchInsert(client, 'audit', ['actor', 'action', 'target', 'created_at'], auditRows, 1000);

    console.log('[bench:seed] Running ANALYZE...');
    await client.query('ANALYZE');

    const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(2));
    const { rows: dbSizeRows } = await client.query(`SELECT pg_database_size(current_database())::bigint AS bytes`);
    const summary = {
      generatedAt: new Date().toISOString(),
      database: dbName,
      scale,
      seed,
      imagesEnabled,
      endDate,
      totalDays,
      elapsedSec,
      databaseBytes: Number(dbSizeRows[0].bytes),
      databaseMb: Number((Number(dbSizeRows[0].bytes) / 1024 / 1024).toFixed(2)),
      kilnSingleStateBytes: kilnStateBytes,
      kilnSingleStateMb: Number((kilnStateBytes / 1024 / 1024).toFixed(2)),
      kilnProjected10kEventsGb: Number(((kilnStateBytes * 2 * 10_000) / 1024 / 1024 / 1024).toFixed(2)),
      counts: {
        raw_clay_documents: rawDocRows.length,
        raw_clay_images: rawImgRows.length,
        raw_clay_revisions: rawRevRows.length,
        pressing_orders: orderIds.length,
        pressing_entries: entryIds.length,
        pressing_entry_adjustments: adjRows.length,
        pressing_issues: issueIds.length,
        glazing_batches: batchIds.length,
        kiln_rounds: rounds.length,
        kiln_round_images: kilnRoundImgRows.length,
        qc_documents: qcDocuments.length,
        qc_records: qcs.length,
        kiln_allocations: kilnAllocRows.length,
        kiln_workflow_events: kilnEventsTarget,
        tile_mesh_entries: meshEntryRows.length,
        stock_items: stockItemIds.length,
        stock_movements: stockMovRows.length,
        finished_stock_movements: finMovRows.length,
        audit: auditRows.length,
      },
    };

    console.log(JSON.stringify(summary, null, 2));
    if (outPath) {
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));
    }
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[bench:seed] FAILED:', err);
  process.exit(1);
});
