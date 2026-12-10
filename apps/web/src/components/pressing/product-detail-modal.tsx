"use client";

import { useMemo, useRef, useState } from "react";
import { splitAlertCopy } from "../../lib/alerts";
import { affectedProducts } from "../../lib/clay-registry";
import {
  prepareTileImageForUpload,
  TILE_IMAGE_ACCEPT,
  tileProductImageUrl,
  validateTileImageFile,
} from "../../lib/image-upload";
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
import type { Api } from "../../lib/types";
import { InlineAlert } from "../alert/inline-alert";
import { useAlert } from "../alert/provider";
import { Facts, Modal } from "./shared";
import { TilePhotoIcon, TrashPhotoIcon, UploadPhotoIcon } from "./tile-product-image";

export default function ProductDetailModal({
  product,
  data,
  manage,
  api,
  onSaved,
  onPreviewImage,
  onClose,
  onEdit,
  onProduction,
}: {
  product: CatalogProduct;
  data: CatalogState;
  manage: boolean;
  api?: Api;
  onSaved?: (message: string) => Promise<void>;
  onPreviewImage?: (product: CatalogProduct) => void;
  onClose: () => void;
  onEdit: (product: CatalogProduct) => void;
  onProduction: (product: CatalogProduct) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { confirm } = useAlert();
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState("");
  const [failedKey, setFailedKey] = useState<string | null>(null);

  const bodiesById = useMemo(() => indexBodiesById(data.bodies), [data.bodies]);
  const { readyByBody } = useMemo(() => groupProfilesByBody(data.profiles), [data.profiles]);
  const setup = productSetupSummary(product, bodiesById, readyByBody);
  const body = product.body_id != null ? bodiesById.get(product.body_id) ?? null : null;
  const shared = product.body_id != null ? affectedProducts(product.body_id, data.products) : [];
  const dimensions = [product.size_1, product.size_2].filter((value) => value !== null);
  const dimensionText = dimensions.length
    ? `${dimensions.join(" × ")} ${sizeUnits[product.size_unit] ?? product.size_unit}`
    : "ยังไม่ระบุขนาด";

  const imgKey = `${product.id}:${product.image_updated_at ?? ""}`;
  const canManageImage = Boolean(manage && api && onSaved);

  async function handleQuickUpload(file: File) {
    if (!api || !onSaved || imageBusy) return;
    const validationError = validateTileImageFile(file);
    if (validationError) {
      setImageError(validationError);
      return;
    }
    setImageBusy(true);
    setImageError("");
    try {
      const prepared = await prepareTileImageForUpload(file);
      await api(`/catalog/products/${product.id}/image`, "PUT", prepared);
      setFailedKey(null);
      await onSaved("บันทึกรูปภาพกระเบื้องเรียบร้อยแล้ว");
    } catch (cause) {
      setImageError(cause instanceof Error ? cause.message : "บันทึกรูปภาพไม่สำเร็จ");
    } finally {
      setImageBusy(false);
    }
  }

  async function handleQuickDelete() {
    if (!api || !onSaved || imageBusy) return;
    const approved = await confirm({
      tone: "danger",
      title: "ลบรูปภาพกระเบื้องรายการนี้?",
      detail: `${product.product_code} · ${product.name} จะไม่มีรูปภาพแสดงจนกว่าจะอัปโหลดใหม่`,
      confirmLabel: "ยืนยันลบรูป",
      cancelLabel: "ยกเลิก",
    });
    if (!approved) return;
    setImageBusy(true);
    setImageError("");
    try {
      await api(`/catalog/products/${product.id}/image`, "DELETE");
      setFailedKey(null);
      await onSaved("ลบรูปภาพกระเบื้องเรียบร้อยแล้ว");
    } catch (cause) {
      setImageError(cause instanceof Error ? cause.message : "ลบรูปภาพไม่สำเร็จ");
    } finally {
      setImageBusy(false);
    }
  }

  return (
    <Modal
      title={`${product.product_code} · ${product.name} · #${product.id}`}
      onClose={onClose}
      busy={imageBusy}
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
          {setup.recommendBisque && (
            <span className="badge bisque-badge">
              <i aria-hidden="true" />
              แนะนำเผาบรีสก่อนชุบ
            </span>
          )}
        </div>

        <div className="form-section catalog-detail-photo-card">
          <div className="catalog-detail-photo-head">
            <h3 className="catalog-detail-heading">รูปภาพหน้าตากระเบื้อง</h3>
            {canManageImage && (
              <div className="catalog-detail-photo-actions">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={TILE_IMAGE_ACCEPT}
                  className="sr-only"
                  aria-label={`อัปโหลดรูปภาพ ${product.product_code}`}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void handleQuickUpload(file);
                  }}
                />
                <button
                  type="button"
                  className="button secondary"
                  disabled={imageBusy}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <UploadPhotoIcon size={15} />
                  <span>
                    {imageBusy
                      ? "กำลังบีบอัดและบันทึก…"
                      : product.has_image
                        ? "เปลี่ยนรูป"
                        : "เพิ่มรูป"}
                  </span>
                </button>
                {product.has_image && (
                  <button
                    type="button"
                    className="button danger-soft"
                    disabled={imageBusy}
                    onClick={() => void handleQuickDelete()}
                  >
                    <TrashPhotoIcon size={15} />
                    <span>ลบรูป</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {imageError && (
            <InlineAlert tone="error" {...splitAlertCopy(imageError, "จัดการรูปภาพไม่สำเร็จ")} />
          )}

          <div className="catalog-detail-photo-stage">
            {product.has_image && failedKey !== imgKey ? (
              onPreviewImage ? (
                <button
                  type="button"
                  className="catalog-detail-photo-zoom"
                  aria-label={`ขยายรูปภาพ ${product.product_code} ${product.name}`}
                  title="คลิกดูภาพขนาดใหญ่"
                  onClick={() => onPreviewImage(product)}
                >
                  <img
                    key={imgKey}
                    className="catalog-detail-photo-img"
                    src={tileProductImageUrl(product.id, product.image_updated_at)}
                    alt={`รูปภาพหน้าตากระเบื้อง ${product.product_code} ${product.name}`}
                    decoding="async"
                    onError={() => setFailedKey(imgKey)}
                  />
                </button>
              ) : (
                <img
                  key={imgKey}
                  className="catalog-detail-photo-img"
                  src={tileProductImageUrl(product.id, product.image_updated_at)}
                  alt={`รูปภาพหน้าตากระเบื้อง ${product.product_code} ${product.name}`}
                  decoding="async"
                  onError={() => setFailedKey(imgKey)}
                />
              )
            ) : (
              <div className="catalog-detail-photo-empty">
                <TilePhotoIcon size={26} />
                <span>
                  {product.has_image && failedKey === imgKey
                    ? "โหลดรูปภาพไม่สำเร็จ"
                    : "ยังไม่มีรูปภาพหน้าตากระเบื้อง"}
                </span>
              </div>
            )}
          </div>
          <p className="helper">
            แนบได้สูงสุด 1 รูปต่อสินค้า (เว้นว่างได้) · ระบบบีบอัดเป็น WebP ≤ 256 KiB อัตโนมัติเพื่อความเร็วของโปรแกรม
          </p>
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
                "คำแนะนำเผาบรีส": setup.recommendBisque ? "แนะนำเผาบรีสก่อนชุบ (รอบ 1)" : "ทั่วไป (เลือกตอนเบิกดินปั๊ม)",
              }}
            />
          ) : (
            <p className="helper">ยังไม่ได้กำหนดค่าผลิตมาตรฐานสำหรับสินค้ารายการนี้</p>
          )}
        </div>

        <div className="form-section">
          <h3 className="catalog-detail-heading">ข้อมูลการบรรจุสินค้า</h3>
          {product.box_code || product.pieces_per_box_domestic || product.pieces_per_box_export || product.packing_note ? (
            <Facts
              values={{
                "ขนาดกล่องบรรจุ": product.box_code
                  ? `${product.box_code}${product.box_dimensions_label ? ` (${product.box_dimensions_label})` : ""}`
                  : null,
                "จำนวนแผ่น/กล่อง (ในประเทศ)": product.pieces_per_box_domestic != null ? `${count(product.pieces_per_box_domestic)} แผ่น` : null,
                "จำนวนแผ่น/กล่อง (นอกประเทศ)": product.pieces_per_box_export != null ? `${count(product.pieces_per_box_export)} แผ่น` : null,
                "หมายเหตุการบรรจุ": product.packing_note || null,
              }}
            />
          ) : (
            <p className="helper">ยังไม่ได้ระบุข้อมูลการบรรจุกล่องสำหรับสินค้ารายการนี้</p>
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
        <button type="button" className="button secondary" disabled={imageBusy} onClick={onClose}>
          ปิด
        </button>
        {manage && (
          <div className="catalog-detail-foot-actions">
            <button
              type="button"
              className="button info-soft"
              disabled={imageBusy}
              onClick={() => onProduction(product)}
            >
              ตั้งค่าผลิต
            </button>
            <button
              type="button"
              className="button warning"
              disabled={imageBusy}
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
