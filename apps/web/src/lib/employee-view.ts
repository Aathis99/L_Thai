import { matchesEmployeeSearch } from "./employee-names.ts";
import { matchesEmployeeFilter } from "./model.ts";
import type { Employee } from "./types.ts";

export const EMPLOYEE_UNASSIGNED = "__none__";

export type EmployeeStatusFilter =
  | "current"
  | "active"
  | "inactive"
  | "archived"
  | "all";

export interface EmployeeFilterState {
  query: string;
  status: EmployeeStatusFilter;
  department: string;
  position: string;
}

export const DEFAULT_EMPLOYEE_FILTERS: EmployeeFilterState = {
  query: "",
  status: "current",
  department: "",
  position: "",
};

export interface EmployeeSummaryStats {
  current: number;
  active: number;
  inactive: number;
  archived: number;
}

export function employeeSummaryStats(
  employees: readonly Pick<Employee, "active" | "archived">[],
): EmployeeSummaryStats {
  let current = 0;
  let active = 0;
  let inactive = 0;
  let archived = 0;
  for (const emp of employees) {
    if (emp.archived) {
      archived += 1;
      continue;
    }
    current += 1;
    if (emp.active) active += 1;
    else inactive += 1;
  }
  return { current, active, inactive, archived };
}

export function employeeDepartmentOptions(
  employees: readonly Pick<Employee, "department" | "archived">[],
): { departments: string[]; hasUnassigned: boolean } {
  const unique = new Set<string>();
  let hasUnassigned = false;
  for (const emp of employees) {
    if (emp.archived) continue;
    const dept = emp.department.trim();
    if (dept) unique.add(dept);
    else hasUnassigned = true;
  }
  const departments = Array.from(unique).sort((a, b) =>
    a.localeCompare(b, "th", { numeric: true }),
  );
  return { departments, hasUnassigned };
}

export function hasActiveEmployeeFilters(filters: EmployeeFilterState): boolean {
  return Boolean(
    filters.query.trim() ||
      filters.status !== "current" ||
      filters.department ||
      filters.position,
  );
}

export function filterEmployees(
  employees: readonly Employee[],
  filters: EmployeeFilterState,
): Employee[] {
  return employees.filter((emp) => {
    if (!matchesEmployeeFilter(emp, filters.status)) return false;

    if (filters.department === EMPLOYEE_UNASSIGNED) {
      if (emp.department.trim() !== "") return false;
    } else if (filters.department) {
      if (emp.department.trim() !== filters.department) return false;
    }

    if (filters.position === EMPLOYEE_UNASSIGNED) {
      if (emp.position_id !== null) return false;
    } else if (filters.position) {
      if (String(emp.position_id ?? "") !== filters.position) return false;
    }

    return matchesEmployeeSearch(emp, filters.query);
  });
}

export interface IdentityLine {
  label: "ปชช." | "ปกส." | null;
  value: string;
}

export function formatEmployeeIdentityLines(
  employee: Pick<Employee, "taxpayer_id" | "social_security_number">,
): IdentityLine[] {
  const tax = (employee.taxpayer_id ?? "").trim();
  const ssn = (employee.social_security_number ?? "").trim();
  if (!tax && !ssn) return [];
  if (tax && ssn && tax === ssn) return [{ label: null, value: tax }];
  const lines: IdentityLine[] = [];
  if (tax) lines.push({ label: "ปชช.", value: tax });
  if (ssn) lines.push({ label: "ปกส.", value: ssn });
  return lines;
}
