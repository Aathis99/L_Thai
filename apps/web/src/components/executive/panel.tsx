"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { InlineAlert } from "../alert/inline-alert";
import { useAlert } from "../alert/provider";
import {
  buildCustomRange,
  buildExecutiveCsv,
  buildPresetRange,
  formatDeltaBadge,
  formatExecutiveTime24h,
  formatKgWithTon,
  formatNumber,
  formatPiecesAndSqm,
  shiftPresetAnchor,
  todayBangkokYmd,
  type Clock24hValue,
  type ExecutiveClayFilter,
  type ExecutiveOverviewResponse,
  type ExecutivePreset,
} from "../../lib/executive";
import type { Api } from "../../lib/types";
import { ChartsSection, MiniSparkline } from "./charts-section";
import { FinanceRoadmapCard, InsightsSection } from "./insights-section";
import { PipelineSection } from "./pipeline-section";
import { TimeBar } from "./time-bar";

type ExecutiveTab = "quantity" | "finance";

const AUTO_REFRESH_INTERVAL_MS = 60_000;

function KpiDelta({ deltaPct }: { deltaPct: number | null }) {
  const badge = formatDeltaBadge(deltaPct);
  return (
    <span className={`exec-delta ${badge.direction}`}>
      {badge.direction === "up" ? (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
          <polyline points="18 15 12 9 6 15" />
        </svg>
      ) : badge.direction === "down" ? (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      ) : null}
      <span>{badge.label} จากช่วงก่อน</span>
    </span>
  );
}

export default function ExecutivePanel({
  api,
  activeTab,
  onTabChange,
}: {
  api: Api;
  activeTab?: ExecutiveTab;
  onTabChange?: (tab: ExecutiveTab) => void;
}) {
  const { toast } = useAlert();
  const [localTab, setLocalTab] = useState<ExecutiveTab>(activeTab ?? "quantity");
  const tab = activeTab ?? localTab;
  const selectTab = (next: ExecutiveTab) => {
    setLocalTab(next);
    onTabChange?.(next);
  };
  const [preset, setPreset] = useState<ExecutivePreset>("today");
  const [anchorDate, setAnchorDate] = useState<string>(() => todayBangkokYmd());
  const [clay, setClay] = useState<ExecutiveClayFilter>("all");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [customFrom, setCustomFrom] = useState<Clock24hValue>(() => ({
    date: todayBangkokYmd(),
    hour: "00",
    minute: "00",
  }));
  const [customTo, setCustomTo] = useState<Clock24hValue>(() => ({
    date: todayBangkokYmd(),
    hour: "23",
    minute: "59",
  }));
  const [appliedRange, setAppliedRange] = useState<{ preset: ExecutivePreset; from: string; to: string }>(() => {
    const today = todayBangkokYmd();
    return { preset: "today", ...buildPresetRange("today", today) };
  });

  const [data, setData] = useState<ExecutiveOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const reqSeqRef = useRef(0);
  const inFlightRef = useRef(false);

  const loadOverview = useCallback(
    async (
      req: { preset: ExecutivePreset; from: string; to: string },
      clayFilter: ExecutiveClayFilter,
      options: { silent?: boolean; forceRefresh?: boolean } = {},
    ) => {
      if (options.silent && inFlightRef.current) return;
      const seq = ++reqSeqRef.current;
      inFlightRef.current = true;
      if (!options.silent) setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({
          preset: req.preset,
          from: req.from,
          to: req.to,
          clay: clayFilter,
        });
        if (options.forceRefresh) params.set("refresh", "1");
        const response = await api<ExecutiveOverviewResponse>(`/executive/overview?${params.toString()}`);
        if (seq !== reqSeqRef.current) return;
        setData(response);
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        if (!options.silent) {
          setError(err instanceof Error ? err.message : "ไม่สามารถโหลดข้อมูลภาพรวมผู้บริหารได้");
        }
      } finally {
        if (seq === reqSeqRef.current) {
          inFlightRef.current = false;
          if (!options.silent) setLoading(false);
        }
      }
    },
    [api],
  );

  useEffect(() => {
    void loadOverview(appliedRange, clay);
  }, [appliedRange, clay, loadOverview]);

  // Low-overhead visibility-aware 60s auto-refresh (0 requests when tab hidden or on Finance tab)
  useEffect(() => {
    if (!autoRefresh || tab !== "quantity") return;
    let timerId: ReturnType<typeof setInterval> | null = null;

    const tick = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      void loadOverview(appliedRange, clay, { silent: true });
    };

    const startTimer = () => {
      if (timerId !== null) return;
      timerId = setInterval(tick, AUTO_REFRESH_INTERVAL_MS);
    };

    const stopTimer = () => {
      if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") startTimer();
      else stopTimer();
    };

    if (typeof document === "undefined" || document.visibilityState === "visible") {
      startTimer();
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibility);
    }
    return () => {
      stopTimer();
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibility);
      }
    };
  }, [autoRefresh, tab, appliedRange, clay, loadOverview]);

  const handlePresetChange = useCallback((next: ExecutivePreset) => {
    setPreset(next);
    if (next === "custom") return;
    const nextAnchor = todayBangkokYmd();
    setAnchorDate(nextAnchor);
    setAppliedRange({ preset: next, ...buildPresetRange(next, nextAnchor) });
  }, []);

  const handleShift = useCallback(
    (direction: -1 | 1) => {
      if (preset === "custom") return;
      const nextAnchor = shiftPresetAnchor(preset, anchorDate, direction);
      setAnchorDate(nextAnchor);
      setAppliedRange({ preset, ...buildPresetRange(preset, nextAnchor) });
    },
    [anchorDate, preset],
  );

  const handleApplyCustom = useCallback(() => {
    const next = buildCustomRange(customFrom, customTo);
    if (Date.parse(next.from) > Date.parse(next.to)) {
      toast.warning("ช่วงเวลาไม่ถูกต้อง", "วันเวลาเริ่มต้นต้องไม่ช้ากว่าวันเวลาสิ้นสุด");
      return;
    }
    setAppliedRange({ preset: "custom", ...next });
  }, [customFrom, customTo, toast]);

  const handleExportCsv = useCallback(() => {
    if (!data) return;
    const csv = buildExecutiveCsv(data);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const stamp = data.meta.range.from.slice(0, 10);
    const filename = `lthai-executive-v1.1-${data.meta.range.preset}-${stamp}.csv`;
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success("ส่งออกไฟล์ CSV เรียบร้อยแล้ว", `บันทึกไฟล์ ${filename} (เปิดด้วย Excel รองรับภาษาไทยทันที)`);
  }, [data, toast]);

  const sparkSeries = useMemo(() => {
    const trend = data?.charts?.trend ?? [];
    return {
      rawClay: trend.map((b) => b.rawClayKg),
      pressed: trend.map((b) => b.pressedPieces),
      qc: trend.map((b) => b.qcPassedPieces),
      delivered: trend.map((b) => b.deliveredPieces),
    };
  }, [data]);

  const rawClayKpi = data ? formatKgWithTon(data.kpis.rawClayReceivedKg.value) : null;
  const pressedKpi = data ? formatPiecesAndSqm(data.kpis.pressedPieces.value, data.kpis.pressedPieces.sqm) : null;
  const qcKpi = data ? formatPiecesAndSqm(data.kpis.qcPassedGood.value, data.kpis.qcPassedGood.sqm) : null;
  const deliveredKpi = data ? formatPiecesAndSqm(data.kpis.finishedDelivered.value, data.kpis.finishedDelivered.sqm) : null;
  const kilnStatus = data?.stages.kiln.breakdown.kilnStatus;

  return (
    <div className="exec-page exec-glass-stage">
      <header className="exec-hero exec-glass-card">
        <div className="exec-hero-main">
          <div className="exec-title-block">
            <div className="exec-title-line">
              <h1>ภาพรวมผู้บริหาร</h1>
              <span className="exec-beta-badge" aria-label="สถานะรุ่นทดลอง 1.1">
                รุ่นทดลอง 1.1
              </span>
            </div>
            <p className="exec-subtitle">
              สรุปปริมาณงานผลิต 8 ขั้นตอน (ยกมา · ได้มา · หักเสีย · ส่งต่อ · คงเหลือ) พร้อมกราฟแนวโน้มและสัดส่วนจากข้อมูลหน้างานจริง
            </p>
          </div>

          <div className="exec-header-actions">
            <button
              type="button"
              className={autoRefresh ? "exec-live-toggle active" : "exec-live-toggle"}
              aria-pressed={autoRefresh}
              onClick={() => setAutoRefresh((prev) => !prev)}
              title="พักอัตโนมัติเมื่อพับแท็บเพื่อประหยัดเครื่องและฐานข้อมูล"
            >
              <i className={autoRefresh ? "exec-live-dot pulsing" : "exec-live-dot"} aria-hidden="true" />
              <span>{autoRefresh ? "อัปเดตสด (60 วิ)" : "หยุดอัปเดตสด"}</span>
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={loading}
              onClick={() => void loadOverview(appliedRange, clay, { forceRefresh: true })}
            >
              โหลดล่าสุด
            </button>
            <button
              type="button"
              className="button primary exec-export-btn"
              disabled={loading || !data}
              onClick={handleExportCsv}
              title="ส่งออกไฟล์ CSV สรุปช่วงเวลาที่เลือก (เปิดด้วย Excel รองรับภาษาไทยทันที)"
            >
              <svg
                className="exec-export-icon"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h6" />
                <path d="M14 2v5a1 1 0 0 0 1 1h5" />
                <path d="M14 2l6 6v4" />
                <path d="M7.5 11.5l5 6" />
                <path d="M12.5 11.5l-5 6" />
                <path d="M18 14v7" />
                <path d="M15 18.5 18 21.5 21 18.5" />
              </svg>
              <span>ส่งออก Excel (CSV)</span>
            </button>
          </div>
        </div>

        <div className="exec-trust-row">
          <div className="exec-trust-badges" aria-label="ข้อมูลความน่าเชื่อถือของรายงาน">
            <span className="exec-trust-badge">
              <i className="exec-live-dot" aria-hidden="true" />
              <span>
                ดึงจากฐานผลิตจริง
                {data ? ` · อัปเดต ${formatExecutiveTime24h(data.meta.generatedAt)} น.` : ""}
              </span>
            </span>
            <span className="exec-trust-badge">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <polyline points="9 12 11 14 15 10" />
              </svg>
              <span>สรุปยอด 8 ขั้นตอน (อ่านอย่างเดียว)</span>
            </span>
            <span className="exec-trust-badge">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
              <span>เวลาไทย 24 ชม. (+07:00)</span>
            </span>
          </div>

          {kilnStatus ? (
            <div className="exec-kiln-pulse" aria-label="สถานะเตาเผาปัจจุบัน">
              <span className="exec-kiln-pulse-label">สถานะเตาปัจจุบัน:</span>
              <span className="exec-kiln-chip ok">ว่าง {kilnStatus.idle}</span>
              <span className="exec-kiln-chip firing">กำลังเผา {kilnStatus.firing}</span>
              {kilnStatus.paused > 0 ? <span className="exec-kiln-chip warn">หยุดเช็ก {kilnStatus.paused}</span> : null}
              <span className="exec-kiln-chip off">ปิด {kilnStatus.disabled}</span>
            </div>
          ) : null}
        </div>
      </header>

      <InlineAlert
        tone="info"
        title="รุ่นทดลอง 1.1 — พร้อมปรับปรุงต่อยอดในอนาคต"
        detail={
          data?.meta.notice ??
          "ส่วนงานผู้บริหาร (รุ่นทดลอง 1.1) — สรุปปริมาณจากข้อมูลหน้างานจริงครบ 8 ขั้นตอน ใช้ทดลองใช้งานและปรับปรุงต่อยอดในอนาคต (ยังไม่รวมข้อมูลการเงิน)"
        }
      />

      <nav className="exec-tabs" aria-label="หมวดมุมมองผู้บริหาร">
        <button
          type="button"
          className={tab === "quantity" ? "exec-tab active" : "exec-tab"}
          aria-pressed={tab === "quantity"}
          onClick={() => selectTab("quantity")}
        >
          ภาพรวมปริมาณและกราฟ
        </button>
        <button
          type="button"
          className={tab === "finance" ? "exec-tab active locked" : "exec-tab locked"}
          aria-pressed={tab === "finance"}
          onClick={() => selectTab("finance")}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          <span>การเงินและต้นทุน (เตรียมรองรับระยะถัดไป)</span>
        </button>
      </nav>

      {tab === "finance" ? (
        <FinanceRoadmapCard />
      ) : (
        <>
          <TimeBar
            preset={preset}
            clay={clay}
            customFrom={customFrom}
            customTo={customTo}
            rangeMeta={data?.meta.range ?? null}
            loading={loading}
            onPresetChange={handlePresetChange}
            onShift={handleShift}
            onClayChange={setClay}
            onCustomFromChange={setCustomFrom}
            onCustomToChange={setCustomTo}
            onApplyCustom={handleApplyCustom}
          />

          {error ? (
            <InlineAlert
              tone="error"
              title="โหลดข้อมูลไม่สำเร็จ"
              detail={error}
              onDismiss={() => setError("")}
            />
          ) : null}

          {loading && !data ? (
            <div className="exec-glass-card exec-loading" role="status" aria-live="polite">
              กำลังรวบรวมตัวเลขและกราฟจากสายการผลิตทั้ง 8 ขั้นตอน...
            </div>
          ) : data ? (
            <div className={loading ? "exec-content loading" : "exec-content"}>
              <section className="exec-kpi-grid" aria-label="ตัวชี้วัดหลักในช่วงเวลาที่เลือก">
                <article className="exec-glass-card exec-kpi-card">
                  <div className="exec-kpi-head">
                    <span className="exec-kpi-label">รับวัตถุดิบดิน</span>
                    <span className="exec-kpi-icon tone-clay" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3 17h18l-2-9H5l-2 9Z" />
                        <path d="M2 20h20" />
                      </svg>
                    </span>
                  </div>
                  <strong className="exec-kpi-value">{rawClayKpi?.primary}</strong>
                  <span className="exec-kpi-sub">{rawClayKpi?.secondary ?? "หน่วยกิโลกรัม"}</span>
                  <MiniSparkline values={sparkSeries.rawClay} tone="clay" />
                  <KpiDelta deltaPct={data.kpis.rawClayReceivedKg.deltaPct} />
                </article>

                <article className="exec-glass-card exec-kpi-card">
                  <div className="exec-kpi-head">
                    <span className="exec-kpi-label">ปั๊มได้ (ยอดผลิตจริง)</span>
                    <span className="exec-kpi-icon tone-green" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="4" y="4" width="16" height="6" rx="1" />
                        <path d="M12 10v4" />
                        <rect x="3" y="14" width="18" height="6" rx="1" />
                      </svg>
                    </span>
                  </div>
                  <strong className="exec-kpi-value">{pressedKpi?.primary}</strong>
                  <span className="exec-kpi-sub">{pressedKpi?.secondary ?? "ไม่รวมยอดตั้งต้น"}</span>
                  <MiniSparkline values={sparkSeries.pressed} tone="green" />
                  <KpiDelta deltaPct={data.kpis.pressedPieces.deltaPct} />
                </article>

                <article className="exec-glass-card exec-kpi-card">
                  <div className="exec-kpi-head">
                    <span className="exec-kpi-label">ผ่าน QC คัดดี</span>
                    <span className="exec-kpi-icon tone-blue" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M9 11l3 3L22 4" />
                        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                      </svg>
                    </span>
                  </div>
                  <strong className="exec-kpi-value">{qcKpi?.primary}</strong>
                  <span className="exec-kpi-sub">
                    {data.kpis.qcPassedGood.passRatePct !== null
                      ? `อัตราผ่าน ${data.kpis.qcPassedGood.passRatePct}% · A+ ${formatNumber(data.kpis.qcPassedGood.aPlus)}`
                      : "ยังไม่มีผลคัดยืนยันในช่วงนี้"}
                  </span>
                  <MiniSparkline values={sparkSeries.qc} tone="blue" />
                  <KpiDelta deltaPct={data.kpis.qcPassedGood.deltaPct} />
                </article>

                <article className="exec-glass-card exec-kpi-card">
                  <div className="exec-kpi-head">
                    <span className="exec-kpi-label">ยอดส่งมอบรวม</span>
                    <span className="exec-kpi-icon tone-amber" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                        <path d="m3.3 7 8.7 5 8.7-5" />
                        <path d="M12 22V12" />
                      </svg>
                    </span>
                  </div>
                  <strong className="exec-kpi-value">{deliveredKpi?.primary}</strong>
                  <span className="exec-kpi-sub">
                    {(data.kpis.finishedDelivered.shippingDispatched ?? 0) > 0
                      ? `จัดส่งใบโอน ${formatNumber(data.kpis.finishedDelivered.shippingDispatched ?? 0)} (${formatNumber(data.kpis.finishedDelivered.shippingBoxes ?? 0)} กล่อง) · ออเดอร์ QC ${formatNumber(data.kpis.finishedDelivered.orderAllocated)} · เบิกสต็อกตรง ${formatNumber(data.kpis.finishedDelivered.directStockOut ?? 0)}`
                      : `ออเดอร์ ${formatNumber(data.kpis.finishedDelivered.orderAllocated)} · เบิกสต็อก ${formatNumber(data.kpis.finishedDelivered.stockDispatched)}`}
                  </span>
                  <MiniSparkline values={sparkSeries.delivered} tone="amber" />
                  <KpiDelta deltaPct={data.kpis.finishedDelivered.deltaPct} />
                </article>
              </section>

              <ChartsSection charts={data.charts} activeClay={clay} onSelectClay={setClay} />
              <PipelineSection data={data} />
              <InsightsSection data={data} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
