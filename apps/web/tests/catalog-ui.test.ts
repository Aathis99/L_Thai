import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadBindings, transformSync } from "next/dist/build/swc/index.js";
import type { CatalogProduct } from "../src/lib/tile-catalog.ts";
import type { Api, SessionUser } from "../src/lib/types.ts";

// Node strips .ts types but needs JSX compilation for the real screen components.
await loadBindings();
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier) && context.parentURL) {
      for (const suffix of [".tsx", ".ts"]) {
        const url = new URL(`${specifier}${suffix}`, context.parentURL);
        if (existsSync(url)) return nextResolve(url.href, context);
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith(".tsx")) return {
      format: "module", shortCircuit: true,
      source: transformSync(readFileSync(fileURLToPath(url), "utf8"), {
        filename: fileURLToPath(url),
        jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
        module: { type: "es6" },
      }).code,
    };
    return nextLoad(url, context);
  },
});

const { default: Catalog, ProductForm } = await import("../src/components/pressing/catalog.tsx");
const { default: CategoryPanel } = await import("../src/components/category/panel.tsx");
const { default: ProductDetailModal } = await import("../src/components/pressing/product-detail-modal.tsx");
const { default: ProductionSettings } = await import("../src/components/pressing/production-settings.tsx");
const { default: QcPage } = await import("../src/components/finishing/qc.tsx");
const api: Api = async () => { throw new Error("Rendering must not call the API"); };
const onSaved = async () => {};
const product: CatalogProduct = { id: 41, product_code: "T-01", name: "ศิลาแลง", shape: null,
  size_1: 2, size_2: null, size_unit: "in", thickness_mm: null, mounting_type: null,
  body_id: 7, active: true, description_raw: "รายละเอียดเดิมจากไฟล์", notes: "หมายเหตุจากต้นทาง", source_row: 18 };

test("register shows compact table, summary strip, filters, info-soft refresh, and 12-row pagination without deprecated wording", () => {
  const manyProducts: CatalogProduct[] = Array.from({ length: 15 }, (_, index) => ({
    ...product,
    id: 41 + index,
    product_code: `T-${String(index + 1).padStart(2, "0")}`,
    name: index === 0 ? "ศิลาแลง" : `กระเบื้องแบบ ${index + 1}`,
    shape: index % 2 === 0 ? "สี่เหลี่ยมจัตุรัส" : null,
    mounting_type: index === 0 ? "mesh" : null,
    body_id: index === 0 ? 7 : null,
    active: index !== 1,
  }));
  const html = renderToStaticMarkup(createElement(Catalog, {
    data: {
      products: manyProducts,
      bodies: [{
        id: 7,
        name: "แบบ 2 นิ้ว",
        shape: null,
        size_1: 2,
        size_2: null,
        size_unit: "in",
        thickness_mm: null,
        pieces_per_rack: 60,
        rest_days: 0,
        pieces_per_sqm: 100,
        destination: "color",
      }],
      profiles: [],
    },
    actions: { api, onSaved, can: () => true },
    refresh: async () => {},
    loading: false,
  }));

  // Compact table + 12 rows per page pagination
  assert.match(html, /<table[^>]*catalog-table/);
  assert.match(html, /แสดง <strong>1–12<\/strong> จากทั้งหมด <strong>15<\/strong> รายการ/);
  assert.match(html, /#41/);
  assert.match(html, /#52/);
  assert.doesNotMatch(html, /#53/);

  // Info-soft distinct refresh button + add button
  assert.match(html, /button info-soft[^>]*>.*โหลดรายการใหม่/);
  assert.match(html, /เพิ่มรายการสินค้า/);

  // Summary strip + filter controls
  assert.match(html, /ทั้งหมด/);
  assert.match(html, /ติดตาข่าย/);
  assert.match(html, /ตั้งค่าผลิตแล้ว/);
  assert.match(html, /ยังไม่ตั้งค่า/);
  assert.match(html, /ทุกรูปทรง/);
  assert.match(html, /ยังไม่ระบุรูปทรง/);

  // Badges show standard production rates without clay count, plus secondary line & actions
  assert.match(html, /ตั้งค่าแล้ว/);
  assert.match(html, /60\/ไม้ · 100\/ตร\.ม\./);
  assert.doesNotMatch(html, /ตั้งค่าแล้ว \(\d+ ดิน\)/);
  assert.match(html, /รายละเอียดเดิมจากไฟล์/);
  assert.match(html, /หมายเหตุจากต้นทาง/);
  assert.match(html, /ใช้งาน/);
  assert.match(html, /หยุดใช้/);
  assert.match(html, /ตั้งค่าผลิต/);
  assert.match(html, /แก้ไข/);
  assert.doesNotMatch(html, /พร้อมเปิดผลิต|ประเภทผลิตเดิม/);
  assert.equal((html.match(/<section /g) ?? []).length, 1);
});

test("read-only register retains source details and detail action without write controls", () => {
  const html = renderToStaticMarkup(createElement(Catalog, {
    data: { products: [product], bodies: [], profiles: [] },
    actions: { api, onSaved, can: () => false },
  }));
  assert.match(html, /รายละเอียดเดิมจากไฟล์/);
  assert.match(html, /ดูรายละเอียด/);
  assert.doesNotMatch(html, /เพิ่มรายการสินค้า|แก้ไขสินค้า|>ตั้งค่าผลิต<\/button>|>แก้ไข<\/button>/);
});

test("product editing saves description and notes without resubmitting a stale body assignment", () => {
  const element = ProductForm({ api, onSaved, onClose() {}, product });
  const html = renderToStaticMarkup(element);
  assert.match(html, /name="description_raw"/);
  assert.match(html, /รายละเอียดเดิมจากไฟล์/);
  assert.match(html, /name="notes"/);
  assert.match(html, /หมายเหตุจากต้นทาง/);
  assert.doesNotMatch(html, /name="size_1"[^>]*required|แบบดินปั๊ม|ค่าผลิต/);
  const form = new FormData();
  for (const [name, value] of Object.entries({ product_code: "T-01", name: "ศิลาแลง", size_unit: "in",
    active: "true", description_raw: "รายละเอียดเพิ่มเติม", notes: "แก้หมายเหตุ" })) form.set(name, value);
  assert.deepEqual(element.props.build!(form, ""), {
    product_code: "T-01", name: "ศิลาแลง", shape: null, size_1: null, size_2: null,
    size_unit: "in", thickness_mm: null, mounting_type: null, active: true,
    description_raw: "รายละเอียดเพิ่มเติม", notes: "แก้หมายเหตุ",
    box_type_id: null, pieces_per_box_domestic: null, pieces_per_box_export: null, packing_note: null,
  });
});

test("QC renders its empty production state without mesh completion panels", () => {
  const user: SessionUser = { id: 1, username: "qa", name: "QA", role_id: 1, role_name: "QA", permissions: [] };
  const page = QcPage({ api, user, openFinishedStock() {} });
  const content = page.props.children({ types: [], orders: [], rounds: [], qc: [] }, {
    can: () => false, open() {}, reverse: () => null, orderName: String, tileName: String, refresh: async () => {},
  });
  const html = renderToStaticMarkup(content);
  assert.match(html, /ยังไม่มีรอบเผาที่รอคัด QC/);
  assert.match(html, /ยังไม่มีผลคัด QC/);
  assert.doesNotMatch(html, /งานติดตาข่าย|ประวัติติดตาข่าย/);
});

test("ProductDetailModal renders full source details, body-level production standards, and manager actions", () => {
  const data = {
    products: [product, { ...product, id: 45, product_code: "T-02", name: "ลายคู่" }],
    bodies: [{
      id: 7,
      name: "แบบ 2 นิ้ว",
      shape: null,
      size_1: 2,
      size_2: null,
      size_unit: "in",
      thickness_mm: null,
      pieces_per_rack: 60,
      rest_days: 0,
      pieces_per_sqm: 100,
      destination: "color" as const,
    }],
    profiles: [],
  };

  const manageHtml = renderToStaticMarkup(createElement(ProductDetailModal, {
    product,
    data,
    manage: true,
    onClose() {},
    onEdit() {},
    onProduction() {},
  }));
  assert.match(manageHtml, /T-01 · ศิลาแลง · #41/);
  assert.match(manageHtml, /รายละเอียดเดิมจากไฟล์/);
  assert.match(manageHtml, /หมายเหตุจากต้นทาง/);
  assert.match(manageHtml, /แถวต้นทาง<\/dt><dd>18/);
  assert.match(manageHtml, /แบบ 2 นิ้ว/);
  assert.match(manageHtml, /ใช้ร่วมกับ 2 รายการ/);
  assert.match(manageHtml, /ค่าผลิตมาตรฐานของแบบดินปั๊ม/);
  assert.match(manageHtml, /60 แผ่น/);
  assert.match(manageHtml, /100 แผ่น\/ตร\.ม\./);
  assert.match(manageHtml, /คำแนะนำเผาบรีส/);
  assert.match(manageHtml, /ตั้งค่าผลิต/);
  assert.match(manageHtml, /แก้ไขสินค้า/);

  const readOnlyHtml = renderToStaticMarkup(createElement(ProductDetailModal, {
    product: { ...product, body_id: null },
    data,
    manage: false,
    onClose() {},
    onEdit() {},
    onProduction() {},
  }));
  assert.match(readOnlyHtml, /ยังไม่ตั้งค่า/);
  assert.doesNotMatch(readOnlyHtml, /แก้ไขสินค้า|ตั้งค่าผลิต/);
});

test("ProductionSettings renders clay-free standard production form with rest_days=0 and optional recommend_bisque checkbox", () => {
  const data = {
    products: [product, { ...product, id: 45, product_code: "T-02", name: "ลายคู่", body_id: 7 }],
    bodies: [{
      id: 7,
      name: "แบบ 2 นิ้ว",
      shape: null,
      size_1: 2,
      size_2: null,
      size_unit: "in",
      thickness_mm: null,
      pieces_per_rack: 60,
      rest_days: 2,
      pieces_per_sqm: 100,
      destination: "color" as const,
      recommend_bisque: true,
    }],
    profiles: [],
  };

  // Existing configured body prefills values and shows shared body alert, without any clay selectors
  const html = renderToStaticMarkup(createElement(ProductionSettings, {
    product,
    data,
    actions: { api, onSaved },
    onClose() {},
  }));
  assert.match(html, /ค่าผลิตมาตรฐาน/);
  assert.match(html, /name="pieces_per_rack"[^>]*value="60"/);
  assert.match(html, /name="pieces_per_sqm"[^>]*value="100"/);
  assert.match(html, /name="rest_days"[^>]*value="2"/);
  assert.match(html, /name="recommend_bisque"[^>]*checked=""/);
  assert.match(html, /ใช้ร่วมกับ 2 รายการ/);
  assert.match(html, /T-02/);
  assert.doesNotMatch(html, /name="clay_type_id"|name="clay_color_id"|ตารางสรุปค่าผลิต/);

  // New unconfigured product defaults rest_days=0 and recommend_bisque unchecked
  const freshHtml = renderToStaticMarkup(createElement(ProductionSettings, {
    product: { ...product, body_id: null },
    data,
    actions: { api, onSaved },
    onClose() {},
  }));
  assert.match(freshHtml, /name="rest_days"[^>]*value="0"/);
  assert.match(freshHtml, /name="recommend_bisque"/);
  assert.doesNotMatch(freshHtml, /name="recommend_bisque"[^>]*checked/);
  assert.doesNotMatch(freshHtml, /name="clay_type_id"|name="clay_color_id"/);
});

test("Catalog, ProductDetailModal, and ProductForm render optional tile photo thumbnails, quick actions, and upload field", () => {
  const withPhoto: CatalogProduct = {
    ...product,
    id: 41,
    has_image: true,
    image_updated_at: "2026-12-07T08:00:00.000Z",
  };
  const withoutPhoto: CatalogProduct = {
    ...product,
    id: 42,
    product_code: "T-02",
    name: "ไม่มีรูป",
    has_image: false,
    image_updated_at: null,
  };
  const data = { products: [withPhoto, withoutPhoto], bodies: [], profiles: [] };

  const catalogHtml = renderToStaticMarkup(createElement(Catalog, {
    data,
    actions: { api, onSaved, can: () => true },
  }));
  assert.match(catalogHtml, /มีรูป/);
  assert.match(catalogHtml, /catalog-thumb-img[^>]*src="\/api\/catalog\/products\/41\/image\?v=2026-12-07T08%3A00%3A00\.000Z"[^>]*loading="lazy"/);
  assert.match(catalogHtml, /catalog-thumb-empty/);

  const detailManageHtml = renderToStaticMarkup(createElement(ProductDetailModal, {
    product: withPhoto,
    data,
    manage: true,
    api,
    onSaved,
    onClose() {},
    onEdit() {},
    onProduction() {},
  }));
  assert.match(detailManageHtml, /รูปภาพหน้าตากระเบื้อง/);
  assert.match(detailManageHtml, /เปลี่ยนรูป/);
  assert.match(detailManageHtml, /ลบรูป/);

  const detailEmptyHtml = renderToStaticMarkup(createElement(ProductDetailModal, {
    product: withoutPhoto,
    data,
    manage: true,
    api,
    onSaved,
    onClose() {},
    onEdit() {},
    onProduction() {},
  }));
  assert.match(detailEmptyHtml, /เพิ่มรูป/);
  assert.match(detailEmptyHtml, /ยังไม่มีรูปภาพหน้าตากระเบื้อง/);
  assert.doesNotMatch(detailEmptyHtml, />ลบรูป</);

  const formHtml = renderToStaticMarkup(createElement(ProductForm, {
    api,
    onSaved,
    onClose() {},
    product: withPhoto,
  }));
  assert.match(formHtml, /รูปภาพหน้าตากระเบื้อง \(ไม่บังคับ · 1 รูป\)/);
  assert.match(formHtml, /เปลี่ยนรูปภาพ/);
  assert.match(formHtml, /ลบรูปเดิม/);
});

test("tile catalog locks desktop viewport shell without outer scroll while leaving other category tabs scrollable", () => {
  const user: SessionUser = {
    id: 1,
    username: "qa",
    name: "QA",
    role_id: 1,
    role_name: "Admin",
    permissions: ["pressing.read", "color_chart.read", "finishing.read"],
  };

  const catalogHtml = renderToStaticMarkup(createElement(Catalog, {
    data: { products: [product], bodies: [], profiles: [] },
    actions: { api, onSaved, can: () => true },
  }));
  assert.match(catalogHtml, /class="panel pressing-section catalog-section"/);

  const tilesPanelHtml = renderToStaticMarkup(createElement(CategoryPanel, {
    api,
    user,
    activeTab: "tiles",
  }));
  assert.match(tilesPanelHtml, /class="pressing-panel catalog-viewport-panel"/);

  const colorChartPanelHtml = renderToStaticMarkup(createElement(CategoryPanel, {
    api,
    user,
    activeTab: "color-chart",
  }));
  assert.doesNotMatch(colorChartPanelHtml, /catalog-viewport-panel/);

  const claysPanelHtml = renderToStaticMarkup(createElement(CategoryPanel, {
    api,
    user,
    activeTab: "clays",
  }));
  assert.doesNotMatch(claysPanelHtml, /catalog-viewport-panel/);

  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.people-viewport-shell\s+\.catalog-viewport-panel\s*\{[\s\S]*overflow:\s*hidden;/);
  assert.match(css, /\.people-viewport-shell\s+\.catalog-section\s*\{[\s\S]*min-height:\s*0;/);
  assert.match(css, /\.people-viewport-shell\s+\.catalog-table-wrap\s*\{[\s\S]*max-height:\s*none;[\s\S]*overflow:\s*auto;/);
});
