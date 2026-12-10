"use client";

import { useEffect, useState } from 'react';
import { useDebouncedValue } from '../../lib/pagination';
import type { Api } from '../../lib/types';
import { Field } from '../fields';
import { NumberInput } from '../kiln-prototype/forms';
import {
  type Command,
  type Data,
  type Source,
  fieldNumber as n,
  fieldText as t,
  outcomeNames,
  qty,
} from '../kiln-prototype/types';
import { Card, Facts, Modal, Section } from '../pressing/shared';
import { PaginationBar } from '../ui/pagination';
import { usePersistedPageSize, usePersistedScopeState } from '../../lib/workspace-state';

interface RepairTarget {
  qcId: number;
  kind: 'underfired' | 'touchup';
  title: string;
  totalSent: number;
  currentReady: number;
}

interface PagedRepairRow {
  source: Source;
  qcId: number;
  kind: 'underfired' | 'touchup';
  qcAt: string;
  totalPieces: number;
  readyPieces: number;
  usedPieces: number;
  waitingPrepare: number;
  waitingFire: number;
}

export function QcRepairTab({
  api,
  reloadNonce = 0,
  busy,
  canQc,
  canCorrect,
  onMutate,
  onOpenFiringPlanner,
}: {
  api: Api;
  data: Data;
  reloadNonce?: number;
  busy: boolean;
  canQc: boolean;
  canCorrect: boolean;
  onMutate: (command: Command) => Promise<Data | undefined>;
  onOpenFiringPlanner?: () => void;
}) {
  const { state: repairState, setState: setRepairState } = usePersistedScopeState<{
    query: string;
    onlyPending: boolean;
    page: number;
  }>('qc.repair', {
    query: '',
    onlyPending: true,
    page: 1,
  });
  const { query, onlyPending, page } = repairState;
  const setQuery = (next: string) => setRepairState((prev) => ({ ...prev, query: next, page: 1 }));
  const setOnlyPending = (next: boolean) => setRepairState((prev) => ({ ...prev, onlyPending: next, page: 1 }));
  const setPage = (next: number) => setRepairState((prev) => ({ ...prev, page: next }));
  const debouncedQuery = useDebouncedValue(query, 250);
  const [pageSize, setPageSizeRaw] = usePersistedPageSize('qc.repair', 20, [20, 50, 100]);
  const setPageSize = (next: number) => {
    setPageSizeRaw(next);
    setRepairState((prev) => ({ ...prev, page: 1 }));
  };
  const [rows, setRows] = useState<PagedRepairRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [readyTarget, setReadyTarget] = useState<RepairTarget | null>(null);
  const [correctTarget, setCorrectTarget] = useState<RepairTarget | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      onlyPending: String(onlyPending),
    });
    if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
    api<{ items: PagedRepairRow[]; total: number }>(`/kiln/repairs?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setRows(res.items);
        setTotal(res.total);
      })
      .catch(() => {})
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, page, pageSize, onlyPending, debouncedQuery, reloadNonce]);

  return (
    <div className="kiln-modal-stack">
      <div className="kiln-planner-toolbar">
        <Field
          label="ค้นหางานซ่อม / ออเดอร์ / สี"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="พิมพ์รหัสออเดอร์ สินค้า หรือสี…"
        />
        <label className="check-line">
          <input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} />
          <span>แสดงเฉพาะงานที่ยังมียอดรอซ่อม/รอเผาซ้ำ</span>
        </label>
        {onOpenFiringPlanner ? (
          <button type="button" className="button secondary" onClick={onOpenFiringPlanner}>
            ไปหน้า วางแผนงานเตา เพื่อจองเผาซ้ำ
          </button>
        ) : null}
      </div>

      <Section title={`คิวซ่อมและของพร้อมกลับเข้าเตา (${qty(total)} รายการ)`}>
        {rows.length > 0 ? (
          <>
          <div className="pressing-cards">
            {rows.map((row) => {
              const s = row.source;
              const { qcId, kind, totalPieces, readyPieces, usedPieces, waitingPrepare } = row;
              const title = `${s.code} · ผลคัด #${qcId} · ${outcomeNames[kind]}`;

              return (
                <Card
                  key={s.sourceId}
                  title={title}
                  meta={<span className="badge neutral">{s.reference}</span>}
                  actions={
                    <>
                      {canQc && waitingPrepare > 0 ? (
                        <button
                          type="button"
                          className="button primary kiln-sm-btn"
                          disabled={busy}
                          onClick={() =>
                            setReadyTarget({
                              qcId,
                              kind,
                              title,
                              totalSent: totalPieces,
                              currentReady: readyPieces,
                            })
                          }
                        >
                          ยืนยันพร้อมกลับเข้าเตา
                        </button>
                      ) : null}
                      {canCorrect && canQc && readyPieces > 0 ? (
                        <button
                          type="button"
                          className="button warning kiln-sm-btn"
                          disabled={busy}
                          onClick={() =>
                            setCorrectTarget({
                              qcId,
                              kind,
                              title,
                              totalSent: totalPieces,
                              currentReady: readyPieces,
                            })
                          }
                        >
                          แก้ยอดซ่อมพร้อม
                        </button>
                      ) : null}
                      {s.available > 0 && onOpenFiringPlanner ? (
                        <button
                          type="button"
                          className="button secondary kiln-sm-btn"
                          onClick={onOpenFiringPlanner}
                        >
                          จองเผาซ้ำในงานเตา
                        </button>
                      ) : null}
                    </>
                  }
                >
                  <p className="helper">
                    {s.name} · {s.color || 'ไม่เคลือบ (เผาตรง)'}
                  </p>
                  <Facts
                    values={{
                      ผลคัดส่งซ่อม: qty(totalPieces),
                      ยังรอเตรียม: qty(waitingPrepare),
                      ยืนยันพร้อมสะสม: qty(readyPieces),
                      พร้อมยังไม่กัน: qty(s.available),
                      'กัน/เข้าเผาซ้ำแล้ว': qty(usedPieces),
                    }}
                  />
                </Card>
              );
            })}
          </div>
          <PaginationBar
            page={page}
            pageSize={pageSize}
            total={total}
            pageSizeOptions={[20, 40, 60]}
            unitLabel="รายการ"
            loading={loading}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
          </>
        ) : (
          <p className="helper">{loading ? 'กำลังโหลดคิวงานซ่อม…' : 'ยังไม่มีคิวงานไม่สุกหรือแต้มที่รอซ่อม/เผาซ้ำ'}</p>
        )}
        <p className="helper">
          เมื่อยืนยันพร้อมกลับเข้าเตาแล้ว รายการจะไปปรากฏเป็นต้นทางรหัส ODP/OSP ในหน้า <strong>งานเตา → วางแผน</strong> โดยอัตโนมัติ
        </p>
      </Section>

      {readyTarget ? (
        <Modal
          title={`ยืนยันซ่อมพร้อมกลับเข้าเตา · ${readyTarget.title}`}
          size="md"
          busy={busy}
          onClose={() => setReadyTarget(null)}
        >
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const f = new FormData(event.currentTarget);
              const next = await onMutate({
                op: 'repair-ready',
                qcId: readyTarget.qcId,
                kind: readyTarget.kind,
                pieces: n(f, 'pieces'),
              });
              if (next) setReadyTarget(null);
            }}
          >
            <div className="modal-body kiln-modal-stack">
              <p className="helper">
                ส่งซ่อมทั้งหมด {qty(readyTarget.totalSent)} แผ่น · ยืนยันพร้อมแล้ว {qty(readyTarget.currentReady)} แผ่น · เหลือรอเตรียม{' '}
                {qty(readyTarget.totalSent - readyTarget.currentReady)} แผ่น
              </p>
              <NumberInput
                name="pieces"
                label="จำนวนซ่อม/เตรียมเสร็จเพิ่ม (แผ่น)"
                min={1}
                value={Math.max(1, readyTarget.totalSent - readyTarget.currentReady)}
              />
            </div>
            <div className="modal-foot">
              <button type="button" className="button secondary" disabled={busy} onClick={() => setReadyTarget(null)}>
                ยกเลิก
              </button>
              <button type="submit" className="button primary" disabled={busy}>
                {busy ? 'กำลังบันทึก…' : 'ยืนยันพร้อมกลับเข้าเตา'}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {correctTarget ? (
        <Modal
          title={`แก้ยอดซ่อมพร้อมสะสม · ${correctTarget.title}`}
          size="md"
          busy={busy}
          onClose={() => setCorrectTarget(null)}
        >
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const f = new FormData(event.currentTarget);
              const next = await onMutate({
                op: 'correct',
                repairReady: [{ qcId: correctTarget.qcId, kind: correctTarget.kind, pieces: n(f, 'pieces') }],
                reason: t(f, 'reason'),
                note: t(f, 'note'),
              });
              if (next) setCorrectTarget(null);
            }}
          >
            <div className="modal-body kiln-modal-stack">
              <p className="helper">ยอดส่งซ่อมทั้งหมด {qty(correctTarget.totalSent)} แผ่น</p>
              <NumberInput name="pieces" label="ยอดยืนยันพร้อมสะสมที่ถูกต้อง (แผ่น)" min={0} value={correctTarget.currentReady} />
              <Field name="reason" label="เหตุผลการแก้ไข" required />
              <Field name="note" label="หมายเหตุเพิ่มเติม (ไม่บังคับ)" />
            </div>
            <div className="modal-foot">
              <button type="button" className="button secondary" disabled={busy} onClick={() => setCorrectTarget(null)}>
                ยกเลิก
              </button>
              <button type="submit" className="button warning" disabled={busy}>
                {busy ? 'กำลังบันทึก…' : 'บันทึกการแก้ไข'}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
