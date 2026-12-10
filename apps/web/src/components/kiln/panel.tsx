"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Kiln, Round } from '../../../../api/src/kiln-prototype/model';
import { splitAlertCopy } from '../../lib/alerts';
import { formatSqm, getKilnStatus } from '../../lib/kiln';
import type { Api, SessionUser } from '../../lib/types';
import { InlineAlert } from '../alert/inline-alert';
import { useAlert } from '../alert/provider';
import { type Command, type Data, day, qty } from '../kiln-prototype/types';
import { Section } from '../pressing/shared';
import { KilnHistory } from './history';
import { KilnOverview } from './overview';
import { KilnPlanner } from './planner';
import { KilnSettings } from './settings';
import { StartFiringDialog } from './start-dialog';
import { UnloadDialog } from './unload-dialog';

export const KILN_TABS = ['ภาพรวม', 'วางแผน', 'ประวัติ', 'ตั้งค่า'] as const;
export type KilnTab = (typeof KILN_TABS)[number];

function isStaleConflict(status: number | undefined, message: string) {
  return status === 409 && /(ฉบับ|แก้ไข|เปลี่ยน|โหลดล่าสุด|stale|revision|version|ต้นทาง|ทะเบียน)/i.test(message);
}

export default function KilnPanel({
  api,
  user,
  initialTab = 'ภาพรวม',
  onTabChange,
  openQc,
}: {
  api: Api;
  user: SessionUser;
  initialTab?: KilnTab;
  onTabChange?: (tab: KilnTab) => void;
  openQc?: (roundId: number) => void;
}) {
  const { toast } = useAlert();
  const [data, setData] = useState<Data>();
  const [tab, setTab] = useState<KilnTab>(initialTab);
  const selectTab = useCallback(
    (next: KilnTab) => {
      setTab(next);
      onTabChange?.(next);
    },
    [onTabChange],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [staleNotice, setStaleNotice] = useState(false);
  const [startTarget, setStartTarget] = useState<{ kiln: Kiln; rail: number } | null>(null);
  const [unloadTarget, setUnloadTarget] = useState<{ kiln: Kiln; round: Round } | null>(null);
  const [plannerCell, setPlannerCell] = useState<{ kilnId: number; rail: number; date: string } | null>(null);

  const generation = useRef(0);
  const requestRef = useRef<{ key: string; body: unknown } | null>(null);

  const can = useCallback(
    (permission: string) => user.permissions.includes(permission.includes('.') ? permission : `finishing.${permission}`),
    [user.permissions],
  );

  const [reloadNonce, setReloadNonce] = useState(0);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    const next = await api<Data>('/kiln/state?view=active');
    if (current === generation.current) {
      setData(next);
      setReloadNonce((n) => n + 1);
    }
    return next;
  }, [api]);

  useEffect(() => {
    const run = () => {
      void refresh().catch((cause) => {
        setStaleNotice(false);
        setError(cause instanceof Error ? cause.message : 'โหลดข้อมูลงานเตาไม่สำเร็จ');
      });
    };
    run();
    window.addEventListener('focus', run);
    return () => {
      generation.current++;
      window.removeEventListener('focus', run);
    };
  }, [refresh]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const mutate = useCallback(
    async (command: Command, successText: string): Promise<boolean> => {
      if (!data || busy) return false;
      setBusy(true);
      setError('');
      setStaleNotice(false);
      const key = JSON.stringify({ op: command.op, revision: data.revision, command });
      if (requestRef.current?.key !== key) {
        requestRef.current = {
          key,
          body: {
            request_id: crypto.randomUUID(),
            revision: data.revision,
            catalog_version: data.catalogVersion,
            view: 'active',
            command,
          },
        };
      }
      try {
        const next = await api<Data>('/kiln/action', 'POST', requestRef.current.body);
        setData(next);
        setReloadNonce((n) => n + 1);
        requestRef.current = null;
        toast.success(successText);
        return true;
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : 'ทำรายการงานเตาไม่สำเร็จ';
        const status = (cause as { status?: number } | null)?.status;
        const stale = isStaleConflict(status, message);
        setError(message);
        setStaleNotice(stale);
        const copy = splitAlertCopy(message, stale ? 'ข้อมูลเปลี่ยนระหว่างทำรายการ' : 'ทำรายการงานเตาไม่สำเร็จ');
        if (stale) {
          requestRef.current = null;
          void refresh();
          toast.warning(copy.title, copy.detail);
        } else {
          toast.error(copy.title, copy.detail);
        }
        return false;
      } finally {
        setBusy(false);
      }
    },
    [api, busy, data, refresh, toast],
  );

  const todayIso = day();

  const kpi = useMemo(() => {
    if (!data) return null;
    let activeCount = 0;
    let firingCount = 0;
    let availableCount = 0;
    let pausedCount = 0;
    for (const k of data.state.kilns) {
      const status = getKilnStatus(k, data.state.rounds);
      if (status !== 'disabled') activeCount++;
      if (status === 'firing') firingCount++;
      else if (status === 'available') availableCount++;
      else if (status === 'paused') pausedCount++;
    }
    let readyPieces = 0;
    let readySqm = 0;
    for (const s of data.sources) {
      if (s.available > 0) {
        readyPieces += s.available;
        if (s.rate > 0) readySqm += s.available / s.rate;
      }
    }
    return {
      totalKilns: data.state.kilns.length,
      activeCount,
      firingCount,
      availableCount,
      pausedCount,
      readyPieces,
      readySqm,
    };
  }, [data]);

  const sourceMap = useMemo(
    () => new Map((data?.sources ?? []).map((s) => [s.sourceId, s])),
    [data?.sources],
  );

  if (!data || !kpi) {
    return (
      <Section title="งานเตา">
        {error ? (
          <InlineAlert
            tone="error"
            title="โหลดข้อมูลงานเตาไม่สำเร็จ"
            detail={error}
            action={
              <button type="button" className="button secondary" onClick={() => void refresh()}>
                ลองใหม่
              </button>
            }
          />
        ) : (
          <p role="status">กำลังโหลดข้อมูลงานเตา…</p>
        )}
      </Section>
    );
  }

  return (
    <div className="kiln-workspace">
      <section className="kiln-kpi-strip" aria-label="สรุปสถานะงานเตา">
        <article className="kiln-kpi-card">
          <span>เตาที่เปิดใช้งาน</span>
          <strong className="kiln-num">
            {kpi.activeCount} / {kpi.totalKilns} <small>เตา</small>
          </strong>
        </article>
        <article className="kiln-kpi-card">
          <span>กำลังเข้าเตาเผา (เทา)</span>
          <strong className="kiln-num">
            {kpi.firingCount} <small>เตา</small>
          </strong>
        </article>
        <article className="kiln-kpi-card">
          <span>ว่างพร้อมใช้งาน (เขียว)</span>
          <strong className="kiln-num">
            {kpi.availableCount} <small>เตา</small>
            {kpi.pausedCount > 0 ? <small> · หยุดเช็ก {kpi.pausedCount}</small> : null}
          </strong>
        </article>
        <article className="kiln-kpi-card">
          <span>งานรอเผาพร้อมจัด</span>
          <strong className="kiln-num">
            {formatSqm(kpi.readySqm)} <small>ตร.ม. ({qty(kpi.readyPieces)} แผ่น)</small>
          </strong>
        </article>
      </section>

      <div className="kiln-tab-bar" role="tablist" aria-label="ส่วนงานเตา">
        <div className="kiln-tab-list">
          {KILN_TABS.map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              className={`kiln-tab-btn${tab === name ? ' is-active' : ''}`}
              onClick={() => selectTab(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="kiln-tab-tools">
          <small className="helper">ฉบับ {data.revision}</small>
          <button
            type="button"
            className="button secondary kiln-sm-btn"
            disabled={busy}
            onClick={() =>
              void refresh()
                .then(() => {
                  setError('');
                  setStaleNotice(false);
                  toast.info('โหลดข้อมูลงานเตาล่าสุดแล้ว');
                })
                .catch((cause) => {
                  setStaleNotice(false);
                  setError(cause instanceof Error ? cause.message : 'โหลดข้อมูลไม่สำเร็จ');
                })
            }
          >
            โหลดล่าสุด
          </button>
        </div>
      </div>

      {error ? (
        <InlineAlert
          tone={staleNotice ? 'warning' : 'error'}
          {...splitAlertCopy(error, staleNotice ? 'ข้อมูลเปลี่ยนระหว่างทำรายการ' : 'เกิดข้อผิดพลาดในงานเตา')}
        />
      ) : null}

      {tab === 'ภาพรวม' ? (
        <KilnOverview
          data={data}
          todayIso={todayIso}
          busy={busy}
          canFire={can('fire')}
          canConfigure={can('temperature')}
          onMutate={mutate}
          onOpenStart={(kiln, rail) => setStartTarget({ kiln, rail })}
          onOpenUnload={(kiln, round) => setUnloadTarget({ kiln, round })}
          onOpenPlannerCell={(kilnId, rail, date) => {
            setPlannerCell({ kilnId, rail, date });
            selectTab('วางแผน');
          }}
          onOpenSettings={() => selectTab('ตั้งค่า')}
        />
      ) : null}

      {tab === 'วางแผน' ? (
        <KilnPlanner
          data={data}
          todayIso={todayIso}
          busy={busy}
          canFire={can('fire')}
          initialCell={plannerCell}
          onClearInitialCell={() => setPlannerCell(null)}
          onMutate={mutate}
          onOpenStart={(kiln, rail) => setStartTarget({ kiln, rail })}
        />
      ) : null}

      {tab === 'ประวัติ' ? (
        <KilnHistory
          api={api}
          data={data}
          reloadNonce={reloadNonce}
          busy={busy}
          canCorrect={can('correct')}
          onMutate={mutate}
          onOpenQc={openQc}
        />
      ) : null}

      {tab === 'ตั้งค่า' ? (
        <KilnSettings
          data={data}
          busy={busy}
          canConfigure={can('temperature')}
          onMutate={mutate}
        />
      ) : null}

      {startTarget ? (
        <StartFiringDialog
          data={data}
          kiln={data.state.kilns.find((k) => k.id === startTarget.kiln.id) ?? startTarget.kiln}
          rail={startTarget.rail}
          todayIso={todayIso}
          busy={busy}
          onSubmit={(command) =>
            mutate(command, `นำราง ${startTarget.kiln.id}/${startTarget.rail} เข้าเตาเผาแล้ว`)
          }
          onClose={() => setStartTarget(null)}
        />
      ) : null}

      {unloadTarget ? (
        <UnloadDialog
          kiln={data.state.kilns.find((k) => k.id === unloadTarget.kiln.id) ?? unloadTarget.kiln}
          round={unloadTarget.round}
          sourceMap={sourceMap}
          busy={busy}
          onSubmit={(command) => {
            const loads = unloadTarget.round.loads;
            const hasBisque = loads.some((l) => l.sourceId.startsWith('bisque:'));
            const allBisque = hasBisque && loads.every((l) => l.sourceId.startsWith('bisque:'));
            const msg = allBisque
              ? 'ยืนยันเอาออกและส่งแผ่นบรีสดีต่อไปงานชุบเคลือบแล้ว'
              : hasBisque
                ? 'ยืนยันเอาออกและส่งแผ่นบรีสดีไปงานชุบเคลือบ และส่งงานเผาเคลือบไป QC แล้ว'
                : 'ยืนยันเอาออกและส่งต่อไปตรวจสอบคุณภาพ(QC) แล้ว';
            return mutate(command, msg);
          }}
          onClose={() => setUnloadTarget(null)}
        />
      ) : null}
    </div>
  );
}
