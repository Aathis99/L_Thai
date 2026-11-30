import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadBindings, transformSync } from "next/dist/build/swc/index.js";
import { createAlertStore } from "../src/lib/alerts.ts";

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
    if (url.endsWith(".tsx")) {
      return {
        format: "module",
        shortCircuit: true,
        source: transformSync(readFileSync(fileURLToPath(url), "utf8"), {
          filename: fileURLToPath(url),
          jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
          module: { type: "es6" },
        }).code,
      };
    }
    return nextLoad(url, context);
  },
});

const { InlineAlert } = await import("../src/components/alert/inline-alert.tsx");
const { ToastViewport, promotePopoverTopLayer } = await import("../src/components/alert/toast-viewport.tsx");
const { ConfirmDialogHost } = await import("../src/components/alert/confirm-dialog.tsx");
const { useAlert } = await import("../src/components/alert/provider.tsx");

test("InlineAlert renders semantic roles, tone attribute, hidden SVG icon, and dismiss button", () => {
  const errHtml = renderToStaticMarkup(
    createElement(InlineAlert, {
      tone: "error",
      title: "เวลาไม่สัมพันธ์กัน",
      detail: "เวลาคัดต้องไม่ก่อนเอาของลง",
      onDismiss() {},
    }),
  );
  assert.match(errHtml, /role="alert"/);
  assert.match(errHtml, /data-tone="error"/);
  assert.match(errHtml, /aria-hidden="true"/);
  assert.match(errHtml, /aria-label="ปิดการแจ้งเตือน"/);
  assert.match(errHtml, /เวลาไม่สัมพันธ์กัน/);
  assert.match(errHtml, /เวลาคัดต้องไม่ก่อนเอาของลง/);

  const warnHtml = renderToStaticMarkup(
    createElement(InlineAlert, { tone: "warning", title: "พบใบรับที่อาจซ้ำ" }),
  );
  assert.match(warnHtml, /role="status"/);
  assert.match(warnHtml, /data-tone="warning"/);

  const infoHtml = renderToStaticMarkup(
    createElement(InlineAlert, { tone: "info", title: "ข้อมูลระบบ" }),
  );
  assert.match(infoHtml, /role="status"/);
  assert.match(infoHtml, /data-tone="info"/);
});

test("ToastViewport renders Top-Layer popover, dedup count badge, roles, and progress bar only on auto-dismiss", () => {
  const store = createAlertStore();
  store.pushToast({ tone: "success", title: "บันทึกสำเร็จ" });
  store.pushToast({ tone: "success", title: "บันทึกสำเร็จ" });
  store.pushToast({ tone: "error", title: "บันทึกไม่ผ่าน", detail: "ยอดเกินคงเหลือ" });

  const html = renderToStaticMarkup(createElement(ToastViewport, { store }));
  assert.match(html, /popover="manual"/);
  assert.match(html, /lt-toast-viewport/);
  assert.match(html, /×2/);
  assert.match(html, /role="status"/);
  assert.match(html, /role="alert"/);
  assert.equal((html.match(/lt-progress-track/g) ?? []).length, 1);
});

test("promotePopoverTopLayer re-promotes open popovers above dialogs and safely no-ops without Popover API", () => {
  const calls: string[] = [];
  const fakeOpenEl = {
    matches: (sel: string) => sel === ":popover-open",
    hidePopover: () => calls.push("hide"),
    showPopover: () => calls.push("show"),
  } as unknown as HTMLElement;
  promotePopoverTopLayer(fakeOpenEl);
  assert.deepEqual(calls, ["hide", "show"]);

  assert.doesNotThrow(() => promotePopoverTopLayer({} as HTMLElement));
  assert.doesNotThrow(() => promotePopoverTopLayer(null));
});

test("useAlert works cleanly outside a React render tree (safe for direct-call panel tests)", () => {
  const api = useAlert();
  assert.equal(typeof api.toast.success, "function");
  assert.equal(typeof api.toast.error, "function");
  assert.equal(typeof api.clearToasts, "function");
  assert.equal(typeof api.confirm, "function");
});

test("theme.css defines light/dark --info-* tokens and alerts.css hides toasts on print", () => {
  const themeCss = readFileSync(new URL("../src/app/theme.css", import.meta.url), "utf8");
  for (const token of ["--info-bg", "--info-text", "--info-border", "--info-dot"]) {
    const matches = themeCss.match(new RegExp(token, "g")) ?? [];
    assert.ok(matches.length >= 2, `Expected ${token} in both light and dark modes`);
  }
  const alertsCss = readFileSync(new URL("../src/app/alerts.css", import.meta.url), "utf8");
  assert.match(alertsCss, /@media print[\s\S]*\.lt-toast-viewport/);
  assert.match(alertsCss, /@media print[\s\S]*\.lt-alert-close/);
});

test("no legacy window.alert, window.confirm, #toast, or old banner classes remain in apps/web/src", () => {
  const root = fileURLToPath(new URL("../src", import.meta.url));
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = `${dir}/${entry}`;
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(full)) files.push(full);
    }
  };
  walk(root);

  const violations: string[] = [];
  const forbidden: [string, RegExp][] = [
    ["window.alert/confirm", /\bwindow\.(alert|confirm)\s*\(/],
    ["legacy #toast", /\bid=["']toast["']/],
    ["legacy banner/form-error class", /className=["'][^"']*\b(error-banner|success-banner|info-banner|form-error|status-banner)\b/],
  ];
  for (const file of files) {
    const content = readFileSync(file, "utf8");
    for (const [label, pattern] of forbidden) {
      if (pattern.test(content)) violations.push(`${label} in ${file}`);
    }
  }
  assert.deepEqual(violations, []);
});

test("Critical #1: findTopmostModalDialog selects active topmost modal dialog so ToastViewport is not inert", async () => {
  const mod = await import("../src/components/alert/toast-viewport.tsx");
  assert.equal(typeof (mod as any).findTopmostModalDialog, "function");
  const d1 = { tagName: "DIALOG", open: true } as unknown as HTMLDialogElement;
  const d2 = { tagName: "DIALOG", open: true } as unknown as HTMLDialogElement;
  const fakeDoc = {
    querySelectorAll: (sel: string) => (sel === "dialog:modal" ? [d1, d2] : []),
  } as unknown as Document;
  assert.equal((mod as any).findTopmostModalDialog(fakeDoc), d2);
  const emptyDoc = { querySelectorAll: () => [] } as unknown as Document;
  assert.equal((mod as any).findTopmostModalDialog(emptyDoc), null);
});

test("Important #1 & #2: RawClay form avoids duplicateWarning ref churn and clears uncertain toasts cleanly", () => {
  const formSrc = readFileSync(new URL("../src/components/raw-clay/form.tsx", import.meta.url), "utf8");
  assert.match(formSrc, /const\s+hasDuplicateWarning\s*=\s*Boolean\(duplicateWarning\)/);
  assert.doesNotMatch(formSrc, /\[error,\s*conflict,\s*duplicateWarning,\s*toast\]/);
  assert.match(formSrc, /if\s*\(!error\s*\|\|\s*retryPending\)\s*return;/);

  const panelSrc = readFileSync(new URL("../src/components/raw-clay/panel.tsx", import.meta.url), "utf8");
  assert.match(panelSrc, /clearToasts\(['"]raw-clay-uncertain['"]\)/);
  assert.match(panelSrc, /scope:\s*['"]raw-clay-uncertain['"]/);
});

test("Important #3: ChartDialog scopes error toasts and clears them on retry/close/unmount", () => {
  const chartSrc = readFileSync(new URL("../src/components/color-chart/panel.tsx", import.meta.url), "utf8");
  assert.match(chartSrc, /color-chart-dialog/);
  assert.match(chartSrc, /clearToasts\(formScope\)/);
  assert.match(chartSrc, /toast\.error\(copy\.title,\s*copy\.detail,\s*\{\s*scope:\s*formScope\s*\}\)/);
});

test("Important #4: ConfirmDialogHost renders accessible dialog tones and resolves false on unexpected native close", async () => {
  const store = createAlertStore();
  const pending = store.confirm({
    tone: "danger",
    title: "ยืนยันลบรายการชาร์ตสี",
    detail: "ไม่สามารถกู้คืนได้",
    confirmLabel: "ยืนยันลบรายการ",
  });
  const html = renderToStaticMarkup(createElement(ConfirmDialogHost, { store }));
  assert.match(html, /data-tone="danger"/);
  assert.match(html, /aria-labelledby="/);
  assert.match(html, /aria-describedby="/);
  assert.match(html, /button destructive/);
  assert.match(html, /ยืนยันลบรายการ/);
  assert.match(html, /ยกเลิก/);

  const confirmMod = await import("../src/components/alert/confirm-dialog.tsx");
  assert.equal(typeof (confirmMod as any).handleUnexpectedDialogClose, "function");
  // Unexpected close (not initiated by store) must resolve the active confirm Promise as false.
  (confirmMod as any).handleUnexpectedDialogClose(store, false);
  assert.equal(await pending, false);
  assert.equal(store.getSnapshot().confirm, null);
});

test("Important #5: warning count badge and warning icon satisfy WCAG contrast tokens in alerts.css", () => {
  const alertsCss = readFileSync(new URL("../src/app/alerts.css", import.meta.url), "utf8");
  assert.match(alertsCss, /\.lt-alert-count\s*\{[^}]*background:\s*var\(--alert-text\)/);
  assert.match(alertsCss, /\.lt-alert\[data-tone="warning"\]\s+\.lt-alert-icon\s*\{[^}]*color:\s*var\(--warning-text\)/);
});
