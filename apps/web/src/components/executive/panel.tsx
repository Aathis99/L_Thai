"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { InlineAlert } from "../alert/inline-alert";
import { useAlert } from "../alert/provider";
import {
  buildCustomRange,
  buildExecutiveCsv,
  buildPresetRange,
  formatDeltaBadge,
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
import { FinanceRoadmapCard, InsightsSection } from "./insights-section";
import { PipelineSection } from "./pipeline-section";
import { TimeBar } from "./time-bar";

type ExecutiveTab = "quantity" | "finance";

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

export default function ExecutivePanel({ api }: { api: Api }) {
  const { toast } = useAlert();
  const [tab, setTab] = useState<ExecutiveTab>("quantity");
  const [preset, setPreset] = useState<ExecutivePreset>("today");
  const [anchorDate, setAnchorDate] = useState<string>(() => todayBangkokYmd());
  const [clay, setClay] = useState<ExecutiveClayFilter>("all");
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

  const loadOverview = useCallback(
    async (req: { preset: ExecutivePreset; from: string; to: string }, clayFilter: ExecutiveClayFilter) => {
      const seq = ++reqSeqRef.current;
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({
          preset: req.preset,
          from: req.from,
          to: req.to,
          clay: clayFilter,
        });
        const response = await api<ExecutiveOverviewResponse>(`/executive/overview?${params.toString()}`);
        if (seq !== reqSeqRef.current) return;
        setData(response);
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        setError(err instanceof Error ? err.message : "ไม่สามารถโหลดข้อมูลภาพรวมผู้บริหารได้");
      } finally {
        if (seq === reqSeqRef.current) setLoading(false);
      }
    },
    [api],
  );

  useEffect(() => {
    void loadOverview(appliedRange, clay);
  }, [appliedRange, clay, loadOverview]);

  const handlePresetChange = useCallback(
    (next: ExecutivePreset) => {
      setPreset(next);
      if (next === "custom") return;
      const nextAnchor = todayBangkokYmd();
      setAnchorDate(nextAnchor);
      setAppliedRange({ preset: next, ...buildPresetRange(next, nextAnchor) });
    },
    [],
  );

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
      toast({
        tone: "warning",
        title: "ช่วงเวลาไม่ถูกต้อง",
        detail: "วันเวลาเริ่มต้นต้องไม่ช้ากว่าวันเวลาสิ้นสุด",
      });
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
    const filename = `lthai-executive-${data.meta.range.preset}-${stamp}.csv`;
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast({
      tone: "success",
      title: "ส่งออกไฟล์ CSV เรียบร้อยแล้ว",
      detail: `บันทึกไฟล์ ${filename} (เปิดด้วย Excel รองรับภาษาไทยทันที)`,
    });
  }, [data, toast]);

  const rawClayKpi = data ? formatKgWithTon(data.kpis.rawClayReceivedKg.value) : null;
  const pressedKpi = data ? formatPiecesAndSqm(data.kpis.pressedPieces.value, data.kpis.pressedPieces.sqm) : null;
  const qcKpi = data ? formatPiecesAndSqm(data.kpis.qcPassedGood.value, data.kpis.qcPassedGood.sqm) : null;
  const deliveredKpi = data ? formatPiecesAndSqm(data.kpis.finishedDelivered.value, data.kpis.finishedDelivered.sqm) : null;

  return (
    <div className="exec-page">
      <header className="exec-header">
        <div className="exec-title-block">
          <div className="exec-title-line">
            <h1>ภาพรวมผู้บริหาร</h1>
            <span className="exec-beta-badge" aria-label="สถานะรุ่นทดลอง">
              รุ่นทดลอง
            </span>
          </div>
          <p className="exec-subtitle">
            ติดตามสมการปริมาณแต่ละขั้นตอนการผลิต (ยกมา · ได้มา · หักเสีย · ส่งต่อ · คงเหลือ) ตามช่วงเวลา 24 ชม.
          </p>
        </div>

        <div className="exec-header-actions">
          <button
            type="button"
            className="button secondary"
            disabled={loading}
            onClick={() => void loadOverview(appliedRange, clay)}
          >
            โหลดล่าสุด
          </button>
          <button
            type="button"
            className="button primary exec-export-btn"
            disabled={loading || !data}
            onClick={handleExportCsv}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            <span>ส่งออก CSV สรุปช่วงนี้</span>
          </button>
        </div>
      </header>

      <InlineAlert
        tone="info"
        title="รุ่นทดลอง (Experimental) — พร้อมปรับปรุงต่อยอดในอนาคต"
        detail={
          data?.meta.notice ??
          "ส่วนงานผู้บริหาร (รุ่นทดลอง) — สรุปปริมาณจากข้อมูลหน้างานจริง ใช้ทดลองใช้งานเพื่อปรับปรุงต่อยอดในอนาคต (ยังไม่รวมสต็อกดินโม่แล้วและข้อมูลการเงิน)"
        }
      />

      <nav className="exec-tabs" aria-label="หมวดมุมมองผู้บริหาร">
        <button
          type="button"
          className={tab === "quantity" ? "exec-tab active" : "exec-tab"}
          aria-pressed={tab === "quantity"}
          onClick={() => setTab("quantity")}
        >
          ภาพรวมปริมาณการผลิต
        </button>
        <button
          type="button"
          className={tab === "finance" ? "exec-tab active locked" : "exec-tab locked"}
          aria-pressed={tab === "finance"}
          onClick={() => setTab("finance")}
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
            <div className="card exec-loading" role="status" aria-live="polite">
              กำลังรวบรวมตัวเลขจากสายการผลิตทั้ง 6 ขั้นตอน...
            </div>
          ) : data ? (
            <div className={loading ? "exec-content loading" : "exec-content"}>
              <section className="exec-kpi-grid" aria-label="ตัวชี้วัดหลักในช่วงเวลาที่เลือก">
                <article className="card exec-kpi-card">
                  <span className="exec-kpi-label">รับวัตถุดิบดิน</span>
                  <strong className="exec-kpi-value">{rawClayKpi?.primary}</strong>
                  <span className="exec-kpi-sub">{rawClayKpi?.secondary ?? "หน่วยกิโลกรัม"}</span>
                  <KpiDelta deltaPct={data.kpis.rawClayReceivedKg.deltaPct} />
                </article>

                <article className="card exec-kpi-card">
                  <span className="exec-kpi-label">ปั๊มได้ (ยอดผลิตจริง)</span>
                  <strong className="exec-kpi-value">{pressedKpi?.primary}</strong>
                  <span className="exec-kpi-sub">{pressedKpi?.secondary ?? "ไม่รวมยอดตั้งต้น"}</span>
                  <KpiDelta deltaPct={data.kpis.pressedPieces.deltaPct} />
                </article>

                <article className="card exec-kpi-card">
                  <span className="exec-kpi-label">ผ่าน QC คัดดี</span>
                  <strong className="exec-kpi-value">{qcKpi?.primary}</strong>
                  <span className="exec-kpi-sub">
                    {data.kpis.qcPassedGood.passRatePct !== null
                      ? `อัตราผ่าน ${data.kpis.qcPassedGood.passRatePct}% · A+ ${formatNumber(data.kpis.qcPassedGood.aPlus)}`
                      : "ยังไม่มีผลคัดยืนยันในช่วงนี้"}
                  </span>
                  <KpiDelta deltaPct={data.kpis.qcPassedGood.deltaPct} />
                </article>

                <article className="card exec-kpi-card">
                  <span className="exec-kpi-label">ยอดส่งมอบรวม</span>
                  <strong className="exec-kpi-value">{deliveredKpi?.primary}</strong>
                  <span className="exec-kpi-sub">
                    ออเดอร์ {formatNumber(data.kpis.finishedDelivered.orderAllocated)} · เบิกสต็อก {formatNumber(data.kpis.finishedDelivered.stockDispatched)}
                  </span>
                  <KpiDelta deltaPct={data.kpis.finishedDelivered.deltaPct} />
                </article>
              </section>

              <PipelineSection data={data} />
              <InsightsSection data={data} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
