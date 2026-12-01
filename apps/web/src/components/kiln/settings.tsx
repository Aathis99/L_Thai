"use client";

import { useState } from 'react';
import type { Kiln } from '../../../../api/src/kiln-prototype/model';
import { formatSqm, getKilnStatus, KILN_STATUS_META } from '../../lib/kiln';
import { InlineAlert } from '../alert/inline-alert';
import { Field } from '../fields';
import type { Command, Data } from '../kiln-prototype/types';
import { Modal, Section } from '../pressing/shared';

export function KilnSettings({
  data,
  busy,
  canConfigure,
  onMutate,
}: {
  data: Data;
  busy: boolean;
  canConfigure: boolean;
  onMutate: (command: Command, successText: string) => Promise<boolean>;
}) {
  const [editingKiln, setEditingKiln] = useState<Kiln | null>(null);
  const [capacityInput, setCapacityInput] = useState('30');

  const sortedKilns = data.state.kilns.slice().sort((a, b) => a.id - b.id);

  return (
    <div className="kiln-settings">
      <InlineAlert
        tone="info"
        title="อุณหภูมิและบรรยากาศ (O/R) อ้างอิงจากชาร์ตสีโดยตรง"
        detail="ไม่ต้องตั้งช่วงอุณหภูมิดิน สี หรือรูปแบบซ้ำในหน้างานเตาแล้ว — ระบบดึงค่าจาก หมวดหมู่ → ชาร์ตสี มาแสดงและแจ้งเตือนให้อัตโนมัติ และกำหนดเกรดจัดสรร/รับสต็อกเป็น A+ อัตโนมัติ"
      />

      <Section title="ตั้งค่าเตาเผา 1–8 (เปิด/ปิดใช้งาน และความจุต่อราง)">
        <div className="kiln-settings-table-wrap">
          <table className="kiln-settings-table">
            <thead>
              <tr>
                <th>เตา</th>
                <th>สถานะปัจจุบัน</th>
                <th className="kiln-num-col">จำนวนรางรถ</th>
                <th className="kiln-num-col">ความจุต่อ 1 ราง (ตร.ม.)</th>
                <th>จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {sortedKilns.map((kiln) => {
                const status = getKilnStatus(kiln, data.state.rounds);
                const meta = KILN_STATUS_META[status];
                return (
                  <tr key={kiln.id}>
                    <td>
                      <strong>{kiln.name}</strong>
                    </td>
                    <td>
                      <span className={`kiln-status-badge kiln-status-${meta.tone}`}>
                        <i className="kiln-status-dot" aria-hidden="true" />
                        {meta.label}
                      </span>
                    </td>
                    <td className="kiln-num-col">{kiln.rails} ราง</td>
                    <td className="kiln-num-col">{formatSqm(kiln.capacitySqm)} ตร.ม.</td>
                    <td>
                      {canConfigure ? (
                        <div className="kiln-booked-actions">
                          <button
                            type="button"
                            className="button secondary kiln-sm-btn"
                            disabled={busy}
                            onClick={() => {
                              setCapacityInput(String(kiln.capacitySqm));
                              setEditingKiln(kiln);
                            }}
                          >
                            แก้ความจุ
                          </button>
                          <button
                            type="button"
                            className={`button ${kiln.active ? 'danger-soft' : 'primary'} kiln-sm-btn`}
                            disabled={busy}
                            onClick={() =>
                              void onMutate(
                                { op: 'kiln-config', kilnId: kiln.id, active: !kiln.active },
                                kiln.active ? `ปิดใช้งาน ${kiln.name} แล้ว` : `เปิดใช้งาน ${kiln.name} แล้ว`,
                              )
                            }
                          >
                            {kiln.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                          </button>
                        </div>
                      ) : (
                        <span className="helper">เฉพาะผู้มีสิทธิ์ตั้งค่างานเตา</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      {editingKiln ? (
        <Modal title={`แก้ไขความจุ · ${editingKiln.name}`} size="md" busy={busy} onClose={() => setEditingKiln(null)}>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const ok = await onMutate(
                { op: 'kiln-config', kilnId: editingKiln.id, capacitySqm: Number(capacityInput) },
                `บันทึกความจุ ${editingKiln.name} เป็น ${capacityInput} ตร.ม./ราง แล้ว`,
              );
              if (ok) setEditingKiln(null);
            }}
          >
            <div className="modal-body kiln-modal-stack">
              <Field
                label="ความจุต่อ 1 รางรถ (ตร.ม.)"
                name="capacitySqm"
                type="number"
                min="0.5"
                max="1000"
                step="any"
                value={capacityInput}
                onChange={(e) => setCapacityInput(e.target.value)}
                required
              />
              <p className="helper">ค่ามาตรฐานของโรงงานคือ 30 ตร.ม. ต่อ 1 รางรถ (แต่ละเตามี 2 ราง)</p>
            </div>
            <div className="modal-foot">
              <button type="button" className="button secondary" disabled={busy} onClick={() => setEditingKiln(null)}>
                ยกเลิก
              </button>
              <button type="submit" className="button primary" disabled={busy}>
                {busy ? 'กำลังบันทึก…' : 'บันทึกความจุ'}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
