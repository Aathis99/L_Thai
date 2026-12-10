import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import pg from 'pg';
import {
  applyPackagingImport,
  loadCatalogPackagingState,
  parsePackagingMarkdown,
  planPackagingImport,
  type PackagingImportPlan,
} from './import-packaging.js';

interface CliOptions {
  mode: 'dry-run' | 'apply';
  file: string;
  databaseUrl: string;
  confirmDb: string;
  actor: string;
  json: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  let mode: 'dry-run' | 'apply' = 'dry-run';
  let file = '';
  let databaseUrl = process.env.DATABASE_URL?.trim() ?? '';
  let confirmDb = '';
  let actor = 'system-import';
  let json = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') mode = 'dry-run';
    else if (arg === '--apply') mode = 'apply';
    else if (arg === '--json') json = true;
    else if (arg === '--file' || arg.startsWith('--file=')) {
      file = arg === '--file' ? (argv[++i] ?? '') : arg.slice('--file='.length);
    } else if (arg === '--database-url' || arg.startsWith('--database-url=')) {
      databaseUrl = arg === '--database-url' ? (argv[++i] ?? '') : arg.slice('--database-url='.length);
    } else if (arg === '--confirm-db' || arg.startsWith('--confirm-db=')) {
      confirmDb = arg === '--confirm-db' ? (argv[++i] ?? '') : arg.slice('--confirm-db='.length);
    } else if (arg === '--actor' || arg.startsWith('--actor=')) {
      actor = arg === '--actor' ? (argv[++i] ?? '') : arg.slice('--actor='.length);
    } else {
      throw new Error(`ไม่รู้จักพารามิเตอร์: ${arg}`);
    }
  }

  if (!file.trim()) throw new Error('กรุณาระบุไฟล์ Markdown ต้นทางด้วย --file <path>');
  if (!databaseUrl.trim()) throw new Error('กรุณาระบุ DATABASE_URL หรือ --database-url <url>');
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
    json,
  };
}

function printHumanPlan(database: string, file: string, plan: PackagingImportPlan): void {
  console.log(`=== สรุปแผนนำเข้าข้อมูลการบรรจุและขนาดกล่อง (ฐานข้อมูล: ${database}) ===`);
  console.log(`ไฟล์ต้นทาง: ${file}`);
  console.log(`รายการในไฟล์ทั้งหมด: ${plan.totalRows} แถว`);
  console.log(`- ขนาดกล่องมาตรฐานที่จะเพิ่มใหม่: ${plan.boxesToEnsure.length} ขนาด`);
  console.log(`- อัปเดตข้อมูลบรรจุสินค้า: ${plan.toUpdate.length} รายการ`);
  console.log(`- คงเดิม (ค่าตรงกับระบบอยู่แล้ว): ${plan.unchanged.length} รายการ`);
  console.log(
    `- รายการติดขัด: ตัวเลขผิด=${plan.invalidRows.length}, ไม่พบในทะเบียน=${plan.unmatchedRows.length}, รหัสซ้ำ=${plan.ambiguousRows.length}, ซ้ำในไฟล์=${plan.duplicateTargetRows.length}`,
  );

  if (plan.overridesApplied.length > 0) {
    console.log('\n--- รายการที่ปรับค่าตามข้อยุติผู้ใช้ ---');
    for (const item of plan.overridesApplied) {
      console.log(`  แถว ${item.rowNumber} [${item.productCode}] ${item.note}`);
    }
  }
  if (plan.invalidRows.length > 0) {
    console.log('\n--- แถวที่ข้อมูลไม่ถูกต้อง ---');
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
    console.log('\n--- แถวที่จับคู่ได้หลายรายการ ---');
    for (const item of plan.ambiguousRows) {
      const names = item.matchingProducts.map((p) => `#${p.id} ${p.productCode} ${p.name}`).join(', ');
      console.log(`  แถว ${item.rowNumber} [${item.productCode}] ${item.sizeLabel} → ${names}`);
    }
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const markdown = await readFile(options.file, 'utf8');
  const parsedRows = parsePackagingMarkdown(markdown);
  const pool = new pg.Pool({ connectionString: options.databaseUrl });
  try {
    const state = await loadCatalogPackagingState(pool);
    const plan = planPackagingImport(parsedRows, state.products, state.boxes);

    if (options.mode === 'dry-run') {
      if (options.json) console.log(JSON.stringify({ database: state.database, file: options.file, plan }, null, 2));
      else printHumanPlan(state.database, options.file, plan);
      return;
    }

    if (plan.invalidRows.length > 0 || plan.ambiguousRows.length > 0 || plan.duplicateTargetRows.length > 0) {
      printHumanPlan(state.database, options.file, plan);
      throw new Error('พบรายการติดขัด กรุณาตรวจสอบก่อนรัน --apply');
    }

    const applied = await applyPackagingImport(pool, plan, {
      confirmDb: options.confirmDb,
      actor: options.actor,
      sourceFile: options.file,
    });
    if (options.json) {
      console.log(JSON.stringify({ ...applied, unmatchedCount: plan.unmatchedRows.length, overridesApplied: plan.overridesApplied }, null, 2));
    } else {
      printHumanPlan(state.database, options.file, plan);
      console.log(`\nนำเข้าสำเร็จ: กล่องใหม่ ${applied.createdBoxes} · อัปเดตสินค้า ${applied.updatedProducts} · คงเดิม ${applied.unchangedProducts}`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
