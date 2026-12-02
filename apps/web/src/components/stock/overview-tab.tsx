"use client";

import { useMemo } from "react";
import {
  buildAlertItems,
  buildCategoryMap,
  formatStockQty,
  itemStockStatus,
  stockItemImageUrl,
  type FinishedBalance,
  type PressingSummaryPayload,
  type StockCategory,
  type StockItem,
  type StockTab,
} from "../../lib/stock";
import { Section } from "../pressing/shared";
import type { ImagePreviewTarget } from "./modals";

export interface RawClayOverviewSummary {
  totalKg: number;
  pileCount: number;
  supplierCount: number;
}

export default function OverviewTab({
  categories,
  items,
  finishedBalances,
  pressingSummary,
  rawClaySummary,
  canManage,
  onSelectTab,
  onQuickIn,
  onPreviewImage,
}: {
  categories: readonly StockCategory[];
  items: readonly StockItem[];
  finishedBalances: readonly FinishedBalance[];
  pressingSummary?: PressingSummaryPayload;
  rawClaySummary?: RawClayOverviewSummary | null;
  canManage: boolean;
  onSelectTab: (tab: StockTab) => void;
  onQuickIn: (item: StockItem) => void;
  onPreviewImage: (target: ImagePreviewTarget) => void;
}) {
  const categoryMap = useMemo(() => buildCategoryMap(categories), [categories]);
  const alertItems = useMemo(() => buildAlertItems(items), [items]);
  const activeCategories = useMemo(
    () => categories.filter((c) => c.active).toSorted((a, b) => a.sort_order - b.sort_order || a.id - b.id),
    [categories],
  );

  const categoryStats = useMemo(() => {
    const map = new Map<number, { active: number; low: number; out: number }>();
    for (const item of items) {
      if (!item.active) continue;
      const entry = map.get(item.category_id) ?? { active: 0, low: 0, out: 0 };
      entry.active++;
      const status = itemStockStatus(item);
      if (status === "out") entry.out++;
      else if (status === "low") entry.low++;
      map.set(item.category_id, entry);
    }
    return map;
  }, [items]);

  const finishedTotalPieces = useMemo(
    () => finishedBalances.reduce((sum, row) => sum + row.pieces, 0),
    [finishedBalances],
  );

  return (
    <div className="pressing-stack">
      <Section title="สรุปสต็อกแยกตามหมวดหมู่">
        <div className="stock-overview-grid">
          <button type="button" className="stock-summary-card" onClick={() => onSelectTab("finished")}>
            <div className="stock-summary-card-head">
              <span className="stock-summary-badge info">สต็อกผลิต</span>
              <strong>สต็อกกระเบื้อง (สินค้าสำเร็จ)</strong>
            </div>
            <div className="stock-summary-metric">
              <span>{formatStockQty(finishedTotalPieces)}</span>
              <small>แผ่น</small>
            </div>
            <p className="stock-summary-sub">{finishedBalances.length} รายการคงเหลือ (รับจาก QC + ยอดยกมา)</p>
          </button>

          {activeCategories.map((cat) => {
            const stat = categoryStats.get(cat.id) ?? { active: 0, low: 0, out: 0 };
            return (
              <button
                key={cat.id}
                type="button"
                className="stock-summary-card"
                onClick={() => onSelectTab(`category:${cat.id}`)}
              >
                <div className="stock-summary-card-head">
                  <span className="stock-summary-badge neutral">{cat.code}</span>
                  <strong>{cat.name}</strong>
                </div>
                <div className="stock-summary-metric">
                  <span>{stat.active}</span>
                  <small>รายการ</small>
                </div>
                <div className="stock-summary-flags">
                  {stat.out > 0 ? <span className="stock-pill out"><i aria-hidden="true" />หมด {stat.out}</span> : null}
                  {stat.low > 0 ? <span className="stock-pill low"><i aria-hidden="true" />ใกล้หมด {stat.low}</span> : null}
                  {stat.out === 0 && stat.low === 0 ? (
                    <span className="stock-summary-sub">{cat.description || "สถานะปกติทุกรายการ"}</span>
                  ) : null}
                </div>
              </button>
            );
          })}

          {pressingSummary ? (
            <button type="button" className="stock-summary-card readonly-source" onClick={() => onSelectTab("pressed")}>
              <div className="stock-summary-card-head">
                <span className="stock-summary-badge clay">อ่านอย่างเดียว · งานปั๊ม</span>
                <strong>สต็อกดินปั๊ม</strong>
              </div>
              <div className="stock-summary-metric">
                <span>{formatStockQty(pressingSummary.total_pieces)}</span>
                <small>แผ่น</small>
              </div>
              <p className="stock-summary-sub">
                พร้อมเบิก {formatStockQty(pressingSummary.ready_pieces)} · กำลังพัก {formatStockQty(pressingSummary.resting_pieces)} ({pressingSummary.source_count} กอง)
              </p>
            </button>
          ) : null}

          {rawClaySummary ? (
            <article className="stock-summary-card readonly-source is-static" aria-label="สรุปวัตถุดิบดินแบบอ่านอย่างเดียว">
              <div className="stock-summary-card-head">
                <span className="stock-summary-badge clay">อ่านอย่างเดียว · รับดินและวัตถุดิบ</span>
                <strong>วัตถุดิบดิน</strong>
              </div>
              <div className="stock-summary-metric">
                <span>{rawClaySummary.totalKg.toLocaleString("th-TH", { maximumFractionDigits: 3 })}</span>
                <small>กก.</small>
              </div>
              <p className="stock-summary-sub">
                {(rawClaySummary.totalKg / 1000).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 3 })} ตัน · {rawClaySummary.pileCount} กอง ({rawClaySummary.supplierCount} ผู้ขาย)
              </p>
            </article>
          ) : null}
        </div>
      </Section>

      <Section title={`รายการแจ้งเตือนหมดสต็อกและใกล้หมด (${alertItems.length})`}>
        {alertItems.length === 0 ? (
          <p className="helper">ขณะนี้ไม่มีรายการคลังทั่วไปที่หมดสต็อกหรือใกล้หมด</p>
        ) : (
          <div className="table-wrap">
            <table className="stock-table">
              <thead>
                <tr>
                  <th className="stock-thumb-col">รูป</th>
                  <th>สินค้า / รหัส</th>
                  <th>หมวดหมู่</th>
                  <th>สถานะ</th>
                  <th className="num-col">คงเหลือ</th>
                  <th className="num-col">จุดแจ้งเตือน</th>
                  {canManage ? <th>จัดการด่วน</th> : null}
                </tr>
              </thead>
              <tbody>
                {alertItems.map((item) => {
                  const status = itemStockStatus(item);
                  const category = categoryMap.get(item.category_id);
                  return (
                    <tr key={item.id}>
                      <td className="stock-thumb-col">
                        {item.has_image ? (
                          <button
                            type="button"
                            className="stock-thumb-btn"
                            aria-label={`ดูภาพขยาย ${item.name}`}
                            onClick={() =>
                              onPreviewImage({
                                src: stockItemImageUrl(item),
                                title: item.name,
                                subtitle: `${item.code}${category ? ` · ${category.name}` : ""}`,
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
                          {item.code}{item.location ? ` · ${item.location}` : ""}
                        </span>
                      </td>
                      <td>{category?.name ?? "—"}</td>
                      <td>
                        <span className={`stock-pill ${status}`}>
                          <i aria-hidden="true" />
                          {status === "out" ? "หมดสต็อก" : "ใกล้หมด"}
                        </span>
                      </td>
                      <td className="num-col">
                        <strong>{formatStockQty(item.quantity)}</strong> {item.unit}
                      </td>
                      <td className="num-col">
                        {formatStockQty(item.min_quantity)} {item.unit}
                      </td>
                      {canManage ? (
                        <td>
                          <button type="button" className="button primary" onClick={() => onQuickIn(item)}>
                            + รับเข้า
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
