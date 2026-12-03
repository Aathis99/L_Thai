# ออกแบบการจำลองฐานข้อมูลปริมาณ 1 ปี, การทดสอบประสิทธิภาพ และแผน Server-side Pagination

วันที่: 3 ธันวาคม 2026  
สาขาพัฒนา: `new_feature`  
สถานะ: **ออกแบบและยืนยันข้อยุติครบ (Q1–Q13)** — พร้อมเริ่มเฟส 1 (สร้างชุดจำลองและวัดผล Baseline)  
อ้างอิง: [ADR 0015](../../adr/0015-one-year-benchmark-pagination-and-read-path-isolation.md), [GLOSSARY.md](../../../GLOSSARY.md), [docs/erp.md](../../erp.md), [AGENTS.md](../../../AGENTS.md)

---

## 1. เป้าหมายและขอบเขตการทำงาน (2 เฟส)

ตอบคำถามเชิงหลักฐานว่า **"เมื่อโรงงานใช้งาน LThai สะสมครบ 1 ปี (และขยายเผื่อ 3 ปี) ระบบจะยังรองรับได้ไหม ใช้งานช้าตรงไหน และต้องปรับแก้อะไรบ้าง"** โดยแบ่งเป็น 2 เฟสชัดเจน:

- **เฟส 1 — ชุดจำลอง 1 ปี & วัดผล Baseline (Before):**
  1. สร้างชุดเครื่องมือจำลองและวัดผลแบบรันซ้ำได้ใน `scripts/benchmark/` พร้อม Safety Guard ห้ามแตะฐานหลัก `lthai`
  2. กู้คืนสำรองฐาน `lthai` จริงลงชุด Docker QA แยก (`lthai-bench-qa`, จำกัดทรัพยากร **4 vCPU / 4 GB RAM รวมทั้งชุด**)
  3. จำลองข้อมูลครบ 6 ขั้นตอนตลอด 365 วัน (`--scale 1`) และขยาย 3 ปี (`--scale 3`) พร้อมรูป WebP และตารางประวัติ
  4. รันวัดผลครบ **3 มิติ** (DB/SQL + API Concurrency 1/10/25 คน + หน้าเว็บจริงบนเบราว์เซอร์) และออก **Benchmark Report (Before)** ระบุคอขวดเรียงตามความรุนแรงก่อนแก้โค้ด
- **เฟส 2 — ปรับปรุงระดับที่ 1 (Pagination 15 จุด + Indexes + Read-Path) & วัดเทียบ After:**
  1. ทำ Server-side Pagination ครบ 15 จุดตามตารางคำนวณจำนวนแถวต่อหน้า (`15 / 20 / 25 / 50`) ด้วยคอมโพเนนต์ `<Pagination>` กลาง
  2. เพิ่ม DB Indexes ในคอลัมน์วันที่และ Foreign Key ที่ขาด
  3. ปรับ Read-Path และ Lock ระดับที่ 1 (แยก `GET /api/kiln/state` ออกจาก Global Advisory Lock, ย้าย `kiln_workflow_events` diff ออกเป็น endpoint แบ่งหน้า, จูน `pg.Pool`)
  4. รันชุดจำลองเดิมวัดซ้ำเปรียบเทียบ **Before vs After** หากจุดใดยังไม่ผ่าน SLA จึงค่อยประเมิน **ระดับที่ 2** (เช่น Normalize `kiln_workflow_state` หรือปรับการจัดเก็บ event แบบ $O(N^2)$) จากตัวเลขจริง

---

## 2. เกณฑ์ตัดสินความเร็ว (Target SLA — p95)

| ประเภทการใช้งาน | เกณฑ์ผ่านฝั่ง API (p95) | เกณฑ์ผ่านหน้าเว็บใช้งานได้ (p95) | ตัวอย่างหน้าจอ/คำสั่ง |
|---|---|---|---|
| **งานบันทึกประจำวัน (Daily Ops)** | **≤ 300 ms** | **≤ 1.0 วินาที** | โหลดหน้า/สลับแท็บ/บันทึก: งานปั๊ม, ชุบเคลือบ, เตาเผา, QC, สต็อก, วัตถุดิบดิน |
| **ค้นหา/ประวัติ & ภาพรวมรายเดือน** | **≤ 1,000 ms** | **≤ 2.0 วินาที** | ประวัติย้อนหลังทุกโมดูล, ค้นหาสต็อก/ใบสั่งผลิต, `ภาพรวมผู้บริหาร` ช่วง 1 เดือน |
| **รายงานทั้งปี & ส่งออก CSV** | **≤ 2,000 ms** | **≤ 3.0 วินาที** | `ภาพรวมผู้บริหาร` ช่วง **1 ปีเต็ม** (ทั้ง cache miss `?refresh=1` และ hit), ส่งออก Excel (CSV) |

---

## 3. ปริมาณข้อมูลจำลอง 1 ปี (Factory Scale Profile — Q2)

อ้างอิงการทำงานของโรงงานจริง (~300 วันทำงาน/ปี, เตาเผาที่เปิดใช้งาน 6 เตา, เวลาไทย 24 ชม. `+07:00`, ใช้ข้อมูลหลักจริงจากฐานสำรอง `lthai` เช่น พนักงาน 37 คน, ชาร์ตสี 90 สีพร้อมรูป, ทะเบียนสินค้า, เตา 1–8):

| โมดูล / ตารางหลัก | ปริมาณฐาน `1×` (1 ปี) | ปริมาณขยาย `3×` (3 ปี / งานชุก) | รายละเอียดความสมจริง |
|---|---:|---:|---|
| **วัตถุดิบดิน** (`raw_clay_documents`, `raw_clay_images`, `raw_clay_revisions`) | รับเข้า ~200, เบิกเข้าโม่ ~750, ปรับยอด ~24 (รวม ~974 เอกสาร) + รูปใบชั่ง WebP ~300 รูป | ~2,922 เอกสาร + ~900 รูป | กระจาย 4 ประเภทดิน (`แดง/ขาว/ศิลาแลง/สี`) หลายผู้ขาย, ยอดคงเหลือไม่ติดลบ |
| **ใบสั่งผลิต** (`pressing_orders`) | ~1,200 ใบ (~100 ใบ/เดือน) | ~3,600 ใบ | ผสม `OD` (~70%), `OS` (~20%), `ODP`/`OSP` (~10%), มีสินค้าติดตาข่าย ~15% และเผื่อเสีย 5–15% |
| **งานปั๊ม & เบิกดินปั๊ม** (`pressing_entries`, `pressing_stock_sources`, `pressing_issues`, `pressing_issue_lines`, `pressing_entry_adjustments`) | ปั๊ม ~10,000 แถว (~33/วัน), เบิก ~6,000 แถว (~20/วัน), ปรับยอด ~300 แถว | ปั๊ม ~30,000, เบิก ~18,000 | แปลงไม้/แผ่นเศษ/ตร.ม. ตรงตามทะเบียน `pressing_types`, มีทั้งทางชุบและบรีส |
| **ชุดงานชุบเคลือบ** (`glazing_batches`, `glazing_batch_workers`) | ~6,000 ชุด (~20/วัน), พนักงานร่วมชุด ~12,000 แถว | ~18,000 ชุด | หักเสียปั๊ม/เสียชุบสมจริง (2–8%), ส่งต่องานรอเผา |
| **งานเตาเผา** (`kiln_workflow_state`, `kiln_workflow_debits`, `kiln_round_images`, `kiln_workflow_events`) | ~1,500 รอบเผา (~5/วัน), รูปหลังเผา WebP ~2,000 รูป (~150–300 KB/รูป ≈ 400–600 MB) | ~4,500 รอบ, ~6,000 รูป | 6 เตาหลัก 2 ราง/เตา, เก็บทั้งรอบปิดแล้ว (~98%) และรอบกำลังเผา/แผน 7 วัน (~2%) |
| **ตรวจสอบคุณภาพ QC & ซ่อม/ติดตาข่าย** (`qcDocuments` ใน `kiln_workflow_state`, `kiln_workflow_allocations`, `tile_mesh_entries`) | ~2,500 ใบ QC, ~3,500 ผลคัด, ~3,000 รายการจัดสรร, ~350 รายการติดตาข่าย | ~7,500 ใบ QC, ~10,500 ผลคัด | มีเกรด `A+`, เสียเตา (กระจาย 23 อาการเสีย), `ไม่สุก`/`แต้ม` วนซ่อมเข้าเตาซ้ำ, กันออเดอร์ก่อนลงสต็อก |
| **ศูนย์รวมสต็อก** (`stock_items`, `stock_item_images`, `stock_movements`, `finished_stock_movements`) | คลังทั่วไป ~150 รายการ + รูป WebP ~80 รูป, เคลื่อนไหวรวม ~7,500 แถว (~25/วัน) | ~150 รายการ, ~22,500 แถว | กระจาย 4 หมวด (`FUEL/SUPPLIES/CHEMICALS/PARTS`) + เบิก/ปรับยอดสต็อกกระเบื้อง |
| **ประวัติการใช้งานระบบ** (`audit`) | ~40,000 แถว | ~120,000 แถว | กระจายทุกโมดูลและผู้ใช้ตลอด 365 วัน |

### 3.1 การวัดผลกระทบ $O(N^2)$ ของ `kiln_workflow_events` และ `raw_clay_revisions` อย่างปลอดภัย
จากการสำรวจโค้ดพบความเสี่ยงโตแบบกำลังสอง ($O(N^2)$) ใน 2 จุด:
- `kiln_workflow_events` เก็บ `before_state` + `after_state` เต็มก้อนทุกครั้งที่บันทึกงานเตา/QC
- `raw_clay_revisions.movements` เก็บ array movement ทั้งหมดย้อนหลังในทุก revision

**วิธีจำลองอย่างปลอดภัยใน Generator:**
1. จำลอง `kiln_workflow_state.state` ฉบับเต็ม 1 ปี (ครบ 1,500 รอบ + 2,500 ใบ QC) เพื่อวัดขนาด JSONB แถวเดียวจริง (คาดการณ์หลาย MB)
2. ใส่โหมดสร้าง `kiln_workflow_events` แบบควบคุมเพดานดิสก์ (เช่น สร้างครบ 120–200 เหตุการณ์ล่าสุดด้วย snapshot เต็มก้อนเพื่อให้ `GET /api/kiln/state` รัน diff 100 รอบเต็มตามโค้ดจริง + คำนวณอัตราการโตดิสก์/เดือนจริงสำหรับ 10,000 เหตุการณ์โดยไม่ทำให้เครื่องพัฒนาพื้นที่เต็ม)
3. สร้าง `raw_clay_revisions` จริงตามจำนวนเอกสาร (~974 แถวที่ `1×`) พร้อมวัดขนาดตารางและเวลา `WHERE movements @> ...` บน `GET /api/raw-clay/documents/:id`

---

## 4. สถาปัตยกรรมชุดจำลอง, สภาพแวดล้อม QA และ Safety Guard

### 4.1 โครงสร้างไฟล์ใน Repo (`scripts/benchmark/`)
- `scripts/benchmark/safety.mjs` — ตรวจสอบบังคับก่อนทำงานทุกคำสั่ง:
  - ชื่อฐานข้อมูลใน `DATABASE_URL` ต้องตรง `/^lthai_[a-z0-9_]+_(qa|bench)$/` เท่านั้น (**ปฏิเสธ `lthai` และ `postgres` ทันที**)
  - ห้ามเชื่อมต่อพอร์ต `5434` (พอร์ต `lthai-docker-pg-1` หลัก) หรือ `5433` (legacy)
  - ตรวจสอบตัวแปร `LTHAI_BENCH_CONFIRM=1`
- `scripts/benchmark/seed.mjs` — Deterministic PRNG (`--seed 20261203`, `--scale 1|3`, `--images on|off`) สร้างข้อมูล 365 วันแบบ Bulk SQL transaction รักษาความสอดคล้องของยอดและ Foreign Key ครบทุกตาราง พร้อมพิมพ์สรุปจำนวนแถวและขนาดตาราง
- `scripts/benchmark/bench-db.mjs` — รัน `ANALYZE`, เก็บสถิติขนาดตาราง/ดัชนี/TOAST/รูปภาพ และรัน `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` บนชุดคิวรีหนักทั้งหมด
- `scripts/benchmark/bench-api.mjs` — โหลดเทสต์ HTTP API ด้วย Node worker/concurrency pool จำลอง **1 VU (Baseline)**, **10 VUs (ใช้งานจริง)** และ **25 VUs (Stress)** + เคส **Lock Contention** เก็บค่า `min / p50 / p95 / p99 / max`, error rate, และ payload bytes (KB/MB)
- `scripts/benchmark/bench-browser.mjs` (หรือตรวจผ่านเบราว์เซอร์จริง) — วัดเวลาเปิดหน้าเว็บจริง, ขนาด JSON response, จำนวน DOM nodes และเวลา render/filter บนหน้าหลักทุกโมดูล
- `scripts/benchmark/report.mjs` — รวบรวมผล JSON จากทั้ง 3 มิติเป็นตาราง Markdown เปรียบเทียบกับเกณฑ์ SLA และเทียบ Before vs After
- คำสั่งใน `package.json`: `bench:seed`, `bench:db`, `bench:api`, `bench:report`

### 4.2 ชุด Docker QA แยกต่างหาก (อยู่นอก Git ที่ `.qa/benchmark/`)
- Project name: `lthai-bench-qa` (แยก container, network, volume จาก `lthai-docker` 100%)
- ฐานข้อมูล: `lthai_bench_qa` (กู้คืนจากสำรองสดของฐานหลัก `lthai` ใน `data/backups/bench-qa-<timestamp>/lthai.dump`)
- พอร์ตแยก: PG `127.0.0.1:5495`, Web `http://127.0.0.1:3195` (API ภายใน `bench-api:4000`)
- **การจำกัดทรัพยากรจำลองเซิร์ฟเวอร์โรงงาน (รวม 4 vCPU / 4 GB RAM):**
  - `bench-pg` (PostgreSQL 18): `cpus: 2.0`, `mem_limit: 2g`
  - `bench-api` (Node API): `cpus: 1.0`, `mem_limit: 1g`
  - `bench-web` (Next.js Web): `cpus: 1.0`, `mem_limit: 1g`

### 4.3 Workload Mix สำหรับ Concurrency Test (Q9)
- อัตราส่วน **อ่าน 75% / เขียน 25%** ระยะเวลาวัดต่อระดับความพร้อมกัน (1 / 10 / 25 VUs): Warm-up 15 วินาที + วัดจริง 60 วินาที:
  - **งานปั๊ม & ชุบเคลือบ (35%)**: อ่านใบสั่งผลิต/ยอดปั๊ม/สต็อกดินปั๊ม/งานชุบ + บันทึกยอดปั๊ม/เบิก/ชุดชุบ
  - **งานเตา & QC (30%)**: อ่าน `GET /api/kiln/state` + บันทึกแผน/รอบเผา/ผลคัด QC
  - **สต็อก & วัตถุดิบดิน (20%)**: อ่าน `GET /api/stock/state`, `/api/stock/movements`, `/api/raw-clay/state` + บันทึกรับ/เบิกสต็อก
  - **ผู้บริหาร (15%)**: อ่าน `GET /api/executive/overview` (ช่วงเดือนนี้และ 1 ปีเต็ม ทั้ง cache hit และ `?refresh=1`) + ดึงข้อมูลส่งออก CSV
- **เคสเฉพาะ Lock Contention (30 วินาที):** ยิง `GET /api/kiln/state` + `POST /api/kiln/action` พร้อมกับการบันทึก `POST /api/pressing/entries` และ `POST /api/stock/movements` เพื่อวัด latency ที่ถูกขวางโดย `pg_advisory_xact_lock(20261109)` โดยตรง

---

## 5. แผน Server-side Pagination ครบ 15 หน้าจอ (เฟส 2 — Q8, Q11, Q12)

### 5.1 หลักการกลางและคอมโพเนนต์ร่วม
1. **แยก Active Queue vs Historical Ledger:** งานค้างที่ต้องดำเนินการวันนี้แสดงครบ/กรองสถานะเปิดอยู่เป็นค่าเริ่มต้น ส่วนประวัติย้อนหลังแบ่งหน้าฝั่งเซิร์ฟเวอร์พร้อมค่าเริ่มต้น **30 วันล่าสุด**
2. **คอมโพเนนต์กลาง `<Pagination>`** (ยกมาจาก `ChartPagination` ใน `apps/web/src/components/color-chart/panel.tsx` และ `globals.css`): แสดง `แสดง X–Y จาก Z รายการ`, เลขหน้าแบบย่อ `[1 ... 4 5 6 ... N]`, ปุ่ม `ก่อนหน้า / ถัดไป`, และตัวเลือกจำนวนแถวต่อหน้า
3. **ปุ่มสลับช่วงเวลาด่วน (`QuickRangeFilter`):** `7 วัน | 30 วัน (ค่าเริ่มต้น) | 90 วัน | ทั้งหมด` ข้างช่องค้นหา เพื่อให้ค้นหาใบสั่งผลิต/ลูกค้าเก่ากว่า 30 วันได้ใน 1 คลิก และรองรับช่วงวันที่กำหนดเองตามกฎ 24 ชม. (`+07:00`)
4. **แยก KPI Summary & Dropdown Lookups ออกจากข้อมูลหน้าตาราง:** API ทุกตัวที่แบ่งหน้าจะคืนโครงสร้างมาตรฐาน `{ items, total, page, pageSize, totalPages, summary? }` เพื่อให้การ์ด KPI และช่องเลือกงานค้างยังถูกต้อง 100%
5. **การส่งออก CSV และพิมพ์ A4 (`LT-PD-S-01`):** ยังดึงข้อมูลครบตามช่วงเวลาหรือเอกสารที่เลือก ไม่ถูกตัดตาม `pageSize`

### 5.2 ตารางคำนวณจำนวนแถวต่อหน้ารายหน้าจอ (15 จุด)

| # | โมดูล / หน้าจอ | ไฟล์หน้าเว็บ | API เป้าหมาย | ค่าเริ่มต้น | แถว/หน้า (ตัวเลือก) | หมายเหตุทางเทคนิค |
|---:|---|---|---|---|---|---|
| 1 | งานปั๊ม — ใบสั่งผลิต | `pressing/orders.tsx` | `GET /api/pressing/orders` | กรอง `ยังไม่ครบ (active)` | **25** (`25/50/100`) | แยก KPI และ lookup ออเดอร์เปิดอยู่สำหรับฟอร์มบันทึกยอด |
| 2 | งานปั๊ม — บันทึกยอดปั๊ม | `pressing/production.tsx` | `GET /api/pressing/entries` | ช่วง `30 วันล่าสุด` | **50** (`25/50/100`) | Server-side search + date filter (`pressed_on`) |
| 3 | สต็อกดินปั๊ม — สต็อก & ประวัติเบิก | `pressing/inventory.tsx` | `GET /api/pressing/stock`, `/issues` | แยกสต็อก `>0` + ประวัติ `30 วัน` | **20** (`20/40/60`) | กรอง `remaining > 0` ใน SQL สำหรับสต็อกพร้อมเบิก |
| 4 | งานชุบเคลือบ — ใบเบิกรอชุบ | `finishing/glazing.tsx` | `GET /api/finishing/issues` | แท็บ `รอดำเนินการ (active)` | **25** (`25/50/100`) | แบ่งหน้าเมื่อสลับดู `เสร็จแล้ว / ทั้งหมด` + แยก KPI |
| 5 | งานชุบเคลือบ — ชุดงานชุบ | `finishing/glazing.tsx` | `GET /api/finishing/glazing` | ช่วง `30 วันล่าสุด` | **50** (`25/50/100`) | Server-side search + date filter (`worked_on`) |
| 6 | งานเตา — ประวัติรอบเผา | `kiln/history.tsx` | `GET /api/kiln/rounds` (ใหม่) | ช่วง `30 วันล่าสุด` | **15** (`15/30/50`) | การ์ดสูงพร้อมรูป 0–3 รูป/รอบ จำกัดโหลดรูปไม่เกิน 45 รูป/หน้า |
| 7 | งานเตา — ประวัติแก้ไข (Audit) | `kiln/history.tsx` | `GET /api/kiln/events` (ใหม่) | โหลดเฉพาะตอนเปิดแท็บ | **25** (`25/50/100`) | ถอดการดึง/เทียบ diff 100 รอบออกจาก `GET /api/kiln/state` |
| 8 | QC — ใบ QC (`LT-PD-S-01`) | `qc-documents/page.tsx` | `GET /api/kiln/qc-documents` (ใหม่) | ช่วง `30 วันล่าสุด` (ขั้นที่ 1 งานรอคัดโชว์ครบ) | **25** (`25/50/100`) | พิมพ์ A4 โหลดเฉพาะใบที่เลือก |
| 9 | QC — จัดสรรออเดอร์ / สต็อก | `qc-documents/allocations-tab.tsx` | `GET /api/kiln/qc-allocations` (ใหม่) | เปิด `"เฉพาะยังมี A+ รอจัดสรร"` เป็นค่าเริ่มต้น | **20** (`20/40/60`) | ส่ง `orderAllocatedMap` สรุปจากหลังบ้าน |
| 10 | QC — ซ่อม / เผาซ้ำ | `qc-documents/repair-tab.tsx` | `GET /api/kiln/repairs` (ใหม่) | แสดงเฉพาะ `มียอดรอซ่อม (>0)` เป็นค่าเริ่มต้น | **20** (`20/40/60`) | สลับดูประวัติซ่อมเสร็จแล้วแบบแบ่งหน้าได้ |
| 11 | วัตถุดิบดิน — ใบรับ/เบิก/ปรับยอด | `raw-clay/panel.tsx` | `GET /api/raw-clay/state` | ใช้ `<Pagination>` กลาง + แก้ KPI รวมจริง | **25** (`25/50/100`) | แก้ KPI ที่เดิมนับเฉพาะ 30 รายการในหน้าปัจจุบัน |
| 12 | สต็อก — ประวัติรับ–เบิกรวม & กระเบื้อง | `stock/history-tab.tsx`, `stock/finished.tsx` | `GET /api/stock/movements`, `/finished-history` | ช่วง `30 วันล่าสุด` (แทน `limit=250`) | **50** (`25/50/100`) | ค้นหา + กรองช่วงวันที่ที่ SQL ก่อน `LIMIT/OFFSET` |
| 13 | สต็อก — คลังทั่วไป & สต็อกกระเบื้อง | `stock/general-tab.tsx`, `stock/finished.tsx` | `GET /api/stock/items`, `/finished-balances` | รายการใช้งานอยู่ (รูป 44×44) | **25** (`25/50/100`) | จำกัดรูป 44×44 ไม่เกิน 25 รูป/หน้า |
| 14 | ระบบ — ประวัติการใช้งาน (`Audit`) | `workspace.tsx`, `record-table.tsx` | `GET /api/audit` | โหลดเฉพาะตอนเปิดหน้าประวัติ (แทน `LIMIT 300`) | **50** (`25/50/100`) | ไม่ดึงทุก `refresh()` / window focus, เพิ่มกรองวันที่/ผู้ทำ |
| 15 | ภาพรวมผู้บริหาร — ตารางเจาะข้อมูล | `executive/pipeline-section.tsx` | แบ่งหน้าในตาราง drilldown (CSV ครบเหมือนเดิม) | 25 แถวในแผงเจาะข้อมูล | **25** (`25/50/100`) | ป้องกัน DOM ค้างเมื่อเจาะดูขั้นเตาเผาทั้งปี (~1,500 รอบ) |

*(ข้อมูลหลักขนาดเล็ก/คงที่ เช่น เตา 8 เตา, ตารางจองราง 7 วัน, ชาร์ตสีที่มี Pagination `12/15/20` อยู่แล้ว, ประเภทดิน, ช่วงอุณหภูมิ, ตำแหน่ง/บทบาท/ผู้ใช้, พนักงาน 37 คน ไม่ต้องทำ Server-side Pagination)*

---

## 6. แผนปรับแก้คอขวดระดับที่ 1 (ควบคู่กับ Pagination ในเฟส 2 — Q7)

1. **เพิ่ม DB Indexes ที่ขาด** (ตรวจสอบยืนยันด้วย `EXPLAIN ANALYZE` จากเฟส 1):
   - `pressing_entries(pressed_on DESC, id DESC)` และ `(recorded_at DESC)`
   - `pressing_issues(order_id)`, `(type_id)`, `(issued_at DESC, id DESC)`
   - `glazing_batches(worked_on DESC, id DESC)`
   - `kiln_workflow_allocations(order_id)`, `(destination)`
   - `tile_mesh_entries(order_id)`
   - `raw_clay_images(document_id)` และ GIN index บน `raw_clay_revisions(movements)` (หรือปรับคิวรีประวัติเอกสาร)
   - `audit(created_at DESC, id DESC)`
2. **ปลดล็อก Read-Path ของงานเตาและลดภาระ `GET /api/kiln/state`:**
   - อ่าน `GET /api/kiln/state` แบบ read-only โดยไม่ครอบ `pg_advisory_xact_lock(20261109)`
   - ถอดการโหลด `kiln_workflow_events` 100 เหตุการณ์เต็มก้อน + การคำนวณ diff ออกจาก `GET /api/kiln/state` และ `POST /api/kiln/action` response ไปไว้ที่ `GET /api/kiln/events` แบบแบ่งหน้า
3. **จูน Connection Pool & Query Safety (`apps/api/src/server.ts`):**
   - ปรับ `pg.Pool` (เช่น `max: 20` รองรับ `executive/overview` ที่ยิงคิวรีขนานพร้อมผู้ใช้หลายคน + ตั้ง `connectionTimeoutMillis` และ `statement_timeout` อย่างปลอดภัย)
   - ลดการคำนวณซ้ำใน `stock/store.ts` (เช่น `md5(ci.image_bytes)` 2 รอบ และ correlated `count(*)`)
4. **เกณฑ์ตัดสินไปสู่ระดับที่ 2 (Evidence-Gated):**
   - หลังรัน Benchmark ซ้ำ (After) หากหน้าใดหรือคิวรีใดยังไม่ผ่านเกณฑ์ SLA 1 วิ / 2 วิ / 3 วิ (เช่น `kiln_workflow_state` JSONB แถวเดียวที่ `3×` หรือ `executive/overview` ช่วง 1 ปี) จะสรุปหลักฐานและเสนอแผนระดับที่ 2 เป็นงานแยกถัดไป

---

## 7. ขั้นตอนการดำเนินการและตรวจรับ (Q13)

1. **[เสร็จแล้ว]** บันทึกเอกสารออกแบบฉบับนี้ + [ADR 0015](../../adr/0015-one-year-benchmark-pagination-and-read-path-isolation.md) + อัปเดต [docs/CURRENT.md](../../CURRENT.md)
2. **[ถัดไป — เฟส 1]** สร้างชุด `scripts/benchmark/`, สำรองฐานหลัก `lthai` → กู้คืนลงชุด Docker QA แยก `lthai-bench-qa` (4 vCPU / 4 GB RAM), จำลองข้อมูล `1×` และ `3×`, รันวัดผลครบ 3 มิติ และส่ง **รายงานผล Benchmark (Before)** ให้ผู้ใช้ตรวจดูก่อนแก้โค้ด
3. **[เฟส 2]** พัฒนา Pagination 15 จุด + ปรับแก้ระดับที่ 1 บน branch `new_feature` พร้อมทดสอบอัตโนมัติ (`npm run check`, API/Web tests, 24h static guard) → รันชุดจำลองเดิมวัดเทียบ **Before vs After** + ตรวจเบราว์เซอร์จริงบน QA → ส่งตรวจรับก่อนตัดสินใจเรื่อง merge และเก็บกวาดชุด QA
