"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { splitAlertCopy } from "../../lib/alerts";
import { paginateSlice } from "../../lib/pagination";
import { count, timestamp } from "../../lib/pressing";
import {
  colorSwatchImageUrl,
  finishedSkuKey,
  formatStockQty,
  formatStockTime,
  STOCK_CLAY_OPTIONS,
  type ColorChartOption,
  type FinishedBalance,
  type FinishedMovement,
  type FinishedReceipt,
  type StockState,
  type TileProductOption,
  type TileTypeOption,
} from "../../lib/stock";
import type { Api } from "../../lib/types";
import { InlineAlert } from "../alert/inline-alert";
import { Section } from "../pressing/shared";
import { PaginationBar } from "../ui/pagination";
import { usePersistedPageSize, usePersistedScopeState } from "../../lib/workspace-state";
import type { ImagePreviewTarget } from "./modals";

function tileDisplayName(
  item: {
    product_name?: string | null;
    product_code?: string | null;
    type_id: number;
    type_width?: number | null;
    type_length?: number | null;
    type_name?: string | null;
    clay: string;
    production_clay_color?: string | null;
  },
  typesMap: Map<number, TileTypeOption>,
): string {
  const type = typesMap.get(item.type_id);
  const w = item.type_width ?? type?.width;
  const l = item.type_length ?? type?.length;
  const tName = item.type_name ?? type?.name;
  const sizeLabel = [w && l ? `${w}×${l}` : null, tName].filter(Boolean).join(" ").trim();
  const base = item.product_name
    ? `${item.product_code ? `${item.product_code} · ` : ""}${item.product_name}`
    : sizeLabel || `ประเภท #${item.type_id}`;
  return [
    base,
    `ดิน${item.clay}`,
    item.production_clay_color ? `สีเนื้อดิน ${item.production_clay_color}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

const FINISHED_MOVE_LABELS = {
  opening: "ยอดยกมา",
  out: "เบิกออก",
  adjust: "ปรับยอด",
} as const;

export default function FinishedStock({
  api,
  state,
  canManage,
  onOpenMove,
  onOpenVoid,
  onPreviewImage,
}: {
  api: Api;
  state?: StockState;
  canManage: boolean;
  onOpenMove?: (mode: "opening" | "out" | "adjust", balance?: FinishedBalance) => void;
  onOpenVoid?: (movement: FinishedMovement) => void;
  onPreviewImage?: (target: ImagePreviewTarget) => void;
}) {
  const [standalone, setStandalone] = useState<StockState | null>(null);
  const [error, setError] = useState("");
  const latest = useRef(0);

  const { state: finState, setState: setFinState } = usePersistedScopeState<{
    query: string;
    clayFilter: string;
    colorFilter: string;
    gradeFilter: string;
    historyTab: "movements" | "receipts";
    balPage: number;
    movePage: number;
    receiptPage: number;
  }>("stock.finished", {
    query: "",
    clayFilter: "",
    colorFilter: "",
    gradeFilter: "",
    historyTab: "movements",
    balPage: 1,
    movePage: 1,
    receiptPage: 1,
  });
  const { query, clayFilter, colorFilter, gradeFilter, historyTab, balPage, movePage, receiptPage } = finState;
  const setQuery = (next: string) => setFinState((prev) => ({ ...prev, query: next, balPage: 1 }));
  const setClayFilter = (next: string) => setFinState((prev) => ({ ...prev, clayFilter: next, balPage: 1 }));
  const setColorFilter = (next: string) => setFinState((prev) => ({ ...prev, colorFilter: next, balPage: 1 }));
  const setGradeFilter = (next: string) => setFinState((prev) => ({ ...prev, gradeFilter: next, balPage: 1 }));
  const setHistoryTab = (next: "movements" | "receipts") => setFinState((prev) => ({ ...prev, historyTab: next }));
  const setBalPage = (next: number) => setFinState((prev) => ({ ...prev, balPage: next }));
  const setMovePage = (next: number) => setFinState((prev) => ({ ...prev, movePage: next }));
  const setReceiptPage = (next: number) => setFinState((prev) => ({ ...prev, receiptPage: next }));
  const [balPageSize, setBalPageSize] = usePersistedPageSize("stock.finished.bal", 25, [25, 50, 100]);
  const [movePageSize, setMovePageSize] = usePersistedPageSize("stock.finished.moves", 50, [25, 50, 100]);
  const [receiptPageSize, setReceiptPageSize] = usePersistedPageSize("stock.finished.receipts", 50, [25, 50, 100]);

  const refreshStandalone = useCallback(async () => {
    const version = ++latest.current;
    setError("");
    try {
      const next = await api<StockState>("/stock/state");
      if (version === latest.current) setStandalone(next);
    } catch (cause) {
      if (version === latest.current) {
        setError(cause instanceof Error ? cause.message : "โหลดสต็อกกระเบื้องไม่สำเร็จ");
      }
    }
  }, [api]);

  useEffect(() => {
    if (state) return;
    void refreshStandalone();
    return () => {
      latest.current++;
    };
  }, [refreshStandalone, state]);

  const activeState = state ?? standalone;
  const typesMap = useMemo(
    () => new Map((activeState?.tile_types ?? []).map((t) => [t.id, t])),
    [activeState?.tile_types],
  );

  const balances = activeState?.finished_balances ?? [];
  const receipts = activeState?.finished_receipts ?? [];
  const movements = activeState?.finished_movements ?? [];

  const colorNames = useMemo(() => {
    const set = new Set<string>();
    for (const row of balances) set.add(row.color_name ?? "บรีส");
    return [...set].toSorted((a, b) => a.localeCompare(b, "th"));
  }, [balances]);

  const grades = useMemo(() => {
    const set = new Set<string>();
    for (const row of balances) set.add(row.grade ?? "ไม่ระบุ");
    return [...set].toSorted((a, b) => a.localeCompare(b, "th"));
  }, [balances]);

  const filteredBalances = useMemo(() => {
    const q = query.trim().toLowerCase();
    return balances.filter((row) => {
      if (clayFilter && row.clay !== clayFilter) return false;
      const colorLabel = row.color_name ?? "บรีส";
      if (colorFilter && colorLabel !== colorFilter) return false;
      const gradeLabel = row.grade ?? "ไม่ระบุ";
      if (gradeFilter && gradeLabel !== gradeFilter) return false;
      if (q) {
        const text = `${tileDisplayName(row, typesMap)} ${colorLabel} ${gradeLabel}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [balances, clayFilter, colorFilter, gradeFilter, query, typesMap]);

  const totalFilteredPieces = useMemo(
    () => filteredBalances.reduce((sum, row) => sum + row.pieces, 0),
    [filteredBalances],
  );

  useEffect(() => {
    setBalPage(1);
  }, [query, clayFilter, colorFilter, gradeFilter]);

  const pagedBalances = useMemo(
    () => paginateSlice(filteredBalances, balPage, balPageSize),
    [filteredBalances, balPage, balPageSize],
  );
  const pagedMovements = useMemo(
    () => paginateSlice(movements, movePage, movePageSize),
    [movements, movePage, movePageSize],
  );
  const pagedReceipts = useMemo(
    () => paginateSlice(receipts, receiptPage, receiptPageSize),
    [receipts, receiptPage, receiptPageSize],
  );

  if (error) {
    return <InlineAlert tone="error" {...splitAlertCopy(error, "โหลดสต็อกกระเบื้องไม่สำเร็จ")} />;
  }
  if (!activeState) {
    return <p role="status">กำลังโหลดสต็อกกระเบื้อง…</p>;
  }

  return (
    <div className="pressing-stack">
      <InlineAlert
        tone="info"
        title="ยอดคงเหลือสุทธิ = รับเข้าจาก QC + ยอดยกมา/ปรับยอด − ยอดเบิกออก"
        detail="รายการรับเข้าจากการผลิตส่งตรงจากเมนู ตรวจสอบคุณภาพ(QC) → จัดสรรออเดอร์ / รับสต็อก และสามารถเบิกจ่าย ปรับยอด หรือตั้งยอดยกมาได้ที่หน้านี้"
      />

      <Section
        title={`สต็อกกระเบื้องคงเหลือ (${filteredBalances.length} รายการ · ${formatStockQty(totalFilteredPieces)} แผ่น)`}
        action={
          canManage && onOpenMove ? (
            <button type="button" className="button primary" onClick={() => onOpenMove("opening")}>
              + ตั้งยอดยกมา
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
              aria-label="ค้นหาสต็อกกระเบื้อง"
              placeholder="ค้นหารหัสแบบ ขนาด ประเภทดิน หรือชื่อสี…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>

          <div className="stock-select-filters">
            <select aria-label="กรองประเภทดิน" value={clayFilter} onChange={(event) => setClayFilter(event.target.value)}>
              <option value="">ดินทั้งหมด</option>
              {STOCK_CLAY_OPTIONS.map((clay) => (
                <option key={clay} value={clay}>ดิน{clay}</option>
              ))}
            </select>
            <select aria-label="กรองสีเคลือบ" value={colorFilter} onChange={(event) => setColorFilter(event.target.value)}>
              <option value="">สีทั้งหมด</option>
              {colorNames.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
            <select aria-label="กรองเกรด" value={gradeFilter} onChange={(event) => setGradeFilter(event.target.value)}>
              <option value="">เกรดทั้งหมด</option>
              {grades.map((grade) => (
                <option key={grade} value={grade}>เกรด {grade}</option>
              ))}
            </select>
          </div>
        </div>

        {filteredBalances.length === 0 ? (
          <p className="helper">
            {balances.length === 0 ? "ยังไม่มียอดสต็อกกระเบื้องคงเหลือ" : "ไม่พบรายการกระเบื้องตามตัวกรอง"}
          </p>
        ) : (
          <div className="table-wrap">
            <table className="stock-table">
              <thead>
                <tr>
                  <th className="stock-thumb-col">สี</th>
                  <th>แบบกระเบื้อง / ดิน / สี</th>
                  <th>เกรด</th>
                  <th className="num-col">คงเหลือ (แผ่น)</th>
                  <th className="num-col">พื้นที่โดยประมาณ (ตร.ม.)</th>
                  {canManage && onOpenMove ? <th>ทำรายการ</th> : null}
                </tr>
              </thead>
              <tbody>
                {pagedBalances.items.map((item) => {
                  const key = finishedSkuKey(item);
                  const title = tileDisplayName(item, typesMap);
                  const sqm = item.pieces_per_sqm && item.pieces_per_sqm > 0
                    ? item.pieces / item.pieces_per_sqm
                    : null;
                  const swatchSrc = item.has_color_image && item.color_id
                    ? colorSwatchImageUrl(item.color_id, item.color_image_etag)
                    : null;
                  return (
                    <tr key={key}>
                      <td className="stock-thumb-col">
                        {swatchSrc ? (
                          <button
                            type="button"
                            className="stock-thumb-btn swatch"
                            aria-label={`ดูภาพสี ${item.color_name ?? ""}`}
                            onClick={() =>
                              onPreviewImage?.({
                                src: swatchSrc,
                                title: item.color_name ?? "ภาพตัวอย่างสี",
                                subtitle: title,
                              })
                            }
                          >
                            <img src={swatchSrc} alt={item.color_name ?? "สีกระเบื้อง"} loading="lazy" decoding="async" />
                          </button>
                        ) : (
                          <span className="stock-thumb-placeholder" aria-hidden="true">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                              <rect x="3" y="3" width="8" height="8" rx="1.5" />
                              <rect x="13" y="3" width="8" height="8" rx="1.5" />
                              <rect x="3" y="13" width="8" height="8" rx="1.5" />
                              <rect x="13" y="13" width="8" height="8" rx="1.5" />
                            </svg>
                          </span>
                        )}
                      </td>
                      <td>
                        <strong>{title}</strong>
                        <span className="subtext">{item.color_name ?? "บรีส (ไม่เคลือบสี)"}</span>
                      </td>
                      <td>
                        <span className="stock-pill ok">
                          <i aria-hidden="true" />
                          {item.grade ?? "ข้อมูลเดิม"}
                        </span>
                      </td>
                      <td className="num-col">
                        <strong>{formatStockQty(item.pieces)}</strong>
                      </td>
                      <td className="num-col">
                        {sqm !== null ? sqm.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—"}
                      </td>
                      {canManage && onOpenMove ? (
                        <td>
                          <div className="stock-row-actions">
                            <button type="button" className="button secondary" onClick={() => onOpenMove("out", item)}>
                              − เบิกออก
                            </button>
                            <button type="button" className="button warning" onClick={() => onOpenMove("adjust", item)}>
                              ปรับยอด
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
        {filteredBalances.length > 0 ? (
          <PaginationBar
            page={pagedBalances.page}
            pageSize={balPageSize}
            total={pagedBalances.total}
            pageSizeOptions={[25, 50, 100]}
            onPageChange={setBalPage}
            onPageSizeChange={(next) => {
              setBalPageSize(next);
              setBalPage(1);
            }}
          />
        ) : null}
      </Section>

      <Section
        title="ประวัติสต็อกกระเบื้อง"
        action={
          <div className="stock-filter-pills" role="tablist" aria-label="ประเภทประวัติสต็อกกระเบื้อง">
            <button
              type="button"
              role="tab"
              aria-selected={historyTab === "movements"}
              className={`button ${historyTab === "movements" ? "tab-selected" : "secondary"}`}
              onClick={() => setHistoryTab("movements")}
            >
              เบิก / ปรับยอด / ยกมา ({movements.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={historyTab === "receipts"}
              className={`button ${historyTab === "receipts" ? "tab-selected" : "secondary"}`}
              onClick={() => setHistoryTab("receipts")}
            >
              รับเข้าจาก QC ({receipts.length})
            </button>
          </div>
        }
      >
        {historyTab === "movements" ? (
          movements.length === 0 ? (
            <p className="helper">ยังไม่มีรายการเบิกออก ปรับยอด หรือตั้งยอดยกมาของสต็อกกระเบื้อง</p>
          ) : (
            <div className="table-wrap">
              <table className="stock-table">
                <thead>
                  <tr>
                    <th>วันเวลา</th>
                    <th>ประเภท</th>
                    <th>รายการกระเบื้อง</th>
                    <th className="num-col">จำนวน (แผ่น)</th>
                    <th>ผู้ขอเบิก / แผนก</th>
                    <th>อ้างอิง / หมายเหตุ</th>
                    <th>ผู้บันทึก</th>
                    {canManage && onOpenVoid ? <th>ยกเลิก</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {pagedMovements.items.map((move) => (
                    <tr key={move.id} className={move.voided_at ? "stock-row-voided" : undefined}>
                      <td className="whitespace-nowrap">{formatStockTime(move.occurred_at)}</td>
                      <td>
                        <span className={`stock-pill ${move.voided_at ? "inactive" : move.movement_type === "out" ? "low" : move.movement_type === "adjust" ? "warn" : "ok"}`}>
                          <i aria-hidden="true" />
                          {move.voided_at ? "ยกเลิกแล้ว" : FINISHED_MOVE_LABELS[move.movement_type]}
                        </span>
                      </td>
                      <td>
                        <strong>{tileDisplayName(move, typesMap)}</strong>
                        <span className="subtext">
                          {move.color_name ?? "บรีส"} · เกรด {move.grade ?? "ไม่ระบุ"}
                        </span>
                      </td>
                      <td className="num-col">
                        <strong className={move.pieces_delta > 0 ? "stock-delta-pos" : "stock-delta-neg"}>
                          {move.pieces_delta > 0 ? "+" : ""}
                          {formatStockQty(move.pieces_delta)}
                        </strong>
                      </td>
                      <td>
                        {move.employee_name ?? "—"}
                        {move.department ? <span className="subtext">{move.department}</span> : null}
                      </td>
                      <td>
                        {move.reference || move.note || "—"}
                        {move.reference && move.note ? <span className="subtext">{move.note}</span> : null}
                        {move.voided_at && move.void_reason ? (
                          <span className="subtext stock-void-note">
                            ยกเลิกโดย {move.voided_by_username}: {move.void_reason}
                          </span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap">{move.recorded_by_username}</td>
                      {canManage && onOpenVoid ? (
                        <td>
                          {!move.voided_at ? (
                            move.linked_transfer_no ? (
                              <span className="subtext">ผูกใบโอน {move.linked_transfer_no}</span>
                            ) : (
                              <button type="button" className="button danger-soft" onClick={() => onOpenVoid(move)}>
                                ยกเลิก
                              </button>
                            )
                          ) : (
                            <span className="helper">—</span>
                          )}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : receipts.length === 0 ? (
          <p className="helper">ยังไม่มีรายการรับเข้าจาก QC</p>
        ) : (
          <div className="table-wrap">
            <table className="stock-table">
              <thead>
                <tr>
                  <th>วันเวลา</th>
                  <th>ที่มา</th>
                  <th>รายการกระเบื้อง</th>
                  <th>เกรด</th>
                  <th className="num-col">รับเข้า (แผ่น)</th>
                  <th>ผู้บันทึก</th>
                </tr>
              </thead>
              <tbody>
                {pagedReceipts.items.map((item) => (
                  <tr key={item.id} className={item.voided_at ? "stock-row-voided" : undefined}>
                    <td className="whitespace-nowrap">{timestamp(item.recorded_at)}</td>
                    <td>
                      <span className={`stock-pill ${item.voided_at ? "inactive" : "ok"}`}>
                        <i aria-hidden="true" />
                        {item.voided_at ? "ย้อนแล้ว" : item.workflow ? `QC #${item.qc_id}` : `รับเข้า #${Math.abs(item.id)}`}
                      </span>
                    </td>
                    <td>
                      <strong>{tileDisplayName(item, typesMap)}</strong>
                      <span className="subtext">{item.color_name ?? "บรีส"}</span>
                    </td>
                    <td>{item.grade ?? "ข้อมูลเดิม"}</td>
                    <td className="num-col">
                      <strong className="stock-delta-pos">+{count(item.pieces)}</strong>
                    </td>
                    <td className="whitespace-nowrap">{item.recorded_by_username}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {historyTab === "movements" && movements.length > 0 ? (
          <PaginationBar
            page={pagedMovements.page}
            pageSize={movePageSize}
            total={pagedMovements.total}
            pageSizeOptions={[25, 50, 100]}
            onPageChange={setMovePage}
            onPageSizeChange={(next) => {
              setMovePageSize(next);
              setMovePage(1);
            }}
          />
        ) : historyTab === "receipts" && receipts.length > 0 ? (
          <PaginationBar
            page={pagedReceipts.page}
            pageSize={receiptPageSize}
            total={pagedReceipts.total}
            pageSizeOptions={[25, 50, 100]}
            onPageChange={setReceiptPage}
            onPageSizeChange={(next) => {
              setReceiptPageSize(next);
              setReceiptPage(1);
            }}
          />
        ) : null}
      </Section>
    </div>
  );
}
