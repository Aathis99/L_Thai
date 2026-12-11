import type { Db } from '../database.js';

export const employeeSelectionPermissions = {
  'employee_selection.manage': 'ตั้งค่านโยบายการเลือกพนักงาน',
};

export type EmployeeSelectionMode = 'global' | 'allow_positions';
export type EmployeeSelectionKind = 'single' | 'multiple';

export const DEFAULT_GLOBAL_EXCLUDED_POSITION_NAMES = ['dev', 'ผู้บริหาร'] as const;

export interface EmployeeSelectionSlotDefinition {
  key: EmployeeSelectionSlotKey;
  moduleKey:
    | 'raw_clay'
    | 'milling'
    | 'pressing'
    | 'glazing'
    | 'qc'
    | 'stock_general'
    | 'stock_finished'
    | 'shipping';
  moduleLabel: string;
  label: string;
  description: string;
  selectionKind: EmployeeSelectionKind;
  defaultMode: EmployeeSelectionMode;
  defaultPositionNames: readonly string[];
}

export const EMPLOYEE_SELECTION_SLOTS = [
  {
    key: 'raw_clay.receipt',
    moduleKey: 'raw_clay',
    moduleLabel: 'รับดินและวัตถุดิบ',
    label: 'ผู้รับดินจริง (ใบรับดิน)',
    description: 'พนักงานที่ลงชื่อรับวัตถุดิบดินเข้าลาน',
    selectionKind: 'single',
    defaultMode: 'allow_positions',
    defaultPositionNames: ['staff', 'ธุรการฝ่ายผลิต'],
  },
  {
    key: 'raw_clay.issue',
    moduleKey: 'raw_clay',
    moduleLabel: 'รับดินและวัตถุดิบ',
    label: 'ผู้เบิกเข้าโม่',
    description: 'พนักงานที่เบิกวัตถุดิบดินส่งเข้าเครื่องโม่',
    selectionKind: 'single',
    defaultMode: 'global',
    defaultPositionNames: [],
  },
  {
    key: 'raw_clay.adjustment',
    moduleKey: 'raw_clay',
    moduleLabel: 'รับดินและวัตถุดิบ',
    label: 'ผู้ตรวจนับวัตถุดิบดิน (ปรับยอด/ตั้งต้น)',
    description: 'พนักงานที่ยืนยันยอดตรวจนับวัตถุดิบดินก่อนโม่',
    selectionKind: 'single',
    defaultMode: 'allow_positions',
    defaultPositionNames: ['staff'],
  },
  {
    key: 'milling.batch',
    moduleKey: 'milling',
    moduleLabel: 'งานโม่และดินโม่แล้ว',
    label: 'ผู้ปฏิบัติงานโม่จริง (บันทึกผลโม่ดิน)',
    description: 'พนักงานหน้างานที่โม่ดินและส่งมอบดินโม่แล้ว',
    selectionKind: 'single',
    defaultMode: 'allow_positions',
    defaultPositionNames: ['คนงาน'],
  },
  {
    key: 'milling.issue',
    moduleKey: 'milling',
    moduleLabel: 'งานโม่และดินโม่แล้ว',
    label: 'ผู้เบิกดินโม่ไปปั๊มจริง',
    description: 'พนักงานที่เบิกดินโม่แล้วส่งไปยังแผนกปั๊มขึ้นรูป',
    selectionKind: 'single',
    defaultMode: 'global',
    defaultPositionNames: [],
  },
  {
    key: 'milling.adjustment',
    moduleKey: 'milling',
    moduleLabel: 'งานโม่และดินโม่แล้ว',
    label: 'ผู้ตรวจนับดินโม่แล้ว (ปรับยอด/ตั้งต้น)',
    description: 'พนักงานที่ยืนยันยอดตรวจนับกองดินโม่แล้ว',
    selectionKind: 'single',
    defaultMode: 'allow_positions',
    defaultPositionNames: ['staff'],
  },
  {
    key: 'pressing.worker',
    moduleKey: 'pressing',
    moduleLabel: 'งานปั๊ม',
    label: 'ผู้ปั๊ม (บันทึกยอดปั๊ม)',
    description: 'พนักงานผู้ปั๊มขึ้นรูปแผ่นกระเบื้อง',
    selectionKind: 'single',
    defaultMode: 'allow_positions',
    defaultPositionNames: ['คนงาน'],
  },
  {
    key: 'glazing.worker',
    moduleKey: 'glazing',
    moduleLabel: 'งานชุบเคลือบ',
    label: 'ผู้ทำงานชุบเคลือบ',
    description: 'พนักงานที่ทำงานในชุดงานชุบเคลือบ (เลือกได้หลายคน)',
    selectionKind: 'multiple',
    defaultMode: 'allow_positions',
    defaultPositionNames: ['คนงาน'],
  },
  {
    key: 'qc.sorter',
    moduleKey: 'qc',
    moduleLabel: 'ตรวจสอบคุณภาพ (QC)',
    label: 'ผู้คัดจริง (ใบตรวจสอบคุณภาพ)',
    description: 'พนักงานผู้คัดเกรดกระเบื้องหลังเผา (เลือกได้หลายคน)',
    selectionKind: 'multiple',
    defaultMode: 'allow_positions',
    defaultPositionNames: ['คนงาน'],
  },
  {
    key: 'stock.general.requester',
    moduleKey: 'stock_general',
    moduleLabel: 'คลังทั่วไปของโรงงาน',
    label: 'ผู้ขอเบิกคลังทั่วไป',
    description: 'พนักงานที่ขอเบิกวัสดุสิ้นเปลืองและอุปกรณ์จากคลังทั่วไป',
    selectionKind: 'single',
    defaultMode: 'global',
    defaultPositionNames: [],
  },
  {
    key: 'stock.general.handler',
    moduleKey: 'stock_general',
    moduleLabel: 'คลังทั่วไปของโรงงาน',
    label: 'ผู้นำเข้า / ผู้ตรวจนับคลังทั่วไป',
    description: 'พนักงานที่รับของเข้าคลังทั่วไปหรือตรวจนับปรับยอด',
    selectionKind: 'single',
    defaultMode: 'allow_positions',
    defaultPositionNames: ['staff'],
  },
  {
    key: 'stock.finished.handler',
    moduleKey: 'stock_finished',
    moduleLabel: 'สต็อกสินค้าสำเร็จ',
    label: 'ผู้เบิกและผู้ตรวจนับสต็อกสินค้าสำเร็จ',
    description: 'พนักงานที่เบิกออก ตั้งยอดยกมา หรือปรับยอดสต็อกกระเบื้องสำเร็จ',
    selectionKind: 'single',
    defaultMode: 'allow_positions',
    defaultPositionNames: ['staff'],
  },
  {
    key: 'shipping.requester',
    moduleKey: 'shipping',
    moduleLabel: 'งานจัดส่ง',
    label: 'ผู้ขอเบิก (ใบโอนจัดส่ง)',
    description: 'ผู้ลงชื่อช่องผู้ขอเบิกบนใบโอนจัดส่ง',
    selectionKind: 'single',
    defaultMode: 'allow_positions',
    defaultPositionNames: ['staff'],
  },
  {
    key: 'shipping.approver',
    moduleKey: 'shipping',
    moduleLabel: 'งานจัดส่ง',
    label: 'ผู้อนุมัติ (ใบโอนจัดส่ง)',
    description: 'ผู้ลงชื่อช่องผู้อนุมัติบนใบโอนจัดส่ง',
    selectionKind: 'single',
    defaultMode: 'allow_positions',
    defaultPositionNames: ['staff'],
  },
  {
    key: 'shipping.lampang_account',
    moduleKey: 'shipping',
    moduleLabel: 'งานจัดส่ง',
    label: 'บัญชี-ลำปาง (ใบโอนจัดส่ง)',
    description: 'ผู้ลงชื่อช่องบัญชี-ลำปางบนใบโอนจัดส่ง',
    selectionKind: 'single',
    defaultMode: 'allow_positions',
    defaultPositionNames: ['staff', 'บัญชี'],
  },
  {
    key: 'shipping.sender',
    moduleKey: 'shipping',
    moduleLabel: 'งานจัดส่ง',
    label: 'ผู้ส่งของ (ใบโอนจัดส่ง)',
    description: 'ผู้ลงชื่อช่องผู้ส่งของฝั่งโรงงานบนใบโอนจัดส่ง',
    selectionKind: 'single',
    defaultMode: 'global',
    defaultPositionNames: [],
  },
] as const satisfies readonly {
  key: string;
  moduleKey: string;
  moduleLabel: string;
  label: string;
  description: string;
  selectionKind: EmployeeSelectionKind;
  defaultMode: EmployeeSelectionMode;
  defaultPositionNames: readonly string[];
}[];

export type EmployeeSelectionSlotKey = (typeof EMPLOYEE_SELECTION_SLOTS)[number]['key'];

export const SLOT_DEFINITION_MAP = new Map<EmployeeSelectionSlotKey, EmployeeSelectionSlotDefinition>(
  EMPLOYEE_SELECTION_SLOTS.map((slot) => [slot.key, slot]),
);

export async function migrateEmployeeSelection(db: Db): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS employee_selection_policy_meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      updated_by TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      defaults_seeded BOOLEAN NOT NULL DEFAULT false
    );
    ALTER TABLE employee_selection_policy_meta
      ADD COLUMN IF NOT EXISTS defaults_seeded BOOLEAN NOT NULL DEFAULT false;
    INSERT INTO employee_selection_policy_meta (id, updated_by, defaults_seeded)
    VALUES (1, 'system', false)
    ON CONFLICT (id) DO NOTHING;

    CREATE TABLE IF NOT EXISTS employee_selection_global_exclusions (
      position_id INTEGER PRIMARY KEY REFERENCES positions(id) ON DELETE CASCADE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS employee_selection_slot_rules (
      slot_key TEXT PRIMARY KEY,
      mode TEXT NOT NULL DEFAULT 'global' CHECK (mode IN ('global', 'allow_positions')),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS employee_selection_slot_positions (
      slot_key TEXT NOT NULL REFERENCES employee_selection_slot_rules(slot_key) ON DELETE CASCADE,
      position_id INTEGER NOT NULL REFERENCES positions(id) ON DELETE CASCADE,
      PRIMARY KEY (slot_key, position_id)
    );
  `);

  for (const slot of EMPLOYEE_SELECTION_SLOTS) {
    await db.query(
      `INSERT INTO employee_selection_slot_rules (slot_key, mode)
       VALUES ($1, 'global')
       ON CONFLICT (slot_key) DO NOTHING`,
      [slot.key],
    );
  }

  const meta = (await db.query(`SELECT defaults_seeded FROM employee_selection_policy_meta WHERE id = 1`)).rows[0];
  if (meta?.defaults_seeded) return;

  const positionRows = (await db.query(`SELECT id, name FROM positions`)).rows;
  const posIdByName = new Map<string, number>();
  for (const row of positionRows) {
    posIdByName.set(String(row.name ?? '').trim().toLowerCase(), Number(row.id));
  }

  for (const name of DEFAULT_GLOBAL_EXCLUDED_POSITION_NAMES) {
    const id = posIdByName.get(name);
    if (id) {
      await db.query(
        `INSERT INTO employee_selection_global_exclusions (position_id)
         VALUES ($1)
         ON CONFLICT (position_id) DO NOTHING`,
        [id],
      );
    }
  }

  for (const slot of EMPLOYEE_SELECTION_SLOTS) {
    if (slot.defaultMode === 'allow_positions') {
      const matchedIds = slot.defaultPositionNames
        .map((name) => posIdByName.get(name.trim().toLowerCase()))
        .filter((id): id is number => Boolean(id));
      if (matchedIds.length > 0) {
        await db.query(
          `UPDATE employee_selection_slot_rules SET mode = 'allow_positions', updated_at = now() WHERE slot_key = $1`,
          [slot.key],
        );
        for (const posId of matchedIds) {
          await db.query(
            `INSERT INTO employee_selection_slot_positions (slot_key, position_id)
             VALUES ($1, $2)
             ON CONFLICT (slot_key, position_id) DO NOTHING`,
            [slot.key, posId],
          );
        }
      }
    }
  }

  await db.query(`UPDATE employee_selection_policy_meta SET defaults_seeded = true WHERE id = 1`);
}

/**
 * When a brand-new position named Dev or ผู้บริหาร is created before an admin has ever
 * saved a custom policy (meta.updated_by === 'system'), auto-add it to global exclusions
 * so fresh installations and tests keep Dev/ผู้บริหาร excluded out of the box.
 */
export async function syncDefaultGlobalExclusionOnPositionCreate(
  db: Db,
  positionId: number,
  positionName: string,
): Promise<void> {
  const key = positionName.trim().toLowerCase();
  if (!(DEFAULT_GLOBAL_EXCLUDED_POSITION_NAMES as readonly string[]).includes(key)) return;
  const meta = (await db.query(`SELECT updated_by FROM employee_selection_policy_meta WHERE id = 1`)).rows[0];
  if (!meta || String(meta.updated_by ?? '') !== 'system') return;
  await db.query(
    `INSERT INTO employee_selection_global_exclusions (position_id)
     VALUES ($1)
     ON CONFLICT (position_id) DO NOTHING`,
    [positionId],
  );
}
