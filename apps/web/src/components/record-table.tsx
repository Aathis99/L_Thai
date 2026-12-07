"use client";

import type { ReactNode } from "react";
import { Badge } from "./fields";
import { formatEmployeeName, matchesEmployeeSearch } from "../lib/employee-names";
import { formatEmployeeIdentityLines } from "../lib/employee-view";
import { matchesEmployeeFilter } from "../lib/model";
import {
  labels,
  type EditableRecord,
  type Employee,
  type Records,
  type SessionUser,
  type View,
} from "../lib/types";

function EmptyIcon({ view }: { view: View }) {
  const props = {
    width: 24,
    height: 24,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (view) {
    case "employees":
      return (
        <svg {...props}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case "positions":
      return (
        <svg {...props}>
          <rect x="2" y="7" width="20" height="14" rx="2" />
          <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
        </svg>
      );
    case "users":
      return (
        <svg {...props}>
          <circle cx="12" cy="8" r="4" />
          <path d="M20 21a8 8 0 0 0-16 0" />
        </svg>
      );
    case "roles":
      return (
        <svg {...props}>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      );
    case "audit":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      );
  }
}

function PlusIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}

export default function RecordTable({
  view,
  records,
  user,
  permissions,
  query,
  filter,
  totalCount,
  serverFiltered = false,
  hasActiveFilters,
  onClearFilters,
  onEdit,
  onDelete,
  onCreate,
}: {
  view: View;
  records: Records;
  user: SessionUser;
  permissions: Record<string, string>;
  query: string;
  filter: string;
  totalCount?: number;
  serverFiltered?: boolean;
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
  onEdit: (item: EditableRecord) => void;
  onDelete: (item: EditableRecord) => void;
  onCreate: () => void;
}) {
  const match = (item: object) =>
    Object.values(item).some((value) =>
      String(value ?? "")
        .toLocaleLowerCase("th")
        .includes(query.trim().toLocaleLowerCase("th")),
    );
  const can = (permission: string) => user.permissions.includes(permission);
  const editable =
    view === "employees" ? can("employees.update") : can(`${view}.manage`);
  const removable =
    view === "employees" ? can("employees.delete") : can(`${view}.manage`);

  const actions = (item: EditableRecord) => {
    const name = "first_name" in item ? formatEmployeeName(item) : item.name;
    if (
      ("archived" in item && item.archived) ||
      (view === "roles" && item.id === 1)
    )
      return <span className="text-factory-muted">—</span>;
    return (
      <div className="people-row-actions">
        {editable && (
          <button
            type="button"
            className="table-button warning people-action-btn"
            aria-label={`แก้ไข ${name}`}
            onClick={() => onEdit(item)}
          >
            แก้ไข
          </button>
        )}
        {removable && (
          <button
            type="button"
            className="table-button danger people-action-btn"
            aria-label={`ลบ ${name}`}
            onClick={() => onDelete(item)}
          >
            ลบ
          </button>
        )}
      </div>
    );
  };

  const filtered =
    hasActiveFilters ??
    Boolean(query.trim() || (view === "employees" && filter !== "current"));
  const creatable =
    view !== "audit" &&
    (view === "employees" ? can("employees.create") : can(`${view}.manage`));

  if (view === "employees") {
    const employeeRows: Employee[] = serverFiltered
      ? records.employees
      : records.employees
          .filter((item) => matchesEmployeeSearch(item, query))
          .filter((item) => matchesEmployeeFilter(item, filter));
    const displayTotal = totalCount ?? employeeRows.length;

    return (
      <>
        <p className="people-result-summary" aria-live="polite">
          แสดง <strong>{employeeRows.length.toLocaleString("th-TH")}</strong> จากทั้งหมด{" "}
          <strong>{displayTotal.toLocaleString("th-TH")}</strong> คน
        </p>
        {employeeRows.length ? (
          <div className="people-table-wrap people-employees-wrap">
            <table className="people-table people-employees-table">
              <thead>
                <tr>
                  <th scope="col" className="people-col-code">รหัส</th>
                  <th scope="col" className="people-col-name">ชื่อพนักงาน</th>
                  <th scope="col" className="people-col-org">แผนก / ตำแหน่ง</th>
                  <th scope="col" className="people-col-phone">เบอร์โทร</th>
                  <th scope="col" className="people-col-id">เลข ปชช. / ปกส.</th>
                  <th scope="col" className="people-col-status">สถานะ</th>
                  <th scope="col" className="people-col-actions">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {employeeRows.map((item) => {
                  const fullName = formatEmployeeName(item);
                  const idLines = formatEmployeeIdentityLines(item);
                  const avatarChar = (item.first_name || fullName).trim().slice(0, 1) || "พ";
                  return (
                    <tr key={item.id} className="people-emp-row">
                      <td className="people-cell-code">
                        <span className="code">{item.code}</span>
                      </td>
                      <td className="people-cell-name">
                        <div className="person">
                          <span className="avatar small" aria-hidden="true">
                            {avatarChar}
                          </span>
                          <strong className="people-emp-name">{fullName}</strong>
                        </div>
                      </td>
                      <td className="people-cell-org">
                        <div className="people-org-stack">
                          <span className={item.department ? "people-dept-label" : "people-muted-inline"}>
                            {item.department || "ยังไม่ระบุแผนก"}
                          </span>
                          {item.position_name ? (
                            <span className="people-pos-chip">{item.position_name}</span>
                          ) : (
                            <span className="people-muted-inline">ยังไม่ระบุตำแหน่ง</span>
                          )}
                        </div>
                      </td>
                      <td className="people-cell-phone">
                        <span className={item.phone ? "people-num" : "text-factory-muted"}>
                          {item.phone || "—"}
                        </span>
                      </td>
                      <td className="people-cell-id">
                        {idLines.length ? (
                          <div className="people-id-stack">
                            {idLines.map((line, index) => (
                              <span key={`${line.label ?? "id"}-${index}`} className="people-id-line">
                                {line.label && <span className="people-id-tag">{line.label}</span>}
                                <span className="people-num">{line.value}</span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-factory-muted">—</span>
                        )}
                      </td>
                      <td className="people-cell-status">
                        <Badge active={item.active} archived={item.archived} />
                      </td>
                      <td className="people-cell-actions">{actions(item)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            <span className="empty-symbol" aria-hidden="true">
              <EmptyIcon view="employees" />
            </span>
            <h3>{filtered ? "ไม่พบพนักงานตามเงื่อนไขที่ค้นหา" : "ยังไม่มีทะเบียนพนักงาน"}</h3>
            <p>
              {filtered
                ? "ลองเปลี่ยนคำค้นหา หรือล้างตัวกรองแผนก ตำแหน่ง และสถานะ"
                : "เริ่มเพิ่มทะเบียนพนักงาน เพื่อใช้เชื่อมโยงข้อมูลในทุกส่วนงาน"}
            </p>
            {filtered && onClearFilters ? (
              <button type="button" className="button secondary" onClick={onClearFilters}>
                ล้างตัวกรองทั้งหมด
              </button>
            ) : (
              !filtered &&
              creatable && (
                <button type="button" className="button primary" onClick={onCreate}>
                  <PlusIcon />
                  <span>เพิ่มพนักงาน</span>
                </button>
              )
            )}
          </div>
        )}
      </>
    );
  }

  let headers: string[];
  let rows: { id: number; cells: ReactNode[] }[];
  if (view === "positions") {
    headers = ["ชื่อตำแหน่ง", "จัดการ"];
    rows = records.positions
      .filter(match)
      .map((item) => ({
        id: item.id,
        cells: [<strong key="name">{item.name}</strong>, actions(item)],
      }));
  } else if (view === "users") {
    headers = [
      "ชื่อผู้ใช้",
      "ชื่อที่แสดง",
      "บทบาท",
      "พนักงานที่เชื่อมโยง",
      "สถานะ",
      "จัดการ",
    ];
    rows = records.users.filter(match).map((item) => {
      const employee = records.employees.find(
        (candidate) => candidate.id === item.employee_id,
      );
      return {
        id: item.id,
        cells: [
          <span key="username">
            <span className="code">{item.username}</span>
            {item.id === user.id && <small className="you">คุณ</small>}
          </span>,
          item.name,
          item.role_name,
          item.employee_id
            ? employee
              ? formatEmployeeName(employee)
              : `พนักงาน #${item.employee_id}`
            : "ไม่เชื่อมโยง",
          <Badge active={item.active} key="status" />,
          actions(item),
        ],
      };
    });
  } else if (view === "roles") {
    headers = ["ชื่อบทบาท", "สิทธิ์ที่ได้รับ", "จัดการ"];
    rows = records.roles.filter(match).map((item) => ({
      id: item.id,
      cells: [
        <span key="name">
          <strong>{item.name}</strong>
          {item.id === 1 && <small className="subtext">บทบาทสงวนของระบบ</small>}
        </span>,
        <div className="permission-tags" key="permissions">
          {item.permissions.length ? (
            item.permissions.map((permission) => (
              <span key={permission}>
                {permissions[permission] || permission}
              </span>
            ))
          ) : (
            <span>ยังไม่มีสิทธิ์</span>
          )}
        </div>,
        actions(item),
      ],
    }));
  } else {
    headers = ["วัน / เวลา", "ผู้ทำรายการ", "การเปลี่ยนแปลง", "รหัสรายการ"];
    const auditList = serverFiltered ? records.audit : records.audit.filter(match);
    rows = auditList.map((item) => ({
      id: item.id,
      cells: [
        new Date(item.created_at).toLocaleString("th-TH", {
          timeZone: "Asia/Bangkok",
          dateStyle: "short",
          timeStyle: "short",
          hourCycle: "h23",
        }),
        item.actor,
        item.action,
        <span className="code" key="target">
          {item.target}
        </span>,
      ],
    }));
  }

  const displayTotal = totalCount ?? rows.length;
  return (
    <>
      <p className="people-result-summary" aria-live="polite">
        พบ <strong>{displayTotal.toLocaleString("th-TH")}</strong> รายการ
      </p>
      {rows.length ? (
        <div className="people-table-wrap">
          <table className="people-table">
            <thead>
              <tr>
                {headers.map((header) => (
                  <th
                    scope="col"
                    key={header}
                    className={header === "จัดการ" ? "people-col-actions" : undefined}
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  {row.cells.map((cell, index) => (
                    <td
                      key={index}
                      className={
                        headers[index] === "จัดการ" ? "people-cell-actions" : undefined
                      }
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">
          <span className="empty-symbol" aria-hidden="true">
            <EmptyIcon view={view} />
          </span>
          <h3>{filtered ? "ไม่พบรายการที่ค้นหา" : `ยังไม่มี${labels[view]}`}</h3>
          <p>
            {filtered
              ? "ลองเปลี่ยนคำค้นหาหรือเงื่อนไขการกรอง"
              : view === "positions"
                ? "เพิ่มตำแหน่ง เช่น ธุรการ หรือคนงาน เพื่อใช้ในทะเบียนพนักงาน"
                : "รายการจะปรากฏที่นี่เมื่อเริ่มใช้งาน"}
          </p>
          {filtered && onClearFilters ? (
            <button type="button" className="button secondary" onClick={onClearFilters}>
              ล้างคำค้นหา
            </button>
          ) : (
            !filtered &&
            creatable && (
              <button type="button" className="button primary" onClick={onCreate}>
                <PlusIcon />
                <span>เพิ่ม{view === "roles" ? "บทบาท" : labels[view]}</span>
              </button>
            )
          )}
        </div>
      )}
    </>
  );
}
