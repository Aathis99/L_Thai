"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { splitAlertCopy } from "../../lib/alerts";
import type { ClayState } from "../../lib/raw-clay";
import {
  computeStockKpi,
  formatStockQty,
  visibleStockTabs,
  type FinishedBalance,
  type StockItem,
  type StockState,
  type StockTab,
} from "../../lib/stock";
import type { Api, SessionUser } from "../../lib/types";
import { InlineAlert } from "../alert/inline-alert";
import { useAlert } from "../alert/provider";
import PressingPanel from "../pressing/panel";
import FinishedStock from "./finished";
import GeneralStockTab from "./general-tab";
import StockHistoryTab from "./history-tab";
import {
  FinishedMoveDialog,
  ImagePreviewDialog,
  StockCategoryDialog,
  StockItemDialog,
  StockMoveDialog,
  VoidMovementDialog,
  type ImagePreviewTarget,
} from "./modals";
import OverviewTab, { type RawClayOverviewSummary } from "./overview-tab";

export default function StockPanel({
  api,
  user,
  initialTab,
  onTabChange,
}: {
  api: Api;
  user: SessionUser;
  initialTab?: StockTab;
  onTabChange?: (tab: StockTab) => void;
}) {
  const { toast } = useAlert();
  const canStockRead = user.permissions.includes("stock.read");
  const canStockManage = canStockRead && user.permissions.includes("stock.manage");
  const canFinishingRead = user.permissions.includes("finishing.read");
  const canRawClayRead = user.permissions.includes("raw_clay.read");

  const [selected, setSelected] = useState<StockTab | undefined>(initialTab);
  const [state, setState] = useState<StockState | null>(null);
  const [rawClaySummary, setRawClaySummary] = useState<RawClayOverviewSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const ticketRef = useRef(0);

  // Dialog states
  const [moveDialog, setMoveDialog] = useState<{ item: StockItem; mode: "in" | "out" | "adjust" } | null>(null);
  const [itemDialog, setItemDialog] = useState<{ item?: StockItem; defaultCategoryId?: number } | null>(null);
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [finishedDialog, setFinishedDialog] = useState<{ mode: "opening" | "out" | "adjust"; balance?: FinishedBalance } | null>(null);
  const [voidDialog, setVoidDialog] = useState<{ scope: "general" | "finished"; id: number; summary: string } | null>(null);
  const [previewTarget, setPreviewTarget] = useState<ImagePreviewTarget | null>(null);

  useEffect(() => {
    if (initialTab) setSelected(initialTab);
  }, [initialTab]);

  const refresh = useCallback(async () => {
    if (!canStockRead && !canFinishingRead) return;
    const ticket = ++ticketRef.current;
    setLoading(true);
    setError("");
    try {
      const stockPromise = api<StockState>("/stock/state");
      const rawClayPromise = canStockRead && canRawClayRead
        ? api<ClayState>("/raw-clay/state?pageSize=1").catch(() => null)
        : Promise.resolve(null);

      const [stockResult, rawClayResult] = await Promise.all([stockPromise, rawClayPromise]);
      if (ticket !== ticketRef.current) return;
      setState(stockResult);
      if (rawClayResult && Array.isArray(rawClayResult.stock)) {
        const totalKg = rawClayResult.stock.reduce((sum, pile) => sum + (Number(pile.balanceKg) || 0), 0);
        const supplierIds = new Set(rawClayResult.stock.map((p) => p.supplierId));
        setRawClaySummary({
          totalKg,
          pileCount: rawClayResult.stock.length,
          supplierCount: supplierIds.size,
        });
      } else {
        setRawClaySummary(null);
      }
      setRefreshVersion((v) => v + 1);
    } catch (cause) {
      if (ticket === ticketRef.current) {
        setError(cause instanceof Error ? cause.message : "โหลดข้อมูลสต็อกไม่สำเร็จ");
      }
    } finally {
      if (ticket === ticketRef.current) setLoading(false);
    }
  }, [api, canFinishingRead, canRawClayRead, canStockRead]);

  useEffect(() => {
    void refresh();
    return () => {
      ticketRef.current++;
    };
  }, [refresh]);

  const categories = state?.categories ?? [];
  const items = state?.items ?? [];
  const employees = state?.employees ?? [];

  const tabs = useMemo(
    () => visibleStockTabs(user.permissions, categories),
    [categories, user.permissions],
  );
  const activeTab = tabs.find((t) => t.id === selected) ?? tabs[0];

  const kpi = useMemo(
    () => computeStockKpi(items, state?.summary?.today_movements ?? 0),
    [items, state?.summary?.today_movements],
  );

  const handleSaved = useCallback(
    async (message: string) => {
      toast.success(message);
      await refresh();
    },
    [refresh, toast],
  );

  if (!activeTab) return null;

  const activeCategory = activeTab.id.startsWith("category:")
    ? categories.find((c) => c.id === Number(activeTab.id.slice("category:".length)))
    : undefined;

  return (
    <div className="pressing-panel stock-hub">
      {canStockRead && state ? (
        <section className="stock-kpi-grid" aria-label="สรุปสถานะสต็อกโรงงาน">
          <article className="clay-kpi-card">
            <div>
              <div className="clay-kpi-label">รายการคลังทั่วไปที่เปิดใช้</div>
              <div className="clay-kpi-value">
                {formatStockQty(kpi.activeItems)}
                <span className="clay-kpi-unit">รายการ</span>
              </div>
              <div className="clay-kpi-sub">
                {categories.filter((c) => c.active).length} หมวดหมู่ · กระเบื้อง {state.finished_balances.length} รายการ
              </div>
            </div>
            <span className="clay-kpi-icon good" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                <path d="m3.3 7 8.7 5 8.7-5" />
                <path d="M12 22V12" />
              </svg>
            </span>
          </article>

          <article className="clay-kpi-card">
            <div>
              <div className="clay-kpi-label">ใกล้หมด (ถึงจุดแจ้งเตือน)</div>
              <div className="clay-kpi-value">
                {formatStockQty(kpi.lowStockCount)}
                <span className="clay-kpi-unit">รายการ</span>
              </div>
              <div className={`clay-kpi-sub${kpi.lowStockCount > 0 ? " warn" : ""}`}>
                {kpi.lowStockCount > 0 ? "ควรเตรียมสั่งซื้อหรือเติมคลัง" : "ยังไม่มีรายการใกล้หมด"}
              </div>
            </div>
            <span className="clay-kpi-icon warn" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            </span>
          </article>

          <article className="clay-kpi-card">
            <div>
              <div className="clay-kpi-label">หมดสต็อก (คงเหลือ 0)</div>
              <div className="clay-kpi-value">
                {formatStockQty(kpi.outOfStockCount)}
                <span className="clay-kpi-unit">รายการ</span>
              </div>
              <div className={`clay-kpi-sub${kpi.outOfStockCount > 0 ? " danger" : ""}`}>
                {kpi.outOfStockCount > 0 ? "ไม่สามารถเบิกออกได้จนกว่าจะรับเข้า" : "พร้อมเบิกใช้งานทุกรายการ"}
              </div>
            </div>
            <span className={`clay-kpi-icon ${kpi.outOfStockCount > 0 ? "danger" : "good"}`} aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="12" cy="12" r="10" />
                <line x1="15" y1="9" x2="9" y2="15" />
                <line x1="9" y1="9" x2="15" y2="15" />
              </svg>
            </span>
          </article>

          <article className="clay-kpi-card">
            <div>
              <div className="clay-kpi-label">ความเคลื่อนไหววันนี้</div>
              <div className="clay-kpi-value">
                {formatStockQty(kpi.todayMovements)}
                <span className="clay-kpi-unit">ครั้ง</span>
              </div>
              <div className="clay-kpi-sub">รวมรับเข้า เบิกออก และปรับยอดที่ใช้งาน</div>
            </div>
            <span className="clay-kpi-icon clay" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
              </svg>
            </span>
          </article>
        </section>
      ) : null}

      <div className="stock-nav-bar">
        <nav className="stock-pill-nav" aria-label="เมนูสต็อก">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`button ${tab.id === activeTab.id ? "tab-selected" : "secondary"}`}
              aria-pressed={tab.id === activeTab.id}
              onClick={() => {
                setSelected(tab.id);
                onTabChange?.(tab.id);
              }}
            >
              {tab.label}
              {tab.count !== undefined ? <span className="stock-tab-count">{tab.count}</span> : null}
            </button>
          ))}
        </nav>

        {(canStockRead || canFinishingRead) ? (
          <div className="stock-nav-actions">
            {canStockManage ? (
              <button type="button" className="button secondary" onClick={() => setCategoryDialogOpen(true)}>
                จัดการหมวดหมู่
              </button>
            ) : null}
            <button type="button" className="button secondary" disabled={loading} onClick={() => void refresh()}>
              {loading ? "กำลังโหลด…" : "โหลดล่าสุด"}
            </button>
          </div>
        ) : null}
      </div>

      {error ? <InlineAlert tone="error" {...splitAlertCopy(error, "โหลดข้อมูลสต็อกไม่สำเร็จ")} /> : null}
      {loading && !state && activeTab.id !== "pressed" ? <p role="status">กำลังโหลดข้อมูลสต็อก…</p> : null}

      {activeTab.id === "pressed" ? (
        <PressingPanel api={api} user={user} stockOnly />
      ) : activeTab.id === "overview" && state && canStockRead ? (
        <OverviewTab
          categories={categories}
          items={items}
          finishedBalances={state.finished_balances}
          pressingSummary={state.pressing_summary}
          rawClaySummary={rawClaySummary}
          canManage={canStockManage}
          onSelectTab={setSelected}
          onQuickIn={(item) => setMoveDialog({ item, mode: "in" })}
          onPreviewImage={setPreviewTarget}
        />
      ) : activeTab.id === "finished" && state ? (
        <FinishedStock
          api={api}
          state={state}
          canManage={canStockManage}
          onOpenMove={(mode, balance) => setFinishedDialog({ mode, balance })}
          onOpenVoid={(move) =>
            setVoidDialog({
              scope: "finished",
              id: move.id,
              summary: `${move.product_name ?? `ประเภท #${move.type_id}`} · ดิน${move.clay} · ${move.color_name ?? "บรีส"} (${move.pieces_delta > 0 ? "+" : ""}${formatStockQty(move.pieces_delta)} แผ่น)`,
            })
          }
          onPreviewImage={setPreviewTarget}
        />
      ) : activeCategory && state && canStockRead ? (
        <GeneralStockTab
          category={activeCategory}
          items={items}
          canManage={canStockManage}
          onAddItem={() => setItemDialog({ defaultCategoryId: activeCategory.id })}
          onEditItem={(item) => setItemDialog({ item })}
          onMoveItem={(item, mode) => setMoveDialog({ item, mode })}
          onPreviewImage={setPreviewTarget}
        />
      ) : activeTab.id === "history" && canStockRead ? (
        <StockHistoryTab
          api={api}
          categories={categories}
          refreshVersion={refreshVersion}
          canManage={canStockManage}
          onVoid={(move) =>
            setVoidDialog({
              scope: move.scope,
              id: move.id,
              summary: `${move.code} · ${move.title} (${move.quantity_delta > 0 ? "+" : ""}${formatStockQty(move.quantity_delta)} ${move.unit})`,
            })
          }
        />
      ) : null}

      {moveDialog ? (
        <StockMoveDialog
          api={api}
          item={moveDialog.item}
          mode={moveDialog.mode}
          employees={
            moveDialog.mode === "out"
              ? (state?.selectableEmployees?.generalRequester ?? employees)
              : (state?.selectableEmployees?.generalHandler ?? employees)
          }
          rule={
            moveDialog.mode === "out"
              ? (state?.slotRules?.generalRequester ?? null)
              : (state?.slotRules?.generalHandler ?? null)
          }
          onClose={() => setMoveDialog(null)}
          onSaved={handleSaved}
        />
      ) : null}

      {itemDialog ? (
        <StockItemDialog
          api={api}
          item={itemDialog.item}
          defaultCategoryId={itemDialog.defaultCategoryId}
          categories={categories}
          onClose={() => setItemDialog(null)}
          onSaved={handleSaved}
        />
      ) : null}

      {categoryDialogOpen ? (
        <StockCategoryDialog
          api={api}
          categories={categories}
          onClose={() => setCategoryDialogOpen(false)}
          onSaved={handleSaved}
        />
      ) : null}

      {finishedDialog && state ? (
        <FinishedMoveDialog
          api={api}
          mode={finishedDialog.mode}
          balance={finishedDialog.balance}
          tileTypes={state.tile_types}
          colorOptions={state.color_chart_options}
          tileProducts={state.tile_products}
          employees={state.selectableEmployees?.finishedHandler ?? employees}
          rule={state.slotRules?.finishedHandler ?? null}
          onClose={() => setFinishedDialog(null)}
          onSaved={handleSaved}
        />
      ) : null}

      {voidDialog ? (
        <VoidMovementDialog
          api={api}
          scope={voidDialog.scope}
          movementId={voidDialog.id}
          summary={voidDialog.summary}
          onClose={() => setVoidDialog(null)}
          onSaved={handleSaved}
        />
      ) : null}

      {previewTarget ? (
        <ImagePreviewDialog target={previewTarget} onClose={() => setPreviewTarget(null)} />
      ) : null}
    </div>
  );
}
