import { useEffect, useMemo, useState } from "react";
import { formatEmployeeName } from "../../lib/employee-names";
import {
  computeAutoGoodPieces,
  filterGlazingWorkers,
  finishingProductName,
  finishingTileName,
  glazingIssueStatus,
  previewGlazingCounts,
  type FinishingTile,
  type GlazingCountPreview,
  type GlazingIssueFilter,
  type GlazingIssueStatus,
} from "../../lib/finishing";
import { bangkokDate, count, formText, type PressingWorker } from "../../lib/pressing";
import { resolveQuickRange, useDebouncedValue, type QuickRangePreset } from "../../lib/pagination";
import type { Api, SessionUser } from "../../lib/types";
import { useAlert } from "../alert/provider";
import { Field } from "../fields";
import { Choice, Facts, FormDialog, Modal, Section } from "../pressing/shared";
import { PaginationBar, QuickRangeBar } from "../ui/pagination";
import { RestoredFilterBanner } from "../ui/restored-filter-banner";
import { usePersistedPageSize, usePersistedScopeState } from "../../lib/workspace-state";
import FinishingPage, { NumberField, number, type Batch, type FinishingActions, type Issue } from "./shared";

const resources = ["workers"] as const;

const tabs = [
  { id: "issues", label: "ใบเบิกสำหรับงานชุบ" },
  { id: "batches", label: "ชุดงานชุบเคลือบ" },
] as const;

const issueFilterOptions: { value: GlazingIssueFilter; label: string }[] = [
  { value: "active", label: "งานค้างทำ (รอชุบ / รอยืนยัน)" },
  { value: "all", label: "ทุกสถานะ" },
  { value: "ready", label: "รอชุบเท่านั้น" },
  { value: "pending_prep", label: "รอยืนยัน / รอข้อมูลใบสั่ง" },
  { value: "done", label: "ชุบครบแล้ว" },
];

const statusMeta: Record<GlazingIssueStatus, { label: string; tone: "confirmed" | "draft" | "neutral" }> = {
  ready: { label: "รอชุบ", tone: "draft" },
  needs_confirm: { label: "รอยืนยันยอด", tone: "draft" },
  needs_order: { label: "รอข้อมูลใบสั่ง", tone: "neutral" },
  done: { label: "ชุบครบแล้ว", tone: "confirmed" },
};

function isBisqueQueueItem(issue: Pick<Issue, "source_kind" | "bisque_output_id">): boolean {
  return issue.source_kind === "bisque" || (issue.bisque_output_id != null && issue.bisque_output_id > 0);
}

function queueItemTitle(issue: Pick<Issue, "id" | "source_kind" | "bisque_output_id" | "bisque_round_id">): string {
  return isBisqueQueueItem(issue)
    ? `แผ่นบรีสดี · รอบเตา #${issue.bisque_round_id ?? "?"}`
    : `ใบเบิก #${issue.id}`;
}

function IssueStatusPill({ status }: { status: GlazingIssueStatus }) {
  const { label, tone } = statusMeta[status];
  return (
    <span className={`status-pill ${tone}`}>
      <span className="status-dot" aria-hidden="true" />
      {label}
    </span>
  );
}

type IssueSummary = {
  activeCount: number;
  doneCount: number;
  pendingConfirmCount: number;
  totalUnglazedPieces: number;
};

type BatchSummary = {
  totalBatches: number;
  totalGoodPieces: number;
  totalWastePieces: number;
  todayBatches: number;
  todayGoodPieces: number;
};

function GlazingKpiStrip({
  issueSummary,
  batchSummary,
}: {
  issueSummary: IssueSummary | null;
  batchSummary: BatchSummary | null;
}) {
  const readyIssues = issueSummary ? Math.max(0, issueSummary.activeCount - issueSummary.pendingConfirmCount) : 0;
  const pendingPrepIssues = issueSummary?.pendingConfirmCount ?? 0;
  const totalUnglazedPieces = issueSummary?.totalUnglazedPieces ?? 0;
  const todayGoodPieces = batchSummary?.todayGoodPieces ?? 0;
  const todayBatches = batchSummary?.todayBatches ?? 0;
  const totalBatches = batchSummary?.totalBatches ?? 0;
  const totalGoodPieces = batchSummary?.totalGoodPieces ?? 0;
  return (
    <section className="clay-kpi-grid" aria-label="สรุปงานชุบเคลือบ">
      <article className="clay-kpi-card">
        <div>
          <div className="clay-kpi-label">ใบเบิกรอชุบ</div>
          <div className="clay-kpi-value">
            {count(readyIssues)}
            <span className="clay-kpi-unit">ใบ</span>
          </div>
          <div className={`clay-kpi-sub${readyIssues > 0 || pendingPrepIssues > 0 ? " warn" : ""}`}>
            {readyIssues > 0
              ? `คงเหลือรอชุบ ${count(totalUnglazedPieces)} แผ่น`
              : "ไม่มีใบเบิกรอชุบ"}
            {pendingPrepIssues > 0 ? ` · รอยืนยัน ${count(pendingPrepIssues)} ใบ` : ""}
          </div>
        </div>
        <span className="clay-kpi-icon warn" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
        </span>
      </article>
      <article className="clay-kpi-card">
        <div>
          <div className="clay-kpi-label">ดีพร้อมเผาวันนี้</div>
          <div className="clay-kpi-value">
            {count(todayGoodPieces)}
            <span className="clay-kpi-unit">แผ่น</span>
          </div>
          <div className="clay-kpi-sub">
            {todayBatches > 0
              ? `บันทึกชุบวันนี้ ${count(todayBatches)} ชุด`
              : "ยังไม่มีบันทึกชุบวันนี้"}
          </div>
        </div>
        <span className="clay-kpi-icon clay" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2.7C12 2.7 6 9.3 6 14a6 6 0 0 0 12 0c0-4.7-6-11.3-6-11.3Z" />
          </svg>
        </span>
      </article>
      <article className="clay-kpi-card">
        <div>
          <div className="clay-kpi-label">ชุดงานชุบทั้งหมด</div>
          <div className="clay-kpi-value">
            {count(totalBatches)}
            <span className="clay-kpi-unit">ชุด</span>
          </div>
          <div className="clay-kpi-sub">
            ดีพร้อมเผาสะสม {count(totalGoodPieces)} แผ่น
          </div>
        </div>
        <span className="clay-kpi-icon good" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 11l3 3L22 4" />
            <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
          </svg>
        </span>
      </article>
    </section>
  );
}

function GlazingCountPreviewBox({
  preview,
  maxPieces,
  minPieces = 1,
}: {
  preview: GlazingCountPreview;
  maxPieces?: number;
  minPieces?: number;
}) {
  if (!preview.parsed) {
    return (
      <div className="pressing-live-preview warn" role="status" aria-live="polite">
        <strong>กรุณากรอกจำนวนแผ่นเป็นจำนวนเต็มที่ไม่ติดลบ</strong>
        <span className="subtext">ผลชุบรวม (ปั๊มเสีย + ชุบเสีย + ดีพร้อมเผา) ต้องเท่ากับจำนวนแผ่นในชุด</span>
      </div>
    );
  }

  const tone = preview.exceedsMax || preview.belowMin ? "danger" : preview.diff !== 0 ? "warn" : "";
  return (
    <div className={`pressing-live-preview${tone ? ` ${tone}` : ""}`} role="status" aria-live="polite">
      <strong>
        {preview.exceedsMax
          ? `จำนวนแผ่นเกินยอดคงเหลือรอชุบ (${count(maxPieces ?? 0)} แผ่น)`
          : preview.belowMin
            ? `จำนวนแผ่นในชุดต้องไม่น้อยกว่า ${count(minPieces)} แผ่น`
            : preview.diff === 0
              ? `ยอดรวมตรงกันครบ ${count(preview.pieces)} แผ่น`
              : preview.diff > 0
                ? `ผลชุบรวมยังขาดอีก ${count(preview.diff)} แผ่น (รวม ${count(preview.sum)} / ${count(preview.pieces)} แผ่น)`
                : `ผลชุบรวมเกินมา ${count(-preview.diff)} แผ่น (รวม ${count(preview.sum)} / ${count(preview.pieces)} แผ่น)`}
      </strong>
      <span className="subtext">
        ปั๊มเสีย {count(preview.pressingWaste)} + ชุบเสีย {count(preview.glazingWaste)} + ดีพร้อมเผา {count(preview.goodPieces)} = {count(preview.sum)} แผ่น
        {preview.remainingAfter !== null && preview.remainingAfter >= 0
          ? ` · คงเหลือรอชุบหลังบันทึก ${count(preview.remainingAfter)} แผ่น`
          : ""}
        {preview.squareMeters !== null ? ` · พื้นที่ชุดชุบ ${count(preview.squareMeters)} ตร.ม.` : ""}
      </span>
    </div>
  );
}

function RecordGlazingDialog({
  api,
  issue,
  types,
  workers,
  orderTitle,
  onSaved,
  onStale,
  onClose,
}: {
  api: Api;
  issue: Issue;
  types: readonly FinishingTile[];
  workers: readonly PressingWorker[];
  orderTitle: string;
  onSaved: () => Promise<void>;
  onStale: () => Promise<void>;
  onClose: () => void;
}) {
  const [workedOn, setWorkedOn] = useState(() => bangkokDate());
  const [workerSearch, setWorkerSearch] = useState("");
  const [selectedWorkers, setSelectedWorkers] = useState<Set<number>>(() => new Set());
  const [piecesText, setPiecesText] = useState(String(issue.unglazed_pieces));
  const [pressingWasteText, setPressingWasteText] = useState("0");
  const [glazingWasteText, setGlazingWasteText] = useState("0");
  const [goodPiecesText, setGoodPiecesText] = useState(String(issue.unglazed_pieces));
  const [autoGood, setAutoGood] = useState(true);

  const visibleWorkers = useMemo(
    () => filterGlazingWorkers(workers, workerSearch, formatEmployeeName),
    [workers, workerSearch],
  );

  const preview = useMemo(
    () =>
      previewGlazingCounts({
        piecesText,
        pressingWasteText,
        glazingWasteText,
        goodPiecesText,
        maxPieces: issue.unglazed_pieces,
        minPieces: 1,
      }),
    [piecesText, pressingWasteText, glazingWasteText, goodPiecesText, issue.unglazed_pieces],
  );

  function updateCount(nextPieces: string, nextPressing: string, nextGlazing: string) {
    setPiecesText(nextPieces);
    setPressingWasteText(nextPressing);
    setGlazingWasteText(nextGlazing);
    if (autoGood) setGoodPiecesText(computeAutoGoodPieces(nextPieces, nextPressing, nextGlazing));
  }

  function toggleWorker(id: number) {
    setSelectedWorkers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const fromBisque = isBisqueQueueItem(issue);

  return (
    <FormDialog
      api={api}
      scope="finishing"
      title={`บันทึกชุดชุบ · ${queueItemTitle(issue)}`}
      path="/glazing"
      size="lg"
      intent="success"
      keyField="request_id"
      submitLabel="ยืนยันบันทึกชุดชุบ"
      onSaved={onSaved}
      onStale={onStale}
      onClose={onClose}
      build={(form) => {
        const workerIds = [...selectedWorkers].sort((a, b) => a - b);
        if (!workerIds.length) throw new Error("กรุณาเลือกผู้ทำงานอย่างน้อยหนึ่งคน");
        const pieces = number(form, "pieces", "จำนวนแผ่นในชุด", 1);
        const pressingWaste = number(form, "pressing_waste", "ปั๊มเสีย", 0);
        const glazingWaste = number(form, "glazing_waste", "ชุบเสีย", 0);
        const goodPieces = number(form, "good_pieces", "ดีพร้อมเผา", 0);
        if (pieces > issue.unglazed_pieces) {
          throw new Error(`จำนวนแผ่นในชุดเกินยอดคงเหลือรอชุบ (${count(issue.unglazed_pieces)} แผ่น)`);
        }
        if (pressingWaste + glazingWaste + goodPieces !== pieces) {
          throw new Error("ผลชุบรวมต้องเท่ากับจำนวนแผ่นในชุด");
        }
        return {
          ...(fromBisque ? { bisque_output_id: issue.bisque_output_id } : { issue_id: issue.id }),
          worked_on: formText(form, "worked_on"),
          pieces,
          pressing_waste: pressingWaste,
          glazing_waste: glazingWaste,
          good_pieces: goodPieces,
          worker_ids: workerIds,
        };
      }}
    >
      <div className="form-section">
        <div className="form-section-title">
          {fromBisque ? "ข้อมูลแผ่นบรีสดีต้นทาง (ผ่านเผารอบ 1 แล้ว)" : "ข้อมูลใบเบิกต้นทาง"}
        </div>
        {fromBisque ? (
          <div className="pressing-badge-row" style={{ marginBottom: 8 }}>
            <span className="badge bisque-badge">ผ่านบรีสแล้ว (รอบเตา #{issue.bisque_round_id ?? "?"})</span>
          </div>
        ) : null}
        <Facts
          values={{
            "ใบสั่งผลิต": orderTitle,
            "สินค้า / ดิน": finishingTileName(types, issue.type_id, issue.clay, issue),
            "สีเคลือบ": issue.color_name ?? "—",
            "คงเหลือรอชุบ": `${count(issue.unglazed_pieces)} แผ่น (จาก ${count(issue.net_pieces)})`,
          }}
        />
      </div>

      <div className="form-section">
        <div className="form-section-title">1. วันที่ชุบและผู้ทำงาน</div>
        <div className="form-grid">
          <Field
            name="worked_on"
            label="วันที่ชุบ"
            type="date"
            value={workedOn}
            onChange={(event) => setWorkedOn(event.target.value)}
            required
          />
          <Field
            label="ค้นหาผู้ทำงาน (รหัสหรือชื่อ)"
            value={workerSearch}
            placeholder="พิมพ์รหัสหรือชื่อพนักงาน"
            onChange={(event) => setWorkerSearch(event.target.value)}
          />
        </div>
        <div className="glazing-field-head">
          <span className="helper">เลือกผู้ทำงานได้ตั้งแต่ 1 คนขึ้นไป</span>
          <span className={`status-pill ${selectedWorkers.size > 0 ? "confirmed" : "neutral"}`}>
            <span className="status-dot" aria-hidden="true" />
            เลือกแล้ว {count(selectedWorkers.size)} คน
          </span>
        </div>
        <div className="glazing-workers-box" role="group" aria-label="รายชื่อผู้ทำงาน">
          {visibleWorkers.length ? (
            visibleWorkers.map((worker) => (
              <label key={worker.id} className="check-line">
                <input
                  type="checkbox"
                  checked={selectedWorkers.has(worker.id)}
                  onChange={() => toggleWorker(worker.id)}
                />
                <span>{worker.code} · {formatEmployeeName(worker)}</span>
              </label>
            ))
          ) : (
            <p className="helper">ไม่พบพนักงานตามคำค้นหา</p>
          )}
        </div>
      </div>

      <div className="form-section">
        <div className="form-section-title">2. จำนวนแผ่นและผลชุบ</div>
        <div className="glazing-field-head">
          <span className="helper">กรอกยอดที่รับมาชุบและของเสีย ระบบจะคำนวณดีพร้อมเผาให้อัตโนมัติ</span>
          <button
            type="button"
            className="button secondary"
            onClick={() => updateCount(String(issue.unglazed_pieces), pressingWasteText, glazingWasteText)}
          >
            ใช้ยอดคงเหลือทั้งหมด ({count(issue.unglazed_pieces)})
          </button>
        </div>
        <div className="form-grid">
          <Field
            name="pieces"
            label="จำนวนแผ่นในชุด"
            type="number"
            min={1}
            max={issue.unglazed_pieces}
            step={1}
            value={piecesText}
            onChange={(event) => updateCount(event.target.value, pressingWasteText, glazingWasteText)}
            required
          />
          <Field
            name="pressing_waste"
            label="ปั๊มเสีย (แผ่น)"
            type="number"
            min={0}
            step={1}
            value={pressingWasteText}
            onChange={(event) => updateCount(piecesText, event.target.value, glazingWasteText)}
            required
          />
          <Field
            name="glazing_waste"
            label="ชุบเสีย (แผ่น)"
            type="number"
            min={0}
            step={1}
            value={glazingWasteText}
            onChange={(event) => updateCount(piecesText, pressingWasteText, event.target.value)}
            required
          />
          <div>
            <Field
              name="good_pieces"
              label={autoGood ? "ดีพร้อมเผา (คำนวณอัตโนมัติ)" : "ดีพร้อมเผา (กำหนดเอง)"}
              type="number"
              min={0}
              step={1}
              value={goodPiecesText}
              onChange={(event) => {
                setAutoGood(false);
                setGoodPiecesText(event.target.value);
              }}
              required
            />
            {!autoGood && (
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setAutoGood(true);
                  setGoodPiecesText(computeAutoGoodPieces(piecesText, pressingWasteText, glazingWasteText));
                }}
              >
                กลับไปคำนวณอัตโนมัติ
              </button>
            )}
          </div>
        </div>
        <GlazingCountPreviewBox preview={preview} maxPieces={issue.unglazed_pieces} minPieces={1} />
      </div>
    </FormDialog>
  );
}

function CorrectGlazingDialog({
  api,
  batch,
  onSaved,
  onStale,
  onClose,
}: {
  api: Api;
  batch: Batch;
  onSaved: () => Promise<void>;
  onStale: () => Promise<void>;
  onClose: () => void;
}) {
  const [piecesText, setPiecesText] = useState(String(batch.pieces));
  const [pressingWasteText, setPressingWasteText] = useState(String(batch.pressing_waste));
  const [glazingWasteText, setGlazingWasteText] = useState(String(batch.glazing_waste));
  const [goodPiecesText, setGoodPiecesText] = useState(String(batch.good_pieces));
  const [autoGood, setAutoGood] = useState(true);

  const preview = useMemo(
    () =>
      previewGlazingCounts({
        piecesText,
        pressingWasteText,
        glazingWasteText,
        goodPiecesText,
        minPieces: 0,
        piecesPerSqm: batch.pieces_per_sqm,
      }),
    [piecesText, pressingWasteText, glazingWasteText, goodPiecesText, batch.pieces_per_sqm],
  );

  function updateCount(nextPieces: string, nextPressing: string, nextGlazing: string) {
    setPiecesText(nextPieces);
    setPressingWasteText(nextPressing);
    setGlazingWasteText(nextGlazing);
    if (autoGood) setGoodPiecesText(computeAutoGoodPieces(nextPieces, nextPressing, nextGlazing));
  }

  return (
    <FormDialog
      api={api}
      scope="finishing"
      title={`แก้ยอดชุดชุบ #${batch.id}`}
      path="/glazing-correction"
      size="md"
      intent="warning"
      keyField="request_id"
      submitLabel="ยืนยันแก้ยอดงานชุบ"
      onSaved={onSaved}
      onStale={onStale}
      onClose={onClose}
      build={(form) => {
        const pieces = number(form, "pieces", "จำนวนแผ่นในชุด", 0);
        const pressingWaste = number(form, "pressing_waste", "ปั๊มเสีย", 0);
        const glazingWaste = number(form, "glazing_waste", "ชุบเสีย", 0);
        const goodPieces = number(form, "good_pieces", "ดีพร้อมเผา", 0);
        if (pressingWaste + glazingWaste + goodPieces !== pieces) {
          throw new Error("ผลชุบรวมต้องเท่ากับจำนวนแผ่นในชุด");
        }
        return {
          batch_id: batch.id,
          pieces,
          pressing_waste: pressingWaste,
          glazing_waste: glazingWaste,
          good_pieces: goodPieces,
          reason: formText(form, "reason"),
        };
      }}
    >
      <p className="helper">
        {batch.customer_reference} · {batch.color_name}
        {finishingProductName(batch) ? ` · ${finishingProductName(batch)}` : ""}
      </p>
      <div className="form-grid">
        <Field
          name="pieces"
          label="จำนวนแผ่นในชุด"
          type="number"
          min={0}
          step={1}
          value={piecesText}
          onChange={(event) => updateCount(event.target.value, pressingWasteText, glazingWasteText)}
          required
        />
        <Field
          name="pressing_waste"
          label="ปั๊มเสีย (แผ่น)"
          type="number"
          min={0}
          step={1}
          value={pressingWasteText}
          onChange={(event) => updateCount(piecesText, event.target.value, glazingWasteText)}
          required
        />
        <Field
          name="glazing_waste"
          label="ชุบเสีย (แผ่น)"
          type="number"
          min={0}
          step={1}
          value={glazingWasteText}
          onChange={(event) => updateCount(piecesText, pressingWasteText, event.target.value)}
          required
        />
        <Field
          name="good_pieces"
          label={autoGood ? "ดีพร้อมเผา (คำนวณอัตโนมัติ)" : "ดีพร้อมเผา (กำหนดเอง)"}
          type="number"
          min={0}
          step={1}
          value={goodPiecesText}
          onChange={(event) => {
            setAutoGood(false);
            setGoodPiecesText(event.target.value);
          }}
          required
        />
      </div>
      <GlazingCountPreviewBox preview={preview} minPieces={0} />
      <Field name="reason" label="เหตุผลที่แก้ยอด" required />
    </FormDialog>
  );
}

function IssueDetailModal({
  issue,
  types,
  batches,
  orderTitle,
  canGlaze,
  canPrepare,
  onRecord,
  onConfirm,
  onClose,
}: {
  issue: Issue;
  types: readonly FinishingTile[];
  batches: readonly Batch[];
  orderTitle: string;
  canGlaze: boolean;
  canPrepare: boolean;
  onRecord: () => void;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const status = glazingIssueStatus(issue);
  const fromBisque = isBisqueQueueItem(issue);
  const relatedBatches = batches.filter((batch) =>
    fromBisque ? batch.bisque_output_id === issue.bisque_output_id : batch.issue_id === issue.id,
  );
  return (
    <Modal title={`${queueItemTitle(issue)} · ${issue.customer_reference || orderTitle}`} onClose={onClose} size="md">
      <div className="raw-clay-detail-body">
        <div className="pressing-badge-row">
          <IssueStatusPill status={status} />
          {fromBisque ? (
            <span className="badge bisque-badge">ผ่านบรีสแล้ว (รอบ #{issue.bisque_round_id ?? "?"})</span>
          ) : null}
        </div>
        <Facts
          values={{
            "ใบสั่งผลิต": orderTitle,
            "สินค้า / ประเภทดิน": finishingTileName(types, issue.type_id, issue.clay, issue),
            "สีเคลือบ": issue.color_name ?? "รอระบุสีเคลือบ",
            ...(fromBisque ? { "ยอดแผ่นบรีสดี": `${count(issue.net_pieces)} แผ่น` } : { "ยอดเบิกสุทธิ": `${count(issue.net_pieces)} แผ่น` }),
            "คงเหลือรอชุบ":
              status === "ready" || status === "done"
                ? `${count(issue.unglazed_pieces)} แผ่น`
                : status === "needs_confirm"
                  ? "รอตรวจยืนยันยอด"
                  : "รอเติมข้อมูลใบสั่ง",
            "ชุดชุบที่บันทึกแล้ว": relatedBatches.length ? `${count(relatedBatches.length)} ชุด` : "ยังไม่มี",
          }}
        />
        {status === "needs_confirm" ? (
          <p className="helper">ใบเบิกนี้รอตรวจยืนยันยอดค้างก่อนจึงจะบันทึกชุดชุบได้</p>
        ) : status === "needs_order" ? (
          <p className="helper">กรุณาเติมข้อมูลใบสั่งผลิต (เช่น สีเคลือบหรือยอดสั่ง) ในหน้างานปั๊มก่อนบันทึกงานชุบ</p>
        ) : null}
        <div className="raw-clay-detail-actions">
          <button type="button" className="button secondary" onClick={onClose}>ปิดหน้าต่าง</button>
          {status === "ready" && canGlaze ? (
            <button type="button" className="button primary" onClick={onRecord}>
              ＋ บันทึกชุดชุบ
            </button>
          ) : status === "needs_confirm" && canPrepare ? (
            <button type="button" className="button warning" onClick={onConfirm}>
              ยืนยันยอดใบเบิกค้าง
            </button>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}

function BatchDetailModal({
  batch,
  canCorrect,
  onCorrect,
  onClose,
}: {
  batch: Batch;
  canCorrect: boolean;
  onCorrect: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title={`ชุดชุบ #${batch.id} · ${batch.customer_reference}`} onClose={onClose} size="md">
      <div className="raw-clay-detail-body">
        {batch.from_bisque ? (
          <div className="pressing-badge-row">
            <span className="badge bisque-badge">ผ่านบรีสแล้ว (รอบเตา #{batch.bisque_round_id ?? "?"})</span>
          </div>
        ) : null}
        <Facts
          values={{
            "วันที่ชุบ": batch.worked_on,
            "ต้นทางงานชุบ": batch.from_bisque
              ? `แผ่นบรีสดี (รอบเตา #${batch.bisque_round_id ?? "?"})`
              : `ใบเบิก #${batch.issue_id}`,
            "สินค้า": finishingProductName(batch) || "—",
            "สีเคลือบ": batch.color_name,
            "ผู้ทำงาน": batch.workers.length ? batch.workers.join(", ") : "—",
            "จำนวนแผ่นในชุด": `${count(batch.pieces)} แผ่น`,
            "ปั๊มเสีย": `${count(batch.pressing_waste)} แผ่น`,
            "ชุบเสีย": `${count(batch.glazing_waste)} แผ่น`,
            "ดีพร้อมเผา": `${count(batch.good_pieces)} แผ่น`,
            ...(batch.pieces_per_sqm
              ? { "พื้นที่ชุดชุบ (ตร.ม.)": count(batch.pieces / batch.pieces_per_sqm) }
              : {}),
          }}
        />
        <div className="raw-clay-detail-actions">
          <button type="button" className="button secondary" onClick={onClose}>ปิดหน้าต่าง</button>
          {canCorrect ? (
            <button type="button" className="button warning" onClick={onCorrect}>
              แก้ยอดงานชุบ
            </button>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}

function GlazingWorkspace({
  api,
  data,
  actions,
  activeTab,
  onTabChange,
}: {
  api: Api;
  data: {
    types: FinishingTile[];
    workers: PressingWorker[];
  };
  actions: FinishingActions;
  activeTab?: (typeof tabs)[number]["id"];
  onTabChange?: (tab: (typeof tabs)[number]["id"]) => void;
}) {
  const { toast } = useAlert();
  const [localTab, setLocalTab] = useState<(typeof tabs)[number]["id"]>(activeTab ?? "issues");
  const tab = activeTab ?? localTab;
  const selectTab = (next: (typeof tabs)[number]["id"]) => {
    setLocalTab(next);
    onTabChange?.(next);
  };
  const {
    state: issueFilterState,
    setState: setIssueFilterState,
    restored: issueFiltersRestored,
    clear: clearIssueFilters,
  } = usePersistedScopeState<{ search: string; status: GlazingIssueFilter; page: number }>(
    "glazing.issues",
    { search: "", status: "active", page: 1 },
  );
  const issueSearch = issueFilterState.search;
  const issueStatusFilter = issueFilterState.status;
  const issuePage = issueFilterState.page;
  const setIssueSearch = (next: string) => setIssueFilterState((prev) => ({ ...prev, search: next, page: 1 }));
  const setIssueStatusFilter = (next: GlazingIssueFilter) =>
    setIssueFilterState((prev) => ({ ...prev, status: next, page: 1 }));
  const setIssuePage = (next: number) => setIssueFilterState((prev) => ({ ...prev, page: next }));
  const debouncedIssueSearch = useDebouncedValue(issueSearch, 250);
  const [issuePageSize, setIssuePageSizeRaw] = usePersistedPageSize("glazing.issues", 25, [25, 50, 100]);
  const setIssuePageSize = (next: number) => {
    setIssuePageSizeRaw(next);
    setIssueFilterState((prev) => ({ ...prev, page: 1 }));
  };
  const [issues, setIssues] = useState<Issue[]>([]);
  const [issuesTotal, setIssuesTotal] = useState(0);
  const [issueSummary, setIssueSummary] = useState<IssueSummary | null>(null);
  const [loadingIssues, setLoadingIssues] = useState(true);

  const [defaultBatchFilter] = useState(() => {
    const initRange = resolveQuickRange("30d");
    return {
      search: "",
      preset: "30d" as QuickRangePreset,
      fromDate: initRange.from,
      toDate: initRange.to,
      page: 1,
    };
  });
  const {
    state: batchFilterState,
    setState: setBatchFilterState,
    restored: batchFiltersRestored,
    clear: clearBatchFilters,
  } = usePersistedScopeState("glazing.batches", defaultBatchFilter);
  const batchSearch = batchFilterState.search;
  const batchPreset = batchFilterState.preset;
  const fromDate = batchFilterState.fromDate;
  const toDate = batchFilterState.toDate;
  const batchPage = batchFilterState.page;
  const setBatchSearch = (next: string) => setBatchFilterState((prev) => ({ ...prev, search: next, page: 1 }));
  const setBatchPreset = (next: QuickRangePreset) => setBatchFilterState((prev) => ({ ...prev, preset: next, page: 1 }));
  const setFromDate = (next: string) => setBatchFilterState((prev) => ({ ...prev, fromDate: next, page: 1 }));
  const setToDate = (next: string) => setBatchFilterState((prev) => ({ ...prev, toDate: next, page: 1 }));
  const setBatchPage = (next: number) => setBatchFilterState((prev) => ({ ...prev, page: next }));
  const debouncedBatchSearch = useDebouncedValue(batchSearch, 250);
  const [batchPageSize, setBatchPageSizeRaw] = usePersistedPageSize("glazing.batches", 50, [25, 50, 100]);
  const setBatchPageSize = (next: number) => {
    setBatchPageSizeRaw(next);
    setBatchFilterState((prev) => ({ ...prev, page: 1 }));
  };
  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchesTotal, setBatchesTotal] = useState(0);
  const [batchSummary, setBatchSummary] = useState<BatchSummary | null>(null);
  const [loadingBatches, setLoadingBatches] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [recordIssueId, setRecordIssueId] = useState<number | null>(null);
  const [detailIssueId, setDetailIssueId] = useState<number | null>(null);
  const [detailBatchId, setDetailBatchId] = useState<number | null>(null);
  const [correctBatchId, setCorrectBatchId] = useState<number | null>(null);

  const canGlaze = actions.can("glaze");
  const canPrepare = actions.can("prepare");
  const canCorrect = actions.can("correct");

  useEffect(() => {
    let active = true;
    setLoadingIssues(true);
    const serverStatus = issueStatusFilter === "done" ? "done" : issueStatusFilter === "all" ? "all" : "active";
    const params = new URLSearchParams({
      page: String(issuePage),
      pageSize: String(issuePageSize),
      status: serverStatus,
    });
    if (debouncedIssueSearch.trim()) params.set("q", debouncedIssueSearch.trim());
    api<{ items: Issue[]; total: number; summary?: IssueSummary }>(`/finishing/issues?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        const refined = issueStatusFilter === "ready"
          ? res.items.filter((i) => glazingIssueStatus(i) === "ready")
          : issueStatusFilter === "pending_prep"
            ? res.items.filter((i) => glazingIssueStatus(i) === "needs_confirm" || glazingIssueStatus(i) === "needs_order")
            : res.items;
        setIssues(refined);
        setIssuesTotal(res.total);
        if (res.summary) setIssueSummary(res.summary);
      })
      .catch(() => {})
      .finally(() => { if (active) setLoadingIssues(false); });
    return () => { active = false; };
  }, [api, issuePage, issuePageSize, issueStatusFilter, debouncedIssueSearch, reloadNonce]);

  useEffect(() => {
    let active = true;
    setLoadingBatches(true);
    const params = new URLSearchParams({
      page: String(batchPage),
      pageSize: String(tab === "batches" ? batchPageSize : 1),
    });
    if (tab === "batches") {
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);
      if (debouncedBatchSearch.trim()) params.set("q", debouncedBatchSearch.trim());
    }
    api<{ items: Batch[]; total: number; summary?: BatchSummary }>(`/finishing/glazing?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        if (tab === "batches") {
          setBatches(res.items);
          setBatchesTotal(res.total);
        }
        if (res.summary) setBatchSummary(res.summary);
      })
      .catch(() => {})
      .finally(() => { if (active) setLoadingBatches(false); });
    return () => { active = false; };
  }, [api, tab, batchPage, batchPageSize, fromDate, toDate, debouncedBatchSearch, reloadNonce]);

  const colorIssuesCount = (issueSummary?.activeCount ?? 0) + (issueSummary?.doneCount ?? 0);
  const filteredIssues = issues;
  const filteredBatches = batches;

  const recordIssue = recordIssueId === null ? null : issues.find((item) => item.id === recordIssueId) ?? null;
  const detailIssue = detailIssueId === null ? null : issues.find((item) => item.id === detailIssueId) ?? null;
  const detailBatch = detailBatchId === null ? null : batches.find((item) => item.id === detailBatchId) ?? null;
  const correctBatch = correctBatchId === null ? null : batches.find((item) => item.id === correctBatchId) ?? null;

  const hasIssueFilter = Boolean(issueSearch.trim() || issueStatusFilter !== "all");
  const hasBatchFilter = Boolean(batchSearch.trim() || fromDate || toDate);

  function openConfirmIssue(issue: Issue) {
    actions.open(
      `ยืนยันยอดใบเบิกค้าง #${issue.id}`,
      "/confirm-issue",
      (form) => ({ issue_id: issue.id, pieces: number(form, "pieces", "ยอดค้างที่ตรวจแล้ว") }),
      <>
        <p>{actions.orderName(issue.order_id)} · {issue.color_name ?? "รอระบุสีเคลือบ"}</p>
        <NumberField name="pieces" label="ยอดค้างที่ตรวจแล้ว (แผ่น)" max={issue.net_pieces} defaultValue={issue.net_pieces} />
      </>,
      "warning",
    );
  }

  async function refreshAll() {
    await actions.refresh();
    setReloadNonce((n) => n + 1);
  }

  async function onSaved() {
    toast.success("บันทึกข้อมูลเรียบร้อยแล้ว");
    await refreshAll();
  }

  return (
    <>
      <GlazingKpiStrip issueSummary={issueSummary} batchSummary={batchSummary} />

      <div className="pressing-navigation">
        <nav aria-label="เมนูงานชุบเคลือบ">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`button ${tab === item.id ? "tab-selected" : "secondary"}`}
              aria-pressed={tab === item.id}
              onClick={() => selectTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <button type="button" className="button secondary" onClick={() => void refreshAll()}>
          โหลดล่าสุด
        </button>
      </div>

      {tab === "issues" ? (
        <>
          {colorIssuesCount > 0 && (
            <Section title="ค้นหาและตัวกรอง">
              <div className="clay-filters">
                <div className="clay-filter-search">
                  <Field
                    label="เลขใบเบิก / ออเดอร์ / สินค้า / สีเคลือบ"
                    value={issueSearch}
                    placeholder="เช่น OD-104, LT-411, ขาวครีม"
                    onChange={(event) => setIssueSearch(event.target.value)}
                  />
                </div>
                <Choice
                  label="สถานะใบเบิก"
                  name="issue_status_filter"
                  value={issueStatusFilter}
                  onChange={(value) => setIssueStatusFilter(value as GlazingIssueFilter)}
                  options={issueFilterOptions}
                />
              </div>
              <RestoredFilterBanner
                visible={issueFiltersRestored && (Boolean(issueSearch.trim()) || issueStatusFilter !== "active" || issuePage > 1)}
                onClear={clearIssueFilters}
              />
            </Section>
          )}

          <Section
            title={
              colorIssuesCount
                ? `ใบเบิกสำหรับงานชุบ (${count(issuesTotal)} ใบตามเงื่อนไข · ทั้งหมด ${count(colorIssuesCount)} ใบ)`
                : "ใบเบิกสำหรับงานชุบ"
            }
          >
            {!colorIssuesCount && !loadingIssues ? (
              <div className="pressing-empty">
                <p>ยังไม่มีใบเบิกสำหรับงานชุบเคลือบที่ผูกใบสั่งผลิต</p>
              </div>
            ) : !filteredIssues.length && !loadingIssues ? (
              <div className="pressing-empty">
                <p>
                  {issueStatusFilter === "active" && !issueSearch.trim()
                    ? "ไม่มีใบเบิกค้างทำในขณะนี้ — ชุบครบทุกใบแล้ว"
                    : "ไม่พบใบเบิกตามตัวกรองที่เลือก"}
                </p>
                {hasIssueFilter && (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => {
                      setIssueSearch("");
                      setIssueStatusFilter("all");
                    }}
                  >
                    แสดงทุกสถานะ
                  </button>
                )}
              </div>
            ) : (
              <>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>ใบเบิก / ออเดอร์</th>
                      <th>สินค้า / ดิน / สีเคลือบ</th>
                      <th className="num-col">เบิกสุทธิ</th>
                      <th className="num-col">รอชุบ</th>
                      <th>สถานะ</th>
                      <th>จัดการ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredIssues.map((issue) => {
                      const status = glazingIssueStatus(issue);
                      const fromBisque = isBisqueQueueItem(issue);
                      const productTitle = finishingProductName(issue);
                      return (
                        <tr key={fromBisque ? `bisque-${issue.bisque_output_id}` : `issue-${issue.id}`}>
                          <td>
                            <div className="pressing-badge-row">
                              <strong>{queueItemTitle(issue)}</strong>
                              {fromBisque ? (
                                <span className="badge bisque-badge">ผ่านบรีสแล้ว</span>
                              ) : null}
                            </div>
                            <div className="subtext">{issue.customer_reference || actions.orderName(issue.order_id)}</div>
                          </td>
                          <td>
                            <strong>{productTitle || finishingTileName(data.types, issue.type_id, issue.clay)}</strong>
                            <div className="subtext">
                              ดิน{issue.clay} · สีเคลือบ: {issue.color_name ?? "รอระบุสีเคลือบ"}
                            </div>
                          </td>
                          <td className="num-col">{count(issue.net_pieces)}</td>
                          <td className="num-col">
                            {status === "ready" || status === "done" ? (
                              <strong>{count(issue.unglazed_pieces)}</strong>
                            ) : (
                              <span className="subtext">—</span>
                            )}
                          </td>
                          <td><IssueStatusPill status={status} /></td>
                          <td>
                            <div className="pressing-actions pressing-row-actions">
                              {status === "ready" && canGlaze ? (
                                <button
                                  type="button"
                                  className="button primary"
                                  onClick={() => setRecordIssueId(issue.id)}
                                >
                                  บันทึกชุดชุบ
                                </button>
                              ) : status === "needs_confirm" && canPrepare ? (
                                <button
                                  type="button"
                                  className="button warning"
                                  onClick={() => openConfirmIssue(issue)}
                                >
                                  ยืนยันยอดค้าง
                                </button>
                              ) : null}
                              <button
                                type="button"
                                className="button secondary"
                                onClick={() => setDetailIssueId(issue.id)}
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
                page={issuePage}
                pageSize={issuePageSize}
                total={issuesTotal}
                pageSizeOptions={[25, 50, 100]}
                unitLabel="ใบ"
                loading={loadingIssues}
                onPageChange={setIssuePage}
                onPageSizeChange={setIssuePageSize}
              />
              </>
            )}
          </Section>
        </>
      ) : (
        <>
          <Section title="ค้นหาและตัวกรอง">
            <div className="clay-filters">
              <div className="clay-filter-search">
                <Field
                  label="ชุดชุบ # / ออเดอร์ / สีเคลือบ / ผู้ทำงาน"
                  value={batchSearch}
                  placeholder="พิมพ์ชื่อผู้ทำงาน ออเดอร์ หรือสีเคลือบ"
                  onChange={(event) => setBatchSearch(event.target.value)}
                />
              </div>
            </div>
            <div style={{ marginTop: 10 }}>
              <QuickRangeBar
                preset={batchPreset}
                from={fromDate}
                to={toDate}
                onChange={({ preset, from, to }) => {
                  setBatchPreset(preset);
                  setFromDate(from);
                  setToDate(to);
                }}
              />
            </div>
          </Section>

          <Section
            title={`ชุดงานชุบเคลือบ (${count(batchesTotal)} ชุดตามเงื่อนไข · ทั้งหมด ${count(batchSummary?.totalBatches ?? batchesTotal)} ชุด)`}
          >
            {!(batchSummary?.totalBatches ?? batchesTotal) && !loadingBatches ? (
              <div className="pressing-empty">
                <p>ยังไม่มีชุดงานชุบเคลือบ — เลือกใบเบิกในแท็บ “ใบเบิกสำหรับงานชุบ” เพื่อบันทึกชุดแรก</p>
                <button type="button" className="button primary" onClick={() => selectTab("issues")}>
                  ไปที่ใบเบิกสำหรับงานชุบ
                </button>
              </div>
            ) : !filteredBatches.length && !loadingBatches ? (
              <div className="pressing-empty">
                <p>ไม่พบชุดงานชุบเคลือบตามตัวกรอง</p>
                {hasBatchFilter && (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => {
                      setBatchSearch("");
                      setBatchPreset("all");
                      setFromDate("");
                      setToDate("");
                    }}
                  >
                    ค้นหาทั้งหมด (ไม่จำกัดช่วงวันที่)
                  </button>
                )}
              </div>
            ) : (
              <>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>วันที่ชุบ</th>
                      <th>ออเดอร์ / สินค้า</th>
                      <th>สีเคลือบ</th>
                      <th>ผู้ทำงาน</th>
                      <th className="num-col">รับชุบ</th>
                      <th className="num-col">ปั๊มเสีย / ชุบเสีย</th>
                      <th className="num-col">ดีพร้อมเผา</th>
                      <th>จัดการ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBatches.map((batch) => (
                      <tr key={batch.id}>
                        <td>
                          <strong>{batch.worked_on}</strong>
                          <div className="subtext">
                            ชุดชุบ #{batch.id} ·{" "}
                            {batch.from_bisque
                              ? `ผ่านบรีส รอบ #${batch.bisque_round_id ?? "?"}`
                              : `ใบเบิก #${batch.issue_id}`}
                          </div>
                          {batch.from_bisque ? (
                            <span className="badge bisque-badge" style={{ marginTop: 4 }}>ผ่านบรีสแล้ว</span>
                          ) : null}
                        </td>
                        <td>
                          <strong>{batch.customer_reference}</strong>
                          {finishingProductName(batch) ? (
                            <div className="subtext">{finishingProductName(batch)}</div>
                          ) : null}
                        </td>
                        <td>{batch.color_name}</td>
                        <td>{batch.workers.join(", ")}</td>
                        <td className="num-col">{count(batch.pieces)}</td>
                        <td className="num-col">
                          {batch.pressing_waste > 0 || batch.glazing_waste > 0
                            ? `${count(batch.pressing_waste)} / ${count(batch.glazing_waste)}`
                            : <span className="subtext">0 / 0</span>}
                        </td>
                        <td className="num-col">
                          <strong>{count(batch.good_pieces)}</strong>
                          {batch.pieces_per_sqm ? (
                            <div className="subtext">{count(batch.pieces / batch.pieces_per_sqm)} ตร.ม.</div>
                          ) : null}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="button secondary"
                            onClick={() => setDetailBatchId(batch.id)}
                          >
                            เปิด
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                page={batchPage}
                pageSize={batchPageSize}
                total={batchesTotal}
                pageSizeOptions={[25, 50, 100]}
                unitLabel="ชุด"
                loading={loadingBatches}
                onPageChange={setBatchPage}
                onPageSizeChange={setBatchPageSize}
              />
              </>
            )}
          </Section>
        </>
      )}

      {detailIssue && (
        <IssueDetailModal
          issue={detailIssue}
          types={data.types}
          batches={batches}
          orderTitle={actions.orderName(detailIssue.order_id)}
          canGlaze={canGlaze}
          canPrepare={canPrepare}
          onRecord={() => {
            setDetailIssueId(null);
            setRecordIssueId(detailIssue.id);
          }}
          onConfirm={() => {
            setDetailIssueId(null);
            openConfirmIssue(detailIssue);
          }}
          onClose={() => setDetailIssueId(null)}
        />
      )}

      {recordIssue && (
        <RecordGlazingDialog
          api={api}
          issue={recordIssue}
          types={data.types}
          workers={data.workers}
          orderTitle={actions.orderName(recordIssue.order_id)}
          onSaved={onSaved}
          onStale={actions.refresh}
          onClose={() => setRecordIssueId(null)}
        />
      )}

      {detailBatch && (
        <BatchDetailModal
          batch={detailBatch}
          canCorrect={canCorrect}
          onCorrect={() => {
            setDetailBatchId(null);
            setCorrectBatchId(detailBatch.id);
          }}
          onClose={() => setDetailBatchId(null)}
        />
      )}

      {correctBatch && (
        <CorrectGlazingDialog
          api={api}
          batch={correctBatch}
          onSaved={onSaved}
          onStale={actions.refresh}
          onClose={() => setCorrectBatchId(null)}
        />
      )}
    </>
  );
}

export default function GlazingPage({
  api,
  user,
  activeTab,
  onTabChange,
}: {
  api: Api;
  user: SessionUser;
  activeTab?: (typeof tabs)[number]["id"];
  onTabChange?: (tab: (typeof tabs)[number]["id"]) => void;
}) {
  return (
    <FinishingPage api={api} user={user} resources={resources} hideNavigation>
      {(data, actions) => (
        <GlazingWorkspace
          api={api}
          data={data}
          actions={actions}
          activeTab={activeTab}
          onTabChange={onTabChange}
        />
      )}
    </FinishingPage>
  );
}
