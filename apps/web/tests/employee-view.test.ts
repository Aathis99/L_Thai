import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadBindings, transformSync } from "next/dist/build/swc/index.js";
import { matchesEmployeeSearch } from "../src/lib/employee-names.ts";
import {
  DEFAULT_EMPLOYEE_FILTERS,
  EMPLOYEE_UNASSIGNED,
  employeeDepartmentOptions,
  employeeSummaryStats,
  filterEmployees,
  formatEmployeeIdentityLines,
  hasActiveEmployeeFilters,
} from "../src/lib/employee-view.ts";
import { emptyRecords, type Employee, type SessionUser } from "../src/lib/types.ts";

await loadBindings();
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier) && context.parentURL) {
      for (const suffix of [".tsx", ".ts"]) {
        const url = new URL(`${specifier}${suffix}`, context.parentURL);
        if (existsSync(url)) return nextResolve(url.href, context);
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith(".tsx")) {
      return {
        format: "module",
        shortCircuit: true,
        source: transformSync(readFileSync(fileURLToPath(url), "utf8"), {
          filename: fileURLToPath(url),
          jsc: {
            parser: { syntax: "typescript", tsx: true },
            transform: { react: { runtime: "automatic" } },
          },
          module: { type: "es6" },
        }).code,
      };
    }
    return nextLoad(url, context);
  },
});

const { default: RecordTable } = await import("../src/components/record-table.tsx");

const adminUser: SessionUser = {
  id: 1,
  username: "admin",
  name: "ผู้ดูแลระบบ",
  role_id: 1,
  role_name: "ผู้ดูแลระบบ",
  permissions: ["employees.read", "employees.create", "employees.update", "employees.delete"],
};

const sampleEmployees: Employee[] = [
  {
    id: 1,
    code: "emp001",
    prefix: "นาย",
    first_name: "ธนโชติ",
    last_name: "วนาวัฒน์",
    department: "บริหาร",
    position_id: 5,
    position_name: "ผู้บริหาร",
    phone: "0871921001",
    social_security_number: "3130200403455",
    taxpayer_id: "3130200403455",
    active: 1,
    archived: 0,
  },
  {
    id: 6,
    code: "emp006",
    prefix: "นางสาว",
    first_name: "สิริวรรณ",
    last_name: "แปงนุจา",
    department: "STAFF",
    position_id: 6,
    position_name: "STAFF",
    phone: "0660259466",
    social_security_number: "1529900586461",
    taxpayer_id: "1529900586461",
    active: 1,
    archived: 0,
  },
  {
    id: 18,
    code: "emp018",
    prefix: "นาย",
    first_name: "YI",
    last_name: "WIN",
    department: "ฝ่ายผลิต",
    position_id: 1,
    position_name: "คนงาน",
    phone: "0942579664",
    social_security_number: "6015601618932",
    taxpayer_id: "0991020411017",
    active: 1,
    archived: 0,
  },
  {
    id: 37,
    code: "emp037",
    prefix: "นาย",
    first_name: "อธิศ",
    last_name: "วงค์เจริญ",
    department: "",
    position_id: 3,
    position_name: "Dev",
    phone: "",
    social_security_number: "1111111111111",
    taxpayer_id: "1111111111111",
    active: 0,
    archived: 0,
  },
  {
    id: 99,
    code: "emp099",
    prefix: "นาย",
    first_name: "เก่า",
    last_name: "ลบแล้ว",
    department: "ฝ่ายผลิต",
    position_id: null,
    position_name: null,
    phone: "",
    social_security_number: "",
    taxpayer_id: "",
    active: 0,
    archived: 1,
  },
];

test("smart employee search supports multi-token queries and formatted digits", () => {
  assert.equal(matchesEmployeeSearch(sampleEmployees[2], "ฝ่ายผลิต WIN"), true);
  assert.equal(matchesEmployeeSearch(sampleEmployees[2], "คนงาน yi"), true);
  assert.equal(matchesEmployeeSearch(sampleEmployees[0], "087-192-1001"), true);
  assert.equal(matchesEmployeeSearch(sampleEmployees[0], "3 1302 00403"), true);
  assert.equal(matchesEmployeeSearch(sampleEmployees[1], "STAFF 066-025"), true);
  assert.equal(matchesEmployeeSearch(sampleEmployees[2], "ฝ่ายผลิต ธนโชติ"), false);
});

test("employeeSummaryStats counts current, active, inactive, and archived accurately", () => {
  assert.deepEqual(employeeSummaryStats(sampleEmployees), {
    current: 4,
    active: 3,
    inactive: 1,
    archived: 1,
  });
});

test("employeeDepartmentOptions collects sorted unique non-archived departments and unassigned flag", () => {
  const result = employeeDepartmentOptions(sampleEmployees);
  assert.equal(result.hasUnassigned, true);
  assert.deepEqual(result.departments.sort(), ["STAFF", "บริหาร", "ฝ่ายผลิต"].sort());
});

test("filterEmployees combines status, department, position, and smart search cleanly", () => {
  assert.equal(filterEmployees(sampleEmployees, DEFAULT_EMPLOYEE_FILTERS).length, 4);
  assert.deepEqual(
    filterEmployees(sampleEmployees, { ...DEFAULT_EMPLOYEE_FILTERS, department: "ฝ่ายผลิต" }).map((e) => e.code),
    ["emp018"],
  );
  assert.deepEqual(
    filterEmployees(sampleEmployees, { ...DEFAULT_EMPLOYEE_FILTERS, department: EMPLOYEE_UNASSIGNED }).map((e) => e.code),
    ["emp037"],
  );
  assert.deepEqual(
    filterEmployees(sampleEmployees, { ...DEFAULT_EMPLOYEE_FILTERS, position: "6" }).map((e) => e.code),
    ["emp006"],
  );
  assert.deepEqual(
    filterEmployees(sampleEmployees, { ...DEFAULT_EMPLOYEE_FILTERS, status: "inactive" }).map((e) => e.code),
    ["emp037"],
  );
  assert.deepEqual(
    filterEmployees(sampleEmployees, {
      query: "",
      status: "archived",
      department: "",
      position: EMPLOYEE_UNASSIGNED,
    }).map((e) => e.code),
    ["emp099"],
  );
});

test("hasActiveEmployeeFilters detects non-default filter state", () => {
  assert.equal(hasActiveEmployeeFilters(DEFAULT_EMPLOYEE_FILTERS), false);
  assert.equal(hasActiveEmployeeFilters({ ...DEFAULT_EMPLOYEE_FILTERS, query: "emp" }), true);
  assert.equal(hasActiveEmployeeFilters({ ...DEFAULT_EMPLOYEE_FILTERS, status: "active" }), true);
  assert.equal(hasActiveEmployeeFilters({ ...DEFAULT_EMPLOYEE_FILTERS, department: "STAFF" }), true);
  assert.equal(hasActiveEmployeeFilters({ ...DEFAULT_EMPLOYEE_FILTERS, position: "1" }), true);
});

test("formatEmployeeIdentityLines collapses identical IDs and labels distinct IDs", () => {
  assert.deepEqual(formatEmployeeIdentityLines(sampleEmployees[0]), [
    { label: null, value: "3130200403455" },
  ]);
  assert.deepEqual(formatEmployeeIdentityLines(sampleEmployees[2]), [
    { label: "ปชช.", value: "0991020411017" },
    { label: "ปกส.", value: "6015601618932" },
  ]);
  assert.deepEqual(formatEmployeeIdentityLines(sampleEmployees[4]), []);
  assert.deepEqual(
    formatEmployeeIdentityLines({ taxpayer_id: "123", social_security_number: "" }),
    [{ label: "ปชช.", value: "123" }],
  );
});

test("RecordTable renders compact 7-column employee table, position chips, and collapsed/split IDs", () => {
  const html = renderToStaticMarkup(
    createElement(RecordTable, {
      view: "employees",
      records: { ...emptyRecords(), employees: sampleEmployees.slice(0, 3) },
      user: adminUser,
      permissions: {},
      query: "",
      filter: "current",
      totalCount: 3,
      serverFiltered: true,
      hasActiveFilters: false,
      onClearFilters: () => {},
      onEdit: () => {},
      onDelete: () => {},
      onCreate: () => {},
    }),
  );
  assert.match(html, /เลข ปชช\. \/ ปกส\./);
  assert.match(html, /people-pos-chip">ผู้บริหาร</);
  assert.match(html, /people-pos-chip">คนงาน</);
  assert.match(html, /3130200403455/);
  assert.match(html, /people-id-tag">ปชช\.<\/span><span class="people-num">0991020411017</);
  assert.match(html, /people-id-tag">ปกส\.<\/span><span class="people-num">6015601618932</);
  assert.doesNotMatch(html, /PEOPLE &amp; ACCESS/);
});

test("RecordTable shows clear-filters action in filtered employee empty state", () => {
  const html = renderToStaticMarkup(
    createElement(RecordTable, {
      view: "employees",
      records: emptyRecords(),
      user: adminUser,
      permissions: {},
      query: "ไม่พบแน่ๆ",
      filter: "current",
      totalCount: 0,
      serverFiltered: true,
      hasActiveFilters: true,
      onClearFilters: () => {},
      onEdit: () => {},
      onDelete: () => {},
      onCreate: () => {},
    }),
  );
  assert.match(html, /ไม่พบพนักงานตามเงื่อนไขที่ค้นหา/);
  assert.match(html, /ล้างตัวกรองทั้งหมด/);
});
