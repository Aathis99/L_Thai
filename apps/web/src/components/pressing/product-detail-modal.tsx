import { useMemo } from "react";
import { affectedProducts } from "../../lib/clay-registry";
import { count } from "../../lib/pressing";
import {
  geometryLabel,
  sizeUnits,
  type CatalogProduct,
  type CatalogState,
} from "../../lib/tile-catalog";
import {
  groupProfilesByBody,
  indexBodiesById,
  productSetupSummary,
} from "../../lib/tile-catalog-view";
import { Facts, Modal } from "./shared";

export default function ProductDetailModal({
  product,
  data,
  manage,
  onClose,
  onEdit,
  onProduction,
}: {
  product: CatalogProduct;
  data: CatalogState;
  manage: boolean;
  onClose: () => void;
  onEdit: (product: CatalogProduct) => void;
  onProduction: (product: CatalogProduct) => void;
}) {
  const bodiesById = useMemo(() => indexBodiesById(data.bodies), [data.bodies]);
  const { readyByBody } = useMemo(() => groupProfilesByBody(data.profiles), [data.profiles]);
  const setup = productSetupSummary(product, bodiesById, readyByBody);
  const body = product.body_id != null ? bodiesById.get(product.body_id) ?? null : null;
  const shared = product.body_id != null ? affectedProducts(product.body_id, data.products) : [];
  const dimensions = [product.size_1, product.size_2].filter((value) => value !== null);
  const dimensionText = dimensions.length
    ? `${dimensions.join(" × ")} ${sizeUnits[product.size_unit] ?? product.size_unit}`
    : "ยังไม่ระบุขนาด";

  return (
    <Modal
      title={`${product.product_code} · ${product.name} · #${product.id}`}
      onClose={onClose}
      size="lg"
    >
      <div className="modal-body catalog-detail-body">
        <div className="catalog-detail-badges">
          <span className={`badge ${product.active ? "good" : "neutral"}`}>
            <i aria-hidden="true" />
            {product.active ? "ใช้งาน" : "หยุดใช้"}
          </span>
          <span className={`badge ${product.mounting_type === "mesh" ? "info" : "neutral"}`}>
            <i aria-hidden="true" />
            {product.mounting_type === "mesh" ? "ติดตาข่ายตามออเดอร์ลูกค้า" : "ทั่วไป (ไม่ระบุตาข่าย)"}
          </span>
          <span className={`badge ${setup.configured ? "good" : "neutral"}`}>
            <i aria-hidden="true" />
            {setup.configured ? "ตั้งค่าแล้ว" : "ยังไม่ตั้งค่า"}
          </span>
        </div>

        <div className="form-section">
          <h3 className="catalog-detail-heading">ข้อมูลสินค้าและขนาด</h3>
          <Facts
            values={{
              "รหัสสินค้า": product.product_code,
              "ชื่อสินค้า / ลาย": product.name,
              "รูปทรง": product.shape || "ยังไม่ระบุรูปทรง",
              "ขนาด": dimensionText,
              "ความหนา": product.thickness_mm != null ? `${product.thickness_mm} มม.` : "ไม่ระบุ",
              "สรุปขนาด": geometryLabel(product) || "ยังไม่ระบุขนาด",
              "แบบดินปั๊ม": body
                ? `${body.name} (#${body.id})${shared.length > 1 ? ` · ใช้ร่วมกับ ${count(shared.length)} รายการ` : ""}`
                : "ยังไม่ผูกแบบดินปั๊ม",
            }}
          />
        </div>

        <div className="form-section">
          <h3 className="catalog-detail-heading">ค่าผลิตมาตรฐานของแบบดินปั๊ม</h3>
          {setup.configured ? (
            <Facts
              values={{
                "จำนวนแผ่นต่อไม้": setup.piecesPerRack != null ? `${count(setup.piecesPerRack)} แผ่น` : null,
                "จำนวนแผ่นต่อ ตร.ม.": setup.piecesPerSqm != null ? `${count(setup.piecesPerSqm)} แผ่น/ตร.ม.` : null,
                "วันพัก": setup.restDays != null ? `${count(setup.restDays)} วัน` : null,
                "ปลายทางเบิก": setup.destination === "kiln" ? "เข้าเตา (บรีส)" : "ชุบ/เคลือบสี",
              }}
            />
          ) : (
            <p className="helper">ยังไม่ได้กำหนดค่าผลิตมาตรฐานสำหรับสินค้ารายการนี้</p>
          )}
        </div>

        <div className="form-section">
          <h3 className="catalog-detail-heading">ข้อมูลต้นทางและหมายเหตุ</h3>
          <Facts
            values={{
              "รายละเอียดต้นฉบับ": product.description_raw || null,
              "หมายเหตุ": product.notes || null,
              "แถวต้นทาง": product.source_row ?? null,
            }}
          />
        </div>
      </div>

      <div className="modal-foot">
        <button type="button" className="button secondary" onClick={onClose}>
          ปิด
        </button>
        {manage && (
          <div className="catalog-detail-foot-actions">
            <button
              type="button"
              className="button info-soft"
              onClick={() => onProduction(product)}
            >
              ตั้งค่าผลิต
            </button>
            <button
              type="button"
              className="button warning"
              onClick={() => onEdit(product)}
            >
              แก้ไขสินค้า
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
