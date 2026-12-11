"use client";

import { memo, useDeferredValue, useEffect, useMemo, useState } from "react";
import { paginateSlice } from "../../lib/pagination";
import {
  formatDeltaBadge,
  formatExecutiveDateTime24h,
  formatKgWithTon,
  formatNumber,
  formatPiecesAndSqm,
  type ExecutiveOverviewResponse,
  type StageKey,
  type StageMetric,
} from "../../lib/executive";
import { PaginationBar } from "../ui/pagination";
import { usePersistedPageSize } from "../../lib/workspace-state";

interface StageMeta {
  key: StageKey;
  step: number;
  title: string;
  subtitle: string;
  receivedLabel: string;
  deductedLabel: string;
  transferredLabel: string;
  closingLabel: string;
}

const STAGE_META: StageMeta[] = [
  {
    key: "rawClay",
    step: 1,
    title: "วัตถุดิบดิน",
    subtitle: "กองดินก่อนโม่ (กก. / ตัน)",
    receivedLabel: "+ รับเข้า",
    deductedLabel: "± ปรับยอด",
    transferredLabel: "− เบิกเข้าโม่",
    closingLabel: "= คงเหลือ",
  },
  {
    key: "milling",
    step: 2,
    title: "งานโม่ดิน & ดินโม่แล้ว",
    subtitle: "รอโม่ → โม่เสร็จ (รวมกอง) → เบิกไปปั๊ม",
    receivedLabel: "+ รับเข้าโม่",
    deductedLabel: "± ส่วนต่าง / ปรับ",
    transferredLabel: "− เบิกไปปั๊ม",
    closingLabel: "= รอโม่ / พร้อมปั๊ม",
  },
  {
    key: "pressing",
    step: 3,
    title: "งานปั๊ม & สต็อกดินปั๊ม",
    subtitle: "แผ่นปั๊ม (พักรอ / พร้อมเบิก)",
    receivedLabel: "+ ปั๊มได้ / ยกยอด",
    deductedLabel: "± ปรับยอด",
    transferredLabel: "− เบิกชุบ / บรีส",
    closingLabel: "= คงเหลือ",
  },
  {
    key: "glazing",
    step: 4,
    title: "งานชุบเคลือบ",
    subtitle: "รับจากปั๊ม → ชุบ → รอเข้าเตา",
    receivedLabel: "+ รับเข้าชุบ",
    deductedLabel: "− เสียปั๊ม / ชุบ",
    transferredLabel: "− ส่งเข้าเตา",
    closingLabel: "= รอชุบ / รอเผา",
  },
  {
    key: "kiln",
    step: 5,
    title: "งานเตาเผา",
    subtitle: "เข้าเตา → กำลังเผา → ออกเตา",
    receivedLabel: "+ เข้าเตาเผา",
    deductedLabel: "− เสียบรีส (QC คัดรอบจริง)",
    transferredLabel: "− เอาออกจากเตา",
    closingLabel: "= กำลังเผาในเตา",
  },
  {
    key: "qc",
    step: 6,
    title: "ตรวจสอบคุณภาพ (QC)",
    subtitle: "ออกเตา → คัดเกรด → จัดสรร",
    receivedLabel: "+ ออกเตารอคัด",
    deductedLabel: "− เสีย / ส่งซ่อม",
    transferredLabel: "− ออเดอร์ / สต็อก",
    closingLabel: "= รอคัด / รอจัดสรร",
  },
  {
    key: "finishedStock",
    step: 7,
    title: "สต็อกสินค้าสำเร็จ",
    subtitle: "กระเบื้องพร้อมเบิกจ่าย",
    receivedLabel: "+ รับจาก QC / ยกมา",
    deductedLabel: "± ปรับยอด",
    transferredLabel: "− เบิกจ่ายออก",
    closingLabel: "= คงเหลือพร้อมขาย",
  },
  {
    key: "shipping",
    step: 8,
    title: "งานจัดส่ง",
    subtitle: "ใบโอนจัดส่ง → ยอดส่งออกจริง",
    receivedLabel: "+ พร้อมส่งรับเข้า",
    deductedLabel: "—",
    transferredLabel: "− จัดส่งออกจริง",
    closingLabel: "= รอจัดส่งคงค้าง",
  },
];

function formatStageValue(
  stage: StageMetric,
  field: "opening" | "received" | "deducted" | "transferred" | "closing" | "liveBalance",
  absolute = false,
): { primary: string; secondary: string | null } {
  const raw = stage[field];
  const val = absolute ? Math.abs(raw) : raw;
  const rawSqm = stage.sqm ? stage.sqm[field] : null;
  const sqm = rawSqm !== null && absolute ? Math.abs(rawSqm) : rawSqm;
  if (stage.unit === "kg") return formatKgWithTon(val);
  return formatPiecesAndSqm(val, sqm);
}

function formatSignedFlow(
  stage: StageMetric,
  field: "received" | "deducted" | "transferred",
): { primary: string; secondary: string | null } {
  const raw = stage[field];
  if (raw === 0) {
    if (field === "deducted") return { primary: "0", secondary: null };
    const zero = formatStageValue(stage, field, true);
    return { primary: zero.primary, secondary: null };
  }
  const abs = formatStageValue(stage, field, true);
  if (field === "received") {
    return { primary: `${raw > 0 ? "+" : "−"}${abs.primary}`, secondary: abs.secondary };
  }
  // deducted & transferred: positive value subtracts from balance, negative value adds back (upward adjust / net reversal)
  return { primary: `${raw > 0 ? "−" : "+"}${abs.primary}`, secondary: abs.secondary };
}

function DeltaPill({ deltaPct }: { deltaPct: number | null }) {
  const badge = formatDeltaBadge(deltaPct);
  return (
    <span className={`exec-delta ${badge.direction}`}>
      {badge.direction === "up" ? (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
          <polyline points="18 15 12 9 6 15" />
        </svg>
      ) : badge.direction === "down" ? (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      ) : null}
      <span>{badge.label}</span>
    </span>
  );
}

function StageDrilldownContent({
  stageKey,
  data,
  query,
}: {
  stageKey: StageKey;
  data: ExecutiveOverviewResponse;
  query: string;
}) {
  const [page, setPage] = useState(1);
  const [millingSubTab, setMillingSubTab] = useState<"piles" | "batches">("batches");
  const [pageSize, setPageSize] = usePersistedPageSize("executive.drilldown", 25, [25, 50, 100]);
  const q = query.trim().toLowerCase();

  useEffect(() => {
    setPage(1);
  }, [stageKey, q, millingSubTab]);

  if (stageKey === "rawClay") {
    const rows = data.drilldowns.rawClay.filter(
      (r) =>
        !q ||
        r.supplierName.toLowerCase().includes(q) ||
        r.clay.toLowerCase().includes(q) ||
        `ดิน${r.clay}`.toLowerCase().includes(q),
    );
    if (!rows.length) return <p className="exec-empty">ไม่มีรายการวัตถุดิบดินที่ตรงเงื่อนไข</p>;
    const paged = paginateSlice(rows, page, pageSize);
    return (
      <>
        <div className="exec-table-wrap">
          <table className="exec-table">
            <thead>
              <tr>
                <th>ประเภทดิน</th>
                <th>ผู้ขาย</th>
                <th className="num">ยกมา (กก.)</th>
                <th className="num">รับเข้า (กก.)</th>
                <th className="num">ปรับยอดสุทธิ</th>
                <th className="num">เบิกเข้าโม่</th>
                <th className="num">คงเหลือปลายช่วง</th>
              </tr>
            </thead>
            <tbody>
              {paged.items.map((r) => (
                <tr key={r.key}>
                  <td>{r.clay}</td>
                  <td>{r.supplierName}</td>
                  <td className="num">{formatNumber(r.openingKg)}</td>
                  <td className="num positive">+{formatNumber(r.receivedKg)}</td>
                  <td className="num">{r.adjustmentNetKg >= 0 ? `+${formatNumber(r.adjustmentNetKg)}` : formatNumber(r.adjustmentNetKg)}</td>
                  <td className="num">{formatNumber(r.issuedKg)}</td>
                  <td className="num strong">{formatNumber(r.closingKg)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
      </>
    );
  }

  if (stageKey === "milling") {
    const millingData = data.drilldowns.milling ?? { piles: [], batches: [] };
    const filteredPiles = millingData.piles.filter(
      (r) =>
        !q ||
        r.clay.toLowerCase().includes(q) ||
        `ดิน${r.clay}`.toLowerCase().includes(q) ||
        (r.clayColorName ?? "").toLowerCase().includes(q),
    );
    const filteredBatches = millingData.batches.filter(
      (b) =>
        !q ||
        b.batchNumber.toLowerCase().includes(q) ||
        b.clay.toLowerCase().includes(q) ||
        (b.clayColorName ?? "").toLowerCase().includes(q) ||
        b.sourceIssueNumbers.some((n) => n.toLowerCase().includes(q)) ||
        b.sourceSuppliers.some((s) => s.toLowerCase().includes(q)) ||
        b.sourceIssuers.some((s) => s.toLowerCase().includes(q)) ||
        b.millerName.toLowerCase().includes(q) ||
        b.varianceReason.toLowerCase().includes(q),
    );

    const activeTab =
      millingSubTab === "batches" && filteredBatches.length === 0 && filteredPiles.length > 0 && !q
        ? "piles"
        : millingSubTab;

    return (
      <>
        <div className="exec-drill-subtabs" role="tablist" aria-label="มุมมองรายละเอียดงานโม่ดิน">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "batches"}
            className={activeTab === "batches" ? "exec-drill-subtab active" : "exec-drill-subtab"}
            onClick={() => setMillingSubTab("batches")}
          >
            รายการผลโม่และเหตุผลส่วนต่าง ({filteredBatches.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "piles"}
            className={activeTab === "piles" ? "exec-drill-subtab active" : "exec-drill-subtab"}
            onClick={() => setMillingSubTab("piles")}
          >
            สรุปกองดินโม่ตามประเภทดิน ({filteredPiles.length})
          </button>
        </div>

        {activeTab === "piles" ? (
          filteredPiles.length === 0 ? (
            <p className="exec-empty">ไม่มีรายการกองดินโม่ที่ตรงเงื่อนไข</p>
          ) : (
            (() => {
              const paged = paginateSlice(filteredPiles, page, pageSize);
              return (
                <>
                  <div className="exec-table-wrap">
                    <table className="exec-table">
                      <thead>
                        <tr>
                          <th>ประเภทดิน / สีดิน</th>
                          <th className="num">ยกมา (กก.)</th>
                          <th className="num">รับเข้าโม่</th>
                          <th className="num">โม่เสร็จได้</th>
                          <th className="num">ส่วนต่างโม่</th>
                          <th className="num">ปรับยอด</th>
                          <th className="num">เบิกไปปั๊ม</th>
                          <th className="num">รอโม่ (ปลายช่วง)</th>
                          <th className="num">พร้อมปั๊ม (ปลายช่วง)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paged.items.map((r) => (
                          <tr key={r.key}>
                            <td>
                              {r.clay}
                              {r.clayColorName ? ` · ${r.clayColorName}` : ""}
                            </td>
                            <td className="num">{formatNumber(r.openingKg)}</td>
                            <td className="num positive">+{formatNumber(r.rawIssuedInKg)}</td>
                            <td className="num">{formatNumber(r.batchOutputKg)}</td>
                            <td className={`num ${r.varianceNetKg < 0 ? "negative" : r.varianceNetKg > 0 ? "positive" : ""}`}>
                              {r.varianceNetKg > 0 ? `+${formatNumber(r.varianceNetKg)}` : formatNumber(r.varianceNetKg)}
                            </td>
                            <td className="num">
                              {r.adjustmentNetKg > 0 ? `+${formatNumber(r.adjustmentNetKg)}` : formatNumber(r.adjustmentNetKg)}
                            </td>
                            <td className="num">{formatNumber(r.issuedToPressingKg)}</td>
                            <td className="num">{formatNumber(r.closingPendingKg)}</td>
                            <td className="num strong">{formatNumber(r.closingMilledKg)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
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
                </>
              );
            })()
          )
        ) : filteredBatches.length === 0 ? (
          <p className="exec-empty">ไม่มีรายการบันทึกผลโม่ในช่วงเวลาที่เลือก</p>
        ) : (
          (() => {
            const paged = paginateSlice(filteredBatches, page, pageSize);
            return (
              <>
                <div className="exec-table-wrap">
                  <table className="exec-table">
                    <thead>
                      <tr>
                        <th>เลขรอบโม่</th>
                        <th>เวลาโม่เสร็จ (24 ชม.)</th>
                        <th>ดิน</th>
                        <th>ใบเบิก / ผู้ขายต้นทาง</th>
                        <th>ผู้เบิก → ผู้โม่</th>
                        <th className="num">เบิกเข้าโม่ (กก.)</th>
                        <th className="num">หลังโม่ (กก.)</th>
                        <th className="num">ส่วนต่าง (กก.)</th>
                        <th>เหตุผลส่วนต่าง</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paged.items.map((b) => (
                        <tr key={b.batchId}>
                          <td><strong>{b.batchNumber}</strong></td>
                          <td className="whitespace-nowrap">{formatExecutiveDateTime24h(b.occurredAt)}</td>
                          <td>
                            {b.clay}
                            {b.clayColorName ? ` · ${b.clayColorName}` : ""}
                          </td>
                          <td>
                            <div><strong>{b.sourceIssueNumbers.join(", ") || "—"}</strong></div>
                            {b.sourceSuppliers.length > 0 ? (
                              <span className="exec-eq-sub">{b.sourceSuppliers.join(", ")}</span>
                            ) : null}
                          </td>
                          <td>
                            <div>{b.sourceIssuers.join(", ") || "—"}</div>
                            <span className="exec-eq-sub">โม่โดย: {b.millerName}</span>
                          </td>
                          <td className="num">{formatNumber(b.inputKg)}</td>
                          <td className="num strong">{formatNumber(b.outputKg)}</td>
                          <td className={`num ${b.varianceKg < 0 ? "negative" : b.varianceKg > 0 ? "positive" : ""}`}>
                            {b.varianceKg > 0 ? `+${formatNumber(b.varianceKg)}` : formatNumber(b.varianceKg)}
                          </td>
                          <td>{b.varianceReason || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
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
              </>
            );
          })()
        )}
      </>
    );
  }

  if (stageKey === "pressing") {
    const rows = data.drilldowns.pressing.filter(
      (r) => !q || r.label.toLowerCase().includes(q) || r.clay.toLowerCase().includes(q),
    );
    if (!rows.length) return <p className="exec-empty">ไม่มีรายการงานปั๊มที่ตรงเงื่อนไข</p>;
    const paged = paginateSlice(rows, page, pageSize);
    return (
      <>
        <div className="exec-table-wrap">
          <table className="exec-table">
            <thead>
              <tr>
                <th>แบบกระเบื้อง</th>
                <th>ดิน</th>
                <th className="num">ปั๊มได้ (แผ่น)</th>
                <th className="num">ตร.ม.</th>
                <th className="num">เบิกไปชุบ</th>
                <th className="num">เบิกบรีสเข้าเตา</th>
                <th className="num">กำลังพัก (ปัจจุบัน)</th>
                <th className="num">พร้อมเบิก (ปัจจุบัน)</th>
              </tr>
            </thead>
            <tbody>
              {paged.items.map((r) => (
                <tr key={r.key}>
                  <td>{r.label}</td>
                  <td>{r.clay}</td>
                  <td className="num positive">+{formatNumber(r.pressedPieces)}</td>
                  <td className="num">{r.sqmPressed > 0 ? formatNumber(r.sqmPressed) : "-"}</td>
                  <td className="num">{formatNumber(r.toGlazing)}</td>
                  <td className="num">{formatNumber(r.toKilnBreeze)}</td>
                  <td className="num">{formatNumber(r.liveResting)}</td>
                  <td className="num strong">{formatNumber(r.liveReady)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
      </>
    );
  }

  if (stageKey === "glazing") {
    const rows = data.drilldowns.glazing.filter(
      (r) => !q || r.label.toLowerCase().includes(q) || r.colorName.toLowerCase().includes(q) || r.clay.toLowerCase().includes(q),
    );
    if (!rows.length) return <p className="exec-empty">ไม่มีรายการงานชุบเคลือบที่ตรงเงื่อนไข</p>;
    const paged = paginateSlice(rows, page, pageSize);
    return (
      <>
        <div className="exec-table-wrap">
          <table className="exec-table">
            <thead>
              <tr>
                <th>แบบกระเบื้อง</th>
                <th>ดิน</th>
                <th>สี</th>
                <th className="num">รับเข้าชุบ</th>
                <th className="num">ชุบดี</th>
                <th className="num">เสียปั๊ม</th>
                <th className="num">เสียชุบ</th>
                <th className="num">ส่งเข้าเตา</th>
                <th className="num">คงเหลือปลายช่วง</th>
              </tr>
            </thead>
            <tbody>
              {paged.items.map((r) => (
                <tr key={r.key}>
                  <td>{r.label}</td>
                  <td>{r.clay}</td>
                  <td>{r.colorName}</td>
                  <td className="num">{formatNumber(r.receivedPieces)}</td>
                  <td className="num positive">{formatNumber(r.glazedGood)}</td>
                  <td className="num negative">{formatNumber(r.pressingWaste)}</td>
                  <td className="num negative">{formatNumber(r.glazingWaste)}</td>
                  <td className="num">{formatNumber(r.toKiln)}</td>
                  <td className="num strong">{formatNumber(r.closingPieces)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
      </>
    );
  }

  if (stageKey === "kiln") {
    const rows = data.drilldowns.kiln.filter(
      (r) => !q || r.kilnLabel.toLowerCase().includes(q) || String(r.roundId).includes(q),
    );
    if (!rows.length) return <p className="exec-empty">ไม่มีรอบเผาในช่วงเวลาที่เลือก</p>;
    const paged = paginateSlice(rows, page, pageSize);
    return (
      <>
        <div className="exec-table-wrap">
          <table className="exec-table">
            <thead>
              <tr>
                <th>รอบเผา</th>
                <th>เตา / ราง</th>
                <th>เข้าเตา (24 ชม.)</th>
                <th>เอาออก (24 ชม.)</th>
                <th className="num">จำนวน (แผ่น)</th>
                <th className="num">ตร.ม.</th>
                <th>สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {paged.items.map((r) => (
                <tr key={r.key}>
                  <td>#{r.roundId}</td>
                  <td>{r.kilnLabel}</td>
                  <td>{formatExecutiveDateTime24h(r.startedAt)}</td>
                  <td>{r.unloadedAt ? formatExecutiveDateTime24h(r.unloadedAt) : "กำลังเผา"}</td>
                  <td className="num strong">{formatNumber(r.pieces)}</td>
                  <td className="num">{r.sqm > 0 ? formatNumber(r.sqm) : "-"}</td>
                  <td>
                    <span className={`exec-pill ${r.status === "firing" ? "warn" : "ok"}`}>
                      {r.status === "firing" ? "กำลังเผา" : "เอาออกแล้ว"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
      </>
    );
  }

  if (stageKey === "qc") {
    const rows = data.drilldowns.qc.filter(
      (r) => !q || r.label.toLowerCase().includes(q) || r.colorName.toLowerCase().includes(q) || r.clay.toLowerCase().includes(q),
    );
    if (!rows.length) return <p className="exec-empty">ไม่มีรายการตรวจ QC ในช่วงเวลาที่เลือก</p>;
    const paged = paginateSlice(rows, page, pageSize);
    return (
      <>
        <div className="exec-table-wrap">
          <table className="exec-table">
            <thead>
              <tr>
                <th>แบบกระเบื้อง</th>
                <th>ดิน</th>
                <th>สี</th>
                <th className="num">ออกเตา</th>
                <th className="num">คัดดี (A+/อื่น)</th>
                <th className="num">เสียเตา</th>
                <th className="num">ไม่สุก+แต้ม</th>
                <th className="num">ออเดอร์</th>
                <th className="num">เข้าสต็อก</th>
                <th className="num">% ผ่าน</th>
              </tr>
            </thead>
            <tbody>
              {paged.items.map((r) => (
                <tr key={r.key}>
                  <td>{r.label}</td>
                  <td>{r.clay}</td>
                  <td>{r.colorName}</td>
                  <td className="num">{formatNumber(r.unloadedPieces)}</td>
                  <td className="num positive">{formatNumber(r.passedGood)}</td>
                  <td className="num negative">{formatNumber(r.waste)}</td>
                  <td className="num">{formatNumber(r.underfired + r.touchup)}</td>
                  <td className="num">{formatNumber(r.toOrder)}</td>
                  <td className="num">{formatNumber(r.toStock)}</td>
                  <td className="num strong">{r.passRatePct !== null ? `${r.passRatePct}%` : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
      </>
    );
  }

  if (stageKey === "shipping") {
    const rows = (data.drilldowns.shipping ?? []).filter(
      (r) =>
        !q ||
        r.transferNo.toLowerCase().includes(q) ||
        r.destinationName.toLowerCase().includes(q) ||
        (r.carrierName ?? "").toLowerCase().includes(q),
    );
    if (!rows.length) return <p className="exec-empty">ไม่มีรายการใบโอนจัดส่งในช่วงเวลานี้</p>;
    const paged = paginateSlice(rows, page, pageSize);
    return (
      <>
        <div className="exec-table-wrap">
          <table className="exec-table">
            <thead>
              <tr>
                <th>เลขที่ใบโอน</th>
                <th>ปลายทาง</th>
                <th>ขนส่ง</th>
                <th>วันเวลาจัดส่ง</th>
                <th>สถานะ</th>
                <th className="num">รายการ</th>
                <th className="num">กล่อง</th>
                <th className="num">ชิ้นรวม</th>
              </tr>
            </thead>
            <tbody>
              {paged.items.map((r) => (
                <tr key={r.transferId}>
                  <td><strong>{r.transferNo}</strong></td>
                  <td>{r.destinationName}</td>
                  <td>{r.carrierName || "—"}</td>
                  <td>{formatExecutiveDateTime24h(r.dispatchedAt)}</td>
                  <td>{r.status === "received" ? "รับสินค้าแล้ว" : "จัดส่งแล้ว"}</td>
                  <td className="num">{formatNumber(r.lineCount)}</td>
                  <td className="num">{formatNumber(r.boxes)}</td>
                  <td className="num strong">{formatNumber(r.pieces)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
      </>
    );
  }

  const rows = data.drilldowns.finishedStock.filter(
    (r) => !q || r.label.toLowerCase().includes(q) || r.colorName.toLowerCase().includes(q) || r.clay.toLowerCase().includes(q),
  );
  if (!rows.length) return <p className="exec-empty">ไม่มีรายการสต็อกสินค้าสำเร็จที่ตรงเงื่อนไข</p>;
  const paged = paginateSlice(rows, page, pageSize);
  return (
    <>
      <div className="exec-table-wrap">
        <table className="exec-table">
          <thead>
            <tr>
              <th>แบบกระเบื้อง</th>
              <th>ดิน</th>
              <th>สี</th>
              <th>เกรด</th>
              <th className="num">ยกมา</th>
              <th className="num">รับเข้า</th>
              <th className="num">ปรับยอด</th>
              <th className="num">เบิกออก</th>
              <th className="num">คงเหลือปลายช่วง</th>
            </tr>
          </thead>
          <tbody>
            {paged.items.map((r) => (
              <tr key={r.key}>
                <td>{r.label}</td>
                <td>{r.clay}</td>
                <td>{r.colorName}</td>
                <td>{r.grade}</td>
                <td className="num">{formatNumber(r.opening)}</td>
                <td className="num positive">+{formatNumber(r.received)}</td>
                <td className="num">{r.adjustNet >= 0 ? `+${formatNumber(r.adjustNet)}` : formatNumber(r.adjustNet)}</td>
                <td className="num">{formatNumber(r.dispatched)}</td>
                <td className="num strong">{formatNumber(r.closing)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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
    </>
  );
}

export const PipelineSection = memo(function PipelineSection({
  data,
}: {
  data: ExecutiveOverviewResponse;
}) {
  const [expanded, setExpanded] = useState<StageKey | null>(null);
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);

  const stageSummaryHints = useMemo(() => {
    const m = data.stages.milling?.breakdown;
    const p = data.stages.pressing.breakdown;
    const g = data.stages.glazing.breakdown;
    const k = data.stages.kiln.breakdown;
    const q = data.stages.qc.breakdown;
    const f = data.stages.finishedStock.breakdown;
    const sh = data.stages.shipping?.breakdown;
    return {
      rawClay: `ใบรับ ${formatNumber(data.stages.rawClay.breakdown.receiptDocs)} · ใบเบิกโม่ ${formatNumber(data.stages.rawClay.breakdown.issueDocs)}`,
      milling: m
        ? `รอโม่ปัจจุบัน ${formatNumber(m.pendingMillingKg)} กก. (${formatNumber(m.pendingIssueDocs)} ใบ) · โม่เสร็จในช่วง ${formatNumber(m.batchOutputKg)} กก. (${formatNumber(m.batchDocs)} รอบ, ส่วนต่าง ${m.varianceNetKg > 0 ? `+${formatNumber(m.varianceNetKg)}` : formatNumber(m.varianceNetKg)} กก.) · พร้อมเบิกไปปั๊ม ${formatNumber(m.milledReadyKg)} กก.`
        : "ยังไม่มีข้อมูลงานโม่ดิน",
      pressing: `ส่งชุบตรง ${formatNumber(p.toGlazing)}${(p.toBisque ?? 0) > 0 ? ` · บรีสรอบ 1 ${formatNumber(p.toBisque ?? 0)}` : ""}${(p.toUnglazedKiln ?? 0) > 0 ? ` · ไม่เคลือบเผาตรง ${formatNumber(p.toUnglazedKiln ?? 0)}` : (p.toBisque ?? 0) === 0 ? ` · บรีสเข้าเตา ${formatNumber(p.toKilnBreeze)}` : ""} · ปัจจุบันพัก ${formatNumber(p.liveResting)} / พร้อมเบิก ${formatNumber(p.liveReady)}`,
      glazing: `${(g.fromBisque ?? 0) > 0 ? `จากปั๊ม ${formatNumber(g.fromPressing ?? 0)} / จากบรีส ${formatNumber(g.fromBisque ?? 0)} · ` : ""}ชุบดี ${formatNumber(g.glazedGood)} · เสียปั๊ม ${formatNumber(g.pressingWaste)} · เสียชุบ ${formatNumber(g.glazingWaste)}${g.waitingConfirmPieces > 0 ? ` · รอยืนยันรับ ${formatNumber(g.waitingConfirmPieces)}` : ""}`,
      kiln: `จากชุบ ${formatNumber(k.fromGlazing)}${(k.fromBisque ?? 0) > 0 ? ` · บรีสรอบ 1 ${formatNumber(k.fromBisque ?? 0)}` : ""}${(k.fromUnglazed ?? 0) > 0 ? ` · ไม่เคลือบเผาตรง ${formatNumber(k.fromUnglazed ?? 0)}` : (k.fromBisque ?? 0) === 0 ? ` · บรีส ${formatNumber(k.fromBreeze)}` : ""} · ซ่อมเผาซ้ำ ${formatNumber(k.fromRepair)}${(k.bisqueGood ?? 0) > 0 || (k.bisqueWaste ?? 0) > 0 ? ` · บรีสดี ${formatNumber(k.bisqueGood ?? 0)} / เสียบรีส ${formatNumber(k.bisqueWaste ?? 0)}` : ""} · เตาว่าง ${k.kilnStatus.idle} / เผา ${k.kilnStatus.firing} / พัก ${k.kilnStatus.paused} / ปิด ${k.kilnStatus.disabled}`,
      qc: `ผ่านดี ${formatNumber(q.passedGood)} (A+ ${formatNumber(q.aPlus)}${q.otherGrades > 0 ? `, อื่น ${formatNumber(q.otherGrades)}` : ""}) · ออเดอร์ ${formatNumber(q.toOrder)} · สต็อก ${formatNumber(q.toStock)}${q.draftPieces > 0 ? ` · ร่าง ${formatNumber(q.draftPieces)}` : ""}${q.meshWaiting > 0 ? ` · รอติดตาข่าย ${formatNumber(q.meshWaiting)}` : ""}`,
      finishedStock: `จาก QC ${formatNumber(f.fromQc)}${f.opening > 0 ? ` · ยกยอด ${formatNumber(f.opening)}` : ""} · เบิกออก ${formatNumber(f.dispatched)}`,
      shipping: sh
        ? `ใบโอน ${formatNumber(sh.transferDocs)} ใบ (รับแล้ว ${formatNumber(sh.receivedDocs)}) · ${formatNumber(sh.totalBoxes)} กล่อง · ออเดอร์ ${formatNumber(sh.fromOrderPieces)} / สต็อก ${formatNumber(sh.fromStockPieces)}${sh.manualPieces > 0 ? ` / อิสระ ${formatNumber(sh.manualPieces)}` : ""}${sh.directStockOutPieces > 0 ? ` · เบิกสต็อกตรง ${formatNumber(sh.directStockOutPieces)}` : ""}`
        : "ยังไม่มีรายการจัดส่ง",
    } satisfies Record<StageKey, string>;
  }, [data]);

  const toggleStage = (key: StageKey) => {
    setExpanded((prev) => (prev === key ? null : key));
    setSearch("");
  };

  return (
    <section className="exec-pipeline-section" aria-label="สายพานบัญชีปริมาณ 8 ขั้นตอน">
      <div className="exec-section-head">
        <div>
          <h2>สายพานบัญชีปริมาณ 8 ขั้นตอน</h2>
          <p className="exec-section-sub">
            สมการเดียวกันทุกขั้น: <strong>ยกมาต้นช่วง + ได้มา − เสีย/ปรับ − ส่งต่อ = คงเหลือปลายช่วง</strong> (คลิกแต่ละขั้นเพื่อเจาะดูรายละเอียด)
          </p>
        </div>
        {data.meta.missingSqmItems > 0 ? (
          <span className="exec-pill neutral">
            มี {data.meta.missingSqmItems} แบบกระเบื้องที่ยังไม่มีค่าแปลง ตร.ม.
          </span>
        ) : null}
      </div>

      <div className="exec-pipeline-glass-shell exec-glass-card">
        <div className="exec-pipeline-table-head" aria-hidden="true">
          <span>ขั้นตอนการผลิต</span>
          <span className="num">ยกมาต้นช่วง</span>
          <span className="num">+ ได้มา / รับเข้า</span>
          <span className="num">− หักเสีย / ปรับ</span>
          <span className="num">− ส่งต่อขั้นถัดไป</span>
          <span className="num">= คงเหลือปลายช่วง</span>
          <span className="num">เทียบช่วงก่อน</span>
          <span className="num">เจาะข้อมูล</span>
        </div>

        <div className="exec-pipeline-list">
          {STAGE_META.map((meta) => {
            const stage = data.stages[meta.key];
            if (!stage) return null;
            const isOpen = expanded === meta.key;
            const opening = formatStageValue(stage, "opening");
            const received = formatSignedFlow(stage, "received");
            const deducted = formatSignedFlow(stage, "deducted");
            const transferred = formatSignedFlow(stage, "transferred");
            const closing = formatStageValue(stage, "closing");
            const live = formatStageValue(stage, "liveBalance");
            const showLiveDiff = Math.abs(stage.liveBalance - stage.closing) > 0.0005;

            return (
              <div key={meta.key} className="exec-stage-wrap">
                {meta.key === "kiln" ? (
                  <div className="exec-prekiln-strip" role="status">
                    <span className="exec-prekiln-title">คิวรอเข้าเตาปัจจุบัน:</span>
                    <span>
                      จากชุบเคลือบ <strong>{formatNumber(data.stages.glazing.breakdown.waitingKiln)} แผ่น</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      บรีสรอเข้าเตา <strong>{formatNumber(data.stages.kiln.breakdown.breezeWaiting)} แผ่น</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      งานซ่อมรอเผาซ้ำ <strong>{formatNumber(data.stages.kiln.breakdown.repairWaiting)} แผ่น</strong>
                    </span>
                  </div>
                ) : null}

                <article className={isOpen ? "exec-stage-row open" : "exec-stage-row"}>
                  <div className="exec-stage-grid-row">
                    <div className="exec-stage-title-wrap">
                      <span className="exec-stage-num">{meta.step}</span>
                      <div>
                        <h3>{meta.title}</h3>
                        <p className="exec-stage-sub">{meta.subtitle}</p>
                      </div>
                    </div>

                    <div className="exec-eq-cell">
                      <span className="exec-eq-label">ยกมาต้นช่วง</span>
                      <strong className="exec-eq-val">{opening.primary}</strong>
                      {opening.secondary ? <span className="exec-eq-sub">{opening.secondary}</span> : null}
                    </div>
                    <div
                      className={
                        stage.received > 0
                          ? "exec-eq-cell positive"
                          : stage.received < 0
                            ? "exec-eq-cell negative"
                            : "exec-eq-cell"
                      }
                    >
                      <span className="exec-eq-label">{meta.receivedLabel}</span>
                      <strong className="exec-eq-val">{received.primary}</strong>
                      {received.secondary ? <span className="exec-eq-sub">{received.secondary}</span> : null}
                    </div>
                    <div
                      className={
                        stage.deducted < 0
                          ? "exec-eq-cell positive"
                          : stage.deducted > 0
                            ? "exec-eq-cell negative"
                            : "exec-eq-cell"
                      }
                    >
                      <span className="exec-eq-label">{meta.deductedLabel}</span>
                      <strong className="exec-eq-val">{deducted.primary}</strong>
                      {deducted.secondary ? <span className="exec-eq-sub">{deducted.secondary}</span> : null}
                    </div>
                    <div className="exec-eq-cell transfer">
                      <span className="exec-eq-label">{meta.transferredLabel}</span>
                      <strong className="exec-eq-val">{transferred.primary}</strong>
                      {transferred.secondary ? <span className="exec-eq-sub">{transferred.secondary}</span> : null}
                    </div>
                    <div className="exec-eq-cell closing">
                      <span className="exec-eq-label">{meta.closingLabel}</span>
                      <strong className="exec-eq-val">{closing.primary}</strong>
                      {closing.secondary ? <span className="exec-eq-sub">{closing.secondary}</span> : null}
                      {showLiveDiff ? (
                        <span className="exec-eq-live">ค้างปัจจุบัน: {live.primary}</span>
                      ) : null}
                    </div>

                    <div className="exec-stage-delta-col">
                      <DeltaPill deltaPct={stage.comparison.receivedDeltaPct} />
                    </div>

                    <div className="exec-stage-action-col">
                      <button
                        type="button"
                        className="button secondary exec-drill-btn"
                        aria-expanded={isOpen}
                        onClick={() => toggleStage(meta.key)}
                      >
                        <span>{isOpen ? "ซ่อน" : "ดูรายละเอียด"}</span>
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                          style={{ transform: isOpen ? "rotate(180deg)" : undefined }}
                        >
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  <div className="exec-stage-hint">{stageSummaryHints[meta.key]}</div>

                  {isOpen ? (
                    <div className="exec-drilldown">
                      <div className="exec-drilldown-head">
                        <label className="exec-search-field">
                          <span className="sr-only">ค้นหาในรายละเอียดขั้น {meta.title}</span>
                          <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={`ค้นหาใน${meta.title}...`}
                          />
                        </label>
                      </div>
                      <StageDrilldownContent stageKey={meta.key} data={data} query={deferredSearch} />
                    </div>
                  ) : null}
                </article>

                {meta.key === "milling" ? (
                  <div className="exec-gap-divider" role="note">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="8" x2="12" y2="12" />
                      <line x1="12" y1="16" x2="12.01" y2="16" />
                    </svg>
                    <span>
                      <strong>รอยต่อดินโม่ → ปั๊ม:</strong> เบิกดินโม่ไปปั๊ม{" "}
                      <strong>{formatKgWithTon(stage.transferred).primary}</strong> ⇢{" "}
                      {stage.gapNote ?? "เริ่มนับเป็นแผ่นที่งานปั๊ม (ไม่แปลง กก. ↔ แผ่นอัตโนมัติ)"}
                    </span>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
});
