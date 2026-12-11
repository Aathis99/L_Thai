import { fail } from '../auth.js';
import { all, audit as log, one, type Db } from '../database.js';
import { formatEmployeeName } from '../employee-names.js';
import {
  EMPLOYEE_SELECTION_SLOTS,
  SLOT_DEFINITION_MAP,
  type EmployeeSelectionMode,
  type EmployeeSelectionSlotKey,
} from './schema.js';

export interface SelectableEmployee {
  id: number;
  code: string;
  prefix: string;
  first_name: string;
  last_name: string;
  name: string;
  department: string;
  position_id: number | null;
  position_name: string;
  active: boolean;
}

export interface SlotRuleSummary {
  slot_key: EmployeeSelectionSlotKey;
  mode: EmployeeSelectionMode;
  allowed_position_ids: number[];
  allowed_position_names: string[];
  excluded_position_names: string[];
  label: string;
}

export interface PolicyPositionOption {
  id: number;
  name: string;
  active_employee_count: number;
}

export interface PolicySlotConfig {
  slot_key: EmployeeSelectionSlotKey;
  module_key: string;
  module_label: string;
  label: string;
  description: string;
  selection_kind: 'single' | 'multiple';
  mode: EmployeeSelectionMode;
  allowed_position_ids: number[];
  rule_label: string;
  selectable_count: number;
}

export interface EmployeeSelectionPolicySnapshot {
  global_excluded_position_ids: number[];
  slots: PolicySlotConfig[];
  positions: PolicyPositionOption[];
  active_employees: SelectableEmployee[];
  meta: {
    updated_by: string;
    updated_at: string;
  };
}

interface LoadedPolicyState {
  globalExcludedIds: Set<number>;
  slotRules: Map<EmployeeSelectionSlotKey, { mode: EmployeeSelectionMode; allowedPositionIds: number[] }>;
  positionNameById: Map<number, string>;
  meta: { updated_by: string; updated_at: string };
}

async function loadPolicyState(db: Db): Promise<LoadedPolicyState> {
  // Sequential awaits keep this helper 100% PoolClient-safe inside transactions (no pg@9 DeprecationWarning).
  const positionRows = await all(db, `SELECT id, name FROM positions ORDER BY name, id`);
  const exclusionRows = await all(db, `SELECT position_id FROM employee_selection_global_exclusions ORDER BY position_id`);
  const ruleRows = await all(db, `SELECT slot_key, mode FROM employee_selection_slot_rules`);
  const slotPosRows = await all(
    db,
    `SELECT slot_key, position_id FROM employee_selection_slot_positions ORDER BY slot_key, position_id`,
  );
  const metaRow = await one(db, `SELECT updated_by, updated_at FROM employee_selection_policy_meta WHERE id = 1`);

  const positionNameById = new Map<number, string>();
  for (const row of positionRows) {
    positionNameById.set(Number(row.id), String(row.name ?? ''));
  }

  const globalExcludedIds = new Set<number>(exclusionRows.map((row) => Number(row.position_id)));

  const allowedBySlot = new Map<string, number[]>();
  for (const row of slotPosRows) {
    const key = String(row.slot_key);
    const list = allowedBySlot.get(key) ?? [];
    list.push(Number(row.position_id));
    allowedBySlot.set(key, list);
  }

  const modeBySlot = new Map<string, EmployeeSelectionMode>();
  for (const row of ruleRows) {
    modeBySlot.set(String(row.slot_key), row.mode === 'allow_positions' ? 'allow_positions' : 'global');
  }

  const slotRules = new Map<EmployeeSelectionSlotKey, { mode: EmployeeSelectionMode; allowedPositionIds: number[] }>();
  for (const def of EMPLOYEE_SELECTION_SLOTS) {
    const mode = modeBySlot.get(def.key) ?? 'global';
    const allowedPositionIds = allowedBySlot.get(def.key) ?? [];
    slotRules.set(def.key, {
      mode: mode === 'allow_positions' && allowedPositionIds.length > 0 ? 'allow_positions' : 'global',
      allowedPositionIds,
    });
  }

  return {
    globalExcludedIds,
    slotRules,
    positionNameById,
    meta: {
      updated_by: String(metaRow?.updated_by ?? 'system'),
      updated_at: metaRow?.updated_at ? new Date(metaRow.updated_at).toISOString() : new Date().toISOString(),
    },
  };
}

function matchesSlotRule(
  positionId: number | null,
  policy: LoadedPolicyState,
  slotKey: EmployeeSelectionSlotKey,
): boolean {
  const rule = policy.slotRules.get(slotKey) ?? { mode: 'global', allowedPositionIds: [] };
  if (rule.mode === 'allow_positions') {
    if (positionId === null) return false;
    return rule.allowedPositionIds.includes(positionId);
  }
  if (positionId === null) return true;
  return !policy.globalExcludedIds.has(positionId);
}

function buildRuleSummary(policy: LoadedPolicyState, slotKey: EmployeeSelectionSlotKey): SlotRuleSummary {
  const rule = policy.slotRules.get(slotKey) ?? { mode: 'global', allowedPositionIds: [] };
  if (rule.mode === 'allow_positions') {
    const names = rule.allowedPositionIds
      .map((id) => policy.positionNameById.get(id))
      .filter((name): name is string => Boolean(name));
    return {
      slot_key: slotKey,
      mode: 'allow_positions',
      allowed_position_ids: [...rule.allowedPositionIds],
      allowed_position_names: names,
      excluded_position_names: [],
      label: names.length ? `เฉพาะตำแหน่ง: ${names.join(', ')}` : 'เฉพาะตำแหน่งที่กำหนด',
    };
  }
  const excludedNames = [...policy.globalExcludedIds]
    .map((id) => policy.positionNameById.get(id))
    .filter((name): name is string => Boolean(name));
  return {
    slot_key: slotKey,
    mode: 'global',
    allowed_position_ids: [],
    allowed_position_names: [],
    excluded_position_names: excludedNames,
    label: excludedNames.length ? `ไม่รวมตำแหน่ง: ${excludedNames.join(', ')}` : 'พนักงานที่ปฏิบัติงานทั้งหมด',
  };
}

function mapEmployeeRow(row: any): SelectableEmployee {
  return {
    id: Number(row.id),
    code: String(row.code ?? ''),
    prefix: String(row.prefix ?? ''),
    first_name: String(row.first_name ?? ''),
    last_name: String(row.last_name ?? ''),
    name: formatEmployeeName(row),
    department: String(row.department ?? ''),
    position_id: row.position_id == null ? null : Number(row.position_id),
    position_name: row.position_name ? String(row.position_name) : '',
    active: Boolean(row.active),
  };
}

async function listAllActiveEmployees(db: Db): Promise<SelectableEmployee[]> {
  const rows = await all(
    db,
    `SELECT e.id, e.code, e.prefix, e.first_name, e.last_name, e.department,
            e.position_id, p.name AS position_name, e.active
     FROM employees e
     LEFT JOIN positions p ON p.id = e.position_id
     WHERE e.active = 1 AND e.archived = 0
     ORDER BY e.code, e.id`,
  );
  return rows.map(mapEmployeeRow);
}

export async function listSelectableEmployeesBySlots<K extends EmployeeSelectionSlotKey>(
  db: Db,
  slotKeys: readonly K[],
): Promise<{
  bySlot: Record<K, SelectableEmployee[]>;
  rules: Record<K, SlotRuleSummary>;
  union: SelectableEmployee[];
}> {
  const policy = await loadPolicyState(db);
  const activeEmployees = await listAllActiveEmployees(db);

  const bySlot = {} as Record<K, SelectableEmployee[]>;
  const rules = {} as Record<K, SlotRuleSummary>;
  const unionMap = new Map<number, SelectableEmployee>();

  for (const key of slotKeys) {
    const matched = activeEmployees.filter((emp) => matchesSlotRule(emp.position_id, policy, key));
    bySlot[key] = matched;
    rules[key] = buildRuleSummary(policy, key);
    for (const emp of matched) {
      if (!unionMap.has(emp.id)) unionMap.set(emp.id, emp);
    }
  }

  return {
    bySlot,
    rules,
    union: [...unionMap.values()],
  };
}

export async function listSelectableEmployeesForSlot(
  db: Db,
  slotKey: EmployeeSelectionSlotKey,
): Promise<{ employees: SelectableEmployee[]; rule: SlotRuleSummary }> {
  const result = await listSelectableEmployeesBySlots(db, [slotKey]);
  return {
    employees: result.bySlot[slotKey],
    rule: result.rules[slotKey],
  };
}

function buildRejectionMessage(
  emp: SelectableEmployee,
  label: string,
  summary: SlotRuleSummary,
): string {
  const posText = emp.position_name ? `ตำแหน่ง ${emp.position_name}` : 'ที่ยังไม่ระบุตำแหน่งงาน';
  return `ไม่สามารถเลือกพนักงาน${posText} (${emp.name}) สำหรับ${label}ได้ (${summary.label})`;
}

export async function validateEmployeeForSlot(
  db: Db,
  slotKey: EmployeeSelectionSlotKey,
  rawId: unknown,
  label: string,
  options?: { allowExistingId?: number | null; required?: boolean },
): Promise<SelectableEmployee | null> {
  const required = options?.required ?? true;
  if (rawId === undefined || rawId === null || rawId === '') {
    if (required) fail(`กรุณาเลือก${label}`);
    return null;
  }
  const id = typeof rawId === 'number' ? rawId : Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    fail(`ไม่พบพนักงานสำหรับ${label}`);
  }

  const row = await one(
    db,
    `SELECT e.id, e.code, e.prefix, e.first_name, e.last_name, e.department,
            e.position_id, p.name AS position_name, e.active, e.archived
     FROM employees e
     LEFT JOIN positions p ON p.id = e.position_id
     WHERE e.id = $1`,
    [id],
  );
  if (!row) fail(`ไม่พบพนักงานสำหรับ${label}`);

  const emp = mapEmployeeRow(row);
  if (options?.allowExistingId != null && id === options.allowExistingId) {
    return emp;
  }
  if (row.archived) fail(`ไม่พบพนักงานสำหรับ${label}`);
  if (!row.active) fail(`พนักงาน ${emp.name} ถูกปิดใช้งานแล้ว ไม่สามารถเลือกสำหรับ${label}ได้`);

  const policy = await loadPolicyState(db);
  if (!matchesSlotRule(emp.position_id, policy, slotKey)) {
    const summary = buildRuleSummary(policy, slotKey);
    fail(buildRejectionMessage(emp, label, summary));
  }
  return emp;
}

export async function validateEmployeesForSlot(
  db: Db,
  slotKey: EmployeeSelectionSlotKey,
  employeeIds: number[],
  label: string,
  options?: { allowExistingIds?: Iterable<number> },
): Promise<Map<number, SelectableEmployee>> {
  const uniqueIds = [...new Set(employeeIds)];
  const result = new Map<number, SelectableEmployee>();
  if (uniqueIds.length === 0) return result;

  const allowedExisting = new Set<number>(options?.allowExistingIds ?? []);
  const rows = await all(
    db,
    `SELECT e.id, e.code, e.prefix, e.first_name, e.last_name, e.department,
            e.position_id, p.name AS position_name, e.active, e.archived
     FROM employees e
     LEFT JOIN positions p ON p.id = e.position_id
     WHERE e.id = ANY($1::integer[])`,
    [uniqueIds],
  );

  const rowById = new Map<number, any>(rows.map((row) => [Number(row.id), row]));
  const policy = await loadPolicyState(db);
  const summary = buildRuleSummary(policy, slotKey);

  for (const id of uniqueIds) {
    const row = rowById.get(id);
    if (!row) fail(`ไม่พบพนักงานสำหรับ${label}`);
    const emp = mapEmployeeRow(row);
    if (allowedExisting.has(id)) {
      result.set(id, emp);
      continue;
    }
    if (row.archived) fail(`ไม่พบพนักงานสำหรับ${label}`);
    if (!row.active) fail(`พนักงาน ${emp.name} ถูกปิดใช้งานแล้ว ไม่สามารถเลือกสำหรับ${label}ได้`);
    if (!matchesSlotRule(emp.position_id, policy, slotKey)) {
      fail(buildRejectionMessage(emp, label, summary));
    }
    result.set(id, emp);
  }
  return result;
}

export async function getEmployeeSelectionPolicy(db: Db): Promise<EmployeeSelectionPolicySnapshot> {
  const policy = await loadPolicyState(db);
  const activeEmployees = await listAllActiveEmployees(db);
  const positionRows = await all(
    db,
    `SELECT p.id, p.name,
            count(e.id) FILTER (WHERE e.active = 1 AND e.archived = 0)::integer AS active_employee_count
     FROM positions p
     LEFT JOIN employees e ON e.position_id = p.id
     GROUP BY p.id, p.name
     ORDER BY p.name, p.id`,
  );

  const positions: PolicyPositionOption[] = positionRows.map((row) => ({
    id: Number(row.id),
    name: String(row.name ?? ''),
    active_employee_count: Number(row.active_employee_count ?? 0),
  }));

  const slots: PolicySlotConfig[] = EMPLOYEE_SELECTION_SLOTS.map((def) => {
    const rule = policy.slotRules.get(def.key) ?? { mode: 'global', allowedPositionIds: [] };
    const summary = buildRuleSummary(policy, def.key);
    const selectableCount = activeEmployees.filter((emp) => matchesSlotRule(emp.position_id, policy, def.key)).length;
    return {
      slot_key: def.key,
      module_key: def.moduleKey,
      module_label: def.moduleLabel,
      label: def.label,
      description: def.description,
      selection_kind: def.selectionKind,
      mode: rule.mode,
      allowed_position_ids: [...rule.allowedPositionIds],
      rule_label: summary.label,
      selectable_count: selectableCount,
    };
  });

  return {
    global_excluded_position_ids: [...policy.globalExcludedIds].sort((a, b) => a - b),
    slots,
    positions,
    active_employees: activeEmployees,
    meta: policy.meta,
  };
}

function parsePositionIdArray(raw: unknown, label: string, validPositionIds: Set<number>): number[] {
  if (!Array.isArray(raw)) fail(`${label}ไม่ถูกต้อง`);
  const ids: number[] = [];
  const seen = new Set<number>();
  for (const item of raw) {
    const id = typeof item === 'number' ? item : Number(item);
    if (!Number.isSafeInteger(id) || id <= 0 || !validPositionIds.has(id)) {
      fail(`ไม่พบตำแหน่งงานที่ระบุใน${label}`);
    }
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

export async function updateEmployeeSelectionPolicy(
  db: Db,
  body: Record<string, unknown>,
  actorUsername: string,
): Promise<EmployeeSelectionPolicySnapshot> {
  const positionRows = await all(db, `SELECT id, name FROM positions ORDER BY id`);
  const validPositionIds = new Set<number>(positionRows.map((row) => Number(row.id)));
  const posNameById = new Map<number, string>(positionRows.map((row) => [Number(row.id), String(row.name ?? '')]));

  const globalExcludedIds = parsePositionIdArray(
    body.global_excluded_position_ids,
    'ตำแหน่งที่งดแสดงทั้งระบบ',
    validPositionIds,
  );

  if (!Array.isArray(body.slots)) {
    fail('กรุณาส่งรายการกติกาจุดลงชื่อให้ครบถ้วน');
  }

  const parsedSlots = new Map<EmployeeSelectionSlotKey, { mode: EmployeeSelectionMode; allowedIds: number[] }>();
  for (const rawSlot of body.slots) {
    if (!rawSlot || typeof rawSlot !== 'object') fail('รูปแบบกติกาจุดลงชื่อไม่ถูกต้อง');
    const item = rawSlot as Record<string, unknown>;
    const slotKey = String(item.slot_key ?? '') as EmployeeSelectionSlotKey;
    const def = SLOT_DEFINITION_MAP.get(slotKey);
    if (!def) fail(`ไม่พบจุดลงชื่อ ${slotKey}`);
    const mode = item.mode === 'allow_positions' ? 'allow_positions' : item.mode === 'global' ? 'global' : null;
    if (!mode) fail(`โหมดของจุดลงชื่อ ${def.label} ไม่ถูกต้อง`);
    const allowedIds =
      mode === 'allow_positions'
        ? parsePositionIdArray(item.allowed_position_ids, `ตำแหน่งที่อนุญาตของ ${def.label}`, validPositionIds)
        : [];
    if (mode === 'allow_positions' && allowedIds.length === 0) {
      fail(`กรุณาเลือกตำแหน่งงานอย่างน้อย 1 ตำแหน่งสำหรับ ${def.label}`);
    }
    parsedSlots.set(slotKey, { mode, allowedIds });
  }

  await db.query(`DELETE FROM employee_selection_global_exclusions`);
  for (const posId of globalExcludedIds) {
    await db.query(
      `INSERT INTO employee_selection_global_exclusions (position_id, updated_at) VALUES ($1, now())`,
      [posId],
    );
  }

  for (const [slotKey, rule] of parsedSlots.entries()) {
    await db.query(
      `INSERT INTO employee_selection_slot_rules (slot_key, mode, updated_at)
       VALUES ($1, $2, now())
       ON CONFLICT (slot_key) DO UPDATE SET mode = EXCLUDED.mode, updated_at = now()`,
      [slotKey, rule.mode],
    );
    await db.query(`DELETE FROM employee_selection_slot_positions WHERE slot_key = $1`, [slotKey]);
    for (const posId of rule.allowedIds) {
      await db.query(
        `INSERT INTO employee_selection_slot_positions (slot_key, position_id) VALUES ($1, $2)`,
        [slotKey, posId],
      );
    }
  }

  await db.query(
    `INSERT INTO employee_selection_policy_meta (id, updated_by, updated_at)
     VALUES (1, $1, now())
     ON CONFLICT (id) DO UPDATE SET updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [actorUsername],
  );

  const excludedNames = globalExcludedIds.map((id) => posNameById.get(id) ?? `#${id}`);
  const restrictedCount = [...parsedSlots.values()].filter((r) => r.mode === 'allow_positions').length;
  const auditSummary = `งดแสดงทั้งระบบ: ${excludedNames.length ? excludedNames.join(', ') : 'ไม่มี'} · เฉพาะตำแหน่ง ${restrictedCount}/${EMPLOYEE_SELECTION_SLOTS.length} จุด`;
  await log(db, actorUsername, 'แก้ไขนโยบายเลือกพนักงาน', auditSummary);

  return getEmployeeSelectionPolicy(db);
}
