"use client";

import { useEffect, useMemo, useState } from "react";
import { paginateSlice } from "../../lib/pagination";
import {
  filterStockItems,
  formatStockQty,
  itemStockStatus,
  stockItemImageUrl,
  type StockCategory,
  type StockItem,
} from "../../lib/stock";
import { Section } from "../pressing/shared";
import { PaginationBar } from "../ui/pagination";
import { usePersistedPageSize, usePersistedScopeState } from "../../lib/workspace-state";
import type { ImagePreviewTarget } from "./modals";

const STATUS_LABELS = {
  ok: "ปกติ",
  low: "ใกล้หมด",
  out: "หมดสต็อก",
  inactive: "ปิดใช้งาน",
} as const;

export default function GeneralStockTab({
  category,
  items,
  canManage,
  onAddItem,
  onEditItem,
  onMoveItem,
  onPreviewImage,
}: {
  category: StockCategory;
  items: readonly StockItem[];
  canManage: boolean;
  onAddItem: () => void;
  onEditItem: (item: StockItem) => void;
  onMoveItem: (item: StockItem, mode: "in" | "out" | "adjust") => void;
  onPreviewImage: (target: ImagePreviewTarget) => void;
}) {
  const { state: genState, setState: setGenState } = usePersistedScopeState<{
    query: string;
    statusFilter: "all" | "low" | "out" | "inactive";
    page: number;
  }>(`stock.general.${category.id}`, {
    query: "",
    statusFilter: "all",
    page: 1,
  });
  const { query, statusFilter, page } = genState;
  const setQuery = (next: string) => setGenState((prev) => ({ ...prev, query: next, page: 1 }));
  const setStatusFilter = (next: "all" | "low" | "out" | "inactive") =>
    setGenState((prev) => ({ ...prev, statusFilter: next, page: 1 }));
  const setPage = (next: number) => setGenState((prev) => ({ ...prev, page: next }));
  const [pageSize, setPageSize] = usePersistedPageSize("stock.general", 25, [25, 50, 100]);

  const filtered = useMemo(
    () => filterStockItems(items, { categoryId: category.id, query, status: statusFilter }),
    [category.id, items, query, statusFilter],
  );

  const paged = useMemo(() => paginateSlice(filtered, page, pageSize), [filtered, page, pageSize]);

  const counts = useMemo(() => {
    let active = 0;
    let low = 0;
    let out = 0;
    let inactive = 0;
    for (const item of items) {
      if (item.category_id !== category.id) continue;
      const st = itemStockStatus(item);
      if (st === "inactive") inactive++;
      else {
        active++;
        if (st === "low") low++;
        if (st === "out") out++;
      }
    }
    return { active, low, out, inactive };
  }, [category.id, items]);

  return (
    <Section
      title={`${category.name} (${counts.active} รายการ)`}
      action={
        canManage ? (
          <button type="button" className="button primary" onClick={onAddItem}>
            + เพิ่มรายการใหม่
          </button>
        ) : undefined
      }
    >
      <div className="stock-toolbar">
        <label className="search stock-search-box">
          <span aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </span>
          <input
            aria-label={`ค้นหาใน${category.name}`}
            placeholder="ค้นหาชื่อสินค้า รหัส แท็ก หรือจุดเก็บ…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        <div className="stock-filter-pills" role="group" aria-label="กรองสถานะสินค้า">
          {(
            [
              ["all", `ทั้งหมด (${counts.active})`],
              ["low", `ใกล้หมด (${counts.low})`],
              ["out", `หมดสต็อก (${counts.out})`],
              ["inactive", `ปิดใช้งาน (${counts.inactive})`],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`button ${statusFilter === value ? "tab-selected" : "secondary"}`}
              aria-pressed={statusFilter === value}
              onClick={() => setStatusFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="helper">
          {query || statusFilter !== "all"
            ? "ไม่พบรายการสินค้าตามเงื่อนไขที่ค้นหา"
            : `ยังไม่มีรายการสินค้าในหมวด ${category.name}`}
        </p>
      ) : (
        <div className="table-wrap">
          <table className="stock-table">
            <thead>
              <tr>
                <th className="stock-thumb-col">รูป</th>
                <th>สินค้า / รหัส / จุดเก็บ</th>
                <th>สถานะ</th>
                <th className="num-col">คงเหลือ</th>
                <th className="num-col">แจ้งเตือนขั้นต่ำ</th>
                {canManage ? <th>ทำรายการ</th> : null}
              </tr>
            </thead>
            <tbody>
              {paged.items.map((item) => {
                const status = itemStockStatus(item);
                return (
                  <tr key={item.id} className={!item.active ? "stock-row-muted" : undefined}>
                    <td className="stock-thumb-col">
                      {item.has_image ? (
                        <button
                          type="button"
                          className="stock-thumb-btn"
                          aria-label={`ขยายภาพ ${item.name}`}
                          onClick={() =>
                            onPreviewImage({
                              src: stockItemImageUrl(item),
                              title: item.name,
                              subtitle: `${item.code} · ${category.name}${item.location ? ` · ${item.location}` : ""}`,
                            })
                          }
                        >
                          <img src={stockItemImageUrl(item)} alt={item.name} loading="lazy" decoding="async" />
                        </button>
                      ) : (
                        <span className="stock-thumb-placeholder" aria-hidden="true">
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                            <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                            <path d="m3.3 7 8.7 5 8.7-5" />
                            <path d="M12 22V12" />
                          </svg>
                        </span>
                      )}
                    </td>
                    <td>
                      <strong>{item.name}</strong>
                      <span className="subtext">
                        {item.code}
                        {item.location ? ` · ${item.location}` : ""}
                        {item.tags ? ` · ${item.tags}` : ""}
                      </span>
                    </td>
                    <td>
                      <span className={`stock-pill ${status}`}>
                        <i aria-hidden="true" />
                        {STATUS_LABELS[status]}
                      </span>
                    </td>
                    <td className="num-col">
                      <strong>{formatStockQty(item.quantity)}</strong> {item.unit}
                    </td>
                    <td className="num-col">
                      {item.min_quantity > 0 ? `${formatStockQty(item.min_quantity)} ${item.unit}` : "—"}
                    </td>
                    {canManage ? (
                      <td>
                        <div className="stock-row-actions">
                          {item.active ? (
                            <>
                              <button type="button" className="button primary" onClick={() => onMoveItem(item, "in")}>
                                + รับเข้า
                              </button>
                              <button
                                type="button"
                                className="button secondary"
                                disabled={item.quantity <= 0}
                                onClick={() => onMoveItem(item, "out")}
                              >
                                − เบิกออก
                              </button>
                              <button type="button" className="button warning" onClick={() => onMoveItem(item, "adjust")}>
                                ปรับยอด
                              </button>
                            </>
                          ) : null}
                          <button type="button" className="button secondary" onClick={() => onEditItem(item)}>
                            แก้ไข
                          </button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {filtered.length > 0 ? (
        <PaginationBar
          page={paged.page}
          pageSize={pageSize}
          total={paged.total}
          pageSizeOptions={[25, 50, 100]}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
        />
      ) : null}
    </Section>
  );
}
