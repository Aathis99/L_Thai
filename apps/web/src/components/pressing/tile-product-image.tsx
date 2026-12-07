"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  formatImageByteSize,
  TILE_IMAGE_ACCEPT,
  tileProductImageUrl,
  validateTileImageFile,
} from "../../lib/image-upload";
import type { CatalogProduct } from "../../lib/tile-catalog";
import { Modal } from "./shared";

type ImageProductRef = Pick<
  CatalogProduct,
  "id" | "product_code" | "name" | "has_image" | "image_updated_at"
>;

export function TilePhotoIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <circle cx="9" cy="10" r="1.75" />
      <path d="m21 16-5.2-5.2a1.5 1.5 0 0 0-2.1 0L7 17.5" />
    </svg>
  );
}

export function UploadPhotoIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

export function TrashPhotoIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 6h18" />
      <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
    </svg>
  );
}

export function TileProductThumb({
  product,
  onPreview,
}: {
  product: ImageProductRef;
  onPreview?: () => void;
}) {
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const imgKey = `${product.id}:${product.image_updated_at ?? ""}`;

  if (!product.has_image || failedKey === imgKey) {
    return (
      <span
        className="catalog-thumb-empty"
        aria-hidden="true"
        title="ยังไม่มีรูปภาพกระเบื้อง"
      >
        <TilePhotoIcon size={18} />
      </span>
    );
  }

  return (
    <button
      type="button"
      className="catalog-thumb-btn"
      aria-label={`ดูรูปภาพ ${product.product_code} ${product.name}`}
      title="คลิกดูภาพขยาย"
      onClick={(event) => {
        event.stopPropagation();
        onPreview?.();
      }}
    >
      <img
        key={imgKey}
        className="catalog-thumb-img"
        src={tileProductImageUrl(product.id, product.image_updated_at)}
        alt=""
        width={44}
        height={44}
        loading="lazy"
        decoding="async"
        onError={() => setFailedKey(imgKey)}
      />
    </button>
  );
}

export function TileImageLightbox({
  product,
  onClose,
}: {
  product: ImageProductRef;
  onClose: () => void;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <Modal
      title={`รูปภาพกระเบื้อง · ${product.product_code} · ${product.name}`}
      onClose={onClose}
      size="lg"
    >
      <div className="modal-body catalog-lightbox-body">
        <div className="catalog-lightbox-stage">
          {failed ? (
            <div className="catalog-detail-photo-empty">
              <TilePhotoIcon size={28} />
              <span>โหลดรูปภาพไม่สำเร็จ</span>
            </div>
          ) : (
            <img
              className="catalog-lightbox-img"
              src={tileProductImageUrl(product.id, product.image_updated_at)}
              alt={`รูปภาพหน้าตากระเบื้อง ${product.product_code} ${product.name}`}
              decoding="async"
              onError={() => setFailed(true)}
            />
          )}
        </div>
      </div>
      <div className="modal-foot">
        <span className="helper">
          {product.product_code} · {product.name} · #{product.id}
        </span>
        <button type="button" className="button secondary" onClick={onClose}>
          ปิด
        </button>
      </div>
    </Modal>
  );
}

export interface TileImageSelectionRef {
  file: File | null;
  removeExisting: boolean;
}

export function TileImageField({
  product,
  selection,
}: {
  product?: ImageProductRef;
  selection: TileImageSelectionRef;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [removeExisting, setRemoveExisting] = useState(false);
  const [error, setError] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  selection.file = pendingFile;
  selection.removeExisting = removeExisting;

  useEffect(() => {
    if (!pendingFile || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(pendingFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingFile]);

  const hasExisting = Boolean(product?.has_image) && !removeExisting;
  const activePreview =
    previewUrl ?? (hasExisting && product ? tileProductImageUrl(product.id, product.image_updated_at) : null);

  return (
    <div className="form-section catalog-image-field">
      <div className="catalog-image-field-head">
        <h3 className="catalog-detail-heading">รูปภาพหน้าตากระเบื้อง (ไม่บังคับ · 1 รูป)</h3>
        <span className="catalog-image-field-hint">
          รองรับ JPEG, PNG, WebP · ระบบย่อและบีบอัดเป็น WebP ≤ 256 KiB อัตโนมัติ
        </span>
      </div>
      <div className="catalog-image-field-body">
        <div className="catalog-image-preview-box">
          {activePreview ? (
            <img
              className="catalog-image-preview-img"
              src={activePreview}
              alt={pendingFile ? `ตัวอย่างรูปใหม่ ${pendingFile.name}` : `รูปปัจจุบัน ${product?.product_code ?? ""}`}
            />
          ) : (
            <div className="catalog-image-preview-empty">
              <TilePhotoIcon size={24} />
              <span>{removeExisting ? "จะลบรูปเดิมเมื่อบันทึก" : "ยังไม่มีรูปภาพ"}</span>
            </div>
          )}
        </div>
        <div className="catalog-image-field-controls">
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept={TILE_IMAGE_ACCEPT}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              event.target.value = "";
              if (!file) return;
              const invalid = validateTileImageFile(file);
              if (invalid) {
                setPendingFile(null);
                setError(invalid);
                return;
              }
              setPendingFile(file);
              setRemoveExisting(false);
              setError("");
            }}
          />
          <div className="catalog-image-field-actions">
            <button
              type="button"
              className="button secondary"
              onClick={() => inputRef.current?.click()}
            >
              <UploadPhotoIcon size={15} />
              <span>{activePreview ? "เปลี่ยนรูปภาพ" : "เลือกรูปภาพ"}</span>
            </button>
            {pendingFile && (
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setPendingFile(null);
                  setError("");
                }}
              >
                ยกเลิกรูปที่เลือก
              </button>
            )}
            {!pendingFile && hasExisting && (
              <button
                type="button"
                className="button danger-soft"
                onClick={() => {
                  setPendingFile(null);
                  setRemoveExisting(true);
                  setError("");
                }}
              >
                <TrashPhotoIcon size={15} />
                <span>ลบรูปเดิม</span>
              </button>
            )}
            {!pendingFile && removeExisting && product?.has_image && (
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setRemoveExisting(false);
                  setError("");
                }}
              >
                คงรูปเดิมไว้
              </button>
            )}
          </div>
          {pendingFile && (
            <p className="catalog-image-meta">
              ไฟล์ที่เลือก: <strong>{pendingFile.name}</strong> ({formatImageByteSize(pendingFile.size)})
            </p>
          )}
          {error && (
            <p className="catalog-image-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
