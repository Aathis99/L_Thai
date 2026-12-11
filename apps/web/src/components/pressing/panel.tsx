"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { splitAlertCopy } from "../../lib/alerts";
import { InlineAlert } from "../alert/inline-alert";
import { useAlert } from "../alert/provider";
import { count, pressingKpi, type OrdersSummary, type PressingData } from "../../lib/pressing";
import type { SlotRuleSummary } from "../../lib/employee-selection";
import type { CatalogState } from "../../lib/tile-catalog";
import type { Api, SessionUser } from "../../lib/types";
import Inventory from "./inventory";
import Orders from "./orders";
import Production, { RecordEntryDialog } from "./production";
import type { PressingActions } from "./shared";

const sections = [
  { id: "orders", label: "ใบสั่งผลิต" },
  { id: "production", label: "บันทึกยอด" },
] as const;

type EntriesSummary = {
  totalEntries: number;
  totalPieces: number;
  todayEntries: number;
  todayPieces: number;
};

function PressingKpiStrip({
  data,
  ordersSummary,
  entriesSummary,
}: {
  data: PressingData;
  ordersSummary: OrdersSummary | null;
  entriesSummary: EntriesSummary | null;
}) {
  const fallback = pressingKpi(data.orders, data.entries);
  const incompleteLines = ordersSummary ? ordersSummary.shortOrders : fallback.incompleteOrders;
  const incompleteGroups = ordersSummary?.shortGroups ?? incompleteLines;
  const totalLines = ordersSummary ? ordersSummary.totalOrders : fallback.totalOrders;
  const totalGroups = ordersSummary?.totalGroups ?? totalLines;
  const totalShortPieces = ordersSummary
    ? Math.max(0, ordersSummary.totalTargetPieces - ordersSummary.totalPressedPieces)
    : fallback.totalShortPieces;
  const todayPieces = entriesSummary ? entriesSummary.todayPieces : fallback.todayPieces;
  const totalPressedPieces = entriesSummary ? entriesSummary.totalPieces : fallback.totalPressedPieces;
  const totalEntries = entriesSummary ? entriesSummary.totalEntries : fallback.totalEntries;
  return (
    <section className="clay-kpi-grid" aria-label="สรุปงานปั๊ม">
      <article className="clay-kpi-card">
        <div>
          <div className="clay-kpi-label">ใบสั่งที่ยังไม่ครบยอด</div>
          <div className="clay-kpi-value">
            {count(incompleteGroups)}
            <span className="clay-kpi-unit">ใบ</span>
          </div>
          <div className={`clay-kpi-sub${incompleteLines > 0 ? " warn" : ""}`}>
            {incompleteLines > 0
              ? `ค้างปั๊ม ${count(incompleteLines)} รายการ · ยอดขาดรวม ${count(totalShortPieces)} แผ่น`
              : "ครบตามสั่งทุกใบแล้ว"}
          </div>
        </div>
        <span className="clay-kpi-icon warn" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
        </span>
      </article>
      <article className="clay-kpi-card">
        <div>
          <div className="clay-kpi-label">ยอดปั๊มวันนี้</div>
          <div className="clay-kpi-value">
            {count(todayPieces)}
            <span className="clay-kpi-unit">แผ่น</span>
          </div>
          <div className="clay-kpi-sub">
            สะสมทั้งหมด {count(totalPressedPieces)} แผ่น · {count(totalEntries)} รายการ
          </div>
        </div>
        <span className="clay-kpi-icon clay" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="4" y="4" width="16" height="6" rx="1" />
            <path d="M12 10v4" />
            <rect x="3" y="14" width="18" height="6" rx="1" />
          </svg>
        </span>
      </article>
      <article className="clay-kpi-card">
        <div>
          <div className="clay-kpi-label">ใบสั่งผลิตทั้งหมด</div>
          <div className="clay-kpi-value">
            {count(totalGroups)}
            <span className="clay-kpi-unit">ใบ</span>
          </div>
          <div className="clay-kpi-sub">
            {ordersSummary
              ? `รวม ${count(totalLines)} รายการ · ครบแล้ว ${count(ordersSummary.completeOrders)} · เกินยอด ${count(ordersSummary.overOrders)}`
              : `ออเดอร์ลูกค้า ${count(fallback.customerOrders)} · เก็บสต็อก ${count(fallback.stockOrders)}`}
          </div>
        </div>
        <span className="clay-kpi-icon good" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 11l3 3L22 4" />
            <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
          </svg>
        </span>
      </article>
    </section>
  );
}

export default function PressingPanel({
  api,
  user,
  stockOnly = false,
  activeTab,
  onTabChange,
}: {
  api: Api;
  user: SessionUser;
  stockOnly?: boolean;
  activeTab?: (typeof sections)[number]["id"];
  onTabChange?: (tab: (typeof sections)[number]["id"]) => void;
}) {
  const { toast } = useAlert();
  const [localSection, setLocalSection] = useState<(typeof sections)[number]["id"]>(activeTab ?? "orders");
  const section = activeTab ?? localSection;
  const selectSection = (next: (typeof sections)[number]["id"]) => {
    setLocalSection(next);
    onTabChange?.(next);
  };
  const [data, setData] = useState<PressingData | null>(null);
  const [ordersSummary, setOrdersSummary] = useState<OrdersSummary | null>(null);
  const [entriesSummary, setEntriesSummary] = useState<EntriesSummary | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [quickRecordOrderId, setQuickRecordOrderId] = useState<number | null>(null);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++latest.current;
    setLoading(true);
    setError("");
    const list = async <K extends keyof PressingData>(resource: K, path: string = resource): Promise<PressingData[K]> => {
      return (await api<{ items: PressingData[K] }>(`/pressing/${path}`)).items;
    };
    try {
      const [types, activeOrdersRes, workersRes, entrySummaryRes, stockRes, colors, catalog] = await Promise.all([
        list("types"),
        api<{ items: PressingData["orders"]; summary?: OrdersSummary }>("/pressing/orders?page=1&pageSize=100"),
        stockOnly
          ? Promise.resolve({ items: [] as PressingData["workers"], selectableEmployees: [] as PressingData["workers"], rule: null as SlotRuleSummary | null })
          : api<{ items: PressingData["workers"]; selectableEmployees?: PressingData["workers"]; rule?: SlotRuleSummary }>("/pressing/workers"),
        stockOnly
          ? Promise.resolve(null)
          : api<{ items: PressingData["entries"]; summary?: EntriesSummary }>("/pressing/entries?page=1&pageSize=1"),
        stockOnly
          ? api<{ items: PressingData["stock"] }>("/pressing/stock?onlyRemaining=true")
          : Promise.resolve({ items: [] as PressingData["stock"] }),
        stockOnly ? Promise.resolve([] as PressingData["colors"]) : list("colors"),
        stockOnly ? Promise.resolve(undefined) : api<CatalogState>("/catalog/state"),
      ]);
      if (latest.current === version) {
        setOrdersSummary(activeOrdersRes.summary ?? null);
        setEntriesSummary(entrySummaryRes?.summary ?? null);
        setData({
          types,
          orders: activeOrdersRes.items,
          workers: workersRes.selectableEmployees ?? workersRes.items,
          workerRule: workersRes.rule ?? null,
          entries: [],
          stock: stockRes.items,
          issues: [],
          colors,
          catalog,
        });
        setReloadNonce((n) => n + 1);
      }
    } catch (cause) {
      if (latest.current === version) {
        setError(cause instanceof TypeError ? "เชื่อมต่อเพื่อโหลดข้อมูลงานปั๊มไม่สำเร็จ" :
          cause instanceof Error ? cause.message : "โหลดข้อมูลงานปั๊มไม่สำเร็จ");
      }
    } finally {
      if (latest.current === version) setLoading(false);
    }
  }, [api, stockOnly]);

  useEffect(() => {
    void refresh();
    return () => {
      latest.current++;
    };
  }, [refresh]);

  const actions: PressingActions = {
    api,
    refresh,
    can: (permission) => user.permissions.includes(permission),
    onSaved: async (text) => {
      toast.success(text);
      await refresh();
    },
  };

  return (
    <div className="pressing-panel">
      {!stockOnly && data && (
        <PressingKpiStrip data={data} ordersSummary={ordersSummary} entriesSummary={entriesSummary} />
      )}
      <div className="pressing-navigation">
        {!stockOnly && (
          <nav aria-label="เมนูงานปั๊ม">
            {sections.map((item) => (
              <button
                key={item.id}
                className={`button ${section === item.id ? "tab-selected" : "secondary"}`}
                aria-pressed={section === item.id}
                onClick={() => selectSection(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>
        )}
        <button
          className="button secondary"
          disabled={loading}
          onClick={() => void refresh()}
        >
          โหลดล่าสุด
        </button>
      </div>
      {loading && !data && <p role="status">กำลังโหลดข้อมูลงานปั๊ม…</p>}
      {error && <InlineAlert tone="error" {...splitAlertCopy(error, "โหลดข้อมูลงานปั๊มไม่สำเร็จ")} />}
      {data && (
        stockOnly ? (
          <Inventory data={data} actions={actions} reloadNonce={reloadNonce} />
        ) : section === "orders" ? (
          <Orders
            data={data}
            actions={actions}
            reloadNonce={reloadNonce}
            totalOrdersHint={ordersSummary?.totalOrders ?? data.orders.length}
            totalGroupsHint={ordersSummary?.totalGroups ?? 0}
            onQuickRecord={(orderId) => setQuickRecordOrderId(orderId)}
          />
        ) : (
          <Production
            data={data}
            actions={actions}
            reloadNonce={reloadNonce}
            totalOrdersHint={ordersSummary?.totalOrders ?? data.orders.length}
            onGoOrders={() => selectSection("orders")}
          />
        )
      )}
      {!stockOnly && data && quickRecordOrderId !== null && actions.can("pressing.record") && (
        <RecordEntryDialog
          api={actions.api}
          data={data}
          initialOrderId={quickRecordOrderId}
          onSaved={actions.onSaved}
          onClose={() => setQuickRecordOrderId(null)}
        />
      )}
    </div>
  );
}
