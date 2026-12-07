export const TILE_IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";
export const TILE_IMAGE_ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const TILE_IMAGE_CLIENT_MAX_SOURCE_BYTES = 25 * 1024 * 1024;
export const TILE_IMAGE_SERVER_MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const TILE_IMAGE_PRECOMPRESS_THRESHOLD_BYTES = 2 * 1024 * 1024;
export const TILE_IMAGE_PRECOMPRESS_MAX_DIMENSION = 1600;

export function tileProductImageUrl(productId: number, updatedAt?: string | null): string {
  const base = `/api/catalog/products/${productId}/image`;
  if (!updatedAt) return base;
  return `${base}?v=${encodeURIComponent(updatedAt)}`;
}

export function validateTileImageFile(file: Pick<File, "type" | "size">): string | null {
  if (!TILE_IMAGE_ALLOWED_TYPES.includes(file.type as (typeof TILE_IMAGE_ALLOWED_TYPES)[number])) {
    return "รองรับเฉพาะภาพ JPEG, PNG และ WebP";
  }
  if (file.size <= 0) {
    return "กรุณาเลือกไฟล์ภาพ";
  }
  if (file.size > TILE_IMAGE_CLIENT_MAX_SOURCE_BYTES) {
    return "ไฟล์ภาพต้นฉบับใหญ่เกิน 25 MiB กรุณาเลือกภาพที่เล็กลง";
  }
  return null;
}

export function formatImageByteSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function loadBrowserImage(file: File): Promise<{ width: number; height: number; source: HTMLImageElement; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        source: img,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("ไม่สามารถเปิดไฟล์ภาพได้"));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

/**
 * Downscales oversized photos (e.g., high-MP mobile camera captures) in the browser
 * before upload so requests stay fast and never hit the 8 MiB API upload cap.
 * The server still validates and enforces final WebP <= 256 KiB compression with sharp.
 */
export async function prepareTileImageForUpload(file: File): Promise<File> {
  const validationError = validateTileImageFile(file);
  if (validationError) throw new Error(validationError);

  if (typeof document === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    if (file.size > TILE_IMAGE_SERVER_MAX_UPLOAD_BYTES) {
      throw new Error("ไฟล์ภาพต้องไม่เกิน 8 MiB");
    }
    return file;
  }

  let loaded: Awaited<ReturnType<typeof loadBrowserImage>>;
  try {
    loaded = await loadBrowserImage(file);
  } catch {
    if (file.size > TILE_IMAGE_SERVER_MAX_UPLOAD_BYTES) {
      throw new Error("ไฟล์ภาพต้องไม่เกิน 8 MiB และไม่สามารถย่อภาพอัตโนมัติได้");
    }
    return file;
  }

  try {
    const { width, height, source } = loaded;
    const longestSide = Math.max(width, height);
    const needsResize =
      longestSide > TILE_IMAGE_PRECOMPRESS_MAX_DIMENSION ||
      file.size > TILE_IMAGE_PRECOMPRESS_THRESHOLD_BYTES;

    if (!needsResize) return file;

    const scale = Math.min(1, TILE_IMAGE_PRECOMPRESS_MAX_DIMENSION / longestSide);
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

    const attempts: Array<{ type: string; quality: number; ext: string }> = [
      { type: "image/webp", quality: 0.84, ext: "webp" },
      { type: "image/jpeg", quality: 0.84, ext: "jpg" },
      { type: "image/jpeg", quality: 0.72, ext: "jpg" },
    ];

    for (const attempt of attempts) {
      const blob = await canvasToBlob(canvas, attempt.type, attempt.quality);
      if (!blob || blob.size === 0) continue;
      if (blob.type !== attempt.type) continue;
      if (blob.size <= TILE_IMAGE_SERVER_MAX_UPLOAD_BYTES && (blob.size < file.size || file.size > TILE_IMAGE_SERVER_MAX_UPLOAD_BYTES)) {
        const baseName = file.name.replace(/\.[^.]+$/, "") || "tile";
        return new File([blob], `${baseName}.${attempt.ext}`, { type: attempt.type });
      }
    }

    if (file.size > TILE_IMAGE_SERVER_MAX_UPLOAD_BYTES) {
      throw new Error("ไฟล์ภาพยังมีขนาดเกิน 8 MiB หลังย่อ กรุณาเลือกภาพที่เล็กลง");
    }
    return file;
  } finally {
    loaded.cleanup();
  }
}
