# Executive Overview (Experimental) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the read-only **Executive Overview (Experimental / รุ่นทดลอง)** module in LThai so executives can inspect end-to-end 6-stage production mass-balance quantities (`opening + received - deducted - transferred = closing`), compare period-over-period trends across 24-hour Thai time windows (`today`, `week`, `month`, `quarter`, `year`, `custom`), drill down by clay type and item, review bottlenecks/general stock, and export a prominent one-click UTF-8 BOM CSV summary.

**Architecture:** Add a zero-schema, read-only API module (`apps/api/src/executive/{time,metrics,store,routes}.ts`) mounted in `apps/api/src/app.ts` behind a new `executive.read` permission (auto-granted to `role_id=1`). `store.ts` fetches all 6 production stages, open orders, and general stock in parallel (`Promise.all`) from existing PostgreSQL tables and delegates exact mass-balance math to pure functions in `metrics.ts`. On the web, add `apps/web/src/lib/executive.ts` and focused React components (`apps/web/src/components/executive/{panel,time-bar,pipeline-section,insights-section}.tsx`), wired into a new top sidebar group (`สำหรับผู้บริหาร`) styled with `design-system/lthai/MASTER.md` and `ui-ux-pro-max` rules.

**Tech Stack:** TypeScript, Express 5, PostgreSQL (`pg`), Next.js 16 / React 19, Node native test runner (`tsx --test` for API, `node --test` for Web), Docker Compose (isolated QA stack).

**Spec:** `docs/superpowers/specs/2026-12-02-executive-overview-design.md` (and `docs/adr/0014-executive-overview-read-model-and-time-semantics.md`, `GLOSSARY.md`, `design-system/lthai/MASTER.md`)

## Global Constraints

- Develop strictly on branch `new_feature`; never touch `main` or write test data to the production `lthai` database.
- Zero new PostgreSQL tables and zero mutations to existing production/stock write paths; add only the `executive.read` permission key in `apps/api/src/database.ts`.
- **24-Hour Time Rule (Mandatory):** All time windows, formatting, and inputs use strict 24-hour Thailand time (`Asia/Bangkok`, `+07:00`, `00:00–23:59`, `hourCycle: "h23"`). Never use `<input type="datetime-local">` or `<input type="time">`; reuse `Clock24hField` (`apps/web/src/components/clock-24h.tsx`) for custom range selection.
- **Experimental Status Marking:** Clearly label the module as **รุ่นทดลอง** in the sidebar badge, page header badge, `InlineAlert` info banner, API `meta.experimental: true`, and CSV header metadata so users know it will be refined in future iterations.
- **Clay Normalization:** Normalize legacy `'จ้อ'` to `'ศิลาแลง'` across all 6 stages and map `clay_types.code` (`RED`/`WHITE`/`LATERITE`/`COLORED`) to `แดง`/`ขาว`/`ศิลาแลง`/`สี`. Never display `'จ้อ'` in UI or API output (`GLOSSARY.md`).
- **Prominent CSV Export Button:** Class `.exec-export-btn` (`min-height: 44px`, `padding: 10px 20px`, `15px` bold `700`, primary contrast, `18px` inline download SVG with `aria-hidden="true"`, label `ส่งออก CSV สรุปช่วงนี้`), placed top-right of the Executive header.
- **Future Finance Hook:** Include a clearly marked locked/upcoming second tab **`การเงินและต้นทุน (เตรียมรองรับระยะถัดไป)`** explaining the planned extension; do not add money/cost DB tables or inputs in this iteration.
- **UI/UX & Performance Standards:** Follow `design-system/lthai/MASTER.md` (Warm Low-Glare Sage Light/Dark, base `15px`, min `13.5px`, WCAG AA ≥ 4.5:1, inline SVG icons with `aria-hidden="true"`, no emojis as icons, `tabular-nums` right-aligned numbers, System-Wide Alert with zero `window.alert`/`window.confirm`), `ui-ux-pro-max` (clear visual hierarchy, non-color indicators on deltas, stable pressed states, responsive `1440px` → `375px`, `prefers-reduced-motion`), and `vercel-react-best-practices` (single request per filter change with `AbortController`, `Promise.all` on server, `useDeferredValue` on drill-down search, memoized derived state, no inline components).
- Keep `apps/web/src/components/qc-documents/print.css` untouched.
- QA Isolation (`AGENTS.md`): Take a fresh `pg_dump` backup + SHA-256 of `lthai` from `lthai-docker`, restore into a separate Docker QA stack (`lthai-exec-qa`, isolated network/volume/DB `lthai_exec_qa`, web port `3196`, config outside Git under `.qa/executive-overview/`), and verify `lthai` remains untouched.

## Review Focus

1. **Cross-period adjustments & reversals reconciliation**: A pressing entry adjusted after movement (`pressing_entry_adjustments WHERE request_id IS NOT NULL`) or a pressing issue reversed on a later day (`pressing_issue_reversals.reversed_at`) must NOT double-count, must preserve `opening + received - deducted - transferred === closing`, must keep `Stage 2 toGlazing === Stage 3 received`, and must reconcile `closing === liveBalance` when `to = now`. (Pinned in Task 2 & Task 3 tests.)
2. **Intraday vs full-day hybrid boundary (`+07:00`)**: Selecting `custom` `2026-12-02 08:00`–`12:00` must switch `timeMode` to `'intraday'`, set `intradayFallbackStages: ['pressing', 'glazing']`, compare against `2026-12-01 08:00`–`12:00`, and filter `pressing_entries` / `glazing_batches` by `recorded_at`, whereas `00:00`–`23:59` must use `full-day` (`pressed_on` / `worked_on`) even when records were keyed retroactively. (Pinned in Task 1, Task 2 & Task 3 tests.)
3. **Zero/legacy/empty database & `A-`/`B`/legacy `firing_qc` grades**: On an empty factory DB (all zeros, `previous === 0`) or a DB containing legacy `'จ้อ'` clay, historical `A-`/`B` QC grades, legacy `firing_qc.good_pieces`, or tiles without `pieces_per_sqm`, the API must return `200` with finite numbers (`deltaPct: null` for `0 -> >0`, `0` for `0 -> 0`, never `NaN`/`Infinity`), zero dropped tiles in Stage 5 `closing`, and clean `sqm` fallback. (Pinned in Task 2 & Task 3 tests.)
4. **Permission boundary & PII isolation**: `GET /api/executive/overview` must return `401` when unauthenticated, `403` when logged in without `executive.read`, `200` when granted ONLY `executive.read` (without `employees.read`, `raw_clay.read`, `pressing.read`, `finishing.read`, or `stock.read`), and must never expose employee PII (`social_security_number`, `taxpayer_id`, `phone`). (Pinned in Task 3 tests.)
5. **CSV safety & Excel Thai compatibility**: Exported CSV must start with UTF-8 BOM (`\uFEFF`), escape commas/quotes/newlines properly, and neutralize spreadsheet formula prefixes (`=`, `+`, `-`, `@`) in user-entered labels (supplier names, product names, order references) so Excel opens Thai text cleanly without formula execution. (Pinned in Task 4 tests.)

---

## File Map

- Create: `apps/api/src/executive/time.ts` — 24h Thailand (`+07:00`) preset/custom range resolver, previous-period calculator, `full-day` vs `intraday` detector, input validator.
- Create: `apps/api/src/executive/metrics.ts` — pure TypeScript types and mass-balance calculators for all 6 stages, KPI 4 cards, comparison `deltaPct`, `'จ้อ' -> 'ศิลาแลง'` clay normalizer, drill-downs, alerts, and general stock summary.
- Create: `apps/api/src/executive/store.ts` — parallel (`Promise.all`) PostgreSQL read queries across `raw-clay`, `pressing`, `finishing`, `kiln-workflow`, `tile-catalog/mesh`, and `stock`, feeding `metrics.ts`.
- Create: `apps/api/src/executive/routes.ts` — `executivePermissions` and `handleExecutiveRoute` serving `GET /api/executive/overview`.
- Modify: `apps/api/src/database.ts` — wire `executivePermissions` into `PERMISSIONS` and `grantAdminProductionPermissions`.
- Modify: `apps/api/src/app.ts` — mount `handleExecutiveRoute` for `/executive/*`.
- Modify: `apps/api/tests/color-chart.test.ts:1-85` — include `executivePermissions` in admin permission assertion.
- Create: `apps/api/tests/executive.test.ts` — unit & PostgreSQL integration test suite covering time windows, all 6 stage equations, Builder Check edge cases, legacy data, and auth boundaries.
- Create: `apps/web/src/lib/executive.ts` — web types, 24h range presets & stepping (`prev`/`next`), kg/ton & pieces/sqm & `deltaPct` formatters, and safe UTF-8 BOM CSV builder.
- Modify: `apps/web/src/lib/model.ts` — add `'executive'` to `NavGroupId` and update sidebar collapse helpers safely for existing `localStorage` payloads.
- Modify: `apps/web/tests/model.test.ts` — update `NavGroupId` collapse helper tests to cover `'executive'`.
- Create: `apps/web/tests/executive.test.ts` — unit tests for 24h range math, formatting, CSV export (BOM, escaping, formula neutralization), and static guard checks.
- Create: `apps/web/src/components/executive/time-bar.tsx` — 24h preset switcher, `<` / `>` stepping, `Clock24hField` custom range panel, clay filter chips, and `intraday` notice badge.
- Create: `apps/web/src/components/executive/pipeline-section.tsx` — 6-stage mass-balance pipeline cards/table, milled-clay gap divider, pre-kiln `breezeWaiting`/`repairWaiting` strip, and expandable drill-down drawer with `useDeferredValue` search.
- Create: `apps/web/src/components/executive/insights-section.tsx` — 3 bottleneck/defect/open-order cards, general stock category/low-stock/top-movements summary, and upcoming Finance tab preview panel.
- Create: `apps/web/src/components/executive/panel.tsx` — Executive Overview shell (header with `รุ่นทดลอง` badge + prominent `.exec-export-btn` CSV button, experimental `InlineAlert`, Quantity vs locked Finance tabs, KPI 4 cards, `AbortController` data fetching).
- Modify: `apps/web/src/components/workspace.tsx` — add `executive` view & top nav group `สำหรับผู้บริหาร` (`ภาพรวมผู้บริหาร` with `ทดลอง` pill and SVG icon), gated by `executive.read`.
- Modify: `apps/web/src/app/globals.css` — `.exec-*` styles (Warm Low-Glare Sage Light/Dark tokens, prominent `.exec-export-btn`, responsive `1440px` → `375px`, `tabular-nums`, `prefers-reduced-motion`).
- Modify: `docs/CURRENT.md` — record QA status, backup SHA-256, and verification results after QA deployment.

---

### Task 0: Pre-Flight Backup of `lthai` & Isolated Docker QA Database (`lthai_exec_qa`)

**Files:**
- Outside Git (QA only): `data/backups/executive-qa-<stamp>/lthai.dump`, `data/backups/executive-qa-<stamp>/SHA256SUMS.txt`, `.qa/executive-overview/compose.qa.yaml`, `.qa/executive-overview/.env.qa`

- [ ] **Step 1: Back up live `lthai` database from `lthai-docker` with SHA-256 verification (`docs/docker.md#docker-backup`)**
  - Run `pg_dump -U lthai -d lthai -Fc --no-owner` inside `lthai-docker` `pg`, copy to `data/backups/executive-qa-<stamp>/lthai.dump`, and save SHA-256 to `SHA256SUMS.txt`. Never modify `lthai`.
- [ ] **Step 2: Create isolated Docker QA PostgreSQL container (`lthai-exec-qa`) & restore dump into `lthai_exec_qa`**
  - Define `.qa/executive-overview/compose.qa.yaml` and `.qa/executive-overview/.env.qa` (separate PG port `5496`, DB `lthai_exec_qa`, web port `3196`, isolated network `lthai-exec-qa_default` and volume `lthai-exec-qa_exec_qa_pgdata`).
  - Start `qa-pg`, verify SHA-256 of dump, `pg_restore` into `lthai_exec_qa`, and confirm `SELECT current_database()` returns `lthai_exec_qa` before running any DB-backed API tests in Tasks 1–3.

---

### Task 1: Executive Permission & 24-Hour Time-Range Engine (`+07:00`)

**Files:**
- Create: `apps/api/src/executive/time.ts`
- Create: `apps/api/src/executive/routes.ts` (initial export of `executivePermissions`)
- Modify: `apps/api/src/database.ts`
- Modify: `apps/api/tests/color-chart.test.ts:1-85`
- Test: `apps/api/tests/executive.test.ts`

**Interfaces:**
- Produces:
  - `executivePermissions = { 'executive.read': 'ดูภาพรวมผู้บริหาร (รุ่นทดลอง)' } as const`
  - `ExecutivePreset = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'custom'`
  - `TimeMode = 'full-day' | 'intraday'`
  - `ResolvedTimeRange = { preset: ExecutivePreset; from: string; to: string; fromMs: number; toMs: number; fromDay: string; toDay: string; previousFrom: string; previousTo: string; previousFromMs: number; previousToMs: number; previousFromDay: string; previousToDay: string; timeMode: TimeMode; intradayFallbackStages: ('pressing' | 'glazing')[] }`
  - `resolveExecutiveRange(query: { preset?: unknown; from?: unknown; to?: unknown }, now?: Date): ResolvedTimeRange`

- [ ] **Step 1: Write failing tests in `apps/api/tests/executive.test.ts` for time range resolution and `executive.read` admin grant**
  - Test `resolveExecutiveRange`:
    - `today` at `2026-12-02T15:30:00+07:00` → `from = '2026-12-02T00:00:00+07:00'`, `to = '2026-12-02T23:59:59.999+07:00'`, `previousFrom = '2026-12-01T00:00:00+07:00'`, `timeMode = 'full-day'`, `intradayFallbackStages = []`.
    - `week` (ISO Mon–Sun), `month` (including Feb 28/29 -> March 31 previous month bounds), `quarter` (Q1–Q4 calendar), `year` (Jan 1 – Dec 31).
    - `custom` intraday same-day `2026-12-02T08:00:00+07:00` to `2026-12-02T12:00:59.999+07:00` → `timeMode = 'intraday'`, `intradayFallbackStages = ['pressing', 'glazing']`, `previousFrom = '2026-12-01T08:00:00+07:00'`, `previousTo = '2026-12-01T12:00:59.999+07:00'`.
    - `custom` multi-day `2026-12-01T00:00:00+07:00` to `2026-12-03T23:59:59.999+07:00` → `timeMode = 'full-day'`, previous shifts back by exact 3 days (`2026-11-28` to `2026-11-30`).
    - Reject invalid preset, missing `from`/`to` on `custom`, `from > to`, or non-`+07:00` / malformed timestamps with `ApiError(400)`.
- [ ] **Step 2: Run test to verify it fails**
  - Run: `npm run test --workspace=@lthai/api -- tests/executive.test.ts`
  - Expected: FAIL (module not found).
- [ ] **Step 3: Implement `apps/api/src/executive/time.ts`, export `executivePermissions`, wire `apps/api/src/database.ts`, and update `apps/api/tests/color-chart.test.ts`**
  - Compute all calendar arithmetic explicitly in `+07:00` (never rely on host OS timezone).
  - Detect `full-day` when Bangkok time of `from` is `00:00:00` and Bangkok time of `to` is `23:59` (`23:59:00` or `23:59:59.999`).
  - Include `executivePermissions` in `PERMISSIONS` and `grantAdminProductionPermissions` in `apps/api/src/database.ts`.
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npm run test --workspace=@lthai/api -- tests/executive.test.ts tests/color-chart.test.ts` (against QA DB for `color-chart.test.ts`)
  - Expected: PASS.
- [ ] **Step 5: Commit**
  - `git add apps/api/src/executive/time.ts apps/api/src/executive/routes.ts apps/api/src/database.ts apps/api/tests/executive.test.ts apps/api/tests/color-chart.test.ts && git commit -m "feat(executive): add permission and 24h Thailand time range resolver"`

---

### Task 2: Pure Mass-Balance & Stage Metrics Engine

**Files:**
- Create: `apps/api/src/executive/metrics.ts`
- Test: `apps/api/tests/executive.test.ts`

**Interfaces:**
- Consumes: `ResolvedTimeRange` from `./time.ts`, `Document`/`Merge`/`compareLedgerPosition`/`kg` from `../raw-clay/model.ts`, `Model` from `../kiln-prototype/model.ts`.
- Produces:
  - `ExecutiveClayFilter = 'all' | 'แดง' | 'ขาว' | 'ศิลาแลง' | 'สี'`
  - `normalizeExecutiveClay(value: string | null | undefined): 'แดง' | 'ขาว' | 'ศิลาแลง' | 'สี' | null` (maps `'จ้อ'` / `'LATERITE'` → `'ศิลาแลง'`, `'RED'`/`'ดินแดง'` → `'แดง'`, `'WHITE'`/`'ดินขาว'` → `'ขาว'`, `'COLORED'`/`'ดินสี'` → `'สี'`)
  - `computeDeltaPct(current: number, previous: number): number | null`
  - `ExecutiveOverviewInput` (typed raw rows fetched by `store.ts`)
  - `ExecutiveOverviewResponse` (exact JSON contract from Spec §5.2)
  - `computeExecutiveOverview(input: ExecutiveOverviewInput, range: ResolvedTimeRange, clayFilter: ExecutiveClayFilter, now: Date): ExecutiveOverviewResponse`

- [ ] **Step 1: Write failing unit tests in `apps/api/tests/executive.test.ts` for `computeExecutiveOverview`**
  - Verify exact conservation `opening + received - deducted - transferred === closing` on all 6 stages for a realistic multi-day synthetic dataset covering:
    1. **Raw clay:** receipt, issue to mill, adjustment, supplier merge, exact integer grams (`kg()`), clay filter matching `clay_types.code`.
    2. **Pressing:** `pressing_stock_sources` opening (excluded from `kpis.pressedPieces`!), `pressing_entries`, post-movement `pressing_entry_adjustments (request_id IS NOT NULL)` at `corrected_at` (verifying ZERO double-counting and `closing === liveBalance` when `to = now`), issues to `'color'` and `'kiln'`, and cross-period `pressing_issue_reversals` at `reversed_at`.
    3. **Glazing:** handoff equality `stages.pressing.breakdown.toGlazing === stages.glazing.received` even with cross-period reversals, `pressing_waste + glazing_waste` in `deducted`, kiln loads with `batch_id IS NOT NULL` in `transferred`, and `waitingConfirmPieces` for unconfirmed/pooled issues.
    4. **Kiln:** `startedAt`/`unloadedAt` in-kiln conservation, source breakdown (`fromGlazing`, `fromBreeze`, `fromRepair`), `breezeWaiting` and `repairWaiting` queues visible in breakdown, kiln 1–8 status counts.
    5. **QC:** confirmed `state.qcs` using `q.at` (not `entry.confirmedAt`), `A+` + legacy `A-`/`B`/legacy `firing_qc.good_pieces` folded into `passedGood` with `aPlus` and `otherGrades` separated, `draftPieces` non-deducting, `meshCompleted`/`meshWaiting`, top 5 defect symptoms.
    6. **Finished stock:** `kiln_workflow_allocations (destination='stock')` + legacy `finished_stock_receipts` + `finished_stock_movements` (`opening`/`adjust`/`out`), and `kpis.finishedDelivered = orderAllocated + stockDispatched`.
    7. **Edge cases:** empty input (all zeros, `deltaPct: 0`, `passRatePct: null`), `0 -> >0` (`deltaPct: null`), legacy `'จ้อ'` clay filtered under `'ศิลาแลง'`, missing `pieces_per_sqm` handled cleanly without `NaN`, and `full-day` vs `intraday` filtering on `pressing_entries`/`glazing_batches`.
- [ ] **Step 2: Run test to verify it fails**
  - Run: `npm run test --workspace=@lthai/api -- tests/executive.test.ts`
  - Expected: FAIL (`metrics.ts` not found).
- [ ] **Step 3: Implement `apps/api/src/executive/metrics.ts`**
  - Keep all calculations deterministic and side-effect free; use integer gram arithmetic for raw clay (`Math.round` to 3 decimals on output) and integer pieces for tile stages.
  - Compute both current-period (`[fromMs, toMs]`) and previous-period (`[previousFromMs, previousToMs]`) KPI & stage `received`/`transferred` totals cleanly in a shared helper so comparison deltas never drift from primary formulas.
- [ ] **Step 4: Run test to verify it passes**
  - Run: `npm run test --workspace=@lthai/api -- tests/executive.test.ts`
  - Expected: PASS.
- [ ] **Step 5: Commit**
  - `git add apps/api/src/executive/metrics.ts apps/api/tests/executive.test.ts && git commit -m "feat(executive): implement pure 6-stage mass-balance metrics engine"`

---

### Task 3: Parallel PostgreSQL Read-Model Store & Express Route

**Files:**
- Create: `apps/api/src/executive/store.ts`
- Modify: `apps/api/src/executive/routes.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/executive.test.ts`

**Interfaces:**
- Consumes: `resolveExecutiveRange` (`./time.ts`), `computeExecutiveOverview`, `ExecutiveClayFilter`, `ExecutiveOverviewResponse` (`./metrics.ts`), `readLedger` (`../raw-clay/supplier-ledger.ts`), `SessionRouteAccess` (`../app.ts`).
- Produces:
  - `readExecutiveOverview(db: Db, query: Record<string, unknown>, now?: Date): Promise<ExecutiveOverviewResponse>`
  - `handleExecutiveRoute(req: Request, res: Response, access: SessionRouteAccess): Promise<boolean>` handling `GET /api/executive/overview`

- [ ] **Step 1: Write failing PostgreSQL integration tests in `apps/api/tests/executive.test.ts`**
  - Create an isolated temp schema (matching `color-chart.test.ts` / `stock.test.ts` pattern against QA DB):
    - Auth tests: unauthenticated → `401`; user with `employees.read` only → `403`; user with ONLY `executive.read` (no other module permissions) → `200` with `meta.experimental === true` and zero employee PII (`social_security_number`, `taxpayer_id`, `phone` absent anywhere in serialized JSON).
    - End-to-end DB flow test: seed real rows via existing module APIs/tables (raw clay receipt + issue, pressing order + entry + adjustment + issue + reversal, glazing batch with pressing & glazing waste, kiln load + unload, QC document confirm + order/stock allocation, finished stock out movement, general stock item + movement + low-stock item) and assert `GET /api/executive/overview?preset=today&clay=all` and `?clay=แดง` return exact reconciled mass-balance numbers across all 6 stages, alerts, drill-downs, and general stock.
    - Test `preset=custom` intraday query (`08:00`–`12:00`) returns `timeMode: 'intraday'` and `intradayFallbackStages: ['pressing', 'glazing']`.
- [ ] **Step 2: Run test to verify it fails**
  - Run: `npm run test --workspace=@lthai/api -- tests/executive.test.ts` (against QA DB)
  - Expected: FAIL (`store.ts` / route not mounted).
- [ ] **Step 3: Implement `apps/api/src/executive/store.ts`, complete `apps/api/src/executive/routes.ts`, and mount in `apps/api/src/app.ts`**
  - In `store.ts`: execute independent PostgreSQL queries in parallel via `Promise.all` (raw clay ledger via `readLedger(db)`, clay types/colors, pressing types/orders/sources/entries/adjustments/issues/issue_lines/reversals/reversal_lines, glazing batches, kiln workflow state/debits/allocations + legacy firing tables, tile mesh entries, finished stock receipts & movements, general stock categories/items/movements).
  - Never select `social_security_number`, `taxpayer_id`, or `phone` from `employees`.
  - In `routes.ts`: match `req.method === 'GET' && req.path === '/overview'` (mounted under `/executive` in `app.ts`), call `access.require('executive.read')`, validate `clay` (`'all' | 'แดง' | 'ขาว' | 'ศิลาแลง' | 'สี'`), and return `res.json(result)`.
- [ ] **Step 4: Run API tests & typecheck**
  - Run: `npm run typecheck --workspace=@lthai/api` and `npm run test --workspace=@lthai/api -- tests/executive.test.ts tests/color-chart.test.ts`
  - Expected: 0 errors, all tests PASS.
- [ ] **Step 5: Commit**
  - `git add apps/api/src/executive/store.ts apps/api/src/executive/routes.ts apps/api/src/app.ts apps/api/tests/executive.test.ts && git commit -m "feat(executive): add parallel PostgreSQL read model and /api/executive/overview route"`

---

### Task 4: Web Executive Library, 24h Controls Logic, Safe CSV Exporter & Sidebar Nav Group

**Files:**
- Create: `apps/web/src/lib/executive.ts`
- Modify: `apps/web/src/lib/model.ts`
- Modify: `apps/web/tests/model.test.ts`
- Create: `apps/web/tests/executive.test.ts`

**Interfaces:**
- Produces in `apps/web/src/lib/executive.ts`:
  - Mirror TypeScript interfaces for `ExecutiveOverviewResponse`, `ExecutivePreset`, `ExecutiveClayFilter`, `StageKey`, `StageMetric`
  - `buildPresetRange(preset: Exclude<ExecutivePreset, 'custom'>, anchorDate: string): { from: string; to: string }`
  - `shiftPresetAnchor(preset: Exclude<ExecutivePreset, 'custom'>, anchorDate: string, direction: -1 | 1): string`
  - `buildCustomRange(fromParts: Clock24hParts, toParts: Clock24hParts): { from: string; to: string }`
  - `formatExecutiveDateTime24h(iso: string): string` (strict `timeZone: 'Asia/Bangkok'`, `hourCycle: 'h23'`)
  - `formatKgWithTon(kg: number): { primary: string; secondary: string | null }` (shows ton when `Math.abs(kg) >= 1000`)
  - `formatPiecesAndSqm(pieces: number, sqm: number | null | undefined): { primary: string; secondary: string | null }`
  - `formatDeltaBadge(deltaPct: number | null): { label: string; direction: 'up' | 'down' | 'flat' | 'new' }`
  - `buildExecutiveCsv(data: ExecutiveOverviewResponse): string` (starts with `\uFEFF`, includes experimental notice, range, clay filter, 4 KPIs, 6 stages mass-balance table, waste/defects summary, general stock summary; escapes quotes/commas/newlines and prefixes `'` before leading `=`, `+`, `-`, `@` in text cells)
- Updates in `apps/web/src/lib/model.ts`:
  - `NavGroupId = "executive" | "production" | "master" | "people"`
  - `defaultCollapsedNavGroups`, `readCollapsedNavGroups`, `toggleNavGroup`, `ensureGroupExpanded` default `executive: false` safely when reading older `localStorage` JSON lacking `"executive"`.

- [ ] **Step 1: Write failing unit tests in `apps/web/tests/executive.test.ts` and update `apps/web/tests/model.test.ts`**
  - Test `buildPresetRange` & `shiftPresetAnchor` for `today`, `week` (Mon–Sun), `month` (month-end rollover), `quarter` (Q1–Q4), `year`.
  - Test `formatExecutiveDateTime24h` outputs `00:00`–`23:59` with no `AM`/`PM`.
  - Test `formatKgWithTon` (`999` → no ton; `1250` → `1,250 กก.` + `1.25 ตัน`) and `formatDeltaBadge` (`null` → `'ใหม่'`, `12.5` → `'+12.5%'`, `-4` → `'-4.0%'`, `0` → `'0.0%'`).
  - Test `buildExecutiveCsv`: starts with `\uFEFF`, contains `รุ่นทดลอง` and all 6 Thai stage headers, quotes commas/newlines, neutralizes `=HYPERLINK(...)` / `+SUM(...)` / `@cmd` text cells.
  - Add static guard test scanning `apps/web/src/components/executive/` for forbidden `<input type="datetime-local">`, `<input type="time">`, `window.alert`, `window.confirm`, and `'จ้อ'`.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npm run test --workspace=@lthai/web -- tests/executive.test.ts tests/model.test.ts`
  - Expected: FAIL.
- [ ] **Step 3: Implement `apps/web/src/lib/executive.ts` and update `apps/web/src/lib/model.ts`**
- [ ] **Step 4: Run web tests**
  - Run: `npm run test --workspace=@lthai/web -- tests/executive.test.ts tests/model.test.ts`
  - Expected: PASS.
- [ ] **Step 5: Commit**
  - `git add apps/web/src/lib/executive.ts apps/web/src/lib/model.ts apps/web/tests/executive.test.ts apps/web/tests/model.test.ts && git commit -m "feat(web): add executive time/format/CSV helpers and sidebar nav group"`

---

### Task 5: Executive Overview React Components (`ui-ux-pro-max` + `vercel-react-best-practices`)

**Files:**
- Create: `apps/web/src/components/executive/time-bar.tsx`
- Create: `apps/web/src/components/executive/pipeline-section.tsx`
- Create: `apps/web/src/components/executive/insights-section.tsx`
- Create: `apps/web/src/components/executive/panel.tsx`
- Test: `apps/web/tests/executive.test.ts`

**Interfaces:**
- Consumes: `Api` (`../../lib/types`), `Clock24hField` (`../clock-24h`), `InlineAlert` (`../alert/inline-alert`), `useAlert` (`../alert/provider`), helpers from `../../lib/executive`.
- Produces:
  - `default export ExecutivePanel({ api }: { api: Api })`

- [ ] **Step 1: Add SSR/static-markup component tests in `apps/web/tests/executive.test.ts`**
  - Render `TimeBar`, `PipelineSection`, and `InsightsSection` via `renderToStaticMarkup` (using the same SWC TSX loader pattern from `alert-components.test.ts`) to assert:
    - All 6 stages render with mass-balance column headers (`ยกมา`, `+ได้มา`, `−เสีย/ปรับ`, `−ส่งต่อ`, `=คงเหลือ`), milled-clay gap note (`ดินโม่แล้ว`), and `breezeWaiting`/`repairWaiting` strip on Stage 4.
    - `intraday` mode renders the explicit 24h fallback notice for pressing & glazing.
    - Future Finance placeholder renders locked status without money inputs.
    - Static guard passes on all files under `apps/web/src/components/executive/`.
- [ ] **Step 2: Run test to verify failure**
  - Run: `npm run test --workspace=@lthai/web -- tests/executive.test.ts`
  - Expected: FAIL (components not found).
- [ ] **Step 3: Implement the 4 focused Executive components**
  - `time-bar.tsx`: 5 quick preset pills (`วันนี้`, `สัปดาห์นี้`, `เดือนนี้`, `ไตรมาสนี้`, `ปีนี้`) + `กำหนดเอง`, `< ช่วงก่อนหน้า` / `ช่วงถัดไป >` buttons, active range + comparison range readout (strict 24h), `Clock24hField` pair when `custom` is active with `ใช้ช่วงเวลานี้` submit button, clay filter chips (`ทั้งหมด`, `แดง`, `ขาว`, `ศิลาแลง`, `สี`), and inline intraday note when `timeMode === 'intraday'`.
  - `pipeline-section.tsx`: 6-stage structured rows/cards with semantic value styling (`+ได้มา`, `−เสีย/ปรับ`, `−ส่งต่อ`, `=คงเหลือ`, plus `ค้างปัจจุบัน` when viewing historical range), milled-clay gap callout between Stage 1 and Stage 2, pre-kiln `breezeWaiting`/`repairWaiting` summary pill on Stage 4, and accessible expandable drill-down (`aria-expanded`, inline SVG chevron, `useDeferredValue` quick search box filtering rows without blocking typing).
  - `insights-section.tsx`: 3 bottleneck cards (`สัดส่วนของเสียแต่ละขั้น`, `5 อาการเสีย QC พบบ่อย`, `ออเดอร์ค้างส่ง & รอติดตาข่าย`), general stock summary block (categories table + out/low stock alert badges + top movements), and `FinanceRoadmapCard` (shown when clicking the locked `การเงินและต้นทุน` tab).
  - `panel.tsx`: Page header with `<h1>ภาพรวมผู้บริหาร</h1>`, prominent `รุ่นทดลอง` badge, **prominent `.exec-export-btn` CSV button** (`ส่งออก CSV สรุปช่วงนี้` with inline SVG download icon + toast confirmation via `useAlert().toast`), experimental `InlineAlert` (`tone="info"`), tab strip (`ภาพรวมปริมาณ` | `การเงินและต้นทุน · ระยะถัดไป`), KPI 4 cards with delta badges (SVG arrow + % + label), `AbortController`-guarded single fetch to `/executive/overview?...`, and clean loading/error retry states.
- [ ] **Step 4: Run web tests & typecheck**
  - Run: `npm run typecheck --workspace=@lthai/web` and `npm run test --workspace=@lthai/web -- tests/executive.test.ts tests/alert-components.test.ts`
  - Expected: PASS.
- [ ] **Step 5: Commit**
  - `git add apps/web/src/components/executive apps/web/tests/executive.test.ts && git commit -m "feat(web): implement Executive Overview UI components"`

---

### Task 6: Workspace Navigation Integration & `ui-ux-pro-max` / `MASTER.md` Styles

**Files:**
- Modify: `apps/web/src/components/workspace.tsx`
- Modify: `apps/web/src/app/globals.css`
- Test: `apps/web/tests/alert-components.test.ts`, `apps/web/tests/executive.test.ts`

**Interfaces:**
- Integrates `ExecutivePanel` into `Workspace` when `view === "executive"` and `user.permissions.includes("executive.read")`.

- [ ] **Step 1: Wire `executive` view into `apps/web/src/components/workspace.tsx`**
  - Add `"executive"` to `WorkspaceView` and `workspaceViews` (placed first so users who have `executive.read` can open it directly, while preserving existing default view logic).
  - Add top nav group `{ id: "executive", title: "สำหรับผู้บริหาร", views: ["executive"] }` with inline SVG dashboard icon (`aria-hidden="true"`) and compact `ทดลอง` pill beside `ภาพรวมผู้บริหาร`.
  - Render `<ExecutivePanel api={api} />` when `view === "executive"`.
- [ ] **Step 2: Add `.exec-*` styles to `apps/web/src/app/globals.css`**
  - Add `--nav-group-executive` token (Light `#3F4D7A` / Dark `#A6B8F0` — verify WCAG AA ≥ 4.5:1 on `--surface-sidebar`).
  - Style `.exec-export-btn` prominently (`min-height: 44px`, `padding: 10px 20px`, `font-size: 15px`, `font-weight: 700`, `gap: 8px`, subtle shadow, crisp hover/active/focus-visible states without layout shift).
  - Style `.exec-beta-badge`, `.exec-time-bar`, `.exec-kpi-grid` (4-col → 2-col → 1-col), `.exec-pipeline`, `.exec-stage-row`, `.exec-gap-divider`, `.exec-drilldown`, `.exec-insights-grid` (3-col → 1-col), and `.exec-finance-preview` using only `MASTER.md` semantic tokens for full Light/Dark parity, `tabular-nums`, `>= 13.5px` minimum text, responsive `1440px`/`1280px`/`768px`/`375px` (zero horizontal overflow), and `prefers-reduced-motion: reduce`.
  - Do NOT touch `apps/web/src/components/qc-documents/print.css`.
- [ ] **Step 3: Run full typecheck, web tests, and production build**
  - Run: `npm run check && npm run test --workspace=@lthai/web && npm run build`
  - Expected: 0 TypeScript errors, all web tests PASS, API + Web build PASS.
- [ ] **Step 4: Commit**
  - `git add apps/web/src/components/workspace.tsx apps/web/src/app/globals.css && git commit -m "feat(web): wire Executive Overview sidebar nav and Warm Low-Glare styles"`

---

### Task 7: Full Docker QA Stack (`qa-api`/`qa-web`), Verification, Live Browser Audit & `docs/CURRENT.md`

**Files:**
- Outside Git (QA only): `.qa/executive-overview/compose.qa.yaml`, `.qa/executive-overview/.env.qa`, `.qa/executive-overview/qa-account.txt`
- Modify: `docs/CURRENT.md`

- [ ] **Step 1: Build & start `qa-api` and `qa-web` in `lthai-exec-qa` (`http://127.0.0.1:3196`)**
  - Build and launch `qa-api` (pointing at `qa-pg` / `lthai_exec_qa`) and `qa-web` (`127.0.0.1:3196`), confirm all 3 QA containers healthy (`qa-pg`, `qa-api`, `qa-web`).
  - Create a temporary QA account (saved outside Git in `.qa/executive-overview/qa-account.txt`) and seed realistic sample records across all 6 stages + general stock inside `lthai_exec_qa` so every preset, intraday window, drill-down, bottleneck alert, and CSV export can be tested live.
- [ ] **Step 2: Run full automated verification against QA DB**
  - Run:
    - `npm run check`
    - `npm run test --workspace=@lthai/api` (pointed strictly at `lthai_exec_qa` on port `5496`)
    - `npm run test --workspace=@lthai/web`
    - `npm run test:legacy`
    - `npm run build`
  - Verify `lthai` in `lthai-docker` is untouched (exact same row counts and no QA account/data).
- [ ] **Step 3: Live browser audit on `http://127.0.0.1:3196`**
  - Verify via browser subagent: login, sidebar `สำหรับผู้บริหาร → ภาพรวมผู้บริหาร [ทดลอง]`, experimental `InlineAlert` & badge, 4 KPI cards, 6-stage mass-balance pipeline + milled-clay gap note, all presets (`วันนี้`, `สัปดาห์นี้`, `เดือนนี้`, `ไตรมาสนี้`, `ปีนี้`), custom 24h `Clock24hField` intraday range (`08:00–17:00` + intraday fallback notice), clay filter (`แดง`/`ขาว`/`ศิลาแลง`/`สี`), stage drill-down + search, bottlenecks & general stock summary, locked Finance tab, prominent `.exec-export-btn` CSV download, Light & Dark Mode contrast, Desktop `1440×900` & Mobile `375×812` (zero horizontal overflow), and **0 console errors / 0 page errors / 0 failed network requests**.
- [ ] **Step 4: Update `docs/CURRENT.md` and commit**
  - Record backup path & SHA-256, QA URL (`http://127.0.0.1:3196`), QA account location (outside Git), automated test counts, and browser verification summary.
  - Commit docs update on `new_feature` and present QA environment for user review/acceptance (never merge to `main` until user explicitly approves).
