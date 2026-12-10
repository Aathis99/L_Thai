"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { splitAlertCopy } from "../../lib/alerts";
import { InlineAlert } from "../alert/inline-alert";
import { RestoredFilterBanner } from "../ui/restored-filter-banner";
import { usePersistedPageSize, usePersistedScopeState } from "../../lib/workspace-state";
import { useAlert } from "../alert/provider";
import {
  buildPaginationSlots,
  canManageColorChart,
  canSetColorReferenceTemperature,
  COLOR_CHART_PAGE_SIZES,
  colorAtmosphereCode,
  DEFAULT_COLOR_CHART_PAGE_SIZE,
  filterColorChart,
  paginateColorChart,
  referenceTemperatureLabel,
  splitColorChartName,
  type ColorAtmosphereFilter,
  type ColorChartItem,
  type ColorChartPageSize,
  type ColorReferenceTemperature,
} from "../../lib/color-chart";
import ReferenceTemperature from "./reference-temperature";
import type { Api, SessionUser } from "../../lib/types";

const chartPath = "/color-chart";
type Change =
  | { kind: "temperature"; fields: ColorReferenceTemperature }
  | { kind: "save"; fields: Pick<ColorChartItem, "name" | "note"> }
  | { kind: "delete" | "upload-image" | "delete-image" };

function SearchIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function ChevronIcon({ direction }: { direction: "prev" | "next" }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {direction === "prev" ? <path d="m15 18-6-6 6-6" /> : <path d="m9 18 6-6-6-6" />}
    </svg>
  );
}

function ChartImage({ item, version, thumbnail = false }: { item: ColorChartItem; version: number; thumbnail?: boolean }) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const className = thumbnail ? "chart-swatch-img" : "chart-preview";
  if (!item.has_image) {
    return (
      <span className={`${thumbnail ? "chart-swatch-empty" : "chart-preview"} chart-placeholder`}>
        ยังไม่มีภาพ
      </span>
    );
  }
  if (failed) {
    if (thumbnail) {
      return <span className="chart-swatch-empty chart-placeholder">โหลดภาพไม่สำเร็จ</span>;
    }
    return (
      <button
        type="button"
        className="chart-preview chart-placeholder chart-image-retry"
        aria-label={`ลองโหลดภาพใหม่ ${item.name}`}
        onClick={() => {
          setAttempt((current) => current + 1);
          setFailed(false);
        }}
      >
        ลองโหลดภาพใหม่
      </button>
    );
  }
  const cacheKey = attempt ? `?v=${version}&retry=${attempt}` : version ? `?v=${version}` : "";
  return (
    <img
      className={className}
      src={`/api${chartPath}/${item.id}/image${cacheKey}`}
      alt={thumbnail ? "" : `ภาพตัวอย่าง ${item.name}`}
      loading={thumbnail ? "lazy" : undefined}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

function ColorChartCard({
  item,
  version,
  onSelect,
}: {
  item: ColorChartItem;
  version: number;
  onSelect: (id: number) => void;
}) {
  const { primary, secondary } = splitColorChartName(item.name);
  const atmo = colorAtmosphereCode(item);
  const tempLabel = item.reference_temperature_c == null
    ? "ยังไม่ระบุ °C"
    : referenceTemperatureLabel(item.reference_temperature_c, item.reference_temperature_max_c);
  const atmoLabel = atmo === "O" ? "O ออกซิเจน" : atmo === "R" ? "R รีดักชัน" : (item.atmosphere_name_th ?? "ยังไม่ระบุ");
  const atmoClass = atmo === "O" ? "is-o" : atmo === "R" ? "is-r" : "is-none";

  return (
    <button
      type="button"
      className="chart-card"
      onClick={() => onSelect(item.id)}
      title={`${item.display_order}. ${item.name}`}
      aria-label={`ลำดับ ${item.display_order} ${item.name} อุณหภูมิ ${tempLabel} บรรยากาศ ${atmoLabel}`}
    >
      <span className="chart-swatch-frame">
        <ChartImage key={version} item={item} version={version} thumbnail />
        <span className="chart-order-pill">#{item.display_order}</span>
        {item.note && <span className="chart-note-pill">หมายเหตุ</span>}
      </span>
      <span className="chart-card-body">
        <span className="chart-card-th">{primary}</span>
        <span className="chart-card-en">{secondary ?? "\u00A0"}</span>
        <span className="chart-card-meta">
          <span className="chart-temp-pill">{tempLabel}</span>
          <span className={`chart-atmo-pill ${atmoClass}`}>{atmoLabel}</span>
        </span>
      </span>
    </button>
  );
}

function ChartPagination({
  page,
  totalPages,
  pageSize,
  totalItems,
  start,
  end,
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  totalPages: number;
  pageSize: ColorChartPageSize;
  totalItems: number;
  start: number;
  end: number;
  onPageChange: (next: number) => void;
  onPageSizeChange: (next: ColorChartPageSize) => void;
}) {
  const slots = buildPaginationSlots(page, totalPages);
  const sizeId = useId();
  return (
    <nav className="chart-pagination" aria-label="เปลี่ยนหน้าชาร์ตสี">
      <p className="chart-page-summary">
        แสดง <strong>{start}–{end}</strong> จาก <strong>{totalItems}</strong> สี
      </p>
      <div className="chart-page-controls">
        <button
          type="button"
          className="chart-page-btn chart-page-nav"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="หน้าก่อนหน้า"
        >
          <ChevronIcon direction="prev" />
          <span>ก่อนหน้า</span>
        </button>
        <div className="chart-page-numbers">
          {slots.map((slot, index) =>
            slot === "ellipsis" ? (
              <span key={`ellipsis-${index}`} className="chart-page-ellipsis" aria-hidden="true">…</span>
            ) : (
              <button
                key={slot}
                type="button"
                className={`chart-page-btn${slot === page ? " is-current" : ""}`}
                aria-current={slot === page ? "page" : undefined}
                aria-label={`หน้า ${slot}`}
                onClick={() => onPageChange(slot)}
              >
                {slot}
              </button>
            ),
          )}
        </div>
        <button
          type="button"
          className="chart-page-btn chart-page-nav"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="หน้าถัดไป"
        >
          <span>ถัดไป</span>
          <ChevronIcon direction="next" />
        </button>
      </div>
      <label className="chart-page-size" htmlFor={sizeId}>
        <span>ต่อหน้า</span>
        <select
          id={sizeId}
          aria-label="จำนวนสีต่อหน้า"
          value={pageSize}
          onChange={(event) => onPageSizeChange(Number(event.target.value) as ColorChartPageSize)}
        >
          {COLOR_CHART_PAGE_SIZES.map((size) => (
            <option key={size} value={size}>{size} สี</option>
          ))}
        </select>
      </label>
    </nav>
  );
}

function ChartDialog({ api, item, canManage, canSetTemperature, reload, version, refreshError, onRetryRefresh, onClose, onChanged }: {
  api: Api;
  item?: ColorChartItem;
  canManage: boolean;
  canSetTemperature: boolean;
  reload: () => Promise<ColorChartItem[] | null>;
  version: number;
  refreshError: string;
  onRetryRefresh: () => void;
  onClose: () => void;
  onChanged: (id: number, change: Change) => Promise<void>;
}) {
  const { toast, clearToasts, confirm } = useAlert();
  const formScope = "color-chart-dialog";
  const ref = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const titleId = useId();
  const [editing, setEditing] = useState(!item);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = item ? `${chartPath}/${item.id}` : chartPath;

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      clearToasts(formScope);
      dialog?.close();
    };
  }, [clearToasts]);

  const close = () => {
    clearToasts(formScope);
    onClose();
  };

  async function change(action: Change, method: string, suffix = "", data?: unknown) {
    if (!canManage || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    clearToasts(formScope);
    try {
      const body = action.kind === "save" ? action.fields : data;
      const result = await api<{ id: number }>(`${path}${suffix}`, method, body);
      await onChanged(result.id, action);
      setEditing(false);
      toast.success(
        action.kind === "upload-image"
          ? "บันทึกภาพตัวอย่างแล้ว"
          : action.kind === "delete-image"
            ? "ลบภาพตัวอย่างแล้ว"
            : action.kind === "delete"
              ? "ลบรายการชาร์ตสีแล้ว"
              : "บันทึกรายการชาร์ตสีแล้ว",
      );
    } catch (cause) {
      const msg = cause instanceof TypeError
        ? "เชื่อมต่อไม่สำเร็จ: กรุณาตรวจสอบรายการก่อนลองอีกครั้ง"
        : cause instanceof Error
          ? cause.message
          : "ไม่สามารถทำรายการได้";
      setError(msg);
      const copy = splitAlertCopy(msg, "ไม่สามารถทำรายการได้");
      toast.error(copy.title, copy.detail, { scope: formScope });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const fields = {
      name: String(data.get("name") ?? "").trim(),
      note: String(data.get("note") ?? "").trim() || null,
    };
    void change({ kind: "save", fields }, item ? "PUT" : "POST");
  }

  async function remove() {
    if (!item) return;
    const ok = await confirm({
      tone: "danger",
      title: `ยืนยันลบรายการชาร์ตสี “${item.name}”`,
      detail: "จะลบรายการสีและภาพตัวอย่างของรายการนี้ออกจากทะเบียน หากยังมีงานผลิตอ้างถึงอยู่ระบบจะไม่อนุญาตให้ลบ",
      confirmLabel: "ยืนยันลบรายการ",
      cancelLabel: "ยกเลิก",
    });
    if (ok) {
      void change({ kind: "delete" }, "DELETE");
    }
  }

  return (
    <dialog ref={ref} className="chart-dialog" aria-labelledby={titleId} onCancel={(event) => {
      event.preventDefault();
      if (!inFlight.current) close();
    }}>
      <div className="modal-head">
        <h2 id={titleId}>{item ? `รายการลำดับ ${item.display_order}` : "เพิ่มรายการชาร์ตสี"}</h2>
        <button type="button" className="icon-button" aria-label="ปิด" disabled={busy} onClick={close}>×</button>
      </div>
      <div className="modal-body">
        {error && <InlineAlert tone="error" {...splitAlertCopy(error, "ไม่สามารถทำรายการได้")} />}
        {refreshError && item && (
          <InlineAlert
            tone="error"
            title="โหลดข้อมูลล่าสุดไม่สำเร็จ"
            detail={refreshError}
            action={<button type="button" className="button secondary" disabled={busy} onClick={onRetryRefresh}>ลองใหม่</button>}
          />
        )}
        {editing && canManage ? (
          <form onSubmit={save}>
            <label className="field">
              <span>ชื่อสีกระเบื้อง</span>
              <input name="name" defaultValue={item?.name} required maxLength={120} disabled={busy} />
            </label>
            <label className="field">
              <span>หมายเหตุ</span>
              <textarea name="note" defaultValue={item?.note ?? ""} rows={4} maxLength={1000} disabled={busy} />
            </label>
            {!item && <p className="chart-status">เพิ่มภาพตัวอย่างได้หลังบันทึกชื่อ</p>}
            <div className="chart-actions">
              <button type="submit" className="button success" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
              <button type="button" className="button secondary" disabled={busy} onClick={() => {
                setError("");
                clearToasts(formScope);
                if (item) setEditing(false);
                else close();
              }}>ยกเลิก</button>
            </div>
          </form>
        ) : item && (
          <>
            <h3>{item.name}</h3>
            <p>ชั้นบรรยากาศการเผา: {item.atmosphere_name_th ?? "ยังไม่ระบุ"}</p>
            <ChartImage key={version} item={item} version={version} />
            {item.note && (
              <div className="chart-note">
                <strong>หมายเหตุ</strong>
                <p>{item.note}</p>
              </div>
            )}
            {canManage && (
              <>
                <div className="chart-actions">
                  <input ref={fileInput} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (file) void change({ kind: "upload-image" }, "PUT", "/image", file);
                  }} />
                  <button type="button" className={`button ${item.has_image ? "warning" : "primary"}`} disabled={busy} onClick={() => fileInput.current?.click()}>
                    {item.has_image ? "เปลี่ยนภาพ" : "เพิ่มภาพ"}
                  </button>
                  {item.has_image && (
                    <button type="button" className="button destructive" disabled={busy} onClick={() => void change({ kind: "delete-image" }, "DELETE", "/image")}>
                      ลบภาพ
                    </button>
                  )}
                </div>
                <p className="chart-status">JPEG, PNG หรือ WebP ขนาดไม่เกิน 8 MiB</p>
              </>
            )}
          </>
        )}
        {item && <ReferenceTemperature item={item} canSet={canSetTemperature} api={api} reload={reload}
          onChanged={fields => onChanged(item.id, { kind: "temperature", fields })} />}
      </div>
      {item && canManage && !editing && (
        <div className="modal-foot">
          <button type="button" className="button warning" disabled={busy} onClick={() => {
            setError("");
            setEditing(true);
          }}>แก้ชื่อและหมายเหตุ</button>
          <button type="button" className="button destructive" disabled={busy} onClick={() => void remove()}>ลบรายการ</button>
        </div>
      )}
    </dialog>
  );
}

export default function ColorChartPanel({ api, user }: { api: Api; user: SessionUser }) {
  const canManage = canManageColorChart(user.permissions);
  const [items, setItems] = useState<ColorChartItem[]>([]);
  const {
    state: chartState,
    setState: setChartState,
    restored: chartRestored,
    clear: clearChartFilters,
  } = usePersistedScopeState<{ query: string; atmosphere: ColorAtmosphereFilter; page: number }>(
    "category.colors",
    { query: "", atmosphere: "all", page: 1 },
  );
  const { query, atmosphere, page } = chartState;
  const setQuery = (next: string) => setChartState((current) => ({ ...current, query: next, page: 1 }));
  const setAtmosphere = (next: ColorAtmosphereFilter) =>
    setChartState((current) => ({ ...current, atmosphere: next, page: 1 }));
  const setPage = (next: number) => setChartState((current) => ({ ...current, page: next }));
  const [pageSize, setPageSize] = usePersistedPageSize<ColorChartPageSize>(
    "category.colors",
    DEFAULT_COLOR_CHART_PAGE_SIZE,
    COLOR_CHART_PAGE_SIZES,
  );
  const [selection, setSelection] = useState<number | "new" | null>(null);
  const [imageVersions, setImageVersions] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++latest.current;
    setLoading(true);
    setError("");
    try {
      const result = await api<{ items: ColorChartItem[] }>(chartPath);
      if (latest.current === version) {
        setItems(result.items);
        setSelection((current) => typeof current === "number" && !result.items.some((item) => item.id === current)
          ? null
          : current);
      }
      return result.items;
    } catch (cause) {
      if (latest.current === version) {
        setError(cause instanceof TypeError ? "เชื่อมต่อเพื่อโหลดชาร์ตสีไม่สำเร็จ" :
          cause instanceof Error ? cause.message : "โหลดชาร์ตสีไม่สำเร็จ");
      }
      return null;
    } finally {
      if (latest.current === version) setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void refresh();
    return () => { latest.current++; };
  }, [refresh]);

  let countO = 0;
  let countR = 0;
  for (const item of items) {
    const code = colorAtmosphereCode(item);
    if (code === "O") countO++;
    else if (code === "R") countR++;
  }

  const visibleItems = filterColorChart(items, query, atmosphere);
  const paged = paginateColorChart(visibleItems, page, pageSize);
  const selectedItem = items.find((item) => item.id === selection);
  const savedItemAwaitingRefresh = typeof selection === "number" && !selectedItem;

  async function onChanged(id: number, change: Change) {
    if (change.kind === "temperature") {
      setItems((current) => current.map((item) => item.id === id ? { ...item, ...change.fields } : item));
    }
    if (change.kind === "save") {
      if (selection === "new") {
        const updated = await refresh();
        setSelection(!updated || updated.some((item) => item.id === id) ? id : null);
        return;
      }
      setItems((current) => current.map((item) => item.id === id ? { ...item, ...change.fields } : item));
    }
    if (change.kind === "delete") {
      setSelection(null);
      setItems((current) => current.filter((item) => item.id !== id));
    }
    if (change.kind === "upload-image" || change.kind === "delete-image") {
      setImageVersions((current) => ({ ...current, [id]: (current[id] ?? 0) + 1 }));
      setItems((current) => current.map((item) => item.id === id ? { ...item, has_image: change.kind === "upload-image" } : item));
    }
    await refresh();
  }

  return (
    <section className="panel chart-panel" aria-label="รายการชาร์ตสี">
      <div className="panel-toolbar chart-toolbar">
        <label className="search">
          <SearchIcon />
          <input
            type="search"
            aria-label="ค้นหาชื่อสีกระเบื้อง"
            placeholder="ค้นหาชื่อสีกระเบื้อง…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <div className="chart-filter-group" role="group" aria-label="กรองชั้นบรรยากาศการเผา">
          <button
            type="button"
            className={`chart-filter-pill${atmosphere === "all" ? " is-active" : ""}`}
            aria-pressed={atmosphere === "all"}
            onClick={() => {
              setAtmosphere("all");
              setPage(1);
            }}
          >
            ทั้งหมด <span className="chart-filter-count">{items.length}</span>
          </button>
          <button
            type="button"
            className={`chart-filter-pill${atmosphere === "O" ? " is-active" : ""}`}
            aria-pressed={atmosphere === "O"}
            onClick={() => {
              setAtmosphere("O");
              setPage(1);
            }}
          >
            O ออกซิเจน <span className="chart-filter-count">{countO}</span>
          </button>
          <button
            type="button"
            className={`chart-filter-pill${atmosphere === "R" ? " is-active" : ""}`}
            aria-pressed={atmosphere === "R"}
            onClick={() => {
              setAtmosphere("R");
              setPage(1);
            }}
          >
            R รีดักชัน <span className="chart-filter-count">{countR}</span>
          </button>
        </div>
        {(query.trim() || atmosphere !== "all" || page > 1) && (
          <button type="button" className="button secondary catalog-clear-btn" onClick={clearChartFilters}>
            ล้างค่า
          </button>
        )}
        {canManage && (
          <button
            type="button"
            className="button primary"
            disabled={savedItemAwaitingRefresh}
            onClick={() => setSelection("new")}
          >
            เพิ่มรายการ
          </button>
        )}
      </div>
      <RestoredFilterBanner
        visible={chartRestored && (Boolean(query.trim()) || atmosphere !== "all" || page > 1)}
        onClear={clearChartFilters}
      />

      {error && (
        <InlineAlert
          tone="error"
          className="chart-load-error"
          title="โหลดชาร์ตสีไม่สำเร็จ"
          detail={savedItemAwaitingRefresh ? "บันทึกรายการแล้ว แต่โหลดรายการใหม่ไม่สำเร็จ" : error}
          action={<button type="button" className="button secondary" onClick={() => void refresh()}>ลองใหม่</button>}
        />
      )}

      {loading && <p className="result-summary" role="status">กำลังโหลดชาร์ตสี…</p>}

      {paged.items.length > 0 ? (
        <>
          <div className="chart-grid" role="list" aria-label="รายการสีกระเบื้อง">
            {paged.items.map((item) => (
              <div key={item.id} role="listitem" className="chart-grid-item">
                <ColorChartCard
                  item={item}
                  version={imageVersions[item.id] ?? 0}
                  onSelect={setSelection}
                />
              </div>
            ))}
          </div>
          <ChartPagination
            page={paged.page}
            totalPages={paged.totalPages}
            pageSize={pageSize}
            totalItems={paged.totalItems}
            start={paged.start}
            end={paged.end}
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
          />
        </>
      ) : !loading && !error && (
        <p className="result-summary">
          {query.trim() || atmosphere !== "all" ? "ไม่พบชื่อสีกระเบื้องตามเงื่อนไขที่เลือก" : "ยังไม่มีรายการชาร์ตสี"}
        </p>
      )}

      {(selectedItem || (selection === "new" && canManage)) && (
        <ChartDialog
          key={selection}
          api={api}
          item={selectedItem}
          version={selectedItem ? imageVersions[selectedItem.id] ?? 0 : 0}
          canManage={canManage}
          reload={refresh}
          canSetTemperature={canSetColorReferenceTemperature(user.permissions)}
          refreshError={error}
          onRetryRefresh={() => void refresh()}
          onClose={() => setSelection(null)}
          onChanged={onChanged}
        />
      )}
    </section>
  );
}
