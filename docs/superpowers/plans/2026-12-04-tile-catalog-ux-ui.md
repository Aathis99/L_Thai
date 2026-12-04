# Tile Catalog UX/UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` (native inline execution) or `subagent-driven-development` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the `ทะเบียนกระเบื้อง` screen (`หมวดหมู่ → ทะเบียนกระเบื้อง`) into a modern, compact, 12-row-per-page Data Table with instant multi-dimension filtering, a distinct `Info Soft` refresh button, a full Product Detail Modal, and an upgraded `ProductionSettings` modal with a clay-by-clay summary table and 1-click edit/add flow.

**Architecture:** Extract pure $O(N)$ indexing, search normalization, filtering, sorting, and setup-summary helpers into `apps/web/src/lib/tile-catalog-view.ts`. Compose `ProductDetailModal`, upgraded `ProductionSettings`, and refactored `Catalog` on top of existing `/catalog/*` APIs, `PaginationBar`, and `theme.css` tokens without touching backend APIs, database schema, or `print.css`.

**Tech Stack:** Next.js 16, React 19, TypeScript, Node native `node:test` + `react-dom/server` SSR tests, CSS Custom Properties (`theme.css` / `globals.css`).

**Spec:** `docs/superpowers/specs/2026-12-04-tile-catalog-ux-ui-design.md`

## Global Constraints

- Follow `design-system/lthai/MASTER.md`: Warm Low-Glare Sage palette (Light & Dark Mode), WCAG AA ≥ 4.5:1, base font `15px` (min `13.5px–14px`), vector SVG icons only (`aria-hidden="true"`, no emojis), `tabular-nums` for codes/numbers, `:focus-visible` outlines, `prefers-reduced-motion: reduce`.
- Do NOT modify backend APIs, database schema, `ProductForm` payload/validation, or `apps/web/src/components/qc-documents/print.css`.
- Never render deprecated wording `พร้อมเปิดผลิต` or `ประเภทผลิตเดิม`, and never use `จ้อ` (always `ศิลาแลง`).
- Avoid $O(N^2)$ profile lookups during table rendering or filtering; pre-index profiles by `body_id` via `Map`.
- Keep all work on branch `new_feature` and never write to production `lthai` database or `lthai-docker`.

## Review Focus

1. **Legacy/inactive profiles in `ProductionSettings`:** Rows where `active === false`, `clay_type_id == null`, `clay_active === false`, `clay_color_active === false`, or `clay === "สี"` with `clay_color_id == null` must render read-only (non-clickable) and never trigger a `409` on save — tested in Task 1 & Task 3.
2. **Colored-clay multi-profile counting:** A `body_id` with 1 `ดินแดง` + 2 `ดินสี` ready profiles must report `clayCount = 2` (`ตั้งค่าแล้ว (2 ดิน)`) and summary `แดง, สี (2 สี)` — tested in Task 1.
3. **Inactive product with ready body profiles:** A product with `active: false` and ready profiles on its `body_id` still reports `configured: true` (`ตั้งค่าแล้ว (N ดิน)`) while its Status badge shows `หยุดใช้` — tested in Task 1 & Task 4.
4. **Dimension search variants & empty shapes:** Searching `2x4`, `2*4`, `2×4`, or `2 4` must match `size_1: 2, size_2: 4`; selecting shape `"__none__"` matches only `shape === null || shape.trim() === ""` — tested in Task 1.
5. **Stay-open `ProductionSettings` after `null → body_id` save:** Tracking open modal by `productId` and syncing `bodyId` when `product.body_id` updates prevents stale `expected_body_id` `409` on the second consecutive clay save — tested in Task 3 & Task 4.

---

### Task 1: Pure Catalog View, Summary, Filter & Profile Helpers

**Files:**
- Create: `apps/web/src/lib/tile-catalog-view.ts`
- Test: `apps/web/tests/tile-catalog-view.test.ts`

**Interfaces:**
- Consumes: `CatalogProduct`, `CatalogProfile`, `geometryLabel`, `readyProductionProfiles` from `./tile-catalog.ts`
- Produces:
  - `SHAPE_NONE_FILTER = "__none__"`
  - `CatalogFilterState` (`{ search: string; shape: string; mounting: "" | "mesh" | "standard"; setup: "" | "configured" | "unconfigured"; status: "" | "active" | "inactive"; sort: "id-asc" | "code-asc" | "name-asc" | "size-asc" }`)
  - `DEFAULT_CATALOG_FILTERS: CatalogFilterState`
  - `isEditableCatalogProfile(profile: CatalogProfile): boolean`
  - `groupProfilesByBody(profiles: readonly CatalogProfile[]): { allByBody: Map<number, CatalogProfile[]>; readyByBody: Map<number, CatalogProfile[]> }`
  - `productSetupSummary(product: CatalogProduct, readyByBody: ReadonlyMap<number, readonly CatalogProfile[]>): { configured: boolean; clayCount: number; claySummary: string; readyProfiles: readonly CatalogProfile[] }`
  - `catalogSummaryStats(products: readonly CatalogProduct[], readyByBody: ReadonlyMap<number, readonly CatalogProfile[]>): { total: number; active: number; inactive: number; mesh: number; configured: number; unconfigured: number; shapes: { value: string; label: string; count: number }[] }`
  - `normalizeCatalogSearchText(text: string): string`
  - `filterAndSortCatalogProducts(products: readonly CatalogProduct[], readyByBody: ReadonlyMap<number, readonly CatalogProfile[]>, filters: CatalogFilterState): CatalogProduct[]`
  - `compactSecondaryLine(product: CatalogProduct): string | null`
  - `hasActiveCatalogFilters(filters: CatalogFilterState): boolean`

- [ ] **Step 1: Write failing unit tests in `apps/web/tests/tile-catalog-view.test.ts`** covering:
  - `isEditableCatalogProfile` for ready vs inactive, missing `clay_type_id`, inactive clay/color, unmatched `ดินสี`
  - `groupProfilesByBody` + `productSetupSummary` (including multi-color `ดินสี` counting distinct clay types & `สี (2 สี)`, and inactive product keeping body setup status)
  - `catalogSummaryStats` counts and shape breakdown (sorted descending by count, `__none__` for null/blank shape)
  - `filterAndSortCatalogProducts` smart dimension search (`2x4`, `2*4`, `2×4`, `2 4`, `#id`, notes, raw description), shape (`__none__` & specific), mounting, setup, status, and all 4 sort orders
  - `compactSecondaryLine` suppressing redundant `1*1` raw description while surfacing notes and non-redundant raw descriptions

- [ ] **Step 2: Run test to verify RED**
  Run: `node --test apps/web/tests/tile-catalog-view.test.ts`
  Expected: FAIL (module not found)

- [ ] **Step 3: Implement `apps/web/src/lib/tile-catalog-view.ts`** with clean, $O(N)$ pure functions matching the exact exported signatures.

- [ ] **Step 4: Run test to verify GREEN**
  Run: `node --test apps/web/tests/tile-catalog-view.test.ts`
  Expected: PASS (0 failures)

---

### Task 2: Product Detail Modal

**Files:**
- Create: `apps/web/src/components/pressing/product-detail-modal.tsx`
- Test: `apps/web/tests/catalog-ui.test.ts` (add SSR tests for `ProductDetailModal`)

**Interfaces:**
- Consumes: `CatalogProduct`, `CatalogState`, `geometryLabel`, `destinations`, `count`, `Modal`, `Facts`, `affectedProducts`, `groupProfilesByBody`, `productSetupSummary`, `isEditableCatalogProfile`
- Produces: `export default function ProductDetailModal({ product, data, manage, onClose, onEdit, onProduction }: { product: CatalogProduct; data: CatalogState; manage: boolean; onClose: () => void; onEdit: (product: CatalogProduct) => void; onProduction: (product: CatalogProduct) => void })`

- [ ] **Step 1: Add failing SSR tests** in `apps/web/tests/catalog-ui.test.ts` verifying `ProductDetailModal` renders:
  - Product header (`product_code`, `name`, `#id`), badges (`ใช้งาน`/`หยุดใช้`, mounting, setup summary)
  - Source facts (`รายละเอียดต้นฉบับ`, `หมายเหตุ`, `แถวต้นทาง`)
  - Body name & shared product count when linked
  - Clay production table rows (or empty guidance when unconfigured)
  - Quick buttons `ตั้งค่าผลิต` and `แก้ไขสินค้า` only when `manage === true`

- [ ] **Step 2: Run test to verify RED**
  Run: `node --test apps/web/tests/catalog-ui.test.ts`
  Expected: FAIL (missing `product-detail-modal.tsx`)

- [ ] **Step 3: Implement `apps/web/src/components/pressing/product-detail-modal.tsx`** using `<Modal size="lg">`, semantic tables, vector icons, and zero hardcoded colors.

- [ ] **Step 4: Run test to verify GREEN**
  Run: `node --test apps/web/tests/catalog-ui.test.ts`
  Expected: PASS

---

### Task 3: Upgraded `ProductionSettings` Modal

**Files:**
- Modify: `apps/web/src/components/pressing/production-settings.tsx`
- Test: `apps/web/tests/catalog-ui.test.ts` (add SSR tests for `ProductionSettings`)

**Interfaces:**
- Consumes: `CatalogProduct`, `CatalogState`, `affectedProducts`, `Modal`, `Choice`, `Field`, `InlineAlert`, `useAlert`, `isEditableCatalogProfile`, `destinations`, `count`
- Produces: `export default function ProductionSettings({ product, data, actions, onClose }: { product: CatalogProduct; data: CatalogState; actions: Pick<PressingActions, 'api' | 'onSaved'>; onClose: () => void })`

- [ ] **Step 1: Add failing SSR tests** in `apps/web/tests/catalog-ui.test.ts` verifying `ProductionSettings` renders:
  - Clay summary table for existing `body_id` with editable row button (`เลือกแก้ไข`) for active valid profile and read-only badge (`หยุดใช้` / `ข้อมูลเดิม`) for inactive or legacy unmatched profile
  - Quick-add chips (`+ ดินแดง`, `+ ดินขาว`, etc.) for active unconfigured clay types
  - Shared-body alert when other products share `body_id`
  - Empty guidance when `product.body_id === null`

- [ ] **Step 2: Run test to verify RED**
  Run: `node --test apps/web/tests/catalog-ui.test.ts`
  Expected: FAIL

- [ ] **Step 3: Implement upgraded `apps/web/src/components/pressing/production-settings.tsx`**:
  - Keep existing API payload (`POST /catalog/products/${product.id}/production-settings`) and `expected_body_id: product.body_id`
  - Sync local `bodyId` state via `useEffect` when `product.body_id` changes after a successful save (so staying open after creating a new body works seamlessly for the next clay!)
  - Keep modal open after `await actions.onSaved("บันทึกค่าผลิตแล้ว")` (do NOT call `close()`), clear error, and show a subtle inline saved confirmation or let the refreshed summary table & toast confirm immediately
  - Strictly match `profile` by `body_id`, `clay_type_id`, and `clay_color_id` to prevent `409`

- [ ] **Step 4: Run test to verify GREEN**
  Run: `node --test apps/web/tests/catalog-ui.test.ts`
  Expected: PASS

---

### Task 4: Compact Data Table `Catalog`, Info-Soft Refresh Button, Filters, Pagination & CSS

**Files:**
- Modify: `apps/web/src/components/category/records.tsx`
- Modify: `apps/web/src/components/category/panel.tsx`
- Modify: `apps/web/src/components/pressing/catalog.tsx`
- Modify: `apps/web/src/app/globals.css`
- Test: `apps/web/tests/catalog-ui.test.ts`

**Interfaces:**
- `CategoryRecordsProps<T>` gains optional `refresh?: () => Promise<void>; loading?: boolean;`
- `CategoryRecords` gains optional `hideRefreshBar?: boolean;`
- `Catalog` props accept optional `refresh?: () => Promise<void>; loading?: boolean;`

- [ ] **Step 1: Update and expand SSR tests in `apps/web/tests/catalog-ui.test.ts`** verifying:
  - Compact table renders 7 columns, 12 items on page 1 when given 15 products + `PaginationBar` summary (`แสดง 1–12 จากทั้งหมด 15 รายการ`)
  - Interactive summary strip renders counts (`ทั้งหมด`, `ใช้งาน`, `ติดตาข่าย`, `ตั้งค่าผลิตแล้ว`, `ยังไม่ตั้งค่า`)
  - Compact filter bar renders search input, shape/mounting/setup/status/sort selects
  - `โหลดรายการใหม่` button renders with `info-soft` class when `refresh` is provided
  - Table shows `ตั้งค่าแล้ว (1 ดิน)` / `ยังไม่ตั้งค่า`, `ใช้งาน` / `หยุดใช้`, `#41`, `#42`, secondary line (`รายละเอียดเดิมจากไฟล์`, `หมายเหตุจากต้นทาง`), manager buttons (`เพิ่มรายการสินค้า`, `ตั้งค่าผลิต`, `แก้ไขสินค้า` / `แก้ไข`), read-only `ดูรายละเอียด` without write controls
  - Never matches `/พร้อมเปิดผลิต|ประเภทผลิตเดิม/` and still renders 1 `<section>`

- [ ] **Step 2: Run test to verify RED**
  Run: `node --test apps/web/tests/catalog-ui.test.ts`
  Expected: FAIL

- [ ] **Step 3: Implement `records.tsx`, `panel.tsx`, `catalog.tsx`, and `globals.css`**:
  - `records.tsx`: accept `hideRefreshBar?: boolean`; pass `refresh` and `loading` to `Component`
  - `panel.tsx`: pass `hideRefreshBar` on `tiles` tab and forward `refresh`/`loading` to `Catalog`
  - `catalog.tsx`:
    - Track open modal state by product ID (`detailId`, `editorState`, `productionId`) so refreshed `data.products` automatically updates open modals
    - Use `useDeferredValue(filters.search)` and `useMemo` with `groupProfilesByBody` (zero $O(N^2)$)
    - Render header actions (`โหลดรายการใหม่` `.button.info-soft` + SVG refresh icon + `เพิ่มรายการสินค้า` `.button.primary`)
    - Render summary strip, filter/sort bar, 7-column sticky-header table (with accessible name button + row click guard), `PaginationBar` (`12 / 25 / 50 / 100`), `ProductDetailModal`, `ProductForm`, `ProductionSettings`
  - `globals.css`:
    - Add `.button.info-soft` using `--info-bg`, `--info-text`, `--info-border`
    - Add `.catalog-*` and `.prod-settings-*` responsive styles (Desktop compact 12-row fit + Mobile `≤ 860px` card collapse with `0px` horizontal overflow + `prefers-reduced-motion: reduce`)
    - Verify `print.css` is untouched

- [ ] **Step 4: Run tests to verify GREEN**
  Run: `node --test apps/web/tests/tile-catalog-view.test.ts apps/web/tests/catalog-ui.test.ts apps/web/tests/tile-catalog.test.ts`
  Expected: PASS (0 failures)

---

### Task 5: Full Project Verification & Isolated QA Browser UAT

**Files:**
- Modify: `docs/CURRENT.md` (record QA verification status & next action)

- [ ] **Step 1: Run full workspace static checks, unit tests, and build**
  - `npm run check` (`0 errors`)
  - `npm run test --workspace=@lthai/web` (all pass, including 24h guard & system-alert guard)
  - `npm run build --workspace=@lthai/web` (`exit 0`)
- [ ] **Step 2: Backup `lthai` and spin up isolated QA stack (per `AGENTS.md`)**
  - Fresh `pg_dump` backup of `lthai-docker-pg-1` (`lthai`) into `data/backups/tile-catalog-ux-qa-<timestamp>/lthai.dump` + SHA-256
  - Restore into isolated QA Docker stack (separate project/network/volume/ports e.g. `3194`/`5494`), verify production `lthai` untouched
- [ ] **Step 3: Live browser verification on QA URL**
  - Verify `1440×900` & `1366×768` Desktop (Light & Dark Mode): 12 rows fit comfortably, `โหลดรายการใหม่` Info-Soft blue button distinct, summary strip 1-click filters, smart search (`2x4`), shape/mounting/setup/status/sort filters, pagination (`12/25/50/100`), row click → `ProductDetailModal`, `ตั้งค่าผลิต` clay table + 1-click edit + consecutive multi-clay save without `409`
  - Verify `375×812` Mobile (Light & Dark Mode): clean card layout, `0px` horizontal overflow
  - Verify `0 console errors`, `0 uncaught page errors`, `0 failed HTTP requests`
- [ ] **Step 4: Fresh code review + update `docs/CURRENT.md` + report evidence to user for UAT**
