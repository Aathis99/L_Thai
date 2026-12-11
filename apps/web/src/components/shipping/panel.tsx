"use client";

import { useCallback, useEffect, useState } from "react";
import { splitAlertCopy } from "../../lib/alerts";
import { count } from "../../lib/pressing";
import {
  formatBoxFraction,
  formatShippingDateTime,
  orderQueueToDraftLine,
  shippingStatusLabels,
  stockQueueToDraftLine,
  type ShippingOrderQueueItem,
  type ShippingOverviewResponse,
  type ShippingStatus,
  type ShippingStockQueueItem,
  type ShippingTransferDetail,
  type ShippingTransferDraftLine,
  type ShippingTransferSummary,
} from "../../lib/shipping";
import type { Api, SessionUser } from "../../lib/types";
import { InlineAlert } from "../alert/inline-alert";
import { useAlert } from "../alert/provider";
import { PaginationBar } from "../ui/pagination";
import { RestoredFilterBanner } from "../ui/restored-filter-banner";
import { usePersistedPageSize, usePersistedScopeState } from "../../lib/workspace-state";
import { Section } from "../pressing/shared";
import ShippingPrintSheet from "./print-sheet";
import ShippingQueueTab from "./queue-tab";
import TransferDetailModal from "./transfer-detail-modal";
import TransferFormModal from "./transfer-form-modal";

type ShippingTab = "transfers" | "queue";

interface ShippingTransfersFilter {
  statusFilter: "" | ShippingStatus;
  search: string;
  page: number;
}

const DEFAULT_SHIPPING_FILTER: ShippingTransfersFilter = {
  statusFilter: "",
  search: "",
  page: 1,
};

interface TransfersPageResponse {
  items: ShippingTransferSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export default function ShippingPanel({
  api,
  user,
  activeTab,
  onTabChange,
}: {
  api: Api;
  user: SessionUser;
  activeTab?: ShippingTab;
  onTabChange?: (tab: ShippingTab) => void;
}) {
  const { toast } = useAlert();
  const canCreate = user.permissions.includes("shipping.create");
  const canConfirm = user.permissions.includes("shipping.confirm");
  const canVoid = user.permissions.includes("shipping.void");

  const [localTab, setLocalTab] = useState<ShippingTab>(activeTab ?? "transfers");
  const tab = activeTab ?? localTab;
  const selectTab = (next: ShippingTab) => {
    setLocalTab(next);
    onTabChange?.(next);
  };
  const [overview, setOverview] = useState<ShippingOverviewResponse | null>(null);
  const [transfersPage, setTransfersPage] = useState<TransfersPageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const {
    state: filterState,
    setState: setFilterState,
    restored: filtersRestored,
    clear: clearFilters,
  } = usePersistedScopeState<ShippingTransfersFilter>("shipping.transfers", DEFAULT_SHIPPING_FILTER);
  const { statusFilter, search, page } = filterState;
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const [pageSize, setPageSize] = usePersistedPageSize("shipping.transfers", 20, [20, 25, 50, 100]);

  const [formState, setFormState] = useState<{
    editing?: ShippingTransferDetail | null;
    initialLines?: ShippingTransferDraftLine[];
  } | null>(null);
  const [detail, setDetail] = useState<ShippingTransferDetail | null>(null);
  const [printTarget, setPrintTarget] = useState<ShippingTransferDetail | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (statusFilter) params.set("status", statusFilter);
      if (debouncedSearch.trim()) params.set("q", debouncedSearch.trim());

      const [ov, list] = await Promise.all([
        api<ShippingOverviewResponse>("/shipping/overview"),
        api<TransfersPageResponse>(`/shipping/transfers?${params.toString()}`),
      ]);
      setOverview(ov);
      setTransfersPage(list);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "โหลดข้อมูลงานจัดส่งไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, [api, debouncedSearch, page, pageSize, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openDetail = async (id: number) => {
    try {
      const res = await api<ShippingTransferDetail>(`/shipping/transfers/${id}`);
      setDetail(res);
    } catch (cause) {
      toast.error("เปิดใบโอนไม่สำเร็จ", cause instanceof Error ? cause.message : "เกิดข้อผิดพลาด");
    }
  };

  const openPrintDirect = async (id: number) => {
    try {
      const res = await api<ShippingTransferDetail>(`/shipping/transfers/${id}`);
      setPrintTarget(res);
    } catch (cause) {
      toast.error("เปิดตัวอย่างพิมพ์ไม่สำเร็จ", cause instanceof Error ? cause.message : "เกิดข้อผิดพลาด");
    }
  };

  const handleSaved = async (message: string) => {
    toast.success("บันทึกงานจัดส่งแล้ว", message);
    await loadData();
  };

  const handleCreateFromQueue = (orders: ShippingOrderQueueItem[], stocks: ShippingStockQueueItem[]) => {
    let idx = 1;
    const lines: ShippingTransferDraftLine[] = [
      ...orders.map((o) => orderQueueToDraftLine(o, `sel-${idx++}`, "TJ1", "domestic")),
      ...stocks.map((s) => stockQueueToDraftLine(s, `sel-${idx++}`, "TJ1", "domestic")),
    ];
    setFormState({ editing: null, initialLines: lines.length > 0 ? lines : undefined });
  };

  const summary = overview?.summary;

  return (
    <div className="pressing-panel">
      <div className="pressing-navigation">
        <nav aria-label="เมนูงานจัดส่ง">
          <button
            type="button"
            className={`button ${tab === "transfers" ? "tab-selected" : "secondary"}`}
            aria-pressed={tab === "transfers"}
            onClick={() => selectTab("transfers")}
          >
            ทะเบียนใบโอนจัดส่ง
            {summary
              ? ` (${count(summary.draftCount + summary.dispatchedCount + summary.receivedCount + summary.voidedCount)})`
              : ""}
          </button>
          <button
            type="button"
            className={`button ${tab === "queue" ? "tab-selected" : "secondary"}`}
            aria-pressed={tab === "queue"}
            onClick={() => selectTab("queue")}
          >
            คิวรอจัดส่ง
            {summary ? ` (${count(summary.readyOrderCount + summary.readyStockSkuCount)})` : ""}
          </button>
        </nav>
        <div className="row-actions">
          <button type="button" className="button info-soft" disabled={loading} onClick={() => void loadData()}>
            {loading ? "กำลังโหลด…" : "โหลดใหม่"}
          </button>
          {canCreate && overview ? (
            <button
              type="button"
              className="button primary"
              onClick={() => setFormState({ editing: null })}
            >
              + สร้างใบโอนจัดส่ง
            </button>
          ) : null}
        </div>
      </div>

      {error ? <InlineAlert tone="error" {...splitAlertCopy(error, "โหลดข้อมูลงานจัดส่งไม่สำเร็จ")} /> : null}

      {summary ? (
        <div className="shipping-kpi-strip">
          <div className="shipping-kpi-card">
            <span>คิวออเดอร์รอส่ง</span>
            <strong>{count(summary.readyOrderPieces)} แผ่น</strong>
            <small>{count(summary.readyOrderCount)} รายการ</small>
          </div>
          <div className="shipping-kpi-card">
            <span>สต็อกสำเร็จพร้อมส่ง</span>
            <strong>{count(summary.readyStockPieces)} แผ่น</strong>
            <small>{count(summary.readyStockSkuCount)} SKU</small>
          </div>
          <div className="shipping-kpi-card">
            <span>ใบร่าง / รอรับของ</span>
            <strong>{count(summary.draftCount)} / {count(summary.dispatchedCount)} ใบ</strong>
            <small>
              รับสินค้าแล้ว {count(summary.receivedCount)} ใบ
              {summary.voidedCount > 0 ? ` · ยกเลิก ${count(summary.voidedCount)} ใบ` : ""}
            </small>
          </div>
          <div className="shipping-kpi-card">
            <span>ยอดจัดส่งสะสม</span>
            <strong>{count(summary.totalDispatchedPieces)} แผ่น</strong>
            <small>{count(summary.totalDispatchedBoxes)} กล่อง</small>
          </div>
        </div>
      ) : null}

      {tab === "queue" && overview ? (
        <ShippingQueueTab
          orderQueue={overview.orderQueue}
          stockQueue={overview.stockQueue}
          canCreate={canCreate}
          onCreateFromSelection={handleCreateFromQueue}
        />
      ) : null}

      {tab === "transfers" ? (
        <Section title={`ทะเบียนใบโอนจัดส่ง (${count(transfersPage?.total ?? 0)} ใบ)`}>
          <div className="shipping-filter-bar">
            <label className="search shipping-search">
              <input
                type="search"
                placeholder="ค้นเลขใบโอน, JOB NO, ลูกค้า, ผู้ลงชื่อ, ขนส่ง, หรือเลขบิลขาย…"
                value={search}
                onChange={(e) => setFilterState((prev) => ({ ...prev, search: e.target.value, page: 1 }))}
              />
            </label>
            <select
              aria-label="กรองสถานะใบโอน"
              value={statusFilter}
              onChange={(e) =>
                setFilterState((prev) => ({ ...prev, statusFilter: e.target.value as "" | ShippingStatus, page: 1 }))
              }
            >
              <option value="">ทุกสถานะ</option>
              <option value="draft">ร่าง</option>
              <option value="dispatched">จัดส่งแล้ว (รอรับของ)</option>
              <option value="received">รับสินค้าแล้ว</option>
              <option value="voided">ยกเลิก</option>
            </select>
            {(search.trim() || statusFilter || page > 1) && (
              <button
                type="button"
                className="button secondary catalog-clear-btn"
                onClick={() => {
                  clearFilters();
                  setDebouncedSearch("");
                }}
              >
                ล้างค่า
              </button>
            )}
          </div>
          <RestoredFilterBanner
            visible={filtersRestored && (Boolean(search.trim()) || Boolean(statusFilter) || page > 1)}
            onClear={() => {
              clearFilters();
              setDebouncedSearch("");
            }}
          />

          {loading && !transfersPage ? (
            <p className="helper">กำลังโหลดทะเบียนใบโอนจัดส่ง…</p>
          ) : !transfersPage || transfersPage.items.length === 0 ? (
            <p className="helper">ยังไม่มีใบโอนจัดส่งตามเงื่อนไขที่เลือก</p>
          ) : (
            <>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>เลขที่ใบโอน / วันเวลา</th>
                      <th>ปลายทาง / ขนส่ง</th>
                      <th>JOB NO / ลูกค้า</th>
                      <th className="num-col">รายการ / กล่อง</th>
                      <th className="num-col">ชิ้นรวม</th>
                      <th>สถานะ / ติดตาม</th>
                      <th>จัดการ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transfersPage.items.map((row) => {
                      const tone =
                        row.status === "received"
                          ? "good"
                          : row.status === "dispatched"
                            ? "info"
                            : row.status === "voided"
                              ? "danger"
                              : "warning";
                      return (
                        <tr key={row.id}>
                          <td>
                            <strong>{row.transfer_no}</strong>
                            <span className="subtext">{formatShippingDateTime(row.transfer_at)}</span>
                          </td>
                          <td>
                            <strong>{row.destination_name}</strong>
                            <span className="subtext">
                              คลัง {row.source_warehouse}
                              {row.carrier_name ? ` · ${row.carrier_name}` : ""}
                              {row.destination_province ? ` · ${row.destination_province}` : ""}
                              {row.shipping_cost != null ? ` · ${count(row.shipping_cost)} บ.` : ""}
                            </span>
                          </td>
                          <td>
                            <strong>{row.job_summary || "—"}</strong>
                            <span className="subtext">{row.customer_summary || "—"}</span>
                          </td>
                          <td className="num-col">
                            {count(row.line_count)} รายการ
                            <span className="subtext">{formatBoxFraction(row.total_boxes, row.total_loose_pieces)} กล่อง</span>
                          </td>
                          <td className="num-col"><strong>{count(row.total_pieces)}</strong></td>
                          <td>
                            <span className={`badge ${tone}`}>
                              <i aria-hidden="true" />
                              {shippingStatusLabels[row.status]}
                            </span>
                            {row.status !== "draft" && row.status !== "voided" ? (
                              <span className="subtext">
                                รับแล้ว {count(row.received_lines)}/{count(row.line_count)} · บิล {count(row.billed_lines)}/{count(row.line_count)}
                              </span>
                            ) : null}
                          </td>
                          <td>
                            <div className="row-actions">
                              <button type="button" className="button secondary" onClick={() => void openDetail(row.id)}>
                                เปิดดู
                              </button>
                              <button type="button" className="button info-soft" onClick={() => void openPrintDirect(row.id)}>
                                พิมพ์ A4
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                page={transfersPage.page}
                pageSize={transfersPage.pageSize}
                total={transfersPage.total}
                pageSizeOptions={[20, 25, 50, 100]}
                onPageChange={(nextPage) => setFilterState((prev) => ({ ...prev, page: nextPage }))}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setFilterState((prev) => ({ ...prev, page: 1 }));
                }}
              />
            </>
          )}
        </Section>
      ) : null}

      {formState && overview ? (
        <TransferFormModal
          api={api}
          overview={overview}
          editing={formState.editing}
          initialLines={formState.initialLines}
          onSaved={handleSaved}
          onClose={() => setFormState(null)}
        />
      ) : null}

      {detail ? (
        <TransferDetailModal
          api={api}
          transfer={detail}
          canCreate={canCreate}
          canConfirm={canConfirm}
          canVoid={canVoid}
          onEditDraft={(target) => {
            setDetail(null);
            setFormState({ editing: target });
          }}
          onPrint={(target) => {
            setDetail(null);
            setPrintTarget(target);
          }}
          onSaved={handleSaved}
          onClose={() => setDetail(null)}
        />
      ) : null}

      {printTarget ? (
        <ShippingPrintSheet transfer={printTarget} onClose={() => setPrintTarget(null)} />
      ) : null}
    </div>
  );
}
