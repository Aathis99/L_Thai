# Kiln Redesign & QC Linkage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the LThai `งานเตา` module into a 4-tab live-status + 7-day rail-booking workflow backed by kilns 1–8 (`30 ตร.ม./ราง`, 2 rails, kilns 5 & 7 disabled by default), color-chart temperature & `O`/`R` warnings, and a post-firing unload summary form with 0–3 WebP photos linked directly into a unified 3-tab `ตรวจสอบคุณภาพ(QC)` workspace.

**Architecture:** Extend the existing `kiln_workflow_state` JSONB model + `kiln_workflow_events` optimistic-concurrency ledger (Approach A), add a dedicated `kiln_round_images` PostgreSQL table for compressed WebP photos (0–3 per round), join `color_chart_entries` and `color_reference_temperatures` inside `catalog()`, replace the `งานเตา` UI with modular React components (`apps/web/src/components/kiln/*` + `apps/web/src/lib/kiln.ts`) following `vercel-react-best-practices`, and fold `จัดสรรออเดอร์ / รับสต็อก` and `ซ่อม / เผาซ้ำ` natively into `QcDocumentsPage`.

**Tech Stack:** TypeScript, Express 5, PostgreSQL (`pg`), Sharp (`0.35.5`, WebP compression), Next.js 16, React 19, Node built-in test runner (`tsx --test` / `node --test`).

**Spec:** [docs/superpowers/specs/2026-12-01-kiln-redesign-design.md](../specs/2026-12-01-kiln-redesign-design.md)

## Global Constraints

- Develop strictly on branch `new_feature`; never modify `main` or production `lthai-docker` database `lthai`.
- All DB tests and QA runs target a freshly restored isolated QA database (`lthai_kiln_redesign_qa`); verify `current_database()` before writing.
- 4 distinct kiln status colors (never colliding): Green = `available` (ว่างพร้อมใช้งาน), Gray = `firing` (กำลังเข้าเตาเผา), Yellow = `paused` (หยุดเตา/เช็กการเปลี่ยนแปลง), Red = `disabled` (ปิดเตาไม่ใช้งาน — moved to bottom of Overview, hidden from Planner).
- Kilns 1–8, 2 rails each, default capacity `30 ตร.ม.` per rail; default active = `1, 2, 3, 4, 6, 8`, disabled = `5, 7`.
- Non-blocking warnings only for `> capacitySqm` and for mixed color reference temperature or `O`/`R` atmosphere on the same rail; remove thermal-range blocking on live items.
- Post-firing summary photos: 0–3 optional images (JPEG/PNG/WebP ≤ 8 MiB input, compressed to WebP ≤ 1 MiB in `kiln_round_images`, never stored as base64 in JSONB state or audit events).
- Preserve QC outcomes `A+`, `waste`, `underfired`, `touchup` and `A+`-only allocation/stock policy; unconditionally include `'A+'` in order `accepted` and `stockGrades`; preserve A4 print layout in `apps/web/src/components/qc-documents/print.css`.
- Follow LThai Warm Low-Glare Sage (`design-system/lthai/MASTER.md`), System-Wide Alert (zero `window.alert`/`window.confirm`), and `vercel-react-best-practices` (no barrel files, O(1) `Map` lookups, derived render state, lazy-loaded images).

## Review Focus

1. **Multi-day plans on the same rail must not trigger false over-capacity or mismatch warnings on Overview:** `selectOverviewRailItems()` must isolate `reserved` items, else `date <= today` plans, else earliest future preview — never sum all future dates together. (Pinned in Task 4.)
2. **Disabling a kiln with uncancelled future plans would orphan plans once the kiln is hidden from the Planner:** `kiln-config` must reject `active: false` when active rounds, reserved items, OR uncancelled plans with remaining pieces exist. (Pinned in Task 2.)
3. **Retrying `unload-summary` with the same `request_id` after storing images must remain idempotent and never bloat `kiln_workflow_events` with base64:** Strip raw base64 to `{ contentType, size, sha256 }` before event comparison/storage and reuse `request_id` replay cleanly. (Pinned in Task 3.)
4. **Partial-ready plans or mixed reserved + planned items on direct `start` (`เข้าเตา`):** `start` with `planLoads` must atomically combine existing `reserved` items on that rail with selected `{ planId, pieces }`, rejecting if pieces exceed plan remainder or real available stock without mutating state. (Pinned in Task 2 & Task 3.)
5. **Existing production rows with empty `stockGrades` or missing `kiln_order_grade_policies` must never block `A+` allocation once the `policy` UI is removed:** `catalog()` and `normalizeKilnState()` must unconditionally include `'A+'`. (Pinned in Task 2 & Task 3.)

---

## File Structure

- **Backend Modify:**
  - `apps/api/src/kiln-prototype/model.ts` — Extended `Kiln`, `Item`, `Round`, `UnloadSummary`, `normalizeKilnState()`, commands `kiln-config`, `kiln-pause`, `kiln-resume`, `unload-summary`, direct `start` with `planLoads`, `plan-edit` kiln/rail guard, non-blocking thermal rules for live items.
  - `apps/api/src/kiln-workflow/schema.ts` — Add `kiln_round_images` table + index.
  - `apps/api/src/kiln-workflow/store.ts` — Join `color_chart_entries` + `color_reference_temperatures` in `catalog()`, unconditional `'A+'`, `normalizeKilnState()`, WebP image encoding & `kiln_round_images` insertion on `unload-summary`, base64 redaction in `kiln_workflow_events`, `readRoundImage()`.
  - `apps/api/src/kiln-workflow/routes.ts` — Add `GET /api/kiln/images/:id`, wire permissions for `kiln-config` (`finishing.temperature`), `kiln-pause`/`kiln-resume`/`unload-summary`/`plan-edit` (`finishing.fire`).
  - `apps/api/src/app.ts` — Allow `34mb` JSON body on `POST /api/kiln/action` (matching `/api/raw-clay/action`).
  - `apps/api/src/qc-documents/types.ts` & `apps/api/src/qc-documents/model.ts` — Attach `unloadSummary` + `startedAt` + `unloadedAt` on `QcCandidate` and `QcReport`.
- **Backend Tests:**
  - Create: `apps/api/tests/kiln-redesign.test.ts`
  - Modify: `apps/api/tests/kiln-workflow.test.ts` (update empty `stockGrades` assertion to expect `['A+']`)
- **Frontend Create:**
  - `apps/web/src/lib/kiln.ts` — Pure helpers (4 kiln statuses, rail capacity & temp/`O`/`R` warnings, Overview item selection, 7-day grid dates, image file validation & base64 conversion).
  - `apps/web/src/components/kiln/panel.tsx` — 4-tab `งานเตา` shell + KPI strip + optimistic concurrency refresh.
  - `apps/web/src/components/kiln/overview.tsx` — Live 4-color board (active kilns 1,2,3,4,6,8 + bottom disabled kilns 5,7) + pause/resume modal + start firing modal (`planLoads`).
  - `apps/web/src/components/kiln/planner.tsx` — 7-day rail booking grid + ready-to-fire queue + cell booking/edit/reserve/move modal.
  - `apps/web/src/components/kiln/unload-dialog.tsx` — Confirm unload + summary form (`ดี/พอใช้/มีปัญหา`, `ตรงชาร์ตสี/สีเพี้ยนเล็กน้อย/สีเพี้ยนมาก`, note, 0–3 images).
  - `apps/web/src/components/kiln/history.tsx` — Completed rounds with lazy-loaded photos + Lightbox + composite `correct` dialog + audit log.
  - `apps/web/src/components/kiln/settings.tsx` — Kilns 1–8 active toggle & `capacitySqm` editor.
  - `apps/web/src/components/kiln/summary-card.tsx` — Shared post-firing summary + 0–3 photo strip + Lightbox reused in `History` and `QC`.
  - `apps/web/src/components/qc-documents/allocations-tab.tsx` — `จัดสรรออเดอร์ / รับสต็อก` tab (with `แก้ยอดจัดสรร`).
  - `apps/web/src/components/qc-documents/repair-tab.tsx` — `ซ่อม / เผาซ้ำ` tab (with `แก้ยอดซ่อมพร้อม` + link to `งานเตา → วางแผน`).
- **Frontend Modify:**
  - `apps/web/src/components/kiln-prototype/types.ts` — Update `operationNames` & types.
  - `apps/web/src/components/kiln-prototype/area.tsx` — Route `firing` → `KilnPanel`, `qc` → `QcDocumentsPage` (remove jump-back hack); pass `openPlanner` callback.
  - `apps/web/src/components/workspace.tsx` — Pass `openFiringPlanner` to `KilnArea` so QC `ซ่อม/เผาซ้ำ` can jump straight to `งานเตา → วางแผน`.
  - `apps/web/src/components/qc-documents/page.tsx` — Add 3 tabs (`ใบตรวจสอบคุณภาพ`, `จัดสรรออเดอร์ / รับสต็อก`, `ซ่อม / เผาซ้ำ`) and render `SummaryCard` on candidates & open document.
  - `apps/web/src/app/globals.css` — Low-Glare Sage styles for 4-color kiln board, 7-day booking table, photo thumbnails, Lightbox, and QC tabs (never touching `print.css`).
- **Frontend Tests:**
  - Create: `apps/web/tests/kiln.test.ts`

---

### Task 1: Back Up Production `lthai` & Restore Isolated QA Database

**Files:**
- External (outside Git): `data/backups/kiln-redesign-qa-<stamp>/lthai.dump`, `SHA256SUMS.txt`

- [ ] **Step 1: Take fresh backup of `lthai` from `lthai-docker`**
  Follow `docs/docker.md#docker-backup` (`pg_dump -Fc --no-owner`, compute SHA-256).
- [ ] **Step 2: Verify SHA-256 and restore into `lthai_kiln_redesign_qa`**
  Create database `lthai_kiln_redesign_qa` inside `lthai-docker-pg-1`, restore dump with `--no-owner --single-transaction`, verify `current_database() = 'lthai_kiln_redesign_qa'` and row counts (`color_chart_entries = 90`, `employees = 37`).
- [ ] **Step 3: Verify `lthai` is untouched and save docs/plan commit on `new_feature`**
  Commit `GLOSSARY.md`, `docs/adr/0012-...`, design spec, and this plan on `new_feature`.

---

### Task 2: Backend Kiln Model & Database Schema (TDD)

**Files:**
- Modify: `apps/api/src/kiln-prototype/model.ts`
- Modify: `apps/api/src/kiln-workflow/schema.ts`
- Create: `apps/api/tests/kiln-redesign.test.ts`

**Interfaces:**
- Produces:
  - `Kiln` (`id`, `name`, `capacitySqm`, `rails`, `active`, `paused?`)
  - `UnloadSummary` (`overall: 'good'|'fair'|'issue'`, `colorResult: 'match'|'slight'|'mismatch'`, `note`, `imageIds: number[]`, `recordedAt`, `recordedBy`)
  - `normalizeKilnState(state: Model): Model` (ensures kilns 1–8 with 30 ตร.ม. / 2 rails / 5 & 7 disabled when legacy 7-kiln shape, and ensures `'A+'` in `stockGrades`)
  - `transition(input, command, ctx?: { actor?: string; now?: string; imageIds?: number[] })` supporting `kiln-config`, `kiln-pause`, `kiln-resume`, `unload-summary`, direct `start` with `planLoads`, `plan-edit` kiln/rail guard, and live non-blocking thermal rules.
  - `kiln_round_images` table in `migrateKilnWorkflow(db)`.

- [ ] **Step 1: Write failing unit tests in `apps/api/tests/kiln-redesign.test.ts`**
  Cover:
  - `normalizeKilnState` upgrades legacy 7-kiln list `[1..6, 8]` into 1–8 (`capacitySqm: 30`, `rails: 2`, kilns 5 & 7 `active: false`, `'A+'` in `stockGrades`) while preserving already-configured kilns.
  - `kiln-config` toggles active/disabled and updates `capacitySqm`; rejects disabling a kiln with active round, reserved items, or uncancelled remaining plans; rejects `capacitySqm <= 0`.
  - `kiln-pause` / `kiln-resume` sets and clears `paused` (allowed from available or firing; blocks `start` and `unload-summary` while paused; allows `plan`, `plan-edit`, `reserve`, `move`, `cancel` while paused).
  - `plan` rejects disabled kiln, accepts omitted `temperature` (defaults to `0`/reference), `plan-edit` allows changing `kilnId`/`rail` when unreserved and rejects changing `kilnId`/`rail` once any reservation exists.
  - Live `start` (`synthetic: false`) works without `rail-ready` and without thermal ranges, combines existing `reserved` items + `planLoads: [{ planId, pieces }]`, rejects over-plan or over-ready quantities atomically.
  - `unload-summary` sets `stoppedAt = withdrawnAt = unloadedAt = at`, saves `unloadSummary` (`overall`, `colorResult`, `note`, `imageIds`), rejects `at < startedAt`, invalid `overall`/`colorResult`, paused kiln, or `> 3` images.
- [ ] **Step 2: Run tests to verify RED**
  Run: `npx tsx --test apps/api/tests/kiln-redesign.test.ts` → Expected: FAIL.
- [ ] **Step 3: Implement model updates in `apps/api/src/kiln-prototype/model.ts` and `kiln_round_images` in `apps/api/src/kiln-workflow/schema.ts`**
  Keep `kiln-prototype.test.ts` green (legacy range veto applies only when `item.synthetic === true`).
- [ ] **Step 4: Verify GREEN**
  Run: `npx tsx --test apps/api/tests/kiln-redesign.test.ts apps/api/tests/kiln-prototype.test.ts` → Expected: PASS.
- [ ] **Step 5: Commit**

---

### Task 3: Backend Store, Color Chart Linkage, WebP Image Storage, Routes & QC Metadata (TDD)

**Files:**
- Modify: `apps/api/src/kiln-workflow/store.ts`
- Modify: `apps/api/src/kiln-workflow/routes.ts`
- Modify: `apps/api/src/app.ts`
- Modify: `apps/api/src/qc-documents/types.ts`
- Modify: `apps/api/src/qc-documents/model.ts`
- Modify: `apps/api/tests/kiln-redesign.test.ts`
- Modify: `apps/api/tests/kiln-workflow.test.ts`

**Interfaces:**
- Consumes: `normalizeKilnState`, `transition`, `encodeImage` (`apps/api/src/raw-clay/images.ts`).
- Produces:
  - `Item.colorTempMin`, `Item.colorTempMax`, `Item.atmosphere` populated from `color_chart_entries` + `color_reference_temperatures` in `catalog()`.
  - Unconditional `'A+'` in `Item.accepted` (for customer orders) and `state.stockGrades`.
  - `POST /api/kiln/action` (`34mb` JSON limit) handling `unload-summary` with `images?: { data: string; contentType: string }[]` (0–3), storing WebP in `kiln_round_images`, stripping base64 to `{ contentType, size, sha256 }` in `kiln_workflow_events`.
  - `GET /api/kiln/images/:id` (`finishing.read`) serving `image/webp`.
  - `QcCandidate.unloadSummary`, `QcCandidate.startedAt`, `QcCandidate.unloadedAt`, and `QcReport.unloadSummary`.

- [ ] **Step 1: Add failing DB + HTTP integration tests in `apps/api/tests/kiln-redesign.test.ts`**
  Using isolated schema in `lthai_kiln_redesign_qa`:
  - `catalog()` returns `colorTempMin`, `colorTempMax`, `atmosphere` from color chart and includes `'A+'` unconditionally in `accepted` and `stockGrades`.
  - End-to-end live flow without `settings`/`policy`/`rail-ready`: `plan` → direct `start` with `planLoads` → `kiln-pause` → `kiln-resume` → `unload-summary` with 2 WebP-encoded PNG/JPEG images → `GET /api/kiln/images/:id` returns 200 `image/webp` (401 without session) → event log contains NO raw base64 → `request_id` replay returns `replayed: true` without duplicating images → `qcCandidates` and opened `qcReports` expose `unloadSummary` and `imageIds` → QC confirm + `A+` allocate works seamlessly.
  - Rejects `unload-summary` with 4 images or invalid image payload cleanly without mutating state.
  - Permission checks: `kiln-config` requires `finishing.temperature` (403 for `finishing.fire`-only), `plan-edit`/`kiln-pause`/`kiln-resume`/`unload-summary` require `finishing.fire`.
- [ ] **Step 2: Run integration tests against `lthai_kiln_redesign_qa` to verify RED**
- [ ] **Step 3: Implement store, routes, `app.ts` body limit, and `qc-documents` metadata**
- [ ] **Step 4: Run full API test suite + typecheck against `lthai_kiln_redesign_qa`**
  Run: `npm run typecheck --workspace=@lthai/api` and `npm run test --workspace=@lthai/api` → Expected: 0 errors, all tests pass (update `kiln-workflow.test.ts` line 58 for `stockGrades: ['A+']`).
- [ ] **Step 5: Commit**

---

### Task 4: Frontend Pure Kiln Helpers & Unit Tests (TDD)

**Files:**
- Create: `apps/web/src/lib/kiln.ts`
- Modify: `apps/web/src/components/kiln-prototype/types.ts`
- Create: `apps/web/tests/kiln.test.ts`

**Interfaces:**
- Produces:
  - `getKilnStatus(kiln, rounds): 'available' | 'firing' | 'paused' | 'disabled'`
  - `partitionKilns(kilns)` → `{ active: Kiln[]; disabled: Kiln[] }` (sorted by `id`)
  - `analyzeRailItems(entries, capacitySqm)` → `{ totalPieces, totalSqm, overCapacity, missingRate, tempLabels, atmospheres, tempMismatch, atmosphereMismatch, warnings: string[] }`
  - `selectOverviewRailItems(state, sourceMap, kilnId, rail, today)` → `{ mode: 'firing' | 'reserved' | 'today-plans' | 'future-preview' | 'empty'; dateLabel?: string; entries: RailDisplayEntry[]; upcomingPlanCount: number }`
  - `buildWeekDays(startIso: string, count?: number)` → 7-day columns in `Asia/Bangkok`
  - `validateUploadImages(files: File[], existingCount: number)` → rejects > 3 total, non-JPEG/PNG/WebP, or > 8 MiB
  - Label maps for `UnloadOverall`, `UnloadColorResult`, and kiln statuses.

- [ ] **Step 1: Write failing tests in `apps/web/tests/kiln.test.ts`**
  Test every helper including Review Focus #1 (multi-day plans on the same rail never sum together on Overview), > 30 ตร.ม. warning, mixed temp and `O`/`R` mismatch warnings, missing rate warning, 4-status priority (`disabled` > `paused` > `firing` > `available`), and image validation (max 3).
- [ ] **Step 2: Run `node --test apps/web/tests/kiln.test.ts` → verify RED**
- [ ] **Step 3: Implement `apps/web/src/lib/kiln.ts` and update `apps/web/src/components/kiln-prototype/types.ts`**
- [ ] **Step 4: Run `node --test apps/web/tests/kiln.test.ts` → verify GREEN**
- [ ] **Step 5: Commit**

---

### Task 5: Frontend `งานเตา` 4-Tab UI Components & Styles (`vercel-react-best-practices`)

**Files:**
- Create: `apps/web/src/components/kiln/summary-card.tsx`
- Create: `apps/web/src/components/kiln/unload-dialog.tsx`
- Create: `apps/web/src/components/kiln/overview.tsx`
- Create: `apps/web/src/components/kiln/planner.tsx`
- Create: `apps/web/src/components/kiln/history.tsx`
- Create: `apps/web/src/components/kiln/settings.tsx`
- Create: `apps/web/src/components/kiln/panel.tsx`
- Modify: `apps/web/src/app/globals.css`

**Interfaces:**
- Consumes: `apps/web/src/lib/kiln.ts`, `useAlert`, `InlineAlert`, `Modal`, `FormDialog`, `FireTimeInput`.
- Produces:
  - `KilnPanel({ api, user, initialTab, openQc })` — 4 tabs (`ภาพรวม`, `วางแผน`, `ประวัติ`, `ตั้งค่า`)
  - `UnloadSummaryCard({ summary, roundId, startedAt, unloadedAt, compact? })` — reused in `History` and `QC`.

- [ ] **Step 1: Build shared `summary-card.tsx` (post-firing result badges + lazy-loaded 0–3 photo thumbnails + on-demand Lightbox Modal) and `unload-dialog.tsx` (time, overall, colorResult, note, 0–3 image picker with preview & cleanup)**
- [ ] **Step 2: Build `overview.tsx` (live 4-color kiln board, rail 1 & 2 capacity/temp/`O`/`R` bars, pause/resume dialog, direct `start` modal with `planLoads`, and bottom Red disabled kilns section)**
- [ ] **Step 3: Build `planner.tsx` (7-day rail booking grid with sticky left rail column, Prev/Today/Next week navigation, ready-to-fire queue strip, and cell booking/edit/reserve/move/cancel/start modal)**
- [ ] **Step 4: Build `history.tsx` (completed rounds with `UnloadSummaryCard` + composite `correct` dialog + audit history) and `settings.tsx` (kilns 1–8 active toggle + `capacitySqm` form)**
- [ ] **Step 5: Build `panel.tsx` (KPI strip + 4 tabs + optimistic concurrency refresh) and add Warm Low-Glare Sage CSS rules in `apps/web/src/app/globals.css`**
- [ ] **Step 6: Verify `npm run typecheck --workspace=@lthai/web` and `npm run test --workspace=@lthai/web` pass**
- [ ] **Step 7: Commit**

---

### Task 6: Unify `ตรวจสอบคุณภาพ(QC)` 3-Tab Workspace & Wire `KilnArea`

**Files:**
- Create: `apps/web/src/components/qc-documents/allocations-tab.tsx`
- Create: `apps/web/src/components/qc-documents/repair-tab.tsx`
- Modify: `apps/web/src/components/qc-documents/page.tsx`
- Modify: `apps/web/src/components/kiln-prototype/area.tsx`
- Modify: `apps/web/src/components/workspace.tsx`
- Modify: `apps/web/tests/kiln.test.ts` (add static guard assertions for 4 kiln tabs & zero `window.alert`/`window.confirm`)

**Interfaces:**
- Consumes: `UnloadSummaryCard`, `KilnPanel`, `/kiln/state`, `/kiln/action`.
- Produces:
  - `QcDocumentsPage` with 3 tabs (`ใบตรวจสอบคุณภาพ (LT-PD-S-01)`, `จัดสรรออเดอร์ / รับสต็อก`, `ซ่อม / เผาซ้ำ`), showing `UnloadSummaryCard` on ready-for-QC candidates and open QC documents, keeping `print.css` untouched, and providing `openFiringPlanner` jump from `ซ่อม / เผาซ้ำ`.

- [ ] **Step 1: Build `allocations-tab.tsx` (allocate A+ to order/stock + `แก้ยอดจัดสรร` for `finishing.correct`) and `repair-tab.tsx` (confirm `repair-ready` + `แก้ยอดซ่อมพร้อม` + button to jump to `งานเตา → วางแผน`)**
- [ ] **Step 2: Update `apps/web/src/components/qc-documents/page.tsx` to host the 3 tabs and render `UnloadSummaryCard` on candidates & document detail**
- [ ] **Step 3: Wire `area.tsx` and `workspace.tsx` cleanly (remove `openOperations` jump-back to `KilnPrototype`)**
- [ ] **Step 4: Run `npm run typecheck --workspace=@lthai/web`, `npm run test --workspace=@lthai/web`, and `npm run build`**
- [ ] **Step 5: Commit**

---

### Task 7: Full Verification, Isolated QA Server & Live Browser Testing

**Files:**
- Modify: `docs/CURRENT.md` (record QA status, backup SHA-256, test counts, and QA URL)

- [ ] **Step 1: Run complete automated verification suite**
  - `npm run check` (both API & Web typecheck: 0 errors)
  - `npm run test --workspace=@lthai/api` (against `lthai_kiln_redesign_qa`: 0 failures)
  - `npm run test --workspace=@lthai/web` (0 failures)
  - `npm run test:legacy` (0 failures)
  - `npm run build` (both API & Web: exit 0)
- [ ] **Step 2: Launch isolated QA API + Web server pointed ONLY at `lthai_kiln_redesign_qa` (e.g. Web `3198`, API `4198`) and create temporary QA account outside Git**
  Confirm `current_database() = 'lthai_kiln_redesign_qa'` and `lthai` on `3001` is completely untouched.
- [ ] **Step 3: Live browser verification using `browser` subagent**
  Verify end-to-end on `http://127.0.0.1:3198`:
  - `งานเตา` 4 tabs: `ภาพรวม` (kilns 1,2,3,4,6,8 active + 5,7 red at bottom), `วางแผน` (7-day grid, book cell, >30 ตร.ม. & temp/`O`/`R` warnings), pause/resume yellow status, start firing (gray), unload-summary with photo upload, `ประวัติ` with photo Lightbox, `ตั้งค่า` toggle kiln / capacity.
  - `ตรวจสอบคุณภาพ(QC)` 3 tabs: candidate shows post-firing summary & photos, open QC doc, confirm A+, allocate tab, repair tab.
  - Light/Dark Mode, Desktop `1440×900` & `1280×800`, Mobile `375px`, 0 console/page errors.
- [ ] **Step 4: Update `docs/CURRENT.md` and commit QA progress on `new_feature`**
  Keep QA server + `lthai_kiln_redesign_qa` running for user inspection, leave `lthai-docker` (`3001`) untouched until user explicitly approves merge & deploy.
