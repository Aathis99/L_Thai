# สถานะงานล่าสุด

อัปเดต: 13 ธันวาคม 2026

## ขึ้นระบบทดลองบน Vercel แล้ว (`https://lthai-demo.vercel.app`) — Vercel Services (`web` + `api`), Neon Postgres (`neondb`), โหมดทดลอง (`DEMO_MODE=true`) และข้อมูลจำลองสมมติ 100% ย้อนหลัง 14 เดือนครบ 8 ขั้นตอน

- พัฒนาและเตรียมโค้ดทั้งหมดบน branch **`new_feature`** (ยังไม่ merge เข้า `main` และไม่แตะระบบหลัก `lthai-docker` พอร์ต `3001`/`5434`) ตามข้อยุติ Q1–Q8 และ [ADR 0023](adr/0023-vercel-services-demo-deployment.md):
  - **โครงสร้าง Vercel Services (`vercel.json`, `apps/api/src/{app,server,runtime-env,vercel}.ts`, `apps/api/package.json`):**
    - รวม Frontend (`apps/web` Next.js 16) และ Backend (`apps/api` Express 5 + `@vercel/functions` `attachDatabasePool`) ภายใต้โปรเจกต์เดียวชื่อ **`lthai-demo`** (`https://lthai-demo.vercel.app`, Node.js 26 LTS, Fluid Compute, ปิด Vercel SSO Protection, ลบโปรเจกต์เก่า `lthai-demo-api` แล้ว)
    - รองรับการรัน ESM (`build:vercel` สร้าง `dist/package.json` `"type": "module"`) และ lazy `export default` บน `apps/api/src/app.ts` โดยไม่กระทบการรัน Docker (`compose.docker.yaml`)
    - เพิ่มเกราะโหมดทดลอง `DEMO_MODE=true` ใน `/api/setup` และ UI (`apps/web/src/lib/sessions.ts`, `apps/web/src/components/{auth,workspace}.tsx`, `apps/web/src/app/globals.css`, `apps/web/tests/demo-mode.test.ts`): แสดงแถบ `DEMO` และปุ่มเติมบัญชีทดลอง 2 บทบาท (`demo_admin` / `demo_staff`) เฉพาะเมื่อเปิด `DEMO_MODE=true` เท่านั้น
  - **สคริปต์สร้างข้อมูลจำลองสมมติ 100% (`npm run demo:seed` — `apps/api/src/demo/{safety,seed-data,seed-command}.ts`, `apps/api/tests/demo-seed.test.ts`):**
    - มีเกราะป้องกัน 2 ชั้น ห้ามรันใส่ฐาน `lthai` หรือพอร์ต `5434` และต้องระบุ `--confirm-db <ชื่อฐาน>` ให้ตรง
    - สร้างข้อมูลสมมติ 100% ครบ 6 ตำแหน่ง, 30 พนักงาน (`DM-001..DM-030`), 4 ผู้ขาย, 4 ดินสี, 16 สีชาร์ตสี + ภาพ WebP, 6 ขนาดกล่อง, 12 แบบกระเบื้อง + ภาพ WebP, คลังทั่วไป 12 รายการ (มี 2 ใกล้หมด + 1 หมดสต็อก), และ 26 รอบผลิตย้อนหลัง 420 วันจนถึงชั่วโมงปัจจุบันครบทั้ง 8 ขั้นตอน × 5 เส้นทาง × 4 ประเภทดิน พร้อมเตากำลังเผา 2 เตา (`เตา 4`, `เตา 8`), ใบ QC ร่าง, และใบโอนร่าง
    - เติมลงฐาน **Neon Postgres (`neon-cerise-harbor` / `neondb` โซน Singapore `ap-southeast-1`)** พร้อมตรวจสอบสมการทั้ง 8 ขั้นตอนผ่าน 100% ครบทั้ง 5 ช่วงเวลา (`today` 7/24 ชม., `week` 5/7 วัน, `month` 7/31 วัน, `quarter` 3/3 เดือน, `year` 12/12 เดือน) และดินทั้ง 4 ชนิด (`แดง`, `ขาว`, `ศิลาแลง`, `สี`)
  - **ผลตรวจสอบสด:** `npm run check` (`0 errors`), `@lthai/api` build ผ่าน, `demo-seed.test.ts` (**3/3 PASS**), `demo-mode.test.ts` + 24h static guard (**PASS**), และทดสอบเบราว์เซอร์จริง E2E บน **`https://lthai-demo.vercel.app`** ผ่านครบทั้งหน้า Login โหมด DEMO, กราฟผู้บริหารทุกปุ่มช่วงเวลา (`วันนี้`/`สัปดาห์นี้`/`เดือนนี้`/`ไตรมาสนี้`/`ปีนี้`), การกรองโดนัทประเภทดิน 4 ชนิด, Drill-down 8 ขั้นตอน, โมดูลหลักทุกโมดูล, Dark Mode, Mobile `375×812` (`0` overflow), `0` AM/PM, สิทธิ์ `demo_staff`, และ `0` console/page/HTTP 5xx errors; ยืนยัน `lthai-docker` (`3001`/`5434`) และ branch `main` คงเดิม 100%
- **ขั้นถัดไป:** เปิดใช้งานและตรวจกราฟทุกจุดได้ที่ **`https://lthai-demo.vercel.app`** ด้วยบัญชี `demo_admin` (`DemoAdmin!2026`) หรือ `demo_staff` (`DemoStaff!2026`); หากต้องการรีเซ็ตข้อมูลจำลองใหม่ในอนาคต สามารถรัน `npm run demo:seed -- --env .env.vercel.local --confirm-db neondb --reset` ได้ทุกเมื่อ; งานยังคงอยู่บน branch `new_feature` ยังไม่ merge เข้า `main` จนกว่าผู้ใช้จะสั่ง

## ขึ้นระบบหลักแล้ว (`lthai-docker` 3001) — ระบบจัดการเลือกพนักงาน 16 จุด (`ตั้งค่าเลือกพนักงาน`, `EmployeePicker`/`EmployeeMultiPicker`, ค้นหาบันทึก 8 โมดูล) และ งานบันทึกโม่ดิน 2 ขั้นตอน (`งานโม่และดินโม่แล้ว`, ภาพรวมผู้บริหาร 8 ขั้นตอน, `GAP-01..03`)

- ผู้ใช้สั่ง commit (`ระบบจัดการเลือกพนักงาน และ งานบันทึกโม่ดิน`), merge `new_feature` เข้า `main`, push ขึ้น `origin`, deploy ขึ้นระบบหลัก `lthai-docker` (`http://127.0.0.1:3001`) และเก็บกวาดชุด QA เรียบร้อยเมื่อ 11 ธันวาคม 2026:
  - **สำรองฐานหลักสดก่อนขึ้นระบบ:** `data/backups/employee-milling-release-20261211-114702/lthai.dump` (`5,405,794` bytes, SHA-256 `F7CD978E16AA8B2971897F1E0B4B28F5018AA68550A5073C8568E1E00AC58E42`, สำเนาไว้ทั้งใน `D:\LThai-ag-fortest\data\backups\` และ `D:\LThai\data\backups\` นอก Git ร่วมกับชุดสำรองก่อน QA `employee-selection-qa-20261211-100600` และ `milling-qa-20261210-143805`)
  - **โค้ดและ deploy:** commit บน `new_feature` (`71b6a24`: `ระบบจัดการเลือกพนักงาน และ งานบันทึกโม่ดิน`) → merge แบบ `--no-ff` เข้า `main` (`13b3584`) → push ทั้ง `main` และ `new_feature` พร้อมซิงก์ `new_feature` ตรงกับ `main` → rebuild และ deploy `lthai-docker` (`api`, `web`) จาก `main` บน `D:\LThai` ผ่านและ healthy ครบทั้ง 3 คอนเทนเนอร์ (`pg`, `api`, `web`) พร้อม migration อัตโนมัติสร้างตาราง `milling_*` และ `employee_selection_*`, auto-grant สิทธิ์ `employee_selection.manage` ให้ `ผู้ดูแลระบบ`, และ Seed นโยบาย 16 จุด + งดแสดง `Dev` และ `ผู้บริหาร` (ไม่ restore ฐาน QA ทับ `lthai`)
  - **ผลตรวจระบบหลักสด:** `GET http://127.0.0.1:3001/` ตอบ `200`, `/api/health` ตอบ `{"ok":true,"database":"postgresql"}`, `/api/employee-selection/policy`, `/api/raw-clay/milling/state`, `/api/executive/overview` ปฏิเสธผู้ไม่เข้าสู่ระบบ `401`; ฐาน `lthai` คงข้อมูลเดิมครบ 100% (`employees=37`, `positions=6`, `products=161`, `qa_users=0`, `milling_docs=0`, `policy_slots=16`, `global_excl=2 [Dev, ผู้บริหาร]`, `admin_emp_sel_perm=true`)
  - **เก็บกวาดชุด QA เรียบร้อย:** ลบ `lthai-milling-qa-qa-{web,api,pg}-1`, volume `lthai-milling-qa_milling_qa_pgdata`, network `lthai-milling-qa_default`, QA images และโฟลเดอร์ `.qa/milling` เหลือเฉพาะ `lthai-docker` (`3001`/`5434`) เป็น stack เดียวของ LThai
- **ขั้นถัดไป:** ใช้งานระบบจัดการเลือกพนักงาน (`บุคลากรและระบบ → ตั้งค่าเลือกพนักงาน`, `EmployeePicker`/`EmployeeMultiPicker`, ค้นหาบันทึก 8 โมดูล), `งานโม่และดินโม่แล้ว` และ `ภาพรวมผู้บริหาร` 8 ขั้นตอนได้ทันทีที่ **`http://127.0.0.1:3001`**; งานพัฒนาหรือแก้ไขรอบถัดไปทั้งหมดทำบน branch `new_feature` (ซิงก์ตรงกับ `main` แล้ว) ใน worktree `d:\LThai-ag-fortest`

## พัฒนาและทดสอบบน Docker QA (`3196`) แล้วบน branch `new_feature` — ระบบตั้งค่านโยบายเลือกพนักงานแบบ 2 ชั้น (`ตั้งค่าเลือกพนักงาน`, 16 จุดลงชื่อ), คอมโพเนนต์กลาง `EmployeePicker` / `EmployeeMultiPicker` และการค้นหาบันทึกตามชื่อ/รหัสพนักงานครบทั้ง 8 โมดูล

- ออกแบบและพัฒนาครบตามข้อยุติ Q1–Q10, [GLOSSARY.md](../GLOSSARY.md) (เพิ่ม 3 คำศัพท์กลาง: `นโยบายเลือกพนักงาน`, `ตำแหน่งที่งดแสดงในงานหน้างาน`, `จุดลงชื่อปฏิบัติงาน`) และ [ADR 0022](adr/0022-employee-selection-policy-and-shared-picker.md) บน branch `new_feature` ใน `d:\LThai-ag-fortest` (ยังไม่แตะ `main` หรือระบบหลัก `lthai-docker` พอร์ต `3001`/`5434`):
  - **ฐานข้อมูล & Policy Engine กลาง (`apps/api/src/employee-selection/{schema,service,routes}.ts`, `apps/api/src/{database,app}.ts`, `apps/api/tests/employee-selection.test.ts`):**
    - เพิ่มตารางแบบ Additive (`employee_selection_policy_meta` พร้อมแฟลก `defaults_seeded` แยกจาก `data_migrations`, `employee_selection_global_exclusions`, `employee_selection_slot_rules`, `employee_selection_slot_positions` พร้อม `ON DELETE CASCADE` ผูกกับ `positions.id`)
    - เพิ่มสิทธิ์ `employee_selection.manage` (auto-grant ให้ `ผู้ดูแลระบบ`), API `GET/PUT /api/employee-selection/policy` และ `GET /api/employee-selection/preview`, บันทึก `audit` ทุกครั้งที่เปลี่ยนแปลง, และ Seed ค่าเริ่มต้น 16 จุดลงชื่อ + ตัด `Dev` และ `ผู้บริหาร` ออกจากการแสดงหน้างานอัตโนมัติ (โดยไม่กระทบหน้าทะเบียน `พนักงาน`, การผูก `บัญชีผู้ใช้` หรือประวัติเก่า)
    - แทนที่ hardcode ใน `shipping` และเชื่อม Policy Engine ครบทั้ง 8 โมดูล (`raw-clay` 3 จุด, `milling` 3 จุด, `pressing` 1 จุด, `glazing` 1 จุด, `qc` 1 จุด, `stock general` 2 จุด, `stock finished` 1 จุด, `shipping` 4 จุด) พร้อมบังคับตรวจซ้ำฝั่ง Backend (`active = 1`, `archived = 0`, position rule) และคง `(ข้อมูลเดิม)` (`allowExistingId`) เฉพาะเอกสารที่ยืนยันแล้ว (ปิดช่องโหว่การยืนยันใบร่างด้วยพนักงานนอกเกณฑ์ใน `raw-clay`/`milling` และปิดช่องโหว่ `active = 0` ใน `stock`/`shipping`)
    - อัปเกรดการค้นหาบันทึก (`q`) ให้ค้นหาชื่อและรหัสพนักงานได้จริงครบทั้ง 8 โมดูล (แก้บั๊ก `glazing` และ `stock/finished` + เพิ่มใน `qc`, `shipping`, `raw-clay`, `milling`, `pressing`) โดยไม่ซ่อนประวัติเก่าของพนักงานที่ปิดใช้งานหรือถูกตัดตำแหน่ง
  - **หน้าเว็บ & คอมโพเนนต์กลาง (`apps/web/src/lib/employee-selection.ts`, `apps/web/src/components/ui/employee-picker.tsx`, `apps/web/src/components/employee-selection/panel.tsx`, `apps/web/src/components/workspace.tsx`, โมดูลทั้ง 8 โมดูล, `apps/web/src/app/globals.css`, `apps/web/tests/employee-selection.test.ts`):**
    - สร้างคอมโพเนนต์กลาง **`EmployeePicker` (แบบที่ 1: Inline Searchable Combobox + Auto-Flip Fixed Popover ภายใน `<dialog>` + Adaptive Bottom Sheet บน Mobile `≤ 640px`, กัน Thai IME, กด `Esc` ปิดเฉพาะรายการไม่ปิด Modal แม่)** และ **`EmployeeMultiPicker` (Selected Chips + ค้นหา + Checkbox Grid 2 คอลัมน์)** แทนที่ช่องเลือกพนักงานปฏิบัติงานครบทั้ง 8 โมดูล
    - เพิ่มเมนู **`บุคลากรและระบบ → ตั้งค่าเลือกพนักงาน`** (`?view=employee-policy`, โหลดแบบ `next/dynamic`) พร้อม Live Preview จำนวนและรายชื่อพนักงานจริงทั้ง 16 จุด, ป้ายเตือน `ยกเว้นเฉพาะจุด` เมื่อ Override ตำแหน่งที่งดแสดง, และเวลาอัปเดตล่าสุดแบบไทย 24 ชม. (`hourCycle: 'h23'`)
- **ชุดสำรองและ Docker QA แยก (ไม่แตะฐานหลัก `lthai`):**
  - **ไฟล์สำรองฐานหลักสด:** `data/backups/employee-selection-qa-20261211-100600/lthai.dump` (`5,405,794` bytes, SHA-256 `D2A7D4F2A7F7AD42DD608E70BD5553EA3AA6579B14C672E70933B2E1346BA290`)
  - **ชุด Docker QA แยก (`lthai-milling-qa`):** อัปเดตและ rebuild `qa-api` + `qa-web` พอร์ต **`3196`/`5496`** ฐาน `lthai_milling_qa` (Seed ครบ 16 จุด + ตัด `Dev`/`ผู้บริหาร` อัตโนมัติ)
  - **ยืนยันฐานหลัก `lthai` (`5434`) คงเดิม 100%:** `employee_selection_slot_rules=NULL`, `employees=37`, `positions=6`
- **ผลตรวจสดครบทุกชุด:** `npm run check` (`0 errors`), `npm run build` (`0 errors`), `npm run test:legacy` (**14/14 PASS**), `@lthai/web` (**208/208 PASS** รวม `employee-selection.test.ts` และ 24h static guard), `@lthai/api` บนฐาน QA `5496` (ผ่านครบทุกชุดที่เกี่ยวข้อง: `employee-selection.test.ts`, `milling.test.ts`, `raw-clay.test.ts`, `sessions.test.ts`, `shipping.test.ts`, `stock.test.ts`, `qc-documents-store.test.ts` **7/7**, `pressing.test.ts` **25/25**, `import.test.ts` **5/5**, `color-chart.test.ts`, `full-8-stage-e2e.test.ts`), และทดสอบเบราว์เซอร์จริง E2E บน `http://127.0.0.1:3196` (**PASS ครบทุก 7 ขั้นตอน, `0` console errors, `0` page errors, `0` unexpected post-login HTTP errors**, พร้อมแก้ช่องว่างไอคอนค้นหาใน `.emp-picker-search-input` และ rebuild `qa-web` แล้ว)
- **ขั้นถัดไป:** พร้อมให้ผู้ใช้ตรวจรับทั้ง **ระบบตั้งค่านโยบายเลือกพนักงาน 16 จุด + `EmployeePicker` + ค้นหาบันทึก** และ **งานโม่ดิน 2 ขั้นตอน + ภาพรวมผู้บริหาร 8 ขั้นตอน** บนชุด Docker QA ที่ **`http://127.0.0.1:3196`** ก่อนสั่งสำรองฐานหลักอีกรอบ → commit/merge `new_feature` เข้า `main` → rebuild/deploy `lthai-docker` (`3001`) (ไม่ restore ฐาน QA ทับ) → ลบชุด QA `lthai-milling-qa`

## พัฒนาและทดสอบครบทั้ง 8 ขั้นตอน + 5 เส้นทาง + 4 ประเภทดินบน Docker QA แล้วบน branch `new_feature` — งานโม่ดิน 2 ขั้นตอน (`งานโม่และดินโม่แล้ว`), ภาพรวมผู้บริหาร 8 ขั้นตอน, แก้ช่องโหว่ภาพรวมผู้บริหาร 3 จุด (`GAP-01..03`) และชุดทดสอบ E2E ครบกระบวนการ

- **ส่วนที่ 1 — งานโม่ดิน 2 ขั้นตอนและขั้นที่ 2 ในภาพรวมผู้บริหาร** (ครบตามข้อยุติ Q1–Q11, [GLOSSARY.md](../GLOSSARY.md) และ [ADR 0021](adr/0021-two-step-milling-and-milled-clay-pool.md) บน branch `new_feature` ใน `d:\LThai-ag-fortest`, ยังไม่แตะ `main` หรือระบบหลัก `lthai-docker` พอร์ต `3001`/`5434`):
  - **ฐานข้อมูล & หลังบ้าน (`apps/api/src/raw-clay/{schema,milling-model,milling-store,store,routes}.ts`, `apps/api/src/executive/{store,metrics}.ts`, `apps/api/tests/{milling,executive}.test.ts`):**
    - เพิ่มตารางแบบ Additive (`milling_documents`, `milling_revisions`, `milling_batch_sources` พร้อม partial unique index ป้องกันใช้ใบเบิกซ้ำ, `milling_requests`) ใน `migrateRawClay(db)` และแชร์ lock `raw_clay_state` ร่วมกันเพื่อป้องกันการแก้พร้อมกันข้ามขั้น
    - รองรับ 3 ประเภทเอกสารโม่ดินภายใต้สิทธิ์ `raw_clay.*` เดิม: `บันทึกผลโม่ดิน (MB-YYYY-NNNNNN)` รวม 1 หรือหลายใบเบิกเข้าโม่ที่ `(ประเภทดิน, สีดิน)` เดียวกันลงกองรวมไม่แยกผู้ขาย + บังคับระบุเหตุผลส่วนต่างเมื่อน้ำหนักหลังโม่ไม่เท่ากับที่เบิก + ตรวจเวลาโม่เสร็จ ≥ เวลาเบิก, `เบิกดินโม่ไปปั๊ม (MI-YYYY-NNNNNN)` 5 ช่องไม่บังคับใบสั่งผลิต, และ `ปรับยอดตรวจนับดินโม่แล้ว (MA-YYYY-NNNNNN)` ตามกติกา Q21
    - เพิ่ม **Integrity Guard** ใน `raw-clay/store.ts` บล็อกการแก้ไขหรือยกเลิกใบ `เบิกเข้าโม่` ที่ถูกผูกกับรายการผลโม่แล้ว (`409 Conflict` พร้อมเลข `MB-...`) และแนบ `millingLink` บนรายการใบเบิกเข้าโม่
    - ขยาย `GET /api/executive/overview` (`executive/{store,metrics}.ts`) เพิ่ม **ขั้นที่ 2 `งานโม่ดิน & ดินโม่แล้ว`** (`stages.milling` + `drilldowns.milling: { piles, batches }`) ใน `Promise.all` เดิมด้วยสมการบัญชีปริมาณตรงกัน 100% (`ขั้น 1 ส่งต่อ === ขั้น 2 รับเข้าโม่`, `opening + received - deducted - transferred === closing`), เพิ่มข้อมูลงานโม่ใน `TrendBucket`, และแก้ `computeShippingWindow` ให้สมการขั้นที่ 8 ตรงกับงานติดตาข่ายด้วย
  - **หน้าเว็บ (`apps/web/src/lib/{raw-clay,raw-clay-milling,workspace-tabs,executive}.ts`, `apps/web/src/components/raw-clay/{milling,panel}.tsx`, `apps/web/src/components/executive/{panel,pipeline-section,charts-section,insights-section}.tsx`, `apps/web/src/app/globals.css`, `apps/web/tests/{milling,executive}.test.ts`):**
    - เพิ่มแท็บที่ 5 **`งานโม่และดินโม่แล้ว`** (`?view=raw-clay&tab=milling`) ใน `รับดินและวัตถุดิบ` พร้อม KPI 3 การ์ด, กองดินโม่แล้วรวมตามประเภทดิน/สีดิน, คิวรอโม่พร้อมเลือกหลายใบมารวมบันทึกผลโม่ในรอบเดียว, ฟอร์มเวลาไทย 24 ชม. (`ชม. 00–23 / นาที 00–59`), คอลัมน์ `สถานะโม่` + ปุ่มลัด `บันทึกผลโม่` บนแท็บ `เบิกเข้าโม่`, และจดจำตัวกรอง 3 ชั้น
    - ขยาย `ภาพรวมผู้บริหาร` เป็น **สายพานบัญชีปริมาณ 8 ขั้นตอน**, ย้ายแถบรอยต่อเปลี่ยนหน่วย (`กก. ⇢ แผ่น`) ไปคั่นหลังขั้นที่ 2, เพิ่ม Drill-down 2 มุมมอง (`รายการผลโม่และเหตุผลส่วนต่าง` และ `สรุปกองดินโม่ตามประเภทดิน`), เพิ่มตัวเลขงานโม่ใน Tooltip กราฟแนวโน้ม, และอัปเดต **ส่งออก Excel (CSV)** ครบทั้ง 8 ขั้นตอนพร้อมตารางรายละเอียดผลโม่ดิน
- **ส่วนที่ 2 — ชุดทดสอบครบ 8 ขั้นตอน (5 เส้นทางผลิต + 4 ประเภทดิน) และการแก้ช่องโหว่ภาพรวมผู้บริหาร 3 จุด (`GAP-01..03`):**
  - สร้างชุดทดสอบ E2E ครบทุกขั้นตอน ([apps/api/tests/full-8-stage-e2e.test.ts](../apps/api/tests/full-8-stage-e2e.test.ts)), สคริปต์ seed ข้อมูลจริงลง QA นอก Git (`.qa/milling/seed-full-8-stage.ts`), และอัปเดตเอกสาร Test Case ([docs/qa/production-line-test-cases.md](qa/production-line-test-cases.md)) เป็น **103 เคส (PASS 103 / FAIL 0 / N/A 0)** ครอบคลุมครบ 5 เส้นทาง (เคลือบตรง `OD`, บรีส 2 รอบ + ติดตาข่าย `OD mesh`, ไม่เคลือบเผาตรง `OD kiln`, ซ่อม/เผาซ้ำ `ODP`, สั่งผลิตเข้าสต็อก `OS` + สต็อกสำเร็จ/คลังทั่วไป) × 4 ประเภทดิน × ข้ามวัน/ระหว่างวัน × ย้อนยอด/ปรับยอด/ยกเลิก/ร่าง × 5 Integrity Guards ข้ามโมดูล
  - แก้ช่องโหว่ภาพรวมผู้บริหารที่ตรวจพบครบทั้ง 3 จุด (`apps/api/src/executive/metrics.ts`, `apps/web/src/lib/executive.ts`, `apps/web/src/components/executive/{pipeline-section,panel,insights-section}.tsx`):
    - **`GAP-01` (เสียเผาบรีสรอบ 1 หายไปจาก `deducted`):** ให้ขั้นที่ 5 (`kiln`) หัก `bisqueOutputs.wastePieces` เข้า `deducted` และส่งต่อเฉพาะ `bisqueGood + normalUnloaded` พร้อมเพิ่มแถว **`เสียเผาบรีส (รอบ 1)`** (`bisque_waste`) ใน `alerts.wasteSummary`
    - **`GAP-02` (แยก 3 เส้นทางในรายละเอียดขั้น 3/4/5):** เพิ่ม `toBisque`/`toUnglazedKiln` ใน `pressing.breakdown`, `fromPressing`/`fromBisque` ใน `glazing.breakdown`, `fromBisque`/`fromUnglazed`/`bisqueGood`/`bisqueWaste` ใน `kiln.breakdown` และแสดงสรุปใต้การ์ดขั้น 3–5 ชัดเจน
    - **`GAP-03` (ป้ายย่อย KPI `ยอดส่งมอบรวม`):** แสดงยอด `จัดส่งใบโอน X (Y กล่อง) · ออเดอร์ QC · เบิกสต็อกตรง` โดยคงค่าหลักย้อนหลังครบถ้วน
- **ชุดสำรองและ Docker QA แยก (ไม่แตะฐานหลัก `lthai`):**
  - **ไฟล์สำรองฐานหลัก:** `data/backups/milling-qa-20261210-143805/lthai.dump` (`5,405,794` bytes, `620` archive lines, SHA-256 `DB94C11F3CDFED3BACE74AAC4C64698EDD1E3AF538843572C2BF9E925EBD3E0A`)
  - **ชุด Docker QA แยก (`lthai-milling-qa`):** `.qa/milling/compose.qa.yaml` + `.env.qa` (พอร์ต **`3196`/`5496`**, ฐาน `lthai_milling_qa`, บัญชี QA ชั่วคราวนอก Git ที่ `.qa/milling/qa-account.txt`: `qa_milling`, seed ข้อมูลครบทั้ง 8 ขั้น + 5 เส้นทาง + 4 ดิน พร้อมใบ QC ทางการ `QC-2569-000001` และใบโอน `T-B1-6912001`/`T-B1-6912002` ให้ผู้ใช้คลิกตรวจรับได้ทันที)
  - **ยืนยันฐานหลัก `lthai` (`5434`) คงเดิม 100%:** `milling_documents=NULL`, `raw_clay_documents=1`, `employees=37`, `tile_products=161`, `users=2`
- **ผลตรวจสดครบทุกชุด:** `npm run check` (`0 errors`), `npm run build` (`0 errors`), `npm run test:legacy` (**14/14 PASS**), `@lthai/web` (**204/204 PASS** รวม `milling.test.ts`, `executive.test.ts` และ 24h static guard), `@lthai/api` บนฐาน QA `5496` (**65/65 PASS** รวม `full-8-stage-e2e.test.ts`, `milling.test.ts`, `executive.test.ts`, `bisque-two-fire.test.ts`, `production-line-bug-hunt.test.ts`, `shipping.test.ts`, `raw-clay*.test.ts`, `stock.test.ts`, `tile-mesh.test.ts`, `qc-documents.test.ts`, **`0` `pg@9` DeprecationWarning**), และทดสอบเบราว์เซอร์จริง E2E บน `http://127.0.0.1:3196` (**PASS ครบทุกหัวข้อ, `0` console errors, `0` page errors, `0` unexpected post-login HTTP errors**, ตรวจครบ 8 ขั้นตอน + Drill-down ทุกขั้น + ตัวกรองดิน 4 ชนิด + ส่งออก CSV + ตัวอย่างพิมพ์ A4 ทั้งใบ QC `QC-2569-000001` (`TC-QC-12`) และใบโอน `T-B1-6912001` + สุ่มตรวจทุกโมดูล `0` AM/PM + Dark Mode + Mobile `375×812` `0` overflow)
- **ขั้นถัดไป:** พร้อมให้ผู้ใช้เปิดตรวจรับข้อมูลจริงครบทั้ง 8 ขั้นตอน, งานโม่ดิน, ใบ QC A4, ใบโอน A4 และภาพรวมผู้บริหารบนชุด Docker QA ที่ **`http://127.0.0.1:3196`** ก่อนสั่งสำรองฐานหลักอีกรอบ → commit/merge `new_feature` เข้า `main` → rebuild/deploy `lthai-docker` (`3001`) (ไม่ restore ฐาน QA ทับ) → ลบชุด QA `lthai-milling-qa`

## ขึ้นระบบหลักแล้ว (`lthai-docker` 3001) — ระบบจัดการ Session & Cookie (`เซสชันและนโยบาย`, `อุปกรณ์ของฉัน`, Sliding Idle/Absolute Timeout, Remember Me, เตะเซสชัน, แจ้งเตือนก่อนหมดเวลา, ซิงก์ข้ามแท็บ) และระบบจดจำสถานะพื้นที่ทำงาน 3 ชั้นทุกโมดูล

- ผู้ใช้สั่ง commit/merge `new_feature` เข้า `main` (`เพิ่มงานงานจัดส่ง ตัวต้นแบบ`), deploy ขึ้นระบบหลัก `lthai-docker` (`http://127.0.0.1:3001`) และเก็บกวาดชุด QA เมื่อ 10 ธันวาคม 2026:
  - **สำรองฐานหลักสดก่อนขึ้นระบบ:** `data/backups/sessions-release-20261210-131516/lthai.dump` (`5,401,072` bytes, SHA-256 `073311C9AF3A78B70DE6AF844A275BF88D9C072C2AF67A5995A2A75A8495B8D2`, สำเนาไว้ทั้งใน `D:\LThai-ag-fortest\data\backups\` และ `D:\LThai\data\backups\` นอก Git ร่วมกับชุดสำรองก่อน QA `sessions-qa-20261210-111857`)
  - **โค้ดและ deploy:** commit บน `new_feature` (`fa1c0cd`: `เพิ่มงานงานจัดส่ง ตัวต้นแบบ`) → merge แบบ `--no-ff` เข้า `main` (`7ae7fdf`) → ซิงก์ `new_feature` ตรงกับ `main` → rebuild และ deploy `lthai-docker` (`api`, `web`) จาก `main` บน `D:\LThai` ผ่านและ healthy ครบทั้ง 3 คอนเทนเนอร์ (`pg`, `api`, `web`) พร้อม migration อัตโนมัติสร้างตาราง `session_policies` (ค่าตั้งต้น Idle `120` นาที, Absolute `12` ชม., Remember Me เปิด `7` วัน / Idle `24` ชม., สูงสุด `3` อุปกรณ์/บัญชี, เตือนก่อนหมด `5` นาที), ขยายตาราง `sessions` และ auto-grant สิทธิ์ `sessions.manage` ให้ `ผู้ดูแลระบบ` (ไม่ restore ฐาน QA ทับ `lthai`)
  - **ผลตรวจระบบหลักสด:** `GET http://127.0.0.1:3001/` ตอบ `200`, `/api/health` ตอบ `{"ok":true,"database":"postgresql"}`, `/api/setup` ตอบ `{"required":false,"remember_me_enabled":true,"remember_me_days":7}`, `/api/sessions`, `/api/sessions/policy`, `/api/sessions/mine`, `/api/shipping/overview` ปฏิเสธผู้ไม่เข้าสู่ระบบ `401` (`code: "session_missing"`); ฐาน `lthai` คงข้อมูลเดิมครบ 100% (`policy_tbl=session_policies`, `idle_min=120`, `abs_hr=12`, `rem_on=true`, `max_dev=3`, `admin_perm=true`, `employees=37`, `products=161`, `box_types=6`, `users=2`, `qa_users=0`)
  - **เก็บกวาดชุด QA เรียบร้อย:** ลบ `lthai-session-qa-qa-{web,api,pg}-1`, volume `lthai-session-qa_session_qa_pgdata`, network `lthai-session-qa_default`, QA images และโฟลเดอร์ `.qa/session-management` เหลือเฉพาะ `lthai-docker` (`3001`/`5434`) เป็น stack เดียวของ LThai
- **ขั้นถัดไป:** ใช้งานระบบจัดการ Session & Cookie (`อุปกรณ์ของฉัน`, `บุคลากรและระบบ → เซสชันและนโยบาย`, Remember Me, แจ้งเตือนก่อนหมดเวลา, ซิงก์ข้ามแท็บ) และการจดจำตำแหน่งหน้า/แท็บ/ตัวกรอง/Pagination 3 ชั้นได้ทันทีที่ **`http://127.0.0.1:3001`**; งานพัฒนาหรือแก้ไขรอบถัดไปทั้งหมดทำบน branch `new_feature` (ซิงก์ตรงกับ `main` แล้ว) ใน worktree `d:\LThai-ag-fortest`

## พัฒนาและทดสอบบน Docker QA แล้วบน branch `new_feature` — ระบบจัดการ Session & Cookie (`เซสชันและนโยบาย`, `อุปกรณ์ของฉัน`, Sliding Idle/Absolute Timeout, Remember Me, เตะเซสชัน, แจ้งเตือนก่อนหมดเวลา, ซิงก์ข้ามแท็บ) และระบบจดจำสถานะพื้นที่ทำงาน 3 ชั้นทุกโมดูล

- ออกแบบและพัฒนาครบตามข้อยุติ Q1–Q10, [GLOSSARY.md](../GLOSSARY.md) และ [ADR 0020](adr/0020-session-policy-and-workspace-persistence.md) บน branch `new_feature` ใน `d:\LThai-ag-fortest` (ยังไม่แตะ `main` หรือระบบหลัก `lthai-docker` พอร์ต `3001`/`5434`):
  - **ฐานข้อมูล & หลังบ้าน (`apps/api/src/sessions/{schema,client-info,service,routes}.ts`, `apps/api/src/{auth,database,app,server}.ts`, `compose.docker.yaml`, `apps/api/tests/sessions.test.ts`):**
    - เพิ่มตาราง `session_policies` (singleton ค่าตั้งต้น: Idle `120` นาที, Absolute `12` ชม., จดจำอุปกรณ์เปิดอยู่ `7` วัน / Idle `24` ชม., สูงสุด `3` อุปกรณ์ต่อบัญชี, เตือนก่อนหมด `5` นาที) และขยายตาราง `sessions` (`id`, `created_at`, `last_seen_at`, `absolute_expires`, `remember_me`, `user_agent`, `device_label`, `ip_address`, `revoked_at`, `revoked_reason`) โดยคงความเข้ากันได้ย้อนหลังกับคอลัมน์ `expires` เดิม
    - เพิ่มสิทธิ์ `sessions.manage` (auto-grant ให้ `ผู้ดูแลระบบ`), API `/api/sessions/{policy,extend,mine,mine/others,mine/:id,:id,user/:userId}`, Throttled Sliding Renewal (ไม่เขียน DB ถี่เกินทุก 60 วินาที), Soft-revoke พร้อมรหัสเหตุผล `401` (`session_idle_expired`, `session_absolute_expired`, `admin_revoked`, `user_revoked`, `evicted_max_sessions`, `password_changed`, `account_disabled`), บันทึก Audit 5 เหตุการณ์ (`เข้าสู่ระบบ`, `เข้าสู่ระบบไม่สำเร็จ`, `ออกจากระบบ`, `ยกเลิกเซสชัน*`, `แก้ไขนโยบายเซสชัน`) และอ่าน Client IP จริงหลัง Next.js Proxy (`TRUST_PROXY=true`) เพื่อแยก Rate Limit ตามเครื่องจริง
  - **หน้าเว็บ Session Lifecycle & Workspace Persistence 3 ชั้น (`apps/web/src/lib/{sessions,session-sync,workspace-state,workspace-tabs}.ts`, `apps/web/src/components/sessions/{panel,my-sessions-dialog,session-warning-dialog}.tsx`, `apps/web/src/components/ui/restored-filter-banner.tsx`, `apps/web/src/components/{auth,workspace}.tsx`, โมดูลตาราง/แท็บทั้ง 10 โมดูล, `apps/web/src/app/globals.css`, `apps/web/tests/{sessions,workspace-state}.test.ts`):**
    - เพิ่ม Checkbox `จดจำอุปกรณ์นี้` + แจ้งเหตุผลหลุดเซสชันบนหน้า Login, หน้าต่างแจ้งเตือนก่อนหมดเวลา 5 นาทีบน Native Top Layer `<dialog>` กด `ต่อเวลาใช้งานต่อ` ได้โดยไม่ปิดฟอร์มที่เปิดค้างอยู่, ซิงก์ Logout/Login/ต่อเวลาข้ามแท็บผ่าน `BroadcastChannel` + `storage` fallback, หน้าต่าง `อุปกรณ์ของฉัน` สำหรับผู้ใช้ทุกคน, และเมนู `บุคลากรและระบบ → เซสชันและนโยบาย` (เวลาไทย 24 ชม. `hourCycle: 'h23'` ทุกจุด)
    - แยกชั้นจำสถานะหน้าจอ 3 ระดับครบทุกโมดูล: (1) URL Query `?view=...&tab=...` รีเฟรชไม่หาย + รองรับปุ่ม Back/Forward + แยกหลายแท็บได้ (2) Browser Storage แยกตาม `user.id` พร้อม TTL เท่ากับ Idle Timeout (120 นาที) สำหรับคำค้นหา ตัวกรอง ช่วงวันที่ และเลขหน้า `PaginationBar` พร้อมแถบแจ้งเตือน `กำลังแสดงผลตามตัวกรองและหน้าตารางที่จดจำไว้ · ล้างค่า` และล้างทันทีเมื่อกด `ล้างค่า` หรือ `ออกจากระบบ` (3) ความถนัดระยะยาวแยกตาม `user.id` สำหรับ `pageSize` และการพับกลุ่ม Sidebar
- **ชุดสำรองและ Docker QA แยก (ไม่แตะฐานหลัก `lthai`):**
  - **ไฟล์สำรองฐานหลัก:** `data/backups/sessions-qa-20261210-111857/lthai.dump` (`5,401,072` bytes, SHA-256 `6EDB9A1D97D8F87A1035482FF25DCDC34F4E48204ED83CA19ECBE4936676BC55`)
  - **ชุด Docker QA แยก (`lthai-session-qa`):** `.qa/session-management/compose.qa.yaml` + `.env.qa` (พอร์ต **`3195`/`5495`**, ฐาน `lthai_session_qa`, บัญชี QA ชั่วคราวเก็บนอก Git ที่ `.qa/session-management/qa-account.txt`: `qa_session`)
  - **ยืนยันฐานหลัก `lthai` (`5434`) คงเดิม 100%:** `policy_tbl=NULL`, `users=2`, `employees=37`, `products=161`
- **ผลตรวจสดครบทุกชุด:** `npm run check` (`0 errors`), `npm run build` (`0 errors`), `npm run test:legacy` (**14/14 PASS**), `@lthai/web` (**199/199 PASS** รวม `sessions.test.ts`, `workspace-state.test.ts` และ 24h static guard), `@lthai/api` บนฐาน QA `5495` (**19/19 PASS**: `sessions.test.ts`, `access.test.ts`, `shipping.test.ts`), และทดสอบเบราว์เซอร์จริง E2E บน `http://127.0.0.1:3195` (**10/10 ขั้นตอนผ่าน, 0 console errors, 0 page errors, 0 unexpected HTTP errors**, ตรวจครบ Remember Me, รีเฟรชไม่หลุดหน้า/แท็บ/Pagination + แถบแจ้งเตือน + ล้างค่า, `history.back()`, อุปกรณ์ของฉันเวลา 24 ชม., เซสชันและนโยบาย + บันทึกนโยบาย + Audit, Dark Mode + Mobile `375×812`, และ Logout)
- **ขั้นถัดไป:** พร้อมให้ผู้ใช้ทดลองใช้งานและตรวจรับบนชุด Docker QA ที่ **`http://127.0.0.1:3195`** ก่อนสั่งสำรองฐานหลักอีกรอบ → commit/merge `new_feature` เข้า `main` → rebuild/deploy `lthai-docker` (`3001`) (ไม่ restore ฐาน QA ทับ) → ลบชุด QA `lthai-session-qa`

## ขึ้นระบบหลักแล้ว (`lthai-docker` 3001) — โมดูล `งานจัดส่ง`, ทะเบียน `ขนาดกล่องบรรจุ` + นำเข้าข้อมูลบรรจุ `161/161` สินค้า, ช่อง `ชื่อลูกค้า` ในใบสั่งผลิต, ขั้นที่ 7 ใน `ภาพรวมผู้บริหาร`, ชุด Test Case 91 เคส และแก้บั๊กสายการผลิต `BUG-01..08`

- ผู้ใช้สั่งนำขึ้นระบบหลัก `lthai-docker` (`http://127.0.0.1:3001`) เมื่อ 10 ธันวาคม 2026 หลังตรวจรับและยืนยันการแก้บั๊กครบทั้ง 8 จุด (`BUG-01..08`) บน Docker QA (`3194`/`5494`):
  - **สำรองฐานหลักสดก่อนขึ้นระบบ:** `data/backups/shipping-release-20261210-095227/lthai.dump` (`5,376,844` bytes, `564` archive lines, SHA-256 `CDC1217710A7F804D1E2BF739E2CDDEBB19510E94713EDABDA9FE46451B685EC`, สำเนาไว้ทั้งใน `D:\LThai-ag-fortest\data\backups\` และ `D:\LThai\data\backups\` นอก Git ร่วมกับชุดสำรองก่อน QA `shipping-qa-20261209-161719`)
  - **โค้ดและ deploy:** commit บน `new_feature` (`d48e00b`) → merge แบบ `--no-ff` เข้า `main` (`c350a95`) → ซิงก์ `new_feature` ตรงกับ `main` → rebuild และ deploy `lthai-docker` (`api`, `web`) จาก `main` บน `D:\LThai` ผ่านและ healthy ครบทั้ง 3 คอนเทนเนอร์ (`pg`, `api`, `web`) พร้อม migration อัตโนมัติสร้างตาราง `box_types`, `shipping_transfers` (รวม `request_payload_hash`), `shipping_transfer_items`, คอลัมน์บรรจุบน `tile_products`, คอลัมน์ `customer_name` บน `pressing_order_groups`/`pressing_orders`, และ auto-grant สิทธิ์ `shipping.{read,create,confirm,void}` ให้ `ผู้ดูแลระบบ`
  - **นำเข้าข้อมูลบรรจุที่อนุมัติลงฐานหลัก `lthai` (ไม่ restore ฐาน QA ทับ):** รัน `npm run catalog:import-packaging -- --apply --confirm-db lthai --actor release-import --file "D:\excel_งาน\เชคข้อมูลกระเบื้อง\รายละเอียดการบรรจุสินค้า (ขนาดกล่อง).md"` สร้างกล่องมาตรฐานใหม่ **6 ขนาด** + อัปเดตสินค้าครบ **161/161 รายการ** (ปรับ `LT-SP32..34` เป็น `300/300` ตามข้อยุติ, ติดขัด `0`, รัน `--dry-run` ซ้ำยืนยัน idempotent `ใหม่ 0 / อัปเดต 0 / คงเดิม 161 / ติดขัด 0`)
  - **ผลตรวจระบบหลักสด:** `GET http://127.0.0.1:3001/` ตอบ `200`, `/api/health` ตอบ `{"ok":true,"database":"postgresql"}`, `/api/shipping/overview`, `/api/shipping/transfers`, `/api/catalog/boxes`, `/api/pressing/order-groups`, `/api/executive/overview` ปฏิเสธผู้ไม่เข้าสู่ระบบ `401`; ฐาน `lthai` คงข้อมูลเดิมครบ 100% (`box_types=6`, `products=161`, `packaged_products=161`, `sp32_34_ok=3`, `shipping_transfers=0`, `has_payload_hash=true`, `admin_shipping_perms=true`, `employees=37`, `colors=90`, `users=2`, `qa_users=0`)
  - **เก็บกวาดชุด QA เรียบร้อย:** ลบ `lthai-shipping-qa-qa-{web,api,pg}-1`, volume `lthai-shipping-qa_shipping_qa_pgdata`, network `lthai-shipping-qa_default`, QA images และโฟลเดอร์ `.qa/shipping-module` เหลือเฉพาะ `lthai-docker` (`3001`/`5434`) เป็น stack เดียวของ LThai
- **ขั้นถัดไป:** ใช้งานโมดูล `งานจัดส่ง`, แท็บ `ขนาดกล่องบรรจุ`, ข้อมูลบรรจุ `161` สินค้า, ช่อง `ชื่อลูกค้า` ในใบสั่งผลิต, และภาพรวมผู้บริหาร 7 ขั้นตอนได้ทันทีที่ **`http://127.0.0.1:3001`**; งานพัฒนาหรือแก้ไขรอบถัดไปทั้งหมดทำบน branch `new_feature` (ซิงก์ตรงกับ `main` แล้ว) ใน worktree `d:\LThai-ag-fortest`

## สร้างชุด Test Case และแก้บั๊กสายการผลิตครบทั้ง 8 จุด (`BUG-01..08`, P1+P2) + ยืนยันผ่านบน Docker QA (`3194`/`5494`) แล้ว

- จัดทำเอกสาร Test Case มาตรฐานครบ **91 เคส ใน 10 หมวด** ([docs/qa/production-line-test-cases.md](qa/production-line-test-cases.md)) และชุดทดสอบล่าบั๊กอัตโนมัติ ([apps/api/tests/production-line-bug-hunt.test.ts](../apps/api/tests/production-line-bug-hunt.test.ts)) จากนั้นแก้ไขบั๊กครบทั้ง **8 จุด (`3` P1 + `5` P2)** บน branch `new_feature` และ rebuild ชุด Docker QA (`lthai-shipping-qa`, พอร์ต `3194`/`5494`) เพื่อทดสอบยืนยันซ้ำ:
  - **Backend (`apps/api/src/shipping/{schema,service}.ts`, `apps/api/src/kiln-workflow/store.ts`):**
    - `BUG-01` (P1): ตรวจวันที่จริงบนปฏิทิน (`isValidCalendarDate`) ใน `parseOptionalDate` และ `parseTimestamp` คืน `400` แทน `500 (22008)` เมื่อส่งวันที่ไม่มีจริงเช่น `2026-02-31`
    - `BUG-02` (P1): เพิ่มคอลัมน์ `shipping_transfers.request_payload_hash` (migration อัตโนมัติแบบ `ADD COLUMN IF NOT EXISTS`) และเทียบ SHA-256 hash ตอน replay `request_id` คืน `409` เมื่อข้อมูลต่างกัน
    - `BUG-03` (P1): คงค่า `existing.packing_market` (`export`/`domestic`) เมื่อ `PUT /shipping/transfers/:id` ไม่ได้ส่งฟิลด์นี้มา
    - `BUG-04` (P2): ตรวจลำดับเวลาระดับนาที `dispatched_at >= transfer_at` และ `received_at >= dispatched_at` (คืน `400` หากย้อนหลัง โดยไม่กระทบการกดปุ่มค่าเริ่มต้นใน UI)
    - `BUG-08` (P2): เปลี่ยน `Promise.all` บน `PoolClient` ใน `kiln-workflow/store.ts` (`loadState`, `readLocked`) เป็น sequential `await` แก้ `pg@9` `DeprecationWarning` หาย 100%
  - **Frontend (`apps/web/src/app/globals.css`, `apps/web/src/components/shipping/panel.tsx`):**
    - `BUG-05` (P2): แก้สีข้อความบน `.auth-story` (`.brand > div > span` `FACTORY MANAGEMENT`, `.eyebrow`, `h1`, `p`, `.story-foot`, `.tile-art`) ให้ใช้สีสว่างคมชัดบนพื้นเขียวเข้มใน Light Mode
    - `BUG-06` (P2): ปรับตัวเลขแท็บ `ทะเบียนใบโอนจัดส่ง (X)` ให้รวม `voidedCount` ตรงกับหัวตาราง `(Y ใบ)` และแสดงยอดใบยกเลิกในการ์ด KPI
    - `BUG-07` (P2): ปรับ `.stock-pill-nav` บน Mobile (`375×812`) ให้พับบรรทัด (`flex-wrap: wrap`) ลด `maxRight` จาก `1261px` เหลือ `320.72px` (`0px` overflow)
  - **ผลยืนยันซ้ำสด:** `npm run check` (`0 errors`), `npm run build` (`0 errors`), `test:legacy` (**14/14 PASS**), `@lthai/web` (**190/190 PASS**), `@lthai/api` (**20/20 PASS**: `production-line-bug-hunt.test.ts` 8/8 + `shipping.test.ts` 1/1 + `kiln-workflow.test.ts` 11/11, Suite X = `NONE`, **`0` `pg@9` DeprecationWarning**), Test Case Catalog **PASS 90 / FAIL 0 / N/A 1**, และ Live Browser QA บน `http://127.0.0.1:3194` (**`0` console error, `0` pageerror, `0` unexpected HTTP error**, ยืนยัน `BUG-04/05/06/07` ผ่านครบ)
  - **สถานะความปลอดภัยฐานข้อมูล:** ลบข้อมูลทดสอบชั่วคราวออกจาก `lthai_shipping_qa` แล้ว (`box_types=6`, `packaged_products=161`, `transfers=2`, `has_payload_hash=true`); ฐานหลัก `lthai` (`5434`) คงเดิม 100% (`box_types=NULL`, `shipping_transfers=NULL`, `qa_users=0`, `products=161`)
- **ขั้นถัดไป:** พร้อมให้ผู้ใช้ตรวจรับโมดูล `งานจัดส่ง`, `ขนาดกล่องบรรจุ`, และภาพรวมสายการผลิตต่อบนชุด Docker QA ที่ **`http://127.0.0.1:3194`** (จากเดิมตรวจแล้ว 10%) ก่อนสั่งสำรองฐานหลักอีกรอบ → commit/merge `new_feature` เข้า `main` → deploy `lthai-docker` (`3001`) + นำเข้าข้อมูลบรรจุ `161` สินค้าลง `lthai` → ลบชุด QA `lthai-shipping-qa`

## พัฒนาและทดสอบบน Docker QA แล้วบน branch `new_feature` — โมดูล `งานจัดส่ง` (`ใบโอนจัดส่ง`), ทะเบียน `ขนาดกล่องบรรจุ` + นำเข้าข้อมูลบรรจุ `161/161` สินค้า, ช่อง `ชื่อลูกค้า` ในใบสั่งผลิต, และขั้นที่ 7 ใน `ภาพรวมผู้บริหาร`

- ออกแบบและพัฒนาครบตามข้อยุติ Q1–Q12, [GLOSSARY.md](../GLOSSARY.md) และ [ADR 0019](adr/0019-shipping-transfer-and-packaging-master.md) บน branch `new_feature` ใน `d:\LThai-ag-fortest` (ยังไม่แตะ `main` หรือระบบหลัก `lthai-docker` พอร์ต `3001`/`5434`):
  - **ข้อมูลหลักกล่องบรรจุ & นำเข้า (`apps/api/src/tile-catalog/{schema,boxes,catalog,routes,import-packaging,import-packaging-command}.ts`, `apps/web/src/{lib/category,lib/tile-catalog,components/category/boxes,components/category/panel,components/pressing/catalog,components/pressing/product-detail-modal}.ts*`):**
    - เพิ่มตาราง `box_types` และคอลัมน์บรรจุรายสินค้าบน `tile_products` (`box_type_id`, `pieces_per_box_domestic`, `pieces_per_box_export`, `packing_note`)
    - เพิ่มแท็บ **`ขนาดกล่องบรรจุ`** ใน `ข้อมูลหลัก → หมวดหมู่` ต่อจาก **`ชาร์ตสี`** (`ทะเบียนกระเบื้อง → ชาร์ตสี → ขนาดกล่องบรรจุ → ทะเบียนประเภทดิน → ช่วงอุณหภูมิ`) พร้อมส่วน `ข้อมูลการบรรจุสินค้า` ในฟอร์มและหน้าต่างรายละเอียดสินค้า
    - เพิ่มคำสั่ง `npm run catalog:import-packaging` (`--dry-run` / `--apply --confirm-db <db>`) นำเข้าจาก `D:\excel_งาน\เชคข้อมูลกระเบื้อง\รายละเอียดการบรรจุสินค้า (ขนาดกล่อง).md` พร้อมปรับ `LT-SP32..34` เป็น `300` ทั้งในและนอกประเทศตามข้อยุติ และยืนยัน idempotent บน QA (`กล่องใหม่ 6`, `อัปเดตสินค้า 161/161`, รันซ้ำ `คงเดิม 161 / อัปเดต 0 / ติดขัด 0`)
  - **ช่อง `ชื่อลูกค้า` บนใบสั่งผลิต (`apps/api/src/pressing/{schema,catalog}.ts`, `apps/web/src/{lib/pressing,components/pressing/order-group-form,components/pressing/orders}.ts*`):**
    - เพิ่ม `customer_name` (ไม่บังคับ) บน `pressing_order_groups` และ `pressing_orders` เพื่อให้ไหลเข้าคิวรอจัดส่งอัตโนมัติและแก้ไขบนหัวใบสั่งได้ตลอด
  - **โมดูล `งานจัดส่ง` & Integrity Guards (`apps/api/src/shipping/{schema,guards,service,routes}.ts`, `apps/api/src/{database,app,kiln-workflow/store,finishing/qc,tile-catalog/mesh,stock/finished}.ts`, `apps/web/src/{lib/shipping,components/shipping/*,components/workspace,components/stock/finished,app/globals}.*`):**
    - เพิ่มเมนู **`งานจัดส่ง`** ต่อท้ายหมวด `สายการผลิต` พร้อมสิทธิ์ `shipping.{read,create,confirm,void}` (auto-grant ให้ `ผู้ดูแลระบบ`)
    - รองรับใบโอน 3 แหล่งที่มา (`order` จากยอดพร้อมส่ง/ติดตาข่าย, `finished_stock` ผูก 1:1 กับ `finished_stock_movements`, และ `manual` สำหรับของค้างคลัง/ตัวอย่าง), เลขที่อัตโนมัติ `T-B1-YYMMNNN` (เปลี่ยน Prefix `T-L1`, `SAMPLE T-B1` ได้), โหมดบรรจุ `ในประเทศ/นอกประเทศ` คำนวณ `กล่อง/เศษชิ้น ↔ ชิ้นรวม` อัตโนมัติพร้อมแก้มือได้, 4 สถานะ (`draft → dispatched → received` และ `voided`), บันทึก `วันที่/เลขที่บิลขาย` และ `วันที่รับสินค้า` ย้อนหลัง, ข้อมูลขนส่งไม่บังคับ, คัดกรองรายชื่อพนักงานลงชื่อตัดตำแหน่ง `Dev` และ `ผู้บริหาร` ออก (ทดลอง), และแบบพิมพ์ใบโอนสินค้า **A4 แนวนอน (`landscape` ตั้งต้น)** ครบ 11 คอลัมน์ + 6 ช่องลงชื่อ
    - ล็อกฝั่ง QC/ติดตาข่าย (`assertShippingOrderBalances`) ห้ามลดยอดต่ำกว่าที่ยืนยันจัดส่งแล้ว และล็อกรายการ `finished_stock_movements` ที่ผูกใบโอนห้ามยกเลิกเดี่ยวจากหน้าสต็อก
  - **ภาพรวมผู้บริหาร ขั้นที่ 7 (`apps/api/src/executive/{store,metrics}.ts`, `apps/web/src/{lib/executive,components/executive/pipeline-section,components/executive/panel}.ts*`):**
    - เพิ่มขั้นที่ 7 **`งานจัดส่ง`** (`stages.shipping` + `drilldowns.shipping`) และแยกไม่นับยอดซ้ำกับรายการเบิกสต็อกสินค้าสำเร็จที่ออกผ่านใบโอน
- **ชุดสำรองและ Docker QA แยก (ไม่แตะฐานหลัก `lthai`):**
  - **ไฟล์สำรองฐานหลัก:** `data/backups/shipping-qa-20261209-161719/lthai.dump` (`5,376,844` bytes, SHA-256 `A10AD5885DE0AFDE9A0B3169FA72E0B0C793CEA46103C763F311AB5525EB94EC`)
  - **ชุด Docker QA แยก (`lthai-shipping-qa`):** `.qa/shipping-module/compose.qa.yaml` + `.env.qa` (พอร์ต **`3194`/`5494`**, ฐาน `lthai_shipping_qa`, บัญชี QA ชั่วคราวเก็บนอก Git ที่ `.qa/shipping-module/qa-account.txt`: `qa_shipping`)
  - **ยืนยันฐานหลัก `lthai` (`5434`) คงเดิม 100%:** `box_table=NULL`, `ship_table=NULL`, `qa_users=0`, `products=161`
- **ผลตรวจสด:** `npm run check` (`0 errors`), `npm run build` (`0 errors`), `npm run test:legacy` (**14/14 PASS**), `@lthai/web` (**190/190 PASS** รวม `shipping.test.ts` และ 24h static guard), `@lthai/api` (**`shipping.test.ts`, `tile-packaging-import.test.ts`, `color-chart.test.ts`, `pressing.test.ts` ผ่านทั้งหมด**), และทดสอบเบราว์เซอร์จริง E2E บน `http://127.0.0.1:3194` (**0 console errors, 0 uncaught page errors, 0 failed post-login requests**, ตรวจครบแท็บขนาดกล่อง 6 ขนาด, ข้อมูลบรรจุในทะเบียนกระเบื้อง, ชื่อลูกค้าในใบสั่งผลิต, คัดกรองพนักงานไม่มี `Dev`/`ผู้บริหาร`, สลับใน/นอกประเทศ, ยืนยันจัดส่ง + บันทึกบิลขาย/รับสินค้าครบ, พิมพ์ A4 แนวนอน 11 คอลัมน์ + 6 ช่องลงชื่อไม่ซ้อน/ไม่ล้นขอบ, ยกเลิกใบโอน, ภาพรวมผู้บริหาร 7 ขั้นตอน, Dark Mode และ Mobile `375×812`)
- **สถานะการตรวจรับของผู้ใช้ (9 ธันวาคม 2026 เวลา 16:55 น.):** ตรวจรับบนชุด QA (`http://127.0.0.1:3194`) ไปแล้วประมาณ **10%** และพักไว้รอตรวจสอบเพิ่มเติมต่อในวันพรุ่งนี้ (**10 ธันวาคม 2026**) — คงชุด Docker QA `lthai-shipping-qa` (`3194`/`5494`) และ branch `new_feature` ไว้ตามเดิม ยังไม่ merge เข้า `main` หรือแตะระบบหลัก `lthai-docker` (`3001`/`5434`)
- **ขั้นถัดไป:** รอผู้ใช้ตรวจสอบโมดูล `งานจัดส่ง`, `ขนาดกล่องบรรจุ` และข้อมูลบรรจุ `161` สินค้าต่อในวันพรุ่งนี้ที่ **`http://127.0.0.1:3194`** แล้วแจ้งจุดปรับเพิ่มเติมหรือยืนยันก่อนสำรองฐานหลักอีกรอบ → commit/merge `new_feature` เข้า `main` → rebuild `lthai-docker` (`3001`) + รัน `catalog:import-packaging --apply --confirm-db lthai` (ไม่ restore ฐาน QA ทับ) → ลบชุด QA `lthai-shipping-qa`

## ขึ้นระบบหลักแล้ว (`lthai-docker` 3001) — ล็อกกรอบหน้าหลัก `ทะเบียนกระเบื้อง` พอดีจอ Desktop (`100dvh`) ไม่ให้มีสกอเม้าส์หน้าหลัก

- ปรับหน้า **`ข้อมูลหลัก → หมวดหมู่ → ทะเบียนกระเบื้อง`** ให้ล็อกกรอบหน้าหลักพอดีจอ Desktop (`≥ 921px`, `100dvh`) แบบเดียวกับหน้า `พนักงาน` ไม่มีสกอเม้าส์ซ้อนที่หน้าหลัก โดยเลื่อนเฉพาะในกรอบตาราง `.catalog-table-wrap` ใต้ Sticky Header (`overscroll-behavior: contain`) และปลดล็อกให้เลื่อนหน้าปกติเมื่อสลับไปแท็บอื่น (`ชาร์ตสี`, `ทะเบียนประเภทดิน`, `ช่วงอุณหภูมิ`) รวมถึงคง Mobile Card (`≤ 860px`) ตามเดิม:
  - **ไฟล์หน้าเว็บ (`apps/web/src/components/{workspace,category/panel,pressing/shared,pressing/catalog}.tsx`, `apps/web/src/app/globals.css`, `apps/web/tests/catalog-ui.test.ts`):**
    - ซิงก์สถานะแท็บ `categoryTab` ระหว่าง `Workspace` กับ `CategoryPanel` และคำนวณ `viewportLocked` ระหว่าง render เพื่อติด `.people-viewport-shell` + `.catalog-viewport-panel` + `.catalog-section` เฉพาะแท็บ `tiles`
    - ต่อห่วงโซ่ flex (`flex: 1 1 0; min-height: 0; overflow: hidden`) ไปยัง `.catalog-table-wrap` (`max-height: none; overflow: auto`) พร้อมตรึงแถบแท็บ, หัวข้อ, ชิปสรุป, แถบตัวกรอง และ `PaginationBar` ให้อยู่กับที่
  - **ผลตรวจสอบสด:** `npm run check` (`0 errors`), `@lthai/web` (**187/187 PASS**), `next build` (`0 errors`), ไม่มีเปลี่ยนแปลง API หรือฐานข้อมูล `lthai`
- **ขั้นถัดไป:** ใช้งานหน้า `หมวดหมู่ → ทะเบียนกระเบื้อง` แบบไม่มีสกอเม้าส์หน้าหลักได้ที่ **`http://127.0.0.1:3001`**; งานพัฒนาหรือแก้ไขรอบถัดไปทั้งหมดทำบน branch `new_feature` (ซิงก์ตรงกับ `main` แล้ว) ใน worktree `d:\LThai-ag-fortest`

## ขึ้นระบบหลักแล้ว (`lthai-docker` 3001) — ระบบเผาบรีส 2 รอบ (`ปั๊ม → เผาบรีส รอบ 1 → ชุบเคลือบ → เผาเคลือบ รอบ 2 → QC`), แยกงานไม่เคลือบเผาตรง, ระบบแนะนำบรีสอัตโนมัติตอนเบิกดินปั๊ม และแก้บั๊ก Dropdown ใบสั่งผลิตหน้าเบิกสต็อก

- ผู้ใช้ตรวจรับฟีเจอร์ **ระบบเผาบรีส 2 รอบ / งานไม่เคลือบเผาตรง / การเบิกดินปั๊มพร้อมระบบแนะนำบรีสอัตโนมัติ** และผลการทดสอบสายการผลิตครบ 9 ขั้นตอนบนชุด Docker QA (`http://127.0.0.1:3192`) แล้วสั่งนำขึ้นระบบหลัก `lthai-docker` (`http://127.0.0.1:3001`) เมื่อ 9 ธันวาคม 2026:
  - **สำรองฐานหลักสดก่อนขึ้นระบบ:** `data/backups/bisque-two-fire-release-20261209-113411/lthai.dump` (`5,369,074` bytes, `547` archive lines, SHA-256 `c367f2500b08886313202729383b57b6de80df41e84cb4a5305bce74ac2183d3`, สำเนาไว้ทั้งใน `D:\LThai-ag-fortest\data\backups\` และ `D:\LThai\data\backups\` นอก Git ร่วมกับชุดสำรองก่อน QA `bisque-qa-20261209-095141`)
  - **โค้ดและ deploy:** commit บน `new_feature` (`d6f869a`) → merge แบบ `--no-ff` เข้า `main` (`927fd5b`) → rebuild และ deploy `lthai-docker` (`api`, `web`) จาก `main` บน `D:\LThai` ผ่านและ healthy ครบทั้ง 3 คอนเทนเนอร์ (`pg`, `api`, `web`) พร้อม migration อัตโนมัติสร้างตาราง `kiln_bisque_outputs`, `tile_catalog_migrations`, คอลัมน์ `tile_bodies.recommend_bisque`, `glazing_batches.bisque_output_id`, และ seed `recommend_bisque = true` ครั้งเดียวให้ 11 รุ่นตาม Q9 (ไม่ restore ฐาน QA ทับ `lthai`)
  - **ผลตรวจระบบหลักสด:** `GET http://127.0.0.1:3001/` ตอบ `200`, `/api/health` ตอบ `{"ok":true,"database":"postgresql"}`, `/api/pressing/orders`, `/api/catalog/state`, `/api/kiln/state`, `/api/finishing/issues` ปฏิเสธผู้ไม่เข้าสู่ระบบ `401`; ฐาน `lthai` คงข้อมูลเดิมครบ 100% (`bisque_table=kiln_bisque_outputs`, `products=161`, `configured_bodies=74`, `recommend_bisque_bodies=11`, `images=72`, `employees=37`, `colors=90`, `users=2`, `qa_users=0`, `orders=0`, `bisque_outputs=0`, `raw_clay_docs=1`, เหลือเฉพาะฐาน `lthai`/`postgres`)
  - **เก็บกวาดชุด QA เรียบร้อย:** ลบ `lthai-bisque-qa-qa-{web,api,pg}-1`, volume `lthai-bisque-qa_bisque_qa_pgdata`, network `lthai-bisque-qa_default`, QA images และโฟลเดอร์ `.qa/bisque-two-fire` เหลือเฉพาะ `lthai-docker` เป็น stack เดียวของ LThai
- **ขั้นถัดไป:** ใช้งานระบบเผาบรีส 2 รอบ, งานไม่เคลือบเผาตรง และหน้าเบิกสต็อกพร้อมระบบแนะนำบรีสอัตโนมัติได้ทันทีที่ **`http://127.0.0.1:3001`**; งานพัฒนาหรือแก้ไขรอบถัดไปทั้งหมดทำบน branch `new_feature` (ซิงก์ตรงกับ `main` แล้ว) ใน worktree `d:\LThai-ag-fortest`

## พัฒนาและทดสอบบน Docker QA แล้วบน branch `new_feature` — ระบบเผาบรีส 2 รอบ (`ปั๊ม → เผาบรีส รอบ 1 → ชุบเคลือบ → เผาเคลือบ รอบ 2 → QC`), แยกงานไม่เคลือบเผาตรง และระบบแนะนำบรีสอัตโนมัติตอนเบิกดินปั๊ม

- ออกแบบและพัฒนาครบตามข้อยุติ Q1–Q9, [GLOSSARY.md](../GLOSSARY.md) และ [ADR 0018](adr/0018-two-fire-bisque-and-issue-time-routing.md) บน branch `new_feature` ใน `d:\LThai-ag-fortest` (ยังไม่แตะ `main` หรือระบบหลัก `lthai-docker` พอร์ต `3001`/`5434`):
  - **ฐานข้อมูล & หลังบ้าน (`apps/api/src/{tile-catalog,pressing,finishing,kiln-prototype,kiln-workflow,qc-documents,executive}/`, `apps/api/tests/bisque-two-fire.test.ts`):**
    - เพิ่ม `tile_bodies.recommend_bisque` (`BOOLEAN NOT NULL DEFAULT false`) พร้อม seed ครั้งเดียวแบบ idempotent ผ่าน `tile_catalog_migrations` ให้ 11 รุ่นตาม Q9 (`LT-W53` เรือบก, `LT-W54` เรือใบ, `LT-428` 2*8 ปกติและหนา 2 ซม., `LT-466` 6*6, `LT-8621`/`LT-8624` 6*6 ตัดมุม, `LT-488` 8*8, `LT-8821`/`LT-8824` 8*8 ตัดมุม, `LT-4812` 8*12)
    - ขยาย `pressing_issues.destination` รองรับ 3 ปลายทาง (`'color' | 'bisque' | 'kiln'`) และแชร์สต็อกดินปั๊มดิบ `(type_id, clay)` ร่วมกันได้ทั้ง 3 ปลายทาง (Q3) พร้อมตรวจความสอดคล้องระดับใบสั่ง (`color` สั่งได้ `color`/`bisque`, `kiln` สั่งได้ `kiln`)
    - เพิ่มตาราง `kiln_bisque_outputs`, แยกแหล่งเข้าเตาเป็น `bisque:<orderId>` (รอบ 1) vs `order:<orderId>` (`stage: 'glaze' | 'unglazed'`), ให้ `unload-summary` บันทึก `บรีสดี/บรีสเสีย` และส่งแผ่นบรีสดีเข้าคิว `งานชุบเคลือบ` (`source_kind='bisque'`) โดยไม่สร้างใบ QC A4 (`LT-PD-S-01`) ในรอบบรีส 1, และรองรับ `glazing_batches.bisque_output_id` ต่อเนื่องเข้าเผาเคลือบรอบ 2 → QC พร้อมอัปเดต `executive/metrics.ts` ไม่ให้นับรอบบรีส 1 ซ้ำใน Stage 5 QC
  - **หน้าเว็บ (`apps/web/src/lib/{bisque-recommendation,kiln,pressing,finishing,tile-catalog,tile-catalog-view}.ts`, `apps/web/src/components/{pressing,finishing,kiln}/`, `apps/web/src/app/globals.css`, `apps/web/tests/bisque-recommendation.test.ts`):**
    - `ทะเบียนกระเบื้อง → ตั้งค่าผลิต`: เปลี่ยนจาก dropdown ล็อกปลายทาง เป็น checkbox **`แนะนำเผาบรีสก่อนชุบ (รอบ 1)`** (ไม่บังคับ) พร้อมป้ายในหน้าดูรายละเอียดสินค้า
    - `ใบสั่งผลิต`: เพิ่มตัวเลือก **`ไม่เคลือบ (เผาตรงรอบเดียวจบ)`** ในช่องเลือกสีเคลือบ (`production_destination='kiln'`)
    - `เบิกดินปั๊ม`: แนะนำอัตโนมัติตาม 3 เกณฑ์ (`ดินแดง`, `สีเคลือบใส`, `recommend_bisque`) พร้อมเหตุผลและปุ่มสลับ 1 คลิก (`ชุบ/เคลือบสีเลย` ↔ `เผาบรีสก่อนชุบ (รอบ 1)`)
    - `งานเตา & ยืนยันเอาออก`: แสดงป้าย `เผาบรีส รอบ 1` / `ไม่เคลือบ (เผาตรง)`, เตือนสีเหลืองแบบไม่บล็อกเมื่อจัดบรีสรวมกับงานเคลือบสีในรางเดียวกัน, และกรอก `แผ่นบรีสดี / แผ่นบรีสแตก-เสีย` ในหน้าต่างยืนยันเอาออกได้ทันที (ค่าเริ่มต้นดีทั้งหมด)
    - `งานชุบเคลือบ`: แสดงแผ่นบรีสดีในคิวรอชุบพร้อมป้าย **`ผ่านบรีสแล้ว (รอบเตา #X)`** และบันทึกชุดชุบต่อเนื่องเข้าเตารอบ 2 ได้ทันที
- **ชุดสำรองและ Docker QA แยก (ไม่แตะฐานหลัก `lthai`):**
  - **ไฟล์สำรองฐานหลัก:** `data/backups/bisque-qa-20261209-095141/lthai.dump` (`5,369,074` bytes, SHA-256 `0cd1a61f1d746188555a2e0decc706342748fa663b27957393704e4957864dbc`)
  - **ชุด Docker QA แยก (`lthai-bisque-qa`):** `.qa/bisque-two-fire/compose.qa.yaml` + `.env.qa` (พอร์ต **`3192`/`5492`**, ฐาน `lthai_bisque_qa`, บัญชี QA ชั่วคราวเก็บนอก Git ที่ `.qa/bisque-two-fire/qa-account.txt`: `qa_bisque`)
  - **ยืนยันระบบหลักสด (`lthai-docker` `3001`/`5434`) คงเดิม 100%:** `bisque_table=NULL`, `orders=0`, `qa_users=0`
- **ผลตรวจสดครบทุกชุด (รวมแก้บั๊ก Dropdown หน้าเบิกสต็อก + E2E สายการผลิตครบวงจรบน QA):**
  - **แก้สาเหตุรากที่พบขณะทดสอบ QA:** ลบ filter `&status=active` (`short_pieces > 0`) ใน `apps/web/src/components/pressing/panel.tsx` เพื่อให้ใบสั่งที่ปั๊มครบ/เกินยอดแล้วยังเลือกได้ใน Dropdown หน้า `สต็อกงานปั๊ม → เบิกสต็อก`, ส่ง `recommend_bisque` ติดกับ `/pressing/types` + รองรับ `type_id` บน `/pressing/orders`, เพิ่ม auto-select ใบสั่ง/แหล่งสต็อกเมื่อมีรายการเดียวใน `inventory.tsx`, และเก็บงานข้อความ UI หลังบรีส (`kiln/panel.tsx`, `summary-card.tsx`, `history.tsx`, `qc-documents/{allocations,repair}-tab.tsx`)
  - **ชุดทดสอบอัตโนมัติ:** `npm run check` (`0 errors`), `npm run build` (`0 errors`), `npm run test:legacy` (**14/14 PASS**), `@lthai/web` (**186/186 PASS** รวม regression test `PressingPanel`), `@lthai/api` (**220/220 non-skipped PASS** บน `lthai_bisque_qa` รวมถึง `bisque-two-fire.test.ts` และ `pressing.test.ts`)
  - **ทดสอบเบราว์เซอร์จริง E2E ครบ 9 ขั้นตอนบน `http://127.0.0.1:3192` (`0` console errors, `0` page errors):**
    1. **ดินดิบ:** เบิกดินขาว `500 กก.` (`RI-2569-000003`) ตัดสต็อก `24,950 → 24,450 กก.` (รวม `65,983 → 65,483 กก.`)
    2. **ใบสั่งผลิต (`#G2 QA-E2E-001`):** ครบ 3 เส้นทาง — `#12 LT-428` ดินแดง+เคลือบใส (`330`), `#13 LT-411` ดินขาว+ชุบตรง (`220`), `#14 LT-466` ดินแดง+ไม่เคลือบเผาตรง (`110`)
    3. **บันทึกยอดปั๊ม:** ปั๊มครบยอดทุกใบ (`short_pieces = 0`)
    4. **เบิกสต็อก:** Dropdown แสดงครบทั้งใบสั่งเก่า (`#10/#11 od_001`) และใหม่ (`#12/#13/#14`), ป้ายแนะนำบรีสขึ้นครบ 3 เหตุผล, แบ่งเบิกกองเดียวกันไป `บรีส 200` (`#8`) + `ชุบตรง 100` (`#9`), ชุบตรง `#13` `200` (`#10`), และไม่เคลือบ `#14` `100` (`#11`)
    5. **งานเตา รอบ 1 (บรีส `#11`):** เผา `200` → เอาออกกรอก `บรีสดี 190 / เสีย 10` → ยืนยัน **ไม่เกิดใบ QC**
    6. **งานชุบเคลือบ:** แผ่นบรีสดี `190` เข้าคิวพร้อมป้าย `ผ่านบรีสแล้ว` → ชุบได้ `185` ดี (`#6`, เสียชุบ `5`) และชุบตรง `#10` ได้ `200` ดี (`#7`)
    7. **งานเตา รอบ 2 (`#19`):** ผสม `185` เคลือบ + `200` เคลือบ + `100` ไม่เคลือบ (ขึ้นคำเตือนสีเหลืองแบบไม่บล็อก) → เอาออกส่ง QC
    8. **ตรวจสอบคุณภาพ (QC) & จัดสรร:** เปิดใบ `QC-2569-000001..003` (`LT-PD-S-01`) ยืนยัน `473 A+ / 12 เสีย` → จัดสรรครบ `473 A+` ให้ `QA-E2E-001`
    9. **ภาพรวมผู้บริหาร & ฐานหลัก:** ตัวเลขสมดุลตรงทั้ง 6 ขั้น และยืนยันฐานหลัก `lthai` (`5434`) คงเดิม 100% (`bisque_table=NULL`, `orders=0`, `qa_users=0`)
- **ขั้นถัดไป:** รอผู้ใช้ทดลองใช้งานและตรวจรับระบบเผาบรีส 2 รอบ + งานไม่เคลือบเผาตรงที่ **`http://127.0.0.1:3192`** แล้วแจ้งจุดปรับเพิ่มเติมหรือยืนยันก่อนสำรองฐานหลักอีกรอบ → commit/merge `new_feature` เข้า `main` → rebuild `lthai-docker` (`3001`) → ลบชุด QA `lthai-bisque-qa`

## ขึ้นระบบหลักแล้ว (`lthai-docker` 3001) — ใบสั่งผลิตหลายรายการ (`pressing_order_groups`) และนำเข้าตั้งค่าผลิตกระเบื้อง 73 รายการ (รวมพร้อมใช้งาน `74` สินค้า)

- ผู้ใช้ตรวจรับฟีเจอร์ **ใบสั่งผลิตหลายรายการ** และ **ชุดตั้งค่าผลิตกระเบื้อง 74 สินค้า** บนชุด Docker QA (`http://127.0.0.1:3191`) และสั่งนำขึ้นระบบหลัก `lthai-docker` (`http://127.0.0.1:3001`) เมื่อ 9 ธันวาคม 2026:
  - **สำรองฐานหลักสดก่อนขึ้นระบบ:** `data/backups/tile-prod-multi-order-release-20261209-083523-272/lthai.dump` (`5,363,393` bytes, `537` archive lines, SHA-256 `4CAE9B3AD940FF4BC4778973037E81C4B52C19D656E47F9D0DD8C98C40648A39`, สำเนาไว้ทั้งใน `D:\LThai-ag-fortest\data\backups\` และ `D:\LThai\data\backups\` นอก Git ร่วมกับชุดสำรองก่อน QA `tile-prod-settings-qa-20261208-102657-973`)
  - **โค้ดและ deploy:** commit บน `new_feature` (`71f21f7`) → merge แบบ `--no-ff` เข้า `main` (`4405785`) → rebuild และ deploy `lthai-docker` (`api`, `web`) จาก `main` บน `D:\LThai` ผ่านและ healthy ครบทั้ง 3 คอนเทนเนอร์ (`pg`, `api`, `web`) พร้อม migration อัตโนมัติสร้างตาราง `pressing_order_groups` และคอลัมน์ `pressing_orders.group_id` / `line_no`
  - **นำเข้าตั้งค่าผลิตที่อนุมัติลงฐานหลัก `lthai` (ไม่ restore ฐาน QA ทับ):** รัน `npm run catalog:import-production-settings -- --apply --confirm-db lthai --actor release-import --file "D:\excel_งาน\เชคข้อมูลกระเบื้อง\เตรียมใส่ตั้งค่ากระเบื้อง.md"` สร้างใหม่ **73 รายการ** + คงเดิม **1 รายการ** (`#1 LT-411`) + ข้ามข้อมูลไม่ครบ **87 รายการ** (`0` ติดขัด, บันทึก `audit #276`, รัน `--dry-run` ซ้ำยืนยัน idempotent `สร้างใหม่ 0 / คงเดิม 74`)
  - **ผลตรวจระบบหลักสด:** `GET http://127.0.0.1:3001/` ตอบ `200`, `/api/health` ตอบ `{"ok":true,"database":"postgresql"}`, `/api/pressing/order-groups` และ `/api/catalog/state` ปฏิเสธผู้ไม่เข้าสู่ระบบ `401`, ฐาน `lthai` คงข้อมูลเดิมครบ 100% (`groups_table=pressing_order_groups`, `products=161`, `configured_products=74`, `unconfigured_products=87`, `bodies=74` ทุกตัว `rest_days=0` และ `destination='color'`, `images=72`, `profiles=3`, `order_groups=0`, `orders=0`, `employees=37`, `colors=90`, `users=2`, `qa_users=0`, เหลือเฉพาะฐาน `lthai`/`postgres`)
  - **เก็บกวาดชุด QA เรียบร้อย:** ลบ `lthai-prod-set-qa-qa-{web,api,pg}-1`, volume `lthai-prod-set-qa_prod_set_qa_pgdata`, network `lthai-prod-set-qa_default`, QA images และโฟลเดอร์ `.qa/tile-prod-settings` เหลือเฉพาะ `lthai-docker` เป็น stack เดียวของ LThai
- **ขั้นถัดไป:** ใช้งาน **ใบสั่งผลิตหลายรายการ** (`สายการผลิต → งานปั๊ม → ใบสั่งผลิต`) และ **ตั้งค่าผลิตกระเบื้อง 74 รายการ** (`ข้อมูลหลัก → หมวดหมู่ → ทะเบียนกระเบื้อง`) ได้ทันทีที่ **`http://127.0.0.1:3001`** (และใช้ `npm run catalog:import-production-settings` เพื่อเติมตั้งค่าผลิตชุดใหม่ในอนาคต); งานพัฒนาหรือแก้ไขรอบถัดไปทั้งหมดทำบน branch `new_feature` (ซิงก์ตรงกับ `main` แล้ว) ใน worktree `d:\LThai-ag-fortest`

## พัฒนาและทดสอบบน Docker QA แล้วบน branch `new_feature` — ใบสั่งผลิตหลายรายการ (`pressing_order_groups`) + นำเข้าตั้งค่าผลิตกระเบื้องแบบชุด (`74` ตั้งค่าแล้ว / `87` ข้ามข้อมูลไม่ครบ)

- **1) ฟีเจอร์ใบสั่งผลิตหลายรายการ (`งานปั๊ม → ใบสั่งผลิต`) ตามข้อยุติ Q1–Q6, [GLOSSARY.md](../GLOSSARY.md) และ [ADR 0017](adr/0017-multi-item-production-orders.md):**
  - **ฐานข้อมูล & หลังบ้าน (`apps/api/src/pressing/{schema,catalog,routes}.ts`, `apps/api/tests/{pressing-order-groups,pressing}.test.ts`):**
    - เพิ่มตารางหัวเอกสาร `pressing_order_groups` (`id`, `purpose`, `customer_reference`, `note`, `created_by`, `created_at`) และเพิ่มคอลัมน์ `group_id` (nullable) + `line_no` + index บน `pressing_orders` คงความเข้ากันได้ย้อนหลัง 100% กับ 8 ตาราง FK, งานเตา (`order:<id>`), ใบ QC A4 (`LT-PD-S-01`), ติดตาข่าย, สต็อกสำเร็จ และผู้บริหาร
    - เพิ่ม API ชุดใบสั่งผลิต `/api/pressing/order-groups` (`GET` แบ่งหน้าพร้อมรายการย่อยและสรุประดับใบสั่ง+รายการ, `POST` บันทึก 1–50 รายการใน Transaction เดียวพร้อม `request_id` idempotency และ rollback ทั้งชุดหากมีบรรทัดผิด, `POST /:id/items` เพิ่มรายการเข้าใบสั่งเดิม, `PUT /:id` แก้หมายเหตุได้ตลอดและแก้เลขอ้างอิงได้เมื่อยังไม่เริ่มปั๊ม/เบิก, `DELETE /:id` ลบทั้งชุดเมื่อยังไม่ถูกใช้) และให้ `DELETE /api/pressing/orders/:id` ลบหัวกลุ่มอัตโนมัติเมื่อลบรายการสุดท้ายออก
  - **หน้าเว็บ (`apps/web/src/lib/pressing.ts`, `apps/web/src/components/pressing/{order-group-form,orders,panel}.tsx`, `apps/web/src/app/globals.css`, `apps/web/tests/pressing-order-groups.test.ts`):**
    - สร้างหน้าต่าง **`OrderGroupForm`** สำหรับสร้างใบสั่งผลิต 1–50 รายการพร้อมกัน (และใช้เพิ่มรายการเข้าใบสั่งเดิม) แยกหัวใบสั่งกับรายการย่อยที่ห่อด้วย `React.memo`, มีปุ่ม **คัดลอกบรรทัด**, คำนวณยอดสั่งปั๊ม+ตร.ม. รายบรรทัดและสรุปยอดรวมทั้งใบใน `.modal-foot`, และแจ้งเตือนสีเหลืองเมื่อมี `(สินค้า/ดิน/สีดิน/สีเคลือบ)` ซ้ำในใบเดียวกัน (ไม่บล็อกตาย)
    - ปรับแท็บ `ใบสั่งผลิต` ให้แสดงมุมมอง **`ตามใบสั่ง`** แบบการ์ดพับ/ขยายดูรายการย่อยเป็นค่าเริ่มต้น (พร้อมปุ่ม `ขยายทั้งหมด/พับทั้งหมด`, `เพิ่มรายการ`, `แก้หัวใบสั่ง`, `ลบทั้งใบ` และปุ่ม `บันทึกยอด`/`เปิด` รายบรรทัด) สลับเป็นมุมมอง **`รายรายการ`** ได้ตลอด, แสดงป้าย **`รายการที่ X/N`** บนบรรทัดในชุดหลายรายการ, และอัปเดต KPI strip แยกชัดระหว่างจำนวน `ใบ` กับจำนวน `รายการ` ค้างปั๊ม
- **2) เครื่องมือนำเข้าตั้งค่าผลิตกระเบื้องแบบชุด (`npm run catalog:import-production-settings`) บน branch `new_feature`:**
  - **หลังบ้าน & CLI (`apps/api/src/tile-catalog/{import-production-settings,import-production-settings-command}.ts`, `apps/api/tests/tile-production-settings-import.test.ts`, `apps/api/package.json`, `package.json`):**
    - แปลงตาราง MarkItDown จากไฟล์ `D:\excel_งาน\เชคข้อมูลกระเบื้อง\เตรียมใส่ตั้งค่ากระเบื้อง.md` (161 แถว, แมปคอลัมน์ `จำนวนไม้ต่อแผ่น` เป็น `จำนวนแผ่นต่อไม้` / `pieces_per_rack` ตาม `GLOSSARY.md`) และแยกแยะรหัสสินค้าที่ซ้ำกันด้วย `ติดตาข่าย` (`mounting_type = 'mesh'`) และ `หนา 2 cm.` (`thickness_mm = 20`) อย่างแม่นยำ 100%
    - สร้าง `แบบดินปั๊ม` (`tile_bodies`) แบบ 1:1 ต่อสินค้า (`<รหัส> · <ชื่อ>` และเติม `(ติดตาข่าย)` ให้ `#67 LT-F01` เพื่อไม่ชนกับ `#48`) โดยเรียกใช้ `saveProductProduction` ตัวเดิมภายใต้ transaction เดียว, บังคับ `--confirm-db <ชื่อฐาน>`, บันทึก `audit` (`นำเข้าตั้งค่าผลิตกระเบื้องแบบชุด`), คงรายการเดิมที่ค่าตรงกัน (`#1 LT-411`) และไม่แตะ `pressing_types` เดิม `#6/#7` ที่ไม่ได้ผูก `body_id`
    - กำหนดค่าเริ่มต้นอัตโนมัติ `วันพัก = 0 วัน`, `ปลายทางเบิก = ชุบ/เคลือบสี (color)` และข้าม 87 รายการที่ขีด `-` ไว้
- สำรองฐานหลักสดและเปิดชุด Docker QA แยกแล้ว (ไม่แตะระบบหลัก `lthai-docker` หรือฐานหลัก `lthai`):
  - **ไฟล์สำรองฐานหลัก:** `data/backups/tile-prod-settings-qa-20261208-102657-973/lthai.dump` (`5,363,393` bytes, `537` archive lines, SHA-256 `430839D5F4305EE8099773A427F74F041B53DC8873947D462732F6AA3E88E185`)
  - **ชุด Docker QA แยก (`lthai-prod-set-qa`):** รันจาก `.qa/tile-prod-settings/compose.qa.yaml` + `.qa/tile-prod-settings/.env.qa` (พอร์ต `3191`/`5491`, ฐาน `lthai_prod_set_qa`, บัญชี QA ชั่วคราวเก็บนอก Git ที่ `.qa/tile-prod-settings/qa-account.txt`: `qa_prod_set`)
  - **สถานะฐาน QA (`lthai_prod_set_qa`):** มีตาราง `pressing_order_groups` พร้อมใช้งาน, นำเข้าตั้งค่าผลิตแล้ว `74` สินค้า (`สร้างใหม่ 73 + คงเดิม 1`, ข้ามไม่ครบ `87`, รูปภาพครบ `72`, `order_groups = 0`, `order_lines = 0` พร้อมให้ผู้ใช้ทดสอบเปิดใบสั่งจริง), `GET http://127.0.0.1:3191/api/health` ตอบ `{"ok":true,"database":"postgresql"}` และ `/api/pressing/order-groups` ปฏิเสธผู้ไม่เข้าสู่ระบบ `401`
  - **ยืนยันฐานหลัก `lthai` คงเดิม 100%:** `groups_table=NULL`, `products=161`, `configured_products=1`, `bodies=1`, `images=72`, `orders=0`, `users=2`, `qa_users=0`, `max_audit_id=275`
- **ผลตรวจสด:** `npm run check` (`0 errors`), `npm run build` (`@lthai/api` + `@lthai/web` ผ่าน `0 errors`), `npm run test:legacy` (**14/14 PASS**), `@lthai/api` (**219/219 non-skipped PASS** บน `lthai_prod_set_qa` รวมถึง `pressing-order-groups.test.ts`, `pressing.test.ts` 26/26, `tile-production-settings-import.test.ts` 4/4 และ `kiln-prototype-store.test.ts` 4/4, ข้าม 9 opt-in เดิม), `@lthai/web` (**183/183 PASS** รวม `pressing-order-groups.test.ts` และ 24h static guard), และ Docker QA (`qa-pg`, `qa-api`, `qa-web`) rebuild ผ่านและ healthy ครบทั้ง 3 คอนเทนเนอร์
- **ขั้นถัดไป:** รอผู้ใช้ทดลองใช้งานทั้ง **74 ค่าตั้งค่าผลิตกระเบื้อง** และ **ฟีเจอร์ใบสั่งผลิตหลายรายการ** บนชุด QA ที่ **`http://127.0.0.1:3191`** (`งานปั๊ม → ใบสั่งผลิต`) แล้วแจ้งจุดปรับเพิ่มเติมหรือยืนยันก่อนสำรองฐานหลักอีกรอบ → commit/merge `new_feature` เข้า `main` → rebuild `lthai-docker` (`3001`) + รัน `npm run catalog:import-production-settings -- --apply --confirm-db lthai` (ไม่ restore ฐาน QA ทับ) → ลบชุด QA `lthai-prod-set-qa`

## ขึ้นระบบหลักแล้ว (`lthai-docker` 3001) — รูปภาพหน้าตากระเบื้อง (WebP ≤ 256 KiB) และนำเข้าชุดภาพจริง 72 สินค้าใน `ข้อมูลหลัก → หมวดหมู่ → ทะเบียนกระเบื้อง`

- ผู้ใช้ตรวจรับฟีเจอร์รูปภาพหน้าตากระเบื้องและชุดภาพจริง 72 สินค้าบนชุด Docker QA (`http://127.0.0.1:3192`) และสั่งนำขึ้นระบบหลัก `lthai-docker` (`http://127.0.0.1:3001`) เมื่อ 7 ธันวาคม 2026:
  - **สำรองฐานหลักสดก่อนขึ้นระบบ:** `data/backups/tile-image-release-20261207-155039-982/lthai.dump` (`2,610,633` bytes, `533` archive entries, SHA-256 `504DC3C73D2D01839B634C09CB35C7B994DD5AB22D3EBBD362D5C44F3AED038C`, สำเนาไว้ทั้งใน `D:\LThai-ag-fortest\data\backups\` และ `D:\LThai\data\backups\` นอก Git ร่วมกับชุดสำรองก่อน QA `tile-image-qa-20261207-145806-943`)
  - **โค้ดและ deploy:** commit บน `new_feature` (`9932197`) → merge แบบ `--no-ff` เข้า `main` (`9ebf5fe`) → rebuild และ deploy `lthai-docker` (`api`, `web`) จาก `main` บน `D:\LThai` ผ่านและ healthy ครบทั้ง 3 คอนเทนเนอร์ (`pg`, `api`, `web`)
  - **นำเข้าชุดภาพที่อนุมัติลงฐานหลัก `lthai` (ไม่ restore ฐาน QA ทับ):** รัน `npm run catalog:import-images -- --apply --confirm-db lthai --dir "D:\ภาพงาน\ภาพชาต์สี\รหัสกระเบื้องและผนัง"` นำเข้าสำเร็จ **72 สินค้า** (`8,200.9 KiB` → **`2,352.0 KiB`** WebP, เฉลี่ย `32.7 KiB/รูป`, สูงสุด `62.4 KiB` / `63,874` bytes, บันทึก `audit #273`)
  - **ผลตรวจระบบหลักสด:** `GET http://127.0.0.1:3001/` ตอบ `200`, `/api/health` ตอบ `{"ok":true,"database":"postgresql"}`, `/api/catalog/state` และ `/api/catalog/products/72/image` ปฏิเสธผู้ไม่เข้าสู่ระบบ `401`, ฐาน `lthai` คงข้อมูลเดิมครบ 100% (`products=161`, `tile_product_images=72/72 WebP`, `employees=37`, `users=2`, `qa_users=0`, `colors=90`, คงประวัติล่าสุดของ `athis` `#271–#272`, เหลือเฉพาะฐาน `lthai`/`postgres`)
  - **เก็บกวาดชุด QA เรียบร้อย:** ลบ `lthai-tile-img-qa-qa-{web,api,pg}-1`, volume `lthai-tile-img-qa_tile_img_qa_pgdata`, network `lthai-tile-img-qa_default`, QA images และโฟลเดอร์ `.qa/tile-product-image` เหลือเฉพาะ `lthai-docker` เป็น stack เดียวของ LThai
- **ขั้นถัดไป:** ใช้งานฟีเจอร์รูปภาพหน้าตากระเบื้องพร้อมภาพจริงทั้ง 72 สินค้าได้ที่ **`http://127.0.0.1:3001`** (`ข้อมูลหลัก → หมวดหมู่ → ทะเบียนกระเบื้อง` กดชิป **`มีรูป 72`** หรืออัปโหลด/เปลี่ยน/ลบรูปเพิ่มเติมได้ทันที และใช้ `npm run catalog:import-images` เพื่อเติมภาพชุดใหม่ในอนาคต); งานพัฒนาหรือแก้ไขรอบถัดไปทั้งหมดทำบน branch `new_feature` (ซิงก์ตรงกับ `main` แล้ว) ใน worktree `d:\LThai-ag-fortest`

## พัฒนาและทดสอบบน Docker QA แล้วบน branch `new_feature` — รูปภาพหน้าตากระเบื้อง (1 รูปต่อสินค้า, บีบอัด 2 ชั้น WebP ≤ 256 KiB) ใน `ข้อมูลหลัก → หมวดหมู่ → ทะเบียนกระเบื้อง`

- พัฒนาฟีเจอร์แนบ **รูปภาพหน้าตาของกระเบื้อง** (สูงสุด 1 รูปต่อสินค้า, เว้นว่างได้) บน branch `new_feature` ตามข้อยุติ Q1–Q5 และแผนพัฒนาที่อนุมัติแล้ว โดยยังไม่แตะ `main` หรือระบบหลัก `lthai-docker` (`3001`/`5434`):
  - **หลังบ้าน & ฐานข้อมูล (`apps/api/src/tile-catalog/{schema,images,catalog,routes}.ts`, `apps/api/src/app.ts`, `apps/api/tests/tile-product-images.test.ts`):**
    - เพิ่มตารางแยก 1:1 `tile_product_images` (`product_id PK REFERENCES tile_products(id) ON DELETE CASCADE`, บังคับขนาด `≤ 256 KiB`)
    - เพิ่มโมดูลบีบอัดด้วย `sharp` (ตรวจ magic bytes, กัน APNG/animated, auto-orient ตาม EXIF, ย่อด้านยาวสุด `≤ 1200px` ไล่ระดับจนได้ **WebP ≤ 256 KiB**)
    - เพิ่ม endpoint `/api/catalog/products/:id/image` (`GET` สิทธิ์ `pressing.read` พร้อม `ETag` + `Cache-Control: private, max-age=60` + `304`, `PUT`/`DELETE` สิทธิ์ `pressing.manage` พร้อมบันทึก `audit`) และให้ `GET /api/catalog/state` ส่งเฉพาะ `has_image` + `image_updated_at` (ไม่โหลดไบต์ภาพใน JSON)
  - **หน้าเว็บ (`apps/web/src/lib/{image-upload,tile-catalog,tile-catalog-view}.ts`, `apps/web/src/components/pressing/{tile-product-image,catalog,product-detail-modal,shared}.tsx`, `apps/web/src/app/globals.css`, `GLOSSARY.md`):**
    - ย่อภาพความละเอียดสูงฝั่งเบราว์เซอร์ผ่าน Canvas ก่อนส่งเมื่อเกิน `1600px` หรือ `2 MiB`
    - แสดง Thumbnail `44×44px` (`loading="lazy"`) หน้าชื่อสินค้าในตาราง 7 คอลัมน์เดิม + Lightbox ขยายภาพ + ชิปสรุป **`มีรูป X`** คลิกกรองด่วนได้
    - รองรับอัปโหลด/เปลี่ยน/ลบรูปทั้งจาก **ปุ่มด่วนใน `รายละเอียดสินค้า`** (พร้อมยืนยันก่อนลบ) และ **ในฟอร์ม `เพิ่ม/แก้ไขสินค้า`**
- สำรองฐานหลักสดและเปิดชุด Docker QA แยกแล้ว (ไม่แตะระบบหลัก `lthai-docker` หรือฐานหลัก `lthai`):
  - **ไฟล์สำรองฐานหลัก:** `data/backups/tile-image-qa-20261207-145806-943/lthai.dump` (SHA-256 `0A386D6C6723AF5577888FFFD13B3F54159BAC4B81406C0E8507927901127FAB`)
  - **ชุด Docker QA แยก (`lthai-tile-img-qa`):** รันจาก `.qa/tile-product-image/compose.qa.yaml` + `.qa/tile-product-image/.env.qa` (พอร์ต `3192`/`5492`, ฐาน `lthai_tile_img_qa`, บัญชี QA ชั่วคราวเก็บนอก Git ที่ `.qa/tile-product-image/qa-account.txt`: `qa_tile_img`) ยืนยันฐานหลัก `lthai` คงเดิม 100% (`qa_users=0`, `prod_img_table=NULL`, `products=161`)
- **ผลตรวจสด:** `npm run check` (`0 errors`), `apps/api/tests/tile-product-images.test.ts` (**2/2 PASS** บน `lthai_tile_img_qa`), `npm run test --workspace=@lthai/web` (**180/180 PASS**), `next build` (ผ่าน), Docker QA build ผ่านและ healthy, และตรวจเบราว์เซอร์จริง E2E บน `http://127.0.0.1:3192` (**0 console errors, 0 uncaught page errors, 0 failed post-login requests**, ภาพทดสอบ `2,029,585` bytes ถูกย่อฝั่งเว็บเหลือ `453,676` bytes และบีบอัดฝั่ง API เหลือ **`98,922` bytes / 96.6 KiB**, ทดสอบครบอัปโหลด/ดูขยาย/กรอง `มีรูป`/เปลี่ยนรูป/ลบรูป/Dark Mode และ Mobile `375×812` `0px` overflow)
- **นำเข้าชุดภาพจริงเข้าฐาน QA (`lthai_tile_img_qa`) แล้ว 72 สินค้า (`apps/api/src/tile-catalog/{import-images,import-images-command}.ts`, `apps/api/tests/tile-image-import.test.ts`, คำสั่ง `npm run catalog:import-images`):**
  - สแกน `D:\ภาพงาน\ภาพชาต์สี\รหัสกระเบื้องและผนัง` (92 ไฟล์ `.jpg`) ตามข้อยุติ Q1–Q5: ยึด `Glazed Wall Tile` สำหรับ 9 รหัส `LT-W` ที่ซ้อนกับ `Unglazed`, เลือก `White Blue Green` ให้ `LT-G400`/`LT-G500`, ข้ามไฟล์ซ้ำ/สำเนา `(2)` รวม 19 ไฟล์, ข้าม `LT-W 31.jpg` ที่ไม่มีในทะเบียน 1 ไฟล์ และเว้น `LT-G511` ว่างไว้
  - รัน `--apply --confirm-db lthai_tile_img_qa --clear-product-ids 1` นำเข้าสำเร็จ **72 สินค้า** พร้อมล้างภาพทดสอบเก่า `#1 LT-411` ออก (ขนาดรวมต้นฉบับ `8,200.9 KiB` → บีบอัด WebP เหลือ **`2,352.0 KiB`**, เฉลี่ย **`32.7 KiB/รูป`**, สูงสุด **`62.4 KiB`**, บันทึก `audit #284`)
  - ยืนยันผลตรวจสด: `npm run check` (`0 errors`), `npm run build --workspace=@lthai/api` (ผ่าน), `tile-image-import.test.ts` + `tile-product-images.test.ts` (**5/5 PASS**), ตรวจหน้าเว็บจริงที่ `http://127.0.0.1:3192` พบชิป **`มีรูป 72`**, ภาพย่อ + Lightbox โหลดครบ `0` console/page/network errors และยืนยันฐานหลัก `lthai` (`5434`) คงเดิม 100% (`img_table=NULL`, `products=161`)
- **ขั้นถัดไป:** รอผู้ใช้ทดลองใช้งานและตรวจรับฟีเจอร์รูปกระเบื้องพร้อมภาพจริงทั้ง 72 สินค้าที่ **`http://127.0.0.1:3192`** แล้วแจ้งจุดปรับเพิ่มเติมหรือยืนยันก่อนสำรองฐานหลักอีกรอบ → commit/merge `new_feature` เข้า `main` → rebuild `lthai-docker` (`3001`) → รัน `catalog:import-images --apply --confirm-db lthai` เพื่อนำเข้าภาพที่ยืนยันแล้วลงฐานหลัก `lthai` → ลบชุด QA `lthai-tile-img-qa`

## ขึ้นระบบหลักแล้ว (`lthai-docker` 3001) — ย้ายแท็บ `ชาร์ตสี` ต่อท้าย `ทะเบียนกระเบื้อง` ใน `ข้อมูลหลัก → หมวดหมู่`

- ปรับลำดับแท็บใน `apps/web/src/lib/category.ts` เป็น `ทะเบียนกระเบื้อง → ชาร์ตสี → ทะเบียนประเภทดิน → ช่วงอุณหภูมิ` พร้อมเพิ่ม `type="button"` ใน `apps/web/src/components/category/panel.tsx` และอัปเดต `apps/web/tests/category.test.ts` (`npm run check` ผ่าน, `@lthai/web` 178/178 PASS, `next build` ผ่าน)
- รวม `new_feature` เข้า `main`, push `origin/main` และ `origin/new_feature`, ซิงก์ `new_feature` ตรงกับ `main`, และ rebuild `lthai-docker` (`web`) บน `D:\LThai` พอร์ต `3001` เรียบร้อย (ไม่มีการเปลี่ยนแปลงฐานข้อมูลหรือ API)

## ขึ้นระบบหลักแล้ว (`lthai-docker` 3001) — ปรับตำแหน่งงาน/แผนกพนักงานปี 2569 และปรับปรุง UX/UI หน้าพนักงานกับหมวดบุคลากรและระบบ

- ผู้ใช้ตรวจรับบนชุด Docker QA (`http://127.0.0.1:3193`) และสั่งนำขึ้นระบบหลัก `lthai-docker` (`http://127.0.0.1:3001`) พร้อมเก็บกวาดชุด QA เมื่อ 7 ธันวาคม 2026: commit และ merge `new_feature` เข้า `main` ด้วยข้อความ `"เพิ่มตำแหน่ง และ จัดการหน้า ux-ui ให้ใช้งานสะดวกขึ้น"`, push `origin/main` และ `origin/new_feature`, และซิงก์ `new_feature` ตรงกับ `main` เพื่อพัฒนาต่อตามกติกาใน `AGENTS.md`
- สำรองฐานหลักสดก่อน deploy ที่ `data/backups/employee-ux-release-20261207-112840-094/lthai.dump` (`2,610,602` bytes, `533` archive entries, SHA-256 `90E873C4A9A3467569A4F376BDF594BADBD6337CCBFE067D83AFE56B87E05B76`, สำเนาไว้ทั้งใน `D:\LThai-ag-fortest\data\backups\` และ `D:\LThai\data\backups\`) และเก็บสำรองก่อนอัปเดตข้อมูล/ก่อน QA ไว้นอก Git ครบทุกชุด (ไม่ restore ฐาน QA ทับ `lthai` และไม่มีบัญชีทดลองในฐานหลัก)
- Rebuild และ deploy `lthai-docker` (`api`, `web`) จาก `main` บน `D:\LThai` พร้อมตรวจสอบระบบหลัก (`http://127.0.0.1:3001`, `/api/health`, ข้อมูล `employees=37` แบ่งเป็น `ผู้บริหาร/บริหาร 2`, `STAFF/STAFF 14`, `คนงาน/ฝ่ายผลิต 20`, `Dev 1`, `users=2`, `qa_users=0`) และลบชุด QA `lthai-emp-ux-qa` + โฟลเดอร์ `.qa/employee-ux` เหลือเฉพาะ `lthai-docker` เป็น stack เดียวของ LThai
- ขั้นถัดไป: ใช้งานหน้า `บุคลากรและระบบ → พนักงาน` โฉมใหม่ (ค้นหาอัจฉริยะหลายคำ/เลขมีขีด, กรองแผนก/ตำแหน่ง/สถานะ, ตาราง 7 คอลัมน์ล็อกพอดีจอ 100dvh บน Desktop และ Mobile Card `0px` overflow) ได้ที่ `http://127.0.0.1:3001`; งานพัฒนาหรือแก้ไขรอบถัดไปทั้งหมดทำบน branch `new_feature` (ซิงก์ตรงกับ `main` แล้ว) ใน worktree `d:\LThai-ag-fortest`

## พัฒนาและทดสอบบน Docker QA แล้วบน branch `new_feature` — ปรับ UX/UI หน้าพนักงาน (และตัดส่วนรกหมวดบุคลากรและระบบ) ให้ตรงธีมหลัก + ค้นหาอัจฉริยะและกรองแผนก/ตำแหน่ง

- ปรับปรุงหน้า **`บุคลากรและระบบ → พนักงาน`** เต็มรูปแบบ และปรับความสะอาดของหน้าอื่นในหมวดเดียวกัน (`ตำแหน่งงาน`, `บทบาทและสิทธิ์`, `บัญชีผู้ใช้`, `ประวัติการเปลี่ยนแปลง`) บน branch `new_feature` ตามข้อยุติ Q1–Q5 และ `design-system/lthai/MASTER.md` โดยยังไม่แตะ `main` หรือระบบหลัก `lthai-docker` (`3001`/`5434`):
  - **ลอจิกค้นหาและตัวกรอง (`apps/web/src/lib/{employee-names,employee-view}.ts`, `apps/web/tests/employee-view.test.ts`):**
    - ค้นหาอัจฉริยะหลายคำพร้อมกัน (เช่น `ฝ่ายผลิต WIN`) และรองรับตัวเลขมีขีด/เว้นวรรค (เช่น `087-192` หรือ `3 5299 00011`)
    - เพิ่มตัวกรองเฉพาะที่จำเป็น 3 ตัว (`แผนก`, `ตำแหน่งงาน`, `สถานะ`) + ปุ่มล้างคำค้น (`×`) และปุ่ม `ล้างตัวกรอง` ที่แสดงเฉพาะเมื่อมีการกรองค้างอยู่
    - ยุบคอลัมน์เลข ปชช./ปกส. เหลือ 1 บรรทัดเมื่อเลขตรงกัน และแยก 2 บรรทัดติดป้าย `ปชช.`/`ปกส.` เมื่อเลขต่างกัน
  - **หน้าเว็บและธีม (`apps/web/src/components/{workspace,record-table,dialog}.tsx`, `apps/web/src/app/globals.css`):**
    - ตัดข้อความภาษาอังกฤษเก่า `PEOPLE & ACCESS` / `PHASE 01`, footer ซ้ำซ้อน, แบนเนอร์ซ้ำในหน้าบัญชีผู้ใช้/บทบาท, การ์ด `.stats` 3 ใบใหญ่ และสัญลักษณ์ Unicode ออกทั้งหมด (แทนด้วย inline SVG)
    - เปลี่ยนส่วนบนหน้า `พนักงาน` เป็นแถบสรุปคลิกกรองด่วน 1 แถว (`ทั้งหมด`, `กำลังปฏิบัติงาน`, `ปิดใช้งาน`) + ปุ่ม `โหลดรายการใหม่` (`info-soft`) คู่กับปุ่ม `เพิ่มพนักงาน` (`primary`), ล็อกกรอบหน้าจอหลักบน Desktop (`≥ 921px`, `.people-viewport-shell`, `100dvh`) ให้ไม่ต้องสกอเม้าส์หน้าหลักโดยเลื่อนเฉพาะในกรอบตาราง `.people-table-wrap` ใต้ Sticky Header, ตาราง 7 คอลัมน์ + ป้ายตำแหน่ง `.people-pos-chip` + `PaginationBar` (ค่าเริ่มต้น 25 รายการ/หน้า) และ Mobile Card (`≤ 860px`, `0px` overflow)
    - ปรับปุ่มบันทึกใน `dialog.tsx` จาก `.button.success` เป็น `.button.primary` ให้ตรงมาตรฐาน 4 ระดับใน `MASTER.md`
- สำรองฐานหลักสดและเปิดชุด Docker QA แยกแล้ว (ไม่แตะระบบหลัก `lthai-docker` หรือฐานหลัก `lthai`):
  - **ไฟล์สำรองฐานหลัก:** `data/backups/employee-ux-qa-20261207-103805-704/lthai.dump` (SHA-256 `6059DCF07B72EBFD6A8428E010A25C4B50C30C2A076071901D0A24E392554CAD`)
  - **ชุด Docker QA แยก (`lthai-emp-ux-qa`):** รันจาก `.qa/employee-ux/compose.qa.yaml` + `.qa/employee-ux/.env.qa` (นอก Git, แยก network/volume จาก `lthai-docker` 100%) ได้แก่ `lthai-emp-ux-qa-qa-pg-1` (`127.0.0.1:5493`, ฐาน `lthai_emp_ux_qa`), `qa-api`, `qa-web` (**`http://127.0.0.1:3193`**), บัญชี QA ชั่วคราวเก็บที่ `.qa/employee-ux/qa-account.txt` (`qa_emp_ux`) ยืนยันฐานหลัก `lthai` คงเดิม 100% (`users=2`, `qa_users=0`, `employees=37`)
- **ผลตรวจสด:** `npm run check` (`0 errors`), `npm run test --workspace=@lthai/web` (**178/178 PASS**), `next build` (ผ่าน), Docker QA build (`qa-api` + `qa-web`) ผ่านและ healthy, และตรวจเบราว์เซอร์จริง E2E บน `http://127.0.0.1:3193` (**0 console errors, 0 uncaught page errors, 0 failed post-login HTTP requests**, ผ่านครบทั้ง Light & Dark Mode `1440×900`, ค้นหาหลายคำ `ฝ่ายผลิต WIN`, ค้นหาเลขมีขีด `087-192`, กรองแผนก/ตำแหน่ง/สถานะ, เปลี่ยนหน้า 1↔2, หน้าอื่นในหมวดบุคลากรและระบบ, และ Mobile `375×812` `0px` overflow)
- **ขั้นถัดไป:** รอผู้ใช้ทดลองใช้งานและตรวจรับที่ **`http://127.0.0.1:3193`** แล้วแจ้งจุดปรับเพิ่มเติมหรือยืนยันก่อนสำรองฐานหลักอีกรอบ → commit/merge `new_feature` เข้า `main` → rebuild `lthai-docker` (`3001`) และลบชุด QA `lthai-emp-ux-qa`

## อัปเดตข้อมูลหลักในฐาน `lthai` (`lthai-docker` 3001) — ปรับตำแหน่งงานและแผนกพนักงานปี 2569 (`emp001–emp036`) และเพิ่มสกิล `markitdown`

- สำรองฐานข้อมูลหลัก `lthai` สดก่อนอัปเดตที่ `data/backups/employee-positions-20261207-094900-907/lthai.dump` (`2,610,476` bytes, `533` archive entries, SHA-256 `69F49C47415511087784D36D5C592ADA658F0C4BAD05F6B4D0DAE16B2DB9D035`, สำเนาไว้ทั้งใน `D:\LThai-ag-fortest\data\backups\` และ `D:\LThai\data\backups\` นอก Git)
- เทียบข้อมูลระหว่างชีต `ประวัติพนักงาน` กับชีต `พนักงาน ปี2569` จากไฟล์ `D:\excel_งาน\ประวัติพนักงาน\ประวัติพนักงานบจ.กระเบื้องปี2569.md` และอัปเดตเข้าฐาน `lthai` ใน Transaction เดียวตามข้อยุติ Q1–Q5 พร้อมบันทึก `audit` (`id=269`):
  - `emp001–emp002` (2 คน): `ตำแหน่งงาน = ผู้บริหาร`, `แผนก = บริหาร`
  - `emp003–emp016` (14 คน, รวมถึง `emp010` และ `emp011` โดยคง `active=1` ตามชีต `พนักงาน ปี2569`): `ตำแหน่งงาน = STAFF`, `แผนก = STAFF`
  - `emp017–emp036` (20 คน): `ตำแหน่งงาน = คนงาน`, `แผนก = ฝ่ายผลิต`
  - คง `emp037` (`Dev`), คงตาราง `positions` ทั้ง 6 รายการเดิม, และไม่เพิ่มรายชื่อที่ไม่อยู่ในชีต `พนักงาน ปี2569`
- ตรวจสดผ่านครบ: ยอดรวมพนักงาน 37 คนไม่มีรายการที่ยังไม่ระบุตำแหน่ง, `/api/health` ตอบ `{"ok":true,"database":"postgresql"}`
- เพิ่มคำนิยาม `ตำแหน่งงาน` และ `แผนก` ใน `GLOSSARY.md` และเพิ่มสกิล `.agents/skills/markitdown/SKILL.md` บน branch `new_feature` (รอผู้ใช้สั่งเมื่อพร้อม commit / merge เข้า `main`)

## ขึ้นระบบหลักแล้ว (`lthai-docker` 3001) — ปรับปรุง UX/UI หน้าทะเบียนกระเบื้องและย้ายค่าผลิตมาตรฐานไว้ระดับแบบดินปั๊ม (ไม่แยกตามดิน)

- ผู้ใช้ตรวจรับบนชุด Docker QA (`http://127.0.0.1:3194`) และสั่งนำขึ้นระบบหลัก `lthai-docker` (`http://127.0.0.1:3001`) พร้อม commit/push ขึ้น GitHub และลบชุด QA เมื่อ 4 ธันวาคม 2026: รวม `new_feature` เข้า `main`, push `origin/main` และ `origin/new_feature`, และซิงก์ `new_feature` ตรงกับ `main` เพื่อพัฒนาต่อตามกติกาใน `AGENTS.md`
- สำรองฐานหลักสดก่อน deploy ที่ `data/backups/tile-catalog-release-20261204-132901-007/lthai.dump` (`2,609,809` bytes, SHA-256 `F2343CF659317A6D2C2B0C7DBC5195E1E36A40B67547E8009962680061810AC9`, สำเนาไว้ทั้งใน `D:\LThai-ag-fortest\data\backups\` และ `D:\LThai\data\backups\`) และเก็บสำรองก่อน QA ที่ `data/backups/tile-catalog-ux-qa-20261204-094958-142/lthai.dump` ไว้นอก Git (ไม่ restore ฐาน QA ทับ `lthai` และไม่มีข้อมูลทดลองในฐานหลัก)
- Build และ deploy `lthai-docker` (`api`, `web`) จาก `main` บน `D:/LThai` ผ่านและ healthy ครบทั้ง 3 บริการ (`pg`, `api`, `web`):
  - `GET http://127.0.0.1:3001/` ตอบ `200`, `/api/health` ตอบ `{"ok":true,"database":"postgresql"}`, `/api/catalog/state` ปฏิเสธผู้ไม่เข้าสู่ระบบ `401`
  - ยืนยันฐาน `lthai` หลัง migration อัตโนมัติ: สร้างคอลัมน์ค่าผลิตมาตรฐานบน `tile_bodies` (`pieces_per_rack`, `rest_days`, `pieces_per_sqm`, `destination`) และเติมค่าให้ `LT-411` (`id=1`: `50`, `0`, `6.45`, `color`) เรียบร้อย, ไม่มีบัญชีหรือใบสั่งทดลอง (`qa_users=0`, `orders=0`), และข้อมูลเดิมครบ 100% (`products=161`, `employees=37`, `colors=90`, `users=2`, เหลือเฉพาะฐาน `lthai`/`postgres`)
- เก็บกวาดชุด QA เรียบร้อยแล้ว: ลบ container `lthai-catalog-qa-qa-{web,api,pg}-1`, volume `lthai-catalog-qa_catalog_qa_pgdata`, network `lthai-catalog-qa_default`, image `lthai-catalog-qa-qa-{api,web}:latest` และโฟลเดอร์ชั่วคราว `.qa/tile-catalog-ux` เหลือเฉพาะ `lthai-docker` เป็น stack เดียวของ LThai
- ขั้นถัดไป: ใช้งานหน้าทะเบียนกระเบื้องโฉมใหม่และการตั้งค่าผลิตครั้งเดียวระดับแบบดินปั๊มได้ที่ `http://127.0.0.1:3001` (`หมวดหมู่ → ทะเบียนกระเบื้อง` และ `งานปั๊ม → ใบสั่งผลิต`); งานพัฒนาหรือแก้ไขรอบถัดไปทั้งหมดทำบน branch `new_feature` (ซิงก์ตรงกับ `main` แล้ว) ใน worktree `d:\LThai-ag-fortest`

## พัฒนาและทดสอบบน Docker QA แล้วบน branch `new_feature` — ปรับปรุง UX/UI หน้าทะเบียนกระเบื้องและย้ายค่าผลิตมาตรฐานไว้ระดับแบบดินปั๊ม (ไม่แยกตามดิน)

- ออกแบบและพัฒนาหน้า **ทะเบียนกระเบื้อง** (`หมวดหมู่ → ทะเบียนกระเบื้อง`), ปรับโมเดล **ตั้งค่าผลิตระดับแบบดินปั๊ม (ไม่แยกตามดิน)** และเชื่อมการสร้าง `pressing_types` รายดินอัตโนมัติในหน้า **ใบสั่งผลิต** ครบตาม [2026-12-04-tile-catalog-ux-ui-design.md](superpowers/specs/2026-12-04-tile-catalog-ux-ui-design.md), [2026-12-04-tile-catalog-ux-ui.md](superpowers/plans/2026-12-04-tile-catalog-ux-ui.md), [ADR 0016](adr/0016-body-level-production-rates-and-order-clay-resolution.md) และ [GLOSSARY.md](../GLOSSARY.md) บน branch `new_feature` (ยังไม่แตะ `main` หรือระบบหลัก `lthai-docker` `3001`/`5434`):
  - **หลังบ้าน & ฐานข้อมูล (`apps/api/src/tile-catalog/{schema,catalog}.ts`, `apps/api/src/pressing/catalog.ts`, `apps/api/tests/body-production-settings.test.ts`):**
    - เพิ่มคอลัมน์ค่าผลิตมาตรฐาน `pieces_per_rack`, `rest_days`, `pieces_per_sqm`, `destination` บนตาราง `tile_bodies` (และเติมค่าจาก `pressing_types` ที่ผูกกับ `body_id` เดิมเฉพาะแถวที่ยังว่าง)
    - อัปเดต `POST /api/catalog/products/:id/production-settings` ให้รองรับการบันทึกค่าผลิตชุดเดียวระดับ `แบบดินปั๊ม` โดยไม่ต้องส่ง `clay_type_id` (และซิงก์ค่าใหม่ไปยัง `pressing_types` ของแบบนั้นเพื่อใช้กับใบสั่งผลิตใหม่ โดยไม่แตะ snapshot ของใบสั่งเดิม)
    - อัปเดต `POST /api/pressing/orders` (`resolveOrderTypeId`) ให้รับ `product_id + clay_type_id (+ clay_color_id)` แล้วค้นหาหรือสร้างแถว `pressing_types` แยกตามดิน/สีดินให้อัตโนมัติภายใน transaction เดียวกัน เพื่อคงการแยกสต็อกดินปั๊ม งานชุบ งานเตา QC และสต็อกสินค้าสำเร็จตามดินครบ 100%
  - **หน้าเว็บ (`apps/web/src/lib/{tile-catalog,tile-catalog-view}.ts`, `apps/web/src/components/pressing/{catalog,product-detail-modal,production-settings,orders}.tsx`, `apps/web/src/components/category/{panel,records}.tsx`, `apps/web/src/app/globals.css`):**
    - ตารางข้อมูลกะทัดรัด 7 คอลัมน์พร้อมหัวตารางตรึง (Sticky Header), แบ่งหน้า `PaginationBar` เริ่มต้น **12 รายการ/หน้า** (`12 / 25 / 50 / 100`), ปุ่ม **`โหลดรายการใหม่`** โทนสีฟ้าครามนุ่ม (`Info Soft` + ไอคอนรีเฟรช SVG), แถบสรุปคลิกกรองด่วน 1 แถว, แถบตัวกรอง/เรียงลำดับครบ 6 ตัวช่วย (รวมค้นหาขนาด `2x4`/`2*4`/`2×4`), คอลัมน์ตั้งค่าผลิตแสดงป้าย **`ตั้งค่าแล้ว`** + อัตราจริง **`50/ไม้ · 6.45/ตร.ม.`**, หน้าต่างรายละเอียดสินค้า, และ Mobile `≤ 860px` (`0px` overflow)
    - หน้าต่าง **`ตั้งค่าผลิต`** แบบใหม่ 1 ขั้นตอน: เอาการเลือกดิน/สีดินออกทั้งหมด เหลือเฉพาะ `แบบดินปั๊ม`, `จำนวนแผ่นต่อไม้`, `จำนวนแผ่นต่อ ตร.ม.`, `วันพัก (วัน)` (ค่าเริ่มต้นอัตโนมัติ **`0`**), และ `ปลายทางเบิก` (ค่าเริ่มต้นอัตโนมัติ **`ชุบ/เคลือบสี`**) และปิดหน้าต่างทันทีหลังบันทึก
    - หน้า **`งานปั๊ม → ใบสั่งผลิต` (`OrderForm`)**: เลือกสินค้าที่ตั้งค่าแล้ว + ประเภทดิน (`แดง / ขาว / ศิลาแลง / สี + สีดิน`) เปิดใบสั่งได้ทันทีพร้อมแสดงพรีวิวค่ามาตรฐานและพื้นที่ ตร.ม.
- สำรองฐานหลักสดและเปิดชุด Docker QA แยกแล้ว (ไม่แตะระบบหลัก `lthai-docker` หรือฐานหลัก `lthai`):
  - **ไฟล์สำรองฐานหลัก:** `data/backups/tile-catalog-ux-qa-20261204-094958-142/lthai.dump` (`2,609,809` bytes, SHA-256 `316CFB71CF0D3120E7B213444B6D9B1C7548F1E6F22DFB23CC2962B6B97E65B6`)
  - **ชุด Docker QA แยก (`lthai-catalog-qa`):** รันจาก `.qa/tile-catalog-ux/compose.qa.yaml` + `.qa/tile-catalog-ux/.env.qa` (นอก Git, แยก network/volume จาก `lthai-docker` 100%) ได้แก่ `lthai-catalog-qa-qa-pg-1` (`127.0.0.1:5494`, ฐาน `lthai_catalog_qa`), `lthai-catalog-qa-qa-api-1` และ `lthai-catalog-qa-qa-web-1` (**`http://127.0.0.1:3194`**) บัญชี QA ชั่วคราวเก็บที่ `.qa/tile-catalog-ux/qa-account.txt` (`qa_catalog`) พร้อมยืนยันฐานหลัก `lthai` คงเดิม 100% (`prod_qa_users=0`, `prod_orders=0`, `prod_bodies=1`)
- **ผลตรวจสด:** `npm run check` (`0 errors`), `npm run test --workspace=@lthai/api` (**209/209 PASS** บน `lthai_catalog_qa`, ข้าม 9 opt-in เดิม, ล้ม 0), `npm run test --workspace=@lthai/web` (**170/170 PASS**), Docker build (`qa-api` + `qa-web`) ผ่านและ healthy, และตรวจเบราว์เซอร์จริง E2E บน `http://127.0.0.1:3194` (**0 console errors, 0 uncaught page errors, 0 failed HTTP requests หลังเข้าสู่ระบบ**, ตั้งค่า `LT-422` ครั้งเดียวไม่เลือกดิน → เปิดใบสั่ง `QA-LT422-RED` ดินแดง และ `QA-LT422-WHITE` ดินขาว สำเร็จ `201+201`, Mobile `375×812` ช่องเรียงลำดับเต็มบรรทัด 1 แถวและ `0px` overflow)
- **ขั้นถัดไป:** รอผู้ใช้ทดลองใช้งานและตรวจรับที่ **`http://127.0.0.1:3194`** (ทั้งหน้า `หมวดหมู่ → ทะเบียนกระเบื้อง` และ `งานปั๊ม → ใบสั่งผลิต`) แล้วแจ้งจุดปรับเพิ่มเติมหรือยืนยันก่อนสำรองฐานหลักอีกรอบ → commit/merge `new_feature` เข้า `main` → rebuild `lthai-docker` (`3001`) และเก็บกวาดชุด QA `lthai-catalog-qa`

## ขึ้นระบบหลักแล้ว (`lthai-docker` 3001) — ปรับปรุงประสิทธิภาพระดับที่ 1 + Server-side Pagination 15 หน้าจอ และชุด Benchmark จำลองข้อมูล 1 ปี

- ผู้ใช้ตรวจรับผลทดสอบและสั่งนำขึ้นระบบหลัก `lthai-docker` (`http://127.0.0.1:3001`) พร้อมลบชุด QA เมื่อ 3 ธันวาคม 2026: รวม `new_feature` เข้า `main`, push ขึ้น GitHub (`origin/main` และ `origin/new_feature`) และซิงก์ `new_feature` ให้ตรงกับ `main` เพื่อพัฒนาต่อตามกติกาใน `AGENTS.md`
- สำรองฐานหลักสดก่อน deploy ที่ `data/backups/perf-pagination-release-20261203-155259-853/lthai.dump` (SHA-256 `7ACD356BB2A1AAA1A14F227BD84797591FEC26EC49F6EBEF91C2572A8D199EB4`, `2,605,635` bytes, สำเนาไว้ทั้งใน `D:\LThai-ag-fortest\data\backups\` และ `D:\LThai\data\backups\`) และเก็บสำรองก่อน QA ที่ `data/backups/bench-qa-20261203-134635-636/lthai.dump` ไว้นอก Git ตามที่ผู้ใช้ระบุ (ไม่ restore ฐาน QA ทับ `lthai` และไม่มีข้อมูลทดลองในฐานหลัก)
- Build และ deploy `lthai-docker` (`api`, `web`) จาก `main` บน `D:/LThai` ผ่านและ healthy ครบทั้ง 3 บริการ (`pg`, `api`, `web`):
  - `GET http://127.0.0.1:3001/` ตอบ `200`, `/api/health` ตอบ `{"ok":true,"database":"postgresql"}`, `/api/kiln/rounds` ปฏิเสธผู้ไม่เข้าสู่ระบบ `401`
  - ยืนยันฐาน `lthai` หลัง migration อัตโนมัติ: สร้างคอลัมน์ `kiln_workflow_events.changes` (`has_changes_col=1`) และดัชนีใหม่ครบทั้ง **13 ตัว** (`new_indexes=13`), ไม่มีบัญชีหรือข้อมูลทดลอง (`qa_users=0`, `orders=0`, `stock_items=0`), และข้อมูลเดิมครบ 100% (`employees=37`, `colors=90`, `color_images=88`, `users=2`, เหลือเฉพาะฐาน `lthai`/`postgres`)
- เก็บกวาดชุด QA เรียบร้อยแล้ว: ลบ container `lthai-bench-qa-bench-{web,api,pg}-1`, volume `lthai-bench-qa_bench_qa_pgdata`, network `lthai-bench-qa_default`, image `lthai-bench-qa-bench-{web,api}:latest` และโฟลเดอร์ชั่วคราว `.qa/benchmark` เหลือเฉพาะ `lthai-docker` เป็น stack เดียวของ LThai
- ขั้นถัดไป: ใช้งานระบบหลักพร้อม Server-side Pagination ครบ 15 หน้าจอได้ที่ `http://127.0.0.1:3001`; งานพัฒนาหรือแก้ไขรอบถัดไปทั้งหมดทำบน branch `new_feature` (ซิงก์ตรงกับ `main` แล้ว) ใน worktree `d:\LThai-ag-fortest`

## เฟส 2 เสร็จและทดสอบบน QA แล้วบน branch `new_feature` — ปรับปรุงประสิทธิภาพระดับที่ 1 + Server-side Pagination 15 หน้าจอ (Before vs After `1×` & `3×`)

- ปรับปรุงตาม [2026-12-03-one-year-simulation-and-pagination-design.md](superpowers/specs/2026-12-03-one-year-simulation-and-pagination-design.md) และ [ADR 0015](adr/0015-one-year-benchmark-pagination-and-read-path-isolation.md) บน branch `new_feature` (ยังไม่แตะ `main` หรือระบบหลัก `lthai-docker` `3001`/`5434`):
  - **หลังบ้าน & ฐานข้อมูล:** ถอด `pg_advisory_xact_lock(20261109)` ออกจาก `readWorkflow()` (อ่านแบบ MVCC), หยุดเก็บ full JSONB `before_state`/`after_state` ใน `kiln_workflow_events` (เก็บเฉพาะ `changes` diff และฝั่งอ่านไม่ `SELECT before_state, after_state`), เพิ่ม `buildStateIndex()` ($O(N)$ lookup), เพิ่ม `GET /api/kiln/state?view=active` + 6 endpoint แบ่งหน้าของงานเตา/QC, เพิ่ม server-side pagination แบบย้อนหลังเข้ากันได้ 100% ให้ `pressing`, `finishing`, `stock`, `audit`, แทนที่ `toLocaleDateString` ในลูปดินดิบ + เก็บเฉพาะ changed movements ใน `raw_clay_revisions`, เพิ่ม DB Indexes 12 ตัว (รวม GIN `raw_clay_revisions_movements_gin` และ `audit_created_at_idx`) และปรับ `pg.Pool` (`max: 20`, `statement_timeout: 25_000`)
  - **หน้าเว็บ:** สร้าง `PaginationBar` และ `QuickRangeBar` (`7 / 30 / 90 วัน / ทั้งหมด`) และติดตั้งครบ 15 หน้าจอ (`pressing/orders`, `pressing/production`, `pressing/inventory`, `finishing/glazing`, `kiln/history`, `qc-documents/{page,allocations-tab,repair-tab}`, `raw-clay/panel`, `stock/{history-tab,general-tab,finished}`, `workspace` audit lazy-load, `executive/pipeline-section` drilldown) คงการพิมพ์ใบ QC A4 และส่งออก CSV ข้อมูลเต็ม 100%
- **ผลตรวจอัตโนมัติ (สด):** `npm run check` (`0 errors`), `npm run test --workspace=@lthai/api` (**208/208 PASS** บน `lthai_bench_test_qa`), `npm run test --workspace=@lthai/web` (**163/163 PASS** รวม 24h static guard + `pagination.test.ts`), `npm run test:legacy` (**14/14 PASS**), `npm run build` (**0 errors**)
- **ผลวัดเทียบ Before vs After บน `lthai-bench-qa` (`http://127.0.0.1:3195`, 4 vCPU / 4 GB RAM):**
  - **1 ปี (`1×`, รูป WebP ครบ + 150 `kiln_workflow_events`):** **0 OOM / 0% Error** ที่ 1 / 10 / 25 VUs (Before: ล่ม OOM ที่ 150 events และ Error 39.1%–63.2%), ทุก 15 endpoint ที่หน้าเว็บใช้ผ่าน SLA ครบ (`kiln/state?view=active` 299.9 ms vs 7,487.5 ms = **25× เร็วขึ้น**; `kiln/rounds` 194.4 ms / 17.3 KB; `kiln/qc-documents` 183.4 ms / 95.5 KB; `raw-clay/state` 26.5 ms vs 431.4 ms = **16.3× เร็วขึ้น**), Concurrency 1 VU เพิ่ม RPS `0.29 → 6.59` (**22.7×**), Lock Contention 15 วิ ปลดตาย (`2 req / 30s timeout → 30–50 req / 1.0–1.6s`)
  - **3 ปี (`3×`, 30k pressing / 4.5k rounds / 120k audit):** Error ลดจาก **100% (1 VU) / 60% (10 VUs) → 0% ทั้งหมด**, `raw-clay/state` ลดจาก `6,633 ms → 86.5 ms` (**76.6×**), `audit` 30d index scan `18.78 ms → 0.04 ms` (**470×**), `raw_clay_revisions @>` GIN `520.57 ms → 76.91 ms` (**6.8×**)
  - **เบราว์เซอร์จริง (Chromium `1440×900` บน `1×`):** **0 console errors / 0 failed HTTP requests** ทุก 9 หน้าหลัก, DOM `งานปั๊ม → บันทึกยอด` ลด `141,892 → 1,066` (**133×**) และพิมพ์ค้นหาไม่ค้างแล้ว, `งานเตา → ประวัติ` ลด `43,652 → 635` DOM (`2,016 → 20` รูป), `ผู้บริหาร → ปีนี้ → เจาะข้อมูลเตาเผา` เร็วขึ้น `6,294 ms → 382 ms` (**16.5×**)
- **สถานะ QA & ฐานหลัก:** `lthai-bench-qa` (`http://127.0.0.1:3195`, บัญชี `qa_bench` / `BenchPass!2026`) กู้ข้อมูลจำลอง `1×` (พร้อมรูป WebP) ไว้ให้ผู้ใช้ UAT แล้ว; ฐานหลัก `lthai` (`lthai-docker` `3001`/`5434`) คงเดิม 100% (`orders=0`, `stock_items=0`, `employees=37`) พร้อมไฟล์สำรองที่ `data/backups/bench-qa-20261203-134635-636/lthai.dump`
- **ขั้นถัดไป:** รอผู้ใช้ทดลอง UAT บน `http://127.0.0.1:3195` และยืนยันก่อนสำรองฐานหลักอีกรอบ → commit/merge `new_feature` เข้า `main` → rebuild `lthai-docker` (`3001`) และลบชุด QA `lthai-bench-qa`

## เฟส 1 เสร็จแล้วบน branch `new_feature` — จำลองข้อมูล 1 ปี (`1×`) & 3 ปี (`3×`) และวัดผล Baseline (Before) ครบ 3 มิติ

- สร้างชุดเครื่องมือจำลองและวัดผลแบบรันซ้ำได้พร้อม Safety Guard (ล็อกชื่อฐานเฉพาะ `lthai_*_(qa|bench)`, ห้ามพอร์ต `5434/5433/3001/3000`): [scripts/benchmark/{safety,seed,bench-db,bench-api,report}.mjs](../scripts/benchmark/seed.mjs) + npm scripts `bench:seed`, `bench:db`, `bench:api`, `bench:report`
- สำรองฐานหลัก `lthai` สดที่ `data/backups/bench-qa-20261203-134635-636/lthai.dump` (SHA-256 `7F2837C05AA88B564F9D4ABE9374678100C2B1D70A3E4FF7BB2F5AB62A748B4D`, `2,605,635` bytes) กู้คืนลงชุด Docker QA แยก `lthai-bench-qa` (`.qa/benchmark/compose.qa.yaml`, พอร์ต `3195`/`5495`, จำกัดทรัพยากร **4 vCPU / 4 GB RAM**) พร้อมยืนยันฐานหลัก `lthai` คงเดิม 100% (`orders=0`, `stock_items=0`, `employees=37`, `users=1`)
- **ผลวัด Baseline (Before) สำคัญที่พิสูจน์ได้จริง:**
  1. **P0 OOM Crash:** `kiln_workflow_state` 1 ปีโตเป็น `6.51 MB` และ `kiln_workflow_events` เพียง 150 แถวกินดิสก์ `327.33 MB` (คาดการณ์ 10,000 คำสั่ง/ปี = `20.53 GB`); การเรียก `GET /api/kiln/state` ครั้งแรกทำให้ `bench-api` ล่มทันที (`JavaScript heap out of memory` ที่ 511.5 MB, `Exit 139`)
  2. **P0 Lock Contention & Latency:** แม้ลดเหลือ 10 events `GET /api/kiln/state` ยังใช้เวลา **7,487 ms** (payload **15.59 MB**) และเพราะครอบ `pg_advisory_xact_lock(20261109)` จึงดึงให้ `pressing`/`stock` Timeout **30 วินาที** (HTTP 500 **39.1%** ที่ 10 VUs, **63.2%** ที่ 25 VUs; ที่ `3×` ล่ม/Timeout 100% ตั้งแต่ 1 VU)
  3. **P0 Browser Freeze:** หน้า `งานปั๊ม → บันทึกยอด` (10,011 แถว / **141,892 DOM nodes**) โหลด **7.88 วิ** และพิมพ์ค้นหาแล้วแท็บค้างสนิท; หน้า `ใบ QC` โหลด **21.52 วิ**; `ชุดงานชุบ` โหลด **3.93 วิ** (85,376 DOM); `ภาพรวมผู้บริหาร → ปีนี้` โหลดหลักผ่านที่ **1.43 วิ** แต่กดเจาะข้อมูลเตาเผา (1,416 แถว) หน่วง **6.29 วิ**
- สถานะเอกสารออกแบบ: [2026-12-03-one-year-simulation-and-pagination-design.md](superpowers/specs/2026-12-03-one-year-simulation-and-pagination-design.md), [ADR 0015](adr/0015-one-year-benchmark-pagination-and-read-path-isolation.md)
- ขั้นถัดไป: รอผู้ใช้ตรวจรายงาน **Before Benchmark Report** และยืนยันเริ่ม **เฟส 2** (แก้ P0 OOM/Lock ของงานเตา + ปรับไม่เก็บ full-state snapshot ซ้ำ 2 ก้อนใน `kiln_workflow_events` + ทำ Server-side Pagination ครบ 15 หน้าจอ + เพิ่ม DB Indexes + จูน `pg.Pool` แล้วรันวัดเทียบ Before vs After บน `lthai-bench-qa`)

## ปรับปรุงบน branch `new_feature` (รอตรวจรับก่อนนำขึ้นระบบหลัก) — ปุ่มส่งออก Excel (CSV) หน้าภาพรวมผู้บริหาร

- ปรับปุ่มส่งออกใน [panel.tsx](../apps/web/src/components/executive/panel.tsx) และสไตล์ [globals.css](../apps/web/src/app/globals.css) ตามข้อยุติ Q1–Q6 (แบบที่ 3 + ไอคอน Inline SVG สีเดียวตามธีมปุ่ม + คงการส่งออก `.csv` UTF-8 BOM เดิม + คงขนาดกะทัดรัดบนมือถือ):
  - เปลี่ยนไอคอนลูกศรดาวน์โหลดเดิมเป็น **Inline Vector SVG ไอคอนไฟล์สเปรดชีต `X` + ลูกศรดาวน์โหลด** (`20×20px`, `aria-hidden="true"`, `.exec-export-icon`) และปรับข้อความปุ่มจาก `"ส่งออก CSV สรุปช่วงนี้"` เป็น **`"ส่งออก Excel (CSV)"`** พร้อม `title` อธิบายว่ารองรับภาษาไทยใน Excel ทันที
  - ปรับ `.exec-export-btn` บนมือถือ (`≤ 720px`) เป็น `flex: 0 0 auto` + `white-space: nowrap` (คง `min-height: 46px`) ให้วางกะทัดรัดข้างปุ่ม `โหลดล่าสุด` โดยไม่ยืดเต็มแถว
  - เพิ่มการทดสอบ SSR ใน [executive.test.ts](../apps/web/tests/executive.test.ts) และตรวจสดผ่านครบ: `npm run check` (`0 errors`), `npm run test --workspace=@lthai/web` (**160/160**), `npm run build --workspace=@lthai/web` (ผ่าน) โดยยังไม่แตะ `main`, ฐานหลัก `lthai`, หรือ `lthai-docker` (`3001`)
- ขั้นถัดไป: รอผู้ใช้ตรวจรับความเรียบร้อยบน branch `new_feature` แล้วจึง commit / merge เข้า `main` และ rebuild `lthai-docker` (`3001`) เมื่อได้รับคำสั่งยืนยัน

## ขึ้นระบบหลักแล้ว (`lthai-docker` 3001) — ส่วนงานผู้บริหาร / ภาพรวมผู้บริหาร (รุ่นทดลอง 1.1)

- ผู้ใช้ตรวจรับ **ภาพรวมผู้บริหาร (รุ่นทดลอง 1.1)** บนชุด Docker QA (`lthai-exec-qa`, พอร์ต `3196`) และสั่งนำขึ้นระบบหลัก `lthai-docker` (`http://127.0.0.1:3001`) เมื่อ 3 ธันวาคม 2026: รวม `new_feature` (`e446fc4`) เข้า `main` แบบ `--no-ff` (`a9513d1`), ซิงก์ `main` กับ `new_feature` และ push ขึ้น GitHub (`origin/main` และ `origin/new_feature`) เรียบร้อยแล้ว
- สำรองฐานหลักสดก่อน deploy ที่ `data/backups/executive-release-20261203-101331-810/lthai.dump` (SHA-256 `03243C024F0C8DB347E8ECFFA004563C81744195ACCFBC52810ED61673E7BE45`, `2,605,583` bytes, `520` entries) และเก็บสำรองก่อน QA ที่ `data/backups/executive-qa-20261203-082431-630/lthai.dump` ไว้นอก Git ไม่มีการ restore ฐาน QA ทับ `lthai` และไม่นำข้อมูลทดลองหรือบัญชี QA เข้าฐานหลัก
- Build และ deploy `lthai-docker` (`api`, `web`) จาก `main` (`a9513d1`) บน `D:/LThai` ผ่านและ healthy ครบทั้ง 3 บริการ (`pg`, `api`, `web`):
  - `GET http://127.0.0.1:3001/` ตอบ `200`, `/api/health` ตอบ `{"ok":true,"database":"postgresql"}`, `/api/executive/overview` ปฏิเสธผู้ไม่เข้าสู่ระบบ `401`
  - ยืนยันฐาน `lthai` หลังเริ่มระบบ: ไม่มีตารางใหม่ (Read-Model ล้วน), มอบสิทธิ์ `executive.read` ให้ผู้ดูแลระบบ (`role_id=1`) อัตโนมัติ, ไม่มีบัญชีหรือรายการทดลอง (`qa_users=0`), และข้อมูลเดิมครบ 100% (`employees=37`, `colors=90`, `color_images=88`, `users=2`, เหลือเฉพาะฐาน `lthai`/`postgres`)
- เก็บกวาดชุด QA เรียบร้อยแล้ว: ลบ container `lthai-exec-qa-qa-{web,api,pg}-1`, volume `lthai-exec-qa_exec_qa_pgdata`, network `lthai-exec-qa_default`, image `lthai-exec-qa-qa-{api,web}` และโฟลเดอร์ชั่วคราว `.qa/executive-overview` เหลือเฉพาะ `lthai-docker` เป็น stack เดียวของ LThai
- ขั้นถัดไป: ใช้งาน **ภาพรวมผู้บริหาร (รุ่นทดลอง 1.1)** ได้ที่ `http://127.0.0.1:3001` → เมนู **`สำหรับผู้บริหาร` → `ภาพรวมผู้บริหาร`**; งานพัฒนาต่อยอดรอบถัดไปทั้งหมด (รวมโมดูลการเงิน/ต้นทุนระยะถัดไป) ทำบน branch `new_feature` (ซิงก์ตรงกับ `main` แล้ว) ใน worktree `d:\LThai-ag-fortest`

## พัฒนาและทดสอบบน Docker QA แล้วบน branch `new_feature` — ส่วนงานผู้บริหาร / ภาพรวมผู้บริหาร (รุ่นทดลอง 1.1)

- ออกแบบและพัฒนาโมดูล **ภาพรวมผู้บริหาร (รุ่นทดลอง 1.1 / Experimental v1.1)** ครบทั้งฝั่งหลังบ้านและหน้าเว็บบน branch `new_feature` ตาม [เอกสารออกแบบ (อัปเดตรุ่นทดลอง 1.1 ส่วนที่ 8)](superpowers/specs/2026-12-02-executive-overview-design.md), [แผนพัฒนา](superpowers/plans/2026-12-02-executive-overview.md), [ADR 0014](adr/0014-executive-overview-read-model-and-time-semantics.md), [GLOSSARY.md](../GLOSSARY.md) และ [MASTER.md](../design-system/lthai/MASTER.md) โดยยังไม่แตะ `main` หรือฐานหลัก `lthai` และ **ระบุชัดเจนว่าเป็นตัวทดลองพร้อมปรับปรุงต่อยอดในอนาคต (รวมจุดเชื่อมระบบการเงิน/ต้นทุนระยะถัดไป)**:
  - **หลังบ้าน (`apps/api/src/executive/{time,metrics,store,routes}.ts` + เชื่อม `database.ts`, `app.ts`):**
    - Read-Model แบบอ่านอย่างเดียว **ไม่เพิ่มตารางใหม่ในฐานข้อมูล** (เพิ่มเฉพาะสิทธิ์ `executive.read` มอบให้ `role_id=1` อัตโนมัติ, ป้องกัน PII พนักงาน 100%) และระบุ `meta.version: "1.1"`
    - ยิงคิวรีทุกโมดูลแบบขนาน (`Promise.all`) ภายใต้ `GET /api/executive/overview` พร้อม **แคชอ่านในหน่วยความจำ 15 วินาทีแบบแยกตาม pool (`WeakMap<Db, Map>`, สูงสุด 32 คีย์)** เพื่อลดภาระฐานข้อมูลและข้ามแคชได้เมื่อกดรีเฟรชเอง (`?refresh=1`)
    - คำนวณสมการปริมาณ `ยกมา + ได้มา − เสีย/ปรับ − ส่งต่อ = คงเหลือ` ครบทั้ง 6 ขั้นตอน (`วัตถุดิบดิน [กก./ตัน]`, `งานปั๊ม`, `งานชุบเคลือบ`, `งานเตาเผา`, `QC & จัดสรร/ติดตาข่าย`, `สต็อกสินค้าสำเร็จ`) พร้อมข้อมูลกราฟ `charts` (`granularity: hour|day|month`, `trend`, `qcQuality`, `clayMix` รวมทุกประเภทดินโดยไม่เพิ่มคิวรีฐานข้อมูล), สรุปคลังทั่วไป, จุดต้องติดตาม และแปลงดินเก่า `จ้อ → ศิลาแลง`
    - รองรับช่วงเวลา 24 ชม. (`+07:00`) ทั้ง `วันนี้ / สัปดาห์นี้ / เดือนนี้ / ไตรมาสนี้ / ปีนี้ / กำหนดเอง`, เทียบช่วงก่อนหน้า (`deltaPct`), และกติกาลูกผสม `full-day` (`pressed_on`/`worked_on`) vs `intraday` (`recorded_at`)
  - **หน้าเว็บ (`apps/web/src/lib/{executive,model}.ts`, `apps/web/src/components/executive/{time-bar,charts-section,pipeline-section,insights-section,panel}.tsx`, `workspace.tsx`, `theme.css`, `globals.css`):**
    - เพิ่มกลุ่มเมนูบนสุด **`สำหรับผู้บริหาร` → `ภาพรวมผู้บริหาร`** พร้อมป้าย **`ทดลอง`**, ซิงก์ `document.title` (`LThai Factory · ภาพรวมผู้บริหาร`), ส่วนหัว **Glassmorphism Hero** แสดงป้าย **`รุ่นทดลอง 1.1`**, ตราสัญลักษณ์ความน่าเชื่อถือตามข้อเท็จจริงจริงของระบบ (`ดึงจากฐานผลิตจริง · อัปเดต HH:MM น.`, `สรุปยอด 6 ขั้นตอน (อ่านอย่างเดียว)`, `เวลาไทย 24 ชม. (+07:00)`), แถบสถานะเตาปัจจุบันแบบจุดสี, สวิตช์ **อัปเดตสด (60 วิ)** ที่หยุดยิงอัตโนมัติเมื่อซ่อนแท็บเบราว์เซอร์หรืออยู่แท็บการเงิน, และปุ่มส่งออก CSV ขนาดใหญ่เห็นชัด (`.exec-export-btn`, `46.8px`, UTF-8 BOM + กัน formula injection)
    - การ์ด KPI 4 ใบแบบ Glassmorphism พร้อมไอคอนฟีเจอร์ + กราฟเส้นจิ๋ว (`MiniSparkline`), และ **3 กราฟ Pure Interactive SVG (ไม่เพิ่ม npm package)**: (1) กราฟเส้นแนวโน้มการผลิตแบบเปิด-ปิดเส้นและดูค่าตามจุดเวลา, (2) กราฟวงกลมสัดส่วนผลคัดคุณภาพ QC, (3) กราฟวงกลมสัดส่วนตามประเภทดิน (คลิกกรองทั้งหน้าได้)
    - ใช้ `Clock24hField` สำหรับช่วงกำหนดเอง 24 ชม., **ตารางวิเคราะห์สายพาน 6 ขั้นตอนแบบ Glassmorphism บน Desktop** (`ขั้นตอน | ยกมา | +ได้มา | −เสีย/ปรับ | −ส่งต่อ | =คงเหลือ | เทียบช่วงก่อน | เจาะข้อมูล`) ที่ยุบเป็นการ์ดอัตโนมัติบน Mobile (`≤ 1180px` / `375px`), เจาะรายละเอียดพร้อมค้นหา (`useDeferredValue`, รองรับทั้ง `แดง` และ `ดินแดง`), แท็บ **`การเงินและต้นทุน (เตรียมรองรับระยะถัดไป)`**, Light/Dark Mode โดยไม่แตะ `print.css`
- สำรองฐานหลักและตั้งชุด Docker QA แยกแล้ว (ไม่แตะระบบหลัก `lthai-docker` หรือฐานหลัก `lthai`):
  - **ไฟล์สำรองฐานหลัก:** `data/backups/executive-qa-20261203-082431-630/lthai.dump` (SHA-256 `A63AB56A08705655A3EDCF34CAC250A66F0AF139A5BE4EA519B312F9E2B49DCE`, `2,605,585` bytes)
  - **ชุด Docker QA แยก (`lthai-exec-qa`):** รันจาก `.qa/executive-overview/compose.qa.yaml` + `.qa/executive-overview/.env.qa` (นอก Git, แยก network `lthai-exec-qa_default` และ volume `lthai-exec-qa_exec_qa_pgdata` จาก `lthai-docker` 100%) ได้แก่ `lthai-exec-qa-qa-pg-1` (`127.0.0.1:5496`, ฐาน `lthai_exec_qa`), `lthai-exec-qa-qa-api-1` และ `lthai-exec-qa-qa-web-1` (**`http://127.0.0.1:3196`**) ทั้ง 3 container healthy ครบ พร้อมยืนยันฐานหลัก `lthai` คงเดิม 100% (`employees=37`, `colors=90`, `color_images=88`, `users=2`)
  - **บัญชี QA ชั่วคราว:** เก็บนอก Git ที่ `.qa/executive-overview/qa-account.txt` (`qa_exec`) พร้อมข้อมูลตัวอย่างครบทั้ง 6 ขั้นตอนและคลังทั่วไปให้ทดลองดูและส่งออก CSV ได้ทันที
- ผลตรวจสดหลังอัปเกรดเป็น **รุ่นทดลอง 1.1**:
  - `npm run check`: ผ่าน (`0 errors`)
  - `npm run test --workspace=@lthai/api` บนฐาน QA `lthai_exec_qa` (`KILN_QA_MODE=true`): ผ่าน **208/208** (ข้าม 9 opt-in เดิม, ล้ม 0)
  - `npm run test --workspace=@lthai/web`: ผ่าน **159/159** (รวม SSR tests ของ `ChartsSection`, `MiniSparkline`, static guard 24 ชม. และ System-Wide Alert), `npm run test:legacy`: ผ่าน **14/14**, Docker QA build (`api` + `web`): ผ่านและ healthy
  - ตรวจเบราว์เซอร์จริงบน `http://127.0.0.1:3196` สำหรับ **รุ่นทดลอง 1.1**: **0 console errors, 0 uncaught page errors, 0 failed network requests หลังเข้าสู่ระบบ**, ปุ่มส่งออก CSV สูง `46.8px`, สวิตช์อัปเดตสด (60 วิ) ทำงานสมบูรณ์, ครบทั้ง 3 กราฟ SVG (เปิด/ปิดเส้น, hover อ่านค่า, คลิกกรองประเภทดิน), ตาราง Glassmorphism 6 ขั้นตอนบน `1440×900` Light & Dark Mode, ค้นหา `ดินแดง` ในเจาะข้อมูลขั้น 1 ตรง, และยุบเป็นการ์ดบน Mobile `375×812` ไม่ล้นแนวนอน (`0px` overflow) พร้อมแก้โทนสีตัวเลขปรับยอดบวกให้เป็นสีเขียวตามเครื่องหมายและ rebuild `qa-web` แล้ว
- ขั้นถัดไป: ผู้ใช้ทดลองใช้งานและตรวจรับ **ภาพรวมผู้บริหาร (รุ่นทดลอง 1.1)** ที่ **`http://127.0.0.1:3196`** แล้วแจ้งข้อปรับปรุงหรือยืนยันเมื่อพร้อมนำขึ้นระบบหลัก `lthai-docker` (`3001`) และเก็บกวาดชุด QA

## ขึ้นระบบหลักแล้ว (`lthai-docker` 3001) — ศูนย์รวมสต็อกโรงงาน (Centralized Stock Hub) และกฎรูปแบบเวลา 24 ชั่วโมง

- ผู้ใช้ตรวจรับบนชุด Docker QA (`lthai-stock-qa`, พอร์ต `3197`) และสั่งขึ้นระบบหลัก `lthai-docker` (`http://127.0.0.1:3001`) พร้อมล้างข้อมูลและชุดทดสอบ QA เมื่อ 2 ธันวาคม 2026: รวม `new_feature` (`5a381d8`) เข้า `main` แบบ `--no-ff` (`e34611d`), push `origin/main`, และซิงก์ `new_feature` ให้ตรงกับ `main` เพื่อพัฒนาต่อตามกติกาใน `AGENTS.md`
- สำรองฐานหลักสดก่อน deploy ที่ `data/backups/stock-hub-release-20261202-144423-569/lthai.dump` (SHA-256 `8F3317A9FE4399D03CA1895AE85638EFA319543E6C434D920D30180A93C36E4F`, `2,584,255` bytes) และเก็บสำรองก่อน QA ที่ `data/backups/stock-hub-qa-20261202-112945-957/lthai.dump` ไว้นอก Git ไม่มีการ restore ฐาน QA ทับ `lthai` และไม่นำข้อมูลทดลองหรือบัญชี QA เข้าฐานหลัก
- Build และ deploy `lthai-docker` (`api`, `web`) จาก `main` (`e34611d`) บน `D:/LThai` ผ่านและ healthy ครบทั้ง 3 บริการ (`pg`, `api`, `web`):
  - `GET http://127.0.0.1:3001/` ตอบ `200`, `/api/health` ตอบ `{"ok":true,"database":"postgresql"}`, `/api/stock/state` ปฏิเสธผู้ไม่เข้าสู่ระบบ `401`
  - ยืนยันฐาน `lthai` หลัง migration อัตโนมัติ: สร้างตารางสต็อกใหม่ครบ พร้อม 4 หมวดตั้งต้น (`FUEL`, `SUPPLIES`, `CHEMICALS`, `PARTS`), ให้สิทธิ์ `stock.read`/`stock.manage` แก่ผู้ดูแลระบบ (`role_id=1`), ไม่มีรายการทดลอง (`stock_items=0`, `stock_movements=0`, `finished_stock_movements=0`) และข้อมูลเดิมครบ 100% (`employees=37`, `colors=90`, `color_images=88`, `users=2`)
  - เพิ่มกฎถาวร **24-Hour Time Rule** ใน `AGENTS.md` และ `design-system/lthai/MASTER.md` พร้อม `Clock24hField` (`วันที่ + ชม. 00–23 + นาที 00–59`), `hourCycle: 'h23'` ทุกจุดแสดงเวลา และ static guard test ป้องกัน `<input type="datetime-local">` / `type="time"`
- เก็บกวาดชุด QA เรียบร้อยแล้ว: ลบ container `lthai-stock-qa-qa-{web,api,pg}-1`, volume `lthai-stock-qa_stock_qa_pgdata`, network `lthai-stock-qa_default`, image `lthai-stock-qa-qa-{api,web}` และโฟลเดอร์ชั่วคราว `.qa/stock-hub` เหลือเฉพาะ `lthai-docker` เป็น stack เดียวของ LThai และเหลือเฉพาะฐาน `lthai` / `postgres` ใน `lthai-docker-pg-1`
- ขั้นถัดไป: ใช้งานศูนย์รวมสต็อกโรงงานได้ที่ `http://127.0.0.1:3001` → เมนู `สต็อก`; งานพัฒนาหรือแก้ไขรอบถัดไปทั้งหมดทำบน branch `new_feature` (ซิงก์ตรงกับ `main` แล้ว) ใน worktree `d:\LThai-ag-fortest`

## พัฒนาและทดสอบบน QA แล้วบน branch `new_feature` — ศูนย์รวมสต็อกโรงงาน (Centralized Stock Hub)

- พัฒนาโมดูล **ศูนย์รวมสต็อกโรงงาน (Centralized Stock Hub)** ครบทั้งฝั่งหลังบ้านและหน้าเว็บบน branch `new_feature` ตาม [เอกสารออกแบบ](superpowers/specs/2026-12-02-stock-hub-design.md), [แผนพัฒนา](superpowers/plans/2026-12-02-stock-hub.md), [ADR 0013](adr/0013-centralized-stock-hub-and-inventory-ledger.md) และ [MASTER.md](../design-system/lthai/MASTER.md) โดยยังไม่แตะ `main` หรือฐานหลัก `lthai`:
  - **หลังบ้าน & ฐานข้อมูล (`apps/api/src/stock/{schema,numbers,images,finished,store,routes}.ts` + เชื่อม `database.ts`, `app.ts`, `kiln-workflow/store.ts`, `finishing/qc.ts`, `pressing/catalog.ts`):**
    - เพิ่มตาราง `stock_categories` (ตั้งต้น 4 หมวด `FUEL`, `SUPPLIES`, `CHEMICALS`, `PARTS`), `stock_items` (รหัสอัตโนมัติ `<CAT_CODE>-001` และคำนวณทศนิยม 3 ตำแหน่งด้วยจำนวนเต็มมิลลิหน่วย), `stock_item_images` (บีบอัด WebP ≤ 512 KiB, ตรวจ APNG/ภาพเคลื่อนไหว/MIME, `Cache-Control: private, max-age=60` + `ETag`/`304`), `stock_movements` และ `finished_stock_movements`
    - เพิ่มสิทธิ์ 2 ระดับ `stock.read` / `stock.manage` (ให้ `role_id=1` อัตโนมัติ, คงความเข้ากันได้กับ `finishing.read` แบบ redacted และ `pressing.read`, ไม่ส่งเลขบัตร/ประกันสังคมในรายชื่อพนักงาน)
    - ป้องกันยอดติดลบทั้งฝั่งคลังทั่วไปและสต็อกกระเบื้อง รวมถึงบล็อกการลดยอดจัดสรร QC (`saveWorkflow` / `voidReceipt`) เมื่อมีการเบิกสต็อกกระเบื้องออกไปแล้ว และป้องกันการลบ `pressing_types` ที่ถูกอ้างอิงใน `finished_stock_movements`
  - **หน้าเว็บ (`apps/web/src/lib/stock.ts`, `apps/web/src/components/stock/{panel,overview-tab,general-tab,finished,history-tab,modals}.tsx`, `apps/web/src/app/globals.css`):**
    - ธีม Warm Low-Glare Sage (Light/Dark), System-Wide Alert (`InlineAlert`, `useAlert().toast`, `confirm` — ไม่มี `window.alert`/`window.confirm`), แถบ KPI 4 การ์ด, แถบหมวดหมู่ยืดหยุ่น + ปุ่มจัดการหมวดหมู่, การ์ดสรุปอ่านอย่างเดียว `วัตถุดิบดิน` และ `สต็อกดินปั๊ม`, ตารางแจ้งเตือนหมด/ใกล้หมด
    - ตาราง **แบบที่ 2 (ภาพขนาดย่อ 44×44 px + คลิกขยาย Lightbox)** ทั้งคลังทั่วไปและสต็อกกระเบื้อง (ดึงภาพสีจาก `color_chart_images` อัตโนมัติ) พร้อมค้นหา/กรอง, รับเข้า–เบิกออก–ปรับยอด–ยกเลิกรายการพร้อมเหตุผล และประวัติรับ–เบิกรวม
- สำรองและตั้งชุด QA แยกแล้ว (ไม่แตะระบบหลัก `lthai-docker` พอร์ต `3001` หรือฐานหลัก `lthai`):
  - **ไฟล์สำรองฐานหลัก:** `data/backups/stock-hub-qa-20261202-112945-957/lthai.dump` (SHA-256 `0E66D396D92674867807B2980686E8C6BA09BBBA736FE4470139999B880A8617`, `2,584,255` bytes)
  - **ฐาน QA & ชุด Docker แยก (`lthai-stock-qa`):** รันแยกด้วย `.qa/stock-hub/compose.qa.yaml` + `.qa/stock-hub/.env.qa` (นอก Git, แยก network `lthai-stock-qa_default` และ volume `lthai-stock-qa_stock_qa_pgdata` ออกจาก `lthai-docker` 100%) ประกอบด้วย `lthai-stock-qa-qa-pg-1` (`127.0.0.1:5497`, ฐาน `lthai_stock_qa`), `lthai-stock-qa-qa-api-1` (ภายใน `qa-api:4000`) และ `lthai-stock-qa-qa-web-1` (**`http://127.0.0.1:3197`**) ทั้ง 3 container healthy ครบ พร้อมยืนยันฐานหลัก `lthai-docker-pg-1` คงเหลือเฉพาะฐาน `lthai`/`postgres` และข้อมูลเดิม 100% (`employees=37`, `colors=90`, `color_images=88`, `users=2`, `stock_categories=NULL`)
  - **บัญชี QA ชั่วคราว:** เก็บนอก Git ที่ `.qa/stock-hub/qa-account.txt` (`qa_stock`) พร้อมข้อมูลตัวอย่าง 3 รายการคลังทั่วไป (รวมรูปสินค้า `ไม้กวาดดอกหญ้า`) และสต็อกกระเบื้อง 1 รายการ (`80` แผ่น) ให้ตรวจรับได้ทันที
- ผลตรวจสดหลังแก้ล่าสุด:
  - `npm run check`: ผ่าน (`0 errors`)
  - `npm run test --workspace=@lthai/api` บนฐาน QA `lthai_stock_qa` (`KILN_QA_MODE=true`): ผ่าน **196/196** (ข้าม 9 ตามเงื่อนไขเดิม, ล้ม 0)
  - `npm run test --workspace=@lthai/web`: ผ่าน **150/150** (รวม static guard ของ System-Wide Alert), `npm run test:legacy`: ผ่าน **14/14**, `npm run build` (API + เว็บ): ผ่าน
  - ตรวจเบราว์เซอร์จริงบน `http://127.0.0.1:3197` ผ่านครบทั้ง 9 ขั้นตอน (**0 console errors, 0 page errors, 0 failed network requests**) ทั้ง Light/Dark Mode, Desktop `1440×900` และ Mobile `375×812` (ไม่ล้นแนวนอน), อัปโหลด/แสดงภาพ + Lightbox, ค้นหา, รับเข้า–เบิกออก–กันยอดติดลบ–ปรับยอด–ยกเลิกรายการ และสต็อกกระเบื้องพร้อมภาพชาร์ตสี
- ขั้นถัดไป: ผู้ใช้ตรวจรับโมดูลศูนย์รวมสต็อกที่ `http://127.0.0.1:3197` แล้วแจ้งยืนยันว่าจะเก็บข้อมูลหรือแก้จุดไหนเพิ่มเติม ก่อนสำรองฐานหลักอีกรอบและ merge/deploy ขึ้น `lthai-docker` (`3001`) พร้อมเก็บกวาดฐานและเซิร์ฟเวอร์ QA

## ออกแบบเสร็จและผ่านตรวจทานแล้ว — ศูนย์รวมสต็อกโรงงาน (Centralized Stock Hub) บน branch `new_feature`

- สรุปความต้องการครบทั้ง 2 รอบ (Q1–Q9) พร้อมแบบจำลองโต้ตอบและผ่านการตรวจทานกับโค้ด/สคีมาฐานข้อมูลจริง (Builder Review) เรียบร้อยแล้ว ยังไม่ได้เขียนโค้ดหรือรัน migration:
  - **เอกสารออกแบบฉบับสมบูรณ์:** `docs/superpowers/specs/2026-12-02-stock-hub-design.md`
  - **ADR 0013:** `docs/adr/0013-centralized-stock-hub-and-inventory-ledger.md`
  - **คำศัพท์โดเมน:** อัปเดตเพิ่มคำศัพท์คลังทั่วไปและบัญชีเคลื่อนไหวแล้วใน `GLOSSARY.md`
- ข้อยุติหลักที่ผู้ใช้ยืนยันแล้ว (ไม่ต้องถามซ้ำ):
  - **รูปแบบ UI:** ตาราง **แบบที่ 2 (มีภาพสินค้าขนาดย่อ 44×44 px + คลิกขยาย Lightbox)** โดย `สต็อกกระเบื้อง` ดึงภาพสีจาก `color_chart_images` อัตโนมัติ และ `คลังทั่วไป` แนบรูปได้ 0–1 รูป (บีบอัด WebP เก็บใน `stock_item_images` บน PostgreSQL)
  - **โครงสร้างแท็บ:** `ภาพรวมสต็อก` (KPI 4 การ์ด + การ์ดสรุปทุกหมวด + การ์ดอ่านอย่างเดียว `วัตถุดิบดิน`/`สต็อกดินปั๊ม` + ตารางแจ้งเตือนหมด/ใกล้หมด), `สต็อกกระเบื้อง` (ยอดสุทธิ QC + ยอดยกมา/ปรับยอด − เบิกออก พร้อมค้นหา/กรอง), `สต็อกดินปั๊ม` (`PressingPanel stockOnly`), แท็บแยกตามหมวดหมู่คลังทั่วไป (ตั้งต้น 4 หมวด: `น้ำมันและเชื้อเพลิง`, `อุปกรณ์และของใช้`, `น้ำยาและสารเคมี`, `อะไหล่และซ่อมบำรุง` เพิ่ม/แก้/ปิดได้), และ `ประวัติรับ–เบิก`
  - **กติกาธุรกิจ:** ตัดยอดทันที 1 ขั้นตอน ห้ามยอดติดลบ (รวมกันลดยอดจัดสรร QC ใน `kiln-workflow/store.ts` จนติดลบ), คีย์ผิดใช้การยกเลิกรายการพร้อมเหตุผล (คืนยอดอัตโนมัติ ไม่ลบประวัติ), สินค้าที่เคยเคลื่อนไหวแล้วใช้ปิดใช้งานแทนลบถาวร
  - **สิทธิ์ 2 ระดับ:** `stock.read` (ดูสต็อกและประวัติ) และ `stock.manage` (จัดการสต็อก รับเข้า–เบิกออก ปรับยอด ยกเลิกรายการ และทะเบียน/หมวดหมู่) โดยผู้ดูแลระบบ (`role_id=1`) ได้รับอัตโนมัติ
- สถานะระบบหลัก: `lthai-docker` (`http://127.0.0.1:3001`, PostgreSQL `5434`) healthy ปกติ ยังไม่มีฐานหรือเซิร์ฟเวอร์ QA ค้างอยู่
- ขั้นถัดไป: ในแท็บแชทใหม่บน branch `new_feature` ให้เขียนแผนพัฒนา (`docs/superpowers/plans/2026-12-02-stock-hub.md`), สำรองฐาน `lthai` → กู้คืนลงฐาน QA แยก `lthai_stock_qa`, พัฒนาตามสเปกด้วย TDD + `vercel-react-best-practices` + `MASTER.md`, ทดสอบอัตโนมัติ + เบราว์เซอร์จริงบน QA และส่งให้ผู้ใช้ตรวจรับก่อนนำขึ้นระบบหลัก

## ขึ้นระบบหลักแล้ว (`lthai-docker` 3001) — ปรับ UX/UI `ตรวจสอบคุณภาพ(QC)` (Chip Picker อาการเสีย + จัดสรรอัจฉริยะ 500+40) และแก้บั๊ก `410` หน้า `สต็อก → สินค้าสำเร็จ`

- ผู้ใช้ตรวจรับบน QA และสั่งนำขึ้นระบบหลัก `lthai-docker` (`http://127.0.0.1:3001`) เมื่อ 2 ธันวาคม 2026: รวม `new_feature` (`0684015`) เข้า `main` แบบ `--no-ff` (`885a16f`), push `origin/main`, และรีซิงก์ `new_feature` ให้ตรงกับ `main` เพื่อพัฒนาต่อตามกติกาใน `AGENTS.md`
- สำรองฐานหลักสดก่อน deploy ที่ `data/backups/qc-ux-release-20261202-102616-287/lthai.dump` (SHA-256 `0AEFFC355B7771751602FDB8229632DAEF33F94C774C4AD47AAF34A467702DFC`, `455` entries) และเก็บสำรองก่อน QA ที่ `data/backups/qc-ux-qa-20261202-100443-921/lthai.dump` ไว้นอก Git ไม่มีการเปลี่ยนแปลงฐานข้อมูลหรือ restore QA ทับ `lthai`
- Build และ deploy `lthai-docker` (`api`, `web`) จาก `main` (`885a16f`) บน `D:/LThai` ผ่านและ healthy ครบทั้ง 3 บริการ (`pg`, `api`, `web`): `GET http://127.0.0.1:3001/` ตอบ `200`, `/api/health` ตอบ `{"ok":true,"database":"postgresql"}`, `/api/kiln/state` ปฏิเสธผู้ไม่เข้าสู่ระบบ `401`, และยืนยันข้อมูลฐาน `lthai` ครบเหมือนเดิม (`90` สี, `88` ภาพชาร์ตสี, `37` พนักงาน, `2` บัญชีผู้ใช้เดิม, `0` ออเดอร์ทดลอง)
- เก็บกวาดชุด QA เรียบร้อยแล้ว: ปิดเซิร์ฟเวอร์ QA (`3199`/`4199`), ลบฐาน QA `lthai_qc_ux_qa` และโฟลเดอร์ชั่วคราว `.qa/qc-ux` เหลือเฉพาะฐาน `lthai` และ `postgres` และเหลือ `lthai-docker` เป็น stack เดียวของ LThai
- ขั้นถัดไป: ใช้งานหน้า `ตรวจสอบคุณภาพ(QC)` โฉมใหม่ (KPI 4 การ์ด + Chip Picker อาการเสีย + จัดสรรอัจฉริยะ) และหน้า `สต็อก → สินค้าสำเร็จ` ได้ที่ `http://127.0.0.1:3001`; งานพัฒนาหรือแก้ไขรอบถัดไปทั้งหมดทำบน branch `new_feature` (ซิงก์ตรงกับ `main` แล้ว) ใน worktree `d:\LThai-ag-fortest`

## พัฒนาและทดสอบใน QA แล้วบน branch `new_feature` — ปรับ UX/UI `ตรวจสอบคุณภาพ(QC)` (Chip Picker อาการเสีย + จัดสรรอัจฉริยะ 500+40) และแก้บั๊ก `410` หน้า `สต็อก → สินค้าสำเร็จ`

- ปรับปรุง UX/UI หน้า **`ตรวจสอบคุณภาพ(QC)`** และแก้บั๊กหน้า **`สต็อก → สินค้าสำเร็จ`** ตามข้อยุติ Q1–Q4 (เลือก **แบบที่ 1 Chip Picker** สำหรับอาการเสีย 23 รายการ) บน branch `new_feature` โดยไม่แตะ `main` หรือฐานหลัก `lthai`:
  - **แก้บั๊ก `410 Gone` ที่ `สต็อก → สินค้าสำเร็จ` (`apps/web/src/components/stock/finished.tsx`):** ตัดการเรียก `/api/finishing/qc` ที่ถูกยกเลิกแล้วออก และแก้ข้อความอ้างอิงจาก `รอบเผาและไฟ` เป็น `ตรวจสอบคุณภาพ(QC) → จัดสรรออเดอร์ / รับสต็อก`
  - **ยกระดับหน้า `ตรวจสอบคุณภาพ(QC)` (`apps/web/src/lib/qc-ui.ts`, `components/qc-documents/{page,entry-form,allocations-tab}.tsx`, `globals.css`):** เพิ่มแถบ KPI 4 การ์ด + ป้ายนับค้างบน 3 แท็บ + แถบนำทางขั้นถัดไปในใบ QC; เปลี่ยนตัวเลือกผู้คัดเป็น Checkbox 2 คอลัมน์ค้นหาได้; เปลี่ยนอาการเสีย 23 รายการเป็น Chip Picker (8 อาการพบบ่อย + ค้นหา + ดูครบ 23 อาการ + เพิ่มอาการเอง, พิมพ์ A4 `LT-PD-S-01` ครบ 23 อาการเหมือนเดิม); เพิ่มปุ่มลัด `ใส่ที่เหลือทั้งหมดเป็น A+` และ `บันทึกและยืนยันทันที`; ปรับหน้าจัดสรรให้โชว์ `ลูกค้าสั่ง / กันแล้ว / ขาดอีก / ส่วนเกินลงสต็อกได้` พร้อมปุ่มลัด 1 คลิก `กันให้ออเดอร์` และ `รับส่วนเกินเข้าสต็อก` โดยคำนวณยอดเริ่มต้นไม่เกินยอดออเดอร์
- สำรองฐานหลักสดที่ `data/backups/qc-ux-qa-20261202-100443-921/lthai.dump` (SHA-256 `2B1576B3339379879299E115163FEBD523EFC007C01876604C11708D70C2ABA0`) กู้ลงฐาน QA `lthai_qc_ux_qa` และเปิดเซิร์ฟเวอร์ QA แยกที่ **`http://127.0.0.1:3199`** (API `4199`, บัญชีใน `.qa/qc-ux/qa-account.txt`)
- ผลตรวจสดหลังแก้ล่าสุด: `npm run check` ผ่าน (`0 errors`), `npm run test --workspace=@lthai/web` ผ่าน **147/147**, `npm run build --workspace=@lthai/web` ผ่าน, และตรวจเบราว์เซอร์จริงเคส `สั่ง 500 + เผื่อ 10% (550) → เสียชุบ 5 (545) → เสียเตา 5 (ร้าวหลัง) → A+ 540 → กันออเดอร์ 500 → ลงสต็อก 40 → เห็น 40 แผ่นที่ สต็อก → สินค้าสำเร็จ` ผ่านครบ 7 ขั้น (**0 console/page errors, 0 HTTP 410**, Dark Mode & Mobile `375px` ไม่ล้นแนวนอน) พร้อมวางชุด `QA-500-TRY-ME` ไว้ให้ผู้ใช้กดลองเองบน QA
- ขั้นถัดไป: ผู้ใช้ตรวจรับหน้า QC และสต็อกสินค้าสำเร็จที่ `http://127.0.0.1:3199` แล้วแจ้งยืนยันเพื่อ merge เข้า `main`, deploy `lthai-docker` (`3001`) และเก็บกวาดชุด QA

## ขึ้นระบบหลักแล้ว (`lthai-docker` 3001) — ปรับโฉมงานเตา 4 แท็บ (สถานะ 4 สี + ตารางจองราง 7 วัน + ฟอร์มสรุปผลพร้อมรูป) และเชื่อม `ตรวจสอบคุณภาพ(QC)`

- ผู้ใช้ตรวจรับบน QA และสั่งนำขึ้นระบบหลัก `lthai-docker` (`http://127.0.0.1:3001`) เมื่อ 2 ธันวาคม 2026: รวม `new_feature` (`3c73b4a`) เข้า `main` แบบ `--no-ff` (`0ad5587`), push `origin/main`, และรีซิงก์ `new_feature` ให้ตรงกับ `main` เพื่อพัฒนาต่อตามกติกาใน `AGENTS.md`
- สำรองฐานหลักสดก่อน deploy ที่ `data/backups/kiln-redesign-release-20261202-091227-861/lthai.dump` (SHA-256 `021AA82E521E94CF1FA240EF41F6C50B80A6A550201E851D51C98A2C645C2EF3`, `446` entries) และเก็บสำรองก่อน QA ที่ `data/backups/kiln-redesign-qa-20261201-160822-113/lthai.dump` ไว้นอก Git ไม่มีการ restore ฐาน QA ทับ `lthai` และไม่นำข้อมูลทดลองหรือบัญชี QA เข้าฐานหลัก
- Build และ deploy `lthai-docker` (`api`, `web`) จาก `main` (`0ad5587`) บน `D:/LThai` ผ่านและ healthy ครบทั้ง 3 บริการ (`pg`, `api`, `web`): `GET http://127.0.0.1:3001/` ตอบ `200`, `/api/health` ตอบ `{"ok":true,"database":"postgresql"}`, `/api/kiln/state` ปฏิเสธผู้ไม่เข้าสู่ระบบ `401`, ตาราง `kiln_round_images` ถูกสร้างเรียบร้อยบน `lthai`, และยืนยันข้อมูลเดิมครบ (`90` สี, `88` ภาพชาร์ตสี, `37` พนักงาน, `2` บัญชีผู้ใช้เดิม, `0` ออเดอร์ทดลอง)
- เก็บกวาดชุด QA เรียบร้อยแล้ว: ปิดเซิร์ฟเวอร์ QA (`3198`/`4198`), ลบฐาน QA `lthai_kiln_redesign_qa` และโฟลเดอร์ชั่วคราว `.qa/kiln-redesign` เหลือเฉพาะฐาน `lthai` และ `postgres` และเหลือ `lthai-docker` เป็น stack เดียวของ LThai
- ขั้นถัดไป: ใช้งานงานเตาโฉมใหม่ (4 แท็บ: ภาพรวม 4 สี / วางแผนตาราง 7 วัน / ประวัติพร้อมรูป / ตั้งค่าเตา 1–8) และตรวจสอบคุณภาพ(QC) 3 แท็บได้ที่ `http://127.0.0.1:3001`; งานพัฒนาหรือแก้ไขรอบถัดไปทั้งหมดทำบน branch `new_feature` (ซิงก์ตรงกับ `main` แล้ว) ใน worktree `d:\LThai-ag-fortest`

## พัฒนาและทดสอบใน QA แล้วบน branch `new_feature` — ปรับโฉมงานเตา 4 แท็บ (สถานะ 4 สี + ตารางจองราง 7 วัน + ฟอร์มสรุปผลพร้อมรูป) และเชื่อม `ตรวจสอบคุณภาพ(QC)`

- ออกแบบและพัฒนาโมดูล **งานเตา** และจุดเชื่อม **ตรวจสอบคุณภาพ(QC)** ตามข้อยุติ Q1–Q10 ([แบบออกแบบเต็ม](superpowers/specs/2026-12-01-kiln-redesign-design.md), [ADR 0012](adr/0012-kiln-live-status-and-color-chart-reference.md), [แผนพัฒนา](superpowers/plans/2026-12-01-kiln-redesign.md), และ [GLOSSARY.md](../GLOSSARY.md)) บน branch `new_feature` โดยยังไม่แตะ branch `main` หรือระบบหลัก `lthai-docker` (`3001`)
- สิ่งที่พัฒนาแล้ว:
  - **หลังบ้าน & ฐานข้อมูล (`kiln-prototype/model.ts`, `kiln-workflow/{schema,store,routes}.ts`, `qc-documents/{model,types}.ts`, `app.ts`):**
    - ทะเบียนเตา 1–8 (`30 ตร.ม./ราง`, 2 รางรถต่อเตา, ปิดใช้งานเตา 5 และ 7 เป็นค่าเริ่มต้น) พร้อมคำสั่ง `kiln-config` (ห้ามปิดเมื่อมีรอบเผา/ของเตรียม/แผนค้าง), `kiln-pause`/`kiln-resume` (สถานะเหลือง), `plan-edit` (ย้ายเตา/รางได้เมื่อยังไม่มีของเตรียม), `start` (รับ `planLoads` เข้าเตาตรงจากแผนโดยไม่ต้องกด `rail-ready` และไม่บล็อกด้วยช่วงอุณหภูมิเดิม), และ `unload-summary` (ยืนยันเอาออกทีเดียวพร้อมผลรวม/สภาพสี/หมายเหตุ/รูปภาพ WebP 0–3 รูป)
    - ดึง `colorTempMin`, `colorTempMax`, `atmosphere` (`O`/`R`) จาก `color_chart_entries` + `color_reference_temperatures` เข้าสู่ `catalog()` และเปิดรับเกรด `A+` ให้ออเดอร์และสต็อกอัตโนมัติ
    - เพิ่มตาราง `kiln_round_images` เก็บภาพหลังเผาแบบบีบอัด WebP (≤ 1 MiB/รูป, สูงสุด 3 รูป) พร้อม `GET /api/kiln/images/:id` และส่ง `unloadSummary` + `imageIds` ไปแสดงใน `qcCandidates` และ `qcReports`
  - **หน้าเว็บ (`components/kiln/*`, `lib/kiln.ts`, `components/qc-documents/{page,allocations-tab,repair-tab}.tsx`, `globals.css`):**
    - หน้า **งานเตา** เหลือ 4 แท็บ (`ภาพรวม`, `วางแผน`, `ประวัติ`, `ตั้งค่า`), ถอด `รอบเผาและไฟ`, `QC`, `รายงาน` และช่วงอุณหภูมิเดิมออก, แสดงกระดานสถานะสด 4 สี (`เขียว` ว่าง, `เทา` กำลังเผา, `เหลือง` หยุดเช็ก, `แดง` ปิดใช้งานย้ายลงล่างสุด), ตารางจองรางรายวัน 7 วัน, แจ้งเตือนไม่บล็อกเมื่อเกิน `30 ตร.ม.` หรืออุณหภูมิ/`O`/`R` ต่างกัน, ฟอร์มยืนยันเอาออกพร้อมแนบ 0–3 รูป และ Lightbox ดูภาพ
    - หน้า **ตรวจสอบคุณภาพ(QC)** รวมเป็น 3 แท็บ (`ใบตรวจสอบคุณภาพ (LT-PD-S-01)`, `จัดสรรออเดอร์ / รับสต็อก`, `ซ่อม / เผาซ้ำ`) พร้อมแสดงผลสรุปหลังเผา + รูปภาพจากงานเตาทั้งในคิวเปิดใบและหน้าใบ QC โดยคงแบบพิมพ์ A4 `print.css` และเกณฑ์ `A+ / เสีย / ไม่สุก / แต้ม` เดิมครบถ้วน
- สำรองและตั้งฐาน QA แยกแล้ว (ไม่แตะฐานหลัก `lthai`):
  - สำรองฐานหลักสดที่ `data/backups/kiln-redesign-qa-20261201-160822-113/lthai.dump` (SHA-256 `50EB6EE49B85508DFA6EEE0F50B4CB615D025E5598BF9418E653B5B08A2EC582`) กู้ลงฐาน QA `lthai_kiln_redesign_qa`
  - เปิดเซิร์ฟเวอร์ QA แยกที่ **`http://127.0.0.1:3198`** (API `4198`, ฐาน `lthai_kiln_redesign_qa`, บัญชีตรวจรับชั่วคราวเก็บนอก Git ที่ `.qa/kiln-redesign/qa-account.txt`) และตรวจฐานหลัก `lthai` ยืนยันไม่เปลี่ยนแปลง (`orders=0`, `users=2`, `kiln_rev=18`, ไม่มีตาราง `kiln_round_images`) — **สถานะล่าสุด:** ปิดเซิร์ฟเวอร์ QA ชั่วคราวแล้วตามคำขอผู้ใช้ (พอร์ต `3198`/`4198` ปิดแล้ว) โดยยังคงฐาน QA `lthai_kiln_redesign_qa`, ข้อมูลทดสอบ และไฟล์สำรองไว้พร้อมเปิดทดสอบต่อเมื่อกลับมา
- ผลตรวจสดหลังแก้ล่าสุด (รวมแก้บั๊ก HTML5 `min="1"` ช่องกรอกหน่วยแผ่นที่พบระหว่างตรวจเบราว์เซอร์):
  - `npm run check` (TypeScript ทั้ง API และเว็บ): ผ่าน (`0 errors`)
  - `npm run test --workspace=@lthai/api` บนฐาน QA แยก: ผ่าน **189/189** (รวม `kiln-prototype-store` 4 เคส, ข้าม 9 opt-in เดิม, ล้ม 0)
  - `npm run test --workspace=@lthai/web`: ผ่าน **143/143**, `npm run test:legacy`: ผ่าน **14/14**, `npm run build` (API + เว็บ): ผ่าน
  - ตรวจเบราว์เซอร์จริงบน `http://127.0.0.1:3198` ครบทุก flow (4 แท็บงานเตา, ตารางจอง 7 วันทั้งหน่วยแผ่นและตร.ม., เตือน >30 ตร.ม. + ต่างอุณหภูมิ/`O`/`R`, สลับเหลือง/กลับมาใช้งาน, เข้าเตาเทา, ยืนยันเอาออก + อัปโหลดรูป + Lightbox ในประวัติและหน้า QC, 3 แท็บ QC, เปิด/ปิดเตา 7 ในตั้งค่า, Dark Mode, Mobile 375px ไม่ล้นแนวนอน, 0 console/page errors)
- ขั้นถัดไป: ผู้ใช้ตรวจรับหน้างานจริงที่ `http://127.0.0.1:3198` แล้วแจ้งยืนยันว่าจะเก็บข้อมูลหรือแก้จุดไหนเพิ่มเติม ก่อนสำรองฐานหลักอีกรอบและ merge/deploy ขึ้น `lthai-docker` (`3001`) พร้อมเก็บกวาดฐาน QA

## ขึ้นระบบหลักแล้ว (`lthai-docker` 3001) — หน้าชาร์ตสี Swatch Card Grid + Ideal Pagination และภาพชาร์ตสี 88/90 สี

- ผู้ใช้ตรวจรับและสั่ง merge เข้า `main` และ deploy ขึ้นระบบหลัก `lthai-docker` (`http://127.0.0.1:3001`) เมื่อ 1 ธันวาคม 2026: รวม `new_feature` (`471560f`) เข้า `main` แบบ `--no-ff` (`82b5233`), push `origin/main`, และรีซิงก์ `new_feature` ให้ตรงกับ `main` เพื่อพัฒนาต่อตามกติกาใน `AGENTS.md`
- สำรองฐานหลักสดก่อน deploy ที่ `data/backups/color-chart-ui-release-20261201-141555-433/lthai.dump` (SHA-256 `CAEDA3C21AC9BA418FA927391E88508CF4D15E87AC1F793A84EEF237E1743149`, `446` entries) ไม่มี DB migration เพิ่มเติมและไม่มีการ restore QA ทับ `lthai`
- Build และ deploy `lthai-docker` (`api`, `web`) จาก `main` (`82b5233`) บน `D:/LThai` ผ่านและ healthy ครบทั้ง 3 บริการ (`pg`, `api`, `web`): `GET http://127.0.0.1:3001/` ตอบ `200`, `/api/health` ตอบ `{"ok":true,"database":"postgresql"}`, `/api/color-chart` ปฏิเสธผู้ไม่เข้าสู่ระบบ `401` และตรวจฐาน `lthai` ยืนยันข้อมูลเดิมครบ (`90` สี, `88` ภาพ, `2` บัญชีผู้ใช้เดิม, `37` พนักงาน, เหลือเฉพาะฐาน `lthai` และ `postgres` ไม่มีชุด QA ค้าง)
- ขั้นถัดไป: ใช้งานหน้าชาร์ตสีโฉมใหม่ได้ที่ `http://127.0.0.1:3001` → หมวดหมู่ → ชาร์ตสี; งานพัฒนาหรือแก้ไขรอบถัดไปทั้งหมดทำบน branch `new_feature` (ซิงก์ตรงกับ `main` แล้ว) ใน worktree `d:\LThai-ag-fortest`

## พัฒนาและตรวจรับบน QA แล้วบน branch `new_feature` — หน้าชาร์ตสีแบบ Swatch Card Grid + Ideal Pagination

- ออกแบบและพัฒนาหน้า **หมวดหมู่ → ชาร์ตสี** (`apps/web/src/lib/color-chart.ts`, `apps/web/src/components/color-chart/panel.tsx`, `apps/web/src/app/globals.css`, `apps/web/tests/color-chart.test.ts`) ตามข้อยุติ Q1–Q4 (เฉพาะฝั่งเว็บ ไม่แก้ API/สิทธิ์/ฐานข้อมูล) และคงหน้าต่างรายละเอียด `ChartDialog` พร้อมภาพเต็ม `900×330` เดิมครบถ้วน
- สิ่งที่พัฒนาแล้ว:
  - แสดงสีเป็น **Swatch Card Grid** ค่าเริ่มต้น **15 สีต่อหน้า** (5×3 บน Desktop, ยุบเป็น 4 → 3 → 2 คอลัมน์ตามขนาดจอ) ครอปแถบขาวล่างออกบนการ์ดเพื่อโชว์ผิวกระเบื้องและเฉดสีชัดเต็มกรอบ (`height: clamp(60px, 8.2dvh, 88px)`), แยกชื่อไทยเด่น + อังกฤษรอง, และแถบป้ายอุณหภูมิ + บรรยากาศ `O ออกซิเจน` / `R รีดักชัน` ใน 1 แถวกระชับ
  - แถบด้านบนบรรทัดเดียว: ค้นหาชื่อสี + ตัวกรองบรรยากาศ `ทั้งหมด (90) / O ออกซิเจน (86) / R รีดักชัน (4)` + ปุ่ม `เพิ่มรายการ`
  - แถบ **Ideal Pagination** ด้านล่าง: ช่วงรายการ (`1–15 จาก 90 สี`), ปุ่ม `ก่อนหน้า`/`ถัดไป`, เลขหน้าแบบย่ออัจฉริยะ (`buildPaginationSlots`) และตัวเลือก `12 / 15 / 20 สีต่อหน้า` รีเซ็ตกลับหน้า 1 อัตโนมัติเมื่อค้นหาหรือกรอง
- ผลตรวจสดหลังแก้ล่าสุด: `npm run typecheck --workspace=@lthai/web` ผ่าน (`0 errors`), `npm run test --workspace=@lthai/web` ผ่าน **138/138**, `npm run build --workspace=@lthai/web` ผ่าน และตรวจเบราว์เซอร์จริงบนชุด QA แยก (`127.0.0.1:3195`, 0 console/page errors) ยืนยันพอดี 1 หน้าจอไม่ต้องสกอเมาส์ทั้ง `1440×900` (`y = 824.58px`) และ `1280×800` (`y = 799.97px`), ตัวกรอง `O`/`R`, Pagination, Modal, Dark Mode และ Mobile `375px` ผ่านครบ
- เก็บกวาดชุด QA เรียบร้อย: หยุดเซิร์ฟเวอร์ QA (`3195`/`4000`), ลบฐาน QA `lthai_color_ui_qa` และบัญชีชั่วคราวแล้ว เหลือเฉพาะ `lthai-docker` (`3001`, ฐาน `lthai`) healthy ทั้ง 3 บริการ และคงไฟล์สำรองไว้นอก Git
- ขั้นถัดไป: รอคำสั่งงานพัฒนาต่อบน branch `new_feature` หรือคำสั่ง merge เข้า `main` เพื่อนำขึ้นระบบหลัก `lthai-docker` (`3001`)

## นำเข้าภาพชาร์ตสีขึ้นฐานหลัก `lthai` แล้ว (88/90 สี) — branch `new_feature`

- ผู้ใช้ยืนยันผลซ้อมบน QA และอนุมัตินำเข้าภาพชาร์ตสีจาก `D:\ภาพงาน\ภาพชาต์สี\` (ดาวน์โหลดจาก `http://l-thai.co.th` และจัดชื่อรูปแบบ `ชื่อไทย(อังกฤษ).jpg` ครบ 89 สี + กลุ่มรหัสกระเบื้อง 92 รูปในโฟลเดอร์ย่อย) เข้าฐานหลัก `lthai` (`lthai-docker` พอร์ต `3001`) โดยไม่แก้โค้ดโปรแกรมหรือโครงสร้างฐานข้อมูล
- สำรองฐานหลักสดก่อนและหลังนำเข้าไว้นอก Git:
  - ก่อนซ้อม QA: `data/backups/color-chart-images-qa-20261201-105718-507/lthai.dump` (SHA-256 `E5938CB8E4AA6840625BBB863E5D9EBC08B9FE89C8AF697B271962D2C9C4C419`, 446 entries)
  - ก่อนนำเข้าจริง: `data/backups/color-chart-images-release-20261201-110303-119/lthai.dump` (SHA-256 `5954A7B5A6024424CB6462A3218D3FB0FD7E1AD51E85DF48672EC47914A09E09`, 446 entries)
  - หลังนำเข้าจริง: `data/backups/color-chart-images-release-20261201-110303-119/lthai-after.dump` (SHA-256 `582972F3960CA0A02AADCD1789CFE9DC5451041E4D0D1969CCC043C25F659605`)
- ผลนำเข้าลง `lthai` ใน transaction เดียวด้วยสคริปต์ `.qa/color-chart-images/import-images.mjs` (นอก Git) ที่ใช้ตัวแปลง WebP เดียวกับ `apps/api/src/color-chart/images.ts`:
  - อัปโหลดครบ **88/90 รายการ** (เติมใหม่ 51 รายการ, ทับเดิม 37 รายการ โดย 34 ภาพ MD5 ตรงของเดิมทุกไบต์ และแก้ภาพผิดสี 3 รายการคือ `id 1 ดินแดง`, `id 5 ดินสีสีแกรนิตเคลือบใส`, `id 36 ดินสีสีดำ`), ตรวจ decode WebP ผ่านครบทั้ง 88 ภาพ (`900×330`, `5.9–61.7 KiB`, ภาพซ้ำ = 0)
  - คง 2 รายการที่ไม่มีไฟล์ (`id 64 วาดลาย`, `id 72 แดงส้ม (POPPY RED)`) ว่างไว้ และข้าม `ขาวคละ(Mixed White).jpg` ที่ไม่มีใน `color_chart_entries` โดยไม่แก้ชื่อสีเดิมในฐาน
  - ตรวจแฮชทุกตารางยืนยัน 56 ตารางอื่นคงเดิม 100% เปลี่ยนเฉพาะ `color_chart_images` (`37 → 88`) และ `audit` (`178 → 266`, ผู้ทำรายการ `athis`, action `บันทึกภาพชาร์ตสี`)
- เก็บกวาดและตรวจระบบหลักแล้ว: ลบฐาน QA `lthai_color_images_qa` เหลือเฉพาะ `lthai` ใน `lthai-docker`, ทั้ง 3 บริการ healthy, `GET http://127.0.0.1:3001/` ตอบ 200, `/api/health` ตอบ `{"ok":true,"database":"postgresql"}`, `/api/color-chart` ปฏิเสธผู้ไม่เข้าสู่ระบบ 401
- ขั้นถัดไป: เปิดดูภาพที่ `http://127.0.0.1:3001` → หมวดหมู่ → ชาร์ตสี (หากมีภาพ `วาดลาย` หรือ `แดงส้ม (POPPY RED)` เพิ่มเติมในอนาคตสามารถอัปโหลดได้จากหน้าจอโดยตรง); งานพัฒนาโค้ดรอบถัดไปยังคงทำบน branch `new_feature` ตามกติกาใน `AGENTS.md`

## พร้อมรับงานพัฒนาใหม่ — branch `new_feature`

- สร้าง branch `new_feature` จาก `origin/main` (`790302a`, งานชาร์ตสีปี 69 ที่ขึ้นระบบหลักแล้ว) ใน worktree `d:\LThai-ag-fortest` และปลด upstream tracking จาก `origin/main` เพื่อป้องกันการ push พลาดเข้า `main`
- กติกาการพัฒนาต่อจากนี้ (บันทึกไว้ใน `AGENTS.md` แล้ว): การพัฒนา แก้ไข หรือเพิ่มฟีเจอร์ใหม่ทั้งหมดต้องทำใน branch `new_feature` ก่อนเสมอ จนกว่าผู้ใช้จะมีคำสั่งให้ merge เข้า `main` และหลัง merge แล้วให้กลับมา checkout `new_feature` (ซิงก์กับ `main`) เพื่อพัฒนาต่อเหมือนเดิม
- สถานะปัจจุบัน: ยังไม่ได้พัฒนาหรือแก้ไขโค้ดโปรแกรมเพิ่มเติม ระบบหลัก `lthai-docker` (เว็บ `3001`, PostgreSQL `5434`) healthy ครบทั้ง 3 บริการ และไม่มีชุด QA ค้างอยู่
- ขั้นถัดไป: รอคำสั่งจากผู้ใช้เพื่อเริ่มพัฒนางานใหม่บน branch `new_feature`

## จุดพักงานสำหรับ AI ตัวถัดไป — branch `main`

เป้าหมายรอบนี้คือส่งต่องานชาร์ตสีปี 69 ที่ขึ้นระบบหลักแล้ว งานนำเข้าและตรวจรับเสร็จครบ ขณะพักไม่มีงานพัฒนาหรือการนำเข้าค้าง ขั้นถัดไปคืออ่านหัวข้อชาร์ตสีด้านล่าง แล้วรอคำขอใหม่จากผู้ใช้

ผลทดสอบล่าสุดของรอบพัฒนา: เว็บผ่าน 134/134 และ TypeScript ผ่านทั้งเว็บและ API ชุด API ชาร์ตสีบน QA ผ่าน 16 ข้าม 5 (เทสต์นำเข้าจาก Excel ที่เปิดตามเงื่อนไข) ล้ม 0 หลังปรับเงื่อนไขปลายช่วงให้สูงกว่าค่าเริ่มต้น รันชุดอุณหภูมิซ้ำผ่าน 4/4 ตรวจ Chrome บน QA ทั้งรายการและรายละเอียด ก่อนถอด QA ได้เทียบข้อมูลฐานหลักกับชุดตรวจรับครบ 90 สี

สถานะ Docker เมื่อส่งต่อ: เหลือเฉพาะชุดหลัก `lthai-docker` เว็บ 3001, PostgreSQL 5434 (ฐาน `lthai`), API 4000 ภายในชุด Docker ฐานและ volume QA ถูกถอดแล้ว ไม่มี container QA เปิดพอร์ต 3196 หรือ 5496

## ชาร์ตสีปี 69 ขึ้นระบบหลักแล้ว

ผู้ใช้ตรวจรับและอนุมัติเมื่อ 1 ธันวาคม 2026 นำ API และเว็บรุ่นที่ตรวจบน QA ขึ้นชุด `lthai-docker` และนำเข้าเฉพาะข้อมูลที่อนุมัติลงฐาน `lthai` ตรวจเทียบต้นทางครบ 90 สี และตรวจผลหลัง commit เทียบกับ QA ตรงกันทั้งรหัสสี ชื่อ อุณหภูมิ และบรรยากาศ สีกาแฟ 1195–1200 °C อีก 89 สีมีค่าเดียว รวมขาวครีม 1235 °C บรรยากาศ O 86 สี และ R 4 สี ทะเบียนโคนแยกจากสีมี 7 รหัสข้อความ 0.5, 0.9, 5, 6, 7, 10, 11

ฐานสำรองก่อนขึ้นหลักอยู่ที่ `data/backups/chart69-release-20261201-022450-336/lthai.dump` (SHA-256 `B8AD714BF40D60B89C46CB7C83CDFE74FFEE0BDB02F484FE1129CA300F34C44F`) และเก็บสำเนาก่อน QA ที่ `data/backups/chart69-qa-25691201-091109-318/lthai.dump` สคริปต์นำเข้ารอบนี้อยู่ที่ `.qa/chart69/release.cjs` นอก Git

ใช้งานที่ http://127.0.0.1:3001 → หมวดหมู่ → ชาร์ตสี ตรวจเว็บ 200, API health ผ่าน, API ชาร์ตสีบังคับเข้าสู่ระบบ, Docker ทั้งสามบริการ healthy ถอด container, ฐาน QA, volume และ network ของ `lthai-chart69-qa` แล้ว

## ขึ้นระบบหลักแล้ว — รวมโค้ด `main` และ `ag_fortest` (UX/UI Low-Glare Sage + System-Wide Alert + สต็อกวัตถุดิบแยกผู้ขาย)

- ผู้ใช้ตรวจรับบน QA (`3190`) และสั่งเริ่มจังหวะที่ 2 เมื่อ 30 พฤศจิกายน 2026: รวม `merge/ag-fortest-into-main` (`b3192f0`) เข้า `main` แบบ `--no-ff` (`f3e2cca`), push `origin/main`, รีซิงก์ `ag_fortest` ให้ตรง `main` พร้อมลบ branch ชั่วคราว, deploy ขึ้นระบบหลัก `lthai-docker` (`http://127.0.0.1:3001`) และเก็บกวาดชุด QA เรียบร้อย
- สำรองฐานหลักสดก่อน deploy ที่ `data/backups/merge-release-20261130-152900-399/lthai.dump` (SHA256 `F67483A689E23886805F0CE68817DCCE05B7C9D142F0F95199BD4EDFC875D2A2`, 454 entries) ไม่มี DB migration เพิ่มเติมและไม่มีการ restore QA ทับ `lthai`
- Build และ deploy `lthai-docker` (`api`, `web`) จาก `main` (`f3e2cca`) บน `D:/LThai`: ทั้ง 3 บริการ (`pg`, `api`, `web`) healthy, `GET http://127.0.0.1:3001/` ตอบ 200, `/api/health` ตอบ `{"ok":true,"database":"postgresql"}`, `/api/raw-clay/state` ปฏิเสธผู้ไม่เข้าสู่ระบบ 401 และตรวจฐาน `lthai` หลัง deploy ยืนยันข้อมูลเดิมครบถ้วน (ผู้ขาย 3 ราย, เอกสาร `RA-2569-000001`, พนักงาน 37 คน, บัญชีผู้ใช้เดิม 1 บัญชี, บัญชี QA = 0)
- เก็บกวาดชุด QA `lthai-ag-fortest-qa` (`ag-web`, `ag-api`, `ag-pg`, network และ volume `lthai-ag-fortest-qa_ag_fortest_pgdata`) พร้อมลบบัญชีตรวจรับชั่วคราวแล้ว เหลือเฉพาะ `lthai-docker` เป็น stack เดียวของ LThai และคงไฟล์สำรองทั้งรอบ QA และรอบ release ไว้นอก Git
- ขั้นถัดไป: ใช้งานระบบหลักที่ `http://127.0.0.1:3001` ด้วยบัญชีเดิม หากต้องการออกแบบ UX/UI รอบถัดไปสามารถทำงานต่อบน branch `ag_fortest` ใน worktree `D:/LThai-ag-fortest` ซึ่งรีซิงก์ตรงกับ `main` แล้ว

## ประวัติ QA ก่อนขึ้นหลัก (จังหวะที่ 1) — รวมโค้ด `main` และ `ag_fortest` บน branch ชั่วคราว `merge/ag-fortest-into-main`

- รวมโค้ดจาก `main` (`ef2fa09`, ระบบหลังบ้านและสต็อกวัตถุดิบดินแยกผู้ขาย) เข้ากับ `ag_fortest` (`86d95b2`, ธีม Warm Low-Glare Sage, System-Wide Alert, งานปั๊ม, งานชุบเคลือบ, สกิล และเอกสารออกแบบ) บน branch ชั่วคราว `merge/ag-fortest-into-main` ใน worktree `D:/LThai-ag-fortest` โดยยังไม่แตะ branch `main` หรือระบบหลัก `lthai-docker` (`3001`)
- สิ่งที่ผสานและปรับแก้:
  - หน้า **รับดินและวัตถุดิบดิน** (`apps/web/src/components/raw-clay/panel.tsx`, `form.tsx`, `stock.tsx`, `supplier-manager.tsx`, `globals.css`): ยึด API/Business Logic ระบบแยกผู้ขายและแท็บเริ่มต้น `สต็อกวัตถุดิบ` จาก `main` พร้อมเพิ่มแถบ KPI 3 การ์ดด้านบน (`วัตถุดิบคงเหลือรวม`, `ผู้ขายที่เปิดรับเข้า`, `กองวัตถุดิบที่มีสต็อก`), ปรับทุกไฟล์เข้าธีม Low-Glare Sage และเปลี่ยนข้อความแจ้งเตือนทั้งหมดเป็น System-Wide Alert (`InlineAlert`, `Toast`) ไม่มีคลาส banner/error เดิมหลงเหลือ
  - ดึงไฟล์ `apps/web/src/lib/model.ts`, `apps/web/tests/model.test.ts` และ `design-system/lthai/MASTER.md` กลับจาก stash เพราะ `workspace.tsx` ใน commit `ca7bcf4` อ้างถึงฟังก์ชันพับกลุ่มเมนู sidebar เหล่านี้อยู่แล้วเพื่อให้ TypeScript คอมไพล์ผ่าน
  - รวม `.agents/skills/` ทั้งสองฝั่งพร้อมเก็บ `grill-with-docs/SKILL.md` รุ่นใหม่กว่าและ `openai.yaml` 2 ไฟล์จาก `D:/LThai`
- ผลตรวจสดหลังแก้ล่าสุด:
  - `npm run typecheck --workspace=@lthai/api` และ `@lthai/web` ผ่านทั้งคู่ (0 errors)
  - `npm run test --workspace=@lthai/web` ผ่าน **131/131** (ล้ม 0, รวม static guard ของ System-Wide Alert และเทสต์แยกผู้ขายทั้งหมด)
  - `npm run test --workspace=@lthai/api` บนฐานทดสอบแยกชั่วคราว `lthai_merge_test_qa` ผ่าน **181/181** (ข้าม 9 ตามเงื่อนไข opt-in เดิม, ล้ม 0) และลบฐานทดสอบชั่วคราวแล้ว
  - `npm run build` ทั้ง API และเว็บ และ Docker build ของ `lthai-ag-fortest-qa` (`ag-api` `4190`, `ag-web` `3190`) ผ่านและ healthy ครบทุก container
- สำรองและรีเฟรชฐาน QA: สำรองฐาน `lthai` หลักสดที่ `data/backups/merge-qa-20261130-145154-845/lthai.dump` (SHA256 `FDC4981B42C22E2431B52F8320E60029240EDD5E30259CAAC1AFFE14DAB2E887`, 454 entries) กู้ลงฐาน QA `lthai_ag_fortest_qa` (ยืนยัน `current_database=lthai_ag_fortest_qa`, ผู้ขาย 3 ราย, เอกสาร `RA-2569-000001`, ยอดรวม 66,983 กก., พนักงาน 37 คน); บัญชีตรวจรับ QA ชั่วคราวเก็บนอก Git ที่ `.qa/ag-fortest/merge-qa-account.txt`
- ผลตรวจหน้าจอเบราว์เซอร์จริงที่ `http://127.0.0.1:3190`: ผ่านครบทุกจุด (0 console/page errors) ทั้ง 3-group sidebar หุบ-ขยาย, การ์ด KPI `66,983.000 กก.`, การ์ดแยก 3 ผู้ขาย, Modal จัดการผู้ขาย, ฟอร์มเบิกพร้อม live `InlineAlert` preview ลดลง 1,000 กก., แท็บปรับยอดและ `MovementTable` ของ `RA-2569-000001`, ฟอร์มรับเข้า, หน้างานปั๊ม, หน้างานชุบเคลือบ, Light/Dark Mode และ Mobile 375px ไม่ล้นจอ (ปิดทุกฟอร์มโดยไม่เขียนข้อมูลทดสอบลง QA)
- ขั้นถัดไป: ผู้ใช้ตรวจรับหน้างานจริงที่ `http://127.0.0.1:3190` แล้วแจ้งยืนยันเพื่อเริ่ม **จังหวะที่ 2** (รวม `--no-ff` เข้า `main`, push `origin/main`, รีซิงก์ `ag_fortest`, สำรองฐานหลักและ deploy ขึ้น `lthai-docker` `3001` พร้อมเก็บกวาด QA)

## พัฒนาและทดสอบใน QA แล้วบน branch `ag_fortest` — ปรับ UX/UI หน้างานชุบเคลือบ

- ออกแบบและพัฒนาหน้า **งานชุบเคลือบ** (`apps/web/src/components/finishing/glazing.tsx`, `finishing/shared.tsx`, `lib/finishing.ts`, `globals.css`) ให้เข้าธีม Warm Low-Glare Sage ตาม [สเปกหน้างานชุบเคลือบ](../design-system/lthai/pages/glazing.md) และ [MASTER.md](../design-system/lthai/MASTER.md) (เฉพาะฝั่งเว็บ ไม่แก้ API/ฐานข้อมูล และไม่เพิ่ม dependency ภายนอก)
- สิ่งที่พัฒนาแล้ว: แถบ KPI 3 การ์ด (`ใบเบิกรอชุบ`, `ดีพร้อมเผาวันนี้`, `ชุดงานชุบทั้งหมด`), แยก 2 แท็บแบบตาราง (`ใบเบิกสำหรับงานชุบ` ค่าเริ่มต้นกรองเฉพาะ `งานค้างทำ` และเรียงตามลำดับงาน `รอชุบ → รอยืนยันยอด → รอข้อมูลใบสั่ง → ชุบครบแล้ว`, และแท็บ `ชุดงานชุบเคลือบ` พร้อมค้นหา/ช่วงวันที่), ฟอร์ม `บันทึกชุดชุบ` และ `แก้ยอดงานชุบ` ที่มีปุ่ม `ใช้ยอดคงเหลือทั้งหมด`, คำนวณ `ดีพร้อมเผา` อัตโนมัติพร้อมกล่องสรุปผลรวมสด และตัวเลือกผู้ทำงาน 2 คอลัมน์ค้นหาได้
- ผลตรวจสดหลังแก้ล่าสุด: `npm run typecheck --workspace=@lthai/web` ผ่าน (0 errors), `npm run test --workspace=@lthai/web` ผ่าน **112/112** (เพิ่ม `apps/web/tests/glazing.test.ts` 7 เคส), `npm run build --workspace=@lthai/web` และ Docker `ag-web` บน `lthai-ag-fortest-qa` (`http://127.0.0.1:3190`) healthy และทดสอบเบราว์เซอร์ครบทุกเคส (ยืนยันยอดค้าง, ชุบบางส่วน, เตือนวันที่ชุบก่อนวันเบิก, ชุบครบแล้ว, แก้ยอดพร้อมเหตุผล, ใบขาดสีเคลือบ, Light/Dark, Desktop 1280px และ Mobile 375px ไม่ล้นจอ)
- สถานะ QA และระบบหลัก: คง containers และฐานข้อมูล `lthai_ag_fortest_qa` (`http://127.0.0.1:3190`, API `4190`) ไว้ให้ผู้ใช้ทดสอบงานทั้งหมดใน branch `ag_fortest` โดยไม่แตะ `lthai-docker` หรือ branch `main`
- ขั้นถัดไป: ผู้ใช้ทดสอบต่อเนื่องบน `lthai-ag-fortest-qa` และรอคำสั่งยืนยันก่อนรวมเข้า branch `main` หรือ `lthai-docker`

## พัฒนาแล้วบน branch `ag_fortest` — ระบบแจ้งเตือนหลักทั้งโปรแกรม (System-Wide Alert)

- ออกแบบและพัฒนาระบบแจ้งเตือนหลักทั้งโปรแกรม LThai ครบทั้ง 6 งานตาม [แบบเต็มระบบแจ้งเตือน](superpowers/specs/2026-11-27-system-alert-design.md), [ADR 0011](adr/0011-native-top-layer-system-alerts.md) และ [แผนพัฒนา](superpowers/plans/2026-11-30-system-alert.md) บน branch `ag_fortest` (เฉพาะฝั่งเว็บ ไม่มี migration หรือการเปลี่ยนแปลง API/ฐานข้อมูล)
- สิ่งที่พัฒนาแล้ว: `apps/web/src/lib/alerts.ts` (คิว Toast จำกัด 3 อันแบบตัดตัวหายเองก่อน Error ค้าง, dedup `×2`, scope clear, คิว `confirm()`), โทเคน `--info-*` และไอคอน Light/Dark ใน `theme.css` + `alerts.css`, คอมโพเนนต์กลาง `components/alert/*` (`AlertProvider`, `InlineAlert`, `ToastViewport` ที่ใช้ `popover="manual"` + portal เข้าสู่ `dialog:modal` ที่เปิดอยู่เพื่อไม่ให้ถูกเบราว์เซอร์ mark `inert`, และ `ConfirmDialogHost`), ถอด `window.alert()`, `window.confirm()`, `#toast` และคลาส banner เดิมออกจากทุกโมดูลใน `apps/web/src/` ครบทั้งหมด พร้อม static guard test
- ผลตรวจอิสระทั้ง branch และรอบแก้ไข: แก้ไขครบ 1 Critical (Top-Layer `inert` เมื่อ `<dialog>.showModal()` เปิดอยู่) และ 5 Important (`raw-clay` duplicateWarning dependency churn + uncertain toast ซ้อน, `ChartDialog` scoped toast, `ConfirmDialogHost` `openerRef` + `onClose` fallback, Contrast ป้ายนับ `×N` และไอคอน Warning ใน Light Mode) พร้อม RED→GREEN test ครบทุกจุด
- ผลตรวจสดหลังแก้ล่าสุด: `npm run typecheck --workspace=@lthai/web` ผ่าน (0 errors), `npm run test --workspace=@lthai/web` ผ่าน **105/105** (รวม `alerts.test.ts`, `alert-components.test.ts`, `raw-clay-panel.test.ts`, `catalog-ui.test.ts`), `npm run build --workspace=@lthai/web` ผ่าน; ยังไม่ได้รันตรวจเบราว์เซอร์ต่อฐานจริงหรือนำขึ้น Docker หลัก 3001 (Docker daemon บนเครื่องปิดอยู่ขณะรัน)
- ขั้นถัดไป: เปิด Docker/รันเว็บเพื่อตรวจหน้าจอจริง (Light/Dark Mode, Toast เหนือ Modal, Confirm Dialog, Print A4) แล้วรอผู้ใช้ยืนยันก่อนรวม branch หรือนำขึ้นระบบหลัก 3001

## ขึ้นระบบหลักแล้ว — สต็อกวัตถุดิบแยกผู้ขาย

- ผู้ใช้อนุมัตินำโค้ด/ข้อมูลผู้ขายขึ้น `lthai-docker` และ push `main` เมื่อ 30 พฤศจิกายน 2026 พร้อมข้อความ `14:00 แก้ไขหน้างานดิน แยกตามผู้ขาย` การอนุมัตินี้แทนสถานะรอตรวจรับในประวัติQAด้านล่าง รวมโค้ดแบบfast-forwardเข้า `main` และส่งพร้อมรายงานฉบับนี้
- ใช้งานจริงที่ http://127.0.0.1:3001 ด้วยบัญชีเดิม API/web/pgของ `lthai-docker` healthyทั้งหมด ฐาน `lthai` พอร์ต5434 ไม่เปลี่ยนฐานlegacy5433 คู่มืออยู่ [การใช้งานสต็อกแยกผู้ขาย](clay-supplier-qa-guide.md)
- สำรองหลักสดและQAก่อนนำเข้า เก็บที่ `data/backups/supplier-release-25691130-135940-272/` ตรวจarchiveและSHA256ครบ: `lthai.dump` = `9FDF155509D592D6E83281040C750F613D99C46E13F6936D476969C012A117F3`, `lthai_clay_supplier_qa.dump` = `EFE302DD515FA9ABE57CBF5C9B99545B5E26A392FF177F49F92490137C9EF984` ซ้อมกู้หลักสดเข้า `lthai_supplier_release_qa` และนำข้อมูลแบบเดียวกับหลักผ่านก่อนทำจริง
- นำเฉพาะทะเบียนผู้ขายสามรายและการจัดสรรยอดตั้งต้นจากหลักฐานที่อนุมัติ เข้าฐานหลักในtransactionด้วยบัญชีผู้ทำรายการเดิม `athis` ไม่restoreQAทับหลัก ไม่ย้ายบัญชี/พนักงาน/sessionทดสอบ เอกสารRAเดิมหนึ่งใบและประวัติฉบับเดิมคงอยู่ ยอดผู้ขาย25,950 +18,748 +22,285 =66,983กก. ไม่มีสร้างใบรับซ้ำ
- ตรวจ47ตารางเดิมทุกแถว/hashตรงก่อนนำเข้า รักษาauditและคำขอเดิมครบ บทบาทเดิมเปลี่ยนเฉพาะเพิ่มสิทธิ์ดูแลผู้ขายให้admin ตรวจAPIที่buildจริงในcontainerหลักผ่าน:ฐาน/role `lthai`, ผู้ขาย3, ยอด66,983กก., RAเดิม1, movements3, ตัวกรองรายผู้ขาย และไม่มีบัญชีQA `/api/health`ผ่าน3001ตอบ200 และAPIรับดินปฏิเสธผู้ไม่เข้าสู่ระบบ401 หลักฐานอยู่ `.qa/clay-supplier/deploy/` นอกGit
- สำรองหลังนำเข้าที่โฟลเดอร์เดียวกัน `lthai-after.dump` SHA256 `73E2494702D0B46C7E0F1B480069EDE07B94B25FA3D12112ED5F3CFEEE9D9798` ตรวจarchiveแล้ว ถอดcontainer `lthai-supplier-qa` ทั้งสองและลบฐาน/role `lthai_clay_supplier_qa` กับฐานซ้อม `lthai_supplier_release_qa` แล้ว คงbackupและหลักฐานไว้ ไม่แตะstack `lthai-ag-fortest-qa` ที่มีงานอื่นใช้อยู่
- ผลตรวจโค้ดก่อนขึ้นหลัก: `npm test`ผ่าน293รายการ/ข้าม9ตามopt-inเดิม/ล้ม0, TypeScriptผ่าน, reviewรวมและแพตช์ผ่าน Build Dockerสำหรับหลักทั้งสองผ่านหลังรวมเข้าmain ขั้นถัดไปบันทึกรับ–เบิก–ตรวจนับจริงตามหน้างานบน3001 หากพบปัญหาใช้หลักฐานและbackupข้างต้น ไม่เปิดQAผู้ขายเก่าใช้งานต่อ

## ประวัติ QA ก่อนขึ้นหลัก — สต็อกวัตถุดิบแยกผู้ขาย

- ผู้ใช้สั่งเริ่มพัฒนา QA เมื่อ 27 พฤศจิกายน 2026 ตามแบบที่ตกลง Q1–Q12 คำสั่งนี้ยกเลิกการรอเริ่ม QA ด้านล่าง แต่ยังไม่อนุมัตินำขึ้นระบบหลัก
- ใช้ checkout เดิมบน branch `codex/clay-supplier-qa` แผนอยู่ที่ [แผนพัฒนา](superpowers/plans/2026-11-27-clay-supplier-stock.md) รักษาไฟล์ปรับแต่ง skills ที่ผู้ใช้แก้ค้างไว้
- สำรองฐานหลักสดที่ `data/backups/clay-supplier-20261127-082104-295/lthai.dump` SHA256 `334687ECA3B05128C7A2C9F78837EA197DC32BB2CEBFD69D2C7452BF0A9C1DE6` ตรวจ archive 429 entries กู้เป็นฐาน/role `lthai_clay_supplier_qa` และยืนยันชื่อฐาน/ผู้ใช้ก่อนเขียน เก็บ baseline 51 ตารางไว้ใน `.qa/clay-supplier/` นอก Git
- API `cc2279b`/`ed8a19e` ทำทะเบียนผู้ขาย/แยกยอด/รวมชื่อ/จัดสรรยอดตั้งต้น พร้อมแก้ห้าประเด็นreview หน้าจอ `aa98507` และแพตช์ `9140d63` แสดงสต็อกแยกผู้ขาย กดเบิก/นับจากกอง เพิ่มผู้ขายระหว่างกรอกใบรับ รักษาผู้ขายเดิมของร่างเมื่อหยุด/รวมชื่อ และแสดงยอดก่อน/หลังเมื่อกรองข้อมูล
- API preview `4325b84` ใช้การเตรียมข้อมูลเดียวกับการแก้จริง แสดงกองและจุดตรวจนับที่ได้รับผลโดยไม่เขียนฐาน แพตช์ `5cc80ae` ผูกการยืนยันรวมผู้ขายกับยอด ณ เวลารวม ให้ตรวจใหม่หากรายการล่วงหน้าเริ่มมีผลระหว่างรอ แม้revisionยังเท่าเดิม Reviewรวมและreviewแพตช์ผ่าน ไม่มีประเด็นสำคัญค้าง
- ผู้ใช้สั่งทำต่อหลัง usage limit เมื่อ 30 พฤศจิกายน 2026 ทำต่อจากโค้ด/ฐานQAเดิม ไม่สร้างยอดตั้งต้นซ้ำ ยืนยัน `lthai_clay_supplier_qa`/roleตรงกัน มีRAเดิมหนึ่งใบและผู้ขายสามราย รวม66,983กก. บัญชีตรวจอยู่ `.qa/clay-supplier/review-account.txt` นอกGit
- ตอน resume พบ main API/webถูกหยุดไว้และมี stackอื่น `lthai-ag-fortest-qa` พอร์ต3190/4190ทำงาน จึงเปิดเฉพาะpgเดิมเพื่อใช้QA ไม่เปิด/เปลี่ยนmain API/webและไม่แตะstackอื่น เป้าหมายงานนี้ยังเป็นเว็บ3180/API4180
- Docker API4180/เว็บ3180 buildและhealthyที่ `5cc80ae` ตรวจflowในschemaสังเคราะห์แยกแล้วลบschemaนั้น รับ/เบิก/ปฏิเสธเกินยอด/ตรวจนับ/preview/แก้ย้อนหลัง/หยุดเปิดรับ/ตรวจชื่อเดิม/รวมผู้ขายผ่าน อ่านQAจริงผ่าน3180ยังเหลือRAหนึ่งใบ/สามmovements/66,983กก. ไม่เพิ่มใบรับทดลองในpublic
- ตรวจหน้าจอเดสก์ท็อปและจอแคบ กดเบิกแล้วกรอก1,000กก.เห็นยอดก่อน/หลังถูกต้อง ตรวจpreviewเอกสารตั้งต้นผ่านหน้าเว็บจริงและปิดโดยไม่บันทึก ยังเป็นฉบับเดิม
- `npm test` บนQAผ่าน293รายการ (legacy14/API181/เว็บ98) ล้ม0 ข้าม9ตามเงื่อนไขเดิม: color-chart CLI5ต้องกำหนดPython และ import integration4ต้องเปิดopt-in `npm run check` ผ่าน Docker buildทั้งสองผ่าน หลักฐาน `.qa/clay-supplier/final-project-tests.log`, `final-check.log`, `final-build.log`, `final-docker-smoke.log`, `final-fix-review.md`
- เทียบฐานกับbaseline51ตาราง:44ตารางตรงทุกแถว/hash ส่วนพนักงาน/ผู้ใช้เดิมตรงเมื่อตัดบัญชีQAที่ตั้งใจเพิ่มออก บทบาทเปลี่ยนเฉพาะสิทธิ์ใหม่ การเปลี่ยนอื่นอยู่ในaudit/session/คำขอผู้ขาย/revisionที่คาดไว้ รายงาน `final-preservation.json`
- ขั้นถัดไป: ผู้ใช้ตรวจรับที่ http://127.0.0.1:3180 ตาม [คู่มือตรวจรับ](clay-supplier-qa-guide.md) และระบุข้อมูลที่ต้องการเก็บ คงQA/branch/backupไว้ ยังไม่merge/push/ขึ้นหลัก เมื่ออนุมัติต้องสำรองหลักสดอีกครั้งและนำเฉพาะข้อมูลที่อนุมัติเข้า ห้ามrestoreQAทับหลัก

## ประวัติแบบก่อนเริ่ม QA — แยกสต็อกวัตถุดิบดินตามประเภทและบริษัท

- ผู้ใช้กำชับให้รอแจ้งอีกครั้งจึงเริ่มพัฒนาใน QA รอบนี้ให้ commit/push งานรับดินและเอกสารขึ้น Git branch main เท่านั้น ห้ามถือว่าการเก็บเอกสารขึ้น Git เป็นการอนุมัติเริ่มพัฒนา QA หรือเปลี่ยนระบบหลัก

- ผู้ใช้ขอคิดรูปแบบแยกเก็บดินแต่ละประเภทและแต่ละบริษัท โดยเน้นหน้าจอเข้าใจง่าย ใช้ grill-with-docs เก็บความต้องการก่อนเปลี่ยนระบบ
- ผู้ใช้ยืนยัน Q1 บริษัทหมายถึงผู้ขาย และ Q2 แยกยอดตามประเภทดินเดิม + ผู้ขาย โดยชื่อการค้ายังคงเป็นรายละเอียดในใบรับ บันทึกใน [ความต้องการแยกผู้ขาย](clay-supplier-stock-discovery.md) และ [ADR 0010](adr/0010-raw-clay-stock-by-type-and-supplier.md) พร้อมปรับคำศัพท์แล้ว
- ข้อยุติรอบนี้แทนเฉพาะการรวมยอดข้ามผู้ขายใน ADR 0009 สำหรับแบบใหม่ ระบบที่ใช้งานจริงยังรวมยอดตามประเภทดิน/สีดินเดิม ยังไม่อนุมัติพัฒนา
- Q3 ยืนยันหน้างานแยกกองตามผู้ขายสามรายและประเภทดิน คนละล็อก/โซน มีดินโม่แล้วอยู่ถัดจากล็อกวัตถุดิบ Q4 ต้องการเพิ่ม/ลบรายชื่อผู้ขายและเลือกจาก Dropdown พร้อมยกประเด็นชื่อคล้าย/พิมพ์ผิด
- Q5–Q7 ยืนยันทำเฉพาะวัตถุดิบก่อนโม่ถึงเบิกเข้าโม่ ผู้ขายยังไม่เคยใช้ลบได้ เคยใช้แล้วปิดใช้งานแทน ชื่อซ้ำตรงกันห้ามเพิ่ม ชื่อคล้ายให้เตือน คนยืนยันก่อนรวมผู้ขายซ้ำและเก็บประวัติ ผู้ใช้ขอดูหน้าจอจำลองในแชตแล้ว
- Q8–Q10 ยืนยันหน้าหลักแยกตามผู้ขาย หนึ่งรายการเบิกต่อประเภทดินและผู้ขาย ผู้มีสิทธิ์รับดินเพิ่ม/แก้ชื่อผู้ขาย ผู้ดูแลระบบปิดใช้งาน/ลบ/รวมรายชื่อซ้ำ
- ตรวจ Markdown หกแถวแล้ว hash ตรงต้นทางเดิม แบ่งยอดได้ตามผู้ขายสามรายรวม 66,983 กก. ตรวจฐานหลักแบบ READ ONLY ยืนยันฐาน lthai ยังมีรายการปรับยอด RA-2569-000001 รายการเดียว ไม่มีใบรับ/ใบเบิกหรือผู้ขายแยกยอด
- Q11–Q12 ยืนยันแบ่งยอดตั้งต้นตามผู้ขายสามรายจากหกแถวเดิม รวม 66,983 กก. ไม่สร้างรับซ้ำ และใช้สถานะ “หยุดรับเข้า” ซ่อนจากใบรับใหม่ แต่ยังเบิก/ปรับยอดกองเดิมได้
- จัดทำ [แบบเต็ม](superpowers/specs/2026-11-26-clay-supplier-stock-design.md) จาก Q1–Q12 แล้ว ผู้ตรวจอิสระไม่พบคำถามสำคัญค้าง ขั้นถัดไปคือรอคำสั่งผู้ใช้ก่อนเริ่มพัฒนา QA ยังไม่ได้เปลี่ยนโค้ดหรือฐานข้อมูลจากการหารือนี้
- ก่อนส่ง Git ตรวจ TypeScript API/เว็บและชุดทดสอบเว็บ 79 รายการผ่าน เป็นการตรวจใน checkout เดิม ไม่มีการสร้าง QA หรือทดสอบเขียนฐานข้อมูลจากคำสั่งส่ง Git ครั้งนี้

## ล่าสุด — รับดินขึ้นระบบหลักแล้ว ยอดดินขาวจริง 66,983 กก.

- ผู้ใช้สั่งนำขึ้นจริง ลบข้อมูลทดลอง และใช้ยอดดินขาวจาก Markdown เป็นข้อมูลจริง ยืนยันใช้หกแถว 27/44/47/71/72/76 รวม66983กก. ตัดแถวทราย41ออก SHA256ต้นทาง `6db78c80eafc91322c2f24ba5422f567025ef64a53aac52bbfa39f4a2e1241c1`
- Build API/webจากโค้ดที่ตรวจรับแล้ว หยุดเว็บ/APIหลักช่วง cutover สำรองหลักสด `data/backups/clay-production-25691126-142151-863/lthai.dump` พร้อมchecksum/ตรวจarchive ซ้อมกู้และนำเข้าบน `lthai_clay_cutover_qa` ก่อนใช้ขั้นตอนเดียวกับหลัก ไม่restore QAทับหลัก
- ใช้รายการปรับยอดเริ่มต้น `RA-2569-000001` ยืนยัน66983.000กก. อ้างข้อมูลหกแถวและhashต้นทางในหมายเหตุ/บันทึก migration ผู้ยืนยันคือบัญชีathisที่เชื่อมพนักงานเดิม37 ไม่สร้างใบรับที่มีเวลารถ/น้ำหนักรถ/รูปสมมติ ไม่ย้ายบัญชีหรือพนักงานQAขึ้นหลัก
- ตรวจ hashตารางเดิมก่อน/หลังบนฐานหลัก46ตาราง:43ตารางคงเดิม เปลี่ยนเฉพาะrolesเพิ่มสิทธิ์โมดูลใหม่, audit และdata_migrationsตามการนำเข้า ตรวจผ่านโค้ดAPIที่รันจริงในmain:ฐานlthai,รายการเดียวเป็นadjustment,ยอด66983.000,บัญชีclay-review/พนักงานQA/รูปQAเป็น0
- Main3001และทั้งสามบริการ healthyแล้ว สำรองQAล่าสุดเป็น `qa-final.dump`/checksumในโฟลเดอร์cutover ก่อนถอดcontainersQA3170/4170 ฐาน/role `lthai_clay_receiving_qa` และฐานซ้อม `lthai_clay_cutover_qa` เหลือเฉพาะstack lthai-dockerและฐานlthai เก็บbackups/ข้อมูลต้นทาง/รายงานนำเข้านอกGitที่ `.qa/clay-receiving/`
- ขั้นถัดไป: ใช้บัญชีเดิมที่ [ระบบหลัก3001](http://127.0.0.1:3001) เมนูรับดินและวัตถุดิบ ตาม [คู่มือใช้งานจริง](clay-receiving-live-guide.md) ใบรับใหม่ยังบังคับรูป1–3รูปตามเดิม ยอดเริ่มต้นเป็นการตั้งตามเอกสารที่ผู้ใช้ยืนยัน ไม่ใช่ใบรับรถใหม่

## ล่าสุด — รับดินเข้าและสต็อกวัตถุดิบพร้อมตรวจรับใน QA

- ผู้ใช้เริ่มออกแบบโมดูลรับดินด้วย grill-with-docs ใช้ตัวอย่าง Excel ภายนอก Git; ตัดทรายออก Q19 ยืนยันรวมสต็อก/เบิกตามประเภทดิน โดยชื่อการค้าอยู่ในใบรับ แทน Q7 เดิมที่แยกยอดตามชื่อ บันทึก [ADR 0009](adr/0009-raw-clay-stock-by-type.md) และปรับคำศัพท์แล้ว
- บันทึก Q1–Q6 และ Q9–Q12 ใน [ความต้องการรับดิน](clay-receiving-discovery.md): เส้นทางรับ → โม่ → ปั๊ม → ชุบ → เผา → QC, แยกน้ำหนักวัตถุดิบกับจำนวนแผ่น, ธุรการใช้ใบชั่งผู้ขายเพราะโรงงานไม่ได้ชั่งรถเอง, เก็บวันเวลา/น้ำหนัก/ทะเบียนรถเข้า–ออก, แยกผู้รับกับผู้บันทึกและเวลาจริงกับเวลาลงระบบ, พักราคา/ยอดเงิน/VATทั้งหมด, รวมเบิกเข้าโม่ในรอบนี้, ผู้บันทึกที่มีสิทธิ์ยืนยันเองได้, บังคับรูป 1–3 รูปและบีบอัดเก็บฐานข้อมูล เพิ่มคำศัพท์วัตถุดิบดิน/โม่ดินและ [ADR 0008](adr/0008-clay-receipt-images-in-postgres.md)
- Q13 เวลาชั่งเข้าเป็นรถก่อนใส่ดินที่ผู้ขาย ชั่งออกเป็นรถพร้อมดินก่อนออกส่ง แยกเวลารับที่โรงงาน; Q14 ใช้หน่วยกิโลกรัมตอนเบิกแต่วิธีวัดจริงยังไม่ทราบ; Q8 หนึ่งใบรับต่อเที่ยว/ชื่อดิน ร่างได้ ยืนยันเมื่อข้อมูล/รูปครบ; Q18 แก้/ยกเลิกตามสิทธิ์พร้อมเหตุผล/ประวัติและปรับยอด
- Q16 ผู้ใช้ไม่ต้องการโหมดรอยอดตั้งต้น ให้ใช้ Markdown จำลองก่อนแล้วแก้ได้ เตรียมต้นทางหกแถวดินขาวใน `.qa/clay-receiving/source-preview.json` นอก Git ตัดทรายและราคาออก ระบุช่องข้อมูลจริงที่ขาด ไม่มีการเขียนฐานข้อมูล ตัวเลขนี้เป็นรับสะสมตามเอกสารไม่ใช่คงเหลือจริง
- Q20 ยืนยันรายการปรับยอดคงเหลือพร้อมเหตุผล/ประวัติ แยกจากแก้ข้อมูลรับตามบิล; Q21 ยืนยันคงค่าตรวจนับจริงเมื่อแก้บิลก่อนจุดนั้น แล้วคำนวณผลต่างปรับใหม่พร้อมประวัติ ปรับแบบ คำศัพท์ และ ADR 0009 แล้ว ผู้ตรวจอิสระอ่านแบบและประเด็นที่พบมีคำตอบครบ
- ผู้ใช้อนุมัติแบบและให้เริ่มพัฒนา QA แล้ว 26 พฤศจิกายน 2026 จัดทำ [แผน](superpowers/plans/2026-11-26-clay-receiving.md) ใช้ checkout เดิมบน codex/clay-receiving-qa แยกขอบเขต API/เว็บระหว่างผู้พัฒนา
- สำรองหลักสด `data/backups/clay-receiving-25691126-102033-372/lthai.dump` พร้อม SHA256 และตรวจ archive กู้เป็นฐาน/role `lthai_clay_receiving_qa` ตรวจ current_database/current_user ตรงกัน มีพนักงาน37 และเก็บแฮช46ตารางเดิมก่อน migration ข้อมูลส่วนตัวอยู่ `.qa/clay-receiving/` นอก Git
- พัฒนา API/UI และเปิด QA เว็บ3170/API4170แล้ว ตาม compose ส่วนตัว `.qa/clay-receiving/compose.qa.yaml` ใช้ชื่อบริการ clay-api/clay-web และ hostname API เฉพาะ ป้องกันชน alias กับระบบหลัก เติมตัวอย่างหกใบรับที่ยืนยัน ยอดดินขาว66983กก. ภาพและข้อมูลชั่งที่ต้นทางขาดระบุว่าจำลอง บัญชีตรวจรับอยู่ `.qa/clay-receiving/review-account.txt` นอก Git
- ผลชุดสุดท้าย: APIรวม168รายการ ผ่าน159/ข้าม9/ล้ม0 (raw-clay22ผ่าน), เว็บ79ผ่าน, legacy14ผ่าน รวมผ่าน252 TypeScriptทั้งสองแอปและ Docker API/web buildผ่าน ผู้ตรวจอิสระยืนยันครบ8ข้อและสองกรณีย่อยเรื่อง detailเก่า/timeout ไม่มีประเด็นสำคัญค้าง รายงาน/ledgerอยู่ `.qa/clay-receiving/reviews/`
- ตรวจ QAที่รันจริง: รับ→เบิก→ตรวจนับ→แก้บิลเก่า→ยกเลิกและกลับยอดครบ; ตรวจนับ50แล้วเบิก10ในนาทีเดียวกันเหลือ40ถูกต้อง; ส่งรูปผ่านเว็บ12.92MiBได้และเก็บภาพ<=1MiB/รูปตามสิทธิ์; คืนยอดตัวอย่าง66983กก. ตรวจหน้าจอเห็น66.983ตัน ช่องหน่วยตัน เวลา24ชั่วโมง รูปและประวัติแล้ว
- ถอดฐาน/roleชั่วคราว `lthai_qc_documents_qa` ที่ใช้รันชุดทดสอบเก่าแล้ว เก็บเฉพาะ QAของโมดูลไว้ให้ตรวจรับ สำรอง QAพร้อม checksum ก่อนส่งตรวจที่ `data/backups/clay-receiving-25691126-102033-372/qa-review-25691126-135307.dump` main3001ยังhealthyและไม่มีตาราง raw_clay_documents
- ขั้นถัดไป: ผู้ใช้ลอง [เว็บ QA3170](http://127.0.0.1:3170) ตาม [คู่มือตรวจรับ](clay-receiving-qa-guide.md) แล้วแจ้งผลและข้อมูลที่จะเก็บ ก่อนอนุมัตินำ code/migration/ข้อมูลขึ้นหลักตาม AGENTS.md ยังไม่ย้ายข้อมูลจำลองขึ้นหลักและไม่ถอด QAระหว่างรอตรวจ

## ล่าสุด — ขึ้นระบบหลักและเริ่มฐานรายการงานโล่งแล้ว

- ผู้ใช้ตรวจรับรูปแบบใหม่และยืนยันQ1/Q2ให้ขึ้นหลัก3001 เก็บพนักงาน หมวดหมู่ทั้งหมด บัญชี ตำแหน่ง บทบาท/สิทธิ์ แล้วล้างรายการงาน/ยอดสต็อกทุกแผนกเพื่อทดสอบตั้งแต่ปั๊มถึงQC ไม่ย้ายตัวอย่างQA
- หยุดmain web/APIระหว่างสำรองและล้าง สำรองสด `data/backups/clean-cutover-2026-11-25T08-11-58-529Z/lthai.dump` SHA256 `7746940389938d29484b1586c88c3053f04666b294549711fb0f48d74747003b` ซ้อมrestore/ล้างสำเนาก่อนใช้กับหลักโดยไม่restoreQAทับหลัก
- ล้าง27ตารางรายการงานด้วยTRUNCATEแบบระบุรายชื่อ ไม่มีCASCADE คงลำดับรหัส และล้างoperational arrays/ใบQCในkiln_workflow_state คงเตา/ค่าตั้งต้น/nextIdเดิม เพิ่มrevision18 ตรวจ18ตารางข้อมูลหลักตรงแฮชก่อนล้าง พนักงาน37 บัญชี2 บทบาท3 ตำแหน่ง4 สินค้า161 แบบดินปั๊ม3 ชาร์ตสี90 เก็บauditเดิมและเพิ่มบันทึกการล้าง1รายการ
- Buildและขึ้นmainAPI/webรุ่นd3d0dcfแล้ว healthyทั้ง3บริการ HealthPostgreSQLผ่าน ตรวจreadWorkflowในAPIจริงแบบREAD ONLY: ยอดทุกช่อง0 sources0/ใบQC0/ผู้คัด37 ไม่มีรายการฝึกในหลัก
- สำรองQAล่าสุดเป็น `qa-final.dump`/checksumในโฟลเดอร์ข้างต้นก่อนถอดcontainersQA3160/4160 ฐาน/role lthai_qc_documents_qa และฐานซ้อมlthai_clean_cutover_qa เหลือเฉพาะstack lthai-docker
- ขั้นถัดไป: ผู้ใช้เริ่มทดสอบหนึ่งออเดอร์ด้วยบัญชีเดิมตาม [คู่มือเริ่มระบบโล่ง](clean-system-start.md) เวลาและalert24ชั่วโมงอยู่ในระบบหลักแล้ว ข้อความสถานะQA/ยังไม่ขึ้นหลักด้านล่างเป็นประวัติของขั้นก่อนหน้า

## ล่าสุด — แจ้งเตือนผลคัดและเวลา 24 ชั่วโมง

- ผู้ใช้ขอ alert บอกสาเหตุเมื่อเพิ่มผลคัดไม่ผ่าน และเลิกช่อง AM/PM ใช้ช่องวันที่+ชั่วโมง00–23/นาที00–59ร่วมกับงานเตา พร้อมปุ่มเวลาปัจจุบัน เวลาเดิมในข้อมูลยังเป็น ISO +07:00
- ฟอร์มตรวจเวลาคัดก่อนเอาของลงตั้งแต่บันทึกร่าง แจ้ง “เวลาไม่สัมพันธ์กัน: เวลาคัดต้องไม่ก่อนเอาของลง” ทั้งข้อผิดพลาดในฟอร์มและ APIแสดง alertพร้อมข้อความในหน้า เก็บค่าที่กรอกไว้ให้แก้
- เว็บ58testsและTypeScriptผ่าน DockerQA web build/healthy ตรวจหน้าจอแล้วมีชั่วโมง00–23/นาที00–59 ทดสอบเวลา17:59ก่อนเอาของลง18:00ขึ้นalertตามต้องการ และทดสอบA+999ขึ้นalertยอดเกินจากAPI ทั้งสองครั้งฟอร์มยังอยู่ ยกเลิกโดยไม่เปลี่ยนผลยืนยัน เปลี่ยนเฉพาะเว็บ ไม่มี migration หรือแก้ข้อมูลเดิม ระบบหลัก3001ยังไม่เปลี่ยน

## ล่าสุด — ถอดทางเข้างานเตา/QC เก่าและล้างข้อมูลเก่าใน QA

- ผู้ใช้สั่งเอาข้อมูลงานเตา/QCรูปแบบเก่าออกทั้งหน้าจอและฐานข้อมูล เพื่อทดลองรูปแบบใหม่ ถอด legacy branches/menu และคิวกรอก QC รายครั้งเก่า ปิด HTTP APIเตา/QCเก่าด้วย410 และปิดทางเขียน QCรายครั้งผ่านAPIงานเตา
- สำรอง QA ก่อนล้างที่ `data/backups/qc-retirement-25691125-141718/qa-before-retirement.dump` พร้อมSHA256/ตรวจarchive ตาราง firing_rounds/firing_loads/firing_qc และลูกเก่าในQAเป็น0; ลบรอบคัดลอกเดิม#5/ใบที่ผูกพร้อมล้างhistory snapshotเก่าในQA เก็บแบบใหม่รอบ#13/ใบQC-2569-000001
- เตรียมงานฝึกใหม่ `QA-QC-PRACTICE-120` ใบสั่ง#12 รอบ#27 load#28 จำนวน120แผ่น เอาของลง18:00แล้ว เริ่มลงQCเวลา19:00ตามชุดตัวอย่าง ยังไม่ลงผลคัด ให้ผู้ใช้ทำตาม [วิธีทดสอบแบบง่าย](qc-simple-test.md)
- หลัก3001และฐานlthaiยังไม่เปลี่ยน ตรวจหน้าQAจริงแล้วไม่มีเมนูเก่า เหลือใบQC-2569-000001และงานฝึกรอบ#27; ทดสอบAPIเต็ม146รายการ ผ่าน137/ข้าม9/ล้ม0 (รวมQCฐาน7) และเว็บ57ผ่าน TypeScriptผ่าน DockerQA buildและAPI/web healthyแล้ว ขอบเขตนี้ลบข้อมูลเก่าในQA ไม่ใช่dropโครงตารางที่ส่วนชุบ/สต็อกยังอ้างถึง

## ล่าสุด — ออกแบบ QC ตามเอกสารหน้างานและการพิมพ์

- ผู้ใช้ขอใช้ LT-PD-S-01 เป็นฐานงาน QC: คนงานจดกระดาษ ธุรการลงข้อมูลและส่วนหัว แล้วพิมพ์เอกสารได้ อยู่ระหว่างสัมภาษณ์ด้วย grill-with-docs ตาม [บันทึกความต้องการ](qc-discovery.md)
- ผู้ใช้ตอบ Q1–Q4: ใบ QC ยึดตามงานเตาและแยกเมื่อกระเบื้องต่างแบบ ไม่แยกใบตามครั้งที่คัด; ยกเลิก B ทั้งหมดในแบบใหม่ เหลือตารางอาการเสีย; สองหน้าใช้ช่องตรงกันได้โดยธุรการเติมส่วนที่เหลือ; พิมพ์ A4 แนวตั้งพร้อมช่องเซ็นบนกระดาษ
- ผู้ใช้ตอบ Q5–Q8: หนึ่งใบต่อรอบเผา+สินค้า/ดิน/สีเดียวกัน แยกยอดออเดอร์แต่พิมพ์รวมได้ ลงเพิ่มสะสมพร้อมวันที่/ผู้คัด; ตัด A- เพิ่ม แผ่นพบอาการในตารางนับเสีย A+ ไม่พบอาการและพร้อมขาย บันทึกขอบเขตใบใน [ADR 0007](adr/0007-qc-document-by-firing-product.md)
- ผู้ใช้ตอบ Q9–Q11: คงไม่สุก/แต้มเพื่อเข้าเตาใหม่ ผลคัดเหลือ A+/เสีย/ไม่สุก/แต้ม; A+ ผ่านด้านคุณภาพแต่ยังจัดสรร/รับสต็อก/ติดตาข่ายตามเดิม; จดยอดเข้าเท่านั้น ยอดออกในใบ QC เท่ากับยอดเข้าอัตโนมัติ ไม่กรอกซ้ำ
- ผู้ใช้ตอบ Q12–Q15: ร่างก่อนยืนยัน ผลยืนยันบางส่วนส่งต่องานได้; พิมพ์ทางการเมื่อคัดและข้อมูลธุรการครบ ระหว่างทำงานพิมพ์พร้อมข้อความร่าง; เลข QC อัตโนมัติรายปีและต้องสื่อถึงออเดอร์; แก้ตามสิทธิ์พร้อมเหตุผล/ประวัติและฉบับแก้ไข รักษายอดปลายทางให้ตรง
- ผู้ใช้ตอบ Q16–Q17: เลือก A ยึดใบ QC เป็นหน้าทำงานหลัก และเลข QC คงที่แสดงคู่เลขอ้างอิงออเดอร์ทุกใบ ค้นหา/เปิดต้นทางได้
- ผู้ใช้อนุมัติ [แบบเต็ม QC](superpowers/specs/2026-11-25-qc-document-design.md) และเริ่มพัฒนาแล้ว 25 พฤศจิกายน 2026 จัดทำ [แผน](superpowers/plans/2026-11-25-qc-documents.md) ทำแบบ Native ใน checkout เดิมตามแนวทางโครงการ
- สำรองหลักสด `data/backups/qc-documents-25691125-043029-351/lthai.dump` SHA256 `B2FDE40F8822907F60575EEC3DDAF474121F4184E59FC3BE00A227CCEDAA0ACC` ตรวจ archive/checksum แล้ว กู้ฐาน/role `lthai_qc_documents_qa` แยกและตรวจ target ตรงกันก่อนเขียนทดสอบ Credentials อยู่ `.qa/qc-documents/` นอก Git
- พัฒนา domain/API/UI/พิมพ์แล้วใน commits `6f735e7`, `2ac4155`, `2e00e07` แบบ additive ใน `kiln_workflow_state` เดิม ไม่มี schema ใหม่ รัน migration สองครั้งบนสำเนา QA แล้วแฮชข้อมูลเดิม 46 ตารางตรงกันก่อนเติมตัวอย่าง QA
- เปิด QA แยก project `lthai-qc-qa` เว็บ3160/API4160 ใช้ฐาน/role `lthai_qc_documents_qa` ผ่าน credentials `.qa/qc-documents/` บัญชีทดสอบ `qc-review` ข้อมูลตัวอย่างออเดอร์ `QA-QC-OD-001/002` รอบ#13 เข้า240แผ่นเป็น QA เท่านั้น ไม่ย้ายขึ้นหลัก
- ผู้รีวิวโค้ดอ่านช่วง `e48134b..2e00e07` พบประเด็น membership ของ load ยอด0, เวลาเผาซ้ำ, stale editor, นโยบายเกรดเก่า, retired-grade correction, trace งานซ่อม/หัวเลขออเดอร์, worker snapshots/ฉบับซ้ำ และใบจดหน้างาน เพิ่ม regression tests RED→GREEN และกำลังตรวจชุดสุดท้ายหลังแก้ครบ รวม note250/แถวอาการใน snapshot
- หลักฐานก่อนชุดสุดท้าย: API130ผ่าน0ล้ม9ข้ามเมื่อเปิด `KILN_QA_MODE=true` (รอบแรก4ล้มเพราะลืมธงQAของชุด prototype แก้ environment แล้วผ่าน), legacy14ผ่าน, หลังแก้ review typecheck/เว็บ57ผ่าน DockerQA buildรอบแรกผ่าน; ชุด API/Dockerหลังแก้กำลังรัน บันทึก private logs/ledger ที่ `.qa/qc-documents/` และ `.superpowers/sdd/2026-11-25-qc-documents/`
- ผลหลังแก้ review: API137ผ่าน0ล้ม9ข้าม (รวม146), เว็บ57ผ่าน0ล้ม, legacy14ผ่าน0ล้ม รวมผ่าน208; typecheck/Docker API+web buildผ่าน QA3160/API4160 healthy หลัก3001ยัง healthy และไม่ได้ deploy
- ตรวจเว็บ QA จริงแล้ว: ร่าง60ไม่เปลี่ยนยอด ยืนยัน60จาก240แล้วรอ180 แยกสองออเดอร์ถูกต้อง; สองหน้าต่างแก้ร่างไม่ทับกัน โหลดล่าสุดเปิดค่าใหม่; คัดครบ240 ออกทางการ/พิมพ์ซ้ำ/ฉบับแก้ไข1และฉบับเก่าไม่เปลี่ยน เปิดใบสั่งต้นทางและตัวอย่างใบจดหน้างานได้ ตาม [คู่มือตรวจรับ QC](qc-qa-guide.md)
- ขั้นถัดไป: ตรวจ PDF/กระดาษ A4 จริงและกรณีหน้าแนบยาว (ยังค้างเพราะ native Brave automation แจ้ง geometry/window bounds) แล้วผู้ใช้ตรวจรับ QA และยืนยันข้อมูลที่จะเก็บก่อนนำขึ้นหลัก บัญชีQA `qc-review` รหัสอยู่ `.qa/qc-documents/review-account.txt` ไม่เข้า Git ไม่ย้ายตัวอย่างQAเอง

## ล่าสุด — ช่องเวลา 24 ชั่วโมงในรอบเผาและไฟ

- ผู้ใช้ยืนยันต่อยอดเป็น Dropdown ชั่วโมง00–23/นาที00–59 พร้อมปุ่ม “ใช้เวลาปัจจุบัน” เปลี่ยน FireTimeInput เป็น controlled fields และปุ่มเติมทั้งวันที่/เวลาไทย ณ ตอนกด โดยไม่ submit ฟอร์ม เลือกได้ทุกนาทีไม่ปัดเศษ ใช้เฉพาะห้าเหตุการณ์เดิม
- อัปเดตเฉพาะ Docker web หลัก3001รุ่น Dropdown แล้ว ตรวจสด TypeScript/เว็บ50tests/Docker build ผ่าน web healthy ตรวจ Brave: เลือก23:59จาก Dropdown ได้ กดเวลาปัจจุบันแล้วเปลี่ยนกลับเป็นเวลาไทย ณ ตอนกด ฟอร์มยังเปิดให้ตรวจทาน ยกเลิกโดยไม่บันทึกและคืนzoom110%เดิมแล้ว ไม่เปลี่ยน API/ฐานข้อมูลหรือประวัติงาน

- ผู้ใช้ยืนยัน Q1/Q2 ให้จุดไฟ บันทึกไฟ ปิดไฟ นำเบอร์ออก และเอาของลงเสร็จ ใช้เวลา 24 ชั่วโมง โดยคงรูปแบบวันที่เดิม ตาม [แบบที่ยืนยัน](superpowers/specs/2026-11-24-kiln-24-hour-time-design.md)
- เพิ่ม FireTimeInput แยกวันที่/ชั่วโมง00–23/นาที00–59 และ fireAtField ตรวจค่าแล้วส่ง ISO ค.ศ. พร้อม `+07:00` เช่นเดิม ส่วน TimeInput/atField ของ QC/จัดสรรคงเดิม ไม่มี migration หรือแปลงข้อมูลย้อนหลัง
- ตรวจสด: ทดสอบใหม่ RED ก่อนเพิ่ม helper แล้ว GREEN; เว็บรวม50testsผ่าน0ล้ม TypeScriptผ่าน Docker web buildผ่าน อัปเดตเฉพาะ web หลัก3001แล้ว healthy ไม่เปลี่ยน API/schema/ข้อมูล ไม่สร้างโมดูลหรือฐาน QA ใหม่สำหรับการปรับฟอร์มนี้
- ตรวจใน Brave บัญชีเดิม งานเตา → รอบเผาและไฟ → บันทึกไฟ รอบ#5 เห็นวันที่และช่องชั่วโมง/นาทีโดยไม่มี AM/PM กรอก23:59ได้ ยกเลิกโดยไม่บันทึกงานทดสอบ คืนzoom110%เดิมแล้ว ขั้นถัดไป: ใช้ฟอร์มเวลาใหม่ลงงานจริงตามลำดับเหตุการณ์ของรอบเผา

## ล่าสุด — ตรวจออเดอร์ od_001 ติดยืนยันเตรียมลงเบอร์

- ผู้ใช้ทดลองกระบวนการครบออเดอร์และติดข้อความ “ข้อมูลช่วงอุณหภูมิสี ดิน หรือรูปแบบยังไม่ครบ” ตรวจฐานหลัก `lthai/lthai` แบบ read-only วันที่ 24 พฤศจิกายน 2026 พบใบ #9 `od_001` สินค้า `LT-411` ดินขาว สี #86 ขาวครีม (ROSY WHITE) ประเภทผลิต #8 มีช่วงดิน 1–1000°C และสี 1–1000°C แต่อุณหภูมิรูปแบบยังไม่มี (`firing_shape_ranges` ว่าง) ค่าอ้างอิงสี 1000°C เป็นข้อมูลแยกจากช่วงเผา
- จำลองคำสั่ง reserve ด้วย `readWorkflow`/`transition` จาก API dist ที่ใช้งานจริง ตั้ง connection `default_transaction_read_only=on` และตรวจ target ก่อนอ่าน แผน #3 เตา1/เบอร์1 จำนวน1085แผ่น 1000°C: จำลองข้อมูลเดิมได้ข้อความเดียวกับผู้ใช้; เติมเฉพาะ shapeRange ในหน่วยความจำแล้ว reserve ผ่าน ยืนยันจุดขาดโดยไม่ส่งคำสั่งเขียนฐาน ค่าใน probe เป็นข้อมูลจำลองเพื่อแยกสาเหตุ ไม่ใช่ช่วงที่อนุมัติให้ใช้จริง
- ยังพบเกรดที่ออเดอร์ยอมรับว่าง (`kiln_order_grade_policies` ว่าง) จึงต้องกำหนดก่อนจัดสรรผล QC ให้ออเดอร์ ไม่เปลี่ยนโค้ด/ข้อมูลหรือยืนยันงานแทนผู้ใช้
- ขั้นถัดไป: งานเตา → ตั้งค่า → ออเดอร์ od_001 → ช่วงอุณหภูมิ → กรอกช่วง “รูปแบบ” ที่หน้างานยืนยัน พร้อมตรวจว่าช่วงดิน/สี 1–1000°C ถูกต้องตามจริง แล้วกำหนด “เกรดที่รับ” สำหรับปลายทางออเดอร์และสต็อกตามการใช้งานจริง ก่อนทดลองจนจบ

## ล่าสุด — ช่องค้นหาสินค้าในเพิ่มใบสั่งผลิต

- ผู้ใช้ชี้แจงเพิ่มเติมให้ค้นหาภายใน dropdown โดยตรง เปลี่ยนเป็นตัวเลือกสินค้าแบบเปิดแล้วมีช่องค้นหาและรายการผลลัพธ์อยู่ภายใน มีลูกศร/Enter สำหรับเลือกและ Escape สำหรับปิด ส่ง `product_id` เดิม ไม่แยกช่องค้นหาไว้ข้างนอกแล้ว
- นำ Docker web รุ่นนี้ขึ้นพอร์ต 3001 แล้ว ตรวจ TypeScript/เว็บ 47 tests/Docker build ผ่านและ web healthy ตรวจใน Brave ด้วยบัญชีเดิม: เปิด dropdown ค้น `LT-422` เหลือรุ่นปกติและติดตาข่าย เลือกรุ่นปกติแล้ว dropdown ปิดและแสดงสินค้าที่เลือกถูกต้อง ยกเลิกฟอร์มโดยไม่สร้างใบสั่งผลิต คืน zoom 110% เดิมแล้ว

### ประวัติการจัดช่องก่อนผู้ใช้ชี้แจง

- ผู้ใช้ขอช่องพิมพ์ค้นหาตรงรายการสินค้าและรุ่นในงานปั๊ม พบช่องค้นหาเดิมแยกตำแหน่งในฟอร์ม จัดช่องค้นหาและตัวเลือกสินค้าให้อยู่กลุ่มเดียวกันเต็มแถว พร้อมข้อความ “พิมพ์รหัส ชื่อ หรือขนาดกระเบื้อง” และแจ้งเมื่อไม่มีรายการให้เลือก คงการกรองและเก็บสินค้าที่เลือกไว้ตามเดิม
- อัปเดตเฉพาะ Docker web หลักพอร์ต 3001 แล้ว ไม่เปลี่ยน API/schema/ข้อมูล ไม่ใช่โมดูลใหม่และไม่สร้างข้อมูลทดสอบในฐานหลัก
- ตรวจสด: `npm run check` ผ่าน เว็บ 47 tests ผ่าน Docker web build ผ่าน web healthy และ HTTP 200 ตรวจ scripts ที่เว็บเสิร์ฟพบ label/placeholder/กลุ่มค้นหารุ่นใหม่แล้ว ยังไม่ได้ตรวจการพิมพ์ค้นหาด้วยบัญชีในเบราว์เซอร์
- ขั้นถัดไป: เปิดงานปั๊ม → เพิ่มใบสั่งผลิต พิมพ์รหัส ชื่อ หรือขนาด แล้วเลือกรายการสินค้าและรุ่นที่ต้องการจากรายการด้านล่าง

## ล่าสุด — ยืนยันกรอบโปรเจกต์เป็น ERP

- ผู้ใช้ยืนยัน Q1/Q2 วันที่ 24 พฤศจิกายน 2026 ให้ LThai เป็น ERP สำหรับงานทุกแผนกของโรงงาน พัฒนาเพิ่มทีละโมดูลจากการบันทึกหน้างานและงานผลิตตามความต้องการจริง
- กติกาการต่อยอดอยู่ใน [กรอบ ERP](erp.md): ระบุข้อมูลหลักที่ใช้ร่วมกัน ผู้รับผิดชอบข้อมูลต้นทาง และการส่งต่องาน ลดการกรอกซ้ำและรักษาที่มา โดยออกแบบกติกาคำนวณ/หักยอดเป็นรายโมดูล
- ปรับ README, AGENTS.md, GLOSSARY.md และสถานะเอกสารให้ตรงกัน รอบนี้แก้เฉพาะเอกสาร โค้ด/ฐานข้อมูล/รุ่นใช้งานจริงยังเป็นชุดเดิมตามสถานะนำขึ้นด้านล่าง
- ขั้นถัดไปสำหรับการขยาย ERP: รับความต้องการส่วนงานหรือแผนกที่จะเพิ่ม แล้วกำหนดขอบเขตและจุดเชื่อมกับโมดูลเดิมก่อนพัฒนา ยังไม่ได้กำหนดโมดูลถัดไป ส่วนการตั้งข้อมูลผลิตจริงและอุณหภูมิอ้างอิงยังทำต่อได้ตามรายการด้านล่าง

## ล่าสุด — อุณหภูมิอ้างอิงชาร์ตสีใช้งานจริงแล้ว

- ผู้ใช้สั่งนำขึ้นจริง24พฤศจิกายน2026 และยืนยัน **ไม่ย้ายค่า QA เริ่มอุณหภูมิว่างทั้งหมด** (พบ QA ดินแดงเคลือบใส1050°C/พีช1220°C แต่ไม่ย้าย) deploy code cb7110c บนmainที่ http://127.0.0.1:3001 แล้ว ไม่pushในรอบนี้
- หยุดเว็บ/APIระหว่างcutover สำรองหลักใหม่ data/backups/reference-temperature-production-20261124-013933-970/lthai.dump SHA256 ECE42E0F4ED61FB76119540EF47172932B1B07CCBB6F5A7F503CCA454F88D433 ตรวจarchive/checksumผ่าน ไม่restoreQAทับหลัก เก็บimagesเดิมtag before-reference-20261124 ไว้
- ตรวจtarget lthai/lthai และเทียบจำนวน/แฮชทุกคอลัมน์เดิมครบ45ตารางหลังmigration/รันซ้ำ/ลบQAตรงกันทั้งหมด สินค้า161/ชาร์ตสี90/บัญชี2/ใบสั่ง0 อุณหภูมิอ้างอิง0 ไม่ย้ายสีหรือบัญชีQA ช่วงเผา/รูป/ข้อมูลเดิมคงอยู่
- ตรวจสดก่อนdeploy: APIอุณหภูมิ2tests/เว็บ47ผ่าน0ล้ม TypeScriptและDocker API/web buildผ่าน (ชุดเต็มรอบQA181ผ่าน0ล้ม9ข้ามตามประวัติ) หลังdeployทั้ง3services healthy HTTP3001เปิดหน้าล็อกอินและhealthยืนยันPostgreSQL; ยังไม่ได้ตรวจหน้าชาร์ตสีด้วยบัญชีหลักหลังdeployเพราะsessionหมดอายุ ไม่สร้างข้อมูลทดสอบหรือบัญชีใหม่ในหลัก
- สำรองQAสุดท้าย data/backups/reference-temperature-qa-final-20261124-014045-125/lthai.dump SHA256 430F3880FC9EA411C04692EB89AF5E05364B8804E23EA26813018A4A9231EF47 ตรวจarchive/checksumผ่าน แล้วลบเฉพาะproject lthai-color-reference-qa/ฐาน/role lthai_color_reference_qa ตรวจไม่เหลือแล้ว เหลือstackหลักชุดเดียว เก็บbackupsและprivate manifestsใน .qa/color-reference-temperature/
- ขั้นถัดไป: เข้าระบบหลัก → หมวดหมู่ → ชาร์ตสี กรอกอุณหภูมิอ้างอิงจริงเมื่อข้อมูลพร้อม ค่าอ้างอิงยังไม่เปลี่ยนกติกาเข้าเตา/ช่วงต่ำสุดสูงสุด/โคน/สีดิน คู่มือ docs/color-reference-temperature-qa-guide.md ระบุQAปิดแล้ว

### ข้อตกลงการออกแบบ

- ผู้ใช้เรียก grill-with-docs/using-superpowers เพื่อออกแบบการแสดงสีร่วมกับอุณหภูมิ และยืนยันแบบ23พฤศจิกายน2026 จากนั้นอนุมัติพัฒนาNativeในQA
- คำตอบ Q1: รวมการแสดงผลเฉพาะสีในชาร์ตสีกับอุณหภูมิ ไม่เกี่ยวกับสีดินที่ผสมกับดินขาว คำตอบ Q2: ใช้ค่าอุณหภูมิเดี่ยวก่อน เก็บช่วงต่ำสุด–สูงสุดเป็นฟีเจอร์สำรอง มีข้อมูลโคนและอุณหภูมิแล้วแต่ยังไม่สรุปลงฐาน
- คำตอบ Q3–Q5: เริ่มหนึ่งค่าอุณหภูมิต่อสี; เบอร์โคนเป็นข้อมูลที่จดต่อการเข้าเผาครั้งนั้น ไม่ผูกกับสีหรือประเภทดิน (เพิ่มคำศัพท์ใน GLOSSARY แล้ว); ค่าอุณหภูมิใหม่ใช้แสดงข้อมูลก่อน รอข้อมูลครบจึงหารือเปลี่ยนกติกาเข้าเตา กติกาตรวจช่วงเดิมยังคงทำงาน ไม่แทนช่วงเดิมด้วยค่าต่ำสุดเท่ากับสูงสุด
- คำตอบ Q6/Q7: ใช้ชื่อช่อง “อุณหภูมิอ้างอิง (°C)” เว้นว่างได้/แสดง “ยังไม่ระบุ”; แก้จากรายละเอียดสีด้วยสิทธิ์ `finishing.temperature` เดิม แยกจากสิทธิ์แก้ชื่อ/รูปสี บันทึกนิยามอุณหภูมิอ้างอิงและเบอร์โคนใน GLOSSARY แล้ว
- แบบที่ยืนยัน [ชาร์ตสีพร้อมอุณหภูมิอ้างอิง](superpowers/specs/2026-11-23-color-reference-temperature-design.md) แยกตาราง `color_reference_temperatures` เชื่อมสีแบบ0หรือ1รายการ พร้อมเก็บช่วง/กติกาเดิมไว้
- [แผนพัฒนา](superpowers/plans/2026-11-23-color-reference-temperature.md) มี5task: QA/schema, API/สิทธิ์, เว็บ, ตรวจรับQA, นำขึ้นหลักหลังอนุมัติแยก ผู้ใช้เลือกNativeและพัฒนาในQAพร้อมreviewภาพรวมแล้วตามผลล่าสุดด้านบน เก็บQAไว้ให้ตรวจรับก่อนTask5

## Branch สำหรับทำงานต่อ

- ผู้ใช้สั่งรวมงานทะเบียนกระเบื้อง/ดินและการแก้ช่องกว้าง–ยาวขึ้น `main` โดยตรง ย้าย `main` แบบ fast-forward รวม commit `7fee138` (ข้อความ Add/fix ตามผู้ใช้) ใช้ `main` สำหรับทำงานต่อ และยกเลิก branch `codex/tile-catalog-qa` ตามคำสั่งผู้ใช้
- การรวมรอบนี้ไม่เปลี่ยนโค้ดแอปจากรุ่นที่ตรวจแล้ว ไม่รวมไฟล์ทักษะส่วนตัวที่ค้างอยู่ใน working tree

## ล่าสุด — ปรับช่องขนาดในฟอร์มสินค้า

- ผู้ใช้ขอเปลี่ยน “ขนาดมิติแรก/ขนาดมิติที่สอง” เป็น “กว้าง/ยาว” และให้อยู่แถวเดียวกัน ปรับฟอร์มร่วมเพิ่ม/แก้ไขสินค้าและข้อความตรวจค่าแล้ว ใช้สองคอลัมน์ในกลุ่มขนาดเดียวกันรวมถึงจอเล็ก รักษา field `size_1`/`size_2` และข้อมูลเดิม
- นำขึ้นเฉพาะ Docker web หลัก3001แล้ว ไม่แก้ API/schema/ข้อมูล ไม่สร้างโมดูลหรือฐาน QA ใหม่สำหรับการแก้ชื่อและ layout นี้ `npm run check` และ Docker web buildผ่าน; web healthy ตรวจฟอร์มเพิ่มสินค้าจริงใน Brave เห็น “กว้าง” และ “ยาว” อยู่แถวเดียวกัน ไม่กดบันทึกข้อมูลทดสอบ
- ขั้นถัดไปยังเป็นการตั้งแบบดินปั๊ม/ค่าผลิตจริงและรอข้อมูลสีดิน/อุณหภูมิจากผู้ใช้ตามสถานะทะเบียนดินด้านล่าง

## ล่าสุด — ทะเบียนประเภทดินใช้งานจริงแล้ว

- วันที่23พฤศจิกายน2026 ผู้ใช้สั่งนำขึ้นจริงต่อจาก QA ที่ตรวจรับแล้ว นำ code/migration commit `0b41559` บน branch `codex/tile-catalog-qa` ขึ้น `lthai-docker` ที่ http://127.0.0.1:3001 แล้ว ไม่ได้ push Git ในรอบนี้
- ตรวจ QA ล่าสุดพบสีเพิ่ม `test-001` ชื่อ “แกนิต”; ผู้ใช้ยืนยัน **ไม่ย้ายสีนี้ เริ่มทะเบียนสีดินว่าง** จึงไม่ย้ายข้อมูลจาก QA ทั้งสี สินค้า/แบบ/ค่าผลิต `QA-CLAY-DEMO`, ใบ `QA-CLAY-DEMO-ORDER` และบัญชี QA ทะเบียนจริงเริ่มด้วยดินขาว ดินสี ดินแดง ศิลาแลง และสีดิน0รายการ
- หยุดเว็บ/APIหลักระหว่างสำรองและ cutover ตรวจ target `lthai:lthai` สำรองใหม่ `data/backups/clay-registry-production-20261123-064412-579/lthai.dump` SHA256 `DEFFF898CA77A7A34CF270FA716920956D6F7BC02D00A95F5E0C39CC1879EA9B` ตรวจ archive/checksum ผ่าน ไม่ restore QA ทับหลัก เก็บอิมเมจเดิม tag `before-clay-20261123` ไว้
- เทียบจำนวนและ SHA256 ของข้อมูลทุกคอลัมน์เดิมครบ43ตาราง ก่อน/หลัง migration, migrationซ้ำ และหลังลบ QA ตรงกันทั้งหมด: สินค้า161รายการ บัญชี2 ใบสั่ง0 ค่าผลิตเดิม2รายการ/ช่วงอุณหภูมิเดิม2รายการคงอยู่ เพิ่มเฉพาะ schema/identity ของโมดูลใหม่ ไม่เปลี่ยนค่าผลิตเดิมในหลัก
- ผลสดก่อนนำขึ้น: legacy14/API118/เว็บ46 รวม178ผ่าน0ล้ม9ข้าม (5ต้องมี Excelส่วนตัว,4 importer integration ผูก QAเก่าที่ปิดแล้ว); typecheck และ Docker API/web buildผ่าน หลังนำขึ้นทั้ง3 services healthy, HTTP3001ตอบ200, `/api/health` ยืนยัน PostgreSQL; ตรวจด้วยบัญชีผู้ดูแลเดิมใน Brave เห็นทะเบียน4ประเภท/สีว่าง และหน้าใบสั่งไม่มีข้อมูลทดลอง ไม่สร้างใบสั่งทดสอบในหลัก
- สำรอง QA สุดท้าย `data/backups/clay-registry-qa-final-20261123-064622-649/lthai.dump` SHA256 `B8E64CF0470C3DAE52E8F4FC700C60906AE9DC13A7222B337719FBC5A392C58C` ตรวจ archive/checksum ผ่าน แล้วลบเฉพาะ project `lthai-clay-qa` พร้อมฐาน/role `lthai_clay_registry_qa` ตรวจว่าไม่เหลือแล้ว เหลือ LThai stack หลักชุดเดียว สำรองและหลักฐานส่วนตัว `.qa/clay-registry/production-*.json` ยังคงเก็บนอก Git
- ขั้นถัดไป: ใช้งานทะเบียนจริงที่ **หมวดหมู่ → ทะเบียนประเภทดิน**; ตั้งแบบดินปั๊มและค่าผลิตจริงในทะเบียนกระเบื้องก่อนเปิดใบสั่งของสินค้า รอข้อมูลสีดินและช่วงอุณหภูมิใหม่จากผู้ใช้ ไม่เดาค่า ไม่รวมสูตรผสม/สต็อกวัตถุดิบ ปุ่มลบทะเบียนกระเบื้องยังยกเลิกตามเดิม

### ประวัติหลักฐาน QA ก่อนนำขึ้นจริง (ปิด QA แล้ว)

- ผู้ใช้ขอช่วยตั้งชื่อและออกแบบฐานประเภทดิน เชื่อมใบสั่งผลิตและงานที่จำเป็น โดยยืนยัน4ประเภท: ดินขาว ดินสี (ดินขาวผสมสี) ดินแดง และศิลาแลง เริ่มจาก using-superpowers/grill-with-docs แล้วอนุมัติแบบ แผน และลงมือ Native จนพร้อมตรวจรับใน QA
- คำว่า “ประเภทดิน” และ “สีดิน” มีใน GLOSSARY.md แล้ว ตรวจโค้ดพบประเภทดินเป็นข้อความ4ค่าที่กำหนดใน API/เว็บ ส่วนสีที่ผสมในเนื้อดินเป็นข้อความ clay_color แยกจาก color_id ของชาร์ตสี
- ใบสั่งปัจจุบันเลือกประเภทผลิตที่รวมแบบดินปั๊ม/ประเภทดิน/สีดิน และเก็บค่าผลิตไว้กับใบสั่ง การสร้างทะเบียนดินอย่างเดียวจึงยังไม่ทำให้สินค้าที่ไม่มีแบบดินปั๊มและค่าผลิตเปิดใบสั่งได้; Q13 พักหน้าตั้งค่าแบบ/ค่าผลิตไว้ ต้องออกแบบทางตั้งค่าที่จำเป็นให้ใช้งานได้จริงด้วย
- ผู้ใช้ตอบ Q1–Q3: ต้องการทะเบียนสีดินแต่ยังไม่มีข้อมูล ให้เตรียมไว้โดยไม่เติมสีสมมติ; อนุมัติขอบเขตทะเบียน/ค่าผลิตที่จำเป็น/ใบสั่งและงานต่อเนื่องตาม Q2 โดยพักสูตรผสมและสต็อกวัตถุดิบ; มีข้อมูลอุณหภูมิแต่ขอพักไว้เพื่อเรียบเรียงและส่งภายหลัง
- จัดทำร่าง [ทะเบียนประเภทดิน](superpowers/specs/2026-11-23-clay-registry-design.md) แล้ว ผู้รีวิวแบบอ่านอย่างเดียวรายงานว่าไม่มีคำถามสำคัญค้างสำหรับวางแผน ร่างใช้ทะเบียนดิน4ประเภท/สีดินเริ่มว่าง/ค่าผลิตรายแบบและดิน/IDควบคู่ snapshot; ดินสีที่ไม่มีสีหรือค่าผลิตยังเปิดใบสั่งไม่ได้ พักการตั้งค่าอุณหภูมิใหม่แต่คงกติกาเข้าเตาเดิม
- ผู้ใช้ยืนยัน Q4 ให้เริ่มวางแผนแล้ว จัดทำ [แผนพัฒนา](superpowers/plans/2026-11-23-clay-registry.md) 8งาน: QA/migration, API, ใบสั่ง/snapshot, งานต่อเนื่อง, หน้าทะเบียน/ค่าผลิต, ตัวเลือกใบสั่ง, ตรวจรับ QA และนำขึ้นหลักหลังอนุมัติแยก ตรวจความครอบคลุมสเปก/สัญญาระหว่างงานด้วยตนเองตาม writing-plans แล้ว
- ผู้ใช้อนุมัติลงมือแบบ Native แล้ว และสั่งทำต่อหลังติด usage limit: สำรองหลักใหม่ `data/backups/clay-registry-25691123-105825-065/lthai.dump` SHA256 `60793916B8477EEF8081A8C4DCDB186FBB8A74026F322BC6720D26D7F44794CE` ตรวจ archive/กู้สำเร็จในฐานและ role `lthai_clay_registry_qa` เทียบข้อมูลเดิม43ตารางก่อน/หลัง migration สองรอบตรงกัน; credentials/logs/ledger อยู่ `.qa/clay-registry/` ไม่เข้า Git
- เพิ่ม schema/API ทะเบียนดิน/สีดิน, identity และ snapshot ใบสั่ง, หน้าทะเบียน/ตั้งค่าผลิต/ตัวเลือกดินแล้วใน working tree; RED→GREEN migration/API/order/helper ผ่าน มี QA Docker project `lthai-clay-qa` เว็บ3150/API4150 แยก images และใช้เฉพาะฐาน QA หลัก3001ยังไม่ deploy
- ผลก่อนติด limit: API111ผ่าน0ล้ม9ข้าม (5ต้องมี Excelส่วนตัว,4ยังไม่ได้เปิด flag import DB), เว็บ46ผ่าน0ล้ม, typecheck/build QA ผ่าน ต้องเก็บหลักฐานสดหลังแก้รอบรีวิว; ผู้รีวิวรอบแรกติด usage limit ยังไม่มีผลรีวิว
- ผลรอบล่าสุดหลังแก้รีวิว: API118ผ่าน0ล้ม9ข้าม (5ต้องมี Excelส่วนตัว อีก4เป็น importer integration ที่ผูก QAทะเบียนเดิมซึ่งปิดแล้ว), เว็บ46/legacy14ผ่าน รวม178ผ่าน0ล้ม9ข้าม; check และ Docker API/web buildผ่าน หลัก/QA healthผ่าน ผู้รีวิวตรวจการแก้ประเด็นสำคัญครบแล้ว
- ตรวจ UI ที่ http://localhost:3150 ในบัญชี QA: เห็นทะเบียนดิน4ประเภทและสีดินว่าง ตั้งค่าผลิตสินค้า `QA-CLAY-DEMO` ดินขาว/แดง/ศิลาแลงและเปิดใบ `QA-CLAY-DEMO-ORDER` ได้ ดินสีว่างบันทึกไม่ได้ จอ390pxไม่ล้น ข้อมูลตัวอย่างเฉพาะQA ไม่ย้ายขึ้นหลักโดยปริยาย
- คู่มือ [ตรวจรับทะเบียนประเภทดิน](clay-registry-qa-guide.md) บัญชีส่วนตัว `.qa/clay-registry/login.json` โมดูลผู้ใช้ตรวจผ่านแล้วตามสถานะด้านบน ยังไม่ deploy หลัก ไม่ restoreQAทับหลัก และเก็บQAไว้สำหรับเทียบข้อมูลก่อนTask8

## ยกเลิก — ปุ่มลบในทะเบียนกระเบื้อง

- ผู้ใช้ขอเพิ่มปุ่มลบและตรวจผลกระทบ โดยเรียก grill-with-docs แล้วแจ้งยกเลิกเมื่อ 23 พฤศจิกายน 2026 ยืนยันใช้ทะเบียนเดิมโดยไม่มีปุ่มลบ ไม่ได้แก้โค้ดแอปหรือลบสินค้า
- ตรวจ Docker หลักแบบ `BEGIN READ ONLY` วันที่ 23 พฤศจิกายน: ฐาน/role=`lthai`, ทะเบียน161รายการ/152รหัส ไม่มีสินค้าปิดใช้งานหรือเชื่อมแบบดินปั๊ม; ใบสั่งผลิต งานปั๊ม เบิก ชุบ รอบเผา รับสต็อก และประวัติติดตาข่ายที่ตรวจเป็น0; workflow revision/items/plans/rounds/qcs เป็น0
- `pressing_orders.product_id` อ้างถึงสินค้าโดย FK ที่ไม่ cascade; API สินค้ายังไม่มี DELETE แต่แก้สถานะใช้งานได้แล้ว การลบรายการนำเข้าบางแถวจะทำให้ตัวนำเข้าไฟล์เดิมปฏิเสธด้วย source conflict จึงต้องกำหนดนโยบายนี้พร้อมปุ่มลบ
- ไม่มีงานเพิ่มปุ่มลบค้างต่อ ใช้ทะเบียนเดิมได้ตามปกติ และเปลี่ยนสถานะเป็น “หยุดใช้” ในฟอร์มแก้ไขได้เมื่อต้องการพักรายการ

## ล่าสุด — ล้างงานทดลองในฐานหลักแล้ว

- หลังนำทะเบียนขึ้นจริง ผู้ใช้สั่งล้างข้อมูลทดลองงานปั๊ม ชุบเคลือบ และสต็อกในฐานหลักโดยตรง ตรวจความสัมพันธ์และล้างงานเผา/QC/การจัดสรรที่ผูกกันด้วย ไม่ใช่คำสั่งล้างทะเบียนสินค้า
- หยุด API/เว็บชั่วคราว สำรองใหม่ที่ `data/backups/main-trial-clean-20261123-101109-191/lthai.dump` SHA-256 `2A68F2AB563EA5D8A6C876338852D35928DEA30784B1820F43245631EBB92F73` ตรวจ archive และ checksum ก่อนล้าง
- สคริปต์ส่วนตัว `.qa/tile-catalog/q13/clean-main-work.mjs` ตรวจ database/role=`lthai` และ backup checksum ทำใน transaction ลบตาม FK child-first:2ใบสั่ง/3บันทึกปั๊ม/3เบิก/3ชุดชุบ/2รอบเผา/1QC/4รับสต็อก พร้อมรายการที่พึ่งพา รีเซ็ต workflow JSON โดยคงรายชื่อเตาและเกรดตั้งต้นไว้ ผลอยู่ `main-clean-result.json`
- เทียบข้อมูลก่อน–หลังใน transaction แล้วทะเบียนกระเบื้อง161รายการ/152รหัส/ตาข่าย6 พนักงาน บัญชี ตำแหน่ง บทบาท สี ค่าผลิตเดิม2ประเภท และช่วงอุณหภูมิยังเหมือนเดิม เก็บประวัติ audit ไว้ ผู้รีวิวสคริปต์ไม่พบข้อขัดขวาง
- หลังเปิดบริการตรวจทุกตารางงานที่เลือกเป็น0 และ workflow items/plans/rounds/qcs/allocations/reservations เป็น0 revision0; Docker3บริการ healthy และ HTTP3001/api/health ผ่าน ขั้นถัดไปเริ่มบันทึกงานจริงจากฐานงานว่าง ใช้ทะเบียนกระเบื้องที่นำเข้าไว้

## ใช้งานจริงแล้ว — ทะเบียนกระเบื้อง Q13

- ผู้ใช้อนุมัตินำขึ้นจริง 23 พฤศจิกายน 2026 สำรองหลักล่าสุดขณะหยุดแอปก่อน migration ที่ `data/backups/tile-main-20261123-095348-734/lthai.dump` SHA-256 `4BDBC30069D0F8405514CD784CC01D6459D184487560D0449988366C3566A5AB` ตรวจ archive และเก็บ checksum แล้ว
- Docker lthai-docker พอร์ต3001 ใช้อิมเมจ API/เว็บรุ่นใหม่แล้ว ทั้ง3บริการ healthy; health HTTP200 PostgreSQL ผ่าน ตรวจ browser ใน Brave ที่เข้าสู่ระบบเดิมเห็นทะเบียนแบบเรียบง่าย161รายการ
- นำเข้าจากไฟล์ต้นทางสู่หลักใน transaction หลังตรวจชื่อฐาน lthai:161รายการ/152รหัส/ตาข่าย6 เทียบทุกช่องตรงกัน รันซ้ำไม่เพิ่ม ไม่ได้ restore QA ทับหลัก และไม่ย้ายบัญชี/พนักงาน/สินค้าทดลองมา
- ตรวจ209แถวข้อมูลเดิมเทียบ snapshot ก่อน deploy ผ่าน (อนุญาตเฉพาะเปลี่ยนชื่อจ้อ→ศิลาแลงและเติม snapshot ใบสั่งตาม migration) ไม่ล้างงานปั๊ม/ชุบ/สต็อก/ประเภทผลิตเก่าในฐานหลัก คำสั่งล้าง Q13 ใช้เฉพาะ QA
- สำรอง QA สุดท้าย `qa-final.dump` พร้อม checksum ในโฟลเดอร์สำรองเดียวกัน แล้วหยุด helper พอร์ต3150/4150 ลบฐานและ role lthai_tile_catalog_qa แล้ว เหลือ LThai stack lthai-docker ชุดเดียว เก็บ backups และหลักฐานส่วนตัวไว้
- ใช้งานที่ http://127.0.0.1:3001 → หมวดหมู่ → ทะเบียนกระเบื้อง ไม่ต้องเปิด QAเดิม ขั้นถัดไปใช้ทะเบียนจริงและแจ้งปรับปรุงตามงานหน้างาน; ตั้งค่าผลิตเป็นงานต่อไปเมื่อมีข้อมูลจริง

## ประวัติ — QA ทะเบียนเรียบง่ายตาม Q13 (ปิดแล้ว)

- ผู้ใช้อนุมัติ Q13 ให้ลดขอบเขตเป็นทะเบียนสินค้าและล้างข้อมูลทดลองปั๊ม/ชุบ/สต็อก/ประเภทเก่าใน QA แล้ว เป้าหมายนี้แทนการตรวจรับ workflow แบบดินปั๊มและติดตาข่ายของรุ่นก่อน
- สำรอง QA ก่อนล้างที่ `data/backups/tile-q13-25691123-093446-737/qa.dump` SHA-256 `FF5658F548DE50C3B6A517D2EF2888B2EDB21E16D83ED7B7A3D3B4C7B786863D` ตรวจ pg_restore --list และ checksum แล้ว (ชื่อโฟลเดอร์ใช้ปี พ.ศ. จากเครื่อง)
- ล้างใน transaction หลังตรวจ database/role=`lthai_tile_catalog_qa`: งานปั๊ม/เบิก/ชุบ/เผา/QC/สต็อกและ workflow JSON, mesh history, 7ประเภทผลิต, 1แบบดินปั๊ม และ2สินค้าตัวอย่าง เหลือ161รายการนำเข้า/152รหัส/ตาข่าย6 เทียบทุกช่องกับไฟล์ตรงกันครบ ทะเบียนพนักงาน/บัญชี/สีและช่วงอุณหภูมิดิน/สีตรงกับก่อนล้าง หลักไม่ได้ถูกล้าง
- ปรับหน้าเดียวค้น/ดู/เพิ่ม/แก้สินค้า พร้อมคำบรรยาย/หมายเหตุ/แถวต้นทาง และสถานะใช้งาน พักปุ่มสร้าง/เชื่อมแบบดินปั๊ม/โปรไฟล์และหน้าบันทึกติดตาข่าย เก็บ schema ภายในไว้ ไม่ย้อน migration แบบเหมารวม
- API รองรับแก้คำบรรยาย/หมายเหตุโดยไม่ล้างช่องที่คำขอไม่ได้ส่งหรือเปลี่ยนที่มาต้นทาง มี regression RED→GREEN ผ่าน ชุด API111ผ่าน0ล้ม ข้าม5กรณีนำเข้า Excel สีที่ต้องมีไฟล์ส่วนตัว (ไม่ใช่ชุดทะเบียนกระเบื้อง); legacy14และเว็บ45ผ่าน รวม170ผ่าน0ล้ม5ข้าม check/buildผ่าน
- เปิด QA http://127.0.0.1:3150 / API4150 แล้ว ตรวจ browser แสดง161รายการ, ค้น LT-428 แยกปกติ/หนา20มม., ฟอร์มแก้ไขมีคำบรรยายและหมายเหตุ ไม่มีหน้าสร้าง/เชื่อมแบบและโปรไฟล์; หน้า QC ปัจจุบันว่าง revision0 ไม่แสดงติดตาข่าย ตรวจโค้ดทางเข้าปัจจุบันและเดิมแล้วทั้งสองแห่ง หลัก3001ยังเป็นรุ่นเดิมและตรวจอ่านฐานหลักไม่มี tile_products
- ขั้นถัดไปให้ผู้ใช้ทดลองทะเบียนรุ่นเรียบง่ายใน QA ยังไม่ merge/deploy หรือล้างฐานหลัก การ build QA ต้องโหลด `.qa/tile-catalog/qa.env` ก่อน build เว็บเพราะ Next บันทึก API_INTERNAL_URL ใน rewrites ตั้งแต่ build ผู้รีวิวตรวจซ้ำหลังพัก MeshPanel ทั้งสองทางเข้าแล้วไม่พบข้อขัดขวาง
- คู่มือปัจจุบัน [ทะเบียน QA แบบเรียบง่าย](tile-catalog-qa-guide.md) แทนคู่มือ QA-DEMO/ใบ9เดิม แผนงานอยู่ `docs/superpowers/plans/2026-11-23-tile-catalog-q13.md` สคริปต์/ผลล้าง/logs ส่วนตัวอยู่ `.qa/tile-catalog/q13/`

## การตั้งค่า project skills

- ตรวจ `.agents/skills/` พบครบ 5 ตัว: domain-modeling, grilling, grill-with-docs, karpathy-guidelines และ verification-before-completion ไม่มีไฟล์ที่ติดตามใน Git หาย
- ปรับ grill-with-docs ให้เข้ากับ Codex: เอา `disable-model-invocation` ออกจาก frontmatter และเพิ่มทางเปิดไฟล์ skills เมื่อไม่มี Skill tool คง `policy.allow_implicit_invocation: false` ใน agents/openai.yaml จึงเรียกด้วย `$grill-with-docs` โดยตรง ส่วนอีก 4 ตัวใช้ตามงานได้
- เพิ่มชื่อ/คำอธิบาย UI ให้ karpathy-guidelines และ verification-before-completion ไม่คัดลอก global skills มาซ้ำในโปรเจกต์ หากรายการในแอปยังไม่อัปเดตให้รีสตาร์ต Codex แล้วเลือกโปรเจกต์ D:\LThai
- ตรวจ UI จริง 23 พฤศจิกายน: โปรเจกต์ L_THAI ชี้ D:\LThai พิมพ์ `$grill` ในช่อง Work with Codex พบ Grilling และ Grill with Docs ทั้งป้าย Project และ Local file เลือก Grill with Docs (Project) แล้วเป็นชิปสกิลสำเร็จ ล้างข้อความทดสอบโดยไม่ได้ส่ง ป้ายเหล่านี้ระบุแหล่งติดตั้ง ไม่ใช่อาการสกิลหาย; ให้เลือก Project เมื่อต้องการฉบับใน repo

## ทบทวนขอบเขตทะเบียนกระเบื้อง — 23 พฤศจิกายน

- ผู้ใช้ย้ำว่าต้องการนำรายการจากไฟล์เข้าทะเบียนและเพิ่มข้อมูลที่จำเป็น ขอประเมินส่วนที่ QA เพิ่มเกินงานนี้ ยังไม่ได้สั่งให้ลบหรือเปลี่ยนระบบ
- ตรวจฐาน QA ด้วย role lthai_tile_catalog_qa และ default_transaction_read_only=on: เปรียบเทียบ 11 ช่องจากไฟล์ต้นทางกับรายการนำเข้า 161 แถว/152 รหัส/ตาข่าย6 ตรงกันครบ ไม่มีความต่าง รวมข้อมูลตัวอย่าง2เป็น163รายการ ไม่ได้เขียนข้อมูล
- ข้อเสนอเพื่อหารือต่อ: เก็บข้อมูลสินค้า ค่าว่าง รหัสซ้ำ รายละเอียดต้นทาง และชื่อศิลาแลง; ลดหน้าทะเบียนให้ค้น/ดู/แก้ไขได้โดยไม่ต้องเข้าใจสินค้า–แบบดินปั๊ม–โปรไฟล์; พักการจัดการแบบร่วมและขั้นตอนติดตาข่ายหลัง QC จนต้องใช้จริง ค่าผลิตรายดินมีในระบบเดิมอยู่แล้ว แต่ไม่ใช่ข้อมูลในไฟล์และไม่ควรเดาค่าเพื่อเปิดผลิต
- ขั้นถัดไปรอผู้ใช้เลือกขอบเขต QA ที่เรียบง่ายก่อนปรับโค้ด คง QA/ประวัติเดิมและระบบหลักไว้ ข้อเสนอนี้ยังไม่แทนแบบ Q1–Q12 ที่อนุมัติเดิม

## ทะเบียนกระเบื้องรุ่น QA ที่สร้างไว้ก่อนทบทวนขอบเขต

- ผู้ใช้อนุมัติแบบ Q1–Q12 และให้ทำรุ่นทดสอบเมื่อ 20 พฤศจิกายน 2026 ดำเนินการบนสาขา codex/tile-catalog-qa ใน checkout นี้ เว็บ Docker หลักพอร์ต 3001 ยังใช้อิมเมจเดิม ไม่มีอนุมัตินำรุ่นใหม่ขึ้นหลัก
- [แบบที่ยืนยัน](superpowers/specs/2026-11-20-tile-catalog-design.md) และ [แผนพัฒนา](superpowers/plans/2026-11-20-tile-catalog.md) เป็นขอบเขตงาน ใช้ ledger ส่วนตัว `.qa/tile-catalog/progress.md` และแยกเจ้าของ API/เว็บ/ตัวนำเข้าตาม `.qa/tile-catalog/BOUNDARIES.md`
- สำรอง Docker หลักใหม่และกู้สำเร็จเป็นฐาน lthai_tile_catalog_qa พร้อม role เฉพาะ QA แล้ว สำรองอยู่ `data/backups/tile-catalog-qa-20261120-134642-319/lthai.dump` SHA-256 `4D23A1190EABB64C20C186A048136DA0329CCABD4FEBC8A6E6D823F39F54B577` สำเนาล่าสุดมีพนักงาน 38 คน ประเภทเดิม 2 และใบสั่ง 3 จึงไม่ใช้จำนวนพนักงานจากบันทึกเก่ามาเขียนทับ
- ตรวจ current_database/current_user เป็น QA ก่อน migration/test แล้ว migration ทะเบียนและทดสอบแยก schema ผ่านรอบแรก รักษาประเภท id 6/7 และยังไม่จับคู่รหัสสินค้าใหม่ ข้อมูลต้นทาง/credentials/baseline/logs อยู่นอก Git
- กำลังพัฒนา API หน้าจอ และตัวนำเข้า เป้าหมายเว็บ QA พอร์ต 3150/API4150 ยังไม่เปิดให้ตรวจรับ ขั้นถัดไปทำงานติดตาข่าย เชื่อมเอกลักษณ์สินค้าผ่าน QC/สต็อก ทดสอบครบและตรวจ browser ก่อนแจ้ง URL ที่พร้อมใช้
- กลับมาทำต่อเมื่อ 23 พฤศจิกายนหลังติดลิมิต คงฐาน QA/ข้อมูลตัวอย่างเดิม ไม่กู้สำเนาทับใหม่ ผู้รีวิวพบข้อสำคัญเรื่อง snapshot ของงานเก็บสต็อก การล็อกตัวตนดินที่มีสต็อก และรหัสสินค้าที่งานชุบ/QC พร้อมช่องสั่งแผ่นพื้นเก็บสต็อก กำลังแก้พร้อม regression tests ก่อนเปิด QA อีกครั้ง
- สถานะล่าสุด 23 พฤศจิกายน: เปิดเว็บ QA http://127.0.0.1:3150 และ API4150 แล้ว ใช้ฐาน/role lthai_tile_catalog_qa ตรวจ HTTP200 ทั้ง QA และหลัก3001 แก้ข้อรีวิวครบพร้อม regression RED→GREEN ชุดทดสอบรวม169ผ่าน0ล้ม0ข้าม check/buildผ่าน
- นำเข้าต้นทาง161รายการ/152รหัส/รุ่นตาข่าย6ครบ รันซ้ำไม่เพิ่ม มีสินค้าตัวอย่าง QA-DEMO อีก2รายการ รวม163 รายการจริงยังรอตรวจแบบดินปั๊มและค่าผลิต ไม่เดาตัวเลขโรงงานให้เอง ประเภทเดิม6/7คงอยู่และยังไม่จับคู่รหัส
- ตรวจ browser ทะเบียนรหัสซ้ำแยกตามความหนา และ QC ตัวอย่างใบ9แสดงรอตาข่าย600/พร้อมส่ง400พร้อมประวัติต้นทางและเกรด ตรวจเพิ่ม100และย้อนกลับแล้วในรอบก่อน บัญชีดูอย่างเดียวไม่มีปุ่มเขียนและจอ390pxไม่ล้น คู่มืออยู่ [ตรวจรับรุ่น QA](tile-catalog-qa-guide.md) บัญชี QA อยู่ไฟล์ส่วนตัว .qa/tile-catalog/login.json
- ขั้นถัดไปให้ผู้ใช้ตรวจรุ่น QA และยืนยันข้อมูล/ค่าจริงที่จะเก็บก่อนนำขึ้นหลัก เก็บ QA ไว้ให้ทดลอง ยังไม่ merge หรือ deploy หลัก ฐานหลักไม่มี tile_products ตามการตรวจอ่านอย่างเดียวล่าสุด
- ผู้ใช้ขอคู่มือเพราะยังสับสน จึงขยายคู่มือ QA เป็นขั้นตอนเริ่มจาก QA-DEMO/ใบ9ที่พร้อมแล้ว แยกจากการตั้งค่ารายการจริง อธิบายสินค้า–แบบดินปั๊ม–ค่าผลิต พร้อมปุ่มที่ต้องกดและตารางแก้ปัญหา ไม่ได้เปลี่ยนระบบหรือข้อมูล

## ประวัติการวิเคราะห์รายการสินค้าเทียบทะเบียนกระเบื้อง

- ผู้ใช้ขอวิเคราะห์ `D:/excel_งาน/รายการกระเบื้อง.md` เทียบทะเบียนกระเบื้อง พร้อมหารือด้วย grill-with-docs อยู่ระหว่างสรุปแบบตามแนวทางที่เลือก ยังไม่ได้นำเข้าหรือเปลี่ยนระบบหลัก
- ตรวจไฟล์ครบ 161 รายการ / 152 รหัส มี 9 รหัสใช้กับรายการต่างความหนาหรือการติดตาข่าย ไม่พบแถวซ้ำทุกข้อมูลเมื่อตัดเลขรายการและแถวต้นทางออก มี 10 กลุ่มรวม 50 รายการที่ชื่อ รูปทรง และขนาดเหมือนกันแต่คนละรหัส จึงยังรวมรายการอัตโนมัติไม่ได้
- ไฟล์ระบุขนาดเป็นนิ้ว ความหนาเป็นมิลลิเมตร ขนาดมิติที่สองว่าง 50 รายการ รูปทรงว่าง 32 รายการ ความหนาระบุ 3 รายการ และติดตาข่าย 6 รายการ ช่องว่างหมายถึงไม่ระบุ ห้ามเติมเป็นศูนย์หรือสมมติเป็นสี่เหลี่ยม
- ตรวจ Docker หลัก `lthai-docker-pg-1` ฐาน `lthai` ด้วย transaction แบบ READ ONLY เมื่อ 20 พฤศจิกายน 2026: `pressing_types` มี 2 รายการ ขนาด 2×8 แยกดินแดง/ขาว ทั้งคู่ 40 แผ่นต่อไม้ พัก 0 วัน ปลายทางงานสี และ 90 แผ่นต่อ ตร.ม. มีใบสั่งผลิตรวม 3 ใบและประวัติสต็อก/เบิกแล้ว ต้องรักษา id และความเชื่อมโยงเดิม
- ทะเบียนปัจจุบันเก็บประเภทผลิตแยกดิน แต่ไฟล์เก็บรายการสินค้าและรายละเอียดรูปแบบ ไม่มีดิน แผ่นต่อไม้ วันพัก ปลายทาง หรืออัตราแผ่นต่อ ตร.ม. จึงยังนำเข้าตรง ๆ ไม่ได้ แม้ขนาดตรงกันก็ยังยืนยันการจับคู่ไม่ได้
- ข้อมูลที่ควรพิจารณาเพิ่มคือรหัสสินค้า ชื่อ รูปทรง ขนาดพร้อมหน่วย ความหนา และการติดตาข่าย โดยรักษาคำบรรยายและแถวต้นทางสำหรับตรวจย้อนกลับนอก Git ไม่ใช้ id ของไฟล์เป็น id ฐานข้อมูล ไม่คำนวณอัตราแผ่นต่อ ตร.ม. จากขนาดแทนค่าหน้างาน
- ผู้ใช้ตอบรอบแรกแล้ว: กระเบื้องแบบเดียวกันผลิตได้จากดินทั้ง 4 ประเภท; Q2 เก็บครบทุกแถวรวมรายการรหัสซ้ำที่มีรายละเอียดต่างกัน; Q3 รักษาทุกรหัสแม้ชื่อและขนาดเหมือนกัน ไม่รวมรายการอัตโนมัติ บันทึกข้อเท็จจริงเรื่องดินใน GLOSSARY แล้ว
- ผู้ใช้ยืนยัน Q4 ให้ทะเบียนแสดงแบบกระเบื้องครั้งเดียว แล้วเลือกดินเมื่อเปิดใบสั่งปั๊ม; Q5 ให้กำหนดแผ่นต่อไม้ วันพัก และแผ่นต่อ ตร.ม. แยกตามดินได้ โดยสต็อกต้องยังแยกชนิดดินและรักษา id/ประวัติเดิม
- ผู้ใช้เปลี่ยนชื่อดิน “จ้อ” เป็น “ศิลาแลง” แล้ว ชื่อมาตรฐานคือแดง ขาว ศิลาแลง และสี บันทึกใน GLOSSARY และความต้องการแล้ว โค้ด/API/ข้อกำหนดฐานและเว็บ Docker ปัจจุบันยังใช้ชื่อเดิม ต้องปรับครบทั้งทะเบียน ช่วงอุณหภูมิ และข้อมูลที่อ้างอิงเมื่อพัฒนารุ่นใหม่
- ผู้ใช้ยืนยัน Q6 ใช้แบบดินปั๊มร่วมสำหรับสินค้าที่ต่างเฉพาะลายวาดเมื่อหน้างานยืนยันตรงกัน; Q7 ติดตาข่ายหลังได้กระเบื้องและต้องมีออเดอร์ งานปั๊มนับแผ่นย่อย; Q8 เก็บทะเบียนครบแต่เปิดผลิตเฉพาะรายการ/ดินที่ค่าครบ; Q9 ดินสีต้องแยกสีที่ผสมในสต็อก บันทึกคำศัพท์และ [ADR แยกสินค้า/แบบดินปั๊ม/ดิน](adr/0006-product-pressed-body-and-clay.md) แล้ว
- ผู้ใช้ตอบ Q10 ว่าต้องให้ใบสั่งระบุว่าติด/ไม่ติดตาข่าย หรือเลือกสินค้ารุ่นติดตาข่ายแล้วทราบได้ทันที มีเฉพาะบางแบบที่ทำได้ ผู้ใช้ไม่ได้เลือกข้อเสนอพักการเปิดใบสั่งสินค้าติดตาข่าย ร่างแนะนำให้เลือกรุ่นสินค้าแล้วเก็บความต้องการติดตาข่ายในใบสั่ง โดยเริ่มจาก 6 รายการที่ระบุในไฟล์ ไม่อนุมานจากขนาดเล็กหรือยืนยันว่าเป็นรุ่นยอดนิยมโดยไม่มีหลักฐาน
- ผู้ใช้ยืนยัน Q11 ให้หลัง QC เป็นรอติดตาข่าย บันทึกติดเสร็จได้บางส่วนและพร้อมส่งเฉพาะยอดติดเสร็จ; Q12 ใช้แผ่นกระเบื้องย่อยเป็นหน่วยหลักของใบสั่งติดตาข่าย ไม่เพิ่มหน่วยชุด/อัตราแปลงในรุ่นนี้
- ปรับ [ร่างแบบทะเบียนกระเบื้อง](superpowers/specs/2026-11-20-tile-catalog-design.md) ครบ Q1–Q12 แล้ว ผู้ตรวจแยกด้านความพร้อมวางแผนฉบับแก้ตอบว่าไม่เหลือคำถามสำคัญ ร่างเพิ่มข้อกำหนดแยกยอด QC ที่กันให้ออเดอร์จากยอดพร้อมส่ง เพื่อไม่ให้รอติดตาข่ายกลายเป็นของขาดผลิต และห้ามย้อน QC/จัดสรรที่ถูกใช้แล้วจนกว่าจะย้อนยอดติดตาข่ายที่เกี่ยวข้อง รวมเส้นทางเดิม/ใหม่และ projection ที่เขียนใหม่ใน transaction
- ขั้นถัดไปให้ผู้ใช้ตรวจอนุมัติแบบก่อนทำแผน ยังไม่มีการนำเข้าหรือปรับระบบหลัก การจับคู่สินค้าและแบบดินปั๊มรายแถวกับ id เดิมต้องตรวจรับใน QA ไม่เดาจากขนาด
- รอบนี้อ่านฐานอย่างเดียว ไม่รัน migration/test/import ไม่เปลี่ยนบริการหรือข้อมูลหลัก ไฟล์ต้นทางยังอยู่นอก Git หากดำเนินการนำเข้าต่อให้สำรอง Docker หลักใหม่และซ้อมบน QA แยกตาม AGENTS.md ก่อน

## งานเตาเปิดใช้บน Docker หลักแล้ว

- ผู้ใช้อนุมัติขึ้นจริงเมื่อ 20 พฤศจิกายน 2026 และยืนยันเริ่มงานเตาใหม่ ไม่ย้ายข้อมูลทดลอง QA โค้ดรวมเข้า main แล้ว (merge 30b88fd)
- ผู้ใช้กำหนดจุดบันทึก Git บน main ด้วยข้อความ `9:51 นำระบบเตาไฟตัวต้นแบบขึ้นระบบ` และสำรองไฟล์ชุดเดียวกันบน codex/pressing-menu ด้วยข้อความ `9:51 นำระบบเตาไฟตัวต้นแบบขึ้นระบบ (สำรอง)`
- เปิดรุ่นใหม่ที่ http://127.0.0.1:3001 ใช้ฐาน lthai ใน lthai-docker ตามเดิม งานปัจจุบันเชื่อมยอดเตรียมกับใบเบิก/ชุดชุบจริง เชื่อมยอดพร้อมส่งและสต็อกสินค้าสำเร็จแยกเกรด ไม่ใช่แบบจำลองแยกยอดแล้ว
- เริ่ม ledger ใหม่ฉบับ0 ไม่มีแผน รอบเผา QC งานซ่อม จัดสรร หรือรายการรับสต็อกทดลอง แต่ยังดึงใบสั่งผลิต/ของพร้อมเดิมมาให้ทำงานต่อ ข้อมูลเดิม 2 รอบเผา ผลคัด1ชุด ประวัติรับสต็อก4รายการยังครบ เปิดต่อได้ที่ งานเดิมก่อนเปิดขั้นตอนใหม่
- ก่อนสลับ หยุด web/API หลักแล้วสำรองหลักและ QA ทั้งสองใหม่พร้อมตรวจ SHA-256 ที่ data/backups/kiln-live-25691120-093854-219/ มี lthai.dump, lthai_kiln_workflow_qa.dump และ lthai_kiln_live_qa.dump ไม่มี restore QA ทับหลัก
- หลังเปิดรุ่นใหม่ เทียบ fingerprint ข้อมูลเดิมทั้ง33ตารางกับ baseline ล่าสุดตอนหยุดรับงาน ตรงทั้งหมด เพิ่ม7ตารางสำหรับงานเตา/เกณฑ์/ประวัติ/การกันต้นทาง ตรวจโมดูลผ่านโค้ดใน Docker จริงเป็นฐานlthai ฉบับ0และยอดใหม่0ทั้งหมด
- ตรวจ merged source บน main แล้ว: check และ build native/Docker ผ่าน ทดสอบ138ผ่าน ข้าม5รายการเดิมที่ต้องใช้Python ซ้อม browser บนสำเนาใหม่ครบแผน1ตร.ม.=50แผ่น กันจริง120เหลือ70 สต็อกA+/A-แยกกัน งานเดิมยังเปิดได้ มือถือ390pxไม่ล้น และเปิดหน้าเข้าสู่ระบบ Docker หลักแล้ว
- รีวิวอิสระพบและแก้ครบ: การลดจัดสรรใหม่ต้องรักษาสต็อกเดิม ปิดช่องสร้างรอบ/ลงเผาใหม่ผ่านเส้นทางเก่า และตรวจ catalog_version เพื่อไม่ให้ฟอร์มค้างทับการแก้ทะเบียนจากอีกหน้า มี regression RED→GREEN ทุกประเด็น พร้อมทดสอบเตาเก่า/ใหม่ชนกันและ rollback การเขียนจริง
- หลังตรวจหลักผ่าน ตรวจ checksum สำรองทั้ง3ไฟล์อีกครั้งแล้ว ปิด Node QA3141/4141/3142/4142 ลบฐาน lthai_kiln_workflow_qa และ lthai_kiln_live_qa พร้อมบัญชีฐานเฉพาะQAแล้ว ตรวจเหลือฐานlthaiและ Dockerชุดlthai-docker สามบริการhealthy
- ขั้นถัดไปใช้ [คู่มืองานเตาจริง](kiln-live-guide.md) ด้วยบัญชีโรงงานเดิม ก่อนเผารอบแรกให้ยืนยันช่วงอุณหภูมิรูปแบบและเกรดที่รับจริงในแท็บตั้งค่า ค่าดิน/สีเดิมคงอยู่ ไม่ใส่ค่าอุณหภูมิหรือเกรดจากชุดทดลองให้เอง
- หลักฐานส่วนตัวอยู่ D:/LThai/.qa/kiln-live/ และ worktreeเดิม .qa/kiln-live/ นอกGit บันทึก QA/แผนเก่าด้านล่างเป็นประวัติก่อนเปิดใช้ ไม่ต้องเปิด QA เดิมอีก

## งานเตาเผา — ประวัติการเก็บความต้องการก่อนทำ QA

- ผู้ใช้ขอวิเคราะห์เอกสาร Markdown งานเตา 4 ชุดที่ธุรการ 3 คนแบ่งกันจด และออกแบบการบันทึกเชื่อมกับส่วนงานเดิม
- เริ่มอ่านเอกสารและเทียบโค้ดงานชุบ เตา และ QC ที่มีอยู่ บันทึกหลักฐานและประเด็นที่ยังเปิดใน [บันทึกเก็บความต้องการงานเตา](kiln-discovery.md)
- รอบแรกยืนยันคนแรกวางแผน คนที่ 2–3 ช่วยกันลงสมุด/บันทึกไฟ ทุกคนลงสรุปได้ เป้าหมายคือลดจดซ้ำและยอดไม่ตรง รหัส 2/1 คือเตา 2 เบอร์ราง 1 และเสียเตาคือเสียหลังเผา บันทึกคำศัพท์ใน GLOSSARY แล้ว
- รอบสองยืนยันเก็บยอดเข้าเผาจริงแยกผลหลังเผา เตาเผาได้ครั้งละหนึ่งเบอร์และใช้วงจรเตรียม→พร้อม→เผา→รอเย็น/ลงของ→ว่าง อธิบาย OD/ODP/OS/OSP แล้ว และให้ผลคัด/งานซ่อมอยู่ใน QC ขอบเขตสต็อกจึงรวมงานสั่งทำเก็บโดยตรงด้วย
- รอบสามยืนยันแผนล่วงหน้าแม้งานยังไม่พร้อม กรอกแผ่น/ตร.ม. บันทึกไฟด้วยมือทุกครึ่งชั่วโมงตามเวลาจริง และแบ่งงานได้เมื่อผ่านเงื่อนไขสี–ดิน–รูปแบบกระเบื้อง
- รอบสี่ยืนยันรูปแบบกระเบื้องมีช่วงอุณหภูมิที่ต้องตรวจเพิ่มจากสีและดิน กันยอดเมื่อเตรียมลงเบอร์ ผู้มีสิทธิ์เหมือนกันทำแทน/แก้ไขพร้อมประวัติได้ ไม่บังคับแบ่งคน และใช้รายงานที่เสนอโดยยังไม่รวมต้นทุน
- รอบห้าเลือก A หน้าทำงานร่วมต่อจากเตา/เบอร์ ยืนยันแก้ยอดที่มีผลต่อกันก่อนบันทึก และเริ่มงานใหม่/งานค้างที่ตรวจแล้ว ประวัติเดิมนำเข้าภายหลังแยกงาน
- รอบหกยืนยันคิวรอซ่อม/เผาซ้ำและยืนยันยอดพร้อมกลับเตา เก็บแยกเกรดพร้อมเงื่อนไขเกรดรายออเดอร์ ผู้มีสิทธิ์ QC กรอกเฉพาะอาการที่พบพร้อมจำนวน ใช้อาการหลักต่อแผ่นเพื่อลดยอดซ้ำ
- ปรับ [แบบงานเตา](superpowers/specs/2026-11-19-kiln-workflow-design.md) รวม QC ตาม Q1–Q22 แล้ว ผู้ตรวจแยกตรวจรอบสุดท้ายไม่พบประเด็นโดเมนสำคัญที่บล็อกการวางแผน ต่อมาผู้ใช้อนุญาตให้ทำแบบจำลอง QA ตามส่วนบน ต้องเตรียมค่าอุณหภูมิ ยอดค้าง และนโยบายเกรดก่อนใช้จริง ระบบหลักยังคงสถานะเดิม

## เรียงคอลัมน์พนักงานแบบถาวร — ใช้บนฐานหลักแล้ว

- ผู้ใช้ตรวจรับQAและอนุมัตินำขึ้นหลักเมื่อ19พฤศจิกายน2026 เรียงคอลัมน์ในpublic.employeesของฐานlthaiบนDockerแล้ว ไม่ใช่เพียงลำดับแสดงผลในDBeaver
- ลำดับจริงคือ id,code,prefix,first_name,last_name,department,position_id,phone,active,archived,created_at,updated_at,social_security_number,taxpayer_id พนักงานยัง37คน
- ก่อนย้ายรันintegration8รายการและhash regression1รายการผ่านอีกครั้ง ตรวจdry-runฐานหลักผ่าน หยุดรับงานจากweb/APIชั่วคราว แล้วสำรองหลักใหม่พร้อมQAที่ `data/backups/column-order-live-25691119-111452-437/` มี lthai.dump และ lthai_column_order_qa.dump ตรวจSHA-256ครบทั้งสอง
- เก็บbaselineล่าสุดหลังหยุดบริการและย้ายตารางในtransactionจากข้อมูลหลักปัจจุบัน ไม่คัดลอกข้อมูลQAทับหลัก ตรวจข้อมูลทั้ง33ตารางตรงก่อนย้าย นิยามและชื่อconstraints/indexesเดิมครบ รักษาsequence OID/state/ownership และforeign keysเข้า4/ออก1
- เริ่มDocker API/webอิมเมจเดิมที่รองรับชื่อแยกแล้ว ไม่ต้องbuildใหม่เพราะเปลี่ยนลำดับคอลัมน์อย่างเดียว เว็บหลัก http://127.0.0.1:3001 และAPI healthตอบHTTP200 ทั้งสามบริการhealthy
- หลังตรวจหลักผ่านปิดNode QAพอร์ต4133และลบฐานlthai_column_order_qaแล้ว เก็บสำรองQAไว้ข้างต้น ตรวจเหลือฐานlthaiและชุดlthai-dockerชุดเดียว หลักฐานส่วนตัวอยู่ `.qa/column-order/`
- ขั้นถัดไปใช้งานฐานหลักตามปกติ หากDBeaverยังแสดงmetadataเดิมให้refresh/เปิดตารางemployeesของconnectionหลักใหม่ ข้อมูลด้านล่างเป็นประวัติการซ้อมก่อนนำขึ้น

- ผู้ใช้ขอตรวจขอบเขตการย้าย prefix/first_name/last_name มาต่อ code แบบถาวร จัดทำ [ผลตรวจผลกระทบ](employee-column-order-impact.md) จากโค้ดและ metadata Docker แบบอ่านอย่างเดียว
- ไม่พบเหตุให้แก้ UI/API business logic งานหลักคือ migration ตาราง รักษา foreign keys เข้า4/ออก1 และ sequence/constraints/indexes พร้อมปรับเครื่องมือตรวจ hash ที่พึ่งลำดับ key
- ผู้ใช้อนุมัติให้เริ่มทดลองบน QA เมื่อ 19 พฤศจิกายน 2026 ใช้ [แผนซ้อมเรียงคอลัมน์](superpowers/plans/2026-11-19-employee-column-order.md) และตรวจรับก่อนนำขึ้นหลักแล้ว
- สำรองหลักใหม่พร้อมตรวจ SHA-256 ที่ `data/backups/column-order-qa-25691119-105635-610/lthai.dump` กู้เป็น `lthai_column_order_qa` ตรวจเป้าหมายและพนักงาน37คน เก็บ baseline fingerprints33ตาราง/constraints/sequence ใน `.qa/column-order/` นอก Git
- เพิ่ม `apps/api/src/employee-column-order.ts` เป็นฟังก์ชัน migration ที่เรียกอย่างชัดเจน ไม่ทำเมื่อเริ่มแอป ตรวจชื่อฐานและ metadata ล็อกและย้ายใน transaction ไม่ใช้ DROP CASCADE; dry-run ผ่าน ย้าย QA37คนใช้ประมาณ90ms แล้วรันซ้ำ skipped
- QA ได้ลำดับ id,code,prefix,first_name,last_name,department,position_id,phone,active,archived,created_at,updated_at,social_security_number,taxpayer_id ตามต้องการ เทียบค่าข้อมูลทั้ง33ตาราง/ชื่อและนิยามconstraints/foreign keysทั้ง5/sequence stateและownershipตรงก่อนย้าย ตรวจฐานหลักแยกแบบread-onlyยังมีลำดับและข้อมูลเดิมทั้ง33ตาราง
- Integration8รายการผ่าน รวม rollback หลังเกิด dependency error ระหว่าง DDL และ FK rebinding ไป OIDใหม่ รักษา sequence OID/state พร้อมปฏิเสธ incoming FK comments และ default grants ที่ไม่ได้รองรับ ผู้ตรวจอิสระไม่มีประเด็นค้าง
- ปรับ hash ตรวจข้อมูลไม่ให้พึ่งลำดับคอลัมน์พร้อม regression test; npm run check, npm test ผ่าน112รายการ ข้าม5รายการเดิมที่ต้องใช้Python และ API production build ผ่าน ปรับ safety guards ชุดทดสอบชื่อพนักงานให้รับฐาน lthai_*_qa แทนผูกชื่อ QAเก่าโดยยังปฏิเสธฐานหลัก
- APIทดสอบNodeเดิมพอร์ต4133และฐานlthai_column_order_qaปิด/ลบหลังนำขึ้นหลักแล้ว ห้ามใช้env QAเดิมโดยไม่สร้างฐานแยกและตรวจเป้าหมายใหม่

## แยกส่วนชื่อพนักงานและนำเข้าทะเบียนปี 2569 — เปิดใช้บนชุดหลักแล้ว

- ผู้ใช้ตรวจรับ QA และอนุมัติให้นำขึ้นจริงเมื่อ 19 พฤศจิกายน 2026 เปิดใช้ Docker หลัก http://127.0.0.1:3001 แล้ว
- ก่อนนำขึ้น ตรวจฐานหลักทั้ง 33 ตารางตรง snapshot เดิม สำรองใหม่พร้อม SHA-256 ที่ `data/backups/employee-names-live-25691119-094431-921/` มีทั้ง `lthai.dump` และ `lthai_employee_names_qa.dump` ตรวจ checksum ทั้งสองแล้ว
- ระหว่างตรวจ QA ผู้ใช้เพิ่ม emp038 และแก้คำนำหน้า emp037 ผู้ใช้ยืนยันไม่นำ emp038 ขึ้นหลัก จึงย้ายเฉพาะ 37 คนพร้อมคำนำหน้าที่ตรวจรับของ emp037 ไม่มีการ restore QA ทับหลัก ใช้ guarded transaction กับฐาน lthai และข้อมูลเดิมที่คาดหมาย
- build Docker api/web สำเร็จก่อนหยุดบริการเก่า เปลี่ยน schema+ข้อมูลและเริ่มบริการใหม่พร้อมกัน ตรวจหลักครบ 37 คน ไม่มี employees.name รหัส/id/ข้อมูลอื่นและ foreign keys เดิมคงอยู่ fingerprints ตารางที่ไม่เกี่ยวข้อง 30 ตารางตรงเดิม
- ตรวจ UI จากเว็บ Docker จริงพอร์ต3001 ด้วย Chrome โดย routing API และการเขียนทดสอบไป QA: เพิ่ม/แก้ไข/อ่านกลับ คำนำหน้าอื่น ๆ ชื่อหลายคำ นามสกุลว่าง ค้นหา ตัวเลือกบัญชี งานปั๊ม/ชุบ และจอ390px ผ่าน ไม่มี page error ตรวจฐานหลักแยกด้วย SELECT และ API health จริงตอบ HTTP200 ทั้งสามบริการ healthy
- เก็บ QA backup ข้างต้นแล้ว ปิด Node QA พอร์ต3133/4133 และลบฐาน lthai_employee_names_qa เรียบร้อย ตรวจ Docker เหลือฐาน lthai และชุด lthai-docker ชุดเดียว หลักฐานส่วนตัว mapping/logs/env อยู่ใน `.qa/employee-name-parts/` นอก Git
- ขั้นถัดไปใช้งานเว็บหลักพอร์ต3001 และติดตามข้อเสนอแนะ ข้อมูลด้านล่างเป็นบันทึกการเตรียม QA ก่อนนำขึ้น

- ผู้ใช้ขอนำ Markdown ส่วนตัวนอก Git จากชีตพนักงานปี 2569 คอลัมน์ B, C, D, G, H มาเพิ่มเติมและแก้ไข `employees`
- ยืนยันแล้วว่าเพิ่มคนที่ยังไม่มี แก้คนเดิม เก็บพนักงานที่ไม่อยู่ในไฟล์ทั้งหมด และช่องว่างในไฟล์ต้องไม่ล้างค่าเดิม
- ตรวจอ่านอย่างเดียวพบข้อมูลต้นทาง 36 คน จับคู่ชื่อรวมคำนำหน้ากับฐาน Docker หลักได้ครบ 36 คนแบบไม่ซ้ำ ฐานหลักมี 37 คน จึงยังไม่พบคนที่ต้องเพิ่ม
- ผู้ใช้ยืนยันคืนศูนย์นำหน้าที่หายจากการแปลง Excel จำนวน 8 ช่อง ใช้เลขประจำตัวจากไฟล์แทนค่าทดสอบเดิมของรายการที่ขัดกัน และแก้คำนำหน้าที่สะกดผิดเป็น “นางสาว” แล้ว ดำเนินการเฉพาะ QA พร้อมแก้ Markdown ส่วนตัวนอก Git ให้ตรง Excel
- ผู้ใช้เพิ่มขอบเขตให้ออกแบบการเก็บคำนำหน้า ชื่อ และนามสกุลแยกกัน รวมถึงฟอร์มเพิ่ม/แก้ไขพนักงาน และตรวจส่วนเชื่อมโยงก่อนดำเนินการ
- ผู้ใช้เลือก B: เลิกเก็บ employees.name ใช้ prefix/first_name/last_name และปรับผู้เรียกทั้งหมด คำนำหน้าว่างหรืออื่น ๆ ได้ ชื่อจำเป็น นามสกุลว่างได้ รองรับหลายคำ
- ผู้ใช้อนุมัติ [แบบแยกส่วนชื่อพนักงาน](superpowers/specs/2026-11-19-employee-name-parts-design.md) ใช้ [แผนดำเนินการ](superpowers/plans/2026-11-19-employee-name-parts.md) และบันทึก [ADR การเก็บชื่อแยกส่วน](adr/0005-employee-name-parts.md)
- สำรอง Docker หลักใหม่ที่ `data/backups/employee-names-qa-25691119-091708-420/lthai.dump` พร้อม SHA-256 และกู้เป็นฐาน `lthai_employee_names_qa` ก่อน migration/test ตรวจ current_database และจำนวน 37 คนแล้ว
- QA เลิกเก็บ employees.name ใช้สามช่องทั้งหมด ย้ายครบ 37 คนตาม mapping ส่วนตัว: 36 คนจากไฟล์และเก็บคนที่ 37 พร้อมคำนำหน้าว่าง เลขประจำตัวตามที่อนุมัติ รหัส/id/ข้อมูลอื่นและความเชื่อมโยงยังเดิม ตารางที่ไม่เกี่ยวข้อง 30 ตาราง fingerprints ตรง snapshot
- API/web/ตัวนำเข้า/legacy mapping/ตัวเลือกพนักงานและชื่อในงานปั๊ม-งานชุบปรับแล้ว ชื่อบัญชีผู้ใช้แยกตามเดิม API ปฏิเสธ payload name แบบเก่า ฐานเก่าที่ไม่มี reviewed mapping จะไม่เริ่ม migration อัตโนมัติ
- `npm run check`, `npm test` (ผ่าน 103 ข้าม 5 รายการเดิมที่ต้องใช้ Python), production build และ Python extraction regression 1 รายการผ่าน ผู้ตรวจอิสระไม่พบประเด็นสำคัญหลังแก้คำนำหน้าอื่น ๆ บังคับกรอกและ extractor ส่งสามช่อง
- ตรวจ Chrome QA: ป้ายชื่อครบ 37 คน เพิ่ม/แก้ไข/อ่านกลับ ชื่อหลายคำ นามสกุลว่าง คำนำหน้าอื่น ๆ ไม่ยอมรับว่าง สลับตัวเลือกไม่เก็บค่าเก่า ค้นหา บัญชีที่เชื่อมพนักงาน งานปั๊ม/งานชุบ และมือถือ 390px ผ่าน ไม่มี page error แก้ชื่อช่วยอ่านบนปุ่มตารางเป็น aria-label เพื่อไม่ให้ absolute span ทำหน้ามือถือล้น
- Node QA เดิมพอร์ต3133/4133 และฐานทดสอบถูกปิด/ลบหลังนำขึ้นหลักแล้ว ห้ามใช้ env QA เดิมโดยไม่สร้างฐานแยกและตรวจเป้าหมายใหม่

## เลขประจำตัวและเบอร์โทรในฟอร์มพนักงาน เปิดใช้บนชุดหลักแล้ว

- ผู้ใช้ตรวจรับและอนุมัติให้นำขึ้นเว็บจริงเมื่อ 18 พฤศจิกายน 2026 เปิดใช้งานบน lthai-docker พอร์ต3001 แล้ว ตาม [แบบฟอร์มพนักงาน](superpowers/specs/2026-11-18-employee-identifiers-design.md)
- เลขประกันสังคมและเลขประจำตัวประชาชนผู้เสียภาษีอากรเว้นว่างได้ เมื่อกรอกต้องเป็นตัวเลข0–9 ครบ13หลัก สูงสุด13หลัก เบอร์โทรเว้นว่างตามฟอร์มเดิม เมื่อกรอกต้องครบ10หลัก สูงสุด10หลัก ใช้ในทั้งเพิ่มและแก้ไข
- DigitField ใน apps/web/src/components/fields.tsx กรองตัวอักษรทั้งพิมพ์และวางข้อความ รองรับแทนที่ข้อความที่เลือก เก็บศูนย์นำหน้า เปิดแป้นตัวเลขมือถือ และเอาขีด เว้นวรรค วงเล็บออกจากเบอร์เดิมในฟอร์มแก้ไข API เดิมยังตรวจเลขประจำตัวและรองรับรูปแบบการเรียกเดิม
- TypeScript ชุดเว็บ22 ชุดAPI access10 บน schema ใน QA และ production build ผ่าน ตรวจ Chrome ทั้งค่าว่าง เลขสั้น พิมพ์เกิน วางข้อความ แก้ไขล้างค่า ศูนย์นำหน้าบันทึกอ่านกลับ และจอ390px ผ่าน
- สำรองฐานหลักใหม่ที่ data/backups/employee-fields-live-25691118-133804-216/lthai.dump พร้อม SHA-256 ก่อน build และอัปเดตเฉพาะเว็บ Docker เทียบข้อมูล public ทั้ง33ตารางก่อนและหลังตรงกัน
- ตรวจฟอร์มจากชุดเว็บจริงพอร์ต3001 ด้วย Chrome โดยส่ง API และการเขียนทดสอบไปยัง QA ผ่าน browser request routing ตรวจข้อมูลจริงของเว็บหลักด้วย health และ fingerprints แยก เว็บ/APIตอบHTTP200 และสามบริการ healthy
- เก็บสำรอง lthai_identifiers_qa พร้อม SHA-256 ในโฟลเดอร์สำรองก่อนอัปเดตข้างต้น แล้วปิดเว็บ Node QA พอร์ต3133 ลบ container lthai-identifiers-qa-api พอร์ต4133 และลบฐาน lthai_identifiers_qa แล้ว เหลือชุด lthai-docker ชุดเดียว
- ขั้นถัดไปใช้งานเว็บหลักพอร์ต3001 และติดตามข้อเสนอแนะ

## โหมดสว่าง โหมดมืด และสีปุ่ม เปิดใช้บนชุดหลักแล้ว

- ผู้ใช้ตรวจรับ QA และอนุมัติให้นำขึ้นชุดจริงเมื่อ 18 พฤศจิกายน 2026 เปิดใช้งานบนเว็บ Docker ที่ http://127.0.0.1:3001 แล้ว
- ใช้ [แบบโหมดการแสดงผล](superpowers/specs/2026-11-18-display-mode-design.md) และ [แบบประเภทและสีปุ่ม](superpowers/specs/2026-11-18-button-colors-design.md) เริ่ม Light จำโหมดในเบราว์เซอร์ พระอาทิตย์แสดง Light พระจันทร์แสดง Dark ปุ่มอยู่ขวาบนรวมหน้าเข้าสู่ระบบ รองรับมือถือ
- CSS กลางอยู่ใน apps/web/src/app/theme.css และ buttons.css โดย globals.css เชื่อมสี component เดิม ปุ่มหกกลุ่ม ได้แก่ เพิ่มสีฟ้า บันทึกสีเขียว แก้ไขและย้อนยอดสีอำพัน ลบสีแดง คำสั่งรองสีเทา และเมนู/แท็บที่เลือกพื้นฟ้าอ่อน ปุ่มยืนยัน POST ย้อนยอดใช้สีอำพันด้วย
- ตรวจ TypeScript ชุดเว็บ 22 รายการ production build และ Chrome QA ผ่าน ตรวจค่าเริ่มต้น การจำค่า ข้ามแท็บ คีย์บอร์ด dialog หกกลุ่มโมดูล จอ 390/320px และ storage ใช้งานไม่ได้
- สำรองฐานหลักใหม่ก่อนอัปเดตที่ data/backups/display-buttons-live-25691118-090148-703/lthai.dump พร้อม SHA-256 แล้ว build และเปลี่ยนเฉพาะเว็บ Docker ตรวจ fingerprints ข้อมูล public ทั้ง 33 ตารางก่อนและหลังตรงกัน บัญชี display-mode-qa ในฐานหลักมี 0 รายการ
- ตรวจเว็บ Docker ที่รันจริงด้วย Chrome ว่าเริ่ม Light สลับ Dark และจำค่าหลังรีเฟรช สี CSS ของปุ่มหกกลุ่มตรงแบบและจอมือถือไม่ล้น ไม่พบ page error เว็บและ /api/health ตอบ HTTP 200 ทั้งสามบริการ healthy
- เก็บสำรองฐาน QA ทั้งสองฐานพร้อม SHA-256 ในโฟลเดอร์สำรองข้างต้นก่อนปิดเว็บ Node QA พอร์ต 3133 และลบ container API QA พอร์ต 4133 ลบฐาน lthai_display_mode_qa และ lthai_buttons_qa แล้ว เหลือชุด lthai-docker ชุดเดียว
- ขั้นถัดไปใช้งานเว็บหลักพอร์ต 3001 และติดตามข้อเสนอแนะจากการใช้งานจริง

## ลำดับเมนูโรงงาน

- เรียงเมนูเป็น พนักงาน → ตำแหน่งงาน → บัญชีผู้ใช้ → บทบาทและสิทธิ์ → ประวัติการเปลี่ยนแปลง → หมวดหมู่ → สต็อก → งานปั๊ม → งานชุบเคลือบ → งานเตา → ตรวจสอบคุณภาพ(QC) แสดงตามสิทธิ์ของแต่ละบัญชี
- อัปเดตเว็บบน `lthai-docker` แล้ว ตรวจลำดับในชุดเว็บที่เปิดใช้งาน เว็บและ API health ตอบ HTTP 200 และชุดทดสอบเว็บผ่าน 22 รายการ

## ชื่อเมนูตรวจสอบคุณภาพ

- เปลี่ยนชื่อเมนูและหัวข้อหน้า QC เป็น **ตรวจสอบคุณภาพ(QC)** บน `lthai-docker` แล้ว ตรวจชื่อในชุดเว็บที่เปิดใช้งานและยืนยันว่าเว็บกับ API health ตอบ HTTP 200 ชุดทดสอบเว็บผ่าน 22 รายการ

## รหัสผ่านขั้นต่ำ 10 ตัวอักษร

- ใช้ขั้นต่ำ 10 ตัวอักษรทุกครั้งที่ตั้งรหัสผ่าน ได้แก่ ตั้งผู้ดูแลคนแรก เพิ่มบัญชี เปลี่ยนรหัสผ่านของตนเอง และตั้งรหัสผ่านใหม่ให้บัญชีเดิม
- ทดสอบ API บนฐานแยกว่าปฏิเสธ 9 ตัวอักษรและรับ 10 ตัวอักษรครบทั้งสี่กรณี `npm run check` และ `npm run build` ผ่าน `npm test` ผ่าน 89 รายการ ข้ามชุดนำเข้าชาร์ตสีที่ต้องใช้ Python 5 รายการ ลบฐานทดสอบแล้ว
- สำรองฐานหลักไว้ที่ `data/backups/password-live-25691117-110028-497/` และตรวจ SHA-256 ก่อนอัปเดตเว็บและ API ของ `lthai-docker` เว็บและ API health ตอบ HTTP 200 ตรวจข้อความบนเว็บว่าใช้ขั้นต่ำ 10 ตัวอักษร และทดสอบตัวตรวจรหัสผ่านใน API ที่รันจริงว่าปฏิเสธ 9 และรับ 10 ตัวอักษร ข้อมูลบัญชีเดิมทั้ง 2 บัญชีตรงกับก่อนอัปเดต

## แยกเมนูงานชุบเคลือบ งานเตา และ QC

- ผู้ใช้ยืนยันแยกสามเมนูหลักและหน้าจอสำหรับพัฒนาต่อ ใช้สิทธิ์และ API เดิม งานชุบแสดงเฉพาะใบเบิกสำหรับชุบ งานเตาแสดงใบเบิกบรีสรอยืนยันและมีปุ่ม **ไปคัด QC** สำหรับรอบที่เผาเสร็จแล้วยังคัดไม่ครบ หน้า QC มีคิวรอคัด ฟอร์มลงผล ยอดพร้อมส่ง และทางไปสินค้าสำเร็จ
- กู้ฐาน QA จาก `data/backups/docker-25691117-091945-144/` ตรวจ Chrome ตั้งแต่ยืนยันใบเบิกบรีสในงานเตาถึงลงผลจากลิงก์ของรอบเผา ได้พร้อมส่ง 45 แผ่น และส่วนเกิน 5 แผ่นไปหน้าสต็อก `npm run check` และ Docker web build ผ่าน `npm test` ผ่าน 88 รายการ ข้ามชุดนำเข้าชาร์ตสีที่ต้องใช้ Python 5 รายการ
- สำรองฐานหลักที่ `data/backups/docker-25691117-092436-552/` และตรวจ SHA-256 ก่อนอัปเดตเว็บของ `lthai-docker` เว็บและ API health ตอบ HTTP 200 แฮชข้อมูลใบเบิก ชุดชุบ รอบเผา รายการลงเตา QC ยอดพร้อมส่ง และรับเข้าสต็อกตรงกันครบเจ็ดตารางและวิว ลบฐาน QA และปิดพอร์ตทดสอบแล้ว

## เมนูสต็อกแยกเปิดใช้บนชุดหลัก

- ผู้ใช้ยืนยันเมนูหลัก **สต็อก** มีแท็บ **ดินปั๊มและเบิก** กับ **สินค้าสำเร็จ** แท็บแรกย้ายยอดดินปั๊มและใบเบิกมาไว้ด้วยกัน แท็บหลังรวมรายการรอรับจาก QC ยอดรับสุทธิ และประวัติรับเข้าและย้อนรับ งานชุบ เตา และ QC ยังแสดง **ยอดพร้อมส่ง** และ **สต็อกงานรอเผา** พร้อมปุ่มไปที่สินค้าสำเร็จสำหรับผลคัดที่มีส่วนเกินพร้อมรับเข้า
- ใช้ API และสิทธิ์เดิม แสดงแท็บดินปั๊มตามสิทธิ์ดูงานปั๊ม และแท็บสินค้าสำเร็จตามสิทธิ์ดูงานชุบ เตา และ QC เพิ่มคำศัพท์สต็อกดินปั๊มและยอดพร้อมส่งใน [GLOSSARY.md](../GLOSSARY.md)
- ซ้อมบนฐานแยกจาก `data/backups/docker-25691117-084502-506/` ตรวจ Chrome ว่าเปิดฟอร์มยอดตั้งต้นได้ ดูยอดพร้อมส่งแยกได้ และย้อนรับ → เปิดสินค้าสำเร็จจาก QC → รับกลับจากหน้าใหม่ได้ `npm run check` และ Docker web build ผ่าน `npm test` ผ่าน 87 รายการ ข้ามชุดนำเข้าชาร์ตสี 5 รายการที่ต้องใช้ Python
- สำรองฐานหลักที่ `data/backups/docker-25691117-085024-401/` และตรวจ SHA-256 ก่อนอัปเดตเฉพาะเว็บใน `lthai-docker` แฮชของสต็อก ใบเบิก QC ยอดพร้อมส่งและการรับเข้าตรงกันครบเจ็ดตารางและวิว เว็บและ API health ตอบ HTTP 200 ลบฐาน QA และปิดพอร์ตทดสอบแล้ว

## ลบผลคัดเดิมจากงานปั๊ม

- ผู้ใช้ยืนยันให้เอาปุ่ม **ประวัติผลคัดเดิม** ออกและลบรายการเก่าจากฐานหลัก โค้ดเลิกเปิดให้อ่านหรือเขียนผ่าน API เดิม ให้ลงผลคัดใหม่ใน **งานชุบ เตา และ QC**
- สำรองและซ้อมลบบนฐานแยกจาก `data/backups/docker-25691117-082521-788/` ตรวจ Chrome แล้วว่าปุ่มหายและผลคัด QC ยังเปิดได้ `npm run check` และการ build อิมเมจ Docker ผ่าน `npm test` ผ่าน 86 รายการ ข้ามชุดนำเข้าชาร์ตสีที่ต้องใช้ Python 5 รายการ
- สำรองฐานหลักที่ `data/backups/docker-25691117-082721-028/` และตรวจ SHA-256 ก่อนอัปเดตเว็บและ API แล้วลบงานเผาเดิม 1 รายการและผลคัดเดิม 1 รายการในฐาน `lthai` ตรวจแล้วว่าเหลือ 0 แถวครบสามตารางเดิม ข้อมูลที่ตรวจ 11 ตารางและวิวตรงกันก่อนและหลังลบ รวมถึง QC ใบเบิก ยอดพร้อมส่งและสต็อก เว็บและ API health ตอบ HTTP 200 ลบฐาน QA และปิดพอร์ตทดสอบแล้ว

## ลงผลคัดหลังเผาผ่าน QC

- ผู้ใช้ยืนยันถอดแท็บ **ผลคัด** จากงานปั๊ม ให้บันทึกผลคัดใหม่ใน **งานชุบ เตา และ QC** และเก็บข้อมูลเดิมให้เปิดดูได้จากปุ่ม **ประวัติผลคัดเดิม** ที่งานปั๊ม
- หน้าเว็บโหลดประวัติเมื่อเปิดดู API งานเผาและผลคัดเดิมยังอ่านได้ตามสิทธิ์ดูงานปั๊ม และปฏิเสธการเพิ่มหรือแก้ด้วย HTTP 410 เก็บผลคัดย้อนหลังและทุกฉบับแก้ไขไว้ในฐานเดิม
- ซ้อมบนฐานแยกจาก `data/backups/docker-25691117-081149-049/` ตรวจ Chrome ว่างานปั๊มเหลือสามแท็บ เปิดประวัติแบบอ่านอย่างเดียวได้ และผลคัด QC ยังเปิดได้ `npm run check` และการ build อิมเมจ Docker ผ่าน `npm test` ผ่าน 86 รายการ ข้าม 5 รายการนำเข้าชาร์ตสีที่ต้องใช้ Python
- อัปเดตเว็บและ API ของ `lthai-docker` หลังสำรองฐานหลักที่ `data/backups/docker-25691117-081631-491/` และตรวจ SHA-256 เว็บและ API health ตอบ HTTP 200 แฮชของข้อมูลก่อนและหลังตรงกันทั้งแปดตารางที่ตรวจ ครอบคลุมผลคัดเดิม ใบเบิก ใบสั่ง QC การจัดสรร และยอดรับเข้าสินค้าสำเร็จ ลบฐาน QA และปิดพอร์ตทดสอบแล้ว

## ใช้งานบนเครื่องที่ทำงาน

- ผู้ใช้ยืนยันเลิกส่งงานข้ามเครื่อง ถอดคำสั่งส่ง–รับออกจาก `package.json` พร้อมสคริปต์ ชุดทดสอบ และคู่มือเฉพาะการสลับเครื่อง เก็บชุดส่งงานเดิมใน OneDrive
- เปิดเว็บที่ `http://127.0.0.1:3001` และสำรองฐานหลัก `lthai` ตาม [คู่มือ Docker](docker.md#docker-backup) ผลซ้อมกู้ชุดใหม่และชุดสำรองเดิมผ่านการตรวจ SHA-256 และกู้สำเร็จลงฐานแยก ชุดใหม่อยู่ที่ `data/backups/docker-25691116-142248-091/`
- `npm run check` และ `npm run build` ผ่าน `npm test` บนฐานแยกผ่าน 87 รายการ ข้าม 5 รายการนำเข้าชาร์ตสีที่ต้องใช้ Python ลบฐานทดสอบแล้ว เว็บและ API health ตอบ HTTP 200

## เมนูหมวดหมู่เปิดใช้บนชุดหลัก

- ผู้ใช้ยืนยันให้ย้าย **ทะเบียนกระเบื้อง**, **ชาร์ตสี** และ **ช่วงอุณหภูมิ** มาเป็นแท็บของเมนูหลัก **หมวดหมู่** ใช้สิทธิ์รายหน้าเดิม รายละเอียดอยู่ใน [บันทึกความต้องการ](discovery.md#เมนูหมวดหมู่)
- เปลี่ยนส่วนเว็บใน `apps/web` ใช้ API เดิมของแต่ละหน้า เปิดใช้งานพร้อมงานชุบเคลือบ งานเตา และ QC บน `http://127.0.0.1:3001`
- `npm run check` และชุดทดสอบเว็บ 20 รายการผ่าน สร้างอิมเมจเว็บ Docker และทดสอบ Chrome ที่หน้าจอเดสก์ท็อปและกว้าง 390 พิกเซล ตรวจบัญชีผู้ดูแล บัญชีดูเฉพาะชาร์ตสี บัญชีดูเฉพาะช่วงอุณหภูมิ และบัญชีที่ไม่มีสิทธิ์เปิดหมวดหมู่

## งานชุบเคลือบ งานเตา และ QC เปิดใช้บนชุดหลัก

- ผู้ใช้ยืนยันขอบเขตใน [แบบงานชุบเคลือบและงานเตา](superpowers/specs/2026-11-16-glazing-kiln-design.md) แล้ว คำตอบระหว่างเก็บความต้องการอยู่ใน [บันทึกความต้องการ](discovery.md#งานชุบเคลือบและงานเตา-ข้อสรุปรอบแรก-2026-11-16) และคำศัพท์อยู่ใน [GLOSSARY.md](../GLOSSARY.md)
- เส้นทางงานคือ ออเดอร์ → ปั๊มพร้อมเผื่อ 5–20% → ชุบ → เข้าเตาตามช่วงอุณหภูมิของดินและสี → คัด QC → เตรียมส่งออเดอร์ ส่วนเกินที่ผ่านคัดเข้าสต็อกสินค้าสำเร็จเมื่อผู้มีสิทธิ์ตรวจและยืนยัน
- ใบต้นทางย้ายดินปั๊มข้ามใบได้เฉพาะส่วนเกินจากเป้าปั๊มรวมเผื่อ ใบสั่งและใบเบิกเก่าที่ค้างทำต่อได้หลังตรวจยอดและเติมข้อมูลที่ขาด
- พัฒนาตาม [แผนงาน](superpowers/plans/2026-11-16-glazing-kiln.md) เพิ่ม API ใน `apps/api/src/finishing/` หน้าจอใน `apps/web/src/components/finishing/` และเชื่อมใบสั่งกับการเบิกในโมดูลปั๊ม ใช้ผลคัดเดิมเป็นประวัติและใช้รายการใหม่คำนวณยอดพร้อมส่งกับสต็อกสินค้าสำเร็จ
- งานเก่าเริ่มใช้ได้เมื่อเติมข้อมูลใบสั่งและยืนยันเฉพาะยอดค้างของแต่ละใบเบิก แหล่งสต็อกเก่าที่ไม่มีชนิดดินบันทึกแยกใช้ชนิดดินจากทะเบียน ณ เวลาที่รัน migration ให้ตรวจดินและยอดจริงก่อนยืนยันงานค้าง
- รอบทดสอบกู้ฐานแยก `lthai_glazing_qa_20261116` จาก `data/backups/glazing-25691116-113632/lthai.dump` หลังเทียบ SHA-256 แล้ว และทดสอบผ่านเว็บ QA ที่พอร์ต 3129
- ตรวจด้วย `npm run check`, `git diff --check` และ `npm test` เปิด ชุดทดสอบส่งงานข้ามเครื่องเดิม ผ่าน 97 รายการ ข้าม 5 รายการนำเข้าชาร์ตสีที่ต้องใช้ Python ทดสอบ API ครอบคลุมบรีสและใบค้าง การย้ายยอดข้ามใบ การส่งซ้ำ การแบ่งลงเตา ผลคัดรวม และการย้อนยอดปลายทาง ทดสอบ Chrome บนเดสก์ท็อปและ 390 พิกเซล ได้พร้อมส่ง 1,000 แผ่นและรับส่วนเกิน 50 แผ่น
- ผู้ใช้ตรวจรับและยืนยันให้ล้างทะเบียนกระเบื้อง ช่วงอุณหภูมิ งานปั๊ม งานชุบ งานเตา QC และยอดสินค้าสำเร็จในฐานหลัก ซ้อมกู้และล้างในฐานแยกก่อน จากนั้นสำรองฐานหลักอีกครั้งที่ `data/backups/finishing-cutover-25691116-135346/lthai.dump` ตรวจ SHA-256 ลงอิมเมจเว็บและ API พร้อม migration และล้างเฉพาะ 24 ตารางตามขอบเขตที่อนุมัติ โดยใช้ฐาน `lthai` เดิม
- ตรวจตารางตามขอบเขตว่าเหลือ 0 แถวครบ 24 ตาราง เทียบลายนิ้วมือก่อนและหลังของข้อมูลพนักงาน 37 คน บัญชี 2 บัญชี บทบาทอื่น ชาร์ตสี 90 รายการ ภาพชาร์ตสี 2 ภาพ และประวัติส่วนกลาง ผลตรงกัน บทบาทผู้ดูแลระบบได้รับสิทธิ์งานผลิตเพิ่มตาม migration API ชี้ฐาน `lthai` เว็บและ health ตอบ HTTP 200
- เก็บสำรองฐาน QA ที่ `data/backups/finishing-live-25691116-135151/lthai-qa.dump` พร้อม SHA-256 ถอดคอนเทนเนอร์และฐาน QA รวมถึงฐานซ้อมกู้แล้ว เหลือชุด `lthai-docker` และพอร์ต QA 3129 ปิด

## ปุ่มลบใบสั่งผลิต เปิดใช้บนชุดหลักแล้ว

- วันที่ 13 พฤศจิกายน 2026 เพิ่มปุ่มลบสำหรับใบที่ยังไม่มีรายการปั๊มหรือรายการเบิกอ้างถึง ใช้สิทธิ์จัดการงานปั๊มเดิม เก็บประวัติการลบ และตรวจการอ้างอิงซ้ำตอนยืนยัน ตาม [แบบที่ยืนยัน](superpowers/specs/2026-11-13-pressing-order-delete-design.md)
- ทดสอบบนฐานแยก `lthai_order_delete_qa_20261113` ที่กู้จากไฟล์ `data/backups/order-delete-25691113-142740/lthai.dump` ชุดสำรองมีใบสั่งผลิต 2 ใบ และเก็บไฟล์สำรองนอก Git
- ตรวจชื่อฐานก่อนทดสอบ ชุด API ผ่าน 51 รายการและข้าม 5 รายการของชุดนำเข้าชาร์ตสีที่ต้องใช้ Python เว็บผ่าน 18 รายการและ `npm run check` ผ่าน ตรวจ Chrome ที่ความกว้าง 390 พิกเซลแล้วว่ายกเลิกได้ ยืนยันลบได้ และโหลดข้อมูลใหม่เมื่ออีกหน้าจอบันทึกยอดหรือลบใบเดียวกันก่อน
- ผู้ใช้ตรวจรับและอนุมัติให้อัปเดตโดยไม่ย้ายข้อมูล QA สำรองฐานหลักก่อนอัปเดตที่ `data/backups/order-delete-live-20261113-143810/lthai.dump` พร้อม `SHA256SUMS.txt` แล้วอัปเดตอิมเมจเว็บและ API ของ `lthai-docker` บนฐานเดิม
- เว็บและ API health ตอบ `200` ตรวจว่าชุดเว็บมีปุ่มลบและ API มีเส้นทางลบ ยืนยันว่า API ชี้ `pg/lthai` ค่าแฮชของข้อมูลใบสั่งผลิต รายการปั๊ม รายการเบิก แหล่งสต็อก พนักงาน บัญชี และชาร์ตสีตรงกับก่อนอัปเดต ถอดฐาน QA แล้ว และพอร์ตทดสอบ 3127 กับ 4127 ปิดแล้ว

## ชุดใช้งานหลักหลังรวมงานปั๊มกับชาร์ตสี

- แยกเมนู **ใบสั่งผลิต** และ **ทะเบียนประเภทกระเบื้อง** ในงานปั๊ม โดยเปิดใบสั่งผลิตเป็นหน้าแรก ทั้งสองหน้าใช้สิทธิ์จัดการร่วมกัน ทดสอบการสลับหน้าและเปิดฟอร์มบนฐาน QA แล้ว และอัปเดตเว็บ Docker บนเครื่องนี้ สำรองฐานก่อนอัปเดตไว้ใน `data/backups/pressing-menu-live-25691113-132514`

- เครื่องนี้ใช้ `lthai-docker` ชุดเดียว เว็บ `http://127.0.0.1:3001` และ PostgreSQL ฐาน `lthai` ที่ `127.0.0.1:5434` ใช้ volume เดิม เปิด `web`, `api` และ `pg` ผ่าน `compose.docker.yaml`
- เก็บพนักงานเดิม 37 คนและบัญชีเดิม 2 บัญชี นำเข้าเฉพาะทะเบียนประเภทกระเบื้องจากชุดทดสอบ 3 รายการ และชาร์ตสี 90 รายการพร้อมหมายเหตุ 3 รายการและบันทึกการนำเข้าจาก Excel ฐานหลักยังไม่มีใบสั่งผลิต ยอดปั๊ม ยอดตั้งต้น หรือภาพชาร์ตสีจากการทดสอบ ดู [เหตุผลที่ใช้ฐานหลักเดียว](adr/0004-single-factory-docker-database.md)
- ซ้อมกู้คืนและรวมข้อมูลในฐานแยก จากนั้นเทียบข้อมูลพนักงาน บัญชี ชาร์ตสี และทะเบียนประเภทกระเบื้องในฐานหลักกับต้นทางแล้วตรงกัน `npm run check` ผ่าน และ `npm test` รวม ชุดทดสอบส่งงานข้ามเครื่องเดิม ผ่าน 97 รายการ ไม่มีข้าม Docker build ผ่าน เว็บและ API health ตอบ `200` ส่วน API งานปั๊มและชาร์ตสีปฏิเสธคำขอที่ยังไม่เข้าสู่ระบบ
- ถอด container ทดสอบ 8 ตัวหลังตรวจชุดหลักและกู้ไฟล์สำรองชุดทดสอบกลับเพื่อตรวจว่ามีภาพและประวัติงานปั๊มครบ ไฟล์สำรองก่อนและหลังรวม พร้อมไฟล์จากชุดทดสอบและ SHA-256 อยู่ใน `data/backups/consolidation-*` นอก Git
- โค้ดรวมอยู่บน `main` ของเครื่องนี้และยังไม่ได้ส่งไปอีกเครื่อง ก่อนลงยอดปั๊มจริงให้หน้างานตรวจทะเบียน 3 รายการและยอดตั้งต้นตาม [คู่มือเปิดใช้งานและลงยอดตั้งต้น](pressing-startup.md)

## เป้าหมาย

LThai คือระบบ ERP ภาษาไทยสำหรับโรงงานกระเบื้อง เพิ่มโมดูลตามงานจริงของแต่ละแผนกโดยใช้ข้อมูลหลักร่วมกันและเชื่อมโยงงานตาม [กรอบ ERP](erp.md) ปัจจุบันมีส่วนทะเบียน พนักงาน/สิทธิ์ และกระบวนการผลิตต่อเนื่องตามสถานะด้านบน ใช้ Next.js/React/Tailwind, Express/TypeScript และ PostgreSQL; พัฒนาต่อบน `main` ตามข้อตกลงปัจจุบัน

## ประวัติพัฒนาและทดสอบชาร์ตสีรุ่นแรก

สาขา `codex/color-chart` พัฒนาชาร์ตสีตาม [แบบที่ยืนยัน](superpowers/specs/2026-11-12-color-chart-design.md) และ [แผนพัฒนา](superpowers/plans/2026-11-12-color-chart.md) โค้ดล่าสุดของฟีเจอร์คือ `1182189` เพิ่มเมนูค้นชื่อไทยและอังกฤษ ให้สิทธิ์ดูหรือจัดการผ่านบทบาทเดิม และเก็บภาพตัวอย่างหนึ่งภาพต่อรายการใน PostgreSQL เพื่อให้กู้คืนพร้อมทะเบียนได้

- งานนำเข้าอยู่ใน `scripts/extract-color-chart.py` และ `apps/api/src/color-chart/` หน้าเว็บอยู่ใน `apps/web/src/components/color-chart/` คำสั่งตรวจและนำเข้าอ่าน Excel ซ้ำด้วย `openpyxl==3.1.5` และเทียบกับ JSON โดยตรง รุ่น `d7eecef` ตรวจ Excel จริงด้วย `--preview` ขณะชี้การเชื่อมต่อไปที่ปลายทางที่เข้าไม่ถึง ปฏิเสธ JSON ที่ถูกแก้ นำเข้า 90 ชื่อและ 3 หมายเหตุในฐานทดสอบแยก และข้ามเมื่อรันซ้ำด้วยชุดเดิม
- ตรวจเบราว์เซอร์เดสก์ท็อปและจอกว้าง 390 พิกเซลบน `3afbd6c` ที่ `http://127.0.0.1:3102` ใช้ Docker PostgreSQL พอร์ต `5551` ฐาน `lthai_color_chart_web_qa` เทียบชื่อ ลำดับ และหมายเหตุครบ 90 รายการ ลองค้นไทยและอังกฤษ เพิ่มและแก้ชื่อ อัปโหลด เปลี่ยน ปฏิเสธไฟล์ผิด และลบเฉพาะภาพ บัญชีผู้ดูเปิดภาพได้ บัญชีไม่มีสิทธิ์ชาร์ตสีไม่เห็นเมนู เมนูงานปั๊มและพนักงานเดิมยังเปิดได้
- บน `6f1bc83` รัน `npm run check` และ `npm run build` ผ่าน สร้างอิมเมจ Docker API และเว็บแล้วผ่าน healthcheck รัน `npm test` ด้วย `LTHAI_COLOR_CHART_PYTHON` และชุดทดสอบส่งงานข้ามเครื่องเดิม บน Docker แยก ผ่าน 97 รายการ (legacy 13, API 54, เว็บ 18, ส่งงานข้ามเครื่อง 12) ไม่มีล้มหรือข้าม การแก้หน้าจอหลังลบพร้อมกันใน `1182189` ผ่าน `npm run check` และชุดเว็บ 18 รายการ
- ตรวจเว็บ Docker `1182189` คู่กับ API `6f1bc83` ผ่าน healthcheck และจำลองคำขอที่ล้มในเบราว์เซอร์ โหลดภาพย่อและภาพเต็มซ้ำได้ การลองโหลดทะเบียนใหม่หลังบันทึกชื่อหรือสร้างรายการไม่ส่งคำขอเขียนซ้ำ เมื่อรายการที่เปิดอยู่ถูกลบจากอีกหน้าจอ การโหลดใหม่ปิดรายละเอียดรายการนั้นและยังเพิ่มรายการต่อได้
- ซ้อม `pg_dump` และ `pg_restore` จากฐาน QA ไปยังฐาน `lthai_color_chart_restore_*` แยกใน Docker ตรวจ 91 รายการ (ชื่อจาก Excel 90 และรายการสังเคราะห์ 1) พร้อมภาพสังเคราะห์หนึ่งภาพ ค่าแฮชของแถวใน `public` วิวงานปั๊ม และ sequence ตรงกัน เรียกภาพ WebP จาก API ด้วยบัญชีที่มีสิทธิ์หลังคืนฐานแล้วได้ SHA-256 ตรงกับภาพเดิม
- ตรวจปุ่มยกเลิกและยืนยันลบรายการสังเคราะห์บนมือถือ หลังลบตรวจฐาน QA เหลือ 90 รายการตรงกับ Excel หมายเหตุ 3 รายการ และภาพ 0 รูป เปิดเว็บทดสอบไว้ที่ `http://127.0.0.1:3102`
- วิธีเตรียมและตรวจชุด Excel สำหรับการนำเข้าอยู่ใน [คู่มือเปิดใช้งานชาร์ตสี](color-chart-startup.md) สถานะการเปิดใช้งานเครื่องนี้อยู่ด้านบน

## งานปั๊มรุ่นแรก

- พัฒนาตามแบบที่ยืนยันจาก Excel และคำตอบใน `docs/discovery.md` แล้ว การตรวจรับใช้ข้อมูลสังเคราะห์ใน Docker แยกจากฐานใช้งาน
- ตกลงรุ่นแรกเป็นยอดปั๊ม ของเสีย และสต็อก ค่าแรงเหมาและต้นทุนดินทำภายหลัง
- ระบุประเภทกระเบื้องด้วยขนาดและประเภทดิน แดง ขาว จ้อ หรือสี เพิ่มชื่อเรียกได้
- จำนวนแผ่นคำนวณจากจำนวนไม้เต็ม × แผ่นต่อไม้ของประเภทกระเบื้อง + แผ่นเศษ แยกวันที่ปั๊มกับวันที่พบของเสีย
- ทะเบียนประเภทกระเบื้องเพิ่ม ลบ แก้ไขได้ แต่ละประเภทใช้ไม้เฉพาะและระบุจำนวนวันพัก บรีสปั๊ม รอเซ็ตตัว แล้วเข้าเตาโดยข้ามงานสี
- รับเข้าสต็อกเมื่อบันทึกยอดปั๊ม แสดงกำหนดพัก และลดสต็อกเมื่อยืนยันเบิก เก็บยอดปั๊มเกินตามจริงและให้ผู้รับผิดชอบตัดสินใจเรื่องส่วนเกิน
- ใบสั่งผลิตใช้ได้ทั้งตามออเดอร์ลูกค้าและปั๊มเก็บสต็อก หนึ่งใบรวมยอดได้หลายรายการตามผู้ปั๊มจริง ส่วนสีชุบหรือสีเคลือบระบุในขั้นตอนถัดไป
- ตัดยอดของเสียเมื่อคัดหลังเผาครบและส่งยอด ใช้ผลคัดตามงานเผาเป็นแนวทางเริ่มต้น ระบุผู้ปั๊มเมื่อมีข้อมูลตามกลับได้
- เริ่มด้วยประเภทกระเบื้อง แผ่นต่อไม้ และยอดคงเหลือที่หน้างานยืนยัน ประวัติผลิตย้อนหลังรอข้อมูลเพิ่ม
- ผู้ใช้ยืนยันแบบ `docs/superpowers/specs/2026-11-11-pressing-design.md` แล้ว เหตุผลที่เลือกอยู่ที่ `docs/adr/0002-pressing-traceability.md`
- แผนพัฒนาและวิธีตรวจรับอยู่ที่ `docs/superpowers/plans/2026-11-11-pressing.md` โค้ดอยู่ใน `apps/api/src/pressing/` และ `apps/web/src/components/pressing/` เชื่อมกับสิทธิ์และเมนูเดิม
- รัน `npm test` เปิด ชุดทดสอบส่งงานข้ามเครื่องเดิม บนฐานทดสอบแยก ผ่าน 76 รายการ ไม่มีข้าม `npm run check` และ build ผ่าน ตรวจการสร้างประเภทและใบสั่งบนเดสก์ท็อป ลงยอดและเบิกบนจอมือถือ ตรวจสิทธิ์บัญชีดูอย่างเดียว และกู้คืนข้อมูลสังเคราะห์แล้วเทียบตาราง วิวงานปั๊ม และ sequence ตรงกัน
- ตรวจกรณีเน็ตหลุดด้วย Chromium ว่าการปฏิเสธปิดหน้าต่างยังเก็บคำขอเดิม และการกดลองส่งอีกครั้งใช้ข้อมูลและรหัสเดิม
- ตรวจยอดจริงตาม [คู่มือเปิดใช้งานและลงยอดตั้งต้น](pressing-startup.md) ยอดที่ยังจับคู่ประเภทไม่ได้หรือยังผูกออเดอร์ให้พักไว้ก่อน ยอดตั้งต้นที่รับได้จะเข้าสต็อกทั่วไป
