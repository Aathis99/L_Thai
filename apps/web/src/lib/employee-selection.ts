export type EmployeeSelectionMode = "global" | "allow_positions";
export type EmployeeSelectionKind = "single" | "multiple";

export interface SelectableEmployee {
  id: number;
  code: string;
  name: string;
  department?: string;
  position_id?: number | null;
  position_name?: string;
  active?: boolean;
  prefix?: string;
  first_name?: string;
  last_name?: string;
  historical?: boolean;
}

export interface SlotRuleSummary {
  slot_key: string;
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
  slot_key: string;
  module_key: string;
  module_label: string;
  label: string;
  description: string;
  selection_kind: EmployeeSelectionKind;
  mode: EmployeeSelectionMode;
  allowed_position_ids: number[];
  rule_label: string;
  selectable_count: number;
}

export interface EmployeeSelectionPolicyResponse {
  global_excluded_position_ids: number[];
  slots: PolicySlotConfig[];
  positions: PolicyPositionOption[];
  active_employees: SelectableEmployee[];
  meta: {
    updated_by: string;
    updated_at: string;
  };
}

export interface EditableSlotRule {
  slot_key: string;
  mode: EmployeeSelectionMode;
  allowed_position_ids: number[];
}

export function normalizeEmployeeOption(raw: {
  id: number;
  code?: string | null;
  name?: string | null;
  prefix?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  department?: string | null;
  position_id?: number | null;
  position_name?: string | null;
  active?: boolean;
  historical?: boolean;
}): SelectableEmployee {
  const composed = [raw.prefix, raw.first_name, raw.last_name]
    .map((part) => (part ?? "").trim())
    .filter(Boolean)
    .join(" ");
  return {
    id: Number(raw.id),
    code: String(raw.code ?? "").trim(),
    name: (raw.name ?? "").trim() || composed || `#${raw.id}`,
    department: String(raw.department ?? "").trim(),
    position_id: raw.position_id ?? null,
    position_name: String(raw.position_name ?? "").trim(),
    active: raw.active ?? true,
    historical: raw.historical ?? false,
  };
}

export function buildEmployeeSearchHaystack(employee: SelectableEmployee): string {
  return [
    employee.code,
    employee.name,
    employee.position_name ?? "",
    employee.department ?? "",
  ]
    .join(" ")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function filterSelectableEmployees(
  employees: readonly SelectableEmployee[],
  query: string,
): SelectableEmployee[] {
  const normalized = query.trim().replace(/\s+/g, " ").toLowerCase();
  if (!normalized) return [...employees];
  const tokens = normalized.split(" ").filter(Boolean);
  return employees.filter((emp) => {
    const hay = buildEmployeeSearchHaystack(emp);
    return tokens.every((token) => hay.includes(token));
  });
}

export function resolveHistoricalOption(
  options: readonly SelectableEmployee[],
  selectedId: number | null | undefined,
  fallback?: { name?: string | null; code?: string | null; position_name?: string | null },
): SelectableEmployee | null {
  if (!selectedId || !Number.isFinite(selectedId)) return null;
  if (options.some((opt) => opt.id === selectedId)) return null;
  const label = (fallback?.name ?? "").trim() || `พนักงาน #${selectedId}`;
  return {
    id: selectedId,
    code: (fallback?.code ?? "").trim(),
    name: label,
    position_name: (fallback?.position_name ?? "").trim(),
    active: false,
    historical: true,
  };
}

export function computeLiveSlotPreview(
  globalExcludedIds: readonly number[],
  slotRule: EditableSlotRule,
  allActiveEmployees: readonly SelectableEmployee[],
  positions: readonly PolicyPositionOption[],
): {
  employees: SelectableEmployee[];
  ruleLabel: string;
  overridingGlobalPositionNames: string[];
} {
  const excludedSet = new Set(globalExcludedIds);
  const posNameById = new Map<number, string>(positions.map((p) => [p.id, p.name]));

  if (slotRule.mode === "allow_positions") {
    const allowedSet = new Set(slotRule.allowed_position_ids);
    const matched = allActiveEmployees.filter(
      (emp) => emp.position_id != null && allowedSet.has(emp.position_id),
    );
    const allowedNames = slotRule.allowed_position_ids
      .map((id) => posNameById.get(id))
      .filter((name): name is string => Boolean(name));
    const overriding = slotRule.allowed_position_ids
      .filter((id) => excludedSet.has(id))
      .map((id) => posNameById.get(id))
      .filter((name): name is string => Boolean(name));
    return {
      employees: matched,
      ruleLabel: allowedNames.length
        ? `เฉพาะตำแหน่ง: ${allowedNames.join(", ")}`
        : "ยังไม่ได้เลือกตำแหน่งที่อนุญาต",
      overridingGlobalPositionNames: overriding,
    };
  }

  const matched = allActiveEmployees.filter(
    (emp) => emp.position_id == null || !excludedSet.has(emp.position_id),
  );
  const excludedNames = globalExcludedIds
    .map((id) => posNameById.get(id))
    .filter((name): name is string => Boolean(name));
  return {
    employees: matched,
    ruleLabel: excludedNames.length
      ? `ไม่รวมตำแหน่ง: ${excludedNames.join(", ")}`
      : "พนักงานที่ปฏิบัติงานทั้งหมด",
    overridingGlobalPositionNames: [],
  };
}

export function formatPolicyUpdatedAtBangkok(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}
