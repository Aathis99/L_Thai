import { useDeferredValue, useMemo, useState, type MouseEvent } from "react";
import { prepareTileImageForUpload } from "../../lib/image-upload";
import { paginateSlice } from "../../lib/pagination";
import { count, formText } from "../../lib/pressing";
import {
  sizeUnits,
  type CatalogGeometry,
  type CatalogProduct,
  type CatalogState,
} from "../../lib/tile-catalog";
import {
  DEFAULT_CATALOG_FILTERS,
  catalogSummaryStats,
  compactSecondaryLine,
  filterAndSortCatalogProducts,
  groupProfilesByBody,
  hasActiveCatalogFilters,
  indexBodiesById,
  productSetupSummary,
  type CatalogFilterState,
  type CatalogMountingFilter,
  type CatalogSetupFilter,
  type CatalogSortOption,
  type CatalogStatusFilter,
} from "../../lib/tile-catalog-view";
import { Field } from "../fields";
import { PaginationBar } from "../ui/pagination";
import { RestoredFilterBanner } from "../ui/restored-filter-banner";
import { usePersistedPageSize, usePersistedScopeState } from "../../lib/workspace-state";
import ProductDetailModal from "./product-detail-modal";
import ProductionSettings from "./production-settings";
import { Choice, FormDialog, Section, type PressingActions } from "./shared";
import {
  TileImageField,
  TileImageLightbox,
  TileProductThumb,
  type TileImageSelectionRef,
} from "./tile-product-image";

type DialogProps = Pick<PressingActions, "api" | "onSaved"> & { onClose: () => void };

const CATALOG_PAGE_SIZES = [12, 25, 50, 100] as const;

function RefreshIcon({ spinning = false }: { spinning?: boolean }) {
  return (
    <svg
      className={spinning ? "catalog-spin-icon" : undefined}
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function NoteIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M8 13h8" />
      <path d="M8 17h5" />
    </svg>
  );
}

function formatDimensions(product: CatalogProduct): string {
  const dims = [product.size_1, product.size_2].filter((value) => value !== null);
  const parts: string[] = [];
  if (dims.length) {
    parts.push(`${dims.join(" × ")} ${sizeUnits[product.size_unit] ?? product.size_unit}`);
  }
  if (product.thickness_mm != null) {
    parts.push(`หนา ${product.thickness_mm} มม.`);
  }
  return parts.join(" · ") || "ยังไม่ระบุขนาด";
}

function shouldIgnoreRowClick(event: MouseEvent<HTMLTableRowElement>): boolean {
  const target = event.target as HTMLElement | null;
  if (target?.closest("button, a, input, select, textarea, label")) return true;
  if (typeof window !== "undefined" && window.getSelection()?.toString()) return true;
  return false;
}

export default function Catalog({
  data,
  actions,
  refresh,
  loading = false,
}: {
  data: CatalogState;
  actions: Pick<PressingActions, "can" | "api" | "onSaved">;
  refresh?: () => Promise<void>;
  loading?: boolean;
}) {
  const [editor, setEditor] = useState<{ mode: "create" } | { mode: "edit"; productId: number } | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [productionId, setProductionId] = useState<number | null>(null);
  const {
    state: persisted,
    setState: setPersisted,
    restored: filtersRestored,
    clear: clearPersisted,
  } = usePersistedScopeState<CatalogFilterState & { page: number }>("category.tiles", {
    ...DEFAULT_CATALOG_FILTERS,
    page: 1,
  });
  const { page, ...filters } = persisted;
  const setPage = (nextPage: number) => setPersisted((current) => ({ ...current, page: nextPage }));
  const [pageSize, setPageSize] = usePersistedPageSize("category.tiles", 12, CATALOG_PAGE_SIZES);

  const manage = actions.can("pressing.manage");
  const deferredSearch = useDeferredValue(filters.search);

  const bodiesById = useMemo(
    () => indexBodiesById(data.bodies),
    [data.bodies],
  );

  const { readyByBody } = useMemo(
    () => groupProfilesByBody(data.profiles),
    [data.profiles],
  );

  const stats = useMemo(
    () => catalogSummaryStats(data.products, bodiesById, readyByBody),
    [data.products, bodiesById, readyByBody],
  );

  const effectiveFilters = useMemo(
    () => ({
      search: deferredSearch,
      shape: filters.shape,
      mounting: filters.mounting,
      setup: filters.setup,
      status: filters.status,
      image: filters.image ?? "",
      sort: filters.sort,
    }),
    [deferredSearch, filters.shape, filters.mounting, filters.setup, filters.status, filters.image, filters.sort],
  );

  const filteredProducts = useMemo(
    () => filterAndSortCatalogProducts(data.products, bodiesById, readyByBody, effectiveFilters),
    [data.products, bodiesById, readyByBody, effectiveFilters],
  );

  const paged = useMemo(
    () => paginateSlice(filteredProducts, page, pageSize),
    [filteredProducts, page, pageSize],
  );

  const productsById = useMemo(
    () => new Map(data.products.map((item) => [item.id, item])),
    [data.products],
  );

  const detailProduct = detailId != null ? productsById.get(detailId) ?? null : null;
  const previewProduct = previewId != null ? productsById.get(previewId) ?? null : null;
  const productionProduct = productionId != null ? productsById.get(productionId) ?? null : null;
  const editingProduct = editor?.mode === "edit" ? productsById.get(editor.productId) : undefined;

  const isFiltered = hasActiveCatalogFilters(filters);
  const dialog = { api: actions.api, onSaved: actions.onSaved, onClose: () => setEditor(null) };

  const isAllChipActive =
    !filters.status && !filters.mounting && !filters.setup && !filters.shape && !filters.image && !filters.search.trim();

  function updateFilter<K extends keyof CatalogFilterState>(key: K, value: CatalogFilterState[K]) {
    setPersisted((current) => ({ ...current, [key]: value, page: 1 }));
  }

  function resetFilters() {
    clearPersisted();
  }

  const headerActions = (refresh || manage) ? (
    <div className="catalog-header-actions">
      {refresh && (
        <button
          type="button"
          className="button info-soft"
          onClick={() => void refresh()}
          disabled={loading}
        >
          <RefreshIcon spinning={loading} />
          <span>{loading ? "กำลังโหลด…" : "โหลดรายการใหม่"}</span>
        </button>
      )}
      {manage && (
        <button
          type="button"
          className="button primary"
          onClick={() => setEditor({ mode: "create" })}
        >
          <PlusIcon />
          <span>เพิ่มรายการสินค้า</span>
        </button>
      )}
    </div>
  ) : undefined;

  return (
    <>
      <Section title="ทะเบียนกระเบื้อง" action={headerActions} className="catalog-section">
        <div className="catalog-summary-strip" role="group" aria-label="สรุปและกรองด่วนทะเบียนกระเบื้อง">
          <button
            type="button"
            className={`catalog-kpi-chip${isAllChipActive ? " is-active" : ""}`}
            aria-pressed={isAllChipActive}
            onClick={resetFilters}
          >
            <span className="catalog-kpi-label">ทั้งหมด</span>
            <strong className="catalog-kpi-count">{count(stats.total)}</strong>
          </button>
          <button
            type="button"
            className={`catalog-kpi-chip${filters.status === "active" ? " is-active" : ""}`}
            aria-pressed={filters.status === "active"}
            onClick={() => updateFilter("status", filters.status === "active" ? "" : "active")}
          >
            <span className="catalog-kpi-dot is-good" aria-hidden="true" />
            <span className="catalog-kpi-label">ใช้งาน</span>
            <strong className="catalog-kpi-count">{count(stats.active)}</strong>
          </button>
          {stats.inactive > 0 && (
            <button
              type="button"
              className={`catalog-kpi-chip${filters.status === "inactive" ? " is-active" : ""}`}
              aria-pressed={filters.status === "inactive"}
              onClick={() => updateFilter("status", filters.status === "inactive" ? "" : "inactive")}
            >
              <span className="catalog-kpi-dot is-neutral" aria-hidden="true" />
              <span className="catalog-kpi-label">หยุดใช้</span>
              <strong className="catalog-kpi-count">{count(stats.inactive)}</strong>
            </button>
          )}
          <button
            type="button"
            className={`catalog-kpi-chip${filters.mounting === "mesh" ? " is-active" : ""}`}
            aria-pressed={filters.mounting === "mesh"}
            onClick={() => updateFilter("mounting", filters.mounting === "mesh" ? "" : "mesh")}
          >
            <span className="catalog-kpi-dot is-info" aria-hidden="true" />
            <span className="catalog-kpi-label">ติดตาข่าย</span>
            <strong className="catalog-kpi-count">{count(stats.mesh)}</strong>
          </button>
          <button
            type="button"
            className={`catalog-kpi-chip${filters.setup === "configured" ? " is-active" : ""}`}
            aria-pressed={filters.setup === "configured"}
            onClick={() => updateFilter("setup", filters.setup === "configured" ? "" : "configured")}
          >
            <span className="catalog-kpi-dot is-good" aria-hidden="true" />
            <span className="catalog-kpi-label">ตั้งค่าผลิตแล้ว</span>
            <strong className="catalog-kpi-count">{count(stats.configured)}</strong>
          </button>
          <button
            type="button"
            className={`catalog-kpi-chip${filters.setup === "unconfigured" ? " is-active" : ""}`}
            aria-pressed={filters.setup === "unconfigured"}
            onClick={() => updateFilter("setup", filters.setup === "unconfigured" ? "" : "unconfigured")}
          >
            <span className="catalog-kpi-dot is-warn" aria-hidden="true" />
            <span className="catalog-kpi-label">ยังไม่ตั้งค่า</span>
            <strong className="catalog-kpi-count">{count(stats.unconfigured)}</strong>
          </button>
          <button
            type="button"
            className={`catalog-kpi-chip${filters.image === "with-image" ? " is-active" : ""}`}
            aria-pressed={filters.image === "with-image"}
            onClick={() => updateFilter("image", filters.image === "with-image" ? "" : "with-image")}
          >
            <span className="catalog-kpi-dot is-info" aria-hidden="true" />
            <span className="catalog-kpi-label">มีรูป</span>
            <strong className="catalog-kpi-count">{count(stats.withImage)}</strong>
          </button>
        </div>

        <div className="catalog-filter-bar" role="search" aria-label="ค้นหาและกรองทะเบียนกระเบื้อง">
          <label className="search catalog-search-box">
            <SearchIcon />
            <input
              type="search"
              name="catalog_search"
              aria-label="ค้นรหัส ชื่อ ขนาด รูปทรง รายละเอียด หรือหมายเหตุ"
              placeholder="ค้นรหัส ชื่อ ขนาด (เช่น 2x4) หรือหมายเหตุ…"
              value={filters.search}
              onChange={(event) => updateFilter("search", event.target.value)}
            />
          </label>

          <select
            className="catalog-filter-select"
            aria-label="กรองรูปทรง"
            value={filters.shape}
            onChange={(event) => updateFilter("shape", event.target.value)}
          >
            <option value="">ทุกรูปทรง ({count(stats.total)})</option>
            {stats.shapes.map((bucket) => (
              <option key={bucket.value} value={bucket.value}>
                {bucket.label} ({count(bucket.count)})
              </option>
            ))}
          </select>

          <select
            className="catalog-filter-select"
            aria-label="กรองการติดตาข่าย"
            value={filters.mounting}
            onChange={(event) => updateFilter("mounting", event.target.value as CatalogMountingFilter)}
          >
            <option value="">ติดตาข่าย: ทั้งหมด</option>
            <option value="mesh">ติดตาข่าย ({count(stats.mesh)})</option>
            <option value="standard">ทั่วไป ({count(stats.total - stats.mesh)})</option>
          </select>

          <select
            className="catalog-filter-select"
            aria-label="กรองสถานะการตั้งค่าผลิต"
            value={filters.setup}
            onChange={(event) => updateFilter("setup", event.target.value as CatalogSetupFilter)}
          >
            <option value="">ตั้งค่าผลิต: ทั้งหมด</option>
            <option value="configured">ตั้งค่าผลิตแล้ว ({count(stats.configured)})</option>
            <option value="unconfigured">ยังไม่ตั้งค่าผลิต ({count(stats.unconfigured)})</option>
          </select>

          <select
            className="catalog-filter-select"
            aria-label="กรองสถานะรายการ"
            value={filters.status}
            onChange={(event) => updateFilter("status", event.target.value as CatalogStatusFilter)}
          >
            <option value="">สถานะ: ทั้งหมด</option>
            <option value="active">ใช้งาน ({count(stats.active)})</option>
            <option value="inactive">หยุดใช้ ({count(stats.inactive)})</option>
          </select>

          <select
            className="catalog-filter-select catalog-filter-sort"
            aria-label="เรียงลำดับรายการ"
            value={filters.sort}
            onChange={(event) => updateFilter("sort", event.target.value as CatalogSortOption)}
          >
            <option value="id-asc">เรียง: ลำดับรายการ (#id)</option>
            <option value="code-asc">เรียง: รหัสสินค้า (A–Z)</option>
            <option value="name-asc">เรียง: ชื่อสินค้า (ก–ฮ)</option>
            <option value="size-asc">เรียง: ขนาด (เล็ก→ใหญ่)</option>
          </select>

          {isFiltered && (
            <button
              type="button"
              className="button secondary catalog-clear-btn"
              onClick={resetFilters}
            >
              ล้างตัวกรอง
            </button>
          )}
        </div>
        <RestoredFilterBanner
          visible={filtersRestored && (isFiltered || page > 1)}
          onClear={resetFilters}
        />

        {paged.items.length > 0 ? (
          <>
            <div className="catalog-table-wrap">
              <table className="catalog-table">
                <thead>
                  <tr>
                    <th className="catalog-col-code">รหัส / #id</th>
                    <th className="catalog-col-name">ชื่อสินค้า</th>
                    <th className="catalog-col-geom">รูปทรง / ขนาด</th>
                    <th className="catalog-col-mount">ติดตาข่าย</th>
                    <th className="catalog-col-setup">ตั้งค่าผลิต</th>
                    <th className="catalog-col-status">สถานะ</th>
                    <th className="catalog-col-actions">จัดการ</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.items.map((product) => {
                    const setup = productSetupSummary(product, bodiesById, readyByBody);
                    const secondaryLine = compactSecondaryLine(product);
                    return (
                      <tr
                        key={product.id}
                        className="catalog-row"
                        onClick={(event) => {
                          if (!shouldIgnoreRowClick(event)) setDetailId(product.id);
                        }}
                      >
                        <td className="catalog-cell-code" data-label="รหัส">
                          <span className="catalog-code">{product.product_code}</span>
                          <span className="catalog-id">#{product.id}</span>
                        </td>
                        <td className="catalog-cell-name" data-label="ชื่อสินค้า">
                          <div className="catalog-name-cell-flex">
                            <TileProductThumb
                              product={product}
                              onPreview={() => setPreviewId(product.id)}
                            />
                            <div className="catalog-name-cell-copy">
                              <button
                                type="button"
                                className="catalog-name-btn"
                                onClick={() => setDetailId(product.id)}
                              >
                                {product.name}
                              </button>
                              {secondaryLine && (
                                <span className="catalog-subline" title={secondaryLine}>
                                  <NoteIcon />
                                  <span>{secondaryLine}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="catalog-cell-geom" data-label="รูปทรง / ขนาด">
                          <span className="catalog-shape">{product.shape || "ไม่ระบุรูปทรง"}</span>
                          <span className="catalog-dims">{formatDimensions(product)}</span>
                        </td>
                        <td className="catalog-cell-mount" data-label="ติดตาข่าย">
                          {product.mounting_type === "mesh" ? (
                            <span className="badge info">
                              <i aria-hidden="true" />
                              ติดตาข่าย
                            </span>
                          ) : (
                            <span className="catalog-muted-text">ทั่วไป</span>
                          )}
                        </td>
                        <td className="catalog-cell-setup" data-label="ตั้งค่าผลิต">
                          {setup.configured ? (
                            <div className="catalog-setup-stack">
                              <span className="badge good">
                                <i aria-hidden="true" />
                                ตั้งค่าแล้ว
                              </span>
                              <span className="catalog-clay-hint" title={setup.rateSummary}>
                                {setup.rateSummary}
                              </span>
                            </div>
                          ) : (
                            <span className="badge neutral">
                              <i aria-hidden="true" />
                              ยังไม่ตั้งค่า
                            </span>
                          )}
                        </td>
                        <td className="catalog-cell-status" data-label="สถานะ">
                          <span className={`badge ${product.active ? "good" : "neutral"}`}>
                            <i aria-hidden="true" />
                            {product.active ? "ใช้งาน" : "หยุดใช้"}
                          </span>
                        </td>
                        <td className="catalog-cell-actions" data-label="จัดการ">
                          <div className="catalog-row-actions">
                            {manage ? (
                              <>
                                <button
                                  type="button"
                                  className="button secondary catalog-action-btn"
                                  aria-label={`ตั้งค่าผลิต ${product.product_code}`}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setProductionId(product.id);
                                  }}
                                >
                                  ตั้งค่าผลิต
                                </button>
                                <button
                                  type="button"
                                  className="button warning catalog-action-btn"
                                  aria-label={`แก้ไขสินค้า ${product.product_code}`}
                                  title="แก้ไขสินค้า"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setEditor({ mode: "edit", productId: product.id });
                                  }}
                                >
                                  แก้ไข
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="button secondary catalog-action-btn"
                                aria-label={`ดูรายละเอียด ${product.product_code}`}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setDetailId(product.id);
                                }}
                              >
                                ดูรายละเอียด
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <PaginationBar
              page={paged.page}
              pageSize={pageSize}
              total={paged.total}
              pageSizeOptions={CATALOG_PAGE_SIZES}
              unitLabel="รายการ"
              loading={loading}
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          </>
        ) : (
          <div className="catalog-empty">
            <p>
              {isFiltered
                ? "ไม่พบรายการกระเบื้องตามเงื่อนไขที่ค้นหาหรือกรอง"
                : "ยังไม่มีรายการสินค้าในทะเบียนกระเบื้อง"}
            </p>
            {isFiltered && (
              <button type="button" className="button secondary" onClick={resetFilters}>
                ล้างตัวกรองทั้งหมด
              </button>
            )}
          </div>
        )}
      </Section>

      {detailProduct && (
        <ProductDetailModal
          product={detailProduct}
          data={data}
          manage={manage}
          api={actions.api}
          onSaved={actions.onSaved}
          onPreviewImage={(target) => setPreviewId(target.id)}
          onClose={() => setDetailId(null)}
          onEdit={(target) => {
            setDetailId(null);
            setEditor({ mode: "edit", productId: target.id });
          }}
          onProduction={(target) => {
            setDetailId(null);
            setProductionId(target.id);
          }}
        />
      )}

      {previewProduct && previewProduct.has_image && (
        <TileImageLightbox
          product={previewProduct}
          onClose={() => setPreviewId(null)}
        />
      )}

      {manage && editor && (editor.mode === "create" || editingProduct) && (
        <ProductForm {...dialog} product={editingProduct} boxes={data.boxes ?? []} />
      )}

      {manage && productionProduct && (
        <ProductionSettings
          product={productionProduct}
          data={data}
          actions={actions}
          onClose={() => setProductionId(null)}
        />
      )}
    </>
  );
}

function positiveNumber(form: FormData, name: string, label: string): number | null {
  const text = formText(form, name);
  if (!text) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`กรุณาระบุ${label}เป็นจำนวนมากกว่า 0`);
  return value;
}

function geometryValues(form: FormData) {
  return {
    shape: formText(form, "shape") || null,
    size_1: positiveNumber(form, "size_1", "ความกว้าง"),
    size_2: positiveNumber(form, "size_2", "ความยาว"),
    size_unit: formText(form, "size_unit"),
    thickness_mm: positiveNumber(form, "thickness_mm", "ความหนา"),
  };
}

function GeometryFields({ item }: { item?: CatalogGeometry }) {
  return (
    <>
      <Field label="รูปทรง (เมื่อทราบ)" name="shape" defaultValue={item?.shape ?? ""} />
      <div className="product-dimensions">
        <Field label="กว้าง" name="size_1" type="number" min={0.001} step="any" defaultValue={item?.size_1 ?? ""} />
        <Field label="ยาว" name="size_2" type="number" min={0.001} step="any" defaultValue={item?.size_2 ?? ""} />
      </div>
      <Choice
        label="หน่วยขนาด"
        name="size_unit"
        defaultValue={item?.size_unit ?? "in"}
        options={Object.entries(sizeUnits).map(([value, label]) => ({ value, label }))}
      />
      <Field label="ความหนา (มม. เมื่อระบุ)" name="thickness_mm" type="number" min={0.001} step="any" defaultValue={item?.thickness_mm ?? ""} />
    </>
  );
}

export function ProductForm({ product, boxes = [], ...dialog }: DialogProps & { product?: CatalogProduct; boxes?: NonNullable<CatalogState["boxes"]> }) {
  const imageSelection: TileImageSelectionRef = { file: null, removeExisting: false };
  const selectableBoxes = boxes.filter((b) => b.active || b.id === product?.box_type_id);

  return (
    <FormDialog
      {...dialog}
      scope="catalog"
      size="lg"
      title={product ? "แก้ไขรายการสินค้า" : "เพิ่มรายการสินค้า"}
      path={product ? `/products/${product.id}` : "/products"}
      method={product ? "PUT" : "POST"}
      submitLabel="บันทึกรายการสินค้า"
      build={(form) => {
        const boxIdRaw = formText(form, "box_type_id");
        const domRaw = formText(form, "pieces_per_box_domestic");
        const expRaw = formText(form, "pieces_per_box_export");
        return {
          ...geometryValues(form),
          product_code: formText(form, "product_code"),
          name: formText(form, "name"),
          description_raw: formText(form, "description_raw"),
          notes: formText(form, "notes") || null,
          mounting_type: formText(form, "mounting_type") || null,
          active: formText(form, "active") === "true",
          box_type_id: boxIdRaw ? Number(boxIdRaw) : null,
          pieces_per_box_domestic: domRaw ? positiveNumber(form, "pieces_per_box_domestic", "จำนวนแผ่นต่อกล่อง (ในประเทศ)") : null,
          pieces_per_box_export: expRaw ? positiveNumber(form, "pieces_per_box_export", "จำนวนแผ่นต่อกล่อง (นอกประเทศ)") : null,
          packing_note: formText(form, "packing_note") || null,
        };
      }}
      afterSave={async (savedId) => {
        if (imageSelection.file) {
          const prepared = await prepareTileImageForUpload(imageSelection.file);
          await dialog.api(`/catalog/products/${savedId}/image`, "PUT", prepared);
          return "บันทึกรายการสินค้าและรูปภาพเรียบร้อยแล้ว";
        }
        if (imageSelection.removeExisting && product?.has_image) {
          await dialog.api(`/catalog/products/${savedId}/image`, "DELETE");
          return "บันทึกรายการสินค้าและลบรูปภาพเรียบร้อยแล้ว";
        }
      }}
    >
      <div className="form-grid">
        <Field label="รหัสสินค้า" name="product_code" required defaultValue={product?.product_code ?? ""} />
        <Field label="ชื่อสินค้า / รายละเอียดลาย" name="name" required defaultValue={product?.name ?? ""} />
        <GeometryFields item={product} />
        <Choice
          label="การติดตาข่ายของรุ่นนี้"
          name="mounting_type"
          empty="ไม่ระบุตาข่าย"
          defaultValue={product?.mounting_type ?? ""}
          options={[{ value: "mesh", label: "ติดตาข่ายตามออเดอร์ลูกค้า" }]}
        />
        <Choice
          label="สถานะรายการ"
          name="active"
          defaultValue={product?.active === false ? "false" : "true"}
          options={[
            { value: "true", label: "ใช้งาน" },
            { value: "false", label: "หยุดใช้" },
          ]}
        />
        <Choice
          label="ขนาดกล่องบรรจุ (ไม่บังคับ)"
          name="box_type_id"
          empty="ยังไม่ระบุขนาดกล่อง"
          defaultValue={product?.box_type_id != null ? String(product.box_type_id) : ""}
          options={selectableBoxes.map((b) => ({
            value: String(b.id),
            label: `${b.code}${b.dimensions_label ? ` (${b.dimensions_label})` : ""}`,
          }))}
        />
        <Field
          label="จำนวนแผ่น/กล่อง (ในประเทศ)"
          name="pieces_per_box_domestic"
          type="number"
          min={1}
          step={1}
          defaultValue={product?.pieces_per_box_domestic ?? ""}
        />
        <Field
          label="จำนวนแผ่น/กล่อง (นอกประเทศ)"
          name="pieces_per_box_export"
          type="number"
          min={1}
          step={1}
          defaultValue={product?.pieces_per_box_export ?? ""}
        />
        <Field
          label="หมายเหตุการบรรจุ (ไม่บังคับ)"
          name="packing_note"
          defaultValue={product?.packing_note ?? ""}
        />
        <label className="field">
          <span>รายละเอียดต้นฉบับ</span>
          <textarea name="description_raw" rows={3} defaultValue={product?.description_raw ?? ""} />
        </label>
        <label className="field">
          <span>หมายเหตุ</span>
          <textarea name="notes" rows={3} defaultValue={product?.notes ?? ""} />
        </label>
      </div>
      <TileImageField product={product} selection={imageSelection} />
      <p className="helper">ข้อมูลที่ยังไม่ทราบให้เว้นว่าง รายการที่ใช้รหัสเดียวกันเก็บแยกตามรายละเอียดสินค้า</p>
    </FormDialog>
  );
}
