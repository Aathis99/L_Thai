import { useEffect, useMemo, useState } from "react";
import {
  count,
  destinations,
  formInteger,
  formText,
  orderGroupProgressStatus,
  orderGroupTitle,
  orderLineBadge,
  orderName,
  orderProgressLabels,
  orderProgressStatus,
  orderPurposes,
  tileName,
  timestamp,
  type OrderProgressStatus,
  type PressingData,
  type ProductionOrder,
  type ProductionOrderGroup,
  type TileType,
} from "../../lib/pressing";
import { useDebouncedValue } from "../../lib/pagination";
import {
  isBodyProductionReady,
  readyProductionProfiles,
  sizeUnits,
} from "../../lib/tile-catalog";
import { groupProfilesByBody, indexBodiesById } from "../../lib/tile-catalog-view";
import { Field } from "../fields";
import { PaginationBar } from "../ui/pagination";
import { usePersistedPageSize, usePersistedScopeState } from "../../lib/workspace-state";
import OrderGroupForm from "./order-group-form";
import { Choice, Facts, FormDialog, Modal, Section, type PressingActions } from "./shared";

type ViewMode = "grouped" | "flat";

type Editor =
  | { kind: "create-group" }
  | { kind: "append-group"; group: ProductionOrderGroup }
  | { kind: "edit-group"; group: ProductionOrderGroup }
  | { kind: "delete-group"; group: ProductionOrderGroup }
  | { kind: "target" | "delete" | "prepare"; order: ProductionOrder };

function orderReferences(order: ProductionOrder) {
  return [order.has_entries && "รายการปั๊ม", order.has_issues && "รายการเบิก"].filter(Boolean).join("และ");
}

function orderClayText(order: ProductionOrder, types: readonly TileType[]) {
  return order.production_clay
    ? `${order.clay_name_snapshot ?? `ดิน${order.production_clay}`}${order.clay_color_name_snapshot || order.production_clay_color ? ` · สีที่ผสม ${order.clay_color_name_snapshot ?? order.production_clay_color}` : ""}`
    : tileName(types, order.type_id);
}

function orderGeometryText(order: ProductionOrder) {
  if (!order.product_snapshot) return "";
  return [
    order.product_snapshot.shape,
    order.product_snapshot.size_1 == null
      ? null
      : `${order.product_snapshot.size_1}${order.product_snapshot.size_2 == null ? "" : ` × ${order.product_snapshot.size_2}`} ${sizeUnits[order.product_snapshot.size_unit ?? ""] ?? order.product_snapshot.size_unit ?? ""}`,
    order.product_snapshot.thickness_mm == null ? null : `หนา ${order.product_snapshot.thickness_mm} มม.`,
  ].filter(Boolean).join(" · ");
}

function StatusPill({ status }: { status: OrderProgressStatus }) {
  const tone = status === "short" ? "draft" : status === "complete" ? "confirmed" : "neutral";
  return (
    <span className={`status-pill ${tone}`}>
      <i className="status-dot" aria-hidden="true" />
      {orderProgressLabels[status]}
    </span>
  );
}

function formatDiff(order: Pick<ProductionOrder, "short_pieces" | "over_pieces">) {
  if (order.short_pieces > 0) return `ขาด ${count(order.short_pieces)}`;
  if (order.over_pieces > 0) return `เกิน +${count(order.over_pieces)}`;
  return "0";
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      className={`order-group-chevron${open ? " is-open" : ""}`}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}

export default function Orders({
  data,
  actions,
  reloadNonce = 0,
  totalOrdersHint = 0,
  totalGroupsHint = 0,
  onQuickRecord,
}: {
  data: PressingData;
  actions: PressingActions;
  reloadNonce?: number;
  totalOrdersHint?: number;
  totalGroupsHint?: number;
  onQuickRecord?: (orderId: number) => void;
}) {
  const {
    state: orderFilterState,
    setState: setOrderFilterState,
  } = usePersistedScopeState<{
    viewMode: ViewMode;
    search: string;
    purposeFilter: "" | "customer" | "stock";
    statusFilter: "" | OrderProgressStatus;
    page: number;
  }>("pressing.orders", {
    viewMode: "grouped",
    search: "",
    purposeFilter: "",
    statusFilter: "short",
    page: 1,
  });
  const { viewMode, search, purposeFilter, statusFilter, page } = orderFilterState;
  const setViewMode = (next: ViewMode) => setOrderFilterState((prev) => ({ ...prev, viewMode: next, page: 1 }));
  const setSearch = (next: string) => setOrderFilterState((prev) => ({ ...prev, search: next, page: 1 }));
  const setPurposeFilter = (next: "" | "customer" | "stock") =>
    setOrderFilterState((prev) => ({ ...prev, purposeFilter: next, page: 1 }));
  const setStatusFilter = (next: "" | OrderProgressStatus) =>
    setOrderFilterState((prev) => ({ ...prev, statusFilter: next, page: 1 }));
  const setPage = (next: number) => setOrderFilterState((prev) => ({ ...prev, page: next }));
  const [editor, setEditor] = useState<Editor | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const debouncedSearch = useDebouncedValue(search, 250);
  const [pageSize, setPageSizeRaw] = usePersistedPageSize("pressing.orders", 15, [15, 25, 50, 100]);
  const setPageSize = (next: number) => {
    setPageSizeRaw(next);
    setOrderFilterState((prev) => ({ ...prev, page: 1 }));
  };
  const [groups, setGroups] = useState<ProductionOrderGroup[]>([]);
  const [flatRows, setFlatRows] = useState<ProductionOrder[]>(data.orders.slice(0, 25));
  const [total, setTotal] = useState(data.orders.length);
  const [loadingPage, setLoadingPage] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<Set<number>>(() => new Set());

  useEffect(() => {
    let active = true;
    setLoadingPage(true);
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
    });
    if (statusFilter) params.set("status", statusFilter);
    if (purposeFilter) params.set("purpose", purposeFilter);
    if (debouncedSearch.trim()) params.set("q", debouncedSearch.trim());

    if (viewMode === "grouped") {
      actions
        .api<{ items: ProductionOrderGroup[]; total: number }>(`/pressing/order-groups?${params.toString()}`)
        .then((res) => {
          if (!active) return;
          setGroups(res.items);
          setTotal(res.total);
          setExpandedKeys((prev) => {
            if (prev.size > 0 || res.items.length === 0) return prev;
            // Expand the first group by default so users immediately see multi-item lines
            return new Set([res.items[0].group_key]);
          });
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingPage(false);
        });
    } else {
      actions
        .api<{ items: ProductionOrder[]; total: number }>(`/pressing/orders?${params.toString()}`)
        .then((res) => {
          if (!active) return;
          setFlatRows(res.items);
          setTotal(res.total);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingPage(false);
        });
    }
    return () => {
      active = false;
    };
  }, [actions.api, page, pageSize, statusFilter, purposeFilter, debouncedSearch, reloadNonce, viewMode]);

  const manage = actions.can("pressing.manage");
  const prepare = actions.can("finishing.read") && actions.can("finishing.prepare");
  const canRecord = actions.can("pressing.record");
  const activeTypes = useMemo(() => data.types.filter((tile) => tile.active), [data.types]);
  const activeTypeIds = useMemo(() => new Set(activeTypes.map((tile) => tile.id)), [activeTypes]);
  const catalogBodiesById = useMemo(() => indexBodiesById(data.catalog?.bodies ?? []), [data.catalog?.bodies]);
  const { readyByBody: catalogReadyByBody } = useMemo(
    () => groupProfilesByBody(data.catalog?.profiles ?? []),
    [data.catalog?.profiles],
  );
  const readyProducts = useMemo(
    () =>
      (data.catalog?.products ?? []).filter(
        (product) =>
          product.active &&
          product.body_id != null &&
          (isBodyProductionReady(catalogBodiesById.get(product.body_id)) ||
            (catalogReadyByBody.get(product.body_id)?.length ?? 0) > 0),
      ),
    [catalogBodiesById, catalogReadyByBody, data.catalog?.products],
  );
  const readyProfiles = useMemo(
    () => readyProductionProfiles(data.catalog?.profiles ?? activeTypes),
    [activeTypes, data.catalog?.profiles],
  );

  const allLoadedOrders = useMemo(() => {
    const map = new Map<number, ProductionOrder>();
    for (const order of data.orders) map.set(order.id, order);
    for (const order of flatRows) map.set(order.id, order);
    for (const group of groups) {
      for (const line of group.lines) map.set(line.id, line);
    }
    return map;
  }, [data.orders, flatRows, groups]);

  const overallOrdersCount = Math.max(totalOrdersHint, data.orders.length, viewMode === "flat" ? total : 0);
  const overallGroupsCount = Math.max(totalGroupsHint, viewMode === "grouped" ? total : 0, overallOrdersCount > 0 ? 1 : 0);
  const hasFilters = Boolean(search.trim() || purposeFilter || statusFilter);
  const detailOrder = detailId === null ? null : allLoadedOrders.get(detailId) ?? null;

  const dialog = { api: actions.api, onSaved: actions.onSaved, onClose: () => setEditor(null) };
  const deleting = editor?.kind === "delete" ? editor.order : null;
  const currentOrder = deleting ? allLoadedOrders.get(deleting.id) ?? null : null;
  const displayedOrder = currentOrder || deleting;

  const canQuickRecordOrder = (order: ProductionOrder) =>
    Boolean(onQuickRecord && canRecord && data.workers.length > 0 && activeTypeIds.has(order.type_id));

  const toggleGroup = (key: number) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const allExpanded = groups.length > 0 && groups.every((g) => expandedKeys.has(g.group_key));
  const toggleAllGroups = () => {
    if (allExpanded) {
      setExpandedKeys(new Set());
    } else {
      setExpandedKeys(new Set(groups.map((g) => g.group_key)));
    }
  };

  const sectionTitle = overallOrdersCount
    ? viewMode === "grouped"
      ? `ใบสั่งผลิต (${count(total)} ใบตามเงื่อนไข · ทั้งหมด ${count(overallGroupsCount)} ใบ / ${count(overallOrdersCount)} รายการ)`
      : `รายการใบสั่งผลิต (${count(total)} รายการตามเงื่อนไข · ทั้งหมด ${count(overallOrdersCount)} รายการ)`
    : "ใบสั่งผลิต";

  const switchViewMode = (nextMode: ViewMode) => {
    if (nextMode === viewMode) return;
    setViewMode(nextMode);
    setPageSize(nextMode === "grouped" ? 15 : 25);
  };

  return (
    <>
      {overallOrdersCount > 0 ? (
        <Section title="ค้นหาและตัวกรอง">
          <div className="clay-filters">
            <div className="clay-filter-search">
              <Field
                label="เลขอ้างอิง / หมายเหตุ / รหัสสินค้า / ชื่อสินค้า"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <label className="field">
              <span>ที่มา</span>
              <select
                value={purposeFilter}
                onChange={(event) => setPurposeFilter(event.target.value as "" | "customer" | "stock")}
              >
                <option value="">ทั้งหมด</option>
                <option value="customer">ตามออเดอร์ลูกค้า</option>
                <option value="stock">ผลิตเก็บสต็อก</option>
              </select>
            </label>
            <label className="field">
              <span>สถานะยอด</span>
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value as "" | OrderProgressStatus)}
              >
                <option value="short">{orderProgressLabels.short} (งานค้าง)</option>
                <option value="">ทั้งหมด</option>
                <option value="complete">{orderProgressLabels.complete}</option>
                <option value="over">{orderProgressLabels.over}</option>
              </select>
            </label>
          </div>
        </Section>
      ) : null}

      <Section
        title={sectionTitle}
        action={
          <div className="order-section-controls">
            {overallOrdersCount > 0 ? (
              <div className="view-segmented" role="group" aria-label="มุมมองใบสั่งผลิต">
                <button
                  type="button"
                  className={`view-seg-btn${viewMode === "grouped" ? " is-active" : ""}`}
                  aria-pressed={viewMode === "grouped"}
                  onClick={() => switchViewMode("grouped")}
                >
                  ตามใบสั่ง
                </button>
                <button
                  type="button"
                  className={`view-seg-btn${viewMode === "flat" ? " is-active" : ""}`}
                  aria-pressed={viewMode === "flat"}
                  onClick={() => switchViewMode("flat")}
                >
                  รายรายการ
                </button>
              </div>
            ) : null}
            {viewMode === "grouped" && groups.length > 1 ? (
              <button type="button" className="button secondary" onClick={toggleAllGroups}>
                {allExpanded ? "พับทั้งหมด" : "ขยายทั้งหมด"}
              </button>
            ) : null}
            {manage ? (
              <button
                type="button"
                className="button primary order-add-btn"
                onClick={() => setEditor({ kind: "create-group" })}
              >
                <PlusIcon />
                เพิ่มใบสั่งผลิต
              </button>
            ) : null}
          </div>
        }
      >
        {manage && !readyProducts.length ? (
          <p className="helper">
            {readyProfiles.length
              ? "สั่งปั๊มดินพื้นเก็บสต็อกได้จากประเภทผลิตที่พร้อม สำหรับออเดอร์สินค้าให้ยืนยันแบบดินปั๊มและค่าผลิตในทะเบียนก่อน"
              : "ตรวจยืนยันแบบดินปั๊มและค่าผลิตที่เมนูหมวดหมู่ → ทะเบียนกระเบื้องก่อนเปิดใบสั่งผลิต"}
          </p>
        ) : null}

        {!overallOrdersCount ? (
          <div className="pressing-empty">
            <p>ยังไม่มีใบสั่งผลิต — เริ่มต้นด้วยการเพิ่มใบสั่งผลิตใบแรก (รองรับสั่งได้หลายรายการในใบเดียว)</p>
            {manage ? (
              <button
                type="button"
                className="button primary order-add-btn"
                onClick={() => setEditor({ kind: "create-group" })}
              >
                <PlusIcon />
                เพิ่มใบสั่งผลิตใบแรก
              </button>
            ) : null}
          </div>
        ) : viewMode === "grouped" ? (
          !groups.length && !loadingPage ? (
            <div className="pressing-empty">
              <p>{statusFilter === "short" && !search.trim() ? "ไม่มีใบสั่งผลิตค้างในขณะนี้" : "ไม่พบใบสั่งผลิตตามตัวกรอง"}</p>
              {hasFilters ? (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => {
                    setSearch("");
                    setPurposeFilter("");
                    setStatusFilter("");
                  }}
                >
                  แสดงทั้งหมด
                </button>
              ) : null}
            </div>
          ) : (
            <>
              <div className="order-group-list">
                {groups.map((group) => {
                  const isOpen = expandedKeys.has(group.group_key);
                  const groupStatus = orderGroupProgressStatus(group);
                  const pct = group.total_target_pieces > 0
                    ? Math.min(100, Math.round((group.total_pressed_pieces / group.total_target_pieces) * 100))
                    : 0;
                  const bodyId = `order-group-panel-${group.group_key}`;
                  return (
                    <article key={group.group_key} className={`order-group-card${isOpen ? " is-open" : ""}`}>
                      <div className="order-group-head">
                        <button
                          type="button"
                          className="order-group-toggle"
                          aria-expanded={isOpen}
                          aria-controls={bodyId}
                          onClick={() => toggleGroup(group.group_key)}
                        >
                          <ChevronIcon open={isOpen} />
                          <div className="order-group-identity">
                            <div className="order-group-title-row">
                              <strong className="order-group-title">{orderGroupTitle(group)}</strong>
                              <span className="badge neutral">{orderPurposes[group.purpose]}</span>
                              <span className="badge info">{count(group.line_count)} รายการ</span>
                              {group.has_mesh ? <span className="badge muted-badge">มีติดตาข่าย</span> : null}
                              <StatusPill status={groupStatus} />
                            </div>
                            <div className="order-group-meta">
                              {group.customer_name ? (
                                <span>
                                  ลูกค้า: <strong>{group.customer_name}</strong>
                                </span>
                              ) : null}
                              <span>
                                ปั๊มครบ <strong>{count(group.completed_lines)}/{count(group.line_count)}</strong> รายการ
                              </span>
                              <span>
                                ยอดรวม <strong>{count(group.total_pressed_pieces)}</strong> / {count(group.total_target_pieces)} แผ่น ({pct}%)
                              </span>
                              {group.total_target_sqm != null ? (
                                <span>{count(Number(group.total_target_sqm.toFixed(2)))} ตร.ม.</span>
                              ) : null}
                              {group.created_at ? (
                                <span>เปิดใบ {timestamp(group.created_at)}</span>
                              ) : null}
                            </div>
                            {group.note ? (
                              <p className="order-group-note">หมายเหตุ: {group.note}</p>
                            ) : null}
                          </div>
                        </button>

                        <div className="order-group-head-right">
                          <div className="order-group-progress" aria-hidden="true">
                            <div className="order-group-progress-fill" style={{ width: `${pct}%` }} />
                          </div>
                          {manage && group.group_id != null ? (
                            <div className="order-group-actions">
                              <button
                                type="button"
                                className="button secondary order-group-action-btn"
                                onClick={() => setEditor({ kind: "append-group", group })}
                              >
                                <PlusIcon />
                                เพิ่มรายการ
                              </button>
                              <button
                                type="button"
                                className="button secondary order-group-action-btn"
                                onClick={() => setEditor({ kind: "edit-group", group })}
                              >
                                แก้หัวใบสั่ง
                              </button>
                              {group.can_delete ? (
                                <button
                                  type="button"
                                  className="button danger-soft order-group-action-btn"
                                  onClick={() => setEditor({ kind: "delete-group", group })}
                                >
                                  ลบทั้งใบ
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>

                      {isOpen ? (
                        <div id={bodyId} className="order-group-lines">
                          <div className="table-wrap order-group-table-wrap">
                            <table>
                              <thead>
                                <tr>
                                  <th>รายการ</th>
                                  <th>สินค้า / ประเภทดิน / สีเคลือบ</th>
                                  <th className="num-col">สั่งปั๊ม (แผ่น)</th>
                                  <th className="num-col">ปั๊มแล้ว (แผ่น)</th>
                                  <th className="num-col">ขาด / เกิน (แผ่น)</th>
                                  <th>สถานะยอด</th>
                                  <th>จัดการ</th>
                                </tr>
                              </thead>
                              <tbody>
                                {group.lines.map((order, idx) => {
                                  const clayText = orderClayText(order, data.types);
                                  const badge = orderLineBadge(order) || `รายการที่ ${idx + 1}`;
                                  return (
                                    <tr key={order.id}>
                                      <td>
                                        <strong>{badge}</strong>
                                        <span className="subtext">รหัสย่อย #{order.id}</span>
                                        {order.requires_mesh ? (
                                          <div className="pressing-badge-row">
                                            <span className="badge muted-badge">ติดตาข่าย</span>
                                          </div>
                                        ) : null}
                                      </td>
                                      <td>
                                        {order.product_name ? (
                                          <>
                                            <strong>{order.product_code} · {order.product_name}</strong>
                                            <span className="subtext">
                                              {clayText}
                                              {order.production_destination === "kiln"
                                                ? " · ไม่เคลือบ (เผาตรง)"
                                                : order.color_name
                                                  ? ` · สีเคลือบ: ${order.color_name}`
                                                  : ""}
                                            </span>
                                          </>
                                        ) : (
                                          <>
                                            <strong>{clayText}</strong>
                                            {order.production_destination === "kiln" ? (
                                              <span className="subtext">ไม่เคลือบ (เผาตรง)</span>
                                            ) : order.color_name ? (
                                              <span className="subtext">สีเคลือบ: {order.color_name}</span>
                                            ) : null}
                                          </>
                                        )}
                                      </td>
                                      <td className="num-col">
                                        <strong>{count(order.target_pieces)}</strong>
                                        {order.target_square_meters != null ? (
                                          <span className="subtext">{count(Number(order.target_square_meters.toFixed(2)))} ตร.ม.</span>
                                        ) : null}
                                      </td>
                                      <td className="num-col">{count(order.pressed_pieces)}</td>
                                      <td className="num-col">{formatDiff(order)}</td>
                                      <td><StatusPill status={orderProgressStatus(order)} /></td>
                                      <td>
                                        <div className="pressing-actions pressing-row-actions">
                                          {canQuickRecordOrder(order) ? (
                                            <button
                                              type="button"
                                              className="button secondary"
                                              onClick={() => onQuickRecord!(order.id)}
                                            >
                                              บันทึกยอด
                                            </button>
                                          ) : null}
                                          <button
                                            type="button"
                                            className="button secondary"
                                            onClick={() => setDetailId(order.id)}
                                          >
                                            เปิด
                                          </button>
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>

              <PaginationBar
                page={page}
                pageSize={pageSize}
                total={total}
                pageSizeOptions={[15, 25, 50]}
                unitLabel="ใบ"
                loading={loadingPage}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
              />
            </>
          )
        ) : !flatRows.length && !loadingPage ? (
          <div className="pressing-empty">
            <p>{statusFilter === "short" && !search.trim() ? "ไม่มีรายการใบสั่งผลิตค้างในขณะนี้" : "ไม่พบรายการใบสั่งผลิตตามตัวกรอง"}</p>
            {hasFilters ? (
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setSearch("");
                  setPurposeFilter("");
                  setStatusFilter("");
                }}
              >
                แสดงทั้งหมด
              </button>
            ) : null}
          </div>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ใบสั่งผลิต</th>
                    <th>สินค้า / ประเภทดิน</th>
                    <th className="num-col">สั่งปั๊ม (แผ่น)</th>
                    <th className="num-col">ปั๊มแล้ว (แผ่น)</th>
                    <th className="num-col">ขาด / เกิน (แผ่น)</th>
                    <th>สถานะยอด</th>
                    <th>จัดการ</th>
                  </tr>
                </thead>
                <tbody>
                  {flatRows.map((order) => {
                    const clayText = orderClayText(order, data.types);
                    const lineBadge = orderLineBadge(order);
                    return (
                      <tr key={order.id}>
                        <td>
                          <strong>{orderName(order)}</strong>
                          <div className="pressing-badge-row">
                            <span className="badge neutral">{orderPurposes[order.purpose]}</span>
                            {lineBadge ? <span className="badge info">{lineBadge}</span> : null}
                            {order.requires_mesh ? <span className="badge muted-badge">ติดตาข่าย</span> : null}
                          </div>
                        </td>
                        <td>
                          {order.product_name ? (
                            <>
                              <strong>{order.product_code} · {order.product_name}</strong>
                              <span className="subtext">
                                {clayText}
                                {order.production_destination === "kiln"
                                  ? " · ไม่เคลือบ (เผาตรง)"
                                  : order.color_name
                                    ? ` · สีเคลือบ: ${order.color_name}`
                                    : ""}
                              </span>
                            </>
                          ) : (
                            <>
                              <strong>{clayText}</strong>
                              {order.production_destination === "kiln" ? (
                                <span className="subtext">ไม่เคลือบ (เผาตรง)</span>
                              ) : order.color_name ? (
                                <span className="subtext">สีเคลือบ: {order.color_name}</span>
                              ) : null}
                            </>
                          )}
                        </td>
                        <td className="num-col"><strong>{count(order.target_pieces)}</strong></td>
                        <td className="num-col">{count(order.pressed_pieces)}</td>
                        <td className="num-col">{formatDiff(order)}</td>
                        <td><StatusPill status={orderProgressStatus(order)} /></td>
                        <td>
                          <div className="pressing-actions pressing-row-actions">
                            {canQuickRecordOrder(order) ? (
                              <button
                                type="button"
                                className="button secondary"
                                onClick={() => onQuickRecord!(order.id)}
                              >
                                บันทึกยอด
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="button secondary"
                              onClick={() => setDetailId(order.id)}
                            >
                              เปิด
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
              page={page}
              pageSize={pageSize}
              total={total}
              pageSizeOptions={[25, 50, 100]}
              unitLabel="รายการ"
              loading={loadingPage}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </>
        )}
      </Section>

      {detailOrder && !editor ? (
        <Modal title={orderName(detailOrder)} size="lg" onClose={() => setDetailId(null)}>
          <div className="raw-clay-detail-body">
            <div className="pressing-actions">
              <StatusPill status={orderProgressStatus(detailOrder)} />
              <span className="badge neutral">{orderPurposes[detailOrder.purpose]}</span>
              {orderLineBadge(detailOrder) ? <span className="badge info">{orderLineBadge(detailOrder)}</span> : null}
              {detailOrder.requires_mesh ? <span className="badge muted-badge">ต้องติดตาข่ายหลัง QC</span> : null}
            </div>
            <Facts
              values={{
                ...(detailOrder.group_id != null ? { "ชุดใบสั่งผลิต": `#G${detailOrder.group_id}` } : {}),
                ...(detailOrder.customer_name ? { "ชื่อลูกค้า": detailOrder.customer_name } : {}),
                ...(detailOrder.group_note ? { "หมายเหตุใบสั่ง": detailOrder.group_note } : {}),
                ...(detailOrder.group_created_at ? { "เปิดใบสั่งเมื่อ": timestamp(detailOrder.group_created_at) } : {}),
                ...(detailOrder.product_name ? { "รายการสินค้า": `${detailOrder.product_code} · ${detailOrder.product_name}` } : {}),
                "ประเภทดิน / สีดิน": orderClayText(detailOrder, data.types),
                ...(orderGeometryText(detailOrder) ? { "รูปทรงและขนาด": orderGeometryText(detailOrder) } : {}),
                ...(detailOrder.production_destination === "kiln"
                  ? { "สีเคลือบ / การเผา": "ไม่เคลือบ (เผาตรงรอบเดียวจบ)" }
                  : detailOrder.color_name
                    ? { "สีเคลือบ": detailOrder.color_name }
                    : {}),
                "ยอดสั่งปั๊ม (แผ่น)": count(detailOrder.target_pieces),
                "ยอดปั๊มแล้ว (แผ่น)": count(detailOrder.pressed_pieces),
                "ยอดขาด (แผ่น)": count(detailOrder.short_pieces),
                "ยอดเกิน (แผ่น)": count(detailOrder.over_pieces),
                ...(detailOrder.customer_pieces != null ? {
                  "ยอดลูกค้าสั่ง (แผ่น)": count(detailOrder.customer_pieces),
                  [`ยอดเผื่อ ${detailOrder.allowance_percent}% (แผ่น)`]: count(detailOrder.allowance_pieces ?? 0),
                  "พื้นที่สั่งปั๊ม (ตร.ม.)": detailOrder.target_square_meters == null ? null : count(detailOrder.target_square_meters),
                } : {}),
                ...(detailOrder.product_id ? {
                  "การติดตาข่าย": detailOrder.requires_mesh ? "ต้องติดตาข่ายหลัง QC" : "ไม่ระบุตาข่าย",
                  "แผ่นต่อไม้ ณ เปิดใบ": detailOrder.production_pieces_per_rack == null ? null : count(detailOrder.production_pieces_per_rack),
                  "วันพัก ณ เปิดใบ": detailOrder.production_rest_days == null ? null : count(detailOrder.production_rest_days),
                  "แผ่นต่อ ตร.ม. ณ เปิดใบ": detailOrder.pieces_per_sqm == null ? null : count(detailOrder.pieces_per_sqm),
                  "ปลายทาง ณ เปิดใบ": detailOrder.production_destination ? destinations[detailOrder.production_destination] : null,
                } : {}),
              }}
            />
            {manage && orderReferences(detailOrder) ? (
              <p className="helper">ลบรายการนี้ไม่ได้ เพราะมี{orderReferences(detailOrder)}อ้างถึงแล้ว</p>
            ) : null}
            <div className="raw-clay-detail-actions">
              <div className="pressing-actions">
                {canQuickRecordOrder(detailOrder) ? (
                  <button
                    type="button"
                    className="button primary order-add-btn"
                    onClick={() => {
                      const id = detailOrder.id;
                      setDetailId(null);
                      onQuickRecord!(id);
                    }}
                  >
                    <PlusIcon />
                    บันทึกยอดรายการนี้
                  </button>
                ) : null}
                {manage && detailOrder.customer_pieces == null ? (
                  <button
                    type="button"
                    className="button warning"
                    onClick={() => {
                      setDetailId(null);
                      setEditor({ kind: "target", order: detailOrder });
                    }}
                  >
                    แก้ยอดสั่งปั๊ม
                  </button>
                ) : null}
                {prepare && detailOrder.purpose === "customer" && detailOrder.customer_pieces == null ? (
                  <button
                    type="button"
                    className="button warning"
                    onClick={() => {
                      setDetailId(null);
                      setEditor({ kind: "prepare", order: detailOrder });
                    }}
                  >
                    เติมข้อมูลใบค้าง
                  </button>
                ) : null}
              </div>
              {manage && !orderReferences(detailOrder) ? (
                <button
                  type="button"
                  className="button danger-soft"
                  onClick={() => {
                    setDetailId(null);
                    setEditor({ kind: "delete", order: detailOrder });
                  }}
                >
                  ลบรายการนี้
                </button>
              ) : null}
            </div>
          </div>
        </Modal>
      ) : null}

      {editor?.kind === "create-group" && manage ? (
        <OrderGroupForm types={activeTypes} colors={data.colors} catalog={data.catalog} {...dialog} />
      ) : null}

      {editor?.kind === "append-group" && manage ? (
        <OrderGroupForm
          types={activeTypes}
          colors={data.colors}
          catalog={data.catalog}
          appendGroup={editor.group}
          {...dialog}
        />
      ) : null}

      {editor?.kind === "edit-group" && manage && editor.group.group_id != null ? (
        <FormDialog
          {...dialog}
          title={`แก้หัวใบสั่งผลิต #G${editor.group.group_id}`}
          path={`/order-groups/${editor.group.group_id}`}
          method="PUT"
          submitLabel="บันทึกหัวใบสั่ง"
          onSaved={() => actions.onSaved("บันทึกหัวใบสั่งผลิตแล้ว")}
          build={(form) => ({
            ...(editor.group.can_edit_reference
              ? { customer_reference: formText(form, "customer_reference") || null }
              : {}),
            customer_name: formText(form, "customer_name") || null,
            note: formText(form, "note") || null,
          })}
        >
          <p className="helper">
            {orderPurposes[editor.group.purpose]} · {count(editor.group.line_count)} รายการ
          </p>
          <Field
            label={editor.group.purpose === "customer" ? "เลขอ้างอิงออเดอร์ (JOB NO)" : "เลขอ้างอิงงานเก็บสต็อก (ไม่บังคับ)"}
            name="customer_reference"
            defaultValue={editor.group.customer_reference ?? ""}
            required={editor.group.purpose === "customer" && editor.group.can_edit_reference}
            disabled={!editor.group.can_edit_reference}
          />
          <Field
            label="ชื่อลูกค้า (ไม่บังคับ)"
            name="customer_name"
            maxLength={160}
            defaultValue={editor.group.customer_name ?? ""}
            placeholder="เช่น บจ.กรณิศ ก่อสร้าง"
          />
          {!editor.group.can_edit_reference ? (
            <p className="helper">
              ล็อกเลขอ้างอิงออเดอร์เนื่องจากมีรายการในใบสั่งนี้เริ่มปั๊มหรือเบิกแล้ว แต่ยังแก้ไขชื่อลูกค้าและหมายเหตุได้ตลอด
            </p>
          ) : null}
          <label className="field">
            <span>หมายเหตุใบสั่งผลิต (ไม่บังคับ)</span>
            <input
              type="text"
              name="note"
              maxLength={500}
              defaultValue={editor.group.note ?? ""}
              placeholder="เช่น ชื่อโครงการ กำหนดส่ง หรือข้อกำชับหน้างาน"
            />
          </label>
        </FormDialog>
      ) : null}

      {editor?.kind === "delete-group" && manage && editor.group.group_id != null ? (
        <FormDialog
          {...dialog}
          title="ลบใบสั่งผลิตทั้งชุด"
          path={`/order-groups/${editor.group.group_id}`}
          method="DELETE"
          submitLabel="ยืนยันลบทั้งใบสั่ง"
          onSaved={() => actions.onSaved("ลบใบสั่งผลิตทั้งชุดแล้ว")}
          onStale={actions.refresh}
          submitDisabled={!editor.group.can_delete}
        >
          <p><strong>{orderGroupTitle(editor.group)}</strong></p>
          <Facts
            values={{
              "ที่มา": orderPurposes[editor.group.purpose],
              "จำนวนรายการที่จะลบ": `${count(editor.group.line_count)} รายการ`,
              "ยอดสั่งปั๊มรวม (แผ่น)": count(editor.group.total_target_pieces),
            }}
          />
        </FormDialog>
      ) : null}

      {editor?.kind === "prepare" && prepare ? (
        <LegacyPrepareForm types={data.types} colors={data.colors} legacy={editor.order} {...dialog} />
      ) : null}

      {editor?.kind === "target" && manage ? (
        <FormDialog
          {...dialog}
          title="แก้ยอดสั่งปั๊ม"
          path={`/orders/${editor.order.id}`}
          method="PUT"
          submitLabel="บันทึกยอดสั่งปั๊ม"
          build={(form) => ({ target_pieces: formInteger(form, "target_pieces", "ยอดสั่งปั๊ม") })}
        >
          <p>{orderName(editor.order)}</p>
          <Field
            label="ยอดสั่งปั๊ม (แผ่น)"
            name="target_pieces"
            type="number"
            min={1}
            step={1}
            required
            defaultValue={editor.order.target_pieces}
          />
        </FormDialog>
      ) : null}

      {displayedOrder && manage ? (
        <FormDialog
          {...dialog}
          title="ลบรายการใบสั่งผลิต"
          path={`/orders/${displayedOrder.id}`}
          method="DELETE"
          submitLabel="ยืนยันลบ"
          onSaved={() => actions.onSaved("ลบรายการใบสั่งผลิตแล้ว")}
          onStale={actions.refresh}
          submitDisabled={!currentOrder || Boolean(orderReferences(currentOrder))}
        >
          <p>{orderName(displayedOrder)}</p>
          <Facts
            values={{
              "ประเภทกระเบื้อง": tileName(data.types, displayedOrder.type_id),
              "ยอดสั่งปั๊ม (แผ่น)": count(displayedOrder.target_pieces),
            }}
          />
          {!currentOrder ? <p className="helper">ไม่พบรายการใบสั่งผลิตนี้ในรายการล่าสุด</p> : null}
        </FormDialog>
      ) : null}
    </>
  );
}

type DialogProps = Pick<PressingActions, "api" | "onSaved"> & { onClose: () => void };

function LegacyPrepareForm({
  types,
  colors,
  legacy,
  ...dialog
}: DialogProps & {
  types: TileType[];
  colors: PressingData["colors"];
  legacy: ProductionOrder;
}) {
  const [customer, setCustomer] = useState(0);
  const [percent, setPercent] = useState(10);
  const legacyType = types.find((tile) => tile.id === legacy.type_id);
  const destination = legacy.production_destination ?? legacyType?.destination ?? "color";
  const rate = legacy.pieces_per_sqm ?? legacyType?.pieces_per_sqm ?? null;
  const allowance = Math.ceil((customer * percent) / 100);
  const totalTarget = customer + allowance;

  return (
    <FormDialog
      {...dialog}
      title="เติมข้อมูลใบสั่งผลิตค้าง"
      scope="finishing"
      path="/prepare-order"
      intent="warning"
      size="md"
      keyField="request_id"
      submitLabel="บันทึกข้อมูลใบสั่งผลิต"
      build={(form) => ({
        order_id: legacy.id,
        customer_pieces: formInteger(form, "customer_pieces", "ยอดลูกค้าสั่ง"),
        allowance_percent: formInteger(form, "allowance_percent", "เปอร์เซ็นต์เผื่อ"),
        color_id: destination === "color" ? formInteger(form, "color_id", "สีเคลือบ") : null,
      })}
    >
      <section className="form-section">
        <span className="form-section-title">ข้อมูลใบสั่งผลิตค้าง</span>
        <p>{orderName(legacy)} · {tileName(types, legacy.type_id)}</p>
      </section>
      <section className="form-section">
        <span className="form-section-title">สีเคลือบและจำนวนสั่ง</span>
        <div className="form-grid">
          {destination === "color" ? (
            <Choice
              label="สีเคลือบ"
              name="color_id"
              options={colors.map((color) => ({ value: color.id, label: color.name }))}
            />
          ) : null}
          <Field
            label="ยอดลูกค้าสั่ง (แผ่น)"
            name="customer_pieces"
            type="number"
            min={1}
            step={1}
            onChange={(event) => setCustomer(Number(event.target.value))}
            required
          />
          <Field
            label="เปอร์เซ็นต์เผื่อ"
            name="allowance_percent"
            type="number"
            min={5}
            max={20}
            step={1}
            defaultValue={10}
            onChange={(event) => setPercent(Number(event.target.value))}
            required
          />
        </div>
      </section>
      <section className="form-section">
        <span className="form-section-title">สรุปยอดสั่งปั๊ม</span>
        <Facts
          values={{
            "ยอดเผื่อ (แผ่น)": count(allowance),
            "ยอดสั่งปั๊ม (แผ่น)": count(totalTarget),
            "พื้นที่สั่งปั๊ม (ตร.ม.)": rate ? count(totalTarget / rate) : null,
          }}
        />
      </section>
    </FormDialog>
  );
}
