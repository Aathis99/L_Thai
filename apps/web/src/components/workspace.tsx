"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { InlineAlert } from "./alert/inline-alert";
import { useAlert } from "./alert/provider";
import Auth from "./auth";
import CategoryPanel from "./category/panel";
import KilnArea from "./kiln-prototype/area";
import type { KilnTab } from "./kiln/panel";
import GlazingPage from "./finishing/glazing";
import Dialog, { type DialogState } from "./dialog";
import ThemeToggle from "./theme-toggle";
import { Brand } from "./fields";
import PressingPanel from "./pressing/panel";
import RecordTable from "./record-table";
import StockPanel from "./stock/panel";
import RawClayPanel from "./raw-clay/panel";
import ExecutivePanel from "./executive/panel";
const ShippingPanel = dynamic(() => import("./shipping/panel"), { ssr: false });
import { PaginationBar, QuickRangeBar } from "./ui/pagination";
import { visibleCategoryTabs, type CategoryTab } from "../lib/category";
import {
  paginateSlice,
  resolveQuickRange,
  useDebouncedValue,
  type QuickRangePreset,
} from "../lib/pagination";
import {
  EMPLOYEE_UNASSIGNED,
  employeeDepartmentOptions,
  employeeSummaryStats,
  filterEmployees,
  hasActiveEmployeeFilters,
  type EmployeeStatusFilter,
} from "../lib/employee-view";
import {
  defaultCollapsedNavGroups,
  ensureGroupExpanded,
  readCollapsedNavGroups,
  toggleNavGroup,
  type CollapsedNavGroups,
  type NavGroupId,
} from "../lib/model";
import { canOpenPressing } from "../lib/pressing";
import { visibleStockTabs, type StockTab } from "../lib/stock";
import {
  allowed,
  emptyRecords,
  labels,
  subtitles,
  views,
  type Api,
  type Records,
  type SessionUser,
  type View,
} from "../lib/types";

type WorkspaceView = View | "executive" | "pressing" | "category" | "glazing" | "firing" | "qc" | "stock" | "shipping" | "raw-clay";
const workspaceViews: WorkspaceView[] = ["executive", ...views, "category", "raw-clay", "stock", "shipping", "pressing", "glazing", "firing", "qc"];

const navGroups: { id: NavGroupId; title: string; views: WorkspaceView[] }[] = [
  { id: "executive", title: "สำหรับผู้บริหาร", views: ["executive"] },
  { id: "production", title: "สายการผลิต", views: ["raw-clay", "pressing", "glazing", "firing", "qc", "stock", "shipping"] },
  { id: "master", title: "ข้อมูลหลัก", views: ["category"] },
  { id: "people", title: "บุคลากรและระบบ", views: ["employees", "positions", "roles", "users", "audit"] },
];

const sidebarStorageKey = "lthai.sidebar.collapsed.v1";

function groupForView(target: WorkspaceView | null): NavGroupId | null {
  if (!target) return null;
  return navGroups.find((group) => group.views.includes(target))?.id ?? null;
}

function NavIcon({ name, size = 18 }: { name: WorkspaceView | "factory" | "logout" | "search" | "active" | "plus" | "refresh" | "clear"; size?: number }) {
  const props = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (name) {
    case "executive":
      return <svg {...props}><path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 5-6" /><circle cx="19" cy="8" r="1.5" /></svg>;
    case "raw-clay":
      return <svg {...props}><path d="M3 17h18l-2-9H5l-2 9Z" /><path d="M8 8V6a4 4 0 0 1 8 0v2" /><path d="M2 20h20" /></svg>;
    case "pressing":
      return <svg {...props}><rect x="4" y="4" width="16" height="6" rx="1" /><path d="M12 10v4" /><rect x="3" y="14" width="18" height="6" rx="1" /></svg>;
    case "glazing":
      return <svg {...props}><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" /></svg>;
    case "firing":
      return <svg {...props}><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z" /></svg>;
    case "qc":
      return <svg {...props}><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>;
    case "stock":
      return <svg {...props}><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /><path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" /></svg>;
    case "shipping":
      return <svg {...props}><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" /><path d="M15 18H9" /><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" /><circle cx="17" cy="18" r="2" /><circle cx="7" cy="18" r="2" /></svg>;
    case "category":
      return <svg {...props}><path d="M12 2 2 7l10 5 10-5-10-5Z" /><path d="m2 17 10 5 10-5" /><path d="m2 12 10 5 10-5" /></svg>;
    case "employees":
      return <svg {...props}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>;
    case "positions":
      return <svg {...props}><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" /></svg>;
    case "roles":
      return <svg {...props}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>;
    case "users":
      return <svg {...props}><circle cx="12" cy="8" r="4" /><path d="M20 21a8 8 0 0 0-16 0" /></svg>;
    case "audit":
      return <svg {...props}><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>;
    case "factory":
      return <svg {...props}><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="8" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /><rect x="13" y="13" width="8" height="8" rx="1.5" /></svg>;
    case "logout":
      return <svg {...props}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>;
    case "search":
      return <svg {...props}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>;
    case "active":
      return <svg {...props}><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>;
    case "plus":
      return <svg {...props} strokeWidth={2.2}><path d="M12 5v14" /><path d="M5 12h14" /></svg>;
    case "refresh":
      return <svg {...props} strokeWidth={2}><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></svg>;
    case "clear":
      return <svg {...props} strokeWidth={2.2}><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>;
  }
}

function canOpenView(user: SessionUser, view: WorkspaceView) {
  if (view === "executive") return user.permissions.includes("executive.read");
  if (view === "raw-clay") return user.permissions.includes("raw_clay.read");
  if (view === "pressing") return canOpenPressing(user.permissions);
  if (view === "category") return visibleCategoryTabs(user.permissions).length > 0;
  if (view === "glazing" || view === "firing" || view === "qc") return user.permissions.includes("finishing.read");
  if (view === "stock") return visibleStockTabs(user.permissions).length > 0;
  if (view === "shipping") return user.permissions.includes("shipping.read");
  return allowed(user, view);
}

function workspaceLabel(view: WorkspaceView | null) {
  if (view === "executive") return "ภาพรวมผู้บริหาร";
  if (view === "raw-clay") return "รับดินและวัตถุดิบ";
  if (view === "pressing") return "งานปั๊ม";
  if (view === "category") return "หมวดหมู่";
  if (view === "glazing") return "งานชุบเคลือบ";
  if (view === "firing") return "งานเตา";
  if (view === "qc") return "ตรวจสอบคุณภาพ(QC)";
  if (view === "stock") return "สต็อก";
  if (view === "shipping") return "งานจัดส่ง";
  return view ? labels[view] : "พื้นที่ทำงาน";
}

class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export default function Workspace() {
  const [mode, setMode] = useState<"loading" | "auth" | "workspace" | "error">(
    "loading",
  );
  const [setup, setSetup] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [permissions, setPermissions] = useState<Record<string, string>>({});
  const [records, setRecords] = useState<Records>(emptyRecords);
  const [view, setView] = useState<WorkspaceView | null>("employees");
  const [stockTab, setStockTab] = useState<StockTab>();
  const [categoryTab, setCategoryTab] = useState<CategoryTab>();
  const [qcRound, setQcRound] = useState<number>();
  const [kilnTab, setKilnTab] = useState<KilnTab>();
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const debouncedQuery = useDebouncedValue(query, 250);
  const [filter, setFilter] = useState<EmployeeStatusFilter>("current");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [positionFilter, setPositionFilter] = useState("");
  const [employeePage, setEmployeePage] = useState(1);
  const [employeePageSize, setEmployeePageSize] = useState(25);
  const [refreshing, setRefreshing] = useState(false);
  const initialAuditRange = resolveQuickRange("30d");
  const [auditItems, setAuditItems] = useState<Records["audit"]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(50);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditRangePreset, setAuditRangePreset] = useState<QuickRangePreset>("30d");
  const [auditFrom, setAuditFrom] = useState(initialAuditRange.from);
  const [auditTo, setAuditTo] = useState(initialAuditRange.to);
  const auditTicketRef = useRef(0);
  const { toast, clearToasts } = useAlert();
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [error, setError] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<CollapsedNavGroups>({
    executive: false,
    production: false,
    master: false,
    people: false,
  });
  const [sidebarReady, setSidebarReady] = useState(false);

  const employeeStats = useMemo(
    () => employeeSummaryStats(records.employees),
    [records.employees],
  );
  const departmentOptions = useMemo(
    () => employeeDepartmentOptions(records.employees),
    [records.employees],
  );
  const employeeFilters = useMemo(
    () => ({
      query: deferredQuery,
      status: filter,
      department: departmentFilter,
      position: positionFilter,
    }),
    [deferredQuery, filter, departmentFilter, positionFilter],
  );
  const filteredEmployees = useMemo(
    () => filterEmployees(records.employees, employeeFilters),
    [records.employees, employeeFilters],
  );
  const pagedEmployees = useMemo(
    () => paginateSlice(filteredEmployees, employeePage, employeePageSize),
    [filteredEmployees, employeePage, employeePageSize],
  );
  const hasEmployeeFilters = useMemo(
    () =>
      hasActiveEmployeeFilters({
        query,
        status: filter,
        department: departmentFilter,
        position: positionFilter,
      }),
    [query, filter, departmentFilter, positionFilter],
  );
  const resetEmployeeFilters = useCallback(() => {
    setQuery("");
    setFilter("current");
    setDepartmentFilter("");
    setPositionFilter("");
    setEmployeePage(1);
  }, []);

  const clearSession = useCallback(() => {
    clearToasts();
    setUser(null);
    setRecords(emptyRecords());
    setPermissions({});
    setDialog(null);
    setSetup(false);
    setMode("auth");
  }, [clearToasts]);

  const api: Api = useCallback(
    async <T,>(path: string, method = "GET", data?: unknown): Promise<T> => {
      const file = data instanceof File ? data : undefined;
      const response = await fetch(`/api${path}`, {
        method,
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": file ? file.type || "application/octet-stream" : "application/json" },
        body: file ?? (data === undefined ? undefined : JSON.stringify(data)),
      });
      const body = await response
        .json()
        .catch(() => ({ error: "เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง กรุณาลองใหม่" }));
      if (!response.ok) {
        if (response.status === 401) clearSession();
        throw new ApiError(
          body.error || "ไม่สามารถทำรายการได้",
          response.status,
        );
      }
      return body as T;
    },
    [clearSession],
  );

  const refresh = useCallback(async () => {
    const me = await api<{
      user: SessionUser;
      permissions: Record<string, string>;
    }>("/me");
    // Refresh identity before selecting endpoints: role edits apply to this session immediately.
    setUser(me.user);
    setPermissions(me.permissions);
    setView((previous) =>
      previous && canOpenView(me.user, previous)
        ? previous
        : (workspaceViews.find((candidate) => canOpenView(me.user, candidate)) ?? null),
    );
    const can = (permission: string) =>
      me.user.permissions.includes(permission);
    const next = emptyRecords();
    const endpoints: (keyof Records)[] = [];
    if (can("employees.read")) endpoints.push("employees");
    if (can("employees.read") || can("positions.manage"))
      endpoints.push("positions");
    if (can("users.manage")) endpoints.push("users");
    if (can("users.manage") || can("roles.manage")) endpoints.push("roles");
    await Promise.all(
      endpoints.map(async (key) => {
        const result = await api<{ items: Records[typeof key] }>(`/${key}`);
        // Each endpoint has its corresponding array; keep the mapping in one place.
        Object.assign(next, { [key]: result.items });
      }),
    );
    setRecords(next);
    setError("");
    setMode("workspace");
  }, [api]);

  const loadAudit = useCallback(async () => {
    if (view !== "audit" || !user || !user.permissions.includes("audit.read")) return;
    const ticket = ++auditTicketRef.current;
    setAuditLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(auditPage),
        pageSize: String(auditPageSize),
      });
      if (auditFrom) params.set("from", auditFrom);
      if (auditTo) params.set("to", auditTo);
      if (debouncedQuery.trim()) params.set("q", debouncedQuery.trim());
      const res = await api<{ items: Records["audit"]; total?: number }>(`/audit?${params.toString()}`);
      if (ticket === auditTicketRef.current) {
        setAuditItems(res.items);
        setAuditTotal(res.total ?? res.items.length);
      }
    } catch (cause) {
      if (ticket === auditTicketRef.current && !(cause instanceof ApiError && cause.status === 401)) {
        setError(cause instanceof Error ? cause.message : "โหลดประวัติการใช้งานไม่สำเร็จ");
      }
    } finally {
      if (ticket === auditTicketRef.current) setAuditLoading(false);
    }
  }, [api, auditFrom, auditPage, auditPageSize, auditTo, debouncedQuery, user, view]);

  useEffect(() => {
    if (mode !== "workspace" || view !== "audit") return;
    void loadAudit();
    return () => {
      auditTicketRef.current++;
    };
  }, [loadAudit, mode, view]);

  const boot = useCallback(async () => {
    setMode("loading");
    setError("");
    try {
      const result = await api<{ required: boolean }>("/setup");
      setSetup(result.required);
      if (result.required) {
        setMode("auth");
        return;
      }
      await refresh();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) return;
      setError(cause instanceof Error ? cause.message : "ไม่สามารถเปิดระบบได้");
      setMode("error");
    }
  }, [api, refresh]);

  useEffect(() => {
    void boot();
  }, [boot]);
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.title = view ? `LThai Factory · ${workspaceLabel(view)}` : "LThai Factory";
  }, [view]);
  useEffect(() => {
    if (mode !== "workspace" || !user || sidebarReady) return;
    const prodGroup = navGroups.find((g) => g.id === "production");
    const hasProduction = prodGroup ? prodGroup.views.some((candidate) => canOpenView(user, candidate)) : false;
    const fallback = defaultCollapsedNavGroups(groupForView(view), hasProduction);
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(sidebarStorageKey);
    } catch {
      stored = null;
    }
    setCollapsedGroups(ensureGroupExpanded(readCollapsedNavGroups(stored, fallback), groupForView(view)));
    setSidebarReady(true);
  }, [mode, user, view, sidebarReady]);
  useEffect(() => {
    if (mode !== "workspace") return;
    const onFocus = () => {
      void refresh().catch((cause) => {
        if (!(cause instanceof ApiError && cause.status === 401))
          setError(
            cause instanceof Error ? cause.message : "โหลดข้อมูลไม่สำเร็จ",
          );
      });
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [mode, refresh]);

  async function navigate(next: WorkspaceView, options?: { stockTab?: StockTab; roundId?: number; kilnTab?: KilnTab }) {
    clearToasts();
    if (next === "stock") setStockTab(options?.stockTab);
    if (next === "qc") setQcRound(options?.roundId);
    if (next === "firing") setKilnTab(options?.kilnTab);
    setView(next);
    setCollapsedGroups((current) => {
      const updated = ensureGroupExpanded(current, groupForView(next));
      if (updated !== current) {
        try { window.localStorage.setItem(sidebarStorageKey, JSON.stringify(updated)); } catch { /* ignore storage errors */ }
      }
      return updated;
    });
    setQuery("");
    setAuditPage(1);
    setFilter("current");
    setDepartmentFilter("");
    setPositionFilter("");
    setEmployeePage(1);
    setDialog(null);
    try {
      await refresh();
    } catch (cause) {
      if (!(cause instanceof ApiError && cause.status === 401))
        setError(
          cause instanceof Error ? cause.message : "โหลดข้อมูลไม่สำเร็จ",
        );
    }
  }
  async function logout() {
    try {
      await api("/logout", "POST", {});
      clearSession();
      setQuery("");
      setFilter("current");
      setDepartmentFilter("");
      setPositionFilter("");
      setEmployeePage(1);
    } catch (cause) {
      toast.error(
        "ออกจากระบบไม่สำเร็จ",
        cause instanceof Error ? cause.message : undefined,
      );
    }
  }
  async function saved(text: string) {
    // The write has succeeded; close its form before refreshing so a read failure cannot resubmit it.
    setDialog(null);
    toast.success(text);
    try {
      await refresh();
    } catch (cause) {
      if (!(cause instanceof ApiError && cause.status === 401))
        setError(
          cause instanceof Error
            ? cause.message
            : "บันทึกแล้ว แต่โหลดรายการใหม่ไม่สำเร็จ",
        );
    }
  }
  if (mode === "loading")
    return (
      <main className="loading flex min-h-dvh items-center justify-center flex-col">
        <Brand />
        <p className="text-factory-muted" role="status">
          กำลังเปิดพื้นที่ทำงาน…
        </p>
      </main>
    );
  if (mode === "error")
    return (
      <main className="loading flex min-h-dvh items-center justify-center flex-col">
        <h1>เปิดระบบไม่สำเร็จ</h1>
        <InlineAlert
          tone="error"
          title="ไม่สามารถเชื่อมต่อระบบได้"
          detail={error}
          action={
            <button className="button secondary" onClick={() => void boot()}>
              ลองใหม่
            </button>
          }
        />
      </main>
    );
  if (mode === "auth" || !user)
    return (
      <Auth
        setup={setup}
        api={api}
        onLogin={async (created) => {
          await refresh();
          if (created)
            toast.success(
              "สร้างผู้ดูแลระบบแล้ว",
              "เริ่มเพิ่มตำแหน่งและพนักงานได้เลย",
            );
        }}
      />
    );
  const can = (permission: string) => user.permissions.includes(permission);
  const showExecutive = canOpenView(user, "executive");
  const showPressing = canOpenPressing(user.permissions);
  const showCategory = canOpenView(user, "category");
  const showFinishing = canOpenView(user, "glazing");
  const showStock = canOpenView(user, "stock");
  const showShipping = canOpenView(user, "shipping");
  const showFactoryNav = showExecutive || showPressing || showCategory || showFinishing || showStock || showShipping || canOpenView(user, "raw-clay");
  const recordView = view === "executive" || view === "pressing" || view === "category" || view === "glazing" ||
    view === "firing" || view === "qc" || view === "stock" || view === "shipping" || view === "raw-clay" ? null : view;
  const categoryTabs = showCategory ? visibleCategoryTabs(user.permissions) : [];
  const activeCategoryTab = categoryTabs.find((tab) => tab.id === categoryTab)?.id ?? categoryTabs[0]?.id;
  const viewportLocked = Boolean(
    recordView || (view === "category" && showCategory && activeCategoryTab === "tiles"),
  );
  const current = records.employees.filter((employee) => !employee.archived);
  const create = () => {
    if (recordView && recordView !== "audit")
      setDialog({ kind: "editor", view: recordView });
  };
  const manualRefresh = async () => {
    setRefreshing(true);
    try {
      await refresh();
      if (recordView === "audit") {
        setAuditPage(1);
      }
    } catch (cause) {
      if (!(cause instanceof ApiError && cause.status === 401)) {
        setError(cause instanceof Error ? cause.message : "โหลดข้อมูลไม่สำเร็จ");
      }
    } finally {
      setRefreshing(false);
    }
  };
  return (
    <>
      <div className={viewportLocked ? "min-h-dvh people-viewport-shell" : "min-h-dvh"}>
        <aside className="sidebar">
          <Brand />
          <div className="workspace-label">พื้นที่ทำงานของโรงงาน</div>
          <div className="factory-label">
            <span className="factory-icon" aria-hidden="true">
              <NavIcon name="factory" size={18} />
            </span>
            <div>
              โรงงานกระเบื้อง<small>ระบบการผลิตและข้อมูลหลัก</small>
            </div>
            <span className="live-dot" />
          </div>
          <nav
            aria-label="เมนูหลัก"
            className={showFactoryNav ? "nav-has-factory" : undefined}
          >
            {navGroups.map((group) => {
              const items = group.views.filter((candidate) => canOpenView(user, candidate));
              if (!items.length) return null;
              const isCollapsed = collapsedGroups[group.id];
              const hasActiveItem = view !== null && items.includes(view);
              return (
                <div key={group.id} className="nav-group">
                  <button
                    type="button"
                    className={`nav-group-toggle group-${group.id}`}
                    aria-expanded={!isCollapsed}
                    aria-controls={`nav-group-${group.id}`}
                    onClick={() => {
                      setCollapsedGroups((current) => {
                        const nextState = toggleNavGroup(current, group.id);
                        try { window.localStorage.setItem(sidebarStorageKey, JSON.stringify(nextState)); } catch { /* ignore storage errors */ }
                        return nextState;
                      });
                    }}
                  >
                    <span className="nav-group-label">
                      <i className="nav-group-dot" aria-hidden="true" />
                      {group.title}
                    </span>
                    <span className="nav-group-meta">
                      {isCollapsed && hasActiveItem && (
                        <span className="nav-group-active-hint">เปิดอยู่</span>
                      )}
                      {isCollapsed && (
                        <span className="nav-group-count" aria-label={`${items.length} เมนู`}>{items.length}</span>
                      )}
                      <span className="nav-chevron" aria-hidden="true">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </span>
                    </span>
                  </button>
                  <div
                    id={`nav-group-${group.id}`}
                    className="nav-group-items"
                    data-collapsed={isCollapsed ? "true" : undefined}
                  >
                    {items.map((candidate) => (
                      <button
                        key={candidate}
                        onClick={() => void navigate(candidate)}
                        className={`nav-item ${view === candidate ? "selected" : ""}`}
                        aria-current={view === candidate ? "page" : undefined}
                        aria-label={candidate === "pressing" ? "งานปั๊ม" : undefined}
                      >
                        <span aria-hidden="true">
                          <NavIcon name={candidate} />
                        </span>
                        {workspaceLabel(candidate)}
                        {candidate === "executive" && <small className="nav-beta-pill">ทดลอง</small>}
                        {candidate === "employees" && <small>{current.length}</small>}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </nav>
          {!showFactoryNav && (
            <div className="roadmap">
              <span>พัฒนาทีละส่วน</span>
              <strong>เริ่มจากคน พร้อมต่อยอดงาน</strong>
              <p>
                ออเดอร์และกระบวนการผลิต
                <br />
                อยู่ระหว่างเก็บข้อมูลหน้างาน
              </p>
              <div className="roadmap-line">
                <i />
              </div>
              <small>ระยะ 1 · พนักงานและสิทธิ์</small>
            </div>
          )}
          <div className="sidebar-foot">
            <span className="avatar" aria-hidden="true">
              {user.name.slice(0, 1)}
            </span>
            <div>
              <strong>{user.name}</strong>
              <small>{user.role_name}</small>
            </div>
            <button
              className="icon-button"
              onClick={() => void logout()}
              title="ออกจากระบบ"
              aria-label="ออกจากระบบ"
            >
              <NavIcon name="logout" size={18} />
            </button>
          </div>
        </aside>
        <div className="main-wrap">
          <header className="topbar">
            <div>
              <span className="breadcrumb">โรงงานกระเบื้อง</span>
              <span className="slash">/</span>
              {workspaceLabel(view)}
            </div>
            <div className="topbar-right">
              <span className="local-label">
                <i /> ระบบภายใน
              </span>
              <button
                className="quiet"
                onClick={() => setDialog({ kind: "password" })}
              >
                เปลี่ยนรหัสผ่าน
              </button>
              <button
                className="quiet mobile-logout"
                onClick={() => void logout()}
              >
                ออกจากระบบ
              </button>
              <ThemeToggle />
            </div>
          </header>
          <main className="main">
            {view !== "executive" && (
            <div className="page-head">
              <div>
                <h1>{workspaceLabel(view)}</h1>
                {view !== "stock" && view !== "shipping" && view !== "glazing" && view !== "firing" && view !== "qc" && view !== "raw-clay" && <p>
                  {view === "pressing"
                    ? "ใบสั่งผลิตและยอดปั๊ม"
                    : view === "category"
                      ? "ข้อมูลอ้างอิงสำหรับการผลิต"
                      : view
                        ? subtitles[view]
                        : "บัญชีนี้ยังไม่ได้รับสิทธิ์เข้าถึงเมนู กรุณาติดต่อผู้ดูแลระบบ"}
                </p>}
              </div>
              {recordView && (
                <div className="catalog-header-actions">
                  <button
                    type="button"
                    className="button info-soft"
                    onClick={() => void manualRefresh()}
                    disabled={refreshing}
                  >
                    <span className={refreshing ? "catalog-spin-icon inline-flex" : "inline-flex"} aria-hidden="true">
                      <NavIcon name="refresh" size={16} />
                    </span>
                    <span>{refreshing ? "กำลังโหลด…" : "โหลดรายการใหม่"}</span>
                  </button>
                  {recordView !== "audit" &&
                    (recordView === "employees"
                      ? can("employees.create")
                      : can(`${recordView}.manage`)) && (
                      <button type="button" className="button primary" onClick={create}>
                        <NavIcon name="plus" size={16} />
                        <span>เพิ่ม{recordView === "roles" ? "บทบาท" : labels[recordView]}</span>
                      </button>
                    )}
                </div>
              )}
            </div>
            )}
            {error && (
              <InlineAlert
                tone="error"
                title="โหลดข้อมูลไม่สำเร็จ"
                detail={error}
                action={
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => void manualRefresh()}
                  >
                    ลองใหม่
                  </button>
                }
              />
            )}
            {view === "executive" && showExecutive && <ExecutivePanel api={api} />}
            {view === "pressing" && showPressing && (
              <PressingPanel api={api} user={user} />
            )}
            {view === "category" && showCategory && (
              <CategoryPanel
                api={api}
                user={user}
                activeTab={activeCategoryTab}
                onTabChange={setCategoryTab}
              />
            )}
            {view === "glazing" && showFinishing && <GlazingPage api={api} user={user} />}
            {(view==='firing'||view==='qc')&&showFinishing&&<KilnArea api={api} user={user} qc={view==='qc'} qa={process.env.NEXT_PUBLIC_KILN_QA==='true'}
              initialRoundId={view==='qc'?qcRound:undefined} initialKilnTab={view==='firing'?kilnTab:undefined}
              openQc={roundId=>void navigate('qc',{roundId})} openStock={()=>void navigate('stock',{stockTab:'finished'})}
              openFiringPlanner={()=>void navigate('firing',{kilnTab:'วางแผน'})}/>}
            {view === "stock" && showStock && <StockPanel api={api} user={user} initialTab={stockTab} />}
            {view === "shipping" && showShipping && <ShippingPanel api={api} user={user} />}
            {view === "raw-clay" && canOpenView(user, "raw-clay") && <RawClayPanel api={api} user={user} />}
            {recordView && (
              <section className="panel people-panel">
                {recordView === "employees" && (
                  <div className="catalog-summary-strip people-summary-strip" role="group" aria-label="สรุปและกรองด่วนพนักงาน">
                    <button
                      type="button"
                      className={`catalog-kpi-chip${!hasEmployeeFilters ? " is-active" : ""}`}
                      aria-pressed={!hasEmployeeFilters}
                      onClick={resetEmployeeFilters}
                    >
                      <span className="catalog-kpi-label">ทั้งหมด</span>
                      <strong className="catalog-kpi-count">{employeeStats.current.toLocaleString("th-TH")}</strong>
                    </button>
                    <button
                      type="button"
                      className={`catalog-kpi-chip${filter === "active" ? " is-active" : ""}`}
                      aria-pressed={filter === "active"}
                      onClick={() => {
                        setFilter(filter === "active" ? "current" : "active");
                        setEmployeePage(1);
                      }}
                    >
                      <span className="catalog-kpi-dot is-good" aria-hidden="true" />
                      <span className="catalog-kpi-label">กำลังปฏิบัติงาน</span>
                      <strong className="catalog-kpi-count">{employeeStats.active.toLocaleString("th-TH")}</strong>
                    </button>
                    <button
                      type="button"
                      className={`catalog-kpi-chip${filter === "inactive" ? " is-active" : ""}`}
                      aria-pressed={filter === "inactive"}
                      onClick={() => {
                        setFilter(filter === "inactive" ? "current" : "inactive");
                        setEmployeePage(1);
                      }}
                    >
                      <span className="catalog-kpi-dot is-neutral" aria-hidden="true" />
                      <span className="catalog-kpi-label">ปิดใช้งาน</span>
                      <strong className="catalog-kpi-count">{employeeStats.inactive.toLocaleString("th-TH")}</strong>
                    </button>
                  </div>
                )}
                <div className="catalog-filter-bar people-filter-bar">
                  <label className="search catalog-search-box people-search-box">
                    <span aria-hidden="true"><NavIcon name="search" size={16} /></span>
                    <input
                      aria-label={`ค้นหา${labels[recordView]}`}
                      placeholder={
                        recordView === "employees"
                          ? "ค้นหาชื่อ รหัส แผนก ตำแหน่ง เบอร์โทร หรือเลขบัตร…"
                          : `ค้นหา${labels[recordView]}…`
                      }
                      value={query}
                      onChange={(event) => {
                        setQuery(event.target.value);
                        if (recordView === "employees") setEmployeePage(1);
                        if (recordView === "audit") setAuditPage(1);
                      }}
                    />
                    {query && (
                      <button
                        type="button"
                        className="people-search-clear"
                        aria-label="ล้างคำค้นหา"
                        onClick={() => {
                          setQuery("");
                          if (recordView === "employees") setEmployeePage(1);
                          if (recordView === "audit") setAuditPage(1);
                        }}
                      >
                        <NavIcon name="clear" size={14} />
                      </button>
                    )}
                  </label>
                  {recordView === "employees" && (
                    <>
                      <select
                        className="catalog-filter-select"
                        aria-label="กรองตามแผนก"
                        value={departmentFilter}
                        onChange={(event) => {
                          setDepartmentFilter(event.target.value);
                          setEmployeePage(1);
                        }}
                      >
                        <option value="">ทุกแผนก</option>
                        {departmentOptions.departments.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                        {departmentOptions.hasUnassigned && (
                          <option value={EMPLOYEE_UNASSIGNED}>ยังไม่ระบุแผนก</option>
                        )}
                      </select>
                      <select
                        className="catalog-filter-select"
                        aria-label="กรองตามตำแหน่งงาน"
                        value={positionFilter}
                        onChange={(event) => {
                          setPositionFilter(event.target.value);
                          setEmployeePage(1);
                        }}
                      >
                        <option value="">ทุกตำแหน่ง</option>
                        {records.positions.map((pos) => (
                          <option key={pos.id} value={String(pos.id)}>
                            {pos.name}
                          </option>
                        ))}
                        <option value={EMPLOYEE_UNASSIGNED}>ยังไม่ระบุตำแหน่ง</option>
                      </select>
                      <select
                        id="filter"
                        className="catalog-filter-select people-status-select"
                        aria-label="กรองสถานะ"
                        value={filter}
                        onChange={(event) => {
                          setFilter(event.target.value as EmployeeStatusFilter);
                          setEmployeePage(1);
                        }}
                      >
                        <option value="current">พนักงานปัจจุบัน</option>
                        <option value="active">เปิดใช้งาน</option>
                        <option value="inactive">ปิดใช้งาน</option>
                        <option value="archived">รายการที่ลบแล้ว</option>
                        <option value="all">ทั้งหมด</option>
                      </select>
                      {hasEmployeeFilters && (
                        <button
                          type="button"
                          className="button secondary catalog-clear-btn"
                          onClick={resetEmployeeFilters}
                        >
                          ล้างตัวกรอง
                        </button>
                      )}
                    </>
                  )}
                </div>
                {recordView === "audit" && (
                  <div className="people-audit-range">
                    <QuickRangeBar
                      preset={auditRangePreset}
                      from={auditFrom}
                      to={auditTo}
                      onChange={(next) => {
                        setAuditRangePreset(next.preset);
                        setAuditFrom(next.from);
                        setAuditTo(next.to);
                        setAuditPage(1);
                      }}
                    />
                  </div>
                )}
                <RecordTable
                  view={recordView}
                  records={
                    recordView === "audit"
                      ? { ...records, audit: auditItems }
                      : recordView === "employees"
                        ? { ...records, employees: pagedEmployees.items }
                        : records
                  }
                  user={user}
                  permissions={permissions}
                  query={recordView === "employees" ? deferredQuery : query}
                  filter={filter}
                  totalCount={
                    recordView === "audit"
                      ? auditTotal
                      : recordView === "employees"
                        ? filteredEmployees.length
                        : undefined
                  }
                  serverFiltered={recordView === "audit" || recordView === "employees"}
                  hasActiveFilters={recordView === "employees" ? hasEmployeeFilters : Boolean(query.trim())}
                  onClearFilters={
                    recordView === "employees"
                      ? resetEmployeeFilters
                      : () => {
                          setQuery("");
                          if (recordView === "audit") setAuditPage(1);
                        }
                  }
                  onCreate={create}
                  onEdit={(item) => {
                    if (recordView !== "audit")
                      setDialog({ kind: "editor", view: recordView, item });
                  }}
                  onDelete={(item) => {
                    if (recordView !== "audit")
                      setDialog({ kind: "delete", view: recordView, item });
                  }}
                />
                {recordView === "employees" && filteredEmployees.length > 0 && (
                  <div className="people-pagination">
                    <PaginationBar
                      page={pagedEmployees.page}
                      pageSize={employeePageSize}
                      total={filteredEmployees.length}
                      pageSizeOptions={[12, 25, 50, 100]}
                      onPageChange={setEmployeePage}
                      onPageSizeChange={(next) => {
                        setEmployeePageSize(next);
                        setEmployeePage(1);
                      }}
                    />
                  </div>
                )}
                {recordView === "audit" && (
                  <div className="people-pagination">
                    <PaginationBar
                      page={auditPage}
                      pageSize={auditPageSize}
                      total={auditTotal}
                      pageSizeOptions={[25, 50, 100]}
                      loading={auditLoading}
                      onPageChange={setAuditPage}
                      onPageSizeChange={(next) => {
                        setAuditPageSize(next);
                        setAuditPage(1);
                      }}
                    />
                  </div>
                )}
              </section>
            )}
          </main>
        </div>
      </div>
      {dialog && (
        <Dialog
          key={JSON.stringify(dialog)}
          state={dialog}
          records={records}
          permissions={permissions}
          api={api}
          onClose={() => setDialog(null)}
          onSaved={saved}
          onPasswordChanged={() => {
            clearSession();
            toast.success("เปลี่ยนรหัสผ่านแล้ว", "กรุณาเข้าสู่ระบบใหม่");
          }}
        />
      )}
    </>
  );
}
