# System-Wide Alert Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace all fragmented alerts (`window.alert`, `window.confirm`, legacy `#toast`, and per-module banners) across LThai web with a single, zero-dependency, 3-tier / 4-tone native Alert System (`Toast`, `InlineAlert`, `ConfirmDialog`).

**Architecture:** A pure TypeScript alert store (`apps/web/src/lib/alerts.ts`) drives `<AlertProvider>` mounted at the app root. Toasts render in an HTML Popover API Top Layer (`popover="manual"`) so they float crisp and interactive above native `<dialog>.showModal()` forms without external UI libraries. Shared `<InlineAlert>` and `<ConfirmDialog>` components reuse `theme.css` Warm Sage Light/Dark tokens plus new `--info-*` tokens.

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind CSS v4 + CSS custom properties (`theme.css`, `alerts.css`), Node built-in test runner (`node --test`).

**Spec:** [docs/superpowers/specs/2026-11-27-system-alert-design.md](../specs/2026-11-27-system-alert-design.md) and [docs/adr/0011-native-top-layer-system-alerts.md](../../adr/0011-native-top-layer-system-alerts.md)

## Global Constraints

- **Zero new npm dependencies** in `apps/web/package.json`.
- **Web UI only:** No database schema changes, no API contract changes, no changes to business calculation/permission logic.
- **No `window.alert()` or `window.confirm()`** remaining anywhere in `apps/web/src/`.
- **No emoji as icons:** Vector inline SVG icons only (`aria-hidden="true"`).
- **Exact timing & cap rules:** `MAX_VISIBLE_TOASTS = 3`; durations `success = 3800ms`, `info = 3800ms`, `warning = 6000ms` (or `0` when `actionLabel` is present), `error = 0` (sticky); silent (no audio); no toast on loading states.
- **Eviction rule:** When a 4th distinct toast arrives, evict the oldest auto-dismiss toast (`duration > 0`) first; if all 3 are sticky (`duration === 0`), evict the oldest sticky toast. No collapsed "+N" drawer UI.
- **Top Layer rule:** Toast viewport uses `popover="manual"` with `position: fixed; z-index: 9999` fallback, and hides under `@media print`.
- **Contrast & Accessibility:** WCAG AA+ (`>= 4.5:1` text, `>= 3:1` icons/borders) in both Light and Dark mode; `role="alert"` (`aria-live="assertive"`) for `error`, `role="status"` (`aria-live="polite"`) for `success|info|warning`; `ConfirmDialog` initial focus on safe Cancel button; respect `@media (prefers-reduced-motion: reduce)`.
- **B1 & B2 safety preservation:** HTTP `409` business-rule errors stay `error`; `warning` + reload flow applies only where concurrent-edit conflict already exists (`raw-clay`, `qc-documents`); `kiln-prototype` keeps its existing `onStale` close behavior; `raw-clay` keeps its intentional hard-lock on Modal close while `pending.current` exists; `qc-documents` keeps its existing `mutate()` reload flow.
- **Workspace hygiene:** Existing unrelated modifications in `apps/web/src/` must not be discarded; stage only alert-task changes per commit, and do not deploy to production `lthai-docker` until verified and confirmed by the user.

## Review Focus

1. **Direct-call component unit tests (`raw-clay-panel.test.ts`) & SSR (`catalog-ui.test.ts`):** `useAlert()` must never call React `useContext` in a way that throws `Invalid hook call` when a panel component is invoked directly outside React's render tree — pinned in Task 1 (`alerts.test.ts`) and verified against `raw-clay-panel.test.ts` in Task 5.
2. **Toast Top-Layer re-promotion above `<dialog>.showModal()`:** Because the browser Top Layer stacks by most-recently-shown order, calling `showToast` while a `<dialog>` is open must promote the popover above it (hide+show when already open) without crashing when `showPopover` is unavailable (SSR/jsdom/legacy browsers) — pinned in Task 2 (`alert-components.test.ts`).
3. **Overlapping `confirm()` requests & `Esc` cancellation:** Two concurrent `confirm()` calls must queue sequentially (never overwrite or hang the first Promise), and cancellation must resolve `false` — pinned in Task 1 (`alerts.test.ts`).
4. **Deduplication + scope clear interactions:** Bumping an existing toast increments `count` (`×2`) and preserves its `scope`, and `clearToasts(scope)` removes only matching scoped toasts while leaving unrelated toasts intact — pinned in Task 1 (`alerts.test.ts`).
5. **Empty/blank or colon-delimited API messages:** `splitAlertCopy()` must gracefully handle `"หัวข้อ: รายละเอียด"`, single-sentence messages, and blank strings without rendering an empty title — pinned in Task 1 (`alerts.test.ts`).

---

### Task 1: Core Alert Store & Pure Helpers

**Files:**
- Create: `apps/web/src/lib/alerts.ts`
- Test: `apps/web/tests/alerts.test.ts`

**Interfaces:**
- Consumes: none (pure TypeScript, zero React/DOM imports)
- Produces:
  - `export type AlertTone = "success" | "info" | "warning" | "error";`
  - `export type ConfirmTone = "danger" | "warning";`
  - `export interface ToastInput { tone: AlertTone; title: string; detail?: string; dedupeKey?: string; scope?: string; actionLabel?: string; onAction?: () => void; durationMs?: number; }`
  - `export interface ToastItem { id: number; key: string; tone: AlertTone; title: string; detail?: string; scope?: string; actionLabel?: string; onAction?: () => void; count: number; durationMs: number; updatedAt: number; }`
  - `export interface ConfirmOptions { tone: ConfirmTone; title: string; detail: string; confirmLabel: string; cancelLabel?: string; }`
  - `export interface ConfirmRequest extends ConfirmOptions { id: number; cancelLabel: string; }`
  - `export interface AlertSnapshot { toasts: readonly ToastItem[]; confirm: ConfirmRequest | null; topLayerTick: number; }`
  - `export interface AlertStore { getSnapshot(): AlertSnapshot; subscribe(listener: () => void): () => void; pushToast(input: ToastInput): number; dismissToast(id: number): void; clearToasts(scope?: string): void; confirm(options: ConfirmOptions): Promise<boolean>; resolveConfirm(accepted: boolean): void; reset(): void; }`
  - `export const MAX_VISIBLE_TOASTS = 3;`
  - `export const TOAST_DURATIONS: Record<AlertTone, number>;`
  - `export function resolveToastDuration(input: Pick<ToastInput, "tone" | "actionLabel" | "durationMs">): number;`
  - `export function splitAlertCopy(message: string, fallbackTitle: string): { title: string; detail?: string };`
  - `export function createAlertStore(now?: () => number): AlertStore;`
  - `export const globalAlertStore: AlertStore;`

- [ ] **Step 1: Write failing unit tests in `apps/web/tests/alerts.test.ts`**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createAlertStore,
  MAX_VISIBLE_TOASTS,
  resolveToastDuration,
  splitAlertCopy,
} from "../src/lib/alerts.ts";

test("resolveToastDuration follows spec timing per tone and actionable warning stickiness", () => {
  assert.equal(resolveToastDuration({ tone: "success" }), 3800);
  assert.equal(resolveToastDuration({ tone: "info" }), 3800);
  assert.equal(resolveToastDuration({ tone: "warning" }), 6000);
  assert.equal(resolveToastDuration({ tone: "warning", actionLabel: "โหลดล่าสุด" }), 0);
  assert.equal(resolveToastDuration({ tone: "error" }), 0);
});

test("deduplicates identical toasts by incrementing count, refreshing updatedAt, and bumping topLayerTick", () => {
  let t = 1000;
  const store = createAlertStore(() => (t += 100));
  const id1 = store.pushToast({ tone: "warning", title: "กรุณากรอกเลขบิล", detail: "ห้ามเว้นว่าง", scope: "clay" });
  const tick1 = store.getSnapshot().topLayerTick;
  const id2 = store.pushToast({ tone: "warning", title: "กรุณากรอกเลขบิล", detail: "ห้ามเว้นว่าง", scope: "clay" });
  assert.equal(id2, id1);
  const snap = store.getSnapshot();
  assert.equal(snap.toasts.length, 1);
  assert.equal(snap.toasts[0].count, 2);
  assert.equal(snap.toasts[0].scope, "clay");
  assert.ok(snap.topLayerTick > tick1);
});

test("caps visible toasts at 3 and evicts auto-dismiss toasts before sticky errors", () => {
  const store = createAlertStore();
  assert.equal(MAX_VISIBLE_TOASTS, 3);
  store.pushToast({ tone: "error", title: "Err 1" });
  store.pushToast({ tone: "info", title: "Info 1" });
  store.pushToast({ tone: "success", title: "Ok 1" });
  store.pushToast({ tone: "error", title: "Err 2" });
  assert.deepEqual(store.getSnapshot().toasts.map((x) => x.title), ["Err 1", "Ok 1", "Err 2"]);

  // When all 3 are sticky errors, evict the oldest sticky error.
  store.clearToasts();
  store.pushToast({ tone: "error", title: "E1" });
  store.pushToast({ tone: "error", title: "E2" });
  store.pushToast({ tone: "error", title: "E3" });
  store.pushToast({ tone: "error", title: "E4" });
  assert.deepEqual(store.getSnapshot().toasts.map((x) => x.title), ["E2", "E3", "E4"]);
});

test("clearToasts clears only matching scope or all when omitted", () => {
  const store = createAlertStore();
  store.pushToast({ tone: "error", title: "Form err", scope: "qc-form" });
  store.pushToast({ tone: "success", title: "Saved" });
  store.clearToasts("qc-form");
  assert.deepEqual(store.getSnapshot().toasts.map((x) => x.title), ["Saved"]);
  store.clearToasts();
  assert.equal(store.getSnapshot().toasts.length, 0);
});

test("confirm queues overlapping requests sequentially and resolves false on cancel", async () => {
  const store = createAlertStore();
  const p1 = store.confirm({ tone: "danger", title: "ลบสี", detail: "ยืนยัน?", confirmLabel: "ยืนยันลบ" });
  const p2 = store.confirm({ tone: "warning", title: "ปิดฟอร์ม", detail: "ยังไม่บันทึก", confirmLabel: "ปิด" });
  assert.equal(store.getSnapshot().confirm?.title, "ลบสี");
  assert.equal(store.getSnapshot().confirm?.cancelLabel, "ยกเลิก");
  store.resolveConfirm(false);
  assert.equal(await p1, false);
  assert.equal(store.getSnapshot().confirm?.title, "ปิดฟอร์ม");
  store.resolveConfirm(true);
  assert.equal(await p2, true);
  assert.equal(store.getSnapshot().confirm, null);
});

test("splitAlertCopy separates Thai colon titles and protects against empty messages", () => {
  assert.deepEqual(splitAlertCopy("เวลาไม่สัมพันธ์กัน: เวลาคัดต้องไม่ก่อนเอาของลง", "ไม่สามารถทำรายการได้"), {
    title: "เวลาไม่สัมพันธ์กัน",
    detail: "เวลาคัดต้องไม่ก่อนเอาของลง",
  });
  assert.deepEqual(splitAlertCopy("บันทึกข้อมูลเรียบร้อยแล้ว", "สำเร็จ"), {
    title: "บันทึกข้อมูลเรียบร้อยแล้ว",
  });
  assert.deepEqual(splitAlertCopy("   ", "ไม่สามารถทำรายการได้"), {
    title: "ไม่สามารถทำรายการได้",
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm --prefix apps/web test -- tests/alerts.test.ts`
Expected: FAIL (`ERR_MODULE_NOT_FOUND` for `../src/lib/alerts.ts`)

- [ ] **Step 3: Implement `apps/web/src/lib/alerts.ts`**

Implement all exported types, constants, `resolveToastDuration`, `splitAlertCopy`, `createAlertStore`, and `globalAlertStore`. Ensure `getSnapshot()` returns a new object reference only on state mutation so React `useSyncExternalStore` stays tear-free and loop-free.

- [ ] **Step 4: Run test and typecheck to verify pass**

Run: `npm --prefix apps/web test -- tests/alerts.test.ts && npm --prefix apps/web run typecheck`
Expected: PASS (6 tests, 0 failures, 0 TS errors)

- [ ] **Step 5: Commit Task 1**

```bash
git add apps/web/src/lib/alerts.ts apps/web/tests/alerts.test.ts
git commit -m "feat(web): add core alert store and pure queue helpers"
```

---

### Task 2: Semantic Tokens, Alert Stylesheet & Shared Alert Components

**Files:**
- Modify: `apps/web/src/app/theme.css` (add `--info-bg`, `--info-text`, `--info-border`, `--info-dot`, `--*-icon-bg`, `--alert-shadow` in Light & Dark modes)
- Create: `apps/web/src/app/alerts.css`
- Modify: `apps/web/src/app/globals.css` (add `@import "./alerts.css";` at top)
- Create: `apps/web/src/components/alert/icons.tsx`
- Create: `apps/web/src/components/alert/inline-alert.tsx`
- Create: `apps/web/src/components/alert/toast-viewport.tsx`
- Create: `apps/web/src/components/alert/confirm-dialog.tsx`
- Create: `apps/web/src/components/alert/provider.tsx`
- Test: `apps/web/tests/alert-components.test.ts`

**Interfaces:**
- Consumes: `apps/web/src/lib/alerts.ts` (`AlertTone`, `ConfirmTone`, `ToastInput`, `ToastItem`, `ConfirmOptions`, `AlertStore`, `globalAlertStore`)
- Produces:
  - `export function AlertIcon({ tone, size?: number }: { tone: AlertTone; size?: number }): JSX.Element;`
  - `export function CloseIcon({ size?: number }: { size?: number }): JSX.Element;`
  - `export function InlineAlert(props: { tone: AlertTone; title?: string; detail?: string; action?: ReactNode; onDismiss?: () => void; className?: string; children?: ReactNode; focusRef?: Ref<HTMLDivElement>; }): JSX.Element;`
  - `export function promotePopoverTopLayer(el: HTMLElement | null): void;` (exported from `toast-viewport.tsx` for testing)
  - `export function ToastViewport({ store?: AlertStore }: { store?: AlertStore }): JSX.Element;`
  - `export function ConfirmDialogHost({ store?: AlertStore }: { store?: AlertStore }): JSX.Element;`
  - `export function AlertProvider({ children, store?: AlertStore }: { children: ReactNode; store?: AlertStore }): JSX.Element;`
  - `export interface AlertApi { toast: { show(input: ToastInput): number; success(title: string, detail?: string, extra?: Partial<ToastInput>): number; info(title: string, detail?: string, extra?: Partial<ToastInput>): number; warning(title: string, detail?: string, extra?: Partial<ToastInput>): number; error(title: string, detail?: string, extra?: Partial<ToastInput>): number; }; dismissToast(id: number): void; clearToasts(scope?: string): void; confirm(options: ConfirmOptions): Promise<boolean>; }`
  - `export function useAlert(): AlertApi;` (returns stable API bound to `globalAlertStore` **without calling `useContext`**, guaranteeing zero `Invalid hook call` crashes in `raw-clay-panel.test.ts` and SSR!)
  - `export function scrollFormToAlert(formOrContainer: HTMLElement | null): void;` (scrolls nearest `.modal-body` or form top smoothly, or `auto` under `prefers-reduced-motion: reduce`)

- [ ] **Step 1: Write failing component/CSS tests in `apps/web/tests/alert-components.test.ts`**

Using the same SWC/node registerHooks + `renderToStaticMarkup` pattern as `catalog-ui.test.ts`:
- Assert `InlineAlert` with `tone="error"` renders `role="alert"`, `data-tone="error"`, `aria-hidden="true"` on the SVG icon, title and detail text.
- Assert `InlineAlert` with `tone="warning"` and `tone="info"` renders `role="status"`, `data-tone="warning"` / `data-tone="info"`.
- Assert `InlineAlert` with `onDismiss` renders a close button with `aria-label="ปิดการแจ้งเตือน"`.
- Assert `ToastViewport` renders `<div popover="manual"` with `.lt-toast-viewport`, and when given a test `createAlertStore()` with 1 error toast + 1 success toast (`count: 2`), renders `×2` badge, `role="alert"` on error, `role="status"` on success, and progress bar only on the auto-dismiss toast.
- Assert `promotePopoverTopLayer` hides+shows an already-open popover element (to jump above a newly opened `<dialog>`) and safely no-ops when `showPopover` is absent.
- Assert `alerts.css` contains `@media print` hiding `.lt-toast-viewport` and `.lt-alert-close`, and `theme.css` defines `--info-bg`, `--info-text`, `--info-border`, `--info-dot` for both light and dark themes.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm --prefix apps/web test -- tests/alert-components.test.ts`
Expected: FAIL (`ERR_MODULE_NOT_FOUND` for alert components / `alerts.css`)

- [ ] **Step 3: Add `--info-*` & alert surface tokens to `apps/web/src/app/theme.css` and create `apps/web/src/app/alerts.css`**

Use exact spec tokens:
- Light (`:root`): `--info-bg: #e6f1f8; --info-text: #164b6d; --info-border: #b7d6ea; --info-dot: #1d6fa5;` plus icon-badge backgrounds (`--success-icon-bg: #cfe9da`, `--info-icon-bg: #d0e6f5`, `--warning-icon-bg: #f5dfba`, `--danger-icon-bg: #f8d3cf`) and `--alert-shadow`.
- Dark (`:root[data-theme="dark"]`): `--info-bg: #1a2e3d; --info-text: #9bd0f2; --info-border: #2c526e; --info-dot: #66b3e8;` plus dark icon-badge backgrounds (`#244535`, `#213d52`, `#4a3a20`, `#522d2c`) and dark `--alert-shadow`.
- Create `apps/web/src/app/alerts.css` with Soft Tinted Surface + `4px` left accent bar, `14.5px` bold title, `13.5px` body, `36px` desktop / `44px` coarse-pointer close button, Top Layer viewport (`popover="manual"` + `z-index: 9999`), `180ms` slide-in / `150ms` slide-out, `@media (max-width: 640px)`, `@media (prefers-reduced-motion: reduce)`, and `@media print`.
- Import `./alerts.css` in `apps/web/src/app/globals.css`.

- [ ] **Step 4: Implement `icons.tsx`, `inline-alert.tsx`, `toast-viewport.tsx`, `confirm-dialog.tsx`, and `provider.tsx`**

Key implementation rules:
- `toast-viewport.tsx`: subscribe to `store` via `useSyncExternalStore`; call `promotePopoverTopLayer(ref.current)` whenever `snapshot.topLayerTick` increments and `toasts.length > 0`, and hide popover when `toasts.length === 0`. Manage per-toast remaining time with pause on `mouseEnter` / `focus` and resume on `mouseLeave` / `blur`, canceling timers cleanly on unmount/dismiss.
- `confirm-dialog.tsx`: subscribe to `store`; when `snapshot.confirm` becomes non-null, capture `document.activeElement`, call `dialog.showModal()`, and focus `cancelRef.current` (safe default focus). Handle `onCancel` (`Esc`) and Cancel click by calling `store.resolveConfirm(false)`, Confirm click by `store.resolveConfirm(true)`, and restore focus to the previous element on close.
- `provider.tsx`: render `<>{children}<ToastViewport store={activeStore} /><ConfirmDialogHost store={activeStore} /></>`, export `useAlert()` and `scrollFormToAlert()`.

- [ ] **Step 5: Run tests and typecheck**

Run: `npm --prefix apps/web test -- tests/alerts.test.ts tests/alert-components.test.ts && npm --prefix apps/web run typecheck`
Expected: PASS (all tests green, 0 TS errors)

- [ ] **Step 6: Commit Task 2**

```bash
git add apps/web/src/app/theme.css apps/web/src/app/alerts.css apps/web/src/app/globals.css apps/web/src/components/alert/ apps/web/tests/alert-components.test.ts
git commit -m "feat(web): add alert tokens, stylesheet, and shared Top-Layer alert components"
```

---

### Task 3: Mount `<AlertProvider>` at Root & Migrate Workspace, Auth, and Dialog

**Files:**
- Modify: `apps/web/src/app/layout.tsx:19-28` (wrap `{children}` with `<AlertProvider>`)
- Modify: `apps/web/src/components/workspace.tsx:135-155,247-356,538-611,700-709`
- Modify: `apps/web/src/components/auth.tsx:120-126`
- Modify: `apps/web/src/components/dialog.tsx:158-163`
- Modify: `apps/web/src/app/globals.css:760-771` (remove dead `#toast` / `#toast.visible` CSS)

**Interfaces:**
- Consumes: `AlertProvider`, `useAlert`, `InlineAlert`, `scrollFormToAlert` from `apps/web/src/components/alert/*`; `splitAlertCopy` from `apps/web/src/lib/alerts`
- Produces: Root `<AlertProvider>` active for every route/screen, zero `#toast` DOM/CSS left in the app.

- [ ] **Step 1: Mount `<AlertProvider>` in `apps/web/src/app/layout.tsx`**

Wrap `{children}` inside `<AlertProvider>{children}</AlertProvider>`.

- [ ] **Step 2: Migrate `apps/web/src/components/workspace.tsx`**

- Remove local `message` state, the `4500ms` timeout `useEffect`, and the legacy `<div id="toast">` JSX.
- Call `const { toast, clearToasts } = useAlert();`.
- In `clearSession()` and `navigate(...)`: call `clearToasts()` so stale toasts never carry across views or after logout/401.
- In `logout()` catch block: replace `setMessage(...)` with `toast.error("ออกจากระบบไม่สำเร็จ", cause instanceof Error ? cause.message : undefined)` (fixes legacy bug where logout errors showed green!).
- In `saved(text)` and `onLogin` setup success and `onPasswordChanged`: call `toast.success(text)`.
- Replace `.error-banner` (line 539), `mode === "error"` `<p role="alert">` (line 334), and `.info-banner` (lines 601, 607) with `<InlineAlert tone="error" ... />` and `<InlineAlert tone="info" ... />`.

- [ ] **Step 3: Migrate `apps/web/src/components/auth.tsx` and `apps/web/src/components/dialog.tsx`**

- `auth.tsx`: replace `<p className="form-error" role="alert">{error}</p>` with `{error && <InlineAlert tone="error" title="เข้าสู่ระบบไม่สำเร็จ" detail={error} />}`.
- `dialog.tsx`: replace `<p className="form-error" role="alert">{error}</p>` with `{error && <InlineAlert tone="error" {...splitAlertCopy(error, "ไม่สามารถทำรายการได้")} />}`; on error in `submit()`, also call `scrollFormToAlert` and scoped `toast.error` (`scope: "workspace-dialog"`), and call `clearToasts("workspace-dialog")` on submit start / close / unmount.

- [ ] **Step 4: Remove legacy `#toast` rules from `apps/web/src/app/globals.css`**

Delete `#toast` and `#toast.visible` (lines 761–770). Keep `.info-banner`, `.success-banner`, `.error-banner` temporarily until Task 6 finishes migrating all modules (or remove in Task 6 once unused).

- [ ] **Step 5: Run full web test suite & typecheck**

Run: `npm --prefix apps/web run typecheck && npm --prefix apps/web test`
Expected: PASS (0 TS errors, all tests green)

- [ ] **Step 6: Commit Task 3**

```bash
git add apps/web/src/app/layout.tsx apps/web/src/app/globals.css apps/web/src/components/workspace.tsx apps/web/src/components/auth.tsx apps/web/src/components/dialog.tsx
git commit -m "feat(web): mount AlertProvider and migrate workspace, auth, and dialog alerts"
```

---

### Task 4: Migrate QC Documents & Kiln Prototype (Remove `window.alert`, Apply Q6 & B1/B2)

**Files:**
- Modify: `apps/web/src/components/qc-documents/entry-form.tsx`
- Modify: `apps/web/src/components/qc-documents/page.tsx`
- Modify: `apps/web/src/components/qc-documents/source-order.tsx`
- Modify: `apps/web/src/components/kiln-prototype/panel.tsx`

**Interfaces:**
- Consumes: `useAlert`, `InlineAlert`, `scrollFormToAlert` from `../alert/*`; `splitAlertCopy` from `../../lib/alerts`
- Produces: Zero `window.alert()` calls in `qc-documents`; Q6 long-form error flow (`InlineAlert` + auto-scroll + scoped Top-Layer Toast cleared on close/resubmit); B1/B2-compliant warning vs error tones.

- [ ] **Step 1: Migrate `apps/web/src/components/qc-documents/entry-form.tsx`**

- Remove both `window.alert(message)` calls (lines 19, 22).
- Define `const formScope = "qc-entry-form";`, attach `formRef` to `<form>`, and clear `clearToasts(formScope)` on unmount, close, and submit start.
- On invalid field (`onInvalidCapture`) or catch in `onSubmit`: set `localError`, call `scrollFormToAlert(formRef.current)`, and push `toast.error(title, detail, { scope: formScope })` via `splitAlertCopy(message, "บันทึกผลคัดไม่ผ่าน")`.
- Replace inline `.error-banner` (line 26) with `<InlineAlert tone="error" ... action={error && <button ...>โหลดล่าสุดและตรวจทาน</button>} />` (or `tone="warning"` when `error` indicates concurrent version change / stale reload!).
- Replace `refreshed` and `preview` `.info-banner` blocks (lines 27, 40) with `<InlineAlert tone="info" ... />`.

- [ ] **Step 2: Migrate `apps/web/src/components/qc-documents/page.tsx`**

- Remove `window.alert(message)` (line 27).
- Use `toast.success("บันทึกแล้ว")` on `mutate()` success, and `toast.info(...)` / `toast.warning(...)` on `reload()` outcomes (stale close/replace → `warning`; loaded latest → `info`).
- When `mutate()` fails while `editor` is open, let `EntryForm` (and scoped `qc-entry-form` toast) show the error; when `editor` is closed, push `toast.error(...splitAlertCopy(message, "ไม่สามารถทำรายการได้"))` and render `<InlineAlert tone={...} action={<button ...>โหลดล่าสุดและตรวจทาน</button>} />` (preserving QC's existing reload flow per B2 — do NOT add a new 5xx lock state machine).
- Upgrade line 57 (`!report.ready` missing items before official issue) and line 58 (`!report.officialCurrent` superseded official report) to `<InlineAlert tone="warning" ... />` per Q7.
- In `apps/web/src/components/qc-documents/source-order.tsx` (line 9): replace `<p className="error-banner" role="alert">{error}</p>` with `<InlineAlert tone="error" title="โหลดใบสั่งผลิตไม่สำเร็จ" detail={error} />`.

- [ ] **Step 3: Migrate `apps/web/src/components/kiln-prototype/panel.tsx`**

- Replace `.status-banner` QA banner (line 51) with `<InlineAlert tone="warning" title="พื้นที่ทดลองแยกจากระบบหลัก" detail="ยอดทั้งหมดในหน้านี้เป็นยอดจำลอง ไม่ตัดสต็อกใช้งานจริง" />`.
- Replace bare `<p role="status">{message}</p>` and `<p role="alert" className="error">{error}</p>` (line 53) with `toast.success(...)` on save and `<InlineAlert tone={stale ? "warning" : "error"} ... />`.
- **Per B1:** Keep `onStale` closing the editor (`setEditor(undefined)`) and refreshing data, displaying the stale notice as `InlineAlert` tone `warning` + `toast.warning`.

- [ ] **Step 4: Run web tests & typecheck**

Run: `npm --prefix apps/web run typecheck && npm --prefix apps/web test`
Expected: PASS (`qc-documents.test.ts`, `kiln-time.test.ts`, and all existing tests green)

- [ ] **Step 5: Commit Task 4**

```bash
git add apps/web/src/components/qc-documents/entry-form.tsx apps/web/src/components/qc-documents/page.tsx apps/web/src/components/qc-documents/source-order.tsx apps/web/src/components/kiln-prototype/panel.tsx
git commit -m "feat(web): migrate QC documents and kiln prototype to system alerts"
```

---

### Task 5: Migrate Raw Clay, Pressing & Color Chart (Remove `window.confirm`, Preserve B1/B2 Safety Locks)

**Files:**
- Modify: `apps/web/src/components/raw-clay/panel.tsx`
- Modify: `apps/web/src/components/raw-clay/form.tsx`
- Modify: `apps/web/src/components/pressing/shared.tsx`
- Modify: `apps/web/src/components/pressing/panel.tsx`
- Modify: `apps/web/src/components/pressing/production.tsx`
- Modify: `apps/web/src/components/pressing/production-settings.tsx`
- Modify: `apps/web/src/components/color-chart/panel.tsx`
- Modify: `apps/web/src/components/color-chart/reference-temperature.tsx`

**Interfaces:**
- Consumes: `useAlert`, `InlineAlert`, `scrollFormToAlert` from `../alert/*`; `splitAlertCopy` from `../../lib/alerts`
- Produces: Zero `window.confirm()` calls remaining in the codebase; `raw-clay-panel.test.ts` remains 100% green with hard-lock preserved.

- [ ] **Step 1: Migrate `apps/web/src/components/raw-clay/panel.tsx` and `form.tsx`**

- **`raw-clay/panel.tsx`:**
  - Use `const { toast, clearToasts } = useAlert();` (safe in `raw-clay-panel.test.ts` because `useAlert()` does not call React `useContext`!).
  - Replace success banner (`message`) with `toast.success(...)`; clear `raw-clay-form` toast on close/success.
  - Upgrade `duplicateWarning` (line 104) and `reconciliation` (line 161) from `.info-banner` to `<InlineAlert tone="warning" ...>` per Q7.
  - Upgrade `uncertain` banners (lines 135, 160) to `<InlineAlert tone="error" title="ยังไม่ทราบผลบันทึก" ... action={<button ...>ลองคำขอเดิมอีกครั้ง</button>} />` — **preserving the existing hard-lock on Modal `onClose` while `pending.current` exists (B2)**!
  - Keep `detail.currentMovement` (line 137) as `<InlineAlert tone="info" ... />`, and `error` (lines 111, 154) as `<InlineAlert tone="error" ... />`.
- **`raw-clay/form.tsx`:**
  - Apply Q6: add `formRef`, on validation/API error scroll modal to top (`scrollFormToAlert`), push scoped toast (`scope: "raw-clay-form"`) with `tone: conflict ? "warning" : "error"`, and `clearToasts("raw-clay-form")` on resubmit/close/unmount.
  - Render conflict error (line 59 when `conflict` is true) with `<InlineAlert tone="warning" ... action={<button ...>ตรวจฉบับล่าสุดก่อนบันทึก</button>} />` per B1, and non-conflict error with `<InlineAlert tone="error" ... />`.
  - Render `retryPending` (line 60) with `<InlineAlert tone="error" ... />`.

- [ ] **Step 2: Migrate `apps/web/src/components/pressing/shared.tsx`, `panel.tsx`, `production.tsx`, `production-settings.tsx`**

- **`pressing/shared.tsx` (`FormDialog` & `HistoryDialog`):**
  - Replace `window.confirm(...)` in `dismiss()` (lines 175–181) with `async function dismiss()` calling `await confirm({ tone: "warning", title: "ปิดหน้าต่างทั้งที่ยังไม่ทราบผลการบันทึก?", detail: "หากปิดหน้าต่างนี้จะส่งคำขอเดิมซ้ำไม่ได้ กรุณาโหลดรายการใหม่และตรวจสอบก่อนบันทึกใหม่", confirmLabel: "ปิดเพื่อตรวจสอบรายการ", cancelLabel: "อยู่ต่อเพื่อลองส่งซ้ำ" })`.
  - Apply Q6 in `FormDialog`: replace `.error-banner` (line 227) with `<InlineAlert tone="error" ... />`, scroll modal body to error, emit scoped `toast.error` (`scope: "form-dialog"`), and clear on submit/close/unmount. Business-rule `409`s remain `error` per B1.
  - Replace `.error-banner` in `HistoryDialog` (line 263) with `<InlineAlert tone="error" ... action={<button ...>ลองใหม่</button>} />`.
- **`pressing/panel.tsx`, `production.tsx`, `production-settings.tsx`:**
  - Replace `.success-banner` with `toast.success(...)` and `.error-banner` with `<InlineAlert tone="error" ... />`.

- [ ] **Step 3: Migrate `apps/web/src/components/color-chart/panel.tsx` and `reference-temperature.tsx`**

- **`color-chart/panel.tsx`:**
  - Replace `window.confirm(...)` in `remove()` (line 103) with `async function remove()` calling `await confirm({ tone: "danger", title: \`ยืนยันลบรายการชาร์ตสี “${item.name}”\`, detail: "จะลบรายการสีและภาพตัวอย่างของรายการนี้ออกจากทะเบียน", confirmLabel: "ยืนยันลบรายการ", cancelLabel: "ยกเลิก" })`.
  - Replace `.chart-status` with `toast.success(...)` and `.error-banner` (lines 118, 121, 269) with `<InlineAlert tone="error" ... />`.
- **`color-chart/reference-temperature.tsx`:** Replace `.error-banner` with `<InlineAlert tone="error" ... />`.

- [ ] **Step 4: Run all web tests & typecheck (especially `raw-clay-panel.test.ts` and `catalog-ui.test.ts`)**

Run: `npm --prefix apps/web run typecheck && npm --prefix apps/web test`
Expected: PASS (0 TS errors, `raw-clay-panel.test.ts` and `catalog-ui.test.ts` 100% green)

- [ ] **Step 5: Commit Task 5**

```bash
git add apps/web/src/components/raw-clay/ apps/web/src/components/pressing/ apps/web/src/components/color-chart/
git commit -m "feat(web): migrate raw-clay, pressing, and color-chart to system alerts and ConfirmDialog"
```

---

### Task 6: Migrate Remaining Modules, Cleanup Legacy CSS & Full Verification

**Files:**
- Modify: `apps/web/src/components/category/records.tsx`
- Modify: `apps/web/src/components/finishing/mesh.tsx`
- Modify: `apps/web/src/components/finishing/shared.tsx`
- Modify: `apps/web/src/components/stock/finished.tsx`
- Modify: `apps/web/src/app/globals.css` (remove unused legacy `.info-banner`, `.success-banner`, `.error-banner` rules if zero references remain)
- Test: `apps/web/tests/alert-components.test.ts` (add static guard test asserting zero `window.alert(`, `window.confirm(`, or `id="toast"` across `apps/web/src/`)

**Interfaces:**
- Consumes: `useAlert`, `InlineAlert` from `../alert/*`
- Produces: 100% unified alert coverage across every web module + automated static regression guard.

- [ ] **Step 1: Add failing static guard test to `apps/web/tests/alert-components.test.ts`**

Add a test scanning all `.ts`/`.tsx` files under `apps/web/src/` and asserting zero matches for `/\bwindow\.(alert|confirm)\s*\(/`, `/id=["']toast["']/`, and `/className=["'][^"']*(error-banner|success-banner|info-banner|form-error)/`.

- [ ] **Step 2: Run test to verify it catches remaining legacy usages**

Run: `npm --prefix apps/web test -- tests/alert-components.test.ts`
Expected: FAIL listing `category/records.tsx`, `finishing/mesh.tsx`, `finishing/shared.tsx`, `stock/finished.tsx` (and any missed files)

- [ ] **Step 3: Migrate remaining 4 files and remove unused legacy banner classes**

- `category/records.tsx`: use `toast.success(text)` on `onSaved` (keep `loading` inline status text, no toast on loading!), replace `.error-banner` with `<InlineAlert tone="error" ... />`.
- `finishing/mesh.tsx`, `finishing/shared.tsx`, `stock/finished.tsx`: replace `.error-banner` with `<InlineAlert tone="error" ... />`.
- Scan `apps/web/src/` for any remaining `.error-banner`, `.success-banner`, `.info-banner`, `.form-error`, `.status-banner`, `.chart-status`; migrate any stragglers and remove unused CSS rules from `globals.css`.

- [ ] **Step 4: Run full automated verification suite**

Run:
```bash
npm --prefix apps/web run typecheck && npm --prefix apps/web test && npm --prefix apps/web run build
```
Expected: TypeScript 0 errors, every unit/component/guard test PASS, Next.js production build PASS.

- [ ] **Step 5: Browser visual & interaction verification (Light/Dark, Top-Layer Modal, Confirm Focus, Print)**

Verify in a running web preview (without writing test records to main `lthai` DB):
- Light Mode & Dark Mode contrast on all 4 tones (`success`, `info`, `warning`, `error`).
- Open a `<dialog>` modal (e.g. QC form / Raw Clay form) and trigger a validation error → modal scrolls to `InlineAlert`, Error Toast floats cleanly **above** the modal backdrop, and closing/resubmitting clears the form Toast automatically.
- Trigger `ConfirmDialog` (Danger & Warning) → initial focus lands on the Cancel button; `Esc` cancels safely.
- Trigger duplicate toasts → merges into `×2` badge; trigger >3 toasts → caps at 3.
- Verify Print preview (`@media print`) hides Toast viewport and close buttons completely.

- [ ] **Step 6: Update `docs/CURRENT.md` and commit Task 6**

```bash
git add apps/web/src/ apps/web/tests/alert-components.test.ts docs/CURRENT.md
git commit -m "feat(web): complete system-wide alert migration and add regression guard"
```
