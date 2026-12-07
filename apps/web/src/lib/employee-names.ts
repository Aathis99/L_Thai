export interface EmployeeNameParts {
  prefix: string;
  first_name: string;
  last_name: string;
}

export const standardEmployeePrefixes = ["นาย", "นาง", "นางสาว"];
export const customEmployeePrefix = "__custom__";

export function normalizeEmployeeNamePart(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function formatEmployeeName(employee: EmployeeNameParts): string {
  return [employee.prefix, employee.first_name, employee.last_name]
    .map(normalizeEmployeeNamePart).filter(Boolean).join(" ");
}

function digitsOnly(value: string): string {
  return value.replace(/\D+/g, "");
}

function isDigitLikeQuery(value: string): boolean {
  return /^[\d\s()-]+$/.test(value) && digitsOnly(value).length >= 2;
}

export function matchesEmployeeSearch(employee: EmployeeNameParts, query: string): boolean {
  const search = normalizeEmployeeNamePart(query).toLocaleLowerCase("th");
  if (!search) return true;

  const rawValues = [formatEmployeeName(employee), ...Object.values(employee)]
    .map((value) => String(value ?? "").trim())
    .filter(Boolean);
  const textHaystack = rawValues.map((value) => value.toLocaleLowerCase("th"));
  const digitHaystack = rawValues.map(digitsOnly).filter((value) => value.length >= 2);

  if (isDigitLikeQuery(search)) {
    const queryDigits = digitsOnly(search);
    if (digitHaystack.some((value) => value.includes(queryDigits))) return true;
  }

  const tokens = search.split(" ").filter(Boolean);
  return tokens.every((token) => {
    if (textHaystack.some((value) => value.includes(token))) return true;
    if (isDigitLikeQuery(token)) {
      const tokenDigits = digitsOnly(token);
      return digitHaystack.some((value) => value.includes(tokenDigits));
    }
    return false;
  });
}

export function employeePrefixSelection(prefix: string): string {
  return !prefix || standardEmployeePrefixes.includes(prefix) ? prefix : customEmployeePrefix;
}
