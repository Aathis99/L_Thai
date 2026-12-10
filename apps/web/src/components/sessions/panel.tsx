"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useState, type FormEvent } from "react";
import type { Api, SessionUser } from "../../lib/types";
import { paginateSlice } from "../../lib/pagination";
import {
  formatBangkokDateTime24h,
  formatDurationThai,
  type AdminSessionItem,
  type AdminSessionsResponse,
  type SessionPolicy,
} from "../../lib/sessions";
import { usePersistedPageSize, usePersistedScopeState } from "../../lib/workspace-state";
import { InlineAlert } from "../alert/inline-alert";
import { useAlert } from "../alert/provider";
import { PaginationBar } from "../ui/pagination";

export type SessionsTab = "active" | "policy";

interface SessionsFilterState {
  query: string;
  mode: "all" | "standard" | "remember";
  page: number;
}

const DEFAULT_FILTER_STATE: SessionsFilterState = {
  query: "",
  mode: "all",
  page: 1,
};

export default function SessionsPanel({
  api,
  user,
  activeTab,
  onTabChange,
  onPolicySaved,
  onCurrentRevoked,
}: {
  api: Api;
  user: SessionUser;
  activeTab?: SessionsTab;
  onTabChange?: (tab: SessionsTab) => void;
  onPolicySaved?: () => Promise<void>;
  onCurrentRevoked?: () => void;
}) {
  const { confirm, toast } = useAlert();
  const [localTab, setLocalTab] = useState<SessionsTab>(activeTab ?? "active");
  const tab = activeTab ?? localTab;
  const selectTab = (next: SessionsTab) => {
    setLocalTab(next);
    onTabChange?.(next);
  };

  const [data, setData] = useState<AdminSessionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const {
    state: filters,
    setState: setFilters,
    restored,
    clear: clearFilters,
  } = usePersistedScopeState<SessionsFilterState>("sessions.active", DEFAULT_FILTER_STATE);
  const [pageSize, setPageSize] = usePersistedPageSize("sessions.active", 25, [15, 25, 50, 100]);
  const deferredQuery = useDeferredValue(filters.query);

  const [policyForm, setPolicyForm] = useState<SessionPolicy | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api<AdminSessionsResponse>("/sessions");
      setData(res);
      setPolicyForm(res.policy);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "โหลดข้อมูลเซสชันไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredItems = useMemo(() => {
    const items = data?.items ?? [];
    const q = deferredQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filters.mode === "standard" && item.remember_me) return false;
      if (filters.mode === "remember" && !item.remember_me) return false;
      if (!q) return true;
      return (
        item.username.toLowerCase().includes(q) ||
        item.user_name.toLowerCase().includes(q) ||
        item.role_name.toLowerCase().includes(q) ||
        item.device_label.toLowerCase().includes(q) ||
        item.ip_address.toLowerCase().includes(q)
      );
    });
  }, [data?.items, deferredQuery, filters.mode]);

  const paged = useMemo(
    () => paginateSlice(filteredItems, filters.page, pageSize),
    [filteredItems, filters.page, pageSize],
  );

  const hasFilters = Boolean(filters.query.trim()) || filters.mode !== "all" || filters.page > 1;

  async function revokeSession(item: AdminSessionItem) {
    const ok = await confirm({
      tone: "danger",
      title: item.is_current ? "ยกเลิกเซสชันปัจจุบันของคุณ?" : `ยกเลิกเซสชันของ ${item.user_name}?`,
      detail: `${item.device_label} · IP ${item.ip_address || "ไม่ระบุ"} (ผู้ใช้จะถูกออกจากระบบทันที)`,
      confirmLabel: "เตะออกจากระบบ",
    });
    if (!ok) return;
    setBusyKey(`session:${item.id}`);
    try {
      const res = await api<{ ok: boolean; revoked_current: boolean }>(`/sessions/${item.id}`, "DELETE");
      if (res.revoked_current) {
        onCurrentRevoked?.();
        return;
      }
      toast.success("ยกเลิกเซสชันแล้ว", `${item.user_name} (${item.device_label})`);
      await load();
    } catch (cause) {
      toast.error("ยกเลิกเซสชันไม่สำเร็จ", cause instanceof Error ? cause.message : undefined);
    } finally {
      setBusyKey(null);
    }
  }

  async function revokeAllForUser(item: AdminSessionItem) {
    const ok = await confirm({
      tone: "danger",
      title: `ออกจากระบบทุกอุปกรณ์ของ ${item.user_name}?`,
      detail: item.user_id === user.id
        ? "รวมถึงเครื่องที่คุณกำลังใช้งานอยู่ตอนนี้ด้วย"
        : `บัญชี ${item.username} จะต้องเข้าสู่ระบบใหม่ทุกอุปกรณ์`,
      confirmLabel: "ยกเลิกทุกเครื่อง",
    });
    if (!ok) return;
    setBusyKey(`user:${item.user_id}`);
    try {
      const res = await api<{ ok: boolean; revoked_count: number; revoked_current: boolean }>(
        `/sessions/user/${item.user_id}`,
        "DELETE",
      );
      if (res.revoked_current) {
        onCurrentRevoked?.();
        return;
      }
      toast.success("ยกเลิกทุกเซสชันของบัญชีแล้ว", `${item.user_name} (${res.revoked_count} อุปกรณ์)`);
      await load();
    } catch (cause) {
      toast.error("ดำเนินการไม่สำเร็จ", cause instanceof Error ? cause.message : undefined);
    } finally {
      setBusyKey(null);
    }
  }

  async function savePolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!policyForm) return;
    setSavingPolicy(true);
    try {
      const res = await api<{ ok: boolean; policy: SessionPolicy }>("/sessions/policy", "PUT", {
        idle_timeout_minutes: Number(policyForm.idle_timeout_minutes),
        absolute_timeout_hours: Number(policyForm.absolute_timeout_hours),
        remember_me_enabled: Boolean(policyForm.remember_me_enabled),
        remember_me_days: Number(policyForm.remember_me_days),
        remember_me_idle_hours: Number(policyForm.remember_me_idle_hours),
        max_sessions_per_user: Number(policyForm.max_sessions_per_user),
        warning_before_minutes: Number(policyForm.warning_before_minutes),
      });
      setPolicyForm(res.policy);
      setData((current) => (current ? { ...current, policy: res.policy } : current));
      toast.success("บันทึกนโยบายเซสชันแล้ว", "นโยบายใหม่มีผลทันทีสำหรับการเข้าสู่ระบบและการต่ออายุครั้งถัดไป");
      await onPolicySaved?.();
    } catch (cause) {
      toast.error("บันทึกนโยบายไม่สำเร็จ", cause instanceof Error ? cause.message : undefined);
    } finally {
      setSavingPolicy(false);
    }
  }

  return (
    <section className="panel sessions-panel">
      <div className="sessions-top-bar">
        <div className="kiln-tab-bar" role="tablist" aria-label="แท็บการจัดการเซสชัน">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "active"}
            className={`kiln-tab-btn${tab === "active" ? " is-active" : ""}`}
            onClick={() => selectTab("active")}
          >
            เซสชันที่กำลังออนไลน์ ({data?.summary.activeSessions ?? 0})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "policy"}
            className={`kiln-tab-btn${tab === "policy" ? " is-active" : ""}`}
            onClick={() => selectTab("policy")}
          >
            ตั้งค่านโยบายเซสชัน
          </button>
        </div>
        <button
          type="button"
          className="button info-soft"
          onClick={() => void load()}
          disabled={loading}
        >
          {loading ? "กำลังโหลด…" : "โหลดรายการใหม่"}
        </button>
      </div>

      {error && <InlineAlert tone="error" title="โหลดข้อมูลไม่สำเร็จ" detail={error} />}

      {tab === "active" ? (
        <div className="sessions-active-section">
          <div className="clay-kpi-grid" aria-label="สรุปเซสชันออนไลน์">
            <article className="clay-kpi-card">
              <div>
                <div className="clay-kpi-label">เซสชันที่ออนไลน์อยู่</div>
                <div className="clay-kpi-value">
                  {(data?.summary.activeSessions ?? 0).toLocaleString("th-TH")}
                  <span className="clay-kpi-unit">เครื่อง</span>
                </div>
                <div className="clay-kpi-sub">
                  โหมดปกติ {data?.summary.standardSessions ?? 0} · จดจำอุปกรณ์ {data?.summary.rememberMeSessions ?? 0}
                </div>
              </div>
            </article>
            <article className="clay-kpi-card">
              <div>
                <div className="clay-kpi-label">บัญชีที่กำลังใช้งาน</div>
                <div className="clay-kpi-value">
                  {(data?.summary.onlineUsers ?? 0).toLocaleString("th-TH")}
                  <span className="clay-kpi-unit">บัญชี</span>
                </div>
                <div className="clay-kpi-sub">
                  เพดานปัจจุบัน:{" "}
                  {data?.policy.max_sessions_per_user === 0
                    ? "ไม่จำกัดเครื่อง"
                    : `สูงสุด ${data?.policy.max_sessions_per_user ?? 3} เครื่อง/บัญชี`}
                </div>
              </div>
            </article>
            <article className="clay-kpi-card">
              <div>
                <div className="clay-kpi-label">หมดเวลาเมื่อไม่ใช้งาน (ปกติ)</div>
                <div className="clay-kpi-value">
                  {data?.policy.idle_timeout_minutes ?? 120}
                  <span className="clay-kpi-unit">นาที</span>
                </div>
                <div className="clay-kpi-sub">
                  อายุสูงสุด {data?.policy.absolute_timeout_hours ?? 12} ชม. · เตือนก่อน {data?.policy.warning_before_minutes ?? 5} นาที
                </div>
              </div>
            </article>
          </div>

          <div className="catalog-filter-bar">
            <label className="search catalog-search-box">
              <input
                aria-label="ค้นหาเซสชันที่ออนไลน์"
                placeholder="ค้นหาชื่อผู้ใช้ บัญชี บทบาท อุปกรณ์ หรือ IP…"
                value={filters.query}
                onChange={(event) =>
                  setFilters((current) => ({ ...current, query: event.target.value, page: 1 }))
                }
              />
            </label>
            <select
              className="catalog-filter-select"
              aria-label="กรองโหมดการเข้าสู่ระบบ"
              value={filters.mode}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  mode: event.target.value as SessionsFilterState["mode"],
                  page: 1,
                }))
              }
            >
              <option value="all">ทุกโหมด</option>
              <option value="standard">โหมดปกติ</option>
              <option value="remember">จดจำอุปกรณ์</option>
            </select>
            {hasFilters && (
              <button type="button" className="button secondary catalog-clear-btn" onClick={clearFilters}>
                ล้างค่า
              </button>
            )}
          </div>

          {restored && hasFilters && (
            <div className="workspace-restored-bar" role="status">
              <span>กำลังใช้ตัวกรองและหน้าตารางที่จดจำไว้</span>
              <button type="button" className="quiet" onClick={clearFilters}>
                ล้างค่า
              </button>
            </div>
          )}

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>บัญชีผู้ใช้</th>
                  <th>อุปกรณ์ / เบราว์เซอร์</th>
                  <th>IP</th>
                  <th>เข้าสู่ระบบเมื่อ</th>
                  <th>ใช้งานล่าสุด</th>
                  <th>หมดอายุเมื่อ</th>
                  <th className="actions-col">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {loading && !data ? (
                  <tr>
                    <td colSpan={7} className="empty-cell">กำลังโหลดรายการเซสชัน…</td>
                  </tr>
                ) : paged.items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="empty-cell">ไม่พบเซสชันที่ตรงตามเงื่อนไข</td>
                  </tr>
                ) : (
                  paged.items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="session-user-cell">
                          <strong>{item.user_name}</strong>
                          <small className="text-factory-muted">
                            @{item.username} · {item.role_name}
                          </small>
                        </div>
                      </td>
                      <td>
                        <div className="session-device-title">
                          <span>{item.device_label}</span>
                          {item.is_current && <span className="session-badge is-current">เครื่องนี้</span>}
                          <span className={`session-badge ${item.remember_me ? "is-remember" : "is-standard"}`}>
                            {item.remember_me ? "จดจำอุปกรณ์" : "ปกติ"}
                          </span>
                        </div>
                      </td>
                      <td><code>{item.ip_address || "—"}</code></td>
                      <td>{formatBangkokDateTime24h(item.created_at)}</td>
                      <td>{formatBangkokDateTime24h(item.last_seen_at)}</td>
                      <td>{formatBangkokDateTime24h(item.expires_at)}</td>
                      <td className="actions-col">
                        <div className="session-row-actions">
                          <button
                            type="button"
                            className="button secondary kiln-sm-btn"
                            disabled={busyKey !== null}
                            onClick={() => void revokeSession(item)}
                          >
                            {busyKey === `session:${item.id}` ? "กำลังเตะ…" : "เตะออก"}
                          </button>
                          <button
                            type="button"
                            className="button danger-soft kiln-sm-btn"
                            disabled={busyKey !== null}
                            onClick={() => void revokeAllForUser(item)}
                          >
                            ทุกเครื่อง
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {filteredItems.length > 0 && (
            <PaginationBar
              page={paged.page}
              pageSize={pageSize}
              total={filteredItems.length}
              pageSizeOptions={[15, 25, 50, 100]}
              unitLabel="เซสชัน"
              onPageChange={(nextPage) => setFilters((current) => ({ ...current, page: nextPage }))}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setFilters((current) => ({ ...current, page: 1 }));
              }}
            />
          )}
        </div>
      ) : (
        <form className="session-policy-form" onSubmit={(e) => void savePolicy(e)}>
          {policyForm ? (
            <>
              <div className="session-policy-grid">
                <div className="session-policy-card">
                  <h4>โหมดเข้าสู่ระบบปกติ (เหมาะกับเครื่องส่วนกลาง)</h4>
                  <label className="field">
                    <span>หมดอายุเมื่อไม่ใช้งาน (นาที)</span>
                    <input
                      type="number"
                      min={15}
                      max={480}
                      required
                      value={policyForm.idle_timeout_minutes}
                      onChange={(e) =>
                        setPolicyForm((prev) =>
                          prev ? { ...prev, idle_timeout_minutes: Number(e.target.value) } : prev,
                        )
                      }
                    />
                    <small>15–480 นาที (ค่าเริ่มต้น 120 นาที · ใช้เป็นอายุความจำตัวกรองด้วย)</small>
                  </label>
                  <label className="field">
                    <span>อายุการเข้าสู่ระบบสูงสุด (ชั่วโมง)</span>
                    <input
                      type="number"
                      min={1}
                      max={72}
                      required
                      value={policyForm.absolute_timeout_hours}
                      onChange={(e) =>
                        setPolicyForm((prev) =>
                          prev ? { ...prev, absolute_timeout_hours: Number(e.target.value) } : prev,
                        )
                      }
                    />
                    <small>1–72 ชั่วโมง (ค่าเริ่มต้น 12 ชั่วโมง · ครบแล้วต้องล็อกอินใหม่แม้ใช้งานต่อเนื่อง)</small>
                  </label>
                </div>

                <div className="session-policy-card">
                  <h4>โหมดจดจำอุปกรณ์นี้ (เหมาะกับเครื่องส่วนตัว)</h4>
                  <label className="session-checkbox-row">
                    <input
                      type="checkbox"
                      checked={policyForm.remember_me_enabled}
                      onChange={(e) =>
                        setPolicyForm((prev) =>
                          prev ? { ...prev, remember_me_enabled: e.target.checked } : prev,
                        )
                      }
                    />
                    <span>เปิดใช้งานตัวเลือก &ldquo;จดจำอุปกรณ์นี้&rdquo; ในหน้าเข้าสู่ระบบ</span>
                  </label>
                  <label className="field">
                    <span>อายุสูงสุดของโหมดจดจำอุปกรณ์ (วัน)</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      required
                      disabled={!policyForm.remember_me_enabled}
                      value={policyForm.remember_me_days}
                      onChange={(e) =>
                        setPolicyForm((prev) =>
                          prev ? { ...prev, remember_me_days: Number(e.target.value) } : prev,
                        )
                      }
                    />
                    <small>1–30 วัน (ค่าเริ่มต้น 7 วัน)</small>
                  </label>
                  <label className="field">
                    <span>หมดอายุเมื่อไม่ใช้งานในโหมดจดจำอุปกรณ์ (ชั่วโมง)</span>
                    <input
                      type="number"
                      min={1}
                      max={168}
                      required
                      disabled={!policyForm.remember_me_enabled}
                      value={policyForm.remember_me_idle_hours}
                      onChange={(e) =>
                        setPolicyForm((prev) =>
                          prev ? { ...prev, remember_me_idle_hours: Number(e.target.value) } : prev,
                        )
                      }
                    />
                    <small>1–168 ชั่วโมง (ค่าเริ่มต้น 24 ชั่วโมง)</small>
                  </label>
                </div>

                <div className="session-policy-card">
                  <h4>การควบคุมอุปกรณ์และการแจ้งเตือน</h4>
                  <label className="field">
                    <span>จำนวนอุปกรณ์สูงสุดต่อบัญชี (0 = ไม่จำกัด)</span>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      required
                      value={policyForm.max_sessions_per_user}
                      onChange={(e) =>
                        setPolicyForm((prev) =>
                          prev ? { ...prev, max_sessions_per_user: Number(e.target.value) } : prev,
                        )
                      }
                    />
                    <small>0–20 อุปกรณ์ (ค่าเริ่มต้น 3 อุปกรณ์ · เกินเพดานจะยกเลิกเครื่องที่ไม่ได้ใช้งานนานที่สุด)</small>
                  </label>
                  <label className="field">
                    <span>แจ้งเตือนล่วงหน้าก่อนหมดเวลา (นาที)</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      required
                      value={policyForm.warning_before_minutes}
                      onChange={(e) =>
                        setPolicyForm((prev) =>
                          prev ? { ...prev, warning_before_minutes: Number(e.target.value) } : prev,
                        )
                      }
                    />
                    <small>1–30 นาที (ค่าเริ่มต้น 5 นาที · แสดงหน้าต่างนับถอยหลังให้กดต่อเวลาได้)</small>
                  </label>
                </div>
              </div>

              <div className="session-policy-summary">
                <strong>สรุปกติกาที่จะมีผล:</strong> โหมดปกติตัดออกเมื่อไม่ใช้งาน{" "}
                <b>{formatDurationThai(Number(policyForm.idle_timeout_minutes) || 0)}</b> (สูงสุด{" "}
                <b>{policyForm.absolute_timeout_hours} ชม.</b>) ·{" "}
                {policyForm.remember_me_enabled ? (
                  <>
                    จดจำอุปกรณ์ได้สูงสุด <b>{policyForm.remember_me_days} วัน</b> (ไม่ใช้งานเกิน{" "}
                    <b>{policyForm.remember_me_idle_hours} ชม.</b>)
                  </>
                ) : (
                  <b>ปิดตัวเลือกจดจำอุปกรณ์นี้</b>
                )}{" "}
                · จำกัด{" "}
                <b>
                  {policyForm.max_sessions_per_user === 0
                    ? "ไม่จำกัดจำนวนอุปกรณ์"
                    : `${policyForm.max_sessions_per_user} อุปกรณ์/บัญชี`}
                </b>{" "}
                · แจ้งเตือนก่อนหมดเวลา <b>{policyForm.warning_before_minutes} นาที</b>
                {policyForm.updated_at && (
                  <div className="text-factory-muted">
                    แก้ไขล่าสุดโดย {policyForm.updated_by || "system"} เมื่อ{" "}
                    {formatBangkokDateTime24h(policyForm.updated_at)}
                  </div>
                )}
              </div>

              <div className="session-policy-actions">
                <button type="submit" className="button primary" disabled={savingPolicy}>
                  {savingPolicy ? "กำลังบันทึก…" : "บันทึกนโยบายเซสชัน"}
                </button>
              </div>
            </>
          ) : (
            <p className="text-factory-muted">กำลังโหลดนโยบายเซสชัน…</p>
          )}
        </form>
      )}
    </section>
  );
}
