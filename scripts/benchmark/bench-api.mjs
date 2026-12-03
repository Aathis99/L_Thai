import fs from 'node:fs';
import path from 'node:path';
import { assertBenchBaseUrl, createRng, parseArgs, percentile } from './safety.mjs';

const SLA_MS = {
  daily: 300,
  history: 1000,
  yearly: 2000,
};

async function login(baseUrl, username, password) {
  const res = await fetch(`${baseUrl}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: baseUrl },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Login failed (${res.status}): ${txt}`);
  }
  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
  const cookie = setCookie.map((c) => c.split(';')[0]).join('; ');
  if (!cookie) throw new Error('Login did not return session cookie');
  return cookie;
}

async function timedRequest(baseUrl, cookie, method, route, bodyObj = null) {
  const t0 = performance.now();
  const headers = { cookie, origin: baseUrl };
  let body;
  if (bodyObj !== null) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(bodyObj);
  }
  try {
    const res = await fetch(`${baseUrl}${route}`, { method, headers, body, signal: AbortSignal.timeout(45_000) });
    const buf = Buffer.from(await res.arrayBuffer());
    const ms = performance.now() - t0;
    return { ok: res.ok, status: res.status, ms, bytes: buf.length, text: res.ok ? null : buf.toString('utf8').slice(0, 200) };
  } catch (err) {
    return { ok: false, status: 0, ms: performance.now() - t0, bytes: 0, text: err.message };
  }
}

function summarizeLatencies(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    count: sorted.length,
    minMs: sorted.length ? Number(sorted[0].toFixed(1)) : 0,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: sorted.length ? Number(sorted[sorted.length - 1].toFixed(1)) : 0,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const baseUrl = assertBenchBaseUrl(args.url ?? process.env.BENCH_BASE_URL ?? 'http://127.0.0.1:3195');
  const username = args.user ?? process.env.BENCH_USER ?? 'qa_bench';
  const password = args.pass ?? process.env.BENCH_PASSWORD ?? 'BenchPass!2026';
  const sweepRuns = Math.max(2, Number(args['sweep-runs'] ?? 5));
  const durationSec = Math.max(10, Number(args.duration ?? 30));
  const vuList = String(args.vus ?? '1,10,25').split(',').map((s) => Number(s.trim())).filter((n) => n > 0);
  const mode = String(args.mode ?? 'before');
  const outPath = args.out ?? null;

  console.log(`[bench:api] Target=${baseUrl} mode=${mode} sweepRuns=${sweepRuns} durationSec=${durationSec} vus=${vuList.join(',')}`);
  const cookie = await login(baseUrl, username, password);

  // Discover real IDs from the benchmark DB via API so writes are 100% valid
  const ordersRes = await fetch(`${baseUrl}/api/pressing/orders`, { headers: { cookie } });
  const ordersData = await ordersRes.json();
  const sampleOrder = (ordersData.items ?? [])[0];
  const empRes = await fetch(`${baseUrl}/api/employees`, { headers: { cookie } });
  const empData = await empRes.json();
  const activeEmp = (empData.items ?? []).find((e) => e.active && !e.archived);
  const stockRes = await fetch(`${baseUrl}/api/stock/state`, { headers: { cookie } });
  const stockData = await stockRes.json();
  const sampleStockItem = (stockData.items ?? [])[0];
  const rawRes = await fetch(`${baseUrl}/api/raw-clay/state?page=1&pageSize=10`, { headers: { cookie } });
  const rawData = await rawRes.json();
  const sampleRawDocId = (rawData.documents ?? [])[0]?.id ?? 1;

  if (!sampleOrder || !activeEmp || !sampleStockItem) {
    throw new Error('Could not discover valid order/employee/stock item IDs for write tests.');
  }

  // ---------------------------------------------------------------------------
  // A. Endpoint Inventory & Payload Sweep (1 VU)
  // ---------------------------------------------------------------------------
  const sweepEndpoints = [
    { name: 'GET /api/pressing/orders', path: '/api/pressing/orders', tier: 'daily' },
    { name: 'GET /api/pressing/entries', path: '/api/pressing/entries', tier: 'history' },
    { name: 'GET /api/pressing/stock', path: '/api/pressing/stock', tier: 'daily' },
    { name: 'GET /api/pressing/issues', path: '/api/pressing/issues', tier: 'history' },
    { name: 'GET /api/finishing/issues', path: '/api/finishing/issues', tier: 'daily' },
    { name: 'GET /api/finishing/glazing', path: '/api/finishing/glazing', tier: 'history' },
    { name: 'GET /api/finishing/sources', path: '/api/finishing/sources', tier: 'daily' },
    { name: 'GET /api/finishing/mesh', path: '/api/finishing/mesh', tier: 'daily' },
    { name: 'GET /api/kiln/state', path: '/api/kiln/state', tier: 'daily' },
    { name: 'GET /api/raw-clay/state?page=1&pageSize=30', path: '/api/raw-clay/state?page=1&pageSize=30', tier: 'history' },
    { name: `GET /api/raw-clay/documents/${sampleRawDocId}`, path: `/api/raw-clay/documents/${sampleRawDocId}`, tier: 'history' },
    { name: 'GET /api/stock/state', path: '/api/stock/state', tier: 'daily' },
    { name: 'GET /api/stock/movements?limit=250', path: '/api/stock/movements?limit=250', tier: 'history' },
    { name: 'GET /api/audit', path: '/api/audit', tier: 'history' },
    { name: 'GET /api/employees', path: '/api/employees', tier: 'daily' },
    { name: 'GET /api/catalog/state', path: '/api/catalog/state', tier: 'daily' },
    { name: 'GET /api/executive/overview?preset=month&refresh=1', path: '/api/executive/overview?preset=month&refresh=1', tier: 'history' },
    { name: 'GET /api/executive/overview?preset=year&refresh=1', path: '/api/executive/overview?preset=year&refresh=1', tier: 'yearly' },
    { name: 'GET /api/executive/overview?preset=year (cached)', path: '/api/executive/overview?preset=year', tier: 'yearly' },
  ];

  if (mode === 'after') {
    sweepEndpoints.push(
      { name: 'GET /api/kiln/state?view=active (slim)', path: '/api/kiln/state?view=active', tier: 'daily' },
      { name: 'GET /api/kiln/rounds?page=1&pageSize=15', path: '/api/kiln/rounds?page=1&pageSize=15', tier: 'history' },
      { name: 'GET /api/kiln/events?page=1&pageSize=25', path: '/api/kiln/events?page=1&pageSize=25', tier: 'history' },
      { name: 'GET /api/kiln/qc-documents?page=1&pageSize=25', path: '/api/kiln/qc-documents?page=1&pageSize=25', tier: 'history' },
      { name: 'GET /api/kiln/qc-allocations?page=1&pageSize=20 (pending)', path: '/api/kiln/qc-allocations?page=1&pageSize=20&onlyPending=true', tier: 'daily' },
      { name: 'GET /api/kiln/repairs?page=1&pageSize=20 (pending)', path: '/api/kiln/repairs?page=1&pageSize=20&onlyPending=true', tier: 'daily' },
      { name: 'GET /api/pressing/orders?page=1&pageSize=25&status=short', path: '/api/pressing/orders?page=1&pageSize=25&status=short', tier: 'daily' },
      { name: 'GET /api/pressing/entries?page=1&pageSize=50 (30d)', path: '/api/pressing/entries?page=1&pageSize=50&from=2026-11-04&to=2026-12-03', tier: 'history' },
      { name: 'GET /api/pressing/stock?onlyRemaining=true&page=1&pageSize=20', path: '/api/pressing/stock?onlyRemaining=true&page=1&pageSize=20', tier: 'daily' },
      { name: 'GET /api/pressing/issues?page=1&pageSize=20 (30d)', path: '/api/pressing/issues?page=1&pageSize=20&from=2026-11-04&to=2026-12-03', tier: 'history' },
      { name: 'GET /api/finishing/issues?page=1&pageSize=25&status=active', path: '/api/finishing/issues?page=1&pageSize=25&status=active', tier: 'daily' },
      { name: 'GET /api/finishing/glazing?page=1&pageSize=50 (30d)', path: '/api/finishing/glazing?page=1&pageSize=50&from=2026-11-04&to=2026-12-03', tier: 'history' },
      { name: 'GET /api/raw-clay/state?page=1&pageSize=25', path: '/api/raw-clay/state?page=1&pageSize=25', tier: 'history' },
      { name: 'GET /api/stock/movements?page=1&pageSize=50 (30d)', path: '/api/stock/movements?page=1&pageSize=50&from=2026-11-04&to=2026-12-03', tier: 'history' },
      { name: 'GET /api/audit?page=1&pageSize=50 (30d)', path: '/api/audit?page=1&pageSize=50&from=2026-11-04&to=2026-12-03', tier: 'history' },
    );
  }

  console.log('[bench:api] Running Endpoint Inventory & Payload Sweep...');
  const sweepResults = [];
  for (const ep of sweepEndpoints) {
    // 1 warm-up call
    await timedRequest(baseUrl, cookie, 'GET', ep.path);
    const times = [];
    let bytes = 0;
    let errors = 0;
    let lastStatus = 200;
    for (let i = 0; i < sweepRuns; i++) {
      const r = await timedRequest(baseUrl, cookie, 'GET', ep.path);
      times.push(r.ms);
      bytes = r.bytes;
      lastStatus = r.status;
      if (!r.ok) errors++;
    }
    const stats = summarizeLatencies(times);
    const slaMs = SLA_MS[ep.tier];
    sweepResults.push({
      name: ep.name,
      tier: ep.tier,
      slaMs,
      status: lastStatus,
      errors,
      payloadKb: Number((bytes / 1024).toFixed(1)),
      ...stats,
      pass: errors === 0 && stats.p95Ms <= slaMs,
    });
  }

  // ---------------------------------------------------------------------------
  // B. Concurrency Load Test (1 / 10 / 25 VUs — 75% Read / 25% Write, Q9 mix)
  // ---------------------------------------------------------------------------
  let writeCounter = 1;
  async function executeMixAction(rng) {
    const roll = rng.next();
    const isWrite = rng.chance(0.25);
    // 35% Pressing & Glazing
    if (roll < 0.35) {
      if (isWrite) {
        const seq = writeCounter++;
        const r = await timedRequest(baseUrl, cookie, 'POST', '/api/pressing/entries', {
          request_id: `bench-load-pe-${Date.now()}-${seq}`,
          order_id: sampleOrder.id,
          pressed_on: '2026-12-03',
          employee_id: activeEmp.id,
          full_racks: 1,
          loose_pieces: 2,
          note: 'benchmark write',
        });
        return { group: 'pressing_glazing', op: 'write', ...r };
      }
      const route = mode === 'after'
        ? rng.pick([
            '/api/pressing/orders?page=1&pageSize=25&status=short',
            '/api/pressing/entries?page=1&pageSize=50&from=2026-11-04&to=2026-12-03',
            '/api/pressing/stock?onlyRemaining=true&page=1&pageSize=20',
            '/api/finishing/issues?page=1&pageSize=25&status=active',
            '/api/finishing/glazing?page=1&pageSize=50&from=2026-11-04&to=2026-12-03',
          ])
        : rng.pick(['/api/pressing/orders', '/api/pressing/entries', '/api/pressing/stock', '/api/finishing/issues', '/api/finishing/glazing']);
      const r = await timedRequest(baseUrl, cookie, 'GET', route);
      return { group: 'pressing_glazing', op: 'read', ...r };
    }
    // 30% Kiln & QC
    if (roll < 0.65) {
      const kilnRoute = mode === 'after'
        ? rng.pick([
            '/api/kiln/state?view=active',
            '/api/kiln/rounds?page=1&pageSize=15&from=2026-11-04&to=2026-12-03',
            '/api/kiln/qc-documents?page=1&pageSize=25&from=2026-11-04&to=2026-12-03',
            '/api/kiln/qc-allocations?page=1&pageSize=20&onlyPending=true',
          ])
        : '/api/kiln/state';
      const r = await timedRequest(baseUrl, cookie, 'GET', kilnRoute);
      return { group: 'kiln_qc', op: 'read', ...r };
    }
    // 20% Stock & Raw Clay
    if (roll < 0.85) {
      if (isWrite) {
        const seq = writeCounter++;
        const r = await timedRequest(baseUrl, cookie, 'POST', '/api/stock/movements', {
          item_id: sampleStockItem.id,
          movement_type: 'in',
          quantity: 1,
          occurred_at: '2026-12-03T10:30:00+07:00',
          department: 'แผนกคลังสินค้า',
          reference: `BENCH-${seq}`,
          note: 'benchmark stock write',
        });
        return { group: 'stock_raw_clay', op: 'write', ...r };
      }
      const route = mode === 'after'
        ? rng.pick([
            '/api/stock/state',
            '/api/stock/movements?page=1&pageSize=50&from=2026-11-04&to=2026-12-03',
            '/api/raw-clay/state?page=1&pageSize=25',
          ])
        : rng.pick(['/api/stock/state', '/api/stock/movements?limit=250', '/api/raw-clay/state?page=1&pageSize=30']);
      const r = await timedRequest(baseUrl, cookie, 'GET', route);
      return { group: 'stock_raw_clay', op: 'read', ...r };
    }
    // 15% Executive
    const route = rng.chance(0.4)
      ? '/api/executive/overview?preset=year&refresh=1'
      : rng.chance(0.5)
        ? '/api/executive/overview?preset=month'
        : '/api/executive/overview?preset=year';
    const r = await timedRequest(baseUrl, cookie, 'GET', route);
    return { group: 'executive', op: 'read', ...r };
  }

  const concurrencyResults = [];
  for (const vus of vuList) {
    console.log(`[bench:api] Running Concurrency Test: ${vus} VUs for ${durationSec}s...`);
    const deadline = performance.now() + durationSec * 1000;
    const allLat = [];
    const byGroup = {
      pressing_glazing: [],
      kiln_qc: [],
      stock_raw_clay: [],
      executive: [],
    };
    const byOp = { read: [], write: [] };
    let errorCount = 0;
    const errorSamples = [];
    const startWall = performance.now();

    await Promise.all(
      Array.from({ length: vus }, async (_, idx) => {
        const rng = createRng(9000 + vus * 100 + idx);
        while (performance.now() < deadline) {
          const r = await executeMixAction(rng);
          allLat.push(r.ms);
          byGroup[r.group].push(r.ms);
          byOp[r.op].push(r.ms);
          if (!r.ok) {
            errorCount++;
            if (errorSamples.length < 5) errorSamples.push({ group: r.group, status: r.status, text: r.text });
          }
        }
      }),
    );

    const wallSec = (performance.now() - startWall) / 1000;
    concurrencyResults.push({
      vus,
      durationSec: Number(wallSec.toFixed(1)),
      totalRequests: allLat.length,
      rps: Number((allLat.length / wallSec).toFixed(2)),
      errors: errorCount,
      errorRatePct: allLat.length ? Number(((errorCount / allLat.length) * 100).toFixed(2)) : 0,
      errorSamples,
      overall: summarizeLatencies(allLat),
      read: summarizeLatencies(byOp.read),
      write: summarizeLatencies(byOp.write),
      groups: {
        pressing_glazing: summarizeLatencies(byGroup.pressing_glazing),
        kiln_qc: summarizeLatencies(byGroup.kiln_qc),
        stock_raw_clay: summarizeLatencies(byGroup.stock_raw_clay),
        executive: summarizeLatencies(byGroup.executive),
      },
    });
  }

  // ---------------------------------------------------------------------------
  // C. Dedicated Lock Contention Probe (pg_advisory_xact_lock(20261109))
  // ---------------------------------------------------------------------------
  console.log('[bench:api] Running Lock Contention Probe (15s)...');
  const lockDeadline = performance.now() + 15_000;
  const kilnReadLat = [];
  const pressingWriteLat = [];
  const stockWriteLat = [];

  await Promise.all([
    // 2 workers hammering GET /api/kiln/state (which acquired global advisory lock in Before, unlocked in After!)
    ...Array.from({ length: 2 }, async () => {
      const lockRoute = mode === 'after' ? '/api/kiln/state?view=active' : '/api/kiln/state';
      while (performance.now() < lockDeadline) {
        const r = await timedRequest(baseUrl, cookie, 'GET', lockRoute);
        kilnReadLat.push(r.ms);
      }
    }),
    // 2 workers writing pressing entries
    ...Array.from({ length: 2 }, async () => {
      while (performance.now() < lockDeadline) {
        const seq = writeCounter++;
        const r = await timedRequest(baseUrl, cookie, 'POST', '/api/pressing/entries', {
          request_id: `bench-lock-pe-${Date.now()}-${seq}`,
          order_id: sampleOrder.id,
          pressed_on: '2026-12-03',
          employee_id: activeEmp.id,
          full_racks: 1,
          loose_pieces: 0,
          note: 'lock probe',
        });
        pressingWriteLat.push(r.ms);
      }
    }),
    // 2 workers writing stock movements
    ...Array.from({ length: 2 }, async () => {
      while (performance.now() < lockDeadline) {
        const seq = writeCounter++;
        const r = await timedRequest(baseUrl, cookie, 'POST', '/api/stock/movements', {
          item_id: sampleStockItem.id,
          movement_type: 'in',
          quantity: 1,
          occurred_at: '2026-12-03T11:00:00+07:00',
          department: 'แผนกคลังสินค้า',
          reference: `LOCK-${seq}`,
          note: 'lock probe',
        });
        stockWriteLat.push(r.ms);
      }
    }),
  ]);

  const output = {
    generatedAt: new Date().toISOString(),
    baseUrl,
    slaMs: SLA_MS,
    sweep: sweepResults,
    concurrency: concurrencyResults,
    lockContention: {
      kilnRead: summarizeLatencies(kilnReadLat),
      pressingWrite: summarizeLatencies(pressingWriteLat),
      stockWrite: summarizeLatencies(stockWriteLat),
    },
  };

  console.log(JSON.stringify(output, null, 2));
  if (outPath) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(output, null, 2));
  }
}

main().catch((err) => {
  console.error('[bench:api] FAILED:', err);
  process.exit(1);
});
