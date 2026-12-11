"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { splitAlertCopy } from '../../lib/alerts';
import { resolveQuickRange, useDebouncedValue, type QuickRangePreset } from '../../lib/pagination';
import { computeQcKpi } from '../../lib/qc-ui';
import type { Api, SessionUser } from '../../lib/types';
import type { Data, Command } from '../kiln-prototype/types';
import type { QcDocument, QcDocumentEntry, QcReport, QcReportVersion } from '../../../../api/src/qc-documents/types';
import { InlineAlert } from '../alert/inline-alert';
import { useAlert } from '../alert/provider';
import { Field } from '../fields';
import { UnloadSummaryCard } from '../kiln/summary-card';
import { qty } from '../kiln-prototype/types';
import { Card, Choice, Facts, Section } from '../pressing/shared';
import { PaginationBar, QuickRangeBar } from '../ui/pagination';
import { QcAllocationsTab } from './allocations-tab';
import EntryForm from './entry-form';
import { QcRepairTab } from './repair-tab';
import ReportView from './report';
import SourceOrder from './source-order';
import {
  matchesQc,
  outcomeLabels,
  qcDateTime,
  reportStatus,
  reportRevisionLabel,
  thaiDateRange,
  refreshedEditor,
  sourceLabel,
  qcErrorMessage,
} from './helpers';
import './print.css';
import { RestoredFilterBanner } from '../ui/restored-filter-banner';
import { usePersistedPageSize, usePersistedScopeState } from '../../lib/workspace-state';

const QC_TABS = ['ใบตรวจสอบคุณภาพ (LT-PD-S-01)', 'จัดสรรออเดอร์ / รับสต็อก', 'ซ่อม / เผาซ้ำ'] as const;
type QcTab = (typeof QC_TABS)[number];

interface QcDocsFilterState {
  query: string;
  kiln: string;
  status: string;
  rangePreset: QuickRangePreset;
  from: string;
  to: string;
  docPage: number;
}

function defaultQcDocsFilterState(): QcDocsFilterState {
  const initRange = resolveQuickRange('30d');
  return {
    query: '',
    kiln: '',
    status: '',
    rangePreset: '30d',
    from: initRange.from,
    to: initRange.to,
    docPage: 1,
  };
}

function isConcurrentConflict(status: number | undefined, message: string) {
  return status === 409 && /(ฉบับ|แก้ไข|เปลี่ยน|อัปเดต|โหลดล่าสุด|stale|revision|version)/i.test(message);
}

export default function QcDocumentsPage({
  api,
  user,
  initialTab,
  onTabChange,
  openFiringPlanner,
}: {
  api: Api;
  user: SessionUser;
  initialTab?: QcTab;
  onTabChange?: (tab: QcTab) => void;
  openFiringPlanner?: () => void;
}) {
  const { toast } = useAlert();
  const [activeTab, setActiveTab] = useState<QcTab>(initialTab ?? 'ใบตรวจสอบคุณภาพ (LT-PD-S-01)');
  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);
  const selectTab = (next: QcTab) => {
    setActiveTab(next);
    onTabChange?.(next);
  };
  const [data, setData] = useState<Data>();
  const [selected, setSelected] = useState<number>();
  const [selectedDetail, setSelectedDetail] = useState<{ document: QcDocument; report: QcReport } | null>(null);
  const [defaultQcFilter] = useState<QcDocsFilterState>(() => defaultQcDocsFilterState());
  const {
    state: qcFilter,
    setState: setQcFilter,
    restored: qcRestored,
    clear: clearQcFilters,
  } = usePersistedScopeState<QcDocsFilterState>('qc.documents', defaultQcFilter);
  const { query, kiln, status, rangePreset, from, to, docPage } = qcFilter;
  const setQuery = (next: string) => setQcFilter((prev) => ({ ...prev, query: next, docPage: 1 }));
  const setKiln = (next: string) => setQcFilter((prev) => ({ ...prev, kiln: next, docPage: 1 }));
  const setStatus = (next: string) => setQcFilter((prev) => ({ ...prev, status: next, docPage: 1 }));
  const setRangePreset = (next: QuickRangePreset) => setQcFilter((prev) => ({ ...prev, rangePreset: next, docPage: 1 }));
  const setFrom = (next: string) => setQcFilter((prev) => ({ ...prev, from: next, docPage: 1 }));
  const setTo = (next: string) => setQcFilter((prev) => ({ ...prev, to: next, docPage: 1 }));
  const setDocPage = (next: number) => setQcFilter((prev) => ({ ...prev, docPage: next }));
  const debouncedQuery = useDebouncedValue(query, 250);
  const [docPageSize, setDocPageSizeRaw] = usePersistedPageSize('qc.documents', 25, [25, 50, 100]);
  const setDocPageSize = (next: number) => {
    setDocPageSizeRaw(next);
    setQcFilter((prev) => ({ ...prev, docPage: 1 }));
  };
  const [pagedDocs, setPagedDocs] = useState<QcDocument[]>([]);
  const [pagedReports, setPagedReports] = useState<Record<number, QcReport>>({});
  const [docsTotal, setDocsTotal] = useState(0);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorStale, setErrorStale] = useState(false);
  const [editor, setEditor] = useState<{ entry?: QcDocumentEntry; epoch?: number } | null>(null);
  const [preview, setPreview] = useState<{ content: QcReport; version?: QcReportVersion; superseded?: boolean; worksheet?: boolean } | null>(null);
  const [sourceOrder, setSourceOrder] = useState<string>();
  const request = useRef<{ key: string; body: unknown } | null>(null);
  const generation = useRef(0);

  const can = (p: string) => user.permissions.includes('finishing.' + p);
  const refresh = useCallback(async () => {
    const n = ++generation.current;
    const next = await api<Data>('/kiln/state?view=active');
    if (n === generation.current) {
      setData(next);
      setReloadNonce((v) => v + 1);
    }
    return next;
  }, [api]);

  useEffect(() => {
    void refresh().catch((e) => setError(e.message));
    return () => {
      generation.current++;
    };
  }, [refresh]);

  // Page reset on filter change is handled inside change setters so restored pages survive reload.

  useEffect(() => {
    if (activeTab !== 'ใบตรวจสอบคุณภาพ (LT-PD-S-01)' || selected !== undefined) return;
    let active = true;
    setLoadingDocs(true);
    const params = new URLSearchParams({
      page: String(docPage),
      pageSize: String(docPageSize),
    });
    if (kiln) params.set('kiln', kiln);
    if (status) params.set('status', status);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
    api<{ items: QcDocument[]; reports: Record<number, QcReport>; total: number }>(`/kiln/qc-documents?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setPagedDocs(res.items);
        setPagedReports(res.reports ?? {});
        setDocsTotal(res.total);
      })
      .catch(() => {})
      .finally(() => { if (active) setLoadingDocs(false); });
    return () => { active = false; };
  }, [api, activeTab, selected, docPage, docPageSize, kiln, status, from, to, debouncedQuery, reloadNonce]);

  useEffect(() => {
    if (selected === undefined) {
      setSelectedDetail(null);
      return;
    }
    let active = true;
    api<{ document: QcDocument; report: QcReport }>(`/kiln/qc-documents/${selected}`)
      .then((res) => { if (active) setSelectedDetail(res); })
      .catch((e) => { if (active) setError((e as Error).message); });
    return () => { active = false; };
  }, [api, selected, reloadNonce]);

  const mutate = async (command: Command, baseOverride?: Data, silentToast = false): Promise<Data | undefined> => {
    const base = baseOverride ?? data;
    if (!base || (busy && !baseOverride)) return;
    setBusy(true);
    setError('');
    setErrorStale(false);
    const key = JSON.stringify({ rev: base.revision, command });
    if (request.current?.key !== key) {
      request.current = {
        key,
        body: { request_id: crypto.randomUUID(), revision: base.revision, catalog_version: base.catalogVersion, view: 'active', command },
      };
    }
    try {
      const next = await api<Data>('/kiln/action', 'POST', request.current.body);
      setData(next);
      setReloadNonce((v) => v + 1);
      request.current = null;
      if (!silentToast) toast.success('บันทึกข้อมูล QC เรียบร้อย');
      return next;
    } catch (e) {
      const message = qcErrorMessage((e as Error).message);
      const code = (e as { status?: number } | null)?.status;
      const stale = isConcurrentConflict(code, message);
      setError(message);
      setErrorStale(stale);
      if (!editor) {
        const copy = splitAlertCopy(message, 'ทำรายการ QC ไม่สำเร็จ');
        if (stale) toast.warning(copy.title, copy.detail);
        else toast.error(copy.title, copy.detail);
      }
      return;
    } finally {
      if (!baseOverride) setBusy(false);
    }
  };

  const saveEntryAndOptionalConfirm = async (command: Command, confirmNow = false): Promise<boolean> => {
    if (!confirmNow || command.op !== 'qc-draft-save') {
      return Boolean(await mutate(command));
    }
    setBusy(true);
    try {
      const afterSave = await mutate(command, data, true);
      if (!afterSave) return false;
      const freshDetail = await api<{ document: QcDocument; report: QcReport }>(`/kiln/qc-documents/${command.documentId}`);
      setSelectedDetail(freshDetail);
      const targetEntryId =
        command.entryId ??
        freshDetail.document.entries
          .filter((e) => e.status === 'draft')
          .at(-1)?.id;
      if (!targetEntryId) {
        toast.success('บันทึกร่างผลคัดแล้ว');
        return true;
      }
      const afterConfirm = await mutate(
        { op: 'qc-draft-confirm', documentId: command.documentId, entryId: targetEntryId },
        afterSave,
        true,
      );
      if (!afterConfirm) return false;
      toast.success('บันทึกและยืนยันผลคัดเรียบร้อย', 'สามารถจัดสรรยอด A+ ให้ออเดอร์หรือรับสต็อกต่อได้ทันที');
      return true;
    } finally {
      setBusy(false);
    }
  };

  const reload = async () => {
    if (busy) return;
    try {
      await refresh();
      request.current = null;
      setError('');
      setErrorStale(false);
      if (selected !== undefined) {
        const fresh = await api<{ document: QcDocument; report: QcReport }>(`/kiln/qc-documents/${selected}`);
        setSelectedDetail(fresh);
        const latest = fresh.document.entries.find((e) => e.id === editor?.entry?.id);
        const result = refreshedEditor(editor?.entry, latest);
        if (result.kind === 'close') {
          setEditor(null);
          toast.warning('ผลคัดที่กำลังแก้มีสถานะเปลี่ยนแล้ว', 'กรุณาตรวจรายการล่าสุดก่อนทำรายการต่อ');
        } else if (result.kind === 'replace') {
          setEditor({ entry: result.entry, epoch: (editor?.epoch ?? 0) + 1 });
          toast.warning('มีการแก้ไขผลคัดนี้แล้ว', 'โหลดค่าล่าสุดแทนค่าที่เปิดค้างไว้ กรุณาตรวจทานและกรอกใหม่');
        } else {
          toast.info('โหลดข้อมูลล่าสุดแล้ว', 'กรุณาตรวจทานก่อนส่งอีกครั้ง');
        }
      } else {
        toast.info('โหลดข้อมูลล่าสุดแล้ว');
      }
    } catch (e) {
      setError((e as Error).message);
      setErrorStale(false);
    }
  };

  const kpi = useMemo(() => {
    if (!data) return null;
    if (data.qcKpi) {
      return {
        candidatesCount: data.qcKpi.pendingCandidates,
        openDocsCount: data.qcKpi.draftDocs,
        aPlusPendingAlloc: data.qcKpi.pendingAllocations,
        repairPendingPrepare: data.qcKpi.pendingRepairs,
      };
    }
    return computeQcKpi({
      qcCandidatesCount: data.qcCandidates?.length ?? 0,
      qcReports: data.qcReports,
      qcs: data.state.qcs,
      allocations: data.state.allocations,
      repairReady: data.state.repairReady,
    });
  }, [data]);

  if (!data || !kpi) {
    return (
      <Section title="ใบตรวจสอบคุณภาพ">
        {error ? (
          <InlineAlert
            tone="error"
            title="โหลดข้อมูล QC ไม่สำเร็จ"
            detail={error}
            action={
              <button className="button secondary" onClick={() => void reload()}>
                โหลดใหม่
              </button>
            }
          />
        ) : (
          <p role="status">กำลังโหลดข้อมูล QC…</p>
        )}
      </Section>
    );
  }

  const documents = pagedDocs;
  const doc = selected !== undefined ? selectedDetail?.document : undefined;
  const report = selected !== undefined ? selectedDetail?.report : undefined;
  const button = (label: string, command: Command, permission = 'qc') =>
    can(permission) && (
      <button className="button secondary" disabled={busy} onClick={() => void mutate(command)}>
        {label}
      </button>
    );

  // Compute remaining A+ / repair for the currently open QC document so we can show a 1-click next-step CTA
  const docAPlusLeft = report?.counts['A+'] ?? 0;
  const docRepairTotal = (report?.counts.underfired ?? 0) + (report?.counts.touchup ?? 0);

  const tabCounts: Record<QcTab, number> = {
    'ใบตรวจสอบคุณภาพ (LT-PD-S-01)': kpi.candidatesCount + kpi.openDocsCount,
    'จัดสรรออเดอร์ / รับสต็อก': kpi.aPlusPendingAlloc,
    'ซ่อม / เผาซ้ำ': kpi.repairPendingPrepare,
  };

  return (
    <div className="qc-documents kiln-workspace">
      <section className="kiln-kpi-strip" aria-label="สรุปงานค้างตรวจสอบคุณภาพ">
        <article className="kiln-kpi-card">
          <span>1. รอเปิดใบ QC</span>
          <strong className="kiln-num">
            {kpi.candidatesCount} <small>ชุดงาน</small>
          </strong>
        </article>
        <article className="kiln-kpi-card">
          <span>2. ใบ QC ที่กำลังคัด/ค้าง</span>
          <strong className="kiln-num">
            {kpi.openDocsCount} <small>ใบ</small>
          </strong>
        </article>
        <article className="kiln-kpi-card">
          <span>3. A+ รอจัดสรร / ลงสต็อก</span>
          <strong className="kiln-num">
            {qty(kpi.aPlusPendingAlloc)} <small>แผ่น</small>
          </strong>
        </article>
        <article className="kiln-kpi-card">
          <span>4. งานซ่อมรอเตรียม</span>
          <strong className="kiln-num">
            {qty(kpi.repairPendingPrepare)} <small>แผ่น</small>
          </strong>
        </article>
      </section>

      <div className="kiln-tab-bar" role="tablist" aria-label="ส่วนตรวจสอบคุณภาพ">
        <div className="kiln-tab-list">
          {QC_TABS.map((tab) => {
            const badge = tabCounts[tab];
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={activeTab === tab}
                className={`kiln-tab-btn${activeTab === tab ? ' is-active' : ''}`}
                onClick={() => {
                  selectTab(tab);
                  setError('');
                }}
              >
                {tab}
                {badge > 0 ? <span className="qc-tab-badge kiln-num">{qty(badge)}</span> : null}
              </button>
            );
          })}
        </div>
        <div className="kiln-tab-tools">
          <button type="button" className="button secondary kiln-sm-btn" disabled={busy} onClick={() => void reload()}>
            โหลดข้อมูลล่าสุด
          </button>
        </div>
      </div>

      {error && !editor ? (
        <InlineAlert
          tone={errorStale ? 'warning' : 'error'}
          {...splitAlertCopy(error, 'ทำรายการ QC ไม่สำเร็จ')}
          action={
            <button className="button secondary" disabled={busy} onClick={() => void reload()}>
              โหลดล่าสุดและตรวจทาน
            </button>
          }
        />
      ) : null}

      {activeTab === 'ใบตรวจสอบคุณภาพ (LT-PD-S-01)' && selected === undefined ? (
        <RestoredFilterBanner
          visible={
            qcRestored &&
            (Boolean(query.trim()) ||
              Boolean(kiln) ||
              Boolean(status) ||
              rangePreset !== defaultQcFilter.rangePreset ||
              docPage > 1)
          }
          onClear={clearQcFilters}
        />
      ) : null}

      {activeTab === 'จัดสรรออเดอร์ / รับสต็อก' ? (
        <QcAllocationsTab
          api={api}
          data={data}
          reloadNonce={reloadNonce}
          busy={busy}
          canAllocate={can('allocate')}
          canStock={can('stock')}
          canCorrect={can('correct')}
          onMutate={(cmd) => mutate(cmd)}
        />
      ) : null}

      {activeTab === 'ซ่อม / เผาซ้ำ' ? (
        <QcRepairTab
          api={api}
          data={data}
          reloadNonce={reloadNonce}
          busy={busy}
          canQc={can('qc')}
          canCorrect={can('correct')}
          onMutate={(cmd) => mutate(cmd)}
          onOpenFiringPlanner={openFiringPlanner}
        />
      ) : null}

      {activeTab === 'ใบตรวจสอบคุณภาพ (LT-PD-S-01)'
        ? !doc || !report
          ? (
            <>
              <Section title={`ขั้นที่ 1 · งานออกเตาที่พร้อมเปิดใบ QC (${data.qcCandidates?.length ?? 0})`}>
                <div className="pressing-cards">
                  {(data.qcCandidates ?? []).map((candidate) => (
                    <Card
                      key={candidate.groupKey}
                      title={`${candidate.kiln ? candidate.kiln + (candidate.rail ? ` ราง ${candidate.rail} · ` : ' · ') : ''}รอบ #${candidate.roundId} · ${candidate.loads[0].name}`}
                      meta={<p>{candidate.loads.map((l) => l.reference).join(' / ')}</p>}
                      actions={
                        can('qc') && (
                          <button
                            className="button primary"
                            disabled={busy}
                            onClick={async () => {
                              const next = await mutate({ op: 'qc-document-open', loadId: candidate.loads[0].id });
                              if (next) {
                                const latestList = await api<{ items: QcDocument[] }>('/kiln/qc-documents?page=1&pageSize=10');
                                const saved = latestList.items.find((d) => d.groupKey === candidate.groupKey);
                                if (saved) setSelected(saved.id);
                              }
                            }}
                          >
                            เปิดใบ QC เพื่อเริ่มคัด
                          </button>
                        )
                      }
                    >
                      <p>
                        {candidate.loads[0].clay} {candidate.loads[0].clayColor} · {candidate.loads[0].color || 'ไม่มีสี'}
                      </p>
                      <UnloadSummaryCard
                        summary={candidate.unloadSummary}
                        roundId={candidate.roundId}
                        startedAt={candidate.startedAt}
                        unloadedAt={candidate.unloadedAt}
                        compact
                      />
                    </Card>
                  ))}
                </div>
                {!data.qcCandidates?.length ? (
                  <p className="helper">ยังไม่มีงานที่พร้อมเปิดใบ QC เมื่อกดยืนยันเอาออกจากหน้างานเตา งานจะส่งมาขึ้นคิวที่นี่ทันที</p>
                ) : null}
              </Section>

              <Section title={`ขั้นที่ 2 · รายการใบตรวจสอบคุณภาพ LT-PD-S-01 (${qty(docsTotal)} ใบตามเงื่อนไข)`}>
                <p className="helper">หนึ่งใบต่อรอบเผาและสินค้า/ดิน/สีเดียวกัน แยกยอดตามออเดอร์ต้นทาง</p>
                <div className="qc-filters">
                  <Field label="ค้นเลข QC / ออเดอร์ / ผู้คัด / ใบสั่งผลิต" value={query} onChange={(e) => setQuery(e.target.value)} />
                  <Choice
                    label="เตา"
                    name="kiln"
                    value={kiln}
                    onChange={setKiln}
                    empty="ทุกเตา"
                    options={data.state.kilns.map((k) => ({ value: k.name, label: k.name }))}
                  />
                  <Choice
                    label="สถานะ"
                    name="status"
                    value={status}
                    onChange={setStatus}
                    empty="ทุกสถานะ"
                    options={[
                      { value: 'draft', label: 'มีผลคัดร่างค้าง' },
                      { value: 'pending', label: 'ยังคัดไม่ครบ' },
                      { value: 'ready', label: 'คัดครบพร้อมออกฉบับทางการ' },
                    ]}
                  />
                </div>
                <div style={{ marginBottom: 12 }}>
                  <QuickRangeBar
                    preset={rangePreset}
                    from={from}
                    to={to}
                    onChange={({ preset, from: nextFrom, to: nextTo }) => {
                      setRangePreset(preset);
                      setFrom(nextFrom);
                      setTo(nextTo);
                    }}
                  />
                </div>
                <div className="qc-table-scroll">
                  <table className="qc-table">
                    <thead>
                      <tr>
                        <th>เลข QC / ออเดอร์</th>
                        <th>เตา / ชิ้นงาน</th>
                        <th>เข้า / ออก</th>
                        <th>ยืนยันแล้ว</th>
                        <th>ยังไม่คัด</th>
                        <th>สถานะ</th>
                        <th>เปิด</th>
                      </tr>
                    </thead>
                    <tbody>
                      {documents.map((d) => {
                          const r = pagedReports[d.id];
                          if (!r) return null;
                          return (
                            <tr key={d.id}>
                              <td>
                                <strong>{d.number}</strong>
                                <br />
                                {r.orders.map((o) => o.reference).join(' / ')}
                              </td>
                              <td>
                                {r.kiln} · รอบ #{r.roundId}
                                <br />
                                {r.name}
                                <br />
                                {r.clay} {r.clayColor} · {r.color || 'ไม่มีสี'}
                              </td>
                              <td className="kiln-num-col">{r.input.toLocaleString('th-TH')}</td>
                              <td className="kiln-num-col">{r.confirmed.toLocaleString('th-TH')}</td>
                              <td className="kiln-num-col">{r.pending.toLocaleString('th-TH')}</td>
                              <td>{reportStatus(r)}</td>
                              <td>
                                <button
                                  className="button secondary kiln-sm-btn"
                                  onClick={() => {
                                    setSelected(d.id);
                                    setError('');
                                    setErrorStale(false);
                                  }}
                                >
                                  เปิดใบ
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
                {documents.length === 0 && !loadingDocs ? (
                  <p className="helper">ไม่พบใบ QC ในช่วงเวลาหรือตัวกรองที่เลือก</p>
                ) : null}
                <PaginationBar
                  page={docPage}
                  pageSize={docPageSize}
                  total={docsTotal}
                  pageSizeOptions={[25, 50, 100]}
                  unitLabel="ใบ"
                  loading={loadingDocs}
                  onPageChange={setDocPage}
                  onPageSizeChange={setDocPageSize}
                />
              </Section>
            </>
          )
          : (
            <>
              <Section
                title={`${doc.number} · ${reportStatus(report)}`}
                action={
                  <button
                    className="button secondary"
                    onClick={() => {
                      setSelected(undefined);
                      setEditor(null);
                    }}
                  >
                    ← กลับรายการใบ QC
                  </button>
                }
              >
                <Facts
                  values={{
                    'เตา / เบอร์ / รอบ': `${report.kiln} / ${report.rail} / #${report.roundId}`,
                    ชิ้นงาน: report.name,
                    'ดิน / สี': `${report.clay} ${report.clayColor} · ${report.color || 'ไม่มีสี'}`,
                    'วันที่เข้า / ออก': `${qcDateTime(report.startedAt)} / ${qcDateTime(report.withdrawnAt)}`,
                    ตรวจช่วงวันที่: thaiDateRange(report.entries.map((e) => e.at)),
                    เข้าเตา: report.input.toLocaleString('th-TH'),
                    'ออกเตา (อ้างยอดเข้า)': report.output.toLocaleString('th-TH'),
                    ยืนยันแล้ว: report.confirmed.toLocaleString('th-TH'),
                    ยังไม่คัด: report.pending.toLocaleString('th-TH'),
                    ร่างที่ยังไม่ยืนยัน: report.draftPieces.toLocaleString('th-TH'),
                  }}
                />
                <UnloadSummaryCard
                  summary={report.unloadSummary}
                  roundId={report.roundId}
                  startedAt={report.startedAt}
                  unloadedAt={report.unloadedAt}
                />
                <p>
                  <strong>อ้างอิงออเดอร์:</strong> {report.orders.map((o) => o.reference).join(' / ')}
                </p>

                <div className="pressing-actions">
                  {can('qc') ? (
                    <button
                      className="button primary"
                      disabled={busy || report.pending === 0}
                      onClick={() => {
                        setError('');
                        setErrorStale(false);
                        setEditor({});
                      }}
                    >
                      + บันทึกผลคัด
                    </button>
                  ) : null}
                  <button className="button secondary" onClick={() => setPreview({ content: report, worksheet: true })}>
                    พิมพ์ใบจดหน้างาน
                  </button>
                  <button className="button secondary" onClick={() => setPreview({ content: report })}>
                    ดู / พิมพ์ร่าง
                  </button>
                  {report.ready ? (
                    <button
                      className="button primary"
                      disabled={busy}
                      onClick={async () => {
                        const next = await mutate({ op: 'qc-document-issue', documentId: doc.id });
                        const latest = next?.state.qcDocuments?.find((d) => d.id === doc.id)?.reports.at(-1);
                        if (latest) setPreview({ content: latest.content, version: latest });
                      }}
                    >
                      {report.officialCurrent ? 'พิมพ์ฉบับทางการซ้ำ' : 'สร้างฉบับทางการ'}
                    </button>
                  ) : null}
                </div>

                {docAPlusLeft > 0 || docRepairTotal > 0 ? (
                  <InlineAlert
                    tone="info"
                    title="ขั้นถัดไปหลังยืนยันผลคัด"
                    detail={
                      docAPlusLeft > 0
                        ? `มีเกรด A+ ยืนยันแล้ว ${qty(docAPlusLeft)} แผ่น พร้อมจัดสรรให้ออเดอร์ลูกค้าและรับส่วนเกินเข้าสต็อกสินค้าสำเร็จ`
                        : `มีงานไม่สุก/แต้ม ${qty(docRepairTotal)} แผ่น สามารถไปยืนยันพร้อมกลับเข้าเตาได้ที่แท็บ ซ่อม / เผาซ้ำ`
                    }
                    action={
                      <div className="pressing-actions">
                        {docAPlusLeft > 0 ? (
                          <button
                            type="button"
                            className="button primary kiln-sm-btn"
                            onClick={() => setActiveTab('จัดสรรออเดอร์ / รับสต็อก')}
                          >
                            ไปจัดสรรออเดอร์ / รับสต็อก ({qty(docAPlusLeft)} แผ่น) →
                          </button>
                        ) : null}
                        {docRepairTotal > 0 ? (
                          <button
                            type="button"
                            className="button secondary kiln-sm-btn"
                            onClick={() => setActiveTab('ซ่อม / เผาซ้ำ')}
                          >
                            ไปซ่อม / เผาซ้ำ ({qty(docRepairTotal)} แผ่น) →
                          </button>
                        ) : null}
                      </div>
                    }
                  />
                ) : null}

                {!report.ready ? (
                  <InlineAlert tone="warning" title="ยังไม่ครบเงื่อนไขก่อนออกฉบับทางการ" detail={report.missing.join(' · ')} />
                ) : null}
                {doc.reports.length > 0 && !report.officialCurrent ? (
                  <InlineAlert
                    tone="warning"
                    title="ฉบับทางการเดิมเก่ากว่าการแก้ไขล่าสุด"
                    detail="ฉบับเดิมมีข้อมูลก่อนการแก้ไข กรุณาตรวจและออกฉบับใหม่เมื่อข้อมูลครบ"
                  />
                ) : null}
              </Section>

              <Section title="ยอดยืนยันแยกตามออเดอร์">
                <div className="qc-table-scroll">
                  <table className="qc-table">
                    <thead>
                      <tr>
                        <th>ออเดอร์ / ต้นทาง</th>
                        <th>เข้า</th>
                        {Object.values(outcomeLabels).map((n) => (
                          <th key={n}>{n}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {report.orders.map((order) => (
                        <tr key={order.orderKey}>
                          <td>
                            {order.reference}
                            <br />
                            ใบสั่งผลิต #{order.orderKey.replace('order:', '')}
                            <br />
                            {report.sources
                              .filter((s) => order.loadIds.includes(s.id))
                              .map((source) => (
                                <p key={source.id}>
                                  รายการเข้าเตา #{source.id} · {sourceLabel(source)}{' '}
                                  {source.parentDocumentId ? (
                                    <button className="button secondary kiln-sm-btn" onClick={() => setSelected(source.parentDocumentId)}>
                                      เปิดใบ QC ต้นทาง
                                    </button>
                                  ) : null}
                                </p>
                              ))}
                            {user.permissions.includes('pressing.read') ? (
                              <button className="button secondary kiln-sm-btn" onClick={() => setSourceOrder(order.orderKey)}>
                                เปิดใบสั่งผลิตต้นทาง
                              </button>
                            ) : null}
                          </td>
                          <td className="kiln-num-col">{order.input}</td>
                          {Object.keys(outcomeLabels).map((k) => (
                            <td key={k} className="kiln-num-col">
                              {order.counts[k as keyof typeof order.counts]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Section>

              <Section title="ผลคัดแต่ละครั้ง">
                <div className="pressing-cards">
                  {doc.entries
                    .filter((e) => e.status !== 'cancelled')
                    .map((entry) => {
                      const actual = entry.status === 'confirmed' ? report.entries.find((e) => e.id === entry.id)! : entry;
                      return (
                        <Card
                          key={entry.id}
                          title={`${entry.status === 'draft' ? 'ร่าง' : 'ยืนยันแล้ว'} #${entry.id} · ${qcDateTime(entry.at)}`}
                          meta={
                            <p>
                              ผู้คัด: {entry.workers.map((w) => w.name).join(', ') || 'ยังไม่ระบุ'} · บันทึกโดย {entry.recordedBy}
                            </p>
                          }
                          actions={
                            <>
                              {entry.status === 'draft' ? (
                                <>
                                  {can('qc') ? (
                                    <button
                                      className="button secondary kiln-sm-btn"
                                      disabled={busy}
                                      onClick={() => {
                                        setError('');
                                        setErrorStale(false);
                                        setEditor({ entry });
                                      }}
                                    >
                                      แก้ร่าง
                                    </button>
                                  ) : null}
                                  {button('ยืนยันครั้งนี้', { op: 'qc-draft-confirm', documentId: doc.id, entryId: entry.id })}
                                  {button('ยกเลิกร่าง', { op: 'qc-draft-delete', documentId: doc.id, entryId: entry.id })}
                                </>
                              ) : can('correct') && can('qc') ? (
                                <button
                                  className="button warning kiln-sm-btn"
                                  disabled={busy}
                                  onClick={() => {
                                    setError('');
                                    setErrorStale(false);
                                    setEditor({ entry: actual });
                                  }}
                                >
                                  แก้ผลยืนยัน
                                </button>
                              ) : null}
                            </>
                          }
                        >
                          {actual.lines.map((line) => (
                            <p key={line.loadId}>
                              รายการเข้าเตา #{line.loadId}:{' '}
                              {Object.entries(outcomeLabels)
                                .map(([k, label]) => `${label} ${line.counts[k as keyof typeof line.counts]}`)
                                .join(' · ')}
                            </p>
                          ))}
                          {entry.note ? <p>{entry.note}</p> : null}
                        </Card>
                      );
                    })}
                </div>
                {doc.entries.length === 0 ? <p className="helper">ยังไม่มีผลคัด กดปุ่ม “+ บันทึกผลคัด” ด้านบนเพื่อเริ่มบันทึก</p> : null}
              </Section>

              <Section title="ฉบับเอกสารและประวัติการแก้ไข">
                {doc.reports.map((version) => (
                  <p key={version.revision}>
                    {reportRevisionLabel(version.revision)} · {qcDateTime(version.createdAt)} · {version.createdBy}{' '}
                    <button
                      className="button secondary kiln-sm-btn"
                      onClick={() =>
                        setPreview({
                          content: version.content,
                          version,
                          superseded: !report.officialCurrent || version !== doc.reports.at(-1),
                        })
                      }
                    >
                      ดูฉบับนี้
                    </button>
                  </p>
                ))}
                {doc.corrections.map((correction, i) => (
                  <p key={i}>
                    {qcDateTime(correction.at)} · {correction.actor} · {correction.reason}
                  </p>
                ))}
                {!doc.reports.length && !doc.corrections.length ? <p className="helper">ยังไม่มีฉบับทางการหรือการแก้ไข</p> : null}
              </Section>

              {editor ? (
                <EntryForm
                  key={`${editor.entry?.id ?? 'new'}:${editor.epoch ?? 0}`}
                  document={doc}
                  report={report}
                  unloadedAt={report.unloadedAt}
                  workers={data.qcWorkers ?? []}
                  workerRule={data.qcWorkerRule ?? null}
                  entry={editor.entry}
                  busy={busy}
                  error={error}
                  stale={errorStale}
                  onSave={saveEntryAndOptionalConfirm}
                  onClose={() => setEditor(null)}
                  onReload={reload}
                  refreshed={(editor.epoch ?? 0) > 0}
                />
              ) : null}
            </>
          )
        : null}

      {preview ? (
        <ReportView
          report={preview.content}
          version={preview.version}
          superseded={preview.superseded}
          worksheet={preview.worksheet}
          onClose={() => setPreview(null)}
        />
      ) : null}
      {sourceOrder ? <SourceOrder api={api} orderKey={sourceOrder} onClose={() => setSourceOrder(undefined)} /> : null}
    </div>
  );
}
