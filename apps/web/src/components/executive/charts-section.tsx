"use client";

import { memo, useMemo, useState } from "react";
import {
  formatNumber,
  type CanonicalClay,
  type DonutSlice,
  type ExecutiveChartsPayload,
  type ExecutiveClayFilter,
} from "../../lib/executive";

export const MiniSparkline = memo(function MiniSparkline({
  values,
  tone,
}: {
  values: number[];
  tone: "clay" | "green" | "blue" | "amber";
}) {
  const { linePath, areaPath, hasData } = useMemo(() => {
    const safe = values.length > 0 ? values : [0, 0];
    const max = Math.max(...safe, 0);
    if (max <= 0) return { linePath: "", areaPath: "", hasData: false };
    const w = 140;
    const h = 32;
    const padY = 4;
    const step = safe.length > 1 ? w / (safe.length - 1) : w;
    const pts = safe.map((v, idx) => {
      const x = Math.round(idx * step * 10) / 10;
      const y = Math.round((h - padY - (v / max) * (h - padY * 2)) * 10) / 10;
      return { x, y };
    });
    const lp = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
    const ap = `${lp} L${pts[pts.length - 1].x},${h} L${pts[0].x},${h} Z`;
    return { linePath: lp, areaPath: ap, hasData: true };
  }, [values]);

  if (!hasData) {
    return (
      <svg className={`exec-sparkline tone-${tone}`} viewBox="0 0 140 32" preserveAspectRatio="none" aria-hidden="true">
        <line x1="0" y1="28" x2="140" y2="28" className="exec-spark-flat" />
      </svg>
    );
  }

  return (
    <svg className={`exec-sparkline tone-${tone}`} viewBox="0 0 140 32" preserveAspectRatio="none" aria-hidden="true">
      <path d={areaPath} className="exec-spark-area" />
      <path d={linePath} className="exec-spark-line" />
    </svg>
  );
});

type TrendSeriesKey = "pressedPieces" | "qcPassedPieces" | "deliveredPieces";

const TREND_SERIES: { key: TrendSeriesKey; label: string; colorVar: string }[] = [
  { key: "pressedPieces", label: "ปั๊มได้ (แผ่น)", colorVar: "var(--exec-chart-1)" },
  { key: "qcPassedPieces", label: "ผ่าน QC คัดดี (แผ่น)", colorVar: "var(--exec-chart-2)" },
  { key: "deliveredPieces", label: "ยอดส่งมอบรวม (แผ่น)", colorVar: "var(--exec-chart-3)" },
];

const QC_SLICE_COLORS: Record<string, string> = {
  passedGood: "var(--exec-chart-1)",
  waste: "var(--exec-chart-danger)",
  underfired: "var(--exec-chart-warn)",
  touchup: "var(--exec-chart-2)",
};

const CLAY_SLICE_COLORS: Record<string, string> = {
  แดง: "var(--exec-clay-red)",
  ขาว: "var(--exec-clay-white)",
  ศิลาแลง: "var(--exec-clay-laterite)",
  สี: "var(--exec-clay-colored)",
};

const GRANULARITY_LABEL: Record<ExecutiveChartsPayload["granularity"], string> = {
  hour: "รายชั่วโมง (24 ชม.)",
  day: "รายวัน",
  month: "รายเดือน",
};

const DonutCard = memo(function DonutCard({
  title,
  subtitle,
  centerValue,
  centerLabel,
  slices,
  colorMap,
  unitLabel,
  activeKey,
  onSliceClick,
}: {
  title: string;
  subtitle: string;
  centerValue: string;
  centerLabel: string;
  slices: DonutSlice[];
  colorMap: Record<string, string>;
  unitLabel: string;
  activeKey?: string | null;
  onSliceClick?: (key: string) => void;
}) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const radius = 64;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    if (total <= 0) return [];
    let offset = 0;
    return slices
      .filter((s) => s.value > 0)
      .map((s) => {
        const len = (s.value / total) * circumference;
        const seg = {
          ...s,
          dasharray: `${Math.max(1.5, len - 1.5)} ${circumference}`,
          dashoffset: -offset,
          color: colorMap[s.key] ?? "var(--exec-chart-1)",
        };
        offset += len;
        return seg;
      });
  }, [slices, total, circumference, colorMap]);

  const focusedSlice = slices.find((s) => s.key === (hoveredKey ?? activeKey ?? ""));

  return (
    <article className="exec-glass-card exec-donut-card">
      <div className="exec-chart-head">
        <div>
          <h3>{title}</h3>
          <p className="exec-chart-sub">{subtitle}</p>
        </div>
      </div>

      <div className="exec-donut-body">
        <div className="exec-donut-svg-wrap">
          <svg viewBox="0 0 168 168" className="exec-donut-svg" role="img" aria-label={title}>
            <circle cx="84" cy="84" r={radius} className="exec-donut-track" />
            {segments.map((seg) => {
              const isHighlighted = hoveredKey === seg.key || activeKey === seg.key;
              return (
                <circle
                  key={seg.key}
                  cx="84"
                  cy="84"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={isHighlighted ? 20 : 16}
                  strokeDasharray={seg.dasharray}
                  strokeDashoffset={seg.dashoffset}
                  transform="rotate(-90 84 84)"
                  className={onSliceClick ? "exec-donut-seg clickable" : "exec-donut-seg"}
                  onMouseEnter={() => setHoveredKey(seg.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onClick={() => onSliceClick?.(seg.key)}
                />
              );
            })}
          </svg>
          <div className="exec-donut-center">
            <strong>{focusedSlice ? `${focusedSlice.pct}%` : centerValue}</strong>
            <span>{focusedSlice ? focusedSlice.label : centerLabel}</span>
          </div>
        </div>

        <ul className="exec-donut-legend">
          {slices.map((s) => {
            const isSelected = activeKey === s.key;
            const color = colorMap[s.key] ?? "var(--exec-chart-1)";
            const content = (
              <>
                <span className="exec-legend-left">
                  <i className="exec-legend-dot" style={{ background: color }} aria-hidden="true" />
                  <span className="exec-legend-label">{s.label}</span>
                </span>
                <span className="exec-legend-right">
                  <strong>{formatNumber(s.value)} {unitLabel}</strong>
                  <span className="exec-legend-pct">{s.pct}%</span>
                </span>
              </>
            );

            if (onSliceClick) {
              return (
                <li key={s.key}>
                  <button
                    type="button"
                    className={isSelected ? "exec-legend-btn selected" : "exec-legend-btn"}
                    aria-pressed={isSelected}
                    onMouseEnter={() => setHoveredKey(s.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onClick={() => onSliceClick(s.key)}
                  >
                    {content}
                  </button>
                </li>
              );
            }

            return (
              <li
                key={s.key}
                className="exec-legend-row"
                onMouseEnter={() => setHoveredKey(s.key)}
                onMouseLeave={() => setHoveredKey(null)}
              >
                {content}
              </li>
            );
          })}
        </ul>
      </div>
    </article>
  );
});

export const ChartsSection = memo(function ChartsSection({
  charts,
  activeClay,
  onSelectClay,
}: {
  charts: ExecutiveChartsPayload;
  activeClay: ExecutiveClayFilter;
  onSelectClay: (clay: ExecutiveClayFilter) => void;
}) {
  const [visibleSeries, setVisibleSeries] = useState<Record<TrendSeriesKey, boolean>>({
    pressedPieces: true,
    qcPassedPieces: true,
    deliveredPieces: true,
  });
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const toggleSeries = (key: TrendSeriesKey) => {
    setVisibleSeries((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      // Ensure at least one series remains visible
      if (!next.pressedPieces && !next.qcPassedPieces && !next.deliveredPieces) return prev;
      return next;
    });
  };

  const chartGeom = useMemo(() => {
    const W = 680;
    const H = 228;
    const padL = 52;
    const padR = 16;
    const padT = 16;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const count = charts.trend.length;

    let maxVal = 0;
    for (const b of charts.trend) {
      if (visibleSeries.pressedPieces && b.pressedPieces > maxVal) maxVal = b.pressedPieces;
      if (visibleSeries.qcPassedPieces && b.qcPassedPieces > maxVal) maxVal = b.qcPassedPieces;
      if (visibleSeries.deliveredPieces && b.deliveredPieces > maxVal) maxVal = b.deliveredPieces;
    }
    const yMax = maxVal > 0 ? Math.ceil(maxVal * 1.15) : 10;
    const xAt = (i: number) => (count > 1 ? padL + (i / (count - 1)) * plotW : padL + plotW / 2);
    const yAt = (v: number) => padT + plotH - (v / yMax) * plotH;

    const buildPaths = (key: TrendSeriesKey) => {
      if (count === 0) return { line: "", area: "", points: [] as { x: number; y: number; v: number }[] };
      const points = charts.trend.map((b, i) => ({
        x: Math.round(xAt(i) * 10) / 10,
        y: Math.round(yAt(b[key]) * 10) / 10,
        v: b[key],
      }));
      const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
      const baseY = padT + plotH;
      const area = `${line} L${points[points.length - 1].x},${baseY} L${points[0].x},${baseY} Z`;
      return { line, area, points };
    };

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((frac) => ({
      val: Math.round(yMax * frac),
      y: Math.round((padT + plotH * (1 - frac)) * 10) / 10,
    }));

    // Smart X-axis thinning so labels never collide
    const step = count <= 8 ? 1 : count <= 14 ? 2 : count <= 24 ? 3 : Math.ceil(count / 8);
    const xTicks = charts.trend
      .map((b, i) => ({ i, label: b.label, x: Math.round(xAt(i) * 10) / 10 }))
      .filter(({ i }) => i === 0 || i === count - 1 || i % step === 0);

    return {
      W,
      H,
      padL,
      padT,
      plotW,
      plotH,
      maxVal,
      yTicks,
      xTicks,
      series: {
        pressedPieces: buildPaths("pressedPieces"),
        qcPassedPieces: buildPaths("qcPassedPieces"),
        deliveredPieces: buildPaths("deliveredPieces"),
      },
    };
  }, [charts.trend, visibleSeries]);

  const activeBucket = hoveredIdx !== null ? charts.trend[hoveredIdx] : null;
  const activeX =
    hoveredIdx !== null && chartGeom.series.pressedPieces.points[hoveredIdx]
      ? chartGeom.series.pressedPieces.points[hoveredIdx].x
      : null;

  const handleClaySliceClick = (key: string) => {
    const target = key as CanonicalClay;
    onSelectClay(activeClay === target ? "all" : target);
  };

  return (
    <section className="exec-charts-grid" aria-label="กราฟวิเคราะห์แนวโน้มและสัดส่วนการผลิต">
      <article className="exec-glass-card exec-trend-card">
        <div className="exec-chart-head">
          <div>
            <h3>กราฟเส้นแนวโน้มการผลิต</h3>
            <p className="exec-chart-sub">
              แสดงยอดจริงตามช่วงเวลาแบบ <strong>{GRANULARITY_LABEL[charts.granularity]}</strong> (ชี้จุดบนกราฟเพื่อดูยอดละเอียด)
            </p>
          </div>
          <div className="exec-series-toggles" role="group" aria-label="เลือกเส้นกราฟ">
            {TREND_SERIES.map((s) => {
              const on = visibleSeries[s.key];
              return (
                <button
                  key={s.key}
                  type="button"
                  className={on ? "exec-series-pill active" : "exec-series-pill"}
                  aria-pressed={on}
                  onClick={() => toggleSeries(s.key)}
                >
                  <i className="exec-legend-dot" style={{ background: s.colorVar }} aria-hidden="true" />
                  <span>{s.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="exec-trend-readout" aria-live="polite">
          {activeBucket ? (
            <>
              <strong>{activeBucket.label}</strong>
              <span>ปั๊มได้ {formatNumber(activeBucket.pressedPieces)} แผ่น</span>
              <span>ผ่าน QC {formatNumber(activeBucket.qcPassedPieces)} แผ่น</span>
              <span>ส่งมอบ {formatNumber(activeBucket.deliveredPieces)} แผ่น</span>
              {activeBucket.rawClayKg > 0 ? <span>รับดิน {formatNumber(activeBucket.rawClayKg)} กก.</span> : null}
              {(activeBucket.rawClayIssuedKg ?? 0) > 0 ? <span>เบิกโม่ {formatNumber(activeBucket.rawClayIssuedKg ?? 0)} กก.</span> : null}
              {(activeBucket.milledOutputKg ?? 0) > 0 ? <span>โม่ได้ {formatNumber(activeBucket.milledOutputKg ?? 0)} กก.</span> : null}
              {(activeBucket.milledToPressingKg ?? 0) > 0 ? <span>ส่งปั๊ม {formatNumber(activeBucket.milledToPressingKg ?? 0)} กก.</span> : null}
            </>
          ) : (
            <span>ชี้หรือแตะช่วงเวลาบนกราฟเพื่อดูตัวเลขรายจุด</span>
          )}
        </div>

        <div className="exec-trend-svg-wrap">
          <svg
            viewBox={`0 0 ${chartGeom.W} ${chartGeom.H}`}
            className="exec-trend-svg"
            role="img"
            aria-label="กราฟเส้นแนวโน้ม ปั๊มได้ ผ่าน QC และยอดส่งมอบรวม"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <linearGradient id="execAreaPressed" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--exec-chart-1)" stopOpacity="0.28" />
                <stop offset="100%" stopColor="var(--exec-chart-1)" stopOpacity="0.01" />
              </linearGradient>
              <linearGradient id="execAreaQc" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--exec-chart-2)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--exec-chart-2)" stopOpacity="0.01" />
              </linearGradient>
              <linearGradient id="execAreaDeliv" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--exec-chart-3)" stopOpacity="0.2" />
                <stop offset="100%" stopColor="var(--exec-chart-3)" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {chartGeom.yTicks.map((t) => (
              <g key={t.y}>
                <line x1={chartGeom.padL} y1={t.y} x2={chartGeom.W - 16} y2={t.y} className="exec-grid-line" />
                <text x={chartGeom.padL - 8} y={t.y + 4} textAnchor="end" className="exec-axis-text">
                  {formatNumber(t.val)}
                </text>
              </g>
            ))}

            {chartGeom.xTicks.map((t) => (
              <text key={t.i} x={t.x} y={chartGeom.H - 10} textAnchor="middle" className="exec-axis-text">
                {t.label}
              </text>
            ))}

            {visibleSeries.pressedPieces && chartGeom.series.pressedPieces.area ? (
              <>
                <path d={chartGeom.series.pressedPieces.area} fill="url(#execAreaPressed)" />
                <path d={chartGeom.series.pressedPieces.line} fill="none" stroke="var(--exec-chart-1)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              </>
            ) : null}

            {visibleSeries.qcPassedPieces && chartGeom.series.qcPassedPieces.area ? (
              <>
                <path d={chartGeom.series.qcPassedPieces.area} fill="url(#execAreaQc)" />
                <path d={chartGeom.series.qcPassedPieces.line} fill="none" stroke="var(--exec-chart-2)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              </>
            ) : null}

            {visibleSeries.deliveredPieces && chartGeom.series.deliveredPieces.area ? (
              <>
                <path d={chartGeom.series.deliveredPieces.area} fill="url(#execAreaDeliv)" />
                <path d={chartGeom.series.deliveredPieces.line} fill="none" stroke="var(--exec-chart-3)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              </>
            ) : null}

            {activeX !== null ? (
              <line
                x1={activeX}
                y1={chartGeom.padT}
                x2={activeX}
                y2={chartGeom.padT + chartGeom.plotH}
                className="exec-crosshair"
              />
            ) : null}

            {charts.trend.map((b, i) => {
              const p1 = chartGeom.series.pressedPieces.points[i];
              const p2 = chartGeom.series.qcPassedPieces.points[i];
              const p3 = chartGeom.series.deliveredPieces.points[i];
              const bandW = charts.trend.length > 1 ? chartGeom.plotW / (charts.trend.length - 1) : chartGeom.plotW;
              return (
                <g key={b.key}>
                  {hoveredIdx === i && visibleSeries.pressedPieces && p1 ? (
                    <circle cx={p1.x} cy={p1.y} r="4.5" fill="var(--exec-chart-1)" stroke="var(--surface)" strokeWidth="2" />
                  ) : null}
                  {hoveredIdx === i && visibleSeries.qcPassedPieces && p2 ? (
                    <circle cx={p2.x} cy={p2.y} r="4.5" fill="var(--exec-chart-2)" stroke="var(--surface)" strokeWidth="2" />
                  ) : null}
                  {hoveredIdx === i && visibleSeries.deliveredPieces && p3 ? (
                    <circle cx={p3.x} cy={p3.y} r="4.5" fill="var(--exec-chart-3)" stroke="var(--surface)" strokeWidth="2" />
                  ) : null}
                  <rect
                    x={Math.max(chartGeom.padL, (p1?.x ?? chartGeom.padL) - bandW / 2)}
                    y={chartGeom.padT}
                    width={Math.max(12, bandW)}
                    height={chartGeom.plotH}
                    fill="transparent"
                    tabIndex={0}
                    aria-label={`${b.label}: ปั๊มได้ ${b.pressedPieces} แผ่น, ผ่าน QC ${b.qcPassedPieces} แผ่น, ส่งมอบ ${b.deliveredPieces} แผ่น`}
                    onMouseEnter={() => setHoveredIdx(i)}
                    onFocus={() => setHoveredIdx(i)}
                  />
                </g>
              );
            })}
          </svg>
          {chartGeom.maxVal === 0 ? (
            <div className="exec-chart-zero-note">ยังไม่มีรายการผลิตในช่วงเวลาที่เลือก</div>
          ) : null}
        </div>
      </article>

      <div className="exec-donuts-stack">
        <DonutCard
          title="สัดส่วนผลคัดคุณภาพ (QC)"
          subtitle="คำนวณจากยอดผลคัดที่ยืนยันแล้วในช่วงที่เลือก"
          centerValue={charts.qcQuality.passRatePct !== null ? `${charts.qcQuality.passRatePct}%` : "—"}
          centerLabel={charts.qcQuality.total > 0 ? `จาก ${formatNumber(charts.qcQuality.total)} แผ่น` : "ยังไม่มียอดคัด"}
          slices={charts.qcQuality.slices}
          colorMap={QC_SLICE_COLORS}
          unitLabel="แผ่น"
        />

        <DonutCard
          title="สัดส่วนตามประเภทดิน"
          subtitle={
            charts.clayMix.basis === "pressed"
              ? "อ้างอิงจากยอดปั๊มทั้งหมดในช่วง (คลิกเพื่อกรองทั้งหน้า)"
              : "อ้างอิงจากน้ำหนักรับวัตถุดิบดินในช่วง (คลิกเพื่อกรองทั้งหน้า)"
          }
          centerValue={formatNumber(charts.clayMix.total)}
          centerLabel={charts.clayMix.basis === "pressed" ? "แผ่นทั้งหมด" : "กก. ทั้งหมด"}
          slices={charts.clayMix.slices}
          colorMap={CLAY_SLICE_COLORS}
          unitLabel={charts.clayMix.basis === "pressed" ? "แผ่น" : "กก."}
          activeKey={activeClay === "all" ? null : activeClay}
          onSliceClick={handleClaySliceClick}
        />
      </div>
    </section>
  );
});
