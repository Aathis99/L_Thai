import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import sharp from 'sharp';
import { createApplication } from '../app.js';
import { workspaceRoot } from '../config.js';
import { migrate, PERMISSIONS } from '../database.js';
import { readExecutiveOverview } from '../executive/store.js';
import { createPgPool, DEMO_ACCOUNTS } from '../runtime-env.js';
import {
  assertDemoDatabaseTarget,
  bangkokDateShift,
  bangkokIso,
  bangkokNowParts,
  createDemoRng,
} from './safety.js';
import {
  DEMO_BOXES,
  DEMO_CARRIERS,
  DEMO_CLAY_COLORS,
  DEMO_COLORS,
  DEMO_CUSTOMERS,
  DEMO_DEFECTS,
  DEMO_DESTINATIONS,
  DEMO_EMPLOYEES,
  DEMO_POSITIONS,
  DEMO_PRODUCTS,
  DEMO_STOCK_CATEGORIES,
  DEMO_STOCK_ITEMS,
  DEMO_SUPPLIERS,
} from './seed-data.js';

interface CliArgs {
  envFile?: string;
  confirmDb?: string;
  reset: boolean;
  seed: number;
}

function parseCliArgs(argv: string[]): CliArgs {
  const result: CliArgs = { reset: false, seed: 20261213 };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--reset') {
      result.reset = true;
    } else if ((token === '--env' || token === '--env-file') && argv[i + 1]) {
      result.envFile = argv[++i];
    } else if (token === '--confirm-db' && argv[i + 1]) {
      result.confirmDb = argv[++i];
    } else if (token === '--seed' && argv[i + 1]) {
      result.seed = Number(argv[++i]) || 20261213;
    }
  }
  return result;
}

async function makeTinyWebp(rgb: [number, number, number]): Promise<Buffer> {
  return sharp({
    create: {
      width: 96,
      height: 96,
      channels: 3,
      background: { r: rgb[0], g: rgb[1], b: rgb[2] },
    },
  })
    .webp({ quality: 72 })
    .toBuffer();
}

async function makeTinyPngBase64(rgb: [number, number, number]): Promise<string> {
  const buf = await sharp({
    create: {
      width: 96,
      height: 64,
      channels: 3,
      background: { r: rgb[0], g: rgb[1], b: rgb[2] },
    },
  })
    .png()
    .toBuffer();
  return buf.toString('base64');
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.envFile) {
    const resolvedEnv = resolve(workspaceRoot, args.envFile);
    dotenv.config({ path: resolvedEnv, override: true, quiet: true });
  } else {
    dotenv.config({ path: resolve(workspaceRoot, '.env'), quiet: true });
  }

  const dbUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  const target = assertDemoDatabaseTarget(dbUrl, args.confirmDb);
  console.log(`[demo:seed] Target DB verified: ${target.database} @ ${target.host}:${target.port}`);

  const pool = createPgPool({
    ...process.env,
    DATABASE_URL: dbUrl,
    DATABASE_URL_POOLED: dbUrl,
    PG_POOL_MAX: '6',
  });

  const startedAt = Date.now();
  const rng = createDemoRng(args.seed);
  const randInt = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)];

  if (args.reset) {
    console.log('[demo:seed] Resetting public schema on demo database...');
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  }
  await migrate(pool);

  const { server } = createApplication(pool, {
    origins: ['http://127.0.0.1'],
    internalHosts: ['127.0.0.1'],
    secureCookies: false,
    demoMode: true,
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}/api`;
  let sessionCookie = '';

  const api = async (
    path: string,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
    body?: unknown,
  ): Promise<{ status: number; body: any }> => {
    const isBuf = Buffer.isBuffer(body);
    const headers: Record<string, string> = {
      Origin: 'http://127.0.0.1',
    };
    if (sessionCookie) headers.Cookie = sessionCookie;
    if (body !== undefined) {
      headers['Content-Type'] = isBuf ? 'image/webp' : 'application/json';
    }
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : isBuf ? new Uint8Array(body) : JSON.stringify(body),
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) {
      const m = setCookie.match(/session=([a-f0-9]{64})/);
      if (m) sessionCookie = `session=${m[1]}`;
    }
    const json = await response.json().catch(() => ({}));
    return { status: response.status, body: json };
  };

  const mustOk = async (
    label: string,
    path: string,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
    body?: unknown,
  ) => {
    const res = await api(path, method, body);
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`[demo:seed] ${label} (${method} ${path}) failed ${res.status}: ${JSON.stringify(res.body)}`);
    }
    return res.body;
  };

  try {
    // -----------------------------------------------------------------------
    // 1. DEMO USERS & ROLES
    // -----------------------------------------------------------------------
    const adminDef = DEMO_ACCOUNTS[0];
    const staffDef = DEMO_ACCOUNTS[1];

    const setupState = await mustOk('check setup', '/setup');
    if (setupState.required) {
      await mustOk('setup admin', '/setup', 'POST', {
        username: adminDef.username,
        name: 'ผู้บริหารระบบทดลอง',
        password: adminDef.password,
      });
    }
    await mustOk('login admin', '/login', 'POST', {
      username: adminDef.username,
      password: adminDef.password,
    });

    const staffPermissions = Object.keys(PERMISSIONS).filter(
      (p) =>
        !p.startsWith('users.') &&
        !p.startsWith('roles.') &&
        !p.startsWith('positions.') &&
        !p.startsWith('sessions.') &&
        !p.startsWith('employee_selection.') &&
        p !== 'employees.delete' &&
        p !== 'audit.read',
    );
    const staffRole = await mustOk('create staff role', '/roles', 'POST', {
      name: 'เจ้าหน้าที่ปฏิบัติการทดลอง',
      permissions: staffPermissions,
    });
    await mustOk('create staff user', '/users', 'POST', {
      username: staffDef.username,
      name: 'เจ้าหน้าที่บันทึกหน้างาน (จำลอง)',
      role_id: staffRole.id,
      password: staffDef.password,
      active: true,
    });

    // -----------------------------------------------------------------------
    // 2. POSITIONS & 30 SYNTHETIC EMPLOYEES
    // -----------------------------------------------------------------------
    const posIdByName = new Map<string, number>();
    for (const posName of DEMO_POSITIONS) {
      const created = await mustOk(`pos ${posName}`, '/positions', 'POST', { name: posName });
      posIdByName.set(posName, created.id);
    }

    const opEmpIds: number[] = [];
    const qcEmpIds: number[] = [];
    const shipEmpIds: number[] = [];
    for (const emp of DEMO_EMPLOYEES) {
      const created = await mustOk(`emp ${emp.code}`, '/employees', 'POST', {
        code: emp.code,
        prefix: emp.prefix,
        first_name: emp.first_name,
        last_name: emp.last_name,
        department: emp.department,
        position_id: posIdByName.get(emp.position),
        active: true,
      });
      if (emp.position === 'พนักงานปฏิบัติการ' || emp.position === 'หัวหน้าผลิต') opEmpIds.push(created.id);
      if (emp.position === 'เจ้าหน้าที่ QC') qcEmpIds.push(created.id);
      if (emp.position === 'คลังและจัดส่ง') shipEmpIds.push(created.id);
    }
    const allWorkerIds = [...opEmpIds, ...qcEmpIds, ...shipEmpIds];
    console.log(`[demo:seed] Master positions (${DEMO_POSITIONS.length}) & employees (${DEMO_EMPLOYEES.length}) ready.`);

    // -----------------------------------------------------------------------
    // 3. CLAY TYPES, CLAY COLORS, SUPPLIERS, COLOR CHART, BOXES, PRODUCTS
    // -----------------------------------------------------------------------
    const rawInit = await mustOk('raw-clay state', '/raw-clay/state');
    let rawRev: number = rawInit.revision;
    const clayTypes = rawInit.clay_types as Array<{ id: number; code: string; name: string }>;
    const clayByCode = {
      WHITE: clayTypes.find((c) => c.code === 'WHITE')!,
      RED: clayTypes.find((c) => c.code === 'RED')!,
      LATERITE: clayTypes.find((c) => c.code === 'LATERITE')!,
      COLORED: clayTypes.find((c) => c.code === 'COLORED')!,
    };

    const rawCmd = async (action: string, payload: unknown) => {
      const res = await mustOk(`raw-clay ${action}`, '/raw-clay/action', 'POST', {
        requestId: randomUUID(),
        revision: rawRev,
        action,
        payload,
      });
      if (res.revision != null) rawRev = res.revision;
      return res;
    };
    const millCmd = async (action: string, payload: unknown) => {
      const res = await mustOk(`milling ${action}`, '/raw-clay/milling/action', 'POST', {
        requestId: randomUUID(),
        revision: rawRev,
        action,
        payload,
      });
      if (res.revision != null) rawRev = res.revision;
      return res;
    };

    const supCmd = async (action: string, payload: unknown) => {
      const res = await mustOk(`raw-clay supplier ${action}`, '/raw-clay/suppliers/action', 'POST', {
        requestId: randomUUID(),
        revision: rawRev,
        action,
        payload,
      });
      if (res.revision != null) rawRev = res.revision;
      return res;
    };

    const supplierIds: number[] = [];
    for (const sup of DEMO_SUPPLIERS) {
      const created = await supCmd('create', { name: sup.name });
      const createdSup = (created.suppliers as any[]).find((s) => s.name === sup.name);
      assert.ok(createdSup, `supplier ${sup.name} not found`);
      supplierIds.push(createdSup.id);
      if (!sup.accepting) {
        await supCmd('set-accepting', {
          id: createdSup.id,
          version: createdSup.version,
          accepting: false,
          reason: 'หยุดรับซื้อชั่วคราว (ข้อมูลจำลอง)',
        });
      }
    }
    const activeSupplierIds = supplierIds.slice(0, 3);

    const clayColorIds: number[] = [];
    for (const cc of DEMO_CLAY_COLORS) {
      const res = await mustOk(`clay color ${cc.code}`, '/catalog/clay-colors', 'POST', {
        code: cc.code,
        name: cc.name,
        notes: cc.notes,
        active: true,
      });
      clayColorIds.push(Number(res.id ?? res.color?.id));
    }

    const colorIds: number[] = [];
    for (const col of DEMO_COLORS) {
      const created = await mustOk(`color ${col.name}`, '/color-chart', 'POST', {
        name: col.name,
        note: col.note,
      });
      colorIds.push(created.id);
      await pool.query('UPDATE color_chart_entries SET atmosphere_code = $1 WHERE id = $2', [
        col.atmosphere,
        created.id,
      ]);
      await mustOk(`color temp ${col.name}`, `/color-chart/${created.id}/reference-temperature`, 'PUT', {
        temperature_c: col.tempMin,
        temperature_max_c: col.tempMax,
      });
      const swatch = await makeTinyWebp(col.rgb);
      await mustOk(`color img ${col.name}`, `/color-chart/${created.id}/image`, 'PUT', swatch);
    }

    const boxIds: number[] = [];
    for (const box of DEMO_BOXES) {
      const created = await mustOk(`box ${box.code}`, '/catalog/boxes', 'POST', box);
      boxIds.push(created.id);
    }

    interface SeededProduct {
      id: number;
      code: string;
      name: string;
      mounting_type: 'mesh' | null;
      recommend_bisque: boolean;
      pieces_per_rack: number;
      pieces_per_box: number;
    }
    const products: SeededProduct[] = [];
    for (const prod of DEMO_PRODUCTS) {
      const created = await mustOk(`product ${prod.code}`, '/catalog/products', 'POST', {
        product_code: prod.code,
        name: prod.name,
        shape: prod.shape,
        size_1: prod.size_1,
        size_2: prod.size_2,
        size_unit: prod.size_unit,
        thickness_mm: prod.thickness_mm,
        mounting_type: prod.mounting_type,
        box_type_id: boxIds[prod.box_index],
        pieces_per_box_domestic: prod.pieces_per_box_domestic,
        pieces_per_box_export: prod.pieces_per_box_export,
        packing_note: 'บรรจุมาตรฐานทดลอง (จำลอง)',
      });
      await mustOk(`product settings ${prod.code}`, `/catalog/products/${created.id}/production-settings`, 'POST', {
        expected_body_id: null,
        body_id: null,
        new_body_name: prod.body_name,
        production: {
          pieces_per_rack: prod.pieces_per_rack,
          rest_days: prod.rest_days,
          pieces_per_sqm: prod.pieces_per_sqm,
          recommend_bisque: prod.recommend_bisque,
        },
      });
      const img = await makeTinyWebp(prod.rgb);
      await mustOk(`product img ${prod.code}`, `/catalog/products/${created.id}/image`, 'PUT', img);
      products.push({
        id: created.id,
        code: prod.code,
        name: prod.name,
        mounting_type: prod.mounting_type,
        recommend_bisque: prod.recommend_bisque,
        pieces_per_rack: prod.pieces_per_rack,
        pieces_per_box: prod.pieces_per_box_domestic,
      });
    }

    const stdProducts = products.filter((p) => !p.mounting_type && !p.recommend_bisque && !p.code.startsWith('DM-LT'));
    const meshProducts = products.filter((p) => p.mounting_type === 'mesh');
    const unglazedProducts = products.filter((p) => p.code.startsWith('DM-LT'));

    console.log(
      `[demo:seed] Catalog ready: ${supplierIds.length} suppliers, ${colorIds.length} colors, ${boxIds.length} boxes, ${products.length} products.`,
    );

    // -----------------------------------------------------------------------
    // 4. GENERAL FACTORY STOCK (WITH LOW-STOCK & OUT-OF-STOCK ALERTS)
    // -----------------------------------------------------------------------
    const now = new Date();
    const nowBkk = bangkokNowParts(now);
    const today = nowBkk.ymd;
    const stockCatIds: number[] = [];
    for (const cat of DEMO_STOCK_CATEGORIES) {
      const created = await mustOk(`stock cat ${cat.code}`, '/stock/categories', 'POST', cat);
      stockCatIds.push(created.id);
    }
    for (let i = 0; i < DEMO_STOCK_ITEMS.length; i++) {
      const item = DEMO_STOCK_ITEMS[i];
      const created = await mustOk(`stock item ${item.code}`, '/stock/items', 'POST', {
        category_id: stockCatIds[item.catIndex],
        code: item.code,
        name: item.name,
        unit: item.unit,
        opening_quantity: item.opening,
        min_quantity: item.min,
      });
      const half = Math.max(1, Math.floor(item.consume / 2));
      const rest = item.consume - half;
      await mustOk(`stock move 1 ${item.code}`, '/stock/movements', 'POST', {
        item_id: created.id,
        movement_type: 'out',
        quantity: half,
        occurred_at: bangkokIso(bangkokDateShift(-14, now), 9 + (i % 6), 15),
        requester_employee_id: pick(opEmpIds),
        department: 'ฝ่ายผลิต',
        purpose: 'เบิกใช้งานประจำรอบผลิต (จำลอง)',
      });
      if (rest > 0) {
        await mustOk(`stock move 2 ${item.code}`, '/stock/movements', 'POST', {
          item_id: created.id,
          movement_type: 'out',
          quantity: rest,
          occurred_at: bangkokIso(bangkokDateShift(-2, now), 10 + (i % 5), 30),
          requester_employee_id: pick(opEmpIds),
          department: 'ฝ่ายผลิต',
          purpose: 'เบิกใช้หน้างานล่าสุด (จำลอง)',
        });
      }
    }

    // -----------------------------------------------------------------------
    // 5. 14-MONTH FULL-8-STAGE PRODUCTION & SHIPPING TIMELINE
    // -----------------------------------------------------------------------
    const evidencePng = await makeTinyPngBase64([220, 212, 198]);
    let kilnStateResp = await mustOk('kiln state init', '/kiln/state');
    let kilnRev: number = kilnStateResp.revision;
    let kilnCatalogVersion: string = kilnStateResp.catalogVersion;

    const km = async (command: Record<string, unknown>, refreshCatalog = false) => {
      if (refreshCatalog) {
        const cur = await mustOk('kiln state refresh', '/kiln/state');
        kilnRev = cur.revision;
        kilnCatalogVersion = cur.catalogVersion;
      }
      const res = await mustOk(`kiln ${String(command.op)}`, '/kiln/action', 'POST', {
        request_id: randomUUID(),
        revision: kilnRev,
        catalog_version: kilnCatalogVersion,
        command,
      });
      kilnRev = res.revision;
      if (res.catalogVersion) kilnCatalogVersion = res.catalogVersion;
      return res;
    };

    // Build chronological schedule from 420 days ago up to today (current Bangkok hour)
    interface CycleSpec {
      daysAgo: number;
      hour: number;
      allFourClays: boolean;
      clayIndex: number;
      includeRework: boolean;
      includeStockOut: boolean;
      markReceived: boolean;
      partialMesh?: boolean;
      tag: string;
    }

    const cycles: CycleSpec[] = [];
    // Months -14..-2: 14 chronological cycles spanning every month back 14 months (covering previous year & quarter deltas!)
    let cIdx = 0;
    const historicalDays = [420, 390, 365, 340, 310, 280, 250, 220, 190, 160, 130, 100, 70, 42];
    for (const d of historicalDays) {
      cycles.push({
        daysAgo: d,
        hour: 9 + (cIdx % 5),
        allFourClays: d === 365 || d === 190 || d === 100 || d === 42,
        clayIndex: cIdx % 4,
        includeRework: d === 190 || d === 42,
        includeStockOut: cIdx % 3 === 0,
        markReceived: true,
        tag: `H${String(cIdx + 1).padStart(2, '0')}`,
      });
      cIdx++;
    }
    // Recent 30 days (days -30..-2): 8 cycles covering last month, last week, this week!
    for (const d of [28, 22, 16, 12, 9, 6, 4, 2]) {
      cycles.push({
        daysAgo: d,
        hour: 9 + (cIdx % 6),
        allFourClays: d === 22 || d === 9 || d === 4,
        clayIndex: cIdx % 4,
        includeRework: d === 12 || d === 4,
        includeStockOut: d % 4 === 0,
        markReceived: d >= 4,
        tag: `R${String(d).padStart(2, '0')}`,
      });
      cIdx++;
    }
    // Yesterday (daysAgo = 1): 1 full 4-clay cycle establishing opening balances for today
    cycles.push({
      daysAgo: 1,
      hour: 10,
      allFourClays: true,
      clayIndex: 0,
      includeRework: false,
      includeStockOut: true,
      markReceived: true,
      tag: 'Y1',
    });

    // Today (daysAgo = 0): 3 hourly pulses with >= 2 hours headroom before now & before midnight!
    const maxStartHour = Math.max(0, Math.min(21, nowBkk.hour - 2));
    const todayHours = [
      Math.max(0, Math.min(2, maxStartHour)),
      Math.max(0, Math.floor(maxStartHour * 0.55)),
      maxStartHour,
    ];
    const uniqueTodayHours = [...new Set(todayHours)].sort((a, b) => a - b);
    uniqueTodayHours.forEach((h, idx) => {
      cycles.push({
        daysAgo: 0,
        hour: h,
        allFourClays: idx === 0,
        clayIndex: idx % 4,
        includeRework: idx === uniqueTodayHours.length - 1,
        includeStockOut: idx === 0,
        markReceived: idx < uniqueTodayHours.length - 1,
        partialMesh: idx === uniqueTodayHours.length - 1,
        tag: `T${idx + 1}`,
      });
    });

    const clayCodes = ['WHITE', 'RED', 'LATERITE', 'COLORED'] as const;
    const canonicalClayName: Record<(typeof clayCodes)[number], string> = {
      WHITE: 'ขาว',
      RED: 'แดง',
      LATERITE: 'ศิลาแลง',
      COLORED: 'สี',
    };

    let billSeq = 1;
    let kilnCursor = 0;

    console.log(`[demo:seed] Seeding ${cycles.length} chronological 8-stage cycles spanning 420 days up to ${today} ${String(nowBkk.hour).padStart(2, '0')}:00...`);

    for (let idx = 0; idx < cycles.length; idx++) {
      const spec = cycles[idx];
      const ymd = bangkokDateShift(-spec.daysAgo, now);
      const baseHour = spec.daysAgo === 0 ? Math.min(spec.hour, Math.max(0, nowBkk.hour - 2)) : Math.min(spec.hour, 16);
      const maxTodayMin = Math.max(0, nowBkk.hour * 60 + nowBkk.minute - 1);
      const ts = (minuteOffset: number) => {
        let totalMin = Math.min(23 * 60 + 59, baseHour * 60 + minuteOffset);
        if (spec.daysAgo === 0 && totalMin > maxTodayMin) {
          totalMin = maxTodayMin;
        }
        return bangkokIso(ymd, Math.floor(totalMin / 60), totalMin % 60);
      };

      const claysForCycle: Array<(typeof clayCodes)[number]> = spec.allFourClays
        ? ['WHITE', 'RED', 'LATERITE', 'COLORED']
        : [clayCodes[spec.clayIndex]];

      // Seasonal wave multiplier (so monthly/yearly charts have realistic peaks & dips!)
      const wave = 0.8 + 0.35 * Math.sin((idx / 6) * Math.PI);

      // --- STAGE 1 & 2: RAW CLAY RECEIPT -> ISSUE -> MILLING BATCH -> ISSUE TO PRESSING ---
      for (let ci = 0; ci < claysForCycle.length; ci++) {
        const code = claysForCycle[ci];
        const ct = clayByCode[code];
        const clayColorId = code === 'COLORED' ? clayColorIds[idx % clayColorIds.length] : null;
        const supId = activeSupplierIds[(idx + ci) % activeSupplierIds.length];
        const recvKg = Math.round((750 + randInt(50, 350)) * wave);
        const issueRawKg = Math.round(recvKg * (0.68 + rng() * 0.14));
        const varianceKg = randInt(-14, 9);
        const outputKg = Math.max(100, issueRawKg + varianceKg);
        const toPressKg = Math.round(outputKg * (0.72 + rng() * 0.14));
        const billNo = `DM-${spec.tag}-${String(billSeq++).padStart(4, '0')}`;

        const recDraft = await rawCmd('save', {
          kind: 'receipt',
          data: {
            clayTypeId: ct.id,
            clayColorId,
            supplierId: supId,
            employeeId: pick(opEmpIds),
            billNumber: billNo,
            documentDate: ymd,
            tradeName: `CLAY-${code}-${(idx % 3) + 1}`,
            netKg: String(recvKg),
            occurredAt: ts(2 + ci * 2),
            missingNote: 'รับดินจำลองเข้ากอง',
          },
          images: [{ data: evidencePng, contentType: 'image/png' }],
        });
        await rawCmd('confirm', { id: recDraft.document.id });

        const issDraft = await rawCmd('save', {
          kind: 'issue',
          data: {
            clayTypeId: ct.id,
            clayColorId,
            supplierId: supId,
            employeeId: pick(opEmpIds),
            quantityKg: String(issueRawKg),
            occurredAt: ts(10 + ci * 2),
            notes: `เบิกเข้าโม่รอบ ${spec.tag}`,
          },
        });
        const issConf = await rawCmd('confirm', { id: issDraft.document.id });

        await millCmd('confirm', {
          kind: 'batch',
          data: {
            sourceIssueIds: [issConf.document.id],
            employeeId: pick(opEmpIds),
            occurredAt: ts(18 + ci * 2),
            outputKg: String(outputKg),
            varianceReason:
              varianceKg === 0
                ? ''
                : varianceKg < 0
                  ? 'สูญเสียระหว่างโม่และล้างบ่อ'
                  : 'เติมน้ำและเศษดินคืนเข้าโม่',
          },
        });

        await millCmd('confirm', {
          kind: 'issue',
          data: {
            clayTypeId: ct.id,
            clayColorId,
            employeeId: pick(opEmpIds),
            occurredAt: ts(26 + ci * 2),
            quantityKg: String(toPressKg),
            notes: `ส่งดินโม่แผนกปั๊มรอบ ${spec.tag}`,
          },
        });
      }

      // --- STAGE 3..8: PRODUCTION ORDERS, PRESSING, GLAZING/BISQUE, KILN, QC, MESH, STOCK, SHIPPING ---
      // Build 1..4 order items covering the cycle's clay(s) and routes!
      const itemsSpec: Array<{
        route: 'glazed' | 'bisque_mesh' | 'unglazed' | 'stock';
        code: (typeof clayCodes)[number];
        clayColorId: number | null;
        product: SeededProduct;
        colorId: number | null;
        qty: number;
      }> = [];

      for (let ci = 0; ci < claysForCycle.length; ci++) {
        const code = claysForCycle[ci];
        const clayColorId = code === 'COLORED' ? clayColorIds[idx % clayColorIds.length] : null;
        const route: 'glazed' | 'bisque_mesh' | 'unglazed' | 'stock' =
          code === 'RED'
            ? 'bisque_mesh'
            : code === 'LATERITE'
              ? 'unglazed'
              : code === 'COLORED'
                ? 'stock'
                : 'glazed';
        const product =
          route === 'bisque_mesh'
            ? meshProducts[idx % meshProducts.length]
            : route === 'unglazed'
              ? unglazedProducts[idx % unglazedProducts.length]
              : stdProducts[(idx + ci) % stdProducts.length];
        const qty = Math.max(80, Math.round((160 + randInt(0, 120)) * wave / 10) * 10);
        itemsSpec.push({
          route,
          code,
          clayColorId,
          product,
          colorId: route === 'unglazed' ? null : colorIds[(idx + ci * 3) % colorIds.length],
          qty,
        });
      }

      const odItems = itemsSpec.filter((x) => x.route !== 'stock');
      const osItems = itemsSpec.filter((x) => x.route === 'stock');

      const createdOrders: Array<{
        orderId: number;
        spec: (typeof itemsSpec)[number];
      }> = [];

      if (odItems.length > 0) {
        const grp = await mustOk(`order OD ${spec.tag}`, '/pressing/order-groups', 'POST', {
          request_id: randomUUID(),
          purpose: 'customer',
          customer_reference: `OD-${ymd.replace(/-/g, '').slice(2)}-${spec.tag}`,
          customer_name: DEMO_CUSTOMERS[idx % DEMO_CUSTOMERS.length],
          items: odItems.map((it) => ({
            product_id: it.product.id,
            clay_type_id: clayByCode[it.code].id,
            ...(it.clayColorId ? { clay_color_id: it.clayColorId } : {}),
            color_id: it.colorId,
            production_destination: it.route === 'unglazed' ? 'kiln' : 'color',
            customer_pieces: it.qty,
            allowance_percent: 15,
          })),
        });
        (grp.order_ids as number[]).forEach((oid, i) => {
          createdOrders.push({ orderId: oid, spec: odItems[i] });
        });
      }

      if (osItems.length > 0) {
        const grpOs = await mustOk(`order OS ${spec.tag}`, '/pressing/order-groups', 'POST', {
          request_id: randomUUID(),
          purpose: 'stock',
          customer_reference: `OS-${ymd.replace(/-/g, '').slice(2)}-${spec.tag}`,
          items: osItems.map((it) => ({
            product_id: it.product.id,
            clay_type_id: clayByCode[it.code].id,
            ...(it.clayColorId ? { clay_color_id: it.clayColorId } : {}),
            color_id: it.colorId,
            production_destination: 'color',
            target_pieces: it.qty,
          })),
        });
        (grpOs.order_ids as number[]).forEach((oid, i) => {
          createdOrders.push({ orderId: oid, spec: osItems[i] });
        });
      }

      // Press & stamp entries
      const entryIds: number[] = [];
      for (const co of createdOrders) {
        const pressQty = Math.round(co.spec.qty * 1.15);
        const fullRacks = Math.floor(pressQty / co.spec.product.pieces_per_rack);
        const loosePieces = pressQty % co.spec.product.pieces_per_rack;
        const ent = await mustOk(`press ${spec.tag}`, '/pressing/entries', 'POST', {
          request_id: randomUUID(),
          order_id: co.orderId,
          pressed_on: ymd,
          employee_id: pick(opEmpIds),
          full_racks: fullRacks,
          loose_pieces: loosePieces,
        });
        entryIds.push(ent.id);
      }
      if (entryIds.length > 0) {
        await pool.query('UPDATE pressing_entries SET recorded_at = $1 WHERE id = ANY($2::int[])', [
          ts(32),
          entryIds,
        ]);
      }

      // Fetch type_id & source_id directly from DB (fast!)
      const orderIds = createdOrders.map((c) => c.orderId);
      const sourceRows = (
        await pool.query(
          `SELECT s.id AS source_id, e.order_id, o.type_id, e.pieces::integer AS pieces
           FROM pressing_entries e
           JOIN pressing_stock_sources s ON s.entry_id = e.id
           JOIN pressing_orders o ON o.id = e.order_id
           WHERE e.id = ANY($1::int[])`,
          [entryIds],
        )
      ).rows as Array<{ source_id: number; order_id: number; type_id: number; pieces: number }>;

      const issueByOrderId = new Map<number, { issueId: number; pieces: number }>();
      const issueIds: number[] = [];
      for (const co of createdOrders) {
        const src = sourceRows.find((r) => Number(r.order_id) === co.orderId)!;
        const issueQty = Math.max(40, src.pieces - (co.spec.route === 'glazed' ? 10 : 0));
        const dest =
          co.spec.route === 'bisque_mesh'
            ? 'bisque'
            : co.spec.route === 'unglazed'
              ? 'kiln'
              : 'color';
        const iss = await mustOk(`press issue ${spec.tag}`, '/pressing/issues', 'POST', {
          request_id: randomUUID(),
          type_id: Number(src.type_id),
          order_id: co.orderId,
          destination: dest,
          confirmed_ready: true,
          lines: [
            {
              source_id: Number(src.source_id),
              allocation: co.spec.route === 'stock' ? 'general' : 'order',
              pieces: issueQty,
            },
          ],
        });
        issueIds.push(iss.id);
        issueByOrderId.set(co.orderId, { issueId: iss.id, pieces: issueQty });
      }
      if (issueIds.length > 0) {
        await pool.query('UPDATE pressing_issues SET issued_at = $1 WHERE id = ANY($2::int[])', [
          ts(36),
          issueIds,
        ]);
      }

      // Bisque Round 1 for bisque_mesh orders
      const bisqueOrders = createdOrders.filter((c) => c.spec.route === 'bisque_mesh');
      const glazingBatchIds: number[] = [];
      const readyForFinalKiln: Array<{ orderId: number; pieces: number; spec: (typeof itemsSpec)[number] }> = [];

      if (bisqueOrders.length > 0) {
        const kilnId = (kilnCursor++ % 4) + 1;
        const bPlans: Array<{ planId: number; pieces: number; orderId: number }> = [];
        for (const bo of bisqueOrders) {
          const pcs = issueByOrderId.get(bo.orderId)!.pieces;
          const kf = await km(
            { op: 'plan', sourceId: `bisque:${bo.orderId}`, kilnId, rail: 1, date: ymd, unit: 'pieces', input: pcs, pieces: pcs },
            true,
          );
          bPlans.push({ planId: kf.state.plans.at(-1).id, pieces: pcs, orderId: bo.orderId });
        }
        const started = await km({
          op: 'start',
          kilnId,
          rail: 1,
          at: ts(40),
          planLoads: bPlans.map((p) => ({ planId: p.planId, pieces: p.pieces })),
        });
        const bRound = started.state.rounds.at(-1);
        const bisqueResults = bRound.loads.map((ld: any) => {
          const waste = Math.max(2, Math.round(ld.pieces * 0.04));
          return { loadId: ld.id, goodPieces: ld.pieces - waste, wastePieces: waste };
        });
        await km({
          op: 'unload-summary',
          roundId: bRound.id,
          at: ts(46),
          overall: 'good',
          bisqueResults,
        });
        // Glaze from bisque outputs
        const bOutRows = (
          await pool.query('SELECT id, order_id, good_pieces::integer AS good_pieces FROM kiln_bisque_outputs WHERE round_id = $1', [
            bRound.id,
          ])
        ).rows as Array<{ id: number; order_id: number; good_pieces: number }>;
        for (const bo of bisqueOrders) {
          const bOut = bOutRows.find((r) => Number(r.order_id) === bo.orderId)!;
          const gWaste = Math.max(2, Math.round(bOut.good_pieces * 0.03));
          const good = bOut.good_pieces - gWaste;
          const gb = await mustOk(`glaze bisque ${spec.tag}`, '/finishing/glazing', 'POST', {
            request_id: randomUUID(),
            bisque_output_id: Number(bOut.id),
            worked_on: ymd,
            worker_ids: [pick(opEmpIds)],
            pieces: bOut.good_pieces,
            pressing_waste: 0,
            glazing_waste: gWaste,
            good_pieces: good,
          });
          glazingBatchIds.push(gb.id);
          readyForFinalKiln.push({ orderId: bo.orderId, pieces: good, spec: bo.spec });
        }
      }

      // Standard glazed & stock orders
      for (const co of createdOrders) {
        if (co.spec.route === 'bisque_mesh') continue;
        const iss = issueByOrderId.get(co.orderId)!;
        if (co.spec.route === 'unglazed') {
          readyForFinalKiln.push({ orderId: co.orderId, pieces: iss.pieces, spec: co.spec });
          continue;
        }
        const pWaste = Math.max(1, Math.round(iss.pieces * 0.02));
        const gWaste = Math.max(2, Math.round(iss.pieces * 0.03));
        const good = iss.pieces - pWaste - gWaste;
        const gb = await mustOk(`glaze ${spec.tag}`, '/finishing/glazing', 'POST', {
          request_id: randomUUID(),
          issue_id: iss.issueId,
          worked_on: ymd,
          worker_ids: [pick(opEmpIds), pick(opEmpIds)].filter((v, i, a) => a.indexOf(v) === i),
          pieces: iss.pieces,
          pressing_waste: pWaste,
          glazing_waste: gWaste,
          good_pieces: good,
        });
        glazingBatchIds.push(gb.id);
        readyForFinalKiln.push({ orderId: co.orderId, pieces: good, spec: co.spec });
      }
      if (glazingBatchIds.length > 0) {
        await pool.query('UPDATE glazing_batches SET recorded_at = $1 WHERE id = ANY($2::int[])', [
          ts(48),
          glazingBatchIds,
        ]);
      }

      // --- FINAL KILN ROUND ---
      const finalKilnId = (kilnCursor++ % 4) + 1;
      const finalRail = (idx % 2) + 1;
      const fPlans: Array<{ planId: number; pieces: number }> = [];
      let kfFinal: any = null;
      for (let fi = 0; fi < readyForFinalKiln.length; fi++) {
        const item = readyForFinalKiln[fi];
        kfFinal = await km(
          {
            op: 'plan',
            sourceId: `order:${item.orderId}`,
            kilnId: finalKilnId,
            rail: finalRail,
            date: ymd,
            unit: 'pieces',
            input: item.pieces,
            pieces: item.pieces,
          },
          fi === 0,
        );
        fPlans.push({ planId: kfFinal.state.plans.at(-1).id, pieces: item.pieces });
      }
      kfFinal = await km({
        op: 'start',
        kilnId: finalKilnId,
        rail: finalRail,
        at: ts(50),
        planLoads: fPlans,
      });
      const finalRound = kfFinal.state.rounds.at(-1);
      kfFinal = await km({
        op: 'unload-summary',
        roundId: finalRound.id,
        at: ts(56),
        overall: idx % 7 === 0 ? 'fair' : 'good',
        colorResult: idx % 9 === 0 ? 'slight' : 'match',
      });

      // --- STAGE 6: QC CONFIRM + ALLOCATIONS + OPTIONAL REWORK + MESH ---
      const shipLines: Array<Record<string, unknown>> = [];
      let firstReworkCandidate: {
        qcId: number;
        underfired: number;
        touchup: number;
        isStockOrder: boolean;
        remainingOrderNeed: number;
      } | null = null;
      const meshIds: number[] = [];

      for (const item of readyForFinalKiln) {
        const load = finalRound.loads.find((l: any) => l.sourceId === `order:${item.orderId}`);
        if (!load) continue;
        const total = Number(load.pieces);
        const underfired = spec.includeRework || idx % 3 === 0 ? Math.max(2, Math.round(total * 0.03)) : 0;
        const touchup = spec.includeRework || idx % 4 === 0 ? Math.max(2, Math.round(total * 0.025)) : 0;
        const wasteTotal = Math.max(3, Math.round(total * (0.04 + rng() * 0.04)));
        const aPlus = Math.max(10, total - underfired - touchup - wasteTotal);
        const adjWaste = total - aPlus - underfired - touchup;

        const d1 = Math.ceil(adjWaste * 0.6);
        const d2 = adjWaste - d1;
        const defectName1 = DEMO_DEFECTS[(idx + item.orderId) % DEMO_DEFECTS.length];
        const defectName2 = DEMO_DEFECTS[(idx + item.orderId + 3) % DEMO_DEFECTS.length];
        const defects =
          d2 > 0 && defectName1 !== defectName2
            ? [
                { name: defectName1, pieces: d1 },
                { name: defectName2, pieces: d2 },
              ]
            : adjWaste > 0
              ? [{ name: defectName1, pieces: adjWaste }]
              : [];

        kfFinal = await km({ op: 'qc-document-open', loadId: load.id });
        const doc = kfFinal.state.qcDocuments.find(
          (d: any) => d.roundId === finalRound.id && d.loads.some((x: any) => x.id === load.id),
        );
        const counts: Record<string, number> = {
          'A+': aPlus,
          underfired,
          touchup,
        };
        kfFinal = await km({
          op: 'qc-draft-save',
          documentId: doc.id,
          at: ts(60),
          workerIds: [pick(qcEmpIds)],
          lines: [{ loadId: load.id, counts, defects }],
        });
        const entryId = kfFinal.state.qcDocuments.find((d: any) => d.id === doc.id).entries.at(-1).id;
        kfFinal = await km({ op: 'qc-draft-confirm', documentId: doc.id, entryId });
        const qcRec = kfFinal.state.qcs.find((q: any) => q.loadId === load.id);

        if (item.spec.route === 'stock') {
          if (!firstReworkCandidate && (underfired > 0 || touchup > 0)) {
            firstReworkCandidate = { qcId: qcRec.id, underfired, touchup, isStockOrder: true, remainingOrderNeed: 0 };
          }
          await km({ op: 'allocate', qcId: qcRec.id, grade: 'A+', destination: 'stock', pieces: aPlus, at: ts(64) });
          // Ship ~45% of stock receipt via shipping transfer
          const shipFromStock = Math.max(10, Math.round(aPlus * 0.45));
          const typeRow = (
            await pool.query('SELECT type_id, product_id FROM pressing_orders WHERE id = $1', [item.orderId])
          ).rows[0];
          const boxes = Math.floor(shipFromStock / item.spec.product.pieces_per_box);
          const loose = shipFromStock % item.spec.product.pieces_per_box;
          shipLines.push({
            source_kind: 'finished_stock',
            product_id: Number(typeRow.product_id),
            type_id: Number(typeRow.type_id),
            clay: canonicalClayName[item.spec.code],
            color_id: item.spec.colorId,
            color_name: item.spec.colorId ? DEMO_COLORS[colorIds.indexOf(item.spec.colorId)]?.name : null,
            grade: 'A+',
            boxes,
            loose_pieces: loose,
            pieces: shipFromStock,
          });
        } else {
          const toOrder = Math.min(aPlus, item.spec.qty);
          const toStockSurplus = aPlus - toOrder;
          if (!firstReworkCandidate && (underfired > 0 || touchup > 0)) {
            firstReworkCandidate = {
              qcId: qcRec.id,
              underfired,
              touchup,
              isStockOrder: false,
              remainingOrderNeed: Math.max(0, item.spec.qty - toOrder),
            };
          }
          let allocId: number | null = null;
          if (toOrder > 0) {
            const allocRes = await km({
              op: 'allocate',
              qcId: qcRec.id,
              grade: 'A+',
              destination: 'order',
              pieces: toOrder,
              at: ts(64),
            });
            allocId = allocRes.state.allocations.at(-1).id;
          }
          if (toStockSurplus > 0) {
            await km({
              op: 'allocate',
              qcId: qcRec.id,
              grade: 'A+',
              destination: 'stock',
              pieces: toStockSurplus,
              at: ts(65),
            });
          }

          let shippable = toOrder;
          if (item.spec.product.mounting_type === 'mesh' && allocId && toOrder > 0) {
            const meshQty = spec.partialMesh ? Math.max(20, Math.floor(toOrder * 0.7)) : toOrder;
            const meshRes = await mustOk(`mesh ${spec.tag}`, '/finishing/mesh', 'POST', {
              request_id: randomUUID(),
              order_id: item.orderId,
              lines: [{ key: `workflow:${allocId}`, pieces: meshQty }],
            });
            meshIds.push(meshRes.id);
            shippable = meshQty;
          }

          // Ship 85%-100% of shippable order pieces (leaving some live pending orders on recent cycles)
          const shipQty = spec.daysAgo === 0 ? Math.max(20, Math.floor(shippable * 0.8)) : shippable;
          if (shipQty > 0) {
            const boxes = Math.floor(shipQty / item.spec.product.pieces_per_box);
            const loose = shipQty % item.spec.product.pieces_per_box;
            shipLines.push({
              source_kind: 'order',
              order_id: item.orderId,
              boxes,
              loose_pieces: loose,
              pieces: shipQty,
            });
          }
        }
      }

      if (meshIds.length > 0) {
        await pool.query('UPDATE tile_mesh_entries SET recorded_at = $1 WHERE id = ANY($2::int[])', [
          ts(68),
          meshIds,
        ]);
      }

      // Optional Route 4: Rework / Refire
      if (spec.includeRework && firstReworkCandidate) {
        const repPlans: Array<{ planId: number; pieces: number }> = [];
        if (firstReworkCandidate.underfired > 0) {
          await km({
            op: 'repair-ready',
            qcId: firstReworkCandidate.qcId,
            kind: 'underfired',
            pieces: firstReworkCandidate.underfired,
            at: ts(70),
          });
          const p = await km({
            op: 'plan',
            sourceId: `repair:${firstReworkCandidate.qcId}:underfired`,
            kilnId: 6,
            rail: 1,
            date: ymd,
            unit: 'pieces',
            input: firstReworkCandidate.underfired,
            pieces: firstReworkCandidate.underfired,
          });
          repPlans.push({ planId: p.state.plans.at(-1).id, pieces: firstReworkCandidate.underfired });
        }
        if (firstReworkCandidate.touchup > 0) {
          await km({
            op: 'repair-ready',
            qcId: firstReworkCandidate.qcId,
            kind: 'touchup',
            pieces: firstReworkCandidate.touchup,
            at: ts(71),
          });
          const p = await km({
            op: 'plan',
            sourceId: `repair:${firstReworkCandidate.qcId}:touchup`,
            kilnId: 6,
            rail: 1,
            date: ymd,
            unit: 'pieces',
            input: firstReworkCandidate.touchup,
            pieces: firstReworkCandidate.touchup,
          });
          repPlans.push({ planId: p.state.plans.at(-1).id, pieces: firstReworkCandidate.touchup });
        }
        if (repPlans.length > 0) {
          const repStart = await km({
            op: 'start',
            kilnId: 6,
            rail: 1,
            at: ts(72),
            planLoads: repPlans,
          });
          const repRound = repStart.state.rounds.at(-1);
          await km({
            op: 'unload-summary',
            roundId: repRound.id,
            at: ts(78),
            overall: 'good',
            colorResult: 'match',
          });
          for (let li = 0; li < repRound.loads.length; li++) {
            const ld = repRound.loads[li];
            const openRes = await km({ op: 'qc-document-open', loadId: ld.id });
            const doc = openRes.state.qcDocuments.find(
              (d: any) => d.roundId === repRound.id && d.loads.some((x: any) => x.id === ld.id),
            );
            const goodRep = Math.max(1, ld.pieces - 1);
            const wasteRep = ld.pieces - goodRep;
            const draftRes = await km({
              op: 'qc-draft-save',
              documentId: doc.id,
              at: ts(82),
              workerIds: [pick(qcEmpIds)],
              lines: [
                {
                  loadId: ld.id,
                  counts: { 'A+': goodRep, underfired: 0, touchup: 0 },
                  defects: wasteRep > 0 ? [{ name: 'สีเพี้ยน', pieces: wasteRep }] : [],
                },
              ],
            });
            // On the very last today cycle, leave the 2nd repair load as DRAFT QC so QC tab shows a live draft!
            if (!(spec.daysAgo === 0 && li === repRound.loads.length - 1 && repRound.loads.length > 1)) {
              const eId = draftRes.state.qcDocuments.find((d: any) => d.id === doc.id).entries.at(-1).id;
              const confRes = await km({ op: 'qc-draft-confirm', documentId: doc.id, entryId: eId });
              const rQc = confRes.state.qcs.find((q: any) => q.loadId === ld.id);
              if (!firstReworkCandidate.isStockOrder && firstReworkCandidate.remainingOrderNeed > 0) {
                const toOrdRep = Math.min(goodRep, firstReworkCandidate.remainingOrderNeed);
                if (toOrdRep > 0) {
                  await km({ op: 'allocate', qcId: rQc.id, grade: 'A+', destination: 'order', pieces: toOrdRep, at: ts(85) });
                  firstReworkCandidate.remainingOrderNeed -= toOrdRep;
                }
                const toStkRep = goodRep - toOrdRep;
                if (toStkRep > 0) {
                  await km({ op: 'allocate', qcId: rQc.id, grade: 'A+', destination: 'stock', pieces: toStkRep, at: ts(85) });
                }
              } else {
                await km({ op: 'allocate', qcId: rQc.id, grade: 'A+', destination: 'stock', pieces: goodRep, at: ts(85) });
              }
            }
          }
        }
      }

      // --- STAGE 8: SHIPPING TRANSFER ---
      if (shipLines.length > 0) {
        const tr = await mustOk(`ship transfer ${spec.tag}`, '/shipping/transfers', 'POST', {
          request_id: randomUUID(),
          transfer_at: ts(88),
          destination_name: DEMO_DESTINATIONS[idx % DEMO_DESTINATIONS.length],
          carrier_name: DEMO_CARRIERS[idx % DEMO_CARRIERS.length],
          shipping_cost: 2200 + randInt(0, 2800),
          requester_employee_id: pick(shipEmpIds),
          approver_employee_id: pick(opEmpIds),
          lampang_account_employee_id: pick(shipEmpIds),
          sender_employee_id: pick(shipEmpIds),
          note: `จัดส่งรอบจำลอง ${spec.tag}`,
          items: shipLines,
        });
        await mustOk(`ship confirm ${spec.tag}`, `/shipping/transfers/${tr.id}/confirm`, 'POST', {
          dispatched_at: ts(92),
        });
        if (spec.markReceived) {
          await mustOk(`ship receive ${spec.tag}`, `/shipping/transfers/${tr.id}/followup`, 'PATCH', {
            sales_bill_no: `INV-${ymd.replace(/-/g, '').slice(2)}-${String(idx + 1).padStart(3, '0')}`,
            sales_bill_date: ymd,
            received_on: ymd,
            received_at: ts(98),
            receiver_name: 'คลังปลายทาง (สมมติ)',
            mark_all_received: true,
          });
        }
      }

      // Direct finished stock out movement on periodic cycles
      if (spec.includeStockOut) {
        const ovShip = await mustOk(`ship overview for stock out ${spec.tag}`, '/shipping/overview');
        const availStock = (ovShip.stockQueue as any[]).find((s) => Number(s.balance) >= 25);
        if (availStock) {
          await mustOk(`stock fin out ${spec.tag}`, '/stock/finished/movements', 'POST', {
            movement_type: 'out',
            product_id: availStock.product_id,
            type_id: availStock.type_id,
            clay: availStock.clay,
            color_id: availStock.color_id,
            color_name: availStock.color_name,
            grade: availStock.grade,
            pieces: 10,
            occurred_at: ts(95),
            employee_id: pick(shipEmpIds),
            note: `เบิกตัวอย่างโชว์รูมรอบ ${spec.tag}`,
          });
        }
      }

      if ((idx + 1) % 10 === 0 || idx === cycles.length - 1) {
        console.log(`[demo:seed] Progress: ${idx + 1}/${cycles.length} cycles (${ymd})`);
      }
    }

    // -----------------------------------------------------------------------
    // 6. LIVE IN-PROGRESS WORK (PENDING MILLING QUEUE, ACTIVE FIRING KILNS, DRAFT TRANSFER)
    // -----------------------------------------------------------------------
    const liveAt = bangkokIso(today, Math.max(0, nowBkk.hour), Math.max(0, nowBkk.minute - 2));
    // 1 pending raw-clay issue waiting to be milled (for Milling Queue tab)
    const pendingRaw = await rawCmd('save', {
      kind: 'issue',
      data: {
        clayTypeId: clayByCode.WHITE.id,
        clayColorId: null,
        supplierId: activeSupplierIds[0],
        employeeId: pick(opEmpIds),
        quantityKg: '320',
        occurredAt: liveAt,
        notes: 'รอเข้าเครื่องโม่รอบถัดไป (จำลอง)',
      },
    });
    await rawCmd('confirm', { id: pendingRaw.document.id });

    // 2 active firing kilns (Kiln 4 Rail 1 & Kiln 8 Rail 1 — both active by default!)
    for (const activeKiln of [4, 8]) {
      const grpLive = await mustOk(`live order K${activeKiln}`, '/pressing/order-groups', 'POST', {
        request_id: randomUUID(),
        purpose: 'customer',
        customer_reference: `OD-LIVE-K${activeKiln}`,
        customer_name: DEMO_CUSTOMERS[activeKiln % DEMO_CUSTOMERS.length],
        items: [
          {
            product_id: stdProducts[activeKiln % stdProducts.length].id,
            clay_type_id: activeKiln === 4 ? clayByCode.WHITE.id : clayByCode.RED.id,
            color_id: colorIds[activeKiln % colorIds.length],
            production_destination: 'color',
            customer_pieces: 150,
            allowance_percent: 15,
          },
        ],
      });
      const liveOid = grpLive.order_ids[0] as number;
      const prod = stdProducts[activeKiln % stdProducts.length];
      const entLive = await mustOk(`live press K${activeKiln}`, '/pressing/entries', 'POST', {
        request_id: randomUUID(),
        order_id: liveOid,
        pressed_on: today,
        employee_id: pick(opEmpIds),
        full_racks: Math.floor(170 / prod.pieces_per_rack),
        loose_pieces: 170 % prod.pieces_per_rack,
      });
      const liveSrc = (
        await pool.query(
          `SELECT s.id AS source_id, o.type_id FROM pressing_entries e
           JOIN pressing_stock_sources s ON s.entry_id = e.id
           JOIN pressing_orders o ON o.id = e.order_id WHERE e.id = $1`,
          [entLive.id],
        )
      ).rows[0];
      const liveIss = await mustOk(`live issue K${activeKiln}`, '/pressing/issues', 'POST', {
        request_id: randomUUID(),
        type_id: Number(liveSrc.type_id),
        order_id: liveOid,
        destination: 'color',
        confirmed_ready: true,
        lines: [{ source_id: Number(liveSrc.source_id), allocation: 'order', pieces: 160 }],
      });
      await mustOk(`live glaze K${activeKiln}`, '/finishing/glazing', 'POST', {
        request_id: randomUUID(),
        issue_id: liveIss.id,
        worked_on: today,
        worker_ids: [pick(opEmpIds)],
        pieces: 160,
        pressing_waste: 3,
        glazing_waste: 5,
        good_pieces: 152,
      });
      const pl = await km(
        { op: 'plan', sourceId: `order:${liveOid}`, kilnId: activeKiln, rail: 1, date: today, unit: 'pieces', input: 152, pieces: 152 },
        true,
      );
      await km({
        op: 'start',
        kilnId: activeKiln,
        rail: 1,
        at: liveAt,
        planLoads: [{ planId: pl.state.plans.at(-1).id, pieces: 152 }],
      });
    }

    // 1 Draft shipping transfer (for Draft tab in Shipping)
    await mustOk('draft shipping transfer', '/shipping/transfers', 'POST', {
      request_id: randomUUID(),
      transfer_at: liveAt,
      destination_name: DEMO_DESTINATIONS[0],
      carrier_name: DEMO_CARRIERS[0],
      requester_employee_id: pick(shipEmpIds),
      note: 'ใบร่างรอตรวจสอบก่อนยืนยันจัดส่ง (จำลอง)',
      items: [
        {
          source_kind: 'manual',
          product_label: 'DM-SQ44 · 4×4 นิ้ว ตัวอย่างสีโชว์รูม',
          clay: 'ขาว',
          boxes: 1,
          loose_pieces: 10,
          pieces: 60,
        },
      ],
    });

    // -----------------------------------------------------------------------
    // 7. POST-SEED RECONCILIATION VERIFICATION (ALL 5 PRESETS × ALL 4 CLAYS)
    // -----------------------------------------------------------------------
    console.log('\n[demo:seed] Running Post-Seed Executive Overview Reconciliation...');
    const presets = ['today', 'week', 'month', 'quarter', 'year'] as const;
    const stageKeys = ['rawClay', 'milling', 'pressing', 'glazing', 'kiln', 'qc', 'finishedStock', 'shipping'] as const;

    for (const preset of presets) {
      const ov = await readExecutiveOverview(pool, { preset, clay: 'all', refresh: '1' }, now);
      for (const sk of stageKeys) {
        const s = ov.stages[sk];
        const calc = Math.round((s.opening + s.received - s.deducted - s.transferred) * 1000) / 1000;
        assert.equal(
          calc,
          s.closing,
          `Reconciliation mismatch [${preset}/${sk}]: ${s.opening}+${s.received}-${s.deducted}-${s.transferred}=${calc} != ${s.closing}`,
        );
      }
      const nonZeroTrend = ov.charts.trend.filter(
        (b) => b.pressedPieces > 0 || b.qcPassedPieces > 0 || b.deliveredPieces > 0,
      ).length;
      console.log(
        `  ✓ preset=${preset.padEnd(7)} | granularity=${ov.charts.granularity.padEnd(5)} | trendActive=${String(nonZeroTrend).padStart(2)}/${ov.charts.trend.length} | pressed=${ov.stages.pressing.received} | qcPass=${ov.charts.qcQuality.passRatePct ?? 0}% | ship=${ov.stages.shipping.received} | rawDelta=${ov.stages.rawClay.comparison.receivedDeltaPct ?? 'n/a'}%`,
      );
      assert.ok(nonZeroTrend > 0, `preset=${preset} must have active trend points`);
      assert.ok(ov.stages.pressing.received > 0, `preset=${preset} must have pressing pieces`);
      assert.ok(ov.charts.qcQuality.total > 0, `preset=${preset} must have QC donut data`);
      assert.ok(ov.charts.clayMix.slices.length === 4, `preset=${preset} must have 4 clay slices`);
    }

    for (const clay of ['แดง', 'ขาว', 'ศิลาแลง', 'สี'] as const) {
      const ov = await readExecutiveOverview(pool, { preset: 'year', clay, refresh: '1' }, now);
      assert.ok(ov.stages.pressing.received > 0, `clay=${clay} must have pressing data in year view`);
      console.log(
        `  ✓ clay=${clay.padEnd(8)} (year) | rawIn=${ov.stages.rawClay.received} kg | pressed=${ov.stages.pressing.received} pcs | qcTotal=${ov.charts.qcQuality.total} pcs`,
      );
    }

    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.log(`\n[demo:seed] Completed cleanly in ${elapsedSec}s! Accounts: demo_admin / demo_staff`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  }
}

main().catch((error) => {
  console.error('[demo:seed] FAILED:', error);
  process.exitCode = 1;
});
