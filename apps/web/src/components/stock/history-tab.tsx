"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { splitAlertCopy } from "../../lib/alerts";
import { resolveQuickRange, useDebouncedValue, type QuickRangePreset } from "../../lib/pagination";
import {
  formatStockQty,
  formatStockTime,
  type StockCategory,
  type UnifiedStockMovement,
} from "../../lib/stock";
import type { Api } from "../../lib/types";
import { InlineAlert } from "../alert/inline-alert";
import { Section } from "../pressing/shared";
import { PaginationBar, QuickRangeBar } from "../ui/pagination";
import { usePersistedPageSize, usePersistedScopeState } from "../../lib/workspace-state";

const MOVE_TYPE_LABELS = {
  in: "รับเข้า",
  out: "เบิกออก",
  adjust: "ปรับยอด",
  opening: "ยอดยกมา",
} as const;

export default function StockHistoryTab({
  api,
  categories,
  refreshVersion,
  canManage,
  onVoid,
}: {
  api: Api;
  categories: readonly StockCategory[];
  refreshVersion: number;
  canManage: boolean;
  onVoid: (movement: UnifiedStockMovement) => void;
}) {
  const [defaultHistState] = useState(() => {
    const initialRange = resolveQuickRange("30d");
    return {
      scope: "all" as "all" | "general" | "finished",
      typeFilter: "",
      categoryId: "",
      query: "",
      includeVoided: false,
      rangePreset: "30d" as QuickRangePreset,
      from: initialRange.from,
      to: initialRange.to,
      page: 1,
    };
  });
  const { state: histState, setState: setHistState } = usePersistedScopeState(
    "stock.history",
    defaultHistState,
  );
  const { scope, typeFilter, categoryId, query, includeVoided, rangePreset, from, to, page } = histState;
  const setScope = (next: "all" | "general" | "finished") => setHistState((prev) => ({ ...prev, scope: next, page: 1 }));
  const setTypeFilter = (next: string) => setHistState((prev) => ({ ...prev, typeFilter: next, page: 1 }));
  const setCategoryId = (next: string) => setHistState((prev) => ({ ...prev, categoryId: next, page: 1 }));
  const setQuery = (next: string) => setHistState((prev) => ({ ...prev, query: next, page: 1 }));
  const setIncludeVoided = (next: boolean) => setHistState((prev) => ({ ...prev, includeVoided: next, page: 1 }));
  const setRangePreset = (next: QuickRangePreset) => setHistState((prev) => ({ ...prev, rangePreset: next, page: 1 }));
  const setFrom = (next: string) => setHistState((prev) => ({ ...prev, from: next, page: 1 }));
  const setTo = (next: string) => setHistState((prev) => ({ ...prev, to: next, page: 1 }));
  const setPage = (next: number) => setHistState((prev) => ({ ...prev, page: next }));
  const debouncedQuery = useDebouncedValue(query, 250);
  const [pageSize, setPageSize] = usePersistedPageSize("stock.history", 50, [25, 50, 100]);

  const [items, setItems] = useState<UnifiedStockMovement[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const ticketRef = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++ticketRef.current;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        scope,
        include_voided: includeVoided ? "true" : "false",
        page: String(page),
        pageSize: String(pageSize),
      });
      if (typeFilter) params.set("type", typeFilter);
      if (categoryId && scope !== "finished") params.set("category_id", categoryId);
      if (debouncedQuery.trim()) params.set("q", debouncedQuery.trim());
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      const res = await api<{ items: UnifiedStockMovement[]; total?: number }>(`/stock/movements?${params.toString()}`);
      if (ticket === ticketRef.current) {
        setItems(res.items);
        setTotal(res.total ?? res.items.length);
      }
    } catch (cause) {
      if (ticket === ticketRef.current) {
        setError(cause instanceof Error ? cause.message : "โหลดประวัติรับ–เบิกไม่สำเร็จ");
      }
    } finally {
      if (ticket === ticketRef.current) setLoading(false);
    }
  }, [api, categoryId, debouncedQuery, from, includeVoided, page, pageSize, scope, to, typeFilter]);

  useEffect(() => {
    void load();
    return () => {
      ticketRef.current++;
    };
  }, [load, refreshVersion]);

  return (
    <Section
      title={`ประวัติรับเข้า–เบิกออก–ปรับยอด (${total.toLocaleString("th-TH")} รายการ)`}
      action={
        <button type="button" className="button secondary" disabled={loading} onClick={() => void load()}>
          โหลดประวัติใหม่
        </button>
      }
    >
      <QuickRangeBar
        preset={rangePreset}
        from={from}
        to={to}
        onChange={(next) => {
          setRangePreset(next.preset);
          setFrom(next.from);
          setTo(next.to);
          setPage(1);
        }}
      />
      <div className="stock-toolbar">
        <label className="search stock-search-box">
          <span aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </span>
          <input
            aria-label="ค้นหาประวัติรับเบิก"
            placeholder="ค้นหาชื่อสินค้า รหัส พนักงาน แผนก หรือเลขอ้างอิง…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
          />
        </label>

        <div className="stock-select-filters">
          <select
            aria-label="ขอบเขตประวัติ"
            value={scope}
            onChange={(event) => {
              setScope(event.target.value as "all" | "general" | "finished");
              setPage(1);
            }}
          >
            <option value="all">ทุกคลัง (ทั่วไป + กระเบื้อง)</option>
            <option value="general">เฉพาะคลังทั่วไป</option>
            <option value="finished">เฉพาะสต็อกกระเบื้อง</option>
          </select>

          <select
            aria-label="ประเภทเคลื่อนไหว"
            value={typeFilter}
            onChange={(event) => {
              setTypeFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="">ทุกประเภท</option>
            <option value="in">รับเข้า</option>
            <option value="out">เบิกออก</option>
            <option value="adjust">ปรับยอด</option>
            <option value="opening">ยอดยกมา (กระเบื้อง)</option>
          </select>

          {scope !== "finished" ? (
            <select
              aria-label="กรองหมวดหมู่"
              value={categoryId}
              onChange={(event) => {
                setCategoryId(event.target.value);
                setPage(1);
              }}
            >
              <option value="">ทุกหมวดหมู่</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>{cat.name}</option>
              ))}
            </select>
          ) : null}

          <label className="check-line stock-void-toggle">
            <input
              type="checkbox"
              checked={includeVoided}
              onChange={(event) => {
                setIncludeVoided(event.target.checked);
                setPage(1);
              }}
            />
            <span>รวมรายการที่ยกเลิก</span>
          </label>
        </div>
      </div>

      {error ? <InlineAlert tone="error" {...splitAlertCopy(error, "โหลดประวัติรับ–เบิกไม่สำเร็จ")} /> : null}
      {loading && items.length === 0 ? <p role="status">กำลังโหลดประวัติรับ–เบิก…</p> : null}

      {!loading && items.length === 0 ? (
        <p className="helper">ไม่พบประวัติการเคลื่อนไหวตามเงื่อนไขที่เลือก</p>
      ) : (
        <div className="table-wrap">
          <table className="stock-table">
            <thead>
              <tr>
                <th>วันเวลา</th>
                <th>ประเภท</th>
                <th>รายการ / หมวดหมู่</th>
                <th className="num-col">เปลี่ยนแปลง</th>
                <th className="num-col">คงเหลือหลังทำ</th>
                <th>ผู้ขอเบิก / แผนก</th>
                <th>อ้างอิง / หมายเหตุ</th>
                <th>ผู้บันทึก</th>
                {canManage ? <th>จัดการ</th> : null}
              </tr>
            </thead>
            <tbody>
              {items.map((row) => {
                const isPos = row.quantity_delta > 0;
                const badgeTone = row.voided_at
                  ? "inactive"
                  : row.movement_type === "in" || row.movement_type === "opening"
                    ? "ok"
                    : row.movement_type === "out"
                      ? "low"
                      : "warn";
                return (
                  <tr key={`${row.scope}:${row.id}`} className={row.voided_at ? "stock-row-voided" : undefined}>
                    <td className="whitespace-nowrap">{formatStockTime(row.occurred_at)}</td>
                    <td>
                      <span className={`stock-pill ${badgeTone}`}>
                        <i aria-hidden="true" />
                        {row.voided_at ? "ยกเลิกแล้ว" : MOVE_TYPE_LABELS[row.movement_type]}
                      </span>
                    </td>
                    <td>
                      <strong>{row.title}</strong>
                      <span className="subtext">
                        {row.code} · {row.category_name}
                        {row.subtitle ? ` · ${row.subtitle}` : ""}
                      </span>
                    </td>
                    <td className="num-col">
                      <strong className={isPos ? "stock-delta-pos" : "stock-delta-neg"}>
                        {isPos ? "+" : ""}
                        {formatStockQty(row.quantity_delta)} {row.unit}
                      </strong>
                    </td>
                    <td className="num-col">
                      {row.balance_after !== null ? `${formatStockQty(row.balance_after)} ${row.unit}` : "—"}
                    </td>
                    <td>
                      {row.employee_name ?? "—"}
                      {row.department ? <span className="subtext">{row.department}</span> : null}
                    </td>
                    <td>
                      {row.reference || row.note || "—"}
                      {row.reference && row.note ? <span className="subtext">{row.note}</span> : null}
                      {row.voided_at && row.void_reason ? (
                        <span className="subtext stock-void-note">
                          ยกเลิกโดย {row.voided_by_username}: {row.void_reason}
                        </span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap">{row.recorded_by_username}</td>
                    {canManage ? (
                      <td>
                        {!row.voided_at ? (
                          <button type="button" className="button danger-soft" onClick={() => onVoid(row)}>
                            ยกเลิก
                          </button>
                        ) : (
                          <span className="helper">—</span>
                        )}
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <PaginationBar
        page={page}
        pageSize={pageSize}
        total={total}
        pageSizeOptions={[25, 50, 100]}
        loading={loading}
        onPageChange={setPage}
        onPageSizeChange={(next) => {
          setPageSize(next);
          setPage(1);
        }}
      />
    </Section>
  );
}
