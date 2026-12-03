import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from './safety.mjs';

function loadJson(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function fmt(n, unit = '') {
  if (n === undefined || n === null) return '-';
  return `${n}${unit}`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const seed = loadJson(args.seed);
  const db = loadJson(args.db);
  const api = loadJson(args.api);
  const afterApi = loadJson(args['after-api']);
  const title = args.title ?? 'รายงานผลทดสอบประสิทธิภาพ LThai (Baseline / Before)';
  const outPath = args.out ?? null;

  const lines = [];
  lines.push(`# ${title}`);
  lines.push('');
  lines.push(`สร้างเมื่อ: ${new Date().toISOString()}`);
  lines.push('');

  if (seed) {
    lines.push('## 1. สรุปข้อมูลจำลอง');
    lines.push(`- ฐานข้อมูล QA: \`${seed.database}\` | Scale: **${seed.scale}×** (${seed.totalDays} วัน) | รูปภาพ WebP: \`${seed.imagesEnabled ? 'on' : 'off'}\``);
    lines.push(`- ขนาดฐานข้อมูลรวม: **${seed.databaseMb} MB** | เวลาสร้างข้อมูล: ${seed.elapsedSec} วินาที`);
    lines.push(`- \`kiln_workflow_state\` (แถว JSONB เดียว): **${seed.kilnSingleStateMb} MB** → คาดการณ์ \`kiln_workflow_events\` 10,000 คำสั่ง: **${seed.kilnProjected10kEventsGb} GB** (ข้อความ JSON ดิบ)`);
    lines.push('');
  }

  if (db) {
    lines.push('## 2. มิติที่ 1 — ฐานข้อมูล & SQL (`EXPLAIN ANALYZE`)');
    lines.push(`- PostgreSQL \`${db.postgres.version}\` | \`shared_buffers=${db.postgres.sharedBuffers}\` | \`work_mem=${db.postgres.workMem}\` | ขนาดฐานรวม **${db.postgres.totalMb} MB**`);
    lines.push(`- **วิเคราะห์ $O(N^2)$ งานเตา:** 1 state บนดิสก์ = **${db.kilnGrowthAnalysis.stateDiskMb} MB** (ข้อความ ${db.kilnGrowthAnalysis.stateTextMb} MB) | ค่าเฉลี่ย 1 event บนดิสก์ = **${db.kilnGrowthAnalysis.avgEventDiskKb} KB** → คาดการณ์ 10,000 events บนดิสก์ ≈ **${db.kilnGrowthAnalysis.projected10kEventsDiskGb} GB**`);
    lines.push('');
    lines.push('### ตารางที่ใช้พื้นที่สูงสุด (Top 12)');
    lines.push('| ตาราง | แถว (ประมาณ) | รวม (MB) | Table (MB) | Index (MB) | TOAST (MB) |');
    lines.push('|---|---:|---:|---:|---:|---:|');
    for (const t of db.topTables.slice(0, 12)) {
      lines.push(`| \`${t.table}\` | ${t.liveRows.toLocaleString('en-US')} | ${t.totalMb} | ${t.tableMb} | ${t.indexMb} | ${t.toastMb} |`);
    }
    lines.push('');
    lines.push('### แผนคิวรีหลัก (`EXPLAIN ANALYZE`)');
    lines.push('| คิวรี | Execution (ms) | แถวคืนกลับ | Seq Scan (ตาราง) | Index Scans |');
    lines.push('|---|---:|---:|---|---:|');
    for (const q of db.queryPlans) {
      const seq = q.seqScans.length ? q.seqScans.map((s) => `${s.table}(${s.rows})`).join(', ') : 'ไม่มี';
      lines.push(`| ${q.name} | **${q.executionMs}** | ${q.actualRows.toLocaleString('en-US')} | ${seq} | ${q.indexScanCount} |`);
    }
    lines.push('');
  }

  if (api) {
    lines.push('## 3. มิติที่ 2 — API Latency, Payload & Concurrency');
    lines.push('### 3.1 Endpoint Sweep (1 VU)');
    if (afterApi) {
      const afterMap = new Map(afterApi.sweep.map((e) => [e.name, e]));
      lines.push('| Endpoint | SLA (ms) | Before p95 (ms) | After p95 (ms) | Before KB | After KB | สถานะ After |');
      lines.push('|---|---:|---:|---:|---:|---:|---|');
      for (const e of api.sweep) {
        const a = afterMap.get(e.name);
        lines.push(`| \`${e.name}\` | ≤ ${e.slaMs} | ${e.p95Ms} | ${a ? a.p95Ms : '-'} | ${e.payloadKb} | ${a ? a.payloadKb : '-'} | ${a ? (a.pass ? 'PASS' : 'FAIL') : '-'} |`);
      }
    } else {
      lines.push('| Endpoint | SLA (ms) | p50 (ms) | p95 (ms) | max (ms) | Payload (KB) | ผล |');
      lines.push('|---|---:|---:|---:|---:|---:|---|');
      for (const e of api.sweep) {
        lines.push(`| \`${e.name}\` | ≤ ${e.slaMs} | ${e.p50Ms} | **${e.p95Ms}** | ${e.maxMs} | ${e.payloadKb} | ${e.pass ? 'PASS' : '**FAIL**'} |`);
      }
    }
    lines.push('');

    lines.push('### 3.2 Concurrency Load Test (อ่าน 75% / เขียน 25%)');
    lines.push('| VUs | RPS | Errors (%) | Overall p50/p95/p99 (ms) | Read p95 (ms) | Write p95 (ms) | Kiln/QC p95 (ms) | Executive p95 (ms) |');
    lines.push('|---:|---:|---:|---|---:|---:|---:|---:|');
    for (const c of api.concurrency) {
      lines.push(
        `| ${c.vus} | ${c.rps} | ${c.errors} (${c.errorRatePct}%) | ${c.overall.p50Ms} / **${c.overall.p95Ms}** / ${c.overall.p99Ms} | ${c.read.p95Ms} | ${c.write.p95Ms} | ${c.groups.kiln_qc.p95Ms} | ${c.groups.executive.p95Ms} |`,
      );
    }
    lines.push('');

    lines.push('### 3.3 Lock Contention Probe (`pg_advisory_xact_lock`)');
    lines.push(`- \`GET /api/kiln/state\`: p50=${fmt(api.lockContention.kilnRead.p50Ms, 'ms')}, **p95=${fmt(api.lockContention.kilnRead.p95Ms, 'ms')}**, max=${fmt(api.lockContention.kilnRead.maxMs, 'ms')} (${api.lockContention.kilnRead.count} req)`);
    lines.push(`- \`POST /api/pressing/entries\`: p50=${fmt(api.lockContention.pressingWrite.p50Ms, 'ms')}, **p95=${fmt(api.lockContention.pressingWrite.p95Ms, 'ms')}**, max=${fmt(api.lockContention.pressingWrite.maxMs, 'ms')} (${api.lockContention.pressingWrite.count} req)`);
    lines.push(`- \`POST /api/stock/movements\`: p50=${fmt(api.lockContention.stockWrite.p50Ms, 'ms')}, **p95=${fmt(api.lockContention.stockWrite.p95Ms, 'ms')}**, max=${fmt(api.lockContention.stockWrite.maxMs, 'ms')} (${api.lockContention.stockWrite.count} req)`);
    lines.push('');
  }

  const md = lines.join('\n');
  console.log(md);
  if (outPath) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, md, 'utf8');
  }
}

main();
