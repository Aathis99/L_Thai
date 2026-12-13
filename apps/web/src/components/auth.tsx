"use client";

import { useState, type FormEvent } from "react";
import { InlineAlert } from "./alert/inline-alert";
import ThemeToggle from "./theme-toggle";
import { Brand, Field } from "./fields";
import type { AuthNotice, DemoAccountInfo } from "../lib/sessions";
import type { Api } from "../lib/types";

export default function Auth({
  setup,
  rememberMeEnabled = false,
  rememberMeDays = 7,
  demoMode = false,
  demoAccounts = [],
  notice = null,
  api,
  onLogin,
}: {
  setup: boolean;
  rememberMeEnabled?: boolean;
  rememberMeDays?: number;
  demoMode?: boolean;
  demoAccounts?: DemoAccountInfo[];
  notice?: AuthNotice | null;
  api: Api;
  onLogin: (created: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [usernameValue, setUsernameValue] = useState("");
  const [passwordValue, setPasswordValue] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setError("");
    if (setup && data.password !== data.confirm) {
      setError("รหัสผ่านทั้งสองช่องไม่ตรงกัน");
      return;
    }
    setBusy(true);
    try {
      if (setup)
        await api("/setup", "POST", {
          name: data.name,
          username: data.username,
          password: data.password,
        });
      await api("/login", "POST", {
        username: data.username,
        password: data.password,
        remember_me: !setup && rememberMeEnabled ? rememberMe : false,
      });
      await onLogin(setup);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "ไม่สามารถเข้าสู่ระบบได้",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth">
      <section className="auth-story">
        <Brand />
        <div className="story-copy">
          <p className="eyebrow">ระบบจัดการโรงงานกระเบื้อง</p>
          <h1>
            ทุกคน ทุกขั้นตอน
            <br />
            เชื่อมงานไว้ที่เดียว
          </h1>
          <p>
            วางรากฐานข้อมูลพนักงานและสิทธิ์การทำงาน
            <br />
            เพื่อเติบโตไปพร้อมกับโรงงานของคุณ
          </p>
          <div className="tile-art" aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => (
              <i key={i} />
            ))}
          </div>
        </div>
        <div className="story-foot">
          <span className="dot" /> LThai Factory{" "}
          <span>ระบบภายใน · ระยะที่ 1</span>
        </div>
      </section>
      <section className="auth-form">
        <div className="auth-theme-toggle"><ThemeToggle /></div>
        <div className="login-box w-full max-w-[360px]">
          <span className="section-tag">
            {demoMode ? "DEMO ENVIRONMENT · ทดลองระบบ" : "PEOPLE & ACCESS"}
          </span>
          <h2>{setup ? "เริ่มต้นระบบของคุณ" : "ยินดีต้อนรับกลับ"}</h2>
          <p className="text-factory-muted">
            {setup
              ? "สร้างบัญชีผู้ดูแลคนแรก เพื่อเริ่มจัดการข้อมูลโรงงาน"
              : demoMode
                ? "ระบบทดลองพร้อมข้อมูลจำลอง 14 เดือน (สมมติ 100%) สามารถทดลองใช้งานและตรวจกราฟได้ครบทุกจุด"
                : "เข้าสู่ระบบเพื่อจัดการข้อมูลและทำงานต่อ"}
          </p>
          {demoMode && !setup && demoAccounts.length > 0 && (
            <div className="auth-demo-card" role="region" aria-label="บัญชีทดลองระบบ">
              <div className="auth-demo-head">
                <strong>บัญชีทดลอง (คลิกเพื่อเติมข้อมูลเข้าสู่ระบบ)</strong>
              </div>
              <div className="auth-demo-list">
                {demoAccounts.map((acc) => (
                  <button
                    key={acc.username}
                    type="button"
                    className="auth-demo-btn"
                    disabled={busy}
                    onClick={() => {
                      setUsernameValue(acc.username);
                      setPasswordValue(acc.password);
                      setError("");
                    }}
                  >
                    <span className="auth-demo-role">
                      <strong>{acc.roleLabel}</strong>
                      <code>{acc.username}</code>
                    </span>
                    <small>{acc.description}</small>
                  </button>
                ))}
              </div>
            </div>
          )}
          {!setup && notice && !error && (
            <InlineAlert
              tone={notice.tone}
              title={notice.title}
              detail={notice.detail}
            />
          )}
          <form onSubmit={submit}>
            {setup && (
              <Field
                name="name"
                label="ชื่อผู้ดูแล"
                required
                autoComplete="name"
              />
            )}
            <Field
              name="username"
              label="ชื่อผู้ใช้"
              required
              autoComplete="username"
              placeholder="เช่น admin หรือรหัสพนักงาน"
              value={usernameValue}
              onChange={(event) => setUsernameValue(event.target.value)}
            />
            <Field
              name="password"
              label="รหัสผ่าน"
              type="password"
              required
              minLength={setup ? 10 : undefined}
              autoComplete={setup ? "new-password" : "current-password"}
              placeholder={
                setup ? "อย่างน้อย 10 ตัวอักษร" : "กรอกรหัสผ่านของคุณ"
              }
              value={passwordValue}
              onChange={(event) => setPasswordValue(event.target.value)}
            />
            {setup && (
              <Field
                name="confirm"
                label="ยืนยันรหัสผ่าน"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
              />
            )}
            {!setup && rememberMeEnabled && (
              <label className="auth-remember-row">
                <input
                  type="checkbox"
                  name="remember_me"
                  checked={rememberMe}
                  onChange={(event) => setRememberMe(event.target.checked)}
                />
                <span>
                  <strong>จดจำอุปกรณ์นี้ (สูงสุด {rememberMeDays} วัน)</strong>
                  <small>เหมาะสำหรับเครื่องส่วนตัว ไม่แนะนำสำหรับคอมพิวเตอร์ส่วนกลาง</small>
                </span>
              </label>
            )}
            {error && (
              <InlineAlert
                tone="error"
                title={setup ? "สร้างผู้ดูแลระบบไม่สำเร็จ" : "เข้าสู่ระบบไม่สำเร็จ"}
                detail={error}
              />
            )}
            <button className="button primary w-full justify-between" disabled={busy}>
              {busy
                ? "กำลังดำเนินการ…"
                : setup
                  ? "สร้างผู้ดูแลและเริ่มใช้งาน"
                  : "เข้าสู่ระบบ"}
              <span aria-hidden="true">→</span>
            </button>
          </form>
          <div className="auth-note">
            {setup
              ? "คุณเป็นผู้ตั้งรหัสผ่านเอง ระบบไม่มีรหัสผ่านเริ่มต้น"
              : "หากลืมรหัสผ่าน ให้ติดต่อผู้ดูแลระบบของโรงงาน"}
          </div>
        </div>
        <div className="auth-version">
          LThai Workspace <span>เวอร์ชัน 0.1</span>
        </div>
      </section>
    </main>
  );
}
