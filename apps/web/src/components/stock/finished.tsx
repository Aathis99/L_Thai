import { useCallback, useEffect, useRef, useState } from "react";
import { splitAlertCopy } from "../../lib/alerts";
import { finishingTileName, type FinishingTile } from "../../lib/finishing";
import { count, timestamp } from "../../lib/pressing";
import { finishedStockTotals } from "../../lib/stock";
import type { Api } from "../../lib/types";
import { InlineAlert } from "../alert/inline-alert";
import { Card, Facts, Section } from "../pressing/shared";

type FinishedItem = {
  type_id: number;
  product_id?: number | null;
  product_name?: string | null;
  product_code?: string | null;
  production_clay_color?: string | null;
  clay: string;
  color_name: string | null;
  grade?: string | null;
};

type Receipt = FinishedItem & {
  id: number;
  qc_id: number;
  color_id: number | null;
  pieces: number;
  recorded_by_username: string;
  recorded_at: string;
  voided_at: string | null;
  workflow?: boolean;
};

export default function FinishedStock({ api }: { api: Api; canManage: boolean }) {
  const [data, setData] = useState<{ types: FinishingTile[]; receipts: Receipt[] }>();
  const [error, setError] = useState("");
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++latest.current;
    setError("");
    const list = async <T,>(resource: string) => (await api<{ items: T[] }>(`/finishing/${resource}`)).items;
    try {
      const [types, receipts] = await Promise.all([
        list<FinishingTile>("types"),
        list<Receipt>("stock"),
      ]);
      if (version === latest.current) setData({ types, receipts });
    } catch (cause) {
      if (version === latest.current) {
        setError(cause instanceof Error ? cause.message : "โหลดสต็อกสินค้าสำเร็จไม่สำเร็จ");
      }
    }
  }, [api]);

  useEffect(() => {
    const onFocus = () => void refresh();
    void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      latest.current++;
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  const totals = finishedStockTotals(data?.receipts ?? []);
  const tile = (item: FinishedItem) =>
    [
      item.product_name ? `${item.product_code ?? ""} · ${item.product_name}` : null,
      finishingTileName(data?.types ?? [], item.type_id, item.clay),
      item.production_clay_color ? `สีที่ผสม ${item.production_clay_color}` : null,
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <div className="pressing-stack">
      <div className="pressing-navigation">
        <button type="button" className="button secondary" onClick={() => void refresh()}>
          โหลดรายการใหม่
        </button>
      </div>
      {error ? <InlineAlert tone="error" {...splitAlertCopy(error, "โหลดสต็อกสินค้าสำเร็จไม่สำเร็จ")} /> : null}
      {!data && !error ? <p role="status">กำลังโหลดสต็อกสินค้าสำเร็จ…</p> : null}
      {data ? (
        <>
          <InlineAlert
            tone="info"
            title="ยอดรับเข้าสินค้าสำเร็จส่งตรงจากหน้า ตรวจสอบคุณภาพ(QC)"
            detail="ยืนยันรับส่วนเกินเกรด A+ เข้าสต็อก หรือแก้ไขยอดจัดสรรได้ที่เมนู ตรวจสอบคุณภาพ(QC) → จัดสรรออเดอร์ / รับสต็อก"
          />
          <Section title="สต็อกสินค้าสำเร็จคงเหลือ">
            {totals.length === 0 ? <p className="helper">ยังไม่มียอดสินค้าสำเร็จ</p> : null}
            <div className="pressing-cards">
              {totals.map((item) => (
                <Card key={item.id} title={tile(item)}>
                  <p>
                    {item.color_name ?? "บรีส"} · เกรด {item.grade ?? "ยังไม่ระบุ (ข้อมูลเดิม)"}
                  </p>
                  <Facts values={{ "ยอดรับเข้าสุทธิ (แผ่น)": count(item.pieces) }} />
                </Card>
              ))}
            </div>
          </Section>
          <Section title="ประวัติรับเข้าสินค้าสำเร็จ">
            {data.receipts.length === 0 ? <p className="helper">ยังไม่มีรายการรับเข้า</p> : null}
            <div className="pressing-cards">
              {data.receipts.map((item) => (
                <Card
                  key={item.id}
                  title={`${item.workflow ? "QC · " : ""}รับเข้า #${Math.abs(item.id)} · ${count(item.pieces)} แผ่น`}
                  meta={item.voided_at ? <span className="badge neutral">ย้อนแล้ว</span> : undefined}
                >
                  <p>
                    {tile(item)} · {item.color_name ?? "บรีส"} · ผลคัด #{item.qc_id}
                  </p>
                  <p className="helper">
                    เกรด {item.grade ?? "ยังไม่ระบุ (ข้อมูลเดิม)"}
                    {item.workflow ? " · ปรับยอดรายการนี้ได้ที่ ตรวจสอบคุณภาพ(QC) → จัดสรรออเดอร์ / รับสต็อก" : ""}
                  </p>
                  <p className="helper">
                    {item.recorded_by_username} · {timestamp(item.recorded_at)}
                  </p>
                </Card>
              ))}
            </div>
          </Section>
        </>
      ) : null}
    </div>
  );
}
