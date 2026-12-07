import { resolve } from 'node:path';
import pg from 'pg';
import {
  applyTileImageImport,
  loadCatalogProducts,
  planTileImageImport,
  scanTileImageDirectory,
  type TileImageImportPlan,
} from './import-images.js';

interface CliOptions {
  mode: 'dry-run' | 'apply';
  dir: string;
  databaseUrl: string;
  confirmDb: string;
  actor: string;
  clearProductIds: number[];
  json: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  let mode: 'dry-run' | 'apply' = 'dry-run';
  let dir = '';
  let databaseUrl = process.env.DATABASE_URL?.trim() ?? '';
  let confirmDb = '';
  let actor = 'system-import';
  let clearProductIds: number[] = [];
  let json = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      mode = 'dry-run';
    } else if (arg === '--apply') {
      mode = 'apply';
    } else if (arg === '--json') {
      json = true;
    } else if (arg === '--dir' || arg.startsWith('--dir=')) {
      dir = arg === '--dir' ? (argv[++i] ?? '') : arg.slice('--dir='.length);
    } else if (arg === '--database-url' || arg.startsWith('--database-url=')) {
      databaseUrl = arg === '--database-url' ? (argv[++i] ?? '') : arg.slice('--database-url='.length);
    } else if (arg === '--confirm-db' || arg.startsWith('--confirm-db=')) {
      confirmDb = arg === '--confirm-db' ? (argv[++i] ?? '') : arg.slice('--confirm-db='.length);
    } else if (arg === '--actor' || arg.startsWith('--actor=')) {
      actor = arg === '--actor' ? (argv[++i] ?? '') : arg.slice('--actor='.length);
    } else if (arg === '--clear-product-ids' || arg.startsWith('--clear-product-ids=')) {
      const raw = arg === '--clear-product-ids' ? (argv[++i] ?? '') : arg.slice('--clear-product-ids='.length);
      clearProductIds = raw
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
          if (!/^[1-9]\d*$/.test(part)) throw new Error(`รหัสสินค้าใน --clear-product-ids ไม่ถูกต้อง: ${part}`);
          return Number(part);
        });
    } else {
      throw new Error(`ไม่รู้จักพารามิเตอร์: ${arg}`);
    }
  }

  if (!dir.trim()) {
    throw new Error('กรุณาระบุโฟลเดอร์ภาพด้วย --dir <path>');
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
    dir: resolve(base, dir),
    databaseUrl: databaseUrl.trim(),
    confirmDb: confirmDb.trim(),
    actor: actor.trim() || 'system-import',
    clearProductIds,
    json,
  };
}

function formatKiB(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KiB`;
}

function printHumanPlan(database: string, dir: string, plan: TileImageImportPlan): void {
  console.log(`=== สรุปแผนนำเข้ารูปภาพกระเบื้อง (ฐานข้อมูล: ${database}) ===`);
  console.log(`โฟลเดอร์ต้นทาง: ${dir}`);
  console.log(`ไฟล์ภาพที่พบทั้งหมด: ${plan.totalFiles} ไฟล์`);
  console.log(`- เลือกนำเข้า: ${plan.selected.length} สินค้า`);
  console.log(`- ข้ามเนื่องจากซ้ำ/เลือกตัวแทนแล้ว: ${plan.skippedDuplicates.length} ไฟล์`);
  console.log(`- ไม่มีรหัสในทะเบียน: ${plan.unmatchedFiles.length} ไฟล์`);
  console.log(`- รหัสซ้ำหลายแถวในทะเบียน (ข้าม): ${plan.ambiguousProducts.length} ไฟล์`);
  console.log(`- สินค้าที่ยังไม่มีภาพหลังรอบนี้: ${plan.productsWithoutImage.length} สินค้า`);

  if (plan.skippedDuplicates.length > 0) {
    console.log('\n--- รายการที่ข้ามเนื่องจากซ้ำ/มีภาพตัวแทน ---');
    for (const item of plan.skippedDuplicates) {
      console.log(`  [${item.productCode}] ข้าม ${item.relativePath} → ใช้ ${item.selectedPath} (${item.reason})`);
    }
  }

  if (plan.unmatchedFiles.length > 0) {
    console.log('\n--- ไฟล์ที่ไม่มีรหัสในทะเบียน ---');
    for (const item of plan.unmatchedFiles) {
      console.log(`  ${item.relativePath} (รหัสที่อ่านได้: ${item.parsedCode}) — ${item.reason}`);
    }
  }

  if (plan.ambiguousProducts.length > 0) {
    console.log('\n--- ไฟล์ที่ตรงกับหลายแถวในทะเบียน (ข้ามเพื่อความปลอดภัย) ---');
    for (const item of plan.ambiguousProducts) {
      const names = item.matchingProducts.map((p) => `#${p.id} ${p.productCode} ${p.name}`).join(', ');
      console.log(`  ${item.relativePath} → ${names}`);
    }
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const pool = new pg.Pool({ connectionString: options.databaseUrl });
  try {
    const dbRow = (await pool.query('SELECT current_database() AS db')).rows[0];
    const currentDb = String(dbRow?.db ?? '');
    const [files, products] = await Promise.all([
      scanTileImageDirectory(options.dir),
      loadCatalogProducts(pool),
    ]);
    const plan = planTileImageImport(files, products);

    if (options.mode === 'dry-run') {
      if (options.json) {
        console.log(JSON.stringify({ mode: 'dry-run', database: currentDb, dir: options.dir, plan }, null, 2));
      } else {
        printHumanPlan(currentDb, options.dir, plan);
      }
      return;
    }

    const result = await applyTileImageImport(pool, plan, {
      actor: options.actor,
      confirmDb: options.confirmDb,
      clearProductIds: options.clearProductIds,
    });

    if (options.json) {
      console.log(JSON.stringify({ mode: 'apply', dir: options.dir, result, plan }, null, 2));
    } else {
      printHumanPlan(currentDb, options.dir, plan);
      console.log('\n=== ผลการนำเข้าสำเร็จ ===');
      console.log(`- บันทึกภาพสำเร็จ: ${result.importedCount} สินค้า`);
      if (result.clearedCount > 0) {
        console.log(`- ล้างภาพทดสอบเดิม: ${result.clearedCount} สินค้า`);
      }
      console.log(
        `- ขนาดรวมต้นฉบับ → WebP: ${formatKiB(result.totalSourceBytes)} → ${formatKiB(result.totalEncodedBytes)} (เฉลี่ย ${formatKiB(result.averageEncodedBytes)}/รูป, สูงสุด ${formatKiB(result.maxEncodedBytes)})`,
      );
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'นำเข้ารูปภาพกระเบื้องไม่สำเร็จ');
  process.exitCode = 1;
});
