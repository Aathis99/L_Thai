import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeDemoLoginConfig } from "../src/lib/sessions";

test("normalizeDemoLoginConfig disables demo mode and hides accounts by default", () => {
  assert.deepEqual(normalizeDemoLoginConfig(undefined), {
    demoMode: false,
    demoAccounts: [],
  });
  assert.deepEqual(
    normalizeDemoLoginConfig({
      required: false,
      remember_me_enabled: true,
      remember_me_days: 7,
      demo_mode: false,
      demo_accounts: [
        {
          username: "demo_admin",
          password: "secret",
          roleLabel: "Admin",
          description: "desc",
        },
      ],
    }),
    {
      demoMode: false,
      demoAccounts: [],
    },
  );
});

test("normalizeDemoLoginConfig surfaces valid demo accounts only when demo_mode is true", () => {
  const result = normalizeDemoLoginConfig({
    required: false,
    remember_me_enabled: true,
    remember_me_days: 7,
    demo_mode: true,
    demo_accounts: [
      {
        username: "demo_admin",
        password: "DemoAdmin!2026",
        roleLabel: "ผู้บริหาร / ผู้ดูแลระบบ",
        description: "สิทธิ์ครบทุกโมดูล",
      },
      {
        username: "",
        password: "invalid",
        roleLabel: "Bad",
        description: "ignored",
      },
    ],
  });
  assert.equal(result.demoMode, true);
  assert.equal(result.demoAccounts.length, 1);
  assert.equal(result.demoAccounts[0].username, "demo_admin");
});
