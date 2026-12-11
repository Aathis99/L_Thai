"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { Api } from "../../lib/types";
import {
  computeLiveSlotPreview,
  formatPolicyUpdatedAtBangkok,
  type EditableSlotRule,
  type EmployeeSelectionMode,
  type EmployeeSelectionPolicyResponse,
  type PolicySlotConfig,
} from "../../lib/employee-selection";
import { InlineAlert } from "../alert/inline-alert";
import { useAlert } from "../alert/provider";

function UsersPreviewIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function ShieldCheckIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function serializeDraft(
  excludedIds: readonly number[],
  slotMap: Record<string, EditableSlotRule>,
): string {
  const sortedExcluded = [...excludedIds].sort((a, b) => a - b);
  const sortedSlots = Object.values(slotMap)
    .map((slot) => ({
      slot_key: slot.slot_key,
      mode: slot.mode,
      allowed_position_ids:
        slot.mode === "allow_positions" ? [...slot.allowed_position_ids].sort((a, b) => a - b) : [],
    }))
    .sort((a, b) => a.slot_key.localeCompare(b.slot_key));
  return JSON.stringify({ excluded: sortedExcluded, slots: sortedSlots });
}

export default function EmployeeSelectionPolicyPanel({ api }: { api: Api }) {
  const { toast } = useAlert();
  const [data, setData] = useState<EmployeeSelectionPolicyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [excludedIds, setExcludedIds] = useState<number[]>([]);
  const [slotMap, setSlotMap] = useState<Record<string, EditableSlotRule>>({});
  const [baselineSig, setBaselineSig] = useState("");
  const [previewSlotKey, setPreviewSlotKey] = useState<string | null>(null);

  const applySnapshot = useCallback((snapshot: EmployeeSelectionPolicyResponse) => {
    const nextExcluded = [...snapshot.global_excluded_position_ids];
    const nextMap: Record<string, EditableSlotRule> = {};
    for (const slot of snapshot.slots) {
      nextMap[slot.slot_key] = {
        slot_key: slot.slot_key,
        mode: slot.mode,
        allowed_position_ids: [...slot.allowed_position_ids],
      };
    }
    setData(snapshot);
    setExcludedIds(nextExcluded);
    setSlotMap(nextMap);
    setBaselineSig(serializeDraft(nextExcluded, nextMap));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const snapshot = await api<EmployeeSelectionPolicyResponse>("/employee-selection/policy");
      applySnapshot(snapshot);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "โหลดนโยบายการเลือกพนักงานไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, [api, applySnapshot]);

  useEffect(() => {
    void load();
  }, [load]);

  const currentSig = useMemo(() => serializeDraft(excludedIds, slotMap), [excludedIds, slotMap]);
  const isDirty = Boolean(data) && currentSig !== baselineSig;

  const groupedSlots = useMemo(() => {
    if (!data) return [];
    const groups: { module_key: string; module_label: string; slots: PolicySlotConfig[] }[] = [];
    const map = new Map<string, { module_key: string; module_label: string; slots: PolicySlotConfig[] }>();
    for (const slot of data.slots) {
      let group = map.get(slot.module_key);
      if (!group) {
        group = { module_key: slot.module_key, module_label: slot.module_label, slots: [] };
        map.set(slot.module_key, group);
        groups.push(group);
      }
      group.slots.push(slot);
    }
    return groups;
  }, [data]);

  const previewsBySlot = useMemo(() => {
    if (!data) return {};
    const result: Record<string, ReturnType<typeof computeLiveSlotPreview>> = {};
    for (const slot of data.slots) {
      const rule = slotMap[slot.slot_key] ?? {
        slot_key: slot.slot_key,
        mode: slot.mode,
        allowed_position_ids: slot.allowed_position_ids,
      };
      result[slot.slot_key] = computeLiveSlotPreview(
        excludedIds,
        rule,
        data.active_employees,
        data.positions,
      );
    }
    return result;
  }, [data, excludedIds, slotMap]);

  const toggleGlobalExcluded = (positionId: number) => {
    setExcludedIds((prev) =>
      prev.includes(positionId) ? prev.filter((id) => id !== positionId) : [...prev, positionId],
    );
  };

  const setSlotMode = (slotKey: string, mode: EmployeeSelectionMode) => {
    setSlotMap((prev) => {
      const existing = prev[slotKey] ?? { slot_key: slotKey, mode: "global", allowed_position_ids: [] };
      return {
        ...prev,
        [slotKey]: {
          ...existing,
          mode,
          allowed_position_ids:
            mode === "allow_positions" && existing.allowed_position_ids.length === 0 && data
              ? data.positions
                  .filter((p) => !excludedIds.includes(p.id) && p.active_employee_count > 0)
                  .slice(0, 1)
                  .map((p) => p.id)
              : existing.allowed_position_ids,
        },
      };
    });
  };

  const toggleSlotPosition = (slotKey: string, positionId: number) => {
    setSlotMap((prev) => {
      const existing = prev[slotKey] ?? { slot_key: slotKey, mode: "allow_positions", allowed_position_ids: [] };
      const exists = existing.allowed_position_ids.includes(positionId);
      const nextIds = exists
        ? existing.allowed_position_ids.filter((id) => id !== positionId)
        : [...existing.allowed_position_ids, positionId];
      return {
        ...prev,
        [slotKey]: { ...existing, mode: "allow_positions", allowed_position_ids: nextIds },
      };
    });
  };

  const invalidSlots = useMemo(() => {
    if (!data) return [];
    return data.slots.filter((slot) => {
      const rule = slotMap[slot.slot_key];
      return rule?.mode === "allow_positions" && rule.allowed_position_ids.length === 0;
    });
  }, [data, slotMap]);

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!data || saving) return;
    if (invalidSlots.length > 0) {
      setError(`กรุณาเลือกตำแหน่งงานอย่างน้อย 1 ตำแหน่งสำหรับ: ${invalidSlots.map((s) => s.label).join(", ")}`);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const payload = {
        global_excluded_position_ids: excludedIds,
        slots: data.slots.map((slot) => {
          const rule = slotMap[slot.slot_key] ?? {
            slot_key: slot.slot_key,
            mode: slot.mode,
            allowed_position_ids: slot.allowed_position_ids,
          };
          return {
            slot_key: slot.slot_key,
            mode: rule.mode,
            allowed_position_ids: rule.mode === "allow_positions" ? rule.allowed_position_ids : [],
          };
        }),
      };
      const updated = await api<EmployeeSelectionPolicyResponse & { ok: boolean }>(
        "/employee-selection/policy",
        "PUT",
        payload,
      );
      applySnapshot(updated);
      toast.success(
        "บันทึกนโยบายเลือกพนักงานแล้ว",
        "กติกาใหม่มีผลทันทีในทุกโมดูลปฏิบัติการ",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "บันทึกนโยบายเลือกพนักงานไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  };

  const resetDraft = () => {
    if (!data) return;
    applySnapshot(data);
    setError("");
  };

  const excludedPositionSet = useMemo(() => new Set(excludedIds), [excludedIds]);
  const restrictedCount = useMemo(
    () => Object.values(slotMap).filter((slot) => slot.mode === "allow_positions").length,
    [slotMap],
  );
  const zeroMatchSlots = useMemo(() => {
    if (!data) return 0;
    return data.slots.filter((slot) => (previewsBySlot[slot.slot_key]?.employees.length ?? 0) === 0).length;
  }, [data, previewsBySlot]);

  if (loading && !data) {
    return (
      <section className="panel emp-policy-panel">
        <p className="muted">กำลังโหลดนโยบายการเลือกพนักงาน…</p>
      </section>
    );
  }

  return (
    <section className="panel emp-policy-panel">
      <div className="emp-policy-summary-strip">
        <div className="emp-policy-kpi">
          <span>พนักงานที่ปฏิบัติงานทั้งหมด</span>
          <strong>{data?.active_employees.length ?? 0} คน</strong>
        </div>
        <div className="emp-policy-kpi">
          <span>ตำแหน่งที่งดแสดงทั้งระบบ</span>
          <strong>{excludedIds.length} ตำแหน่ง</strong>
        </div>
        <div className="emp-policy-kpi">
          <span>จุดที่กำหนดเฉพาะตำแหน่ง</span>
          <strong>
            {restrictedCount} / {data?.slots.length ?? 0} จุด
          </strong>
        </div>
        <div className="emp-policy-kpi">
          <span>อัปเดตล่าสุด (เวลาไทย 24 ชม.)</span>
          <strong>
            {data?.meta.updated_by || "system"} · {formatPolicyUpdatedAtBangkok(data?.meta.updated_at)}
          </strong>
        </div>
      </div>

      {error ? (
        <div className="emp-policy-alert-wrap">
          <InlineAlert tone="error" title="บันทึกไม่สำเร็จ" detail={error} onDismiss={() => setError("")} />
        </div>
      ) : null}

      {zeroMatchSlots > 0 ? (
        <div className="emp-policy-alert-wrap">
          <InlineAlert
            tone="warning"
            title={`มี ${zeroMatchSlots} จุดลงชื่อที่ยังไม่มีพนักงานปฏิบัติงานตรงตามเกณฑ์`}
            detail="ตรวจสอบตำแหน่งงานที่เลือก หรือระบุตำแหน่งงานให้พนักงานในเมนู พนักงาน"
          />
        </div>
      ) : null}

      <form onSubmit={handleSave} className="emp-policy-form">
        <section className="emp-policy-card">
          <div className="emp-policy-card-head">
            <div className="emp-policy-card-title">
              <ShieldCheckIcon />
              <div>
                <h2>1. ตำแหน่งที่งดแสดงในงานปฏิบัติการทั้งระบบ (ชั้นที่ 1)</h2>
                <p className="muted">
                  ตำแหน่งที่ติ๊กไว้จะไม่ปรากฏในช่องเลือกพนักงานของงานหน้างานที่ใช้ค่ามาตรฐานทั้งระบบ
                  โดยไม่กระทบทะเบียนพนักงาน การผูกบัญชีผู้ใช้ หรือการค้นหาประวัติบันทึกย้อนหลัง
                </p>
              </div>
            </div>
          </div>

          <div className="emp-policy-pos-grid">
            {data?.positions.map((pos) => {
              const excluded = excludedPositionSet.has(pos.id);
              return (
                <label
                  key={pos.id}
                  className={`emp-policy-pos-card${excluded ? " is-excluded" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={excluded}
                    onChange={() => toggleGlobalExcluded(pos.id)}
                  />
                  <span className="emp-policy-pos-info">
                    <strong>{pos.name}</strong>
                    <small>{pos.active_employee_count} คนที่ปฏิบัติงาน</small>
                  </span>
                  <span className={`emp-policy-status-pill${excluded ? " is-excluded" : ""}`}>
                    {excluded ? "งดแสดงหน้างาน" : "แสดงปกติ"}
                  </span>
                </label>
              );
            })}
          </div>
        </section>

        <section className="emp-policy-card">
          <div className="emp-policy-card-head">
            <div>
              <h2>2. กติกาเฉพาะจุดลงชื่อปฏิบัติงาน ({data?.slots.length ?? 0} จุด ใน {groupedSlots.length} โมดูล)</h2>
              <p className="muted">
                แต่ละจุดเลือกได้ว่าจะใช้ <strong>ค่ามาตรฐานทั้งระบบ</strong> (ไม่รวมตำแหน่งที่ติ๊กงดแสดงในชั้นที่ 1)
                หรือ <strong>กำหนดเฉพาะตำแหน่งที่อนุญาต</strong> เช่น เฉพาะคนงาน หรือเฉพาะ STAFF
              </p>
            </div>
          </div>

          <div className="emp-policy-groups">
            {groupedSlots.map((group) => (
              <div key={group.module_key} className="emp-policy-group">
                <h3 className="emp-policy-group-title">{group.module_label}</h3>
                <div className="emp-policy-slot-list">
                  {group.slots.map((slot) => {
                    const rule = slotMap[slot.slot_key] ?? {
                      slot_key: slot.slot_key,
                      mode: slot.mode,
                      allowed_position_ids: slot.allowed_position_ids,
                    };
                    const preview = previewsBySlot[slot.slot_key];
                    const count = preview?.employees.length ?? 0;
                    const isPreviewOpen = previewSlotKey === slot.slot_key;
                    const needsSelection = rule.mode === "allow_positions" && rule.allowed_position_ids.length === 0;

                    return (
                      <article
                        key={slot.slot_key}
                        className={`emp-policy-slot-row${needsSelection ? " is-invalid" : ""}`}
                      >
                        <div className="emp-policy-slot-top">
                          <div className="emp-policy-slot-meta">
                            <div className="emp-policy-slot-title-line">
                              <strong>{slot.label}</strong>
                              <span className="emp-policy-kind-tag">
                                {slot.selection_kind === "multiple" ? "เลือกหลายคน" : "เลือก 1 คน"}
                              </span>
                            </div>
                            <p className="muted">{slot.description}</p>
                          </div>

                          <div className="emp-policy-slot-actions">
                            <div className="emp-policy-mode-toggle" role="radiogroup" aria-label={`โหมดของ ${slot.label}`}>
                              <button
                                type="button"
                                role="radio"
                                aria-checked={rule.mode === "global"}
                                className={rule.mode === "global" ? "emp-policy-mode-btn is-active" : "emp-policy-mode-btn"}
                                onClick={() => setSlotMode(slot.slot_key, "global")}
                              >
                                ค่ามาตรฐานทั้งระบบ
                              </button>
                              <button
                                type="button"
                                role="radio"
                                aria-checked={rule.mode === "allow_positions"}
                                className={rule.mode === "allow_positions" ? "emp-policy-mode-btn is-active" : "emp-policy-mode-btn"}
                                onClick={() => setSlotMode(slot.slot_key, "allow_positions")}
                              >
                                เฉพาะตำแหน่งที่กำหนด
                              </button>
                            </div>

                            <button
                              type="button"
                              className={`emp-policy-preview-btn${count === 0 ? " is-zero" : ""}`}
                              aria-expanded={isPreviewOpen}
                              onClick={() => setPreviewSlotKey((prev) => (prev === slot.slot_key ? null : slot.slot_key))}
                            >
                              <UsersPreviewIcon />
                              <span>เลือกได้ {count} คน</span>
                            </button>
                          </div>
                        </div>

                        {rule.mode === "allow_positions" ? (
                          <div className="emp-policy-pos-pills">
                            {data?.positions.map((pos) => {
                              const checked = rule.allowed_position_ids.includes(pos.id);
                              const overridesGlobal = checked && excludedPositionSet.has(pos.id);
                              return (
                                <label
                                  key={pos.id}
                                  className={`emp-policy-pos-pill${checked ? " is-selected" : ""}${overridesGlobal ? " is-override" : ""}`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleSlotPosition(slot.slot_key, pos.id)}
                                  />
                                  <span>{pos.name}</span>
                                  <small>({pos.active_employee_count})</small>
                                  {overridesGlobal ? <em className="emp-policy-override-tag">ยกเว้นเฉพาะจุด</em> : null}
                                </label>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="emp-policy-global-hint">{preview?.ruleLabel}</div>
                        )}

                        {isPreviewOpen && preview ? (
                          <div className="emp-policy-preview-box">
                            <div className="emp-policy-preview-head">
                              <strong>รายชื่อที่จะแสดงในช่องนี้ ({preview.employees.length} คน)</strong>
                              <span>{preview.ruleLabel}</span>
                            </div>
                            {preview.employees.length === 0 ? (
                              <p className="muted">ยังไม่มีพนักงานที่ปฏิบัติงานตรงตามกติกาช่องนี้</p>
                            ) : (
                              <div className="emp-policy-preview-list">
                                {preview.employees.map((emp) => (
                                  <span key={emp.id} className="emp-policy-preview-chip">
                                    <span className="emp-picker-code">{emp.code}</span>
                                    <span>{emp.name}</span>
                                    {emp.position_name ? (
                                      <span className="emp-picker-pos-badge">{emp.position_name}</span>
                                    ) : null}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="emp-policy-footer">
          <div className="emp-policy-footer-status">
            {isDirty ? (
              <span className="emp-policy-dirty-dot">มีการเปลี่ยนแปลงที่ยังไม่บันทึก</span>
            ) : (
              <span className="muted">การตั้งค่าตรงกับฐานข้อมูลปัจจุบันแล้ว</span>
            )}
          </div>
          <div className="emp-policy-footer-buttons">
            <button type="button" className="button secondary" disabled={!isDirty || saving} onClick={resetDraft}>
              คืนค่าเดิมก่อนแก้
            </button>
            <button type="submit" className="button primary" disabled={!isDirty || saving || invalidSlots.length > 0}>
              {saving ? "กำลังบันทึก…" : "บันทึกนโยบายเลือกพนักงาน"}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
