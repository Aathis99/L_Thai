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
