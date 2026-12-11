'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { splitAlertCopy } from '../../lib/alerts';
import type { QuickRangePreset } from '../../lib/pagination';
import type { Api, SessionUser } from '../../lib/types';
import {
  canRawClay,
  displayClayTime,
  displayClayWeight,
  localClayTime,
  nowClayTime,
  statusLabels,
} from '../../lib/raw-clay';
import {
  formatSignedClayWeight,
  milledPileKey,
  milledWeightPreview,
  millingKindLabels,
  millingRequestEnvelope,
  millingVariancePreview,
  readMillingForm,
  type MillingCommand,
  type MillingCorrectionPreview,
  type MillingDocument,
  type MillingKind,
  type MillingMovement,
  type MillingPile,
  type MillingRequestEnvelope,
  type MillingRevision,
  type MillingState,
  type MillingStock,
  type PendingRawIssue,
} from '../../lib/raw-clay-milling';
import {
  clearScopedState,
  getActiveWorkspaceContext,
  readPageSizePref,
  readScopedState,
  writePageSizePref,
  writeScopedState,
} from '../../lib/workspace-state';
import { InlineAlert } from '../alert/inline-alert';
import { scrollFormToAlert, useAlert } from '../alert/provider';
import { Field } from '../fields';
import { Choice, Facts, Modal, Section } from '../pressing/shared';
import { EmployeePicker } from '../ui/employee-picker';
import { normalizeEmployeeOption } from '../../lib/employee-selection';
import { PaginationBar, QuickRangeBar } from '../ui/pagination';
import { RestoredFilterBanner } from '../ui/restored-filter-banner';

type MillingDetail = {
  revision: number;
  document: MillingDocument;
  history: MillingRevision[];
  currentMovement: MillingMovement | null;
  currentMovements: MillingMovement[];
  movementHistory: {
    sourceDocumentId: number;
    version: number;
    actor: string;
    at: string;
    reason: string;
    movement: MillingMovement;
  }[];
};

type MillingEditor = {
  kind: MillingKind;
  document?: MillingDocument;
  revision: number;
  prefillPile?: MillingPile;
  prefillSources?: PendingRawIssue[];
};

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

function Clock24h({
  name,
  label,
  value = '',
  onChanged,
}: {
  name: string;
  label: string;
  value?: string;
  onChanged?: () => void;
}) {
  const [date, setDate] = useState(value.slice(0, 10));
  const [hour, setHour] = useState(value.slice(11, 13));
  const [minute, setMinute] = useState(value.slice(14, 16));
  const setTime = (next: string) => {
    setDate(next.slice(0, 10));
    setHour(next.slice(11, 13));
    setMinute(next.slice(14, 16));
    onChanged?.();
  };
  return (
    <div className="clock-box">
      <div className="clock-head">
        <span className="clock-label">{label}</span>
        <div className="clock-actions">
          <button
            type="button"
            className="button secondary"
            onClick={() => setTime(nowClayTime())}
          >
            เวลาปัจจุบัน
          </button>
        </div>
      </div>
      <div className="clock-grid">
        <Field
          label="วันที่"
          type="date"
          name={`${name}_date`}
          value={date}
          required
          onChange={(e) => {
            setDate(e.target.value);
            onChanged?.();
          }}
        />
        <label className="field">
          <span>ชม. (00–23)</span>
          <select
            name={`${name}_hour`}
            value={hour}
            required
            onChange={(e) => {
              setHour(e.target.value);
              onChanged?.();
            }}
          >
            <option value="">—</option>
            {HOURS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>นาที (00–59)</span>
          <select
            name={`${name}_minute`}
            value={minute}
            required
            onChange={(e) => {
              setMinute(e.target.value);
              onChanged?.();
            }}
          >
            <option value="">—</option>
            {MINUTES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

function WeightField({
  name,
  label,
  value,
  onWeight,
  onUnit,
}: {
  name: string;
  label: string;
  value: string;
  onWeight?: (val: string) => void;
  onUnit?: (val: string) => void;
}) {
  return (
    <div className="weight-row">
      <Field
        label={label}
        name={name}
        inputMode="decimal"
        defaultValue={value}
        onChange={onWeight ? (e) => onWeight(e.target.value) : undefined}
      />
      <label className="field">
        <span>หน่วย</span>
        <select
          name={`${name}_unit`}
          defaultValue="kg"
          onChange={onUnit ? (e) => onUnit(e.target.value) : undefined}
        >
          <option value="kg">กิโลกรัม</option>
          <option value="t">ตัน</option>
        </select>
      </label>
    </div>
  );
}

function StatusPill({ status }: { status: MillingDocument['status'] }) {
  return (
    <span className={`status-pill ${status}`}>
      <i className="status-dot" aria-hidden="true" />
      {statusLabels[status]}
    </span>
  );
}

function clayLabel(
  state: Pick<MillingState, 'clay_types' | 'clay_colors'>,
  typeId: number,
  colorId: number | null,
): string {
  const type = state.clay_types.find((t) => t.id === typeId)?.name ?? `#${typeId}`;
  const color = colorId
    ? state.clay_colors.find((c) => c.id === colorId)?.name ?? `#${colorId}`
    : '';
  return color ? `${type} · ${color}` : type;
}

function sumWeightStrings(values: string[]): string {
  let totalG = 0n;
  for (const v of values) {
    if (!/^\d+(\.\d{1,3})?$/.test(v)) continue;
    const [w, f = ''] = v.split('.');
    totalG += BigInt(w) * 1000n + BigInt(f.padEnd(3, '0'));
  }
  return `${totalG / 1000n}.${String(totalG % 1000n).padStart(3, '0')}`;
}

function MillingFormModal({
  editor,
  state,
  busy,
  error,
  conflict,
  canConfirm,
  onClose,
  onSave,
  onPreview,
}: {
  editor: MillingEditor;
  state: MillingState;
  busy: boolean;
  error: string;
  conflict: boolean;
  canConfirm: boolean;
  onClose: () => void;
  onSave: (cmd: MillingCommand) => Promise<boolean>;
  onPreview: (cmd: MillingCommand) => Promise<MillingCorrectionPreview | null>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { toast, clearToasts } = useAlert();
  const scope = 'milling-form';
  const doc = editor.document;
  const data = doc?.data;
  const correcting = doc?.status === 'confirmed';

  const sourceList = useMemo(() => {
    if (editor.kind !== 'batch') return [];
    if (editor.prefillSources?.length) return editor.prefillSources;
    if (data?.sources?.length) {
      return data.sources.map((s) => ({
        issueId: s.issueId,
        issueNumber: s.issueNumber,
        occurredAt: s.issuedAt,
        clayTypeId: data.clayTypeId,
        clayColorId: data.clayColorId ?? null,
        clayTypeName: data.clayTypeName ?? clayLabel(state, data.clayTypeId, data.clayColorId),
        clayColorName: data.clayColorName ?? null,
        supplierId: s.supplierId,
        supplierName: s.supplierName,
        employeeId: s.employeeId,
        employeeName: s.employeeName,
        quantityKg: s.issuedKg,
        notes: '',
      }));
    }
    return [];
  }, [data, editor.kind, editor.prefillSources, state]);

  const sourceIssueIds = useMemo(() => sourceList.map((s) => s.issueId), [sourceList]);
  const expectedInputKg = useMemo(
    () => (data?.inputKg && !editor.prefillSources?.length ? data.inputKg : sumWeightStrings(sourceList.map((s) => s.quantityKg))),
    [data?.inputKg, editor.prefillSources, sourceList],
  );
  const latestSourceIssuedAt = useMemo(() => {
    let best = '';
    let bestMs = -Infinity;
    for (const s of sourceList) {
      const ms = Date.parse(s.occurredAt);
      if (Number.isFinite(ms) && ms > bestMs) {
        bestMs = ms;
        best = s.occurredAt;
      }
    }
    return best;
  }, [sourceList]);

  const initialTypeId = String(
    sourceList[0]?.clayTypeId ?? data?.clayTypeId ?? editor.prefillPile?.clayTypeId ?? '',
  );
  const initialColorId = String(
    sourceList[0]?.clayColorId ?? data?.clayColorId ?? editor.prefillPile?.clayColorId ?? '',
  );
  const slotEmployees = useMemo(
    () =>
      state.selectableEmployees?.[editor.kind] ??
      state.employees.filter((e) => e.active).map((e) => normalizeEmployeeOption(e)),
    [editor.kind, state.employees, state.selectableEmployees],
  );
  const slotRule = state.slotRules?.[editor.kind] ?? null;

  const initialEmployeeId = useMemo<number | null>(() => {
    if (data?.employeeId) return data.employeeId;
    const suggested = sourceList[0]?.employeeId;
    if (suggested && slotEmployees.some((e) => e.id === suggested)) return suggested;
    return null;
  }, [data?.employeeId, slotEmployees, sourceList]);

  const [employeeId, setEmployeeId] = useState<number | null>(initialEmployeeId);
  const existingEmpMeta = data?.employeeId
    ? state.employees.find((e) => e.id === data.employeeId)
    : undefined;

  const [typeId, setTypeId] = useState(initialTypeId);
  const [colorId, setColorId] = useState(initialColorId);
  const [weightInput, setWeightInput] = useState(
    editor.kind === 'batch'
      ? (data?.outputKg ?? expectedInputKg)
      : editor.kind === 'issue'
        ? (data?.quantityKg ?? '')
        : (data?.countedKg ?? ''),
  );
  const [unit, setUnit] = useState('kg');
  const [localError, setLocalError] = useState('');
  const [saving, setSaving] = useState(false);
  const [review, setReview] = useState<{ result: MillingCorrectionPreview; signature: string } | null>(null);

  const locked = busy || saving;
  const reviewed = review?.result.revision === editor.revision && !conflict ? review : null;
  const colored = state.clay_types.find((t) => t.id === Number(typeId))?.code === 'COLORED';

  const variancePrev = useMemo(() => {
    if (editor.kind !== 'batch') return null;
    return millingVariancePreview(expectedInputKg, weightInput, unit);
  }, [editor.kind, expectedInputKg, unit, weightInput]);

  const stockPrev = useMemo(() => {
    if (editor.kind === 'batch' || correcting || !typeId || (colored && !colorId)) return null;
    return milledWeightPreview(
      state.stock,
      { clayTypeId: Number(typeId), clayColorId: colored ? Number(colorId) : null },
      editor.kind,
      weightInput,
      unit,
    );
  }, [colored, colorId, correcting, editor.kind, state.stock, typeId, unit, weightInput]);

  useEffect(() => () => clearToasts(scope), [clearToasts]);
  useEffect(() => {
    if (!error) return;
    scrollFormToAlert(formRef.current);
    const copy = splitAlertCopy(error, 'บันทึกไม่สำเร็จ');
    if (conflict) toast.warning(copy.title, copy.detail, { scope });
    else toast.error(copy.title, copy.detail, { scope });
  }, [conflict, error, toast]);

  const activeError = localError || error;
  const close = () => {
    clearToasts(scope);
    onClose();
  };

  return (
    <Modal
      title={`${correcting ? 'แก้ไข' : doc ? 'แก้ร่าง' : 'เพิ่ม'}${millingKindLabels[editor.kind]}${doc ? ` · ${doc.number}` : ''}`}
      onClose={close}
      busy={locked}
      guardDismissal
      size={editor.kind === 'batch' ? 'lg' : 'md'}
    >
      <form
        ref={formRef}
        noValidate
        onChange={() => setReview(null)}
        onSubmit={async (e) => {
          e.preventDefault();
          if (locked || conflict) return;
          setLocalError('');
          clearToasts(scope);
          setSaving(true);
          try {
            const formData = new FormData(
              e.currentTarget,
              (e.nativeEvent as SubmitEvent).submitter,
            );
            const submitAction = String(formData.get('submitAction') ?? 'save');
            const action: MillingCommand['action'] = correcting
              ? 'correct'
              : submitAction === 'confirm'
                ? 'confirm'
                : 'save';
            const next = readMillingForm(formData, editor.kind, action !== 'save', colored, {
              sourceIssueIds,
              expectedInputKg,
              latestSourceIssuedAt,
              original: correcting ? data : undefined,
            });
            const reason = String(formData.get('reason') ?? '').trim();
            if (correcting && !reason) {
              throw Error('กรุณาระบุเหตุผลการแก้ไขฉบับยืนยัน');
            }
            const command: MillingCommand = {
              action,
              payload: {
                kind: editor.kind,
                ...(doc ? { id: doc.id } : {}),
                data: next,
                ...(correcting ? { reason } : {}),
              },
            };
            if (correcting) {
              const signature = JSON.stringify(command);
              if (reviewed?.signature !== signature || submitAction === 'preview') {
                setReview(null);
                const result = await onPreview(command);
                if (result?.revision === editor.revision) {
                  setReview({ result, signature });
                }
                return;
              }
            }
            if (await onSave(command)) close();
          } catch (cause) {
            const msg = cause instanceof Error ? cause.message : 'บันทึกไม่สำเร็จ';
            setLocalError(msg);
            scrollFormToAlert(formRef.current);
            const copy = splitAlertCopy(msg, 'บันทึกไม่สำเร็จ');
            toast.error(copy.title, copy.detail, { scope });
          } finally {
            setSaving(false);
          }
        }}
      >
        <div className="modal-body">
          {activeError ? (
            <InlineAlert
              tone={!localError && conflict ? 'warning' : 'error'}
              {...splitAlertCopy(activeError, 'บันทึกไม่สำเร็จ')}
            />
          ) : null}

          <fieldset className="pressing-fieldset" disabled={locked}>
            {editor.kind === 'batch' ? (
              <section className="form-section">
                <span className="form-section-title">
                  ใบเบิกเข้าโม่ต้นทาง ({sourceList.length} รายการ · รวม{' '}
                  {displayClayWeight(expectedInputKg)})
                </span>
                <input type="hidden" name="clayTypeId" value={typeId} />
                <input type="hidden" name="clayColorId" value={colorId} />
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>เลขใบเบิก</th>
                        <th>เวลาเบิก (24 ชม.)</th>
                        <th>ประเภทดิน</th>
                        <th>ผู้ขาย</th>
                        <th>ผู้เบิก</th>
                        <th className="num-col">น้ำหนักเบิก</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sourceList.map((src) => (
                        <tr key={src.issueId}>
                          <td className="whitespace-nowrap">
                            <strong>{src.issueNumber}</strong>
                          </td>
                          <td className="whitespace-nowrap">{displayClayTime(src.occurredAt)}</td>
                          <td>
                            {src.clayTypeName}
                            {src.clayColorName ? ` · ${src.clayColorName}` : ''}
                          </td>
                          <td>{src.supplierName}</td>
                          <td>{src.employeeName}</td>
                          <td className="num-col">
                            <strong>{displayClayWeight(src.quantityKg)}</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="helper">
                  เมื่อยืนยันผลโม่แล้ว น้ำหนักหลังโม่จะรวมเข้ากองดินโม่แล้วของประเภทดินเดียวกัน (ไม่แยกตามผู้ขาย)
                </p>
              </section>
            ) : (
              <section className="form-section">
                <span className="form-section-title">กองดินโม่แล้วและผู้ปฏิบัติงาน</span>
                <div className="form-grid">
                  <Choice
                    name="clayTypeId"
                    label="ประเภทดิน"
                    value={typeId}
                    onChange={(v) => {
                      setTypeId(v);
                      setColorId('');
                    }}
                    options={state.clay_types
                      .filter((t) => t.active || t.id === data?.clayTypeId)
                      .map((t) => ({ value: t.id, label: t.name }))}
                  />
                  {colored ? (
                    <Choice
                      name="clayColorId"
                      label="สีดิน"
                      value={colorId}
                      onChange={setColorId}
                      options={state.clay_colors
                        .filter((c) => c.active || c.id === data?.clayColorId)
                        .map((c) => ({ value: c.id, label: c.name }))}
                    />
                  ) : null}
                  <EmployeePicker
                    name="employeeId"
                    label={editor.kind === 'issue' ? 'ผู้เบิกดินโม่ไปปั๊มจริง' : 'ผู้ตรวจนับจริง'}
                    options={slotEmployees}
                    rule={slotRule}
                    value={employeeId}
                    onChange={(nextId) => {
                      setEmployeeId(nextId);
                      setReview(null);
                    }}
                    emptyLabel="กรุณาเลือกพนักงาน"
                    allowClear={!correcting}
                    historicalFallback={
                      data?.employeeId
                        ? {
                            name: data.employeeName ?? existingEmpMeta?.name,
                            code: existingEmpMeta?.code,
                            position_name: existingEmpMeta?.position_name,
                          }
                        : undefined
                    }
                  />
                </div>
              </section>
            )}

            <section className="form-section">
              <span className="form-section-title">
                {editor.kind === 'batch'
                  ? 'ผลการโม่ดินและส่วนต่างน้ำหนัก'
                  : editor.kind === 'issue'
                    ? 'น้ำหนักเบิกและเวลาหน้างาน (24 ชม.)'
                    : 'ยอดตรวจนับจริงและเหตุผล'}
              </span>

              {editor.kind === 'batch' ? (
                <EmployeePicker
                  name="employeeId"
                  label="ผู้ปฏิบัติงานโม่จริง"
                  options={slotEmployees}
                  rule={slotRule}
                  value={employeeId}
                  onChange={(nextId) => {
                    setEmployeeId(nextId);
                    setReview(null);
                  }}
                  emptyLabel="กรุณาเลือกผู้ปฏิบัติงานโม่"
                  allowClear={!correcting}
                  historicalFallback={
                    data?.employeeId
                      ? {
                          name: data.employeeName ?? existingEmpMeta?.name,
                          code: existingEmpMeta?.code,
                          position_name: existingEmpMeta?.position_name,
                        }
                      : undefined
                  }
                />
              ) : null}

              {editor.kind !== 'adjustment' ? (
                <Clock24h
                  name="occurredAt"
                  label={
                    editor.kind === 'batch'
                      ? 'วันเวลาโม่เสร็จ (เวลาไทย 24 ชม.)'
                      : 'วันเวลาเบิกดินโม่ไปปั๊ม (เวลาไทย 24 ชม.)'
                  }
                  value={localClayTime(data?.occurredAt) || nowClayTime()}
                  onChanged={() => setReview(null)}
                />
              ) : !correcting ? (
                <p className="helper">
                  ยืนยันยอดตรวจนับจริง ณ เวลายืนยันปัจจุบัน (ระบบคงค่านับนี้ตามกติกา Q21 เมื่อแก้เอกสารก่อนหน้า)
                </p>
              ) : null}

              {editor.kind === 'batch' ? (
                <>
                  <WeightField
                    name="outputKg"
                    label="น้ำหนักที่ได้หลังโม่จริง"
                    value={data?.outputKg ?? expectedInputKg}
                    onWeight={setWeightInput}
                    onUnit={setUnit}
                  />
                  {variancePrev && (variancePrev.error || variancePrev.varianceKg !== null) ? (
                    <InlineAlert
                      tone={
                        variancePrev.error
                          ? 'error'
                          : variancePrev.needsReason
                            ? 'warning'
                            : 'info'
                      }
                      title={
                        variancePrev.error
                          ? 'น้ำหนักไม่ถูกต้อง'
                          : `ส่วนต่างจากการโม่: ${formatSignedClayWeight(variancePrev.varianceKg!)}`
                      }
                      detail={
                        variancePrev.error
                          ? variancePrev.error
                          : variancePrev.needsReason
                            ? `เบิกเข้าโม่ ${displayClayWeight(expectedInputKg)} → โม่ได้ ${displayClayWeight(variancePrev.outputKg!)} · กรุณาระบุเหตุผลส่วนต่างด้านล่าง`
                            : `น้ำหนักหลังโม่ตรงกับยอดเบิกเข้าโม่ (${displayClayWeight(expectedInputKg)})`
                      }
                    />
                  ) : null}
                  <Field
                    label={
                      variancePrev?.needsReason
                        ? 'เหตุผลส่วนต่างจากการโม่ (บังคับระบุ)'
                        : 'เหตุผลส่วนต่างจากการโม่ (ถ้ามี)'
                    }
                    name="varianceReason"
                    defaultValue={data?.varianceReason ?? ''}
                    placeholder="เช่น เติมน้ำผสมดิน, กาก/ตะกอนทิ้ง, เติมเศษดินคืน, หกหล่นหน้าเครื่อง"
                    required={Boolean(variancePrev?.needsReason)}
                  />
                </>
              ) : null}

              {editor.kind === 'issue' ? (
                <WeightField
                  name="quantityKg"
                  label="น้ำหนักเบิกดินโม่ไปปั๊ม"
                  value={data?.quantityKg ?? ''}
                  onWeight={setWeightInput}
                  onUnit={setUnit}
                />
              ) : null}

              {editor.kind === 'adjustment' ? (
                <>
                  <WeightField
                    name="countedKg"
                    label="คงเหลือดินโม่แล้วที่ตรวจนับจริง"
                    value={data?.countedKg ?? ''}
                    onWeight={setWeightInput}
                    onUnit={setUnit}
                  />
                  <Field
                    label="เหตุผลปรับยอด (บังคับระบุ)"
                    name="adjustmentReason"
                    defaultValue={data?.reason ?? ''}
                    placeholder="เช่น ยอดตั้งต้นดินโม่แล้ว, ตรวจนับกองจริง, ความชื้น/ระเหย"
                    required
                  />
                </>
              ) : null}

              {stockPrev ? (
                <InlineAlert
                  tone={stockPrev.error ? 'error' : 'info'}
                  title={`กองดินโม่แล้ว · ${clayLabel(state, Number(typeId), colored ? Number(colorId) : null)}`}
                  detail={`คงเหลือปัจจุบัน ${displayClayWeight(stockPrev.before)}${stockPrev.after !== null ? ` · คาดว่าคงเหลือ ${displayClayWeight(stockPrev.after)}` : ''}`}
                >
                  {stockPrev.error ? (
                    <p>
                      <strong>{stockPrev.error}</strong>
                    </p>
                  ) : null}
                </InlineAlert>
              ) : null}

              <Field
                label="หมายเหตุ"
                name="notes"
                maxLength={1000}
                defaultValue={data?.notes ?? ''}
                placeholder={
                  editor.kind === 'issue'
                    ? 'เช่น เบิกไปปั๊มรุ่น/โต๊ะใด (ไม่บังคับ)'
                    : 'หมายเหตุเพิ่มเติม (ไม่บังคับ)'
                }
              />

              {correcting ? (
                <Field label="เหตุผลการแก้ไขฉบับยืนยัน" name="reason" required />
              ) : null}
            </section>

            {reviewed ? (
              <section className="form-section">
                <span className="form-section-title">ผลตรวจผลกระทบต่อกองดินโม่แล้วก่อนยืนยันแก้ไข</span>
                {reviewed.result.after.length === 0 ? (
                  <p className="helper">ไม่มีการเปลี่ยนแปลงยอดคงเหลือกองดินโม่แล้ว</p>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>กองดินโม่</th>
                          <th className="num-col">คงเหลือเดิม</th>
                          <th className="num-col">คงเหลือใหม่</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reviewed.result.after.map((afterRow) => {
                          const k = milledPileKey(afterRow);
                          const beforeRow = reviewed.result.before.find(
                            (b) => milledPileKey(b) === k,
                          );
                          return (
                            <tr key={k}>
                              <td>{clayLabel(state, afterRow.clayTypeId, afterRow.clayColorId)}</td>
                              <td className="num-col">
                                {displayClayWeight(beforeRow?.balanceKg ?? '0.000')}
                              </td>
                              <td className="num-col">
                                <strong>{displayClayWeight(afterRow.balanceKg)}</strong>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ) : null}
          </fieldset>
        </div>

        <div className="modal-foot modal-foot-split">
          {!doc ? (
            <span className="modal-foot-hint">
              บันทึกร่างไว้ตรวจภายหลัง หรือกดบันทึกและยืนยันทันทีได้
            </span>
          ) : (
            <span />
          )}
          <div className="modal-foot-actions">
            <button type="button" className="button secondary" disabled={locked} onClick={close}>
              ปิด
            </button>
            <button
              className="button secondary"
              name="submitAction"
              value={correcting && !reviewed ? 'preview' : 'save'}
              disabled={locked || conflict}
            >
              {locked
                ? 'กำลังบันทึก…'
                : correcting
                  ? reviewed
                    ? 'ยืนยันบันทึกฉบับแก้ไข'
                    : 'ตรวจผลก่อนบันทึก'
                  : 'บันทึกร่าง'}
            </button>
            {!correcting && canConfirm ? (
              <button
                className="button primary"
                name="submitAction"
                value="confirm"
                disabled={locked || conflict}
              >
                บันทึกและยืนยัน
              </button>
            ) : null}
          </div>
        </div>
      </form>
    </Modal>
  );
}

export default function MillingPanel({
  api,
  user,
  initialBatchIssueId,
  onInitialBatchConsumed,
  onParentRefreshNeeded,
}: {
  api: Api;
  user: SessionUser;
  initialBatchIssueId?: number | null;
  onInitialBatchConsumed?: () => void;
  onParentRefreshNeeded?: () => void;
}) {
  const { toast, clearToasts } = useAlert();
  const wsCtx = getActiveWorkspaceContext();
  const defaultPersisted = {
    kind: '' as '' | MillingKind,
    search: '',
    status: '',
    clayTypeId: '',
    from: '',
    to: '',
    page: 1,
    rangePreset: 'all' as QuickRangePreset,
  };
  const initialPersisted = readScopedState(
    wsCtx.userId,
    'raw-clay.milling',
    defaultPersisted,
    wsCtx.ttlMs,
  );
  const [persisted, setPersistedRaw] = useState(initialPersisted.value);
  const [filtersRestored, setFiltersRestored] = useState(initialPersisted.restored);
  const setPersisted = (
    updater: (prev: typeof defaultPersisted) => typeof defaultPersisted,
  ) => {
    setPersistedRaw((prev) => {
      const next = updater(prev);
      writeScopedState(
        getActiveWorkspaceContext().userId,
        'raw-clay.milling',
        next,
        defaultPersisted,
      );
      return next;
    });
  };
  const clearFilters = () => {
    clearScopedState(getActiveWorkspaceContext().userId, 'raw-clay.milling');
    setPersistedRaw(defaultPersisted);
    setFiltersRestored(false);
  };

  const [pageSize, setPageSizeRaw] = useState(
    readPageSizePref(wsCtx.userId, 'raw-clay.milling', 25, [25, 50, 100]),
  );
  const setPageSize = (next: number) => {
    setPageSizeRaw(next);
    writePageSizePref(getActiveWorkspaceContext().userId, 'raw-clay.milling', next);
  };
  const [debouncedSearch, setDebouncedSearch] = useState(persisted.search);
  useEffect(() => {
    if (debouncedSearch === persisted.search) return;
    const t = setTimeout(() => setDebouncedSearch(persisted.search), 220);
    return () => clearTimeout(t);
  }, [debouncedSearch, persisted.search]);

  const [state, setState] = useState<MillingState | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [editor, setEditor] = useState<MillingEditor | null>(null);
  const [detail, setDetail] = useState<MillingDetail | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [selectedPendingIds, setSelectedPendingIds] = useState<number[]>([]);

  const latestRef = useRef(0);
  const inFlightRef = useRef(false);
  const pendingReqRef = useRef<MillingRequestEnvelope | null>(null);
  const can = (op: string) => canRawClay(user.permissions, op);

  const refresh = useCallback(async () => {
    const ticket = ++latestRef.current;
    setLoading(true);
    try {
      const query = new URLSearchParams({
        kind: persisted.kind,
        search: debouncedSearch,
        status: persisted.status,
        clayTypeId: persisted.clayTypeId,
        from: persisted.from,
        to: persisted.to,
        page: String(persisted.page),
        pageSize: String(pageSize),
      });
      const res = await api<MillingState>(`/raw-clay/milling/state?${query.toString()}`);
      if (ticket !== latestRef.current) return null;
      setState(res);
      setLoadError('');
      setSelectedPendingIds((prev) =>
        prev.filter((id) => res.pendingIssues.some((item) => item.issueId === id)),
      );
      return res;
    } catch (cause) {
      if (ticket === latestRef.current) {
        setLoadError(cause instanceof Error ? cause.message : 'โหลดข้อมูลงานโม่ดินไม่สำเร็จ');
      }
      return null;
    } finally {
      if (ticket === latestRef.current) setLoading(false);
    }
  }, [
    api,
    debouncedSearch,
    pageSize,
    persisted.clayTypeId,
    persisted.from,
    persisted.kind,
    persisted.page,
    persisted.status,
    persisted.to,
  ]);

  useEffect(() => {
    void refresh();
    return () => {
      latestRef.current++;
    };
  }, [refresh]);

  // If navigated via shortcut from เบิกเข้าโม่ tab, open batch modal pre-filled
  useEffect(() => {
    if (!initialBatchIssueId || !state || editor) return;
    const target = state.pendingIssues.find((item) => item.issueId === initialBatchIssueId);
    if (target) {
      setEditor({ kind: 'batch', revision: state.revision, prefillSources: [target] });
    }
    onInitialBatchConsumed?.();
  }, [editor, initialBatchIssueId, onInitialBatchConsumed, state]);

  const openDetail = async (id: number) => {
    if (inFlightRef.current) return;
    setError('');
    setConflict(false);
    try {
      const res = await api<MillingDetail>(`/raw-clay/milling/documents/${id}`);
      setDetail(res);
      setCancelling(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'โหลดรายละเอียดไม่สำเร็จ');
    }
  };

  const mutate = async (command: MillingCommand, revision: number): Promise<boolean> => {
    if (inFlightRef.current) return false;
    inFlightRef.current = true;
    setBusy(true);
    setError('');
    try {
      const body = { revision, ...command };
      pendingReqRef.current = millingRequestEnvelope(pendingReqRef.current, body);
      const res = await api<{ document: MillingDocument; revision: number }>(
        '/raw-clay/milling/action',
        'POST',
        { ...pendingReqRef.current.body, requestId: pendingReqRef.current.requestId },
      );
      pendingReqRef.current = null;
      setConflict(false);
      setEditor(null);
      setDetail(null);
      clearToasts('milling-form');
      await refresh();
      onParentRefreshNeeded?.();
      toast.success(
        `${millingKindLabels[res.document.kind]} ${res.document.number}`,
        `${statusLabels[res.document.status]}เรียบร้อย`,
      );
      return true;
    } catch (cause) {
      const status = (cause as { status?: number }).status;
      const msg = cause instanceof Error ? cause.message : 'บันทึกไม่สำเร็จ';
      if (status && [400, 401, 403, 404, 409, 422].includes(status)) {
        pendingReqRef.current = null;
        setConflict(status === 409 && /ข้อมูลเปลี่ยนแล้ว|stale/.test(msg));
      }
      setError(msg);
      return false;
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  };

  const previewCorrection = async (
    command: MillingCommand,
    revision: number,
  ): Promise<MillingCorrectionPreview | null> => {
    if (inFlightRef.current) return null;
    inFlightRef.current = true;
    setBusy(true);
    setError('');
    try {
      const res = await api<MillingCorrectionPreview>('/raw-clay/milling/preview', 'POST', {
        revision,
        id: command.payload.id,
        data: command.payload.data,
      });
      return res;
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : 'ตรวจผลก่อนแก้ไขไม่สำเร็จ';
      setConflict((cause as { status?: number }).status === 409 && /ข้อมูลเปลี่ยนแล้ว/.test(msg));
      setError(msg);
      return null;
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  };

  const selectedPendingItems = useMemo(() => {
    if (!state) return [];
    const idSet = new Set(selectedPendingIds);
    return state.pendingIssues.filter((item) => idSet.has(item.issueId));
  }, [selectedPendingIds, state]);

  const selectedClayKey =
    selectedPendingItems.length > 0
      ? milledPileKey({
          clayTypeId: selectedPendingItems[0].clayTypeId,
          clayColorId: selectedPendingItems[0].clayColorId,
        })
      : null;

  const togglePendingSelect = (item: PendingRawIssue) => {
    const key = milledPileKey({ clayTypeId: item.clayTypeId, clayColorId: item.clayColorId });
    setSelectedPendingIds((prev) => {
      if (prev.includes(item.issueId)) return prev.filter((id) => id !== item.issueId);
      if (selectedClayKey && selectedClayKey !== key) return prev;
      return [...prev, item.issueId];
    });
  };

  const totalPendingKg = useMemo(
    () => (state ? sumWeightStrings(state.pendingIssues.map((i) => i.quantityKg)) : '0.000'),
    [state],
  );
  const totalMilledKg = useMemo(
    () => (state ? sumWeightStrings(state.stock.map((s) => s.balanceKg)) : '0.000'),
    [state],
  );

  const hasActiveFilters = Boolean(
    persisted.kind ||
      persisted.search.trim() ||
      persisted.status ||
      persisted.clayTypeId ||
      persisted.rangePreset !== 'all' ||
      persisted.page > 1,
  );

  return (
    <div className="milling-panel-stack">
      {state ? (
        <section className="clay-kpi-grid" aria-label="สรุปสถานะงานโม่ดิน">
          <article className="clay-kpi-card">
            <div>
              <div className="clay-kpi-label">ดินรอโม่ / กำลังโม่</div>
              <div className="clay-kpi-value">
                {Number(totalPendingKg).toLocaleString('th-TH', {
                  minimumFractionDigits: 3,
                  maximumFractionDigits: 3,
                })}
                <span className="clay-kpi-unit">กก.</span>
              </div>
              <div className={`clay-kpi-sub${state.pendingIssues.length > 0 ? ' warn' : ''}`}>
                ค้างรอโม่ {state.pendingIssues.length} ใบเบิกเข้าโม่
              </div>
            </div>
            <span className="clay-kpi-icon warn" aria-hidden="true">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="9" />
                <polyline points="12 7 12 12 15 14" />
              </svg>
            </span>
          </article>

          <article className="clay-kpi-card">
            <div>
              <div className="clay-kpi-label">กองดินโม่แล้วพร้อมเบิกไปปั๊ม</div>
              <div className="clay-kpi-value">
                {Number(totalMilledKg).toLocaleString('th-TH', {
                  minimumFractionDigits: 3,
                  maximumFractionDigits: 3,
                })}
                <span className="clay-kpi-unit">กก.</span>
              </div>
              <div className="clay-kpi-sub">
                {state.stock.length} กอง (รวมตามประเภทดิน / ไม่แยกผู้ขาย)
              </div>
            </div>
            <span className="clay-kpi-icon clay" aria-hidden="true">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 17h18l-2-9H5l-2 9Z" />
                <path d="M2 20h20" />
              </svg>
            </span>
          </article>

          <article className="clay-kpi-card">
            <div>
              <div className="clay-kpi-label">เอกสารงานโม่ตามตัวกรอง</div>
              <div className="clay-kpi-value">
                {state.total}
                <span className="clay-kpi-unit">รายการ</span>
              </div>
              <div className="clay-kpi-sub">
                ยืนยันแล้ว {state.counts.confirmed} · ร่าง {state.counts.draft}
              </div>
            </div>
            <span className="clay-kpi-icon good" aria-hidden="true">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M9 11l3 3L22 4" />
                <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
              </svg>
            </span>
          </article>
        </section>
      ) : null}

      {loadError ? (
        <InlineAlert tone="error" {...splitAlertCopy(loadError, 'โหลดข้อมูลงานโม่ไม่สำเร็จ')} />
      ) : null}
      {error && !editor && !detail ? (
        <InlineAlert tone="error" {...splitAlertCopy(error, 'ไม่สามารถทำรายการได้')} />
      ) : null}

      {state ? (
        <>
          <Section
            title="กองดินโม่แล้วคงเหลือ (รวมไม่แยกผู้ขาย)"
            action={
              <div className="pressing-actions">
                {can('record') ? (
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy || loading}
                    onClick={() => {
                      setError('');
                      setConflict(false);
                      setEditor({ kind: 'issue', revision: state.revision });
                    }}
                  >
                    ＋ เบิกดินโม่ไปปั๊ม
                  </button>
                ) : null}
                {can('adjust') ? (
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy || loading}
                    onClick={() => {
                      setError('');
                      setConflict(false);
                      setEditor({ kind: 'adjustment', revision: state.revision });
                    }}
                  >
                    ปรับยอด / ยอดตั้งต้นดินโม่
                  </button>
                ) : null}
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy || loading}
                  onClick={() => void refresh()}
                >
                  โหลดล่าสุด
                </button>
              </div>
            }
          >
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ประเภทดิน / สีดิน</th>
                    <th className="num-col">โม่ได้สะสม</th>
                    <th className="num-col">ส่วนต่างโม่สุทธิ</th>
                    <th className="num-col">ปรับยอดสุทธิ</th>
                    <th className="num-col">เบิกไปปั๊มสะสม</th>
                    <th className="num-col">คงเหลือพร้อมปั๊ม</th>
                    <th>จัดการ</th>
                  </tr>
                </thead>
                <tbody>
                  {state.stock.map((row) => (
                    <tr key={milledPileKey(row)}>
                      <td>
                        <strong>{clayLabel(state, row.clayTypeId, row.clayColorId)}</strong>
                      </td>
                      <td className="num-col">{displayClayWeight(row.milledKg)}</td>
                      <td className="num-col">{formatSignedClayWeight(row.varianceNetKg)}</td>
                      <td className="num-col">{formatSignedClayWeight(row.adjustmentKg)}</td>
                      <td className="num-col">{displayClayWeight(row.issuedKg)}</td>
                      <td className="num-col">
                        <strong>{displayClayWeight(row.balanceKg)}</strong>
                      </td>
                      <td>
                        <div className="pressing-actions">
                          {can('record') ? (
                            <button
                              type="button"
                              className="button secondary"
                              disabled={busy}
                              onClick={() => {
                                setError('');
                                setConflict(false);
                                setEditor({
                                  kind: 'issue',
                                  revision: state.revision,
                                  prefillPile: {
                                    clayTypeId: row.clayTypeId,
                                    clayColorId: row.clayColorId,
                                  },
                                });
                              }}
                            >
                              เบิกไปปั๊ม
                            </button>
                          ) : null}
                          {can('adjust') ? (
                            <button
                              type="button"
                              className="button secondary"
                              disabled={busy}
                              onClick={() => {
                                setError('');
                                setConflict(false);
                                setEditor({
                                  kind: 'adjustment',
                                  revision: state.revision,
                                  prefillPile: {
                                    clayTypeId: row.clayTypeId,
                                    clayColorId: row.clayColorId,
                                  },
                                });
                              }}
                            >
                              ตรวจนับ
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {state.stock.length === 0 ? (
                    <tr>
                      <td colSpan={7}>
                        ยังไม่มีสต็อกดินโม่แล้ว — กด &ldquo;บันทึกผลโม่&rdquo; จากคิวรอโม่ด้านล่าง หรือบันทึกยอดตั้งต้นดินโม่
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </Section>

          <Section
            title={`คิวใบเบิกเข้าโม่รอโม่ (${state.pendingIssues.length} รายการ)`}
            action={
              can('record') && selectedPendingItems.length > 0 ? (
                <div className="pressing-actions">
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy}
                    onClick={() => {
                      setError('');
                      setConflict(false);
                      setEditor({
                        kind: 'batch',
                        revision: state.revision,
                        prefillSources: selectedPendingItems,
                      });
                    }}
                  >
                    รวมบันทึกผลโม่ ({selectedPendingItems.length} ใบ ·{' '}
                    {displayClayWeight(
                      sumWeightStrings(selectedPendingItems.map((i) => i.quantityKg)),
                    )}
                    )
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() => setSelectedPendingIds([])}
                  >
                    ล้างการเลือก
                  </button>
                </div>
              ) : null
            }
          >
            <p className="helper">
              ใบเบิกเข้าโม่ที่ยืนยันแล้วจะมาแสดงที่นี่ สามารถกดบันทึกผลโม่ทีละใบ หรือติ๊กเลือกหลายใบที่เป็นประเภทดินเดียวกันมารวมโม่รอบเดียวได้
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    {can('record') ? <th style={{ width: 42 }}>เลือก</th> : null}
                    <th>เวลาเบิกเข้าโม่</th>
                    <th>เลขใบเบิก</th>
                    <th>ประเภทดิน / สีดิน</th>
                    <th>ผู้ขายต้นทาง</th>
                    <th className="num-col">น้ำหนักเบิก</th>
                    <th>ผู้เบิกจริง</th>
                    <th>หมายเหตุ</th>
                    <th>ดำเนินการ</th>
                  </tr>
                </thead>
                <tbody>
                  {state.pendingIssues.map((item) => {
                    const checked = selectedPendingIds.includes(item.issueId);
                    const itemKey = milledPileKey({
                      clayTypeId: item.clayTypeId,
                      clayColorId: item.clayColorId,
                    });
                    const incompatible = Boolean(selectedClayKey && selectedClayKey !== itemKey);
                    return (
                      <tr key={item.issueId}>
                        {can('record') ? (
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`เลือกใบเบิก ${item.issueNumber}`}
                              checked={checked}
                              disabled={busy || incompatible}
                              onChange={() => togglePendingSelect(item)}
                            />
                          </td>
                        ) : null}
                        <td className="whitespace-nowrap">{displayClayTime(item.occurredAt)}</td>
                        <td className="whitespace-nowrap">
                          <strong>{item.issueNumber}</strong>
                        </td>
                        <td>
                          {item.clayTypeName}
                          {item.clayColorName ? ` · ${item.clayColorName}` : ''}
                        </td>
                        <td>{item.supplierName}</td>
                        <td className="num-col">
                          <strong>{displayClayWeight(item.quantityKg)}</strong>
                        </td>
                        <td>{item.employeeName}</td>
                        <td>{item.notes || '—'}</td>
                        <td>
                          {can('record') ? (
                            <button
                              type="button"
                              className="button primary"
                              disabled={busy}
                              onClick={() => {
                                setError('');
                                setConflict(false);
                                setEditor({
                                  kind: 'batch',
                                  revision: state.revision,
                                  prefillSources: [item],
                                });
                              }}
                            >
                              บันทึกผลโม่
                            </button>
                          ) : (
                            <span className="status-pill draft">รอโม่</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {state.pendingIssues.length === 0 ? (
                    <tr>
                      <td colSpan={can('record') ? 9 : 8}>
                        ไม่มีใบเบิกเข้าโม่ค้างรอโม่ในตอนนี้
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </Section>

          <Section title="ทะเบียนรายการงานโม่และดินโม่แล้ว">
            <div className="pressing-actions" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
              {(
                [
                  ['', 'ทั้งหมด'],
                  ['batch', millingKindLabels.batch],
                  ['issue', millingKindLabels.issue],
                  ['adjustment', millingKindLabels.adjustment],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k || 'all'}
                  type="button"
                  className={`button ${persisted.kind === k ? 'tab-selected' : 'secondary'}`}
                  aria-pressed={persisted.kind === k}
                  onClick={() => setPersisted((p) => ({ ...p, kind: k, page: 1 }))}
                >
                  {label}
                </button>
              ))}
            </div>

            <QuickRangeBar
              preset={persisted.rangePreset}
              from={persisted.from}
              to={persisted.to}
              showDateInputs={false}
              onChange={(next) =>
                setPersisted((p) => ({
                  ...p,
                  rangePreset: next.preset,
                  from: next.from,
                  to: next.to,
                  page: 1,
                }))
              }
            />
            <RestoredFilterBanner
              visible={filtersRestored && hasActiveFilters}
              onClear={() => {
                clearFilters();
                setDebouncedSearch('');
              }}
            />

            <div className="clay-filters">
              <div className="clay-filter-search">
                <Field
                  label="เลขรายการ / ใบเบิกต้นทาง / ผู้ขาย / เหตุผล"
                  value={persisted.search}
                  onChange={(e) =>
                    setPersisted((p) => ({ ...p, search: e.target.value, page: 1 }))
                  }
                />
              </div>
              <label className="field">
                <span>ประเภทดิน</span>
                <select
                  value={persisted.clayTypeId}
                  onChange={(e) =>
                    setPersisted((p) => ({ ...p, clayTypeId: e.target.value, page: 1 }))
                  }
                >
                  <option value="">ทั้งหมด</option>
                  {state.clay_types.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>สถานะ</span>
                <select
                  value={persisted.status}
                  onChange={(e) =>
                    setPersisted((p) => ({ ...p, status: e.target.value, page: 1 }))
                  }
                >
                  <option value="">ทั้งหมด</option>
                  {Object.entries(statusLabels).map(([val, lbl]) => (
                    <option key={val} value={val}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </label>
              <Field
                label="ตั้งแต่วันที่"
                type="date"
                value={persisted.from}
                onChange={(e) =>
                  setPersisted((p) => ({
                    ...p,
                    rangePreset: 'custom',
                    from: e.target.value,
                    page: 1,
                  }))
                }
              />
              <Field
                label="ถึงวันที่"
                type="date"
                value={persisted.to}
                onChange={(e) =>
                  setPersisted((p) => ({
                    ...p,
                    rangePreset: 'custom',
                    to: e.target.value,
                    page: 1,
                  }))
                }
              />
            </div>

            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table>
                <thead>
                  <tr>
                    <th>วันเวลา (24 ชม.)</th>
                    <th>เลขรายการ</th>
                    <th>ประเภทงาน</th>
                    <th>ดิน / สีดิน</th>
                    <th className="num-col">น้ำหนักหลัก</th>
                    <th>รายละเอียด / ส่วนต่าง</th>
                    <th>ผู้ปฏิบัติงาน</th>
                    <th>สถานะ</th>
                    <th>เปิด</th>
                  </tr>
                </thead>
                <tbody>
                  {state.documents.map((doc) => {
                    const mainKg =
                      doc.kind === 'batch'
                        ? doc.data.outputKg
                        : doc.kind === 'issue'
                          ? doc.data.quantityKg
                          : doc.data.countedKg;
                    return (
                      <tr key={doc.id}>
                        <td className="whitespace-nowrap">{displayClayTime(doc.data.occurredAt)}</td>
                        <td className="whitespace-nowrap">
                          <strong>{doc.number}</strong>
                        </td>
                        <td>{millingKindLabels[doc.kind]}</td>
                        <td>
                          {doc.data.clayTypeName
                            ? `${doc.data.clayTypeName}${doc.data.clayColorName ? ` · ${doc.data.clayColorName}` : ''}`
                            : clayLabel(state, doc.data.clayTypeId, doc.data.clayColorId)}
                        </td>
                        <td className="num-col">
                          <strong>{mainKg ? displayClayWeight(mainKg) : '—'}</strong>
                        </td>
                        <td>
                          {doc.kind === 'batch' ? (
                            <div className="milling-detail-cell">
                              <span>
                                เบิก {displayClayWeight(doc.data.inputKg ?? '0.000')} · ส่วนต่าง{' '}
                                <strong
                                  className={
                                    doc.data.varianceKg?.startsWith('-')
                                      ? 'milling-var-neg'
                                      : doc.data.varianceKg && doc.data.varianceKg !== '0.000'
                                        ? 'milling-var-pos'
                                        : ''
                                  }
                                >
                                  {formatSignedClayWeight(doc.data.varianceKg ?? '0.000')}
                                </strong>
                              </span>
                              {doc.data.varianceReason ? (
                                <span className="subtext">เหตุผล: {doc.data.varianceReason}</span>
                              ) : null}
                            </div>
                          ) : doc.kind === 'adjustment' ? (
                            <span>{doc.data.reason || '—'}</span>
                          ) : (
                            <span>{doc.data.notes || '—'}</span>
                          )}
                        </td>
                        <td>
                          {doc.data.employeeName ??
                            state.employees.find((e) => e.id === doc.data.employeeId)?.name ??
                            '—'}
                        </td>
                        <td>
                          <span className="status-cell">
                            <StatusPill status={doc.status} />
                            <span className="version-tag">ฉบับ {doc.version}</span>
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="button secondary"
                            disabled={busy}
                            onClick={() => void openDetail(doc.id)}
                          >
                            เปิด / ประวัติ
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {state.documents.length === 0 ? (
                    <tr>
                      <td colSpan={9}>ไม่พบรายการงานโม่ดินตามตัวกรอง</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>

            <PaginationBar
              page={state.page}
              pageSize={pageSize}
              total={state.total}
              pageSizeOptions={[25, 50, 100]}
              loading={loading || busy}
              onPageChange={(next) => setPersisted((p) => ({ ...p, page: next }))}
              onPageSizeChange={(next) => {
                setPageSize(next);
                setPersisted((p) => ({ ...p, page: 1 }));
              }}
            />
          </Section>
        </>
      ) : null}

      {editor && state ? (
        <MillingFormModal
          key={`${editor.kind}:${editor.document?.id ?? 'new'}:${editor.document?.version ?? ''}`}
          editor={editor}
          state={state}
          busy={busy}
          error={error}
          conflict={conflict}
          canConfirm={
            can('confirm') &&
            (editor.kind === 'adjustment' ? can('adjust') : can('record'))
          }
          onClose={() => {
            setEditor(null);
            setError('');
            setConflict(false);
          }}
          onSave={(cmd) => mutate(cmd, editor.revision)}
          onPreview={(cmd) => previewCorrection(cmd, editor.revision)}
        />
      ) : null}

      {detail && state && !editor ? (
        <Modal
          title={`${millingKindLabels[detail.document.kind]} · ${detail.document.number}`}
          busy={busy}
          guardDismissal
          size="lg"
          onClose={() => {
            if (!busy) {
              setDetail(null);
              setCancelling(false);
              setError('');
              setConflict(false);
            }
          }}
        >
          <div className="raw-clay-detail-body">
            <div className="status-cell">
              <StatusPill status={detail.document.status} />
              <span className="version-tag">ฉบับ {detail.document.version}</span>
            </div>

            <Facts
              values={{
                เลขรายการ: detail.document.number,
                ประเภทงาน: millingKindLabels[detail.document.kind],
                ประเภทดิน: detail.document.data.clayTypeName
                  ? `${detail.document.data.clayTypeName}${detail.document.data.clayColorName ? ` · ${detail.document.data.clayColorName}` : ''}`
                  : clayLabel(
                      state,
                      detail.document.data.clayTypeId,
                      detail.document.data.clayColorId,
                    ),
                'วันเวลาหน้างาน (24 ชม.)': displayClayTime(detail.document.data.occurredAt),
                ผู้ปฏิบัติงานจริง:
                  detail.document.data.employeeName ??
                  state.employees.find((e) => e.id === detail.document.data.employeeId)?.name ??
                  `#${detail.document.data.employeeId}`,
                ...(detail.document.kind === 'batch'
                  ? {
                      น้ำหนักเบิกเข้าโม่รวม: displayClayWeight(
                        detail.document.data.inputKg ?? '0.000',
                      ),
                      น้ำหนักที่ได้หลังโม่: displayClayWeight(
                        detail.document.data.outputKg ?? '0.000',
                      ),
                      ส่วนต่างจากการโม่: formatSignedClayWeight(
                        detail.document.data.varianceKg ?? '0.000',
                      ),
                      เหตุผลส่วนต่าง: detail.document.data.varianceReason || '—',
                    }
                  : detail.document.kind === 'issue'
                    ? {
                        น้ำหนักเบิกไปปั๊ม: displayClayWeight(
                          detail.document.data.quantityKg ?? '0.000',
                        ),
                      }
                    : {
                        ยอดตรวจนับจริง: displayClayWeight(
                          detail.document.data.countedKg ?? '0.000',
                        ),
                        เหตุผลปรับยอด: detail.document.data.reason || '—',
                      }),
                หมายเหตุ: detail.document.data.notes || '—',
                ผู้บันทึก: detail.document.createdBy ?? detail.document.actor,
                ผู้ยืนยัน: detail.document.confirmedBy ?? '—',
              }}
            />

            {detail.document.kind === 'batch' && detail.document.data.sources?.length ? (
              <>
                <h3>ใบเบิกเข้าโม่ต้นทาง ({detail.document.data.sources.length} ใบ)</h3>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>เลขใบเบิก</th>
                        <th>เวลาเบิก (24 ชม.)</th>
                        <th>ผู้ขายต้นทาง</th>
                        <th>ผู้เบิกจริง</th>
                        <th className="num-col">น้ำหนักเบิก</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.document.data.sources.map((src) => (
                        <tr key={src.issueId}>
                          <td>
                            <strong>{src.issueNumber}</strong>
                          </td>
                          <td>{displayClayTime(src.issuedAt)}</td>
                          <td>{src.supplierName}</td>
                          <td>{src.employeeName}</td>
                          <td className="num-col">{displayClayWeight(src.issuedKg)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}

            {detail.currentMovements.length > 0 ? (
              <>
                <h3>ผลต่อยอดกองดินโม่แล้วปัจจุบัน</h3>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>กองดินโม่</th>
                        <th className="num-col">ก่อนทำรายการ</th>
                        <th className="num-col">เปลี่ยนแปลง</th>
                        <th className="num-col">หลังทำรายการ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.currentMovements.map((m, idx) => (
                        <tr key={`${m.documentId}:${idx}`}>
                          <td>{clayLabel(state, m.clayTypeId, m.clayColorId)}</td>
                          <td className="num-col">{displayClayWeight(m.beforeKg)}</td>
                          <td className="num-col">{formatSignedClayWeight(m.deltaKg)}</td>
                          <td className="num-col">
                            <strong>{displayClayWeight(m.afterKg)}</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}

            <div className="raw-clay-detail-actions">
              <div className="pressing-actions">
                {detail.document.status === 'draft' &&
                can('confirm') &&
                (detail.document.kind !== 'adjustment' || can('adjust')) ? (
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy || conflict}
                    onClick={() =>
                      void mutate(
                        { action: 'confirm', payload: { id: detail.document.id } },
                        detail.revision,
                      )
                    }
                  >
                    ยืนยันรายการนี้
                  </button>
                ) : null}

                {detail.document.status !== 'cancelled' &&
                can(
                  detail.document.status === 'draft'
                    ? detail.document.kind === 'adjustment'
                      ? 'adjust'
                      : 'record'
                    : 'correct',
                ) &&
                (detail.document.kind !== 'adjustment' || can('adjust')) ? (
                  <button
                    type="button"
                    className={`button ${detail.document.status === 'draft' ? 'secondary' : 'warning'}`}
                    disabled={busy}
                    onClick={() =>
                      setEditor({
                        kind: detail.document.kind,
                        document: detail.document,
                        revision: detail.revision,
                      })
                    }
                  >
                    แก้{detail.document.status === 'draft' ? 'ร่าง' : 'ไขพร้อมเหตุผล'}
                  </button>
                ) : null}
              </div>

              {detail.document.status !== 'cancelled' &&
              can('correct') &&
              (detail.document.kind !== 'adjustment' || can('adjust')) ? (
                <button
                  type="button"
                  className="button danger-soft"
                  disabled={busy || conflict}
                  onClick={() => setCancelling(true)}
                >
                  ยกเลิกรายการพร้อมเหตุผล
                </button>
              ) : null}
            </div>

            {cancelling ? (
              <form
                className="raw-clay-cancel-box"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const reason = String(new FormData(e.currentTarget).get('reason') ?? '');
                  if (!conflict) {
                    await mutate(
                      { action: 'cancel', payload: { id: detail.document.id, reason } },
                      detail.revision,
                    );
                  }
                }}
              >
                <Field label="เหตุผลยกเลิก (เก็บประวัติและคำนวณยอดใหม่)" name="reason" required />
                <div className="pressing-actions">
                  <button className="button destructive" disabled={busy || conflict}>
                    ยืนยันยกเลิกรายการ
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() => setCancelling(false)}
                  >
                    ไม่ยกเลิก
                  </button>
                </div>
              </form>
            ) : null}

            {error ? (
              <InlineAlert tone="error" {...splitAlertCopy(error, 'ไม่สามารถทำรายการได้')} />
            ) : null}

            <h3>ประวัติฉบับ ({detail.history.length})</h3>
            {detail.history.map((rev, idx) => (
              <details key={`${rev.version}:${idx}`}>
                <summary>
                  ฉบับ {rev.version} · {displayClayTime(rev.at)} · {rev.actor} ·{' '}
                  {rev.reason || 'บันทึกรายการ'}
                </summary>
                <p className="helper">
                  สถานะ: {statusLabels[rev.document.status]} ·{' '}
                  {rev.document.kind === 'batch'
                    ? `โม่ได้ ${displayClayWeight(rev.document.data.outputKg ?? '0.000')} (ส่วนต่าง ${formatSignedClayWeight(rev.document.data.varianceKg ?? '0.000')})`
                    : rev.document.kind === 'issue'
                      ? `เบิกไปปั๊ม ${displayClayWeight(rev.document.data.quantityKg ?? '0.000')}`
                      : `ตรวจนับ ${displayClayWeight(rev.document.data.countedKg ?? '0.000')}`}
                </p>
              </details>
            ))}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
