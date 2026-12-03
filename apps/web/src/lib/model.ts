import { customEmployeePrefix, normalizeEmployeeNamePart } from "./employee-names.ts";

export type EditableView = "employees" | "positions" | "users" | "roles";

export function editorPayload(
  view: EditableView,
  form: FormData,
  editing: boolean,
): Record<string, unknown> {
  const data: Record<string, unknown> = Object.fromEntries(form);
  if (view === "employees") {
    const selection = String(form.get("prefix_selection") ?? "");
    data.prefix = normalizeEmployeeNamePart(selection === customEmployeePrefix
      ? String(form.get("prefix_custom") ?? "") : selection);
    if (selection === customEmployeePrefix && !data.prefix)
      throw new Error("กรุณาระบุคำนำหน้าอื่น ๆ");
    data.first_name = normalizeEmployeeNamePart(String(form.get("first_name") ?? ""));
    data.last_name = normalizeEmployeeNamePart(String(form.get("last_name") ?? ""));
    delete data.prefix_selection;
    delete data.prefix_custom;
    delete data.name;
    if (!data.first_name) throw new Error("กรุณาระบุชื่อพนักงาน");
    for (const [field, label, limit] of [["prefix", "คำนำหน้า", 40], ["first_name", "ชื่อ", 120], ["last_name", "นามสกุล", 120]] as const) {
      if (String(data[field]).length > limit) throw new Error(`${label}ต้องไม่เกิน ${limit} ตัวอักษร`);
    }
  }
  if (view === "employees" || view === "users")
    data.active = form.has("active");
  for (const key of ["position_id", "role_id", "employee_id"]) {
    if (Object.hasOwn(data, key))
      data[key] = data[key] ? Number(data[key]) : null;
  }
  if (view === "roles") data.permissions = form.getAll("permissions");
  if (view === "users" && editing && !data.password) delete data.password;
  return data;
}

export function matchesEmployeeFilter(
  employee: { active: number; archived: number },
  filter: string,
): boolean {
  if (filter === "all") return true;
  if (filter === "archived") return Boolean(employee.archived);
  if (employee.archived) return false;
  if (filter === "active") return Boolean(employee.active);
  if (filter === "inactive") return !employee.active;
  return true;
}

export type NavGroupId = "executive" | "production" | "master" | "people";
export type CollapsedNavGroups = Record<NavGroupId, boolean>;

export function defaultCollapsedNavGroups(
  activeGroupId: NavGroupId | null,
  hasProductionGroup: boolean,
): CollapsedNavGroups {
  return {
    executive: false,
    production: false,
    master: false,
    people: hasProductionGroup && activeGroupId !== "people",
  };
}

export function readCollapsedNavGroups(
  raw: string | null,
  fallback: CollapsedNavGroups,
): CollapsedNavGroups {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object") return fallback;
    return {
      executive: typeof parsed.executive === "boolean" ? parsed.executive : fallback.executive,
      production: typeof parsed.production === "boolean" ? parsed.production : fallback.production,
      master: typeof parsed.master === "boolean" ? parsed.master : fallback.master,
      people: typeof parsed.people === "boolean" ? parsed.people : fallback.people,
    };
  } catch {
    return fallback;
  }
}

export function toggleNavGroup(
  current: CollapsedNavGroups,
  groupId: NavGroupId,
): CollapsedNavGroups {
  return { ...current, [groupId]: !current[groupId] };
}

export function ensureGroupExpanded(
  current: CollapsedNavGroups,
  groupId: NavGroupId | null,
): CollapsedNavGroups {
  if (!groupId || !current[groupId]) return current;
  return { ...current, [groupId]: false };
}
