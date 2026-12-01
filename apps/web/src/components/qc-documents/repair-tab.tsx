"use client";

import { useMemo, useState } from 'react';
import { Field } from '../fields';
import { NumberInput } from '../kiln-prototype/forms';
import {
  type Command,
  type Data,
  fieldNumber as n,
  fieldText as t,
  outcomeNames,
  qty,
} from '../kiln-prototype/types';
import { Card, Facts, Modal, Section } from '../pressing/shared';

interface RepairTarget {
  qcId: number;
  kind: 'underfired' | 'touchup';
  title: string;
  totalSent: number;
  currentReady: number;
}

export function QcRepairTab({
  data,
  busy,
  canQc,
  canCorrect,
  onMutate,
  onOpenFiringPlanner,
}: {
  data: Data;
  busy: boolean;
  canQc: boolean;
  canCorrect: boolean;
  onMutate: (command: Command) => Promise<Data | undefined>;
  onOpenFiringPlanner?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [readyTarget, setReadyTarget] = useState<RepairTarget | null>(null);
  const [correctTarget, setCorrectTarget] = useState<RepairTarget | null>(null);

  const qcMap = useMemo(() => new Map(data.state.qcs.map((q) => [q.id, q])), [data.state.qcs]);

  const repairs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.sources.filter((s) => {
      if (!s.sourceId.startsWith('repair:')) return false;
      if (!q) return true;
      return `${s.reference} ${s.name} ${s.color} ${s.code} ${s.sourceId}`.toLowerCase().includes(q);
    });
  }, [data.sources, query]);

  return (
    <div className="kiln-modal-stack">
      <div className="kiln-planner-toolbar">
        <Field
          label="ค้นหางานซ่อม / ออเดอร์ / สี"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="พิมพ์รหัสออเดอร์ สินค้า หรือสี…"
        />
        {onOpenFiringPlanner ? (
          <button type="button" className="button secondary" onClick={onOpenFiringPlanner}>
            ไปหน้า วางแผนงานเตา เพื่อจองเผาซ้ำ
          </button>
        ) : null}
      </div>

      <Section title="คิวซ่อมและของพร้อมกลับเข้าเตา (ไม่สุก / แต้ม)">
        {repairs.length > 0 ? (
          <div className="pressing-cards">
            {repairs.map((s) => {
              const [, qcIdStr, kindRaw] = s.sourceId.split(':');
              const qcId = Number(qcIdStr);
              const kind = kindRaw as 'underfired' | 'touchup';
              const q = qcMap.get(qcId);
              if (!q) return null;
              const waitingPrepare = q.counts[kind] - s.sourceReady;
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
                              totalSent: q.counts[kind],
                              currentReady: s.sourceReady,
                            })
                          }
                        >
                          ยืนยันพร้อมกลับเข้าเตา
                        </button>
                      ) : null}
                      {canCorrect && canQc && s.sourceReady > 0 ? (
                        <button
                          type="button"
                          className="button warning kiln-sm-btn"
                          disabled={busy}
                          onClick={() =>
                            setCorrectTarget({
                              qcId,
                              kind,
                              title,
                              totalSent: q.counts[kind],
                              currentReady: s.sourceReady,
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
                    {s.name} · {s.color || 'บรีส'}
                  </p>
                  <Facts
                    values={{
                      ผลคัดส่งซ่อม: qty(q.counts[kind]),
                      ยังรอเตรียม: qty(waitingPrepare),
                      ยืนยันพร้อมสะสม: qty(s.sourceReady),
                      พร้อมยังไม่กัน: qty(s.available),
                      'กัน/เข้าเผาซ้ำแล้ว': qty(s.sourceUsed),
                    }}
                  />
                </Card>
              );
            })}
          </div>
        ) : (
          <p className="helper">ยังไม่มีคิวงานไม่สุกหรือแต้มที่รอซ่อม/เผาซ้ำ</p>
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
