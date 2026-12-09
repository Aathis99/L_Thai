import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import pg from 'pg';
import {
  applyProductionSettingsImport,
  loadCatalogProductionState,
  parseProductionSettingsMarkdown,
  planProductionSettingsImport,
  type ProductionDestination,
  type ProductionSettingsImportPlan,
} from './import-production-settings.js';

interface CliOptions {
  mode: 'dry-run' | 'apply';
  file: string;
  databaseUrl: string;
  confirmDb: string;
  actor: string;
  restDays: number;
  destination: ProductionDestination;
  json: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  let mode: 'dry-run' | 'apply' = 'dry-run';
  let file = '';
  let databaseUrl = process.env.DATABASE_URL?.trim() ?? '';
  let confirmDb = '';
  let actor = 'system-import';
  let restDays = 0;
  let destination: ProductionDestination = 'color';
  let json = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      mode = 'dry-run';
    } else if (arg === '--apply') {
      mode = 'apply';
    } else if (arg === '--json') {
      json = true;
    } else if (arg === '--file' || arg.startsWith('--file=')) {
      file = arg === '--file' ? (argv[++i] ?? '') : arg.slice('--file='.length);
    } else if (arg === '--database-url' || arg.startsWith('--database-url=')) {
      databaseUrl = arg === '--database-url' ? (argv[++i] ?? '') : arg.slice('--database-url='.length);
    } else if (arg === '--confirm-db' || arg.startsWith('--confirm-db=')) {
      confirmDb = arg === '--confirm-db' ? (argv[++i] ?? '') : arg.slice('--confirm-db='.length);
    } else if (arg === '--actor' || arg.startsWith('--actor=')) {
      actor = arg === '--actor' ? (argv[++i] ?? '') : arg.slice('--actor='.length);
    } else if (arg === '--rest-days' || arg.startsWith('--rest-days=')) {
      const raw = arg === '--rest-days' ? (argv[++i] ?? '') : arg.slice('--rest-days='.length);
      if (!/^\d+$/.test(raw.trim())) {
        throw new Error(`--rest-days ต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป: ${raw}`);
      }
      restDays = Number(raw.trim());
    } else if (arg === '--destination' || arg.startsWith('--destination=')) {
      const raw = (arg === '--destination' ? (argv[++i] ?? '') : arg.slice('--destination='.length)).trim();
      if (raw !== 'color' && raw !== 'kiln') {
        throw new Error(`--destination ต้องเป็น color หรือ kiln: ${raw}`);
      }
      destination = raw;
    } else {
      throw new Error(`ไม่รู้จักพารามิเตอร์: ${arg}`);
    }
  }

  if (!file.trim()) {
    throw new Error('กรุณาระบุไฟล์ Markdown ต้นทางด้วย --file <path>');
  }
  if (!databaseUrl.trim()) {
    throw new Error('กรุณาระบุ DATABASE_URL หรือ --database-url <url>');
  }
  if (mode === 'apply' && !confirmDb.trim()) {
    throw new Error('โหมด --apply ต้องระบุ --confirm-db <ชื่อฐานข้อมูล> เพื่อป้องกันการเขียนผิดฐาน');
  }

  const base = process.env.INIT_CWD ?? process.cwd();
  return {
    mode,
    file: resolve(base, file),
    databaseUrl: databaseUrl.trim(),
    confirmDb: confirmDb.trim(),
    actor: actor.trim() || 'system-import',
    restDays,
    destination,
    json,
  };
}

function printHumanPlan(database: string, file: string, plan: ProductionSettingsImportPlan): void {
  const destLabel = plan.destination === 'color' ? 'ชุบ/เคลือบสี (color)' : 'เข้าเตา/บรีส (kiln)';
  console.log(`=== สรุปแผนนำเข้าตั้งค่าผลิตกระเบื้อง (ฐานข้อมูล: ${database}) ===`);
  console.log(`ไฟล์ต้นทาง: ${file}`);
  console.log(`ค่าเริ่มต้น: วันพัก = ${plan.restDays} วัน · ปลายทางเบิก = ${destLabel}`);
  console.log(`รายการในไฟล์ทั้งหมด: ${plan.totalRows} แถว`);
  console.log(`- สร้างแบบดินปั๊มและตั้งค่าใหม่: ${plan.toCreate.length} รายการ`);
  console.log(`- อัปเดตค่าผลิตของแบบเดิม: ${plan.toUpdate.length} รายการ`);
  console.log(`- คงเดิม (ค่าตรงกับระบบอยู่แล้ว): ${plan.unchanged.length} รายการ`);
  console.log(`- ข้าม (ข้อมูลไม่ครบ/ขีด -): ${plan.skippedIncomplete.length} รายการ`);
  console.log(
    `- รายการติดขัด: ตัวเลขผิด=${plan.invalidRows.length}, ไม่พบในทะเบียน=${plan.unmatchedRows.length}, รหัสซ้ำ=${plan.ambiguousRows.length}, ซ้ำในไฟล์=${plan.duplicateTargetRows.length}`,
  );

  if (plan.invalidRows.length > 0) {
    console.log('\n--- แถวที่ตัวเลขไม่ถูกต้อง ---');
    for (const item of plan.invalidRows) {
      console.log(`  แถว ${item.rowNumber} [${item.productCode}] ${item.sizeLabel} — ${item.reason}`);
    }
  }
  if (plan.unmatchedRows.length > 0) {
    console.log('\n--- แถวที่ไม่พบในทะเบียนกระเบื้อง ---');
    for (const item of plan.unmatchedRows) {
      console.log(`  แถว ${item.rowNumber} [${item.productCode}] ${item.sizeLabel} — ${item.reason}`);
    }
  }
  if (plan.ambiguousRows.length > 0) {
    console.log('\n--- แถวที่จับคู่ได้หลายรายการในทะเบียน ---');
    for (const item of plan.ambiguousRows) {
      const names = item.matchingProducts.map((p) => `#${p.id} ${p.productCode} ${p.name}`).join(', ');
      console.log(`  แถว ${item.rowNumber} [${item.productCode}] ${item.sizeLabel} → ${names}`);
    }
  }
  if (plan.duplicateTargetRows.length > 0) {
    console.log('\n--- แถวที่ชี้สินค้าเดียวกันซ้ำในไฟล์ ---');
    for (const item of plan.duplicateTargetRows) {
      console.log(`  แถว ${item.rowNumber} [${item.productCode}] #${item.productId} ซ้ำกับแถว ${item.firstRowNumber}`);
    }
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const pool = new pg.Pool({ connectionString: options.databaseUrl });
  try {
    const dbRow = (await pool.query('SELECT current_database() AS db')).rows[0];
    const currentDb = String(dbRow?.db ?? '');
    const [markdown, state] = await Promise.all([
      readFile(options.file, 'utf8'),
      loadCatalogProductionState(pool),
    ]);
    const rows = parseProductionSettingsMarkdown(markdown);
    const plan = planProductionSettingsImport(rows, state.products, state.bodies, {
      restDays: options.restDays,
      destination: options.destination,
    });

    if (options.mode === 'dry-run') {
      if (options.json) {
        console.log(JSON.stringify({ mode: 'dry-run', database: currentDb, file: options.file, plan }, null, 2));
      } else {
        printHumanPlan(currentDb, options.file, plan);
      }
      return;
    }

    const result = await applyProductionSettingsImport(pool, plan, {
      actor: options.actor,
      confirmDb: options.confirmDb,
    });

    if (options.json) {
      console.log(JSON.stringify({ mode: 'apply', file: options.file, result, plan }, null, 2));
    } else {
      printHumanPlan(currentDb, options.file, plan);
      console.log('\n=== ผลการนำเข้าสำเร็จ ===');
      console.log(`- สร้างใหม่: ${result.createdCount} รายการ`);
      console.log(`- อัปเดต: ${result.updatedCount} รายการ`);
      console.log(`- คงเดิม: ${result.unchangedCount} รายการ`);
      console.log(`- ข้ามไม่ครบ: ${result.skippedIncompleteCount} รายการ`);
      console.log(`- รวมสินค้าที่ตั้งค่าผลิตพร้อมใช้งาน: ${result.totalConfiguredTargets} รายการ`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'นำเข้าตั้งค่าผลิตกระเบื้องไม่สำเร็จ');
  process.exitCode = 1;
});
