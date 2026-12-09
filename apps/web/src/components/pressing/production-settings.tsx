import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { splitAlertCopy } from "../../lib/alerts";
import { affectedProducts } from "../../lib/clay-registry";
import { count, formText } from "../../lib/pressing";
import {
  isBodyProductionReady,
  readyProductionProfiles,
  type CatalogProduct,
  type CatalogState,
} from "../../lib/tile-catalog";
import { InlineAlert } from "../alert/inline-alert";
import { scrollFormToAlert, useAlert } from "../alert/provider";
import { Field } from "../fields";
import { Choice, Modal, type PressingActions } from "./shared";

export default function ProductionSettings({
  product,
  data,
  actions,
  onClose,
}: {
  product: CatalogProduct;
  data: CatalogState;
  actions: Pick<PressingActions, "api" | "onSaved">;
  onClose: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { toast, clearToasts } = useAlert();
  const formScope = "production-settings";

  const [bodyId, setBodyId] = useState(product.body_id ? String(product.body_id) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showAllAffected, setShowAllAffected] = useState(false);

  useEffect(() => () => clearToasts(formScope), [clearToasts]);

  const close = () => {
    clearToasts(formScope);
    onClose();
  };

  const numericBodyId = bodyId ? Number(bodyId) : null;
  const selectedBody = useMemo(
    () => (numericBodyId != null ? data.bodies.find((item) => item.id === numericBodyId) ?? null : null),
    [data.bodies, numericBodyId],
  );
  const fallbackProfile = useMemo(() => {
    if (numericBodyId == null || isBodyProductionReady(selectedBody)) return null;
    return readyProductionProfiles(data.profiles).find((item) => item.body_id === numericBodyId) ?? null;
  }, [data.profiles, numericBodyId, selectedBody]);

  const initialRates = useMemo(() => {
    if (isBodyProductionReady(selectedBody)) {
      return {
        pieces_per_rack: selectedBody.pieces_per_rack,
        pieces_per_sqm: selectedBody.pieces_per_sqm,
        rest_days: selectedBody.rest_days,
        destination: selectedBody.destination,
        recommend_bisque: Boolean(selectedBody.recommend_bisque),
      };
    }
    if (fallbackProfile && fallbackProfile.pieces_per_sqm != null) {
      return {
        pieces_per_rack: fallbackProfile.pieces_per_rack,
        pieces_per_sqm: fallbackProfile.pieces_per_sqm,
        rest_days: fallbackProfile.rest_days,
        destination: fallbackProfile.destination,
        recommend_bisque: Boolean(selectedBody?.recommend_bisque),
      };
    }
    return {
      pieces_per_rack: "" as const,
      pieces_per_sqm: "" as const,
      rest_days: 0,
      destination: "color" as const,
      recommend_bisque: Boolean(selectedBody?.recommend_bisque),
    };
  }, [fallbackProfile, selectedBody]);

  const affected = useMemo(
    () => (numericBodyId != null ? affectedProducts(numericBodyId, data.products) : []),
    [data.products, numericBodyId],
  );
  const hasOtherAffected = affected.some((item) => item.id !== product.id);
  const visibleAffected = showAllAffected ? affected : affected.slice(0, 4);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    clearToasts(formScope);
    try {
      const parseNum = (name: string, min: number) => {
        const raw = formText(form, name);
        const value = Number(raw);
        if (!raw || !Number.isFinite(value) || value < min) {
          throw Error("กรุณากรอกค่าผลิตให้ครบ");
        }
        return value;
      };
      const values = {
        pieces_per_rack: parseNum("pieces_per_rack", 1),
        rest_days: parseNum("rest_days", 0),
        pieces_per_sqm: parseNum("pieces_per_sqm", 0.000001),
        destination: "color" as const,
        recommend_bisque: form.has("recommend_bisque"),
      };
      if (!Number.isInteger(values.pieces_per_rack) || !Number.isInteger(values.rest_days)) {
        throw Error("จำนวนแผ่นต่อไม้และวันพักต้องเป็นจำนวนเต็ม");
      }
      await actions.api(`/catalog/products/${product.id}/production-settings`, "POST", {
        expected_body_id: product.body_id,
        body_id: numericBodyId,
        new_body_name: formText(form, "body_name"),
        production: values,
      });
      await actions.onSaved("บันทึกค่าผลิตแล้ว");
      close();
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "บันทึกไม่สำเร็จ";
      setError(msg);
      scrollFormToAlert(formRef.current);
      const copy = splitAlertCopy(msg, "บันทึกค่าผลิตไม่สำเร็จ");
      toast.error(copy.title, copy.detail, { scope: formScope });
    } finally {
      setBusy(false);
    }
  }

  const formResetKey = [
    bodyId,
    initialRates.pieces_per_rack,
    initialRates.pieces_per_sqm,
    initialRates.rest_days,
    initialRates.recommend_bisque ? "1" : "0",
  ].join("-");

  return (
    <Modal
      title={`ตั้งค่าผลิต · ${product.product_code} · #${product.id}`}
      onClose={close}
      busy={busy}
      size="lg"
    >
      <form ref={formRef} onSubmit={(event) => void save(event)}>
        <div className="modal-body prod-settings-body">
          {error && (
            <InlineAlert tone="error" {...splitAlertCopy(error, "บันทึกค่าผลิตไม่สำเร็จ")} />
          )}

          <fieldset disabled={busy} className="pressing-fieldset">
            <div className="form-section">
              <h3 className="catalog-detail-heading">1. แบบดินปั๊มที่ผูกกับสินค้า</h3>
              <div className="form-grid">
                <Choice
                  label="แบบดินปั๊มที่ยืนยัน"
                  name="body_id"
                  value={bodyId}
                  onChange={(value) => {
                    setBodyId(value);
                    setShowAllAffected(false);
                  }}
                  empty="สร้างแบบสำหรับรายการนี้"
                  options={data.bodies.map((item) => ({
                    value: item.id,
                    label: `${item.name} · #${item.id}`,
                  }))}
                />
                {!bodyId && (
                  <Field
                    label="ชื่อแบบใหม่ (ยืนยันลักษณะตามสินค้านี้)"
                    name="body_name"
                    required
                    defaultValue={`${product.product_code} · ${product.name}`}
                  />
                )}
              </div>

              {hasOtherAffected && (
                <div className="prod-shared-banner" role="note">
                  <div className="prod-shared-head">
                    <strong>แบบดินปั๊มนี้ใช้ร่วมกับ {count(affected.length)} รายการ</strong>
                    {affected.length > 4 && (
                      <button
                        type="button"
                        className="prod-inline-toggle"
                        onClick={() => setShowAllAffected((prev) => !prev)}
                      >
                        {showAllAffected ? "ซ่อนรายชื่อ" : `ดูทั้งหมด (${count(affected.length)})`}
                      </button>
                    )}
                  </div>
                  <p className="prod-shared-list">
                    {visibleAffected.map((item) => `${item.product_code} #${item.id}`).join(", ")}
                    {!showAllAffected && affected.length > 4 ? ` และอีก ${count(affected.length - 4)} รายการ` : ""}
                    {" · การแก้ค่าผลิตจะมีผลกับใบสั่งผลิตใหม่ของทุกรายการที่ใช้แบบนี้ร่วมกัน"}
                  </p>
                </div>
              )}
            </div>

            <div className="form-section">
              <h3 className="catalog-detail-heading">2. ค่าผลิตมาตรฐาน (ใช้ร่วมกันทุกประเภทดิน)</h3>
              <div className="form-grid" key={formResetKey}>
                <Field
                  label="จำนวนแผ่นต่อไม้"
                  name="pieces_per_rack"
                  type="number"
                  min={1}
                  step={1}
                  required
                  defaultValue={initialRates.pieces_per_rack}
                />
                <Field
                  label="จำนวนแผ่นต่อ ตร.ม."
                  name="pieces_per_sqm"
                  type="number"
                  min={0.000001}
                  step="any"
                  required
                  defaultValue={initialRates.pieces_per_sqm}
                />
                <Field
                  label="วันพัก (วัน)"
                  name="rest_days"
                  type="number"
                  min={0}
                  step={1}
                  required
                  defaultValue={initialRates.rest_days}
                />
                <label className="bisque-setting-toggle">
                  <input
                    type="checkbox"
                    name="recommend_bisque"
                    defaultChecked={initialRates.recommend_bisque}
                  />
                  <span>
                    <strong>แนะนำเผาบรีสก่อนชุบ (รอบ 1)</strong>
                    <small>ระบบจะช่วยแนะนำอัตโนมัติตอนเบิกดินปั๊ม (หน้างานยังสลับเข้าชุบสีตรงได้ทุกครั้ง)</small>
                  </span>
                </label>
              </div>
              <p className="helper">
                ตั้งค่าครั้งเดียวใช้ได้ครบทุกประเภทดิน (แดง / ขาว / ศิลาแลง / สี) โดยเลือกดินและสีเคลือบ (หรือเลือกไม่เคลือบเผาตรง) ตอนเปิดใบสั่งผลิต · ตัดสินใจเผาบรีสตอนเบิกดินปั๊ม
              </p>
            </div>
          </fieldset>
        </div>

        <div className="modal-foot">
          <button type="button" className="button secondary" disabled={busy} onClick={close}>
            ปิด
          </button>
          <button type="submit" className="button primary" disabled={busy}>
            {busy ? "กำลังบันทึก…" : "บันทึกค่าผลิต"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
