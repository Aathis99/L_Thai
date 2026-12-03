# ออกแบบระบบส่วนงานผู้บริหาร — ภาพรวมผู้บริหาร (รุ่นทดลอง 1.1)

วันที่: 3 ธันวาคม 2026  
สาขาพัฒนา: `new_feature`  
สถานะ: **รุ่นทดลอง 1.1 (Experimental v1.1)** — อัปเกรดกราฟวิเคราะห์ (เส้น + โดนัท), การ์ด Glassmorphism, ตารางวิเคราะห์ 6 ขั้นตอน และระบบอัปเดตอัตโนมัติแบบประหยัดทรัพยากร  
อ้างอิง: [GLOSSARY.md](../../../GLOSSARY.md), [docs/erp.md](../../erp.md), [ADR 0014](../../adr/0014-executive-overview-read-model-and-time-semantics.md), [MASTER.md](../../../design-system/lthai/MASTER.md)

> **หมายเหตุสำคัญด้านสถานะโครงการ:** ส่วนงานผู้บริหารชุดนี้พัฒนาเป็น **รุ่นทดลอง 1.1 (Experimental v1.1)** เพื่อให้ผู้บริหารใช้งานจริงกับข้อมูลหน้างานปัจจุบันได้เร็วและอ่านง่ายขึ้น หลังเปิดใช้งานแล้วยังสามารถปรับปรุงรูปแบบ สูตรสรุป และต่อยอดส่วนการเงิน/ต้นทุนในภายภาคหน้าได้ทันที

---

## 1. เป้าหมาย ปัญหาที่แก้ และขอบเขต (Intent, Goals, Non-Goals)

### 1.1 ปัญหาหน้างานและวัตถุประสงค์
ผู้บริหารต้องการดูภาพรวมปริมาณงานของโรงงานกระเบื้องทั้งสายพานในหน้าเดียว เพื่อตอบคำถาม 2 ข้อหลักได้ทันที:
1. **สมการปริมาณรายขั้นตอน:** ในแต่ละขั้น *ยกมาเท่าไหร่ → ได้มา/รับเข้าเท่าไหร่ → หักเสีย/ปรับยอดเท่าไหร่ → ส่งต่อไปขั้นถัดไปเท่าไหร่ → คงเหลือเท่าไหร่*
2. **ช่วงเวลาที่ยืดหยุ่นแบบ 24 ชม.:** ตรวจดูสรุปได้ทั้ง **ช่วงเวลาภายในวัน** (เช่น วันนี้ `08:00` ถึง `17:00`) และช่วงปฏิทินมาตรฐาน **วันนี้ / สัปดาห์นี้ / เดือนนี้ / ไตรมาสนี้ / ปีนี้** พร้อมเทียบแนวโน้มกับช่วงก่อนหน้า

### 1.2 ขอบเขตที่ทำในรอบนี้ (In Scope — รุ่นทดลอง v1)
1. **สิทธิ์และเมนูผู้บริหาร:** เพิ่มสิทธิ์อ่านอย่างเดียว `executive.read` (มอบให้ `ผู้ดูแลระบบ` `role_id=1` อัตโนมัติ) และเพิ่มกลุ่มเมนูบนสุดของแถบเมนูซ้าย **`สำหรับผู้บริหาร`** → **`ภาพรวมผู้บริหาร`** พร้อมป้าย **`ทดลอง`**
2. **สายพานบัญชีปริมาณ 6 ขั้นตอนจริงจากระบบเดิม:**
   - ขั้นที่ 1: **วัตถุดิบดิน** (`กก.` + แสดง `ตัน` เมื่อ ≥ 1,000 กก.)
   - ขั้นที่ 2: **งานปั๊ม & สต็อกดินปั๊ม** (`แผ่น` หลัก + `ตร.ม.` รอง)
   - ขั้นที่ 3: **งานชุบเคลือบ** (`แผ่น` + `ตร.ม.`)
   - ขั้นที่ 4: **งานเตาเผา** (`แผ่น` + `ตร.ม.`)
   - ขั้นที่ 5: **ตรวจสอบคุณภาพ (QC) & จัดสรร/ติดตาข่าย** (`แผ่น` + `ตร.ม.`)
   - ขั้นที่ 6: **สต็อกสินค้าสำเร็จ** (`แผ่น` + `ตร.ม.`)
   - แสดงตัวชี้รอยต่อชัดเจนระหว่างขั้น 1 (`เบิกเข้าโม่ กก.`) กับขั้น 2 (`งานปั๊ม แผ่น`) ว่ายังไม่เก็บสต็อก "ดินโม่แล้ว"
3. **ช่วงวันเวลา 24 ชม. (`+07:00`) + เปรียบเทียบช่วงก่อนหน้า:** ปุ่มลัด `วันนี้ | สัปดาห์นี้ | เดือนนี้ | ไตรมาสนี้ | ปีนี้`, ปุ่มเลื่อน `< ช่วงก่อนหน้า` / `ช่วงถัดไป >`, โหมด `กำหนดเอง` ด้วย `Clock24hField` (`00:00–23:59`), และการคำนวณเปอร์เซ็นต์ขึ้น/ลงเทียบช่วงก่อนหน้า
4. **ตัวกรองและเจาะรายละเอียด (Drill-down):** ตัวกรองทั้งหน้าตาม `ประเภทดิน` (`ทั้งหมด | แดง | ขาว | ศิลาแลง | สี`) + คลิกเปิดรายละเอียดแต่ละขั้นตอนพร้อมช่องค้นหาเร็วในแผง
5. **จุดต้องติดตาม & คลังทั่วไป:** การ์ด 3 ช่อง (`สัดส่วนของเสียแต่ละขั้น`, `5 อาการเสีย QC พบบ่อย`, `ออเดอร์ค้างส่ง & รอติดตาข่าย`) และสรุป `คลังทั่วไปของโรงงาน` (4 หมวด + รายการหมด/ใกล้หมด)
6. **ปุ่มส่งออก CSV เห็นชัด:** ปุ่มส่งออก CSV ขนาดเด่น (`min-height: 44px`, padding กว้าง, UTF-8 BOM เปิด Excel ภาษาไทยไม่เพี้ยน) สำหรับสรุปสมการ 6 ขั้นตอนและคลังทั่วไปในช่วงที่เลือก
7. **พื้นที่เตรียมรองรับการเงิน/ต้นทุน:** แสดงแท็บที่สองแบบล็อก/แจ้งแผน **`การเงินและต้นทุน (เตรียมรองรับระยะถัดไป)`** เพื่อสื่อสารโครงสร้างอนาคตและกันที่วางโมดูลไว้ล่วงหน้า

### 1.3 นอกขอบเขตของรอบนี้ (Non-Goals & Anti-Goals)
- **ยังไม่สร้างระบบการเงิน ต้นทุน ราคาต่อหน่วย ค่าแรง หรือบัญชี** (บันทึกจุดเชื่อมโยงไว้ในหัวข้อ 6 ของเอกสารนี้เพื่อทำต่อหลังเสร็จส่วนปริมาณ)
- **ยังไม่สร้างหน้าบันทึกสต็อก "ดินโม่แล้ว (กก.)"** เพื่อไม่เพิ่มภาระการคีย์หน้างานในระยะทดลอง
- **ไม่สร้างตารางสรุป/Snapshot ใหม่ในฐานข้อมูล** และไม่แก้ไขตรรกะการบันทึกข้อมูลของโมดูลผลิตหรือสต็อกเดิม
- **ยังไม่ทำฟอร์มพิมพ์ A4/PDF ทางการ** (ใช้การดูบนหน้าจอ + ส่งออก CSV ในรุ่นทดลองนี้)
- **Anti-Goal:** ห้ามแสดงตัวเลขที่เดาหรือแปลงหน่วยข้ามมิติโดยไม่มีข้อมูลจริง (เช่น ห้ามเดาว่า 1 แผ่นหนักกี่ กก. เพื่อไปเชื่อมดินโม่กับงานปั๊ม) และห้ามใช้ `<input type="datetime-local">` หรือรูปแบบเวลา 12 ชม. AM/PM

---

## 2. กรอบการเชื่อมโยง ERP (ตาม `docs/erp.md`)

| รายการ | รายละเอียด |
|---|---|
| **ผู้ใช้งานหลัก** | ผู้บริหาร, เจ้าของโรงงาน, ผู้จัดการโรงงาน, และผู้ดูแลระบบ (อ่านอย่างเดียว ไม่มีปุ่มแก้ไขยอดหน้างาน) |
| **สิทธิ์การใช้งาน** | `executive.read` — ดูภาพรวมผู้บริหาร (รุ่นทดลอง); ไม่จำเป็นต้องมีสิทธิ์ `employees.read` หรือสิทธิ์แก้ไขของแต่ละแผนก; API คืนเฉพาะยอดสรุปและชื่ออ้างอิงที่จำเป็น (ไม่ส่งเลขบัตร/ประกันสังคม/ข้อมูลส่วนตัวพนักงาน) |
| **ข้อมูลหลักที่ใช้ร่วมกัน** | `clay_types` (`RED/WHITE/LATERITE/COLORED`), `clay_colors`, `pressing_types`, `tile_products`, `color_chart_entries`, `raw_clay_suppliers`, `stock_categories`, `stock_items` |
| **เจ้าของข้อมูลต้นทาง** | 1) `raw-clay` 2) `pressing` 3) `finishing` 4) `kiln-workflow` 5) `qc-documents` & `tile-catalog/mesh` 6) `stock` — โมดูล `executive` เป็นผู้บริโภคแบบอ่านอย่างเดียว (Read-Only Consumer) |
| **การจัดมาตรฐานประเภทดิน** | แปลงค่าดินทุกแหล่งให้อยู่ในชุดมาตรฐานเดียว 4 ค่า: `'แดง'`, `'ขาว'`, `'ศิลาแลง'` (รวมข้อมูลเก่า `'จ้อ'`), `'สี'` โดยจับคู่กับ `clay_types.code` (`RED`, `WHITE`, `LATERITE`, `COLORED`) |
| **ผลต่อยอดและการแก้ย้อนหลัง** | ไม่มีผลต่อยอดสต็อก/ผลิต เมื่อหน้างานแก้ไข ย้อนยอด (reversal) หรือยกเลิกรายการ (void/cancel) ยอดในภาพรวมผู้บริหารจะสะท้อนตามข้อมูลจริงทันทีเมื่อโหลดใหม่ |

---

## 3. แนวทางสถาปัตยกรรมที่เลือก (Approaches)

พิจารณา 2 ทางเลือกและผู้ใช้ยืนยันเลือก **ทางเลือก A**:
- **ทางเลือก A (ที่เลือก): Read-Model API รวมศูนย์ฝั่งเซิร์ฟเวอร์ (`GET /api/executive/overview`) + Zero DB Schema Change** — โมดูล `apps/api/src/executive/` ยิงคิวรี PostgreSQL ทุกแหล่งแบบขนาน (`Promise.all`) แล้วคำนวณสมการ 6 ขั้นตอน + เปรียบเทียบช่วงก่อนหน้า + drill-down จบใน 1 HTTP call
  - *เหตุผล:* ไม่เพิ่มตารางใหม่ในฐานข้อมูล, แม่นยำ 100% กับการแก้/ยกเลิกย้อนหลัง, ตัด client request waterfall ตาม `vercel-react-best-practices`, และปรับปรุงสูตรในรุ่นทดลองได้ทันที
- **ทางเลือก B (ไม่เลือก): Snapshot / Rollup Table ใน PostgreSQL** — ต้องแก้โค้ดเขียนของทุกโมดูลในโรงงาน เสี่ยงยอดเพี้ยนเมื่อมีย้อนยอด และหนักเกินจำเป็นสำหรับรุ่นทดลอง

---

## 4. กติกาช่วงเวลา 24 ชม. และสมการบัญชีปริมาณรายขั้นตอน

### 4.1 กติกาช่วงวันเวลา (`Asia/Bangkok`, `+07:00`, 24 ชั่วโมง)

1. **รูปแบบพารามิเตอร์ที่ API รับ:**
   - `preset`: `'today' | 'week' | 'month' | 'quarter' | 'year' | 'custom'` (ค่าเริ่มต้น `'today'`)
   - `from`, `to`: สตริง ISO พร้อมเขตเวลา `+07:00` เช่น `2026-12-02T00:00:00+07:00` ถึง `2026-12-02T23:59:59.999+07:00` (หากส่งเฉพาะ `preset` และไม่ได้ส่ง `from`/`to` เซิร์ฟเวอร์จะคำนวณจากเวลาไทยปัจจุบัน; กรณี `custom` บังคับส่งทั้ง `from` และ `to` โดย `from <= to`)
   - `clay`: `'all' | 'แดง' | 'ขาว' | 'ศิลาแลง' | 'สี'` (ค่าเริ่มต้น `'all'`)
2. **นิยามปุ่มลัดช่วงมาตรฐาน (ยึดปฏิทินเวลาไทย `+07:00`):**
   - `today`: `00:00:00` ถึง `23:59:59.999` ของวันที่เลือก (ปุ่ม `<`/`>` เลื่อนทีละ 1 วัน)
   - `week`: วันจันทร์ `00:00:00` ถึง วันอาทิตย์ `23:59:59.999` ของสัปดาห์นั้น (ISO Week จ.–อา., เลื่อนทีละ 7 วัน)
   - `month`: วันที่ 1 `00:00:00` ถึง วันสุดท้ายของเดือน `23:59:59.999` (เลื่อนทีละ 1 เดือน)
   - `quarter`: Q1 (ม.ค.–มี.ค.), Q2 (เม.ย.–มิ.ย.), Q3 (ก.ค.–ก.ย.), Q4 (ต.ค.–ธ.ค.) (เลื่อนทีละ 1 ไตรมาส)
   - `year`: 1 ม.ค. `00:00:00` ถึง 31 ธ.ค. `23:59:59.999` (เลื่อนทีละ 1 ปี)
   - `custom`: ตั้งแต่ `[วันที่เริ่ม] [HH:MM]:00+07:00` ถึง `[วันที่สิ้นสุด] [HH:MM]:59.999+07:00` (เลือกผ่าน `Clock24hField`)
3. **นิยามช่วงก่อนหน้าสำหรับการเปรียบเทียบ (`previousFrom..previousTo`):**
   - `today` → เมื่อวานทั้งวัน
   - `week` → สัปดาห์ก่อนหน้า (จ.–อา.)
   - `month` → เดือนก่อนหน้าทั้งเดือน (เช่น มี.ค. 1–31 เทียบ ก.พ. 1–28/29)
   - `quarter` → ไตรมาสก่อนหน้าทั้งไตรมาส
   - `year` → ปีปฏิทินก่อนหน้าทั้งปี
   - `custom`:
     - ถ้าช่วงที่เลือกมีความยาว `<= 24 ชั่วโมง` และอยู่ภายในวันปฏิทินเดียวกัน (เช่น วันนี้ `08:00–17:00`) → เทียบกับ **ช่วงเวลาเดียวกันของวันก่อนหน้า** (เมื่อวาน `08:00–17:00`) เพื่อความเป็นธรรมตามกะทำงาน
     - กรณีอื่น → เลื่อนย้อนหลังด้วยความยาวช่วงเท่ากันเป๊ะ (`durationMs = toMs - fromMs + 1`, `prevTo = fromMs - 1`, `prevFrom = prevTo - durationMs + 1`)
   - **สูตรเปอร์เซ็นต์เปลี่ยนแปลง (`deltaPct`):** ถ้า `previous === 0` และ `current === 0` คืน `0`; ถ้า `previous === 0` และ `current > 0` คืน `null` (แสดงป้าย `"ใหม่"` แทน `∞%`); กรณีปกติคืน `Math.round(((current - previous) / previous) * 1000) / 10` (ทศนิยม 1 ตำแหน่ง)
4. **กติกาเวลาแบบลูกผสมสำหรับ `งานปั๊ม` และ `งานชุบเคลือบ` (`timeMode`):**
   - ตรวจว่าช่วงที่เลือกเป็น **โหมดเต็มวัน (`full-day`)** หรือไม่: `from` เริ่มที่ `00:00` และ `to` จบที่ `23:59` (เวลาไทย `+07:00`)
   - ถ้า `timeMode === 'full-day'` → `pressing_entries` กรองด้วย `pressed_on` (`fromDay..toDay`) และ `glazing_batches` กรองด้วย `worked_on` (`fromDay..toDay`) เพื่อไม่ให้รายการที่คีย์ย้อนหลังไปโผล่ผิดวัน
   - ถ้า `timeMode === 'intraday'` (เช่น `08:00–12:00` หรือ `09:30–16:00`) → `pressing_entries` และ `glazing_batches` กรองด้วย `recorded_at` (`from..to`) พร้อมคืนค่า `intradayFallbackStages: ['pressing', 'glazing']` ให้หน้าเว็บแสดงหมายเหตุกำกับชัดเจน

### 4.2 สมการบัญชีปริมาณทั้ง 6 ขั้นตอน (Exact Mass-Balance Equations)

ทุกขั้นตอนคืนโครงสร้างมาตรฐานเดียวกัน:
```ts
interface StageMetric {
  opening: number;        // ยอดยกมาต้นช่วง
  received: number;       // ได้มา / รับเข้าในช่วง
  deducted: number;       // หักเสีย / ปรับลด / ส่งซ่อมในช่วง (ค่าบวก = หักออก, ค่าลบใน adjustment = ปรับเพิ่ม)
  transferred: number;    // ส่งต่อขั้นถัดไปในช่วง
  closing: number;        // คงเหลือปลายช่วง (ณ to)
  liveBalance: number;    // ยอดคงเหลือ/งานค้างจริง ณ ปัจจุบัน (now)
  // หน่วยรอง (ตร.ม. สำหรับฝั่งกระเบื้อง; สำหรับดินเป็น null)
  sqm?: { opening: number; received: number; deducted: number; transferred: number; closing: number; liveBalance: number } | null;
  // เปรียบเทียบกับช่วงก่อนหน้า
  comparison: {
    receivedPrev: number;
    receivedDeltaPct: number | null;
    transferredPrev: number;
    transferredDeltaPct: number | null;
  };
}
```

รายละเอียดการคำนวณแต่ละขั้นตอน (ตรวจสอบแล้วกับสคีมาจริงทุกตาราง):

#### ขั้นที่ 1: วัตถุดิบดิน (`raw_clay`) — หน่วย `กก.` (แสดง `ตัน` ควบคู่เมื่อ ≥ 1,000 กก.)
- **แหล่งข้อมูล:** `readLedger(db)` (`raw_clay_documents`, `raw_clay_supplier_merges`, `raw_clay_suppliers`, `clay_types`)
- **วิธีคำนวณ:** Replay เหตุการณ์ที่ `status = 'confirmed'` และ `merges` เรียงตาม `compareLedgerPosition(at, sequence)` โดยเปรียบเทียบเวลาจริง `Date.parse(event.at)` (หน่วยมิลลิกรัม/กรัมเป็นจำนวนเต็ม `kg()` เหมือน `raw-clay/model.ts` เพื่อไม่ให้ทศนิยมคลาดเคลื่อน):
  - เหตุการณ์ก่อน `fromMs` → สะสมเป็น `opening` (ยอดยกมาต้นช่วง)
  - เหตุการณ์ในช่วง `[fromMs, toMs]`:
    - `receipt` → บวกเข้า `received` (`netKg`)
    - `issue` → บวกเข้า `transferred` (`quantityKg` — เบิกเข้าโม่)
    - `adjustment` → `delta = countedKg - before`; บวกเข้า `adjustmentNet` (โดย `deducted = -adjustmentNet` เพื่อให้สมการ `opening + received - deducted - transferred = closing` เป็นจริงเสมอ และแสดงแยกในรายละเอียดว่าปรับเพิ่ม/ปรับลด)
  - `closing = opening + received - deducted - transferred`
  - `liveBalance`: Replay จนถึงปัจจุบันทั้งหมด
- **Drill-down:** แยกตาม `ประเภทดิน × ผู้ขาย` (ยอดยกมา, รับเข้า, ปรับยอด, เบิกเข้าโม่, คงเหลือ) + รายการเอกสารรับ/เบิกล่าสุดในช่วง
- **รอยต่อกับขั้น 2:** แสดงแถบคั่นระบุชัดเจน *"เบิกเข้าโม่ X กก. ⇢ ยังไม่ได้บันทึกสต็อกดินโม่แล้วเป็น กก. (เริ่มนับเป็นแผ่นที่งานปั๊ม)"*

#### ขั้นที่ 2: งานปั๊ม & สต็อกดินปั๊ม (`pressing`) — หน่วย `แผ่น` + `ตร.ม.`
- **แหล่งข้อมูล:** `pressing_stock_sources`, `pressing_entries`, `pressing_entry_adjustments`, `pressing_issues`, `pressing_issue_lines`, `pressing_issue_reversals`, `pressing_issue_reversal_lines`, `pressing_types`, `pressing_orders`
- **วิธีคำนวณ (ไม่นับซ้ำยอดปรับ — เรียบเรียงตามเหตุการณ์จริงเพื่อให้ `closing` ตรงกับ `liveBalance` 100%):**
  - *ข้อกำหนดทางเทคนิค (Builder Call):* ในระบบจริง การแก้คำผิดก่อนเบิก (`editEntry`, `request_id IS NULL`) เขียนทับ `pressing_entries.pieces` โดยตรง ส่วนการปรับยอดหลังเคลื่อนไหว (`adjustEntry`, `request_id IS NOT NULL`) คง `pressing_entries.pieces` ไว้และบันทึกส่วนต่างไว้ใน `pressing_entry_adjustments` (`corrected_pieces - previous_pieces` ณ `corrected_at`) ดังนั้นให้ใช้ฐาน `pressing_entries.pieces` ณ เวลาตาม `timeMode` และนำ `pressing_entry_adjustments WHERE request_id IS NOT NULL` มาบวก/ลบ ณ `corrected_at` (ไม่ใช้ `pressing_effective_entries` ซ้อนกับตารางปรับยอด)
  - `opening`: ยอดตั้งต้น (`as_of < from`) + `pressing_entries.pieces` ก่อน `from` + ส่วนต่าง `pressing_entry_adjustments` (`request_id IS NOT NULL`) ที่ `corrected_at < from` − ยอดเบิก (`issued_at < from`) + ยอดคืน (`reversed_at < from`)
  - `received`: ยอดปั๊มจริงจาก `pressing_entries.pieces` ในช่วง `[from, to]` (+ ยอดตั้งต้น `opening_pieces` ที่ `as_of` อยู่ในช่วง โดยแยกเก็บ `pressedOnly` กับ `openingAdded` ใน `breakdown` เพื่อไม่ให้ยอดตั้งต้นไปปนในการ์ด KPI `ปั๊มได้`)
  - `deducted`: `-sum(corrected_pieces - previous_pieces)` จาก `pressing_entry_adjustments WHERE request_id IS NOT NULL` ที่ `corrected_at` อยู่ในช่วง `[from, to]` (ค่าบวก = ปรับลด, ค่าลบ = ปรับเพิ่ม; ปกติเป็น 0 หากไม่มีการปรับยอดหลังเคลื่อนไหว)
  - `transferred`: ยอดเบิกออกสุทธิในช่วง `[from, to]` = `sum(pressing_issue_lines.pieces)` ที่ `issued_at` ในช่วง − `sum(pressing_issue_reversal_lines.pieces)` ที่ `reversed_at` ในช่วง แยกย่อยในรายละเอียดเป็น:
    - ส่งไปชุบเคลือบ (`destination = 'color'`, สุทธิหลังหักคืนยอดในช่วง)
    - ส่งไปเตา/บรีส (`destination = 'kiln'`, สุทธิหลังหักคืนยอดในช่วง)
  - `closing = opening + received - deducted - transferred` (ตรงกับ `liveBalance` 100% เมื่อ `to = now`)
  - `liveBalance`: ยอดคงเหลือสต็อกดินปั๊มปัจจุบัน แยกเป็น `กำลังพัก (resting)` กับ `พร้อมเบิก (ready)`
- **คำนวณ ตร.ม.:** ใช้ `coalesce(o.pieces_per_sqm, t.pieces_per_sqm)` ของแต่ละรายการ (ถ้าไม่มีค่า `pieces_per_sqm` ให้ข้ามเฉพาะ ตร.ม. ของรายการนั้นและระบุจำนวนรายการที่ไม่มีค่าแปลงในหมายเหตุ)
- **Drill-down:** แยกตาม `แบบกระเบื้อง × ประเภทดิน` (ปั๊มได้, ปรับยอด, เบิกไปชุบ, เบิกไปเตา/บรีส, คงเหลือกำลังพัก/พร้อมเบิก)

#### ขั้นที่ 3: งานชุบเคลือบ (`glazing`) — หน่วย `แผ่น` + `ตร.ม.`
- **แหล่งข้อมูล:** `pressing_issues` (`destination = 'color'`), `pressing_issue_lines`, `pressing_issue_reversals`, `pressing_issue_reversal_lines`, `glazing_batches`, `kiln_workflow_debits` + `kiln_workflow_state.rounds` (และ legacy `firing_loads`/`firing_rounds` หากมี)
- **วิธีคำนวณ (ยึดความเท่ากันของรอยต่อกับขั้น 2 `toGlazing === glazing.received` ทุกช่วงเวลา):**
  - *ข้อกำหนดทางเทคนิค (Builder Call):* ไม่ใช้ view `pressing_net_issue_lines` (ซึ่งหัก reversal ในอนาคตออกล่วงหน้า) แต่คำนวณด้วยเวลาเหตุการณ์เดียวกับขั้น 2 (`issued_at` และ `reversed_at`) เพื่อให้ยอดส่งต่อจากขั้น 2 เท่ากับยอดรับเข้าขั้น 3 เสมอในทุกวัน/สัปดาห์/เดือน ส่วนยอดที่เบิกมาแล้วแต่ยังไม่ยืนยันรับที่หน้าชุบ (`finishing_ready = false` / `finishing_confirmed_pieces < net_pieces` / `order_id IS NULL`) แยกแสดงเป็นตัวเลขเสริม `waitingConfirmPieces` ใน `breakdown` เพื่อไม่ให้แผ่นหายไประหว่างทาง
  - `received`: ยอดเบิกดินปั๊มส่งมาชุบเคลือบสุทธิในช่วง (`pressing_issue_lines` ที่ `destination = 'color'` ณ `issued_at` ลบ `pressing_issue_reversal_lines` ณ `reversed_at` — แยกโชว์ยอดเบิกและยอดคืนใน `breakdown`)
  - `deducted`: ของเสียที่บันทึกใน `glazing_batches` ช่วง `[from, to]` (กรองตาม `timeMode`) = `pressing_waste` (เสียปั๊ม) + `glazing_waste` (เสียชุบ) (แสดงแยก 2 ยอดในรายละเอียดและในบล็อกของเสีย)
  - `transferred`: ยอดแผ่นจากงานชุบ (`batch_id IS NOT NULL`) ที่โหลดเข้าเตาในช่วง (`round.startedAt` หรือ legacy `firing_rounds.started_on` อยู่ใน `[from, to]`)
    - *หมายเหตุการคำนวณโหลดเข้าเตาจากงานชุบ:* สำหรับรอบเผาใน `kiln_workflow_state` ใช้ `kiln_workflow_debits` ผูก `reservation_id -> batch_id` และรวม legacy `firing_loads` ที่ `batch_id IS NOT NULL`
  - `opening` / `closing`: คงเหลือรวมในแผนกชุบ ณ ต้นช่วง / ปลายช่วง = **รอชุบ** (เบิกมาแล้วยังไม่ชุบ) + **ชุบดีรอเข้าเตา** (ชุบดีแล้วยังไม่โหลดเข้าเตา) — สมการ `opening + received - deducted - transferred = closing` เป็นจริง 100%
- **Drill-down:** แยกตาม `แบบกระเบื้อง × ดิน × สี` (รับเข้าชุบ, ชุบดี, เสียปั๊ม, เสียชุบ, ส่งเข้าเตา, ค้างรอชุบ/รอเผา)

#### ขั้นที่ 4: งานเตาเผา (`kiln`) — หน่วย `แผ่น` + `ตร.ม.`
- **แหล่งข้อมูล:** `kiln_workflow_state` (`rounds`, `loads`, `items`, `kilns`, `repairReady`), `pressing_issues` (`destination = 'kiln'`), `kiln_workflow_debits` + legacy `firing_rounds`/`firing_loads` (หากมีข้อมูลเก่าในฐาน)
- **วิธีคำนวณ:**
  - `opening`: แผ่นที่เริ่มเข้าเตาก่อน `from` (`startedAt < from`) และยังไม่เอาออกจากเตา ณ `from` (`unloadedAt IS NULL || unloadedAt >= from`)
  - `received`: แผ่นที่โหลดเข้าเตาในช่วง (`startedAt` อยู่ใน `[from, to]`) — แสดงแยกที่มาในรายละเอียด: `จากชุบเคลือบ` / `บรีสจากปั๊ม` / `งานซ่อมเผาซ้ำ`
  - `deducted`: `0` (ตามโดเมน LThai ใน `GLOSSARY.md` ยอดออกเตา = ยอดเข้าเผาจริง และของเสียหลังเผาจะถูกคัดและบันทึกที่ขั้น QC)
  - `transferred`: แผ่นที่ยืนยันเอาออกจากเตาในช่วง (`unloadedAt` อยู่ใน `[from, to]`) ส่งเข้าคิว QC
  - `closing`: แผ่นที่กำลังเผาอยู่ในเตา ณ `to` (`opening + received - transferred`)
  - `liveBalance`: แผ่นที่กำลังเผาอยู่ในเตาตอนนี้ + สรุปสถานะเตา 1–8 (`ว่าง / กำลังเผา / หยุดเช็ก / ปิดใช้งาน`)
  - *คิวรอเข้าเตาที่ไม่ให้หายจากสายตา (Builder Call):* แสดงตัวเลขเสริมใน `breakdown` (และป้ายย่อยหน้าขั้น 4) คือ `breezeWaiting` (แผ่นบรีสที่เบิกจากปั๊มแล้วรอโหลดเข้าเตา) และ `repairWaiting` (แผ่น `ไม่สุก`/`แต้ม` จาก QC ที่รอซ่อมหรือพร้อมเผาซ้ำแต่ยังไม่โหลดเข้าเตา) เพื่อให้ยอดค้างทั้งโรงงานตรวจสอบได้ครบทุกแผ่นโดยไม่ทำให้สมการ "กำลังเผาในเตา" สับสน
- **Drill-down:** รายการรอบเผาในช่วง (`เตา/ราง`, วันเวลาเข้า–ออกเตา, ผลสรุปหลังเผา, จำนวนแผ่น, ตร.ม., สถานะ)

#### ขั้นที่ 5: ตรวจสอบคุณภาพ (QC) & จัดสรร/ติดตาข่าย (`qc`) — หน่วย `แผ่น` + `ตร.ม.`
- **แหล่งข้อมูล:** `kiln_workflow_state` (`rounds`, `qcDocuments`, `qcs`, `allocations`), `kiln_workflow_allocations`, `tile_mesh_entries`, `pressing_orders` (และ legacy `firing_qc`, `firing_qc_allocations`, `finished_stock_receipts`)
- **วิธีคำนวณ (ยึด `state.qcs` เป็นแหล่งเดียวสำหรับผลคัดยืนยัน และรองรับเกรดเก่า `A-`/`B`/legacy ครบถ้วน):**
  - *ข้อกำหนดทางเทคนิค (Builder Call):* ใช้ `q.at` ของ `state.qcs` (วันเวลาที่คัดจริงซึ่งระบบบังคับให้ `allocation.at >= qc.at` และเป็นแหล่งเดียวของผลคัดยืนยันทั้งจากใบ QC และข้อมูลเก่า ไม่ใช้ `entry.confirmedAt` ซ้อนกับ `state.qcs` เพื่อกันการนับซ้ำหรือการที่จัดสรรไปอยู่ก่อนผลคัด); ส่วนผลคัดร่าง (`entry.status === 'draft'` ใน `qcDocuments`) แสดงเฉพาะเป็นตัวเลขเสริม `draftPieces` ไม่ตัดยอด
  - *เกรดผ่านคัดดี (Builder Call):* รวมแผ่นดีที่จัดสรรต่อได้ทั้งหมดเป็น `passedGood = A+ + A- + B + legacy firing_qc.good_pieces` (โดยแยกแสดง `aPlus` และ `otherGrades` ใน `breakdown`) เพื่อให้ `closing` ไม่ตกหล่นแผ่นเกรด `A-`/`B`/ข้อมูลเก่า และ `passRatePct = passedGood / confirmedTotal`
  - `received`: แผ่นที่เอาออกจากเตาเข้าคิว QC ในช่วง (`unloadedAt` ใน `[from, to]`)
  - `deducted`: แผ่นจากผลคัดยืนยันในช่วง (`q.at` หรือ legacy `firing_qc.sorted_on`/`recorded_at` ใน `[from, to]`) ที่ไม่ได้ส่งต่อเป็นสินค้าดี ได้แก่:
    - `เสียเตา (waste)` (รวม legacy `firing_qc.waste_pieces`)
    - `ไม่สุก (underfired)` + `แต้ม (touchup)` (ส่งกลับเข้าคิวซ่อม/เผาซ้ำ)
  - `transferred`: แผ่นดีที่จัดสรรออกในช่วง (`allocation.at` หรือ legacy `recorded_at` ใน `[from, to]`) แยกเป็น:
    - `กันให้ออเดอร์ลูกค้า (destination = 'order')`
    - `รับเข้าสต็อกสินค้าสำเร็จ (destination = 'stock')`
  - `opening` / `closing`: คงค้างในขั้นตอน QC ณ ต้นช่วง / ปลายช่วง = **รอคัด QC** + **ผ่านคัดดีรอจัดสรร** (คงสมการ `opening + received - deducted - transferred = closing`)
  - **ตัวเลขเสริมงานติดตาข่าย (`mesh`):** ยอดติดตาข่ายเสร็จในช่วง (`tile_mesh_entries` ที่ไม่ void) และยอดรอติดตาข่ายปัจจุบัน (`allocated - completed`)
- **Drill-down:** แยกตาม `เลขที่ใบ QC / แบบกระเบื้อง / สี` (ออกเตา, คัดยืนยันแล้ว, ผ่านคัดดี A+/อื่นๆ, เสียเตา, ไม่สุก, แต้ม, จัดสรรออเดอร์, ส่งสต็อก, รอคัด/รอจัดสรร) + ตารางอาการเสีย QC 5 อันดับแรก

#### ขั้นที่ 6: สต็อกสินค้าสำเร็จ (`finished_stock`) — หน่วย `แผ่น` + `ตร.ม.`
- **แหล่งข้อมูล:** `kiln_workflow_allocations` (`destination = 'stock'`), `finished_stock_receipts` (`voided_at IS NULL`), `finished_stock_movements` (`voided_at IS NULL`)
- **วิธีคำนวณ:**
  - `opening`: ยอดคงเหลือสุทธิจากรายการทั้งหมดก่อน `from`
  - `received`: รับเข้าจาก QC (`destination = 'stock'`) + ยอดยกมาตั้งต้น (`movement_type = 'opening'`) ในช่วง `[from, to]`
  - `deducted`: `-adjustNet` จาก `movement_type = 'adjust'` ในช่วง (ปรับลดเป็นค่าบวกในช่องหัก, ปรับเพิ่มแสดงเครื่องหมายบวกชัดเจน)
  - `transferred`: เบิกจ่ายออก (`movement_type = 'out'`, ค่าบวกของ `abs(pieces_delta)`) ในช่วง `[from, to]`
  - `closing = opening + received - deducted - transferred`
  - `liveBalance`: ยอดคงเหลือสต็อกกระเบื้องสำเร็จปัจจุบัน
- **Drill-down:** แยกตาม `แบบกระเบื้อง × ดิน × สี × เกรด` (ยกมา, รับเข้า, ปรับยอด, เบิกออก, คงเหลือ)

#### ส่วนเสริม: คลังทั่วไปของโรงงาน (`general_stock`) และจุดต้องติดตาม (`alerts`)
- **คลังทั่วไป (`stock_categories`, `stock_items`, `stock_movements`):**
  - สรุปแยกตามหมวดหมู่ที่เปิดใช้งาน (`น้ำมันและเชื้อเพลิง`, `อุปกรณ์และของใช้`, `น้ำยาและสารเคมี`, `อะไหล่และซ่อมบำรุง` และหมวดที่เพิ่มเอง): จำนวนรายการเปิดใช้งาน, จำนวนรายการหมด/ใกล้หมด, จำนวนครั้งรับเข้า/เบิกออกในช่วง, และรายละเอียดสินค้าที่เคลื่อนไหวสูงสุด 10 อันดับในช่วง (พร้อมหน่วยของแต่ละสินค้า ไม่จับบวกข้ามหน่วย)
- **จุดต้องติดตามในช่วง (`alerts`):**
  1. `wasteSummary`: อัตราของเสียแต่ละขั้น (`เสียปั๊ม`, `เสียชุบ`, `เสียเตา`, `ซ่อมไม่สุก/แต้ม`)
  2. `topDefects`: 5 อาการเสีย QC สูงสุดในช่วงที่เลือก (จาก 23 อาการใน `qcDocuments`/`qcs`)
  3. `openOrders`: รายการออเดอร์ลูกค้าที่ยังขาดยอดพร้อมส่ง (`missing_pieces > 0` รวมถึงยอดรอติดตาข่าย) เรียงตามยอดที่ยังขาดมากสุด

---

## 5. สัญญา API และโครงสร้างโค้ด

### 5.1 หลังบ้าน (`apps/api/src/executive/`)
- **สิทธิ์ใหม่ใน `apps/api/src/database.ts`:**
  - `executivePermissions = { 'executive.read': 'ดูภาพรวมผู้บริหาร (รุ่นทดลอง)' }`
  - รวมเข้า `PERMISSIONS` และ `grantAdminProductionPermissions` เพื่อให้ `ผู้ดูแลระบบ` (`role_id = 1`) ได้รับอัตโนมัติ (ไม่สร้างตารางใหม่)
- **ไฟล์โมดูลใหม่:**
  - `apps/api/src/executive/time.ts` — คำนวณช่วงเวลา 24 ชม. (`+07:00`), `preset`, `previousRange`, `timeMode ('full-day' | 'intraday')`, และการ validate อินพุตวันเวลา
  - `apps/api/src/executive/metrics.ts` — ฟังก์ชันบริสุทธิ์ (pure functions) คำนวณสมการ 6 ขั้นตอน, `deltaPct`, normalization `'จ้อ' -> 'ศิลาแลง'`, และการรวม `sqm` (ทดสอบ unit test ได้ 100% โดยไม่ต้องง้อ DB)
  - `apps/api/src/executive/store.ts` — ดึงข้อมูลจาก PostgreSQL ด้วย `Promise.all` (raw clay ledger, pressing, glazing, kiln workflow + legacy, finished stock, general stock, open orders) แล้วส่งให้ `metrics.ts` ประกอบผลลัพธ์
  - `apps/api/src/executive/routes.ts` — จัดการ `GET /api/executive/overview` (ตรวจ `access.require('executive.read')`, ส่งคืน JSON พร้อม `meta.experimental = true`)
- **เชื่อมต่อใน `apps/api/src/app.ts`:** เพิ่ม `handleExecutiveRoute` ใน route dispatcher

#### นิยามแถบ KPI สรุป 4 การ์ดด้านบน (`kpis` — Builder Call)
1. **`รับวัตถุดิบดิน` (`rawClayReceivedKg`):** ยอดรับดินเข้าจริงในช่วง (`receipt`) หน่วย กก. (แสดงตันควบคู่เมื่อ ≥ 1,000 กก.)
2. **`ปั๊มได้` (`pressedPieces`):** นับเฉพาะ **ยอดปั๊มจริงจาก `pressing_entries`** ในช่วง (ไม่รวมยอดตั้งต้น `pressing_stock_sources.opening_pieces` เพื่อไม่ให้ยอดตั้งต้นไปปนกับผลงานผลิตจริง)
3. **`ผ่าน QC คัดดี` (`qcPassedGood`):** ยอดแผ่นดีจากผลคัดยืนยันในช่วง (`A+` รวมเกรดเก่า `A-`/`B`/legacy หากมี พร้อมแสดง `aPlus` และ `passRatePct`)
4. **`ยอดส่งมอบรวม` (`finishedDelivered`):** รวมทั้ง **`จัดสรรให้ออเดอร์ลูกค้า` (`orderAllocated`) + `เบิกออกสต็อกสำเร็จ` (`stockDispatched`)** พร้อมข้อความรองแยก 2 ยอดชัดเจน (`ออเดอร์ X · เบิกสต็อก Y`) เนื่องจากงานออเดอร์ลูกค้า (`OD`/`ODP`) ส่งมอบตรงจากขั้น QC โดยไม่ผ่านตารางสต็อกกระเบื้อง

### 5.2 รูปแบบผลลัพธ์ `GET /api/executive/overview`
```json
{
  "meta": {
    "experimental": true,
    "notice": "ส่วนงานผู้บริหาร (รุ่นทดลอง) — สรุปปริมาณจากข้อมูลหน้างานจริง ใช้ทดลองใช้งานเพื่อปรับปรุงต่อยอดในอนาคต (ยังไม่รวมสต็อกดินโม่แล้วและข้อมูลการเงิน)",
    "generatedAt": "2026-12-02T15:45:00+07:00",
    "clay": "all",
    "range": {
      "preset": "today",
      "from": "2026-12-02T00:00:00+07:00",
      "to": "2026-12-02T23:59:59.999+07:00",
      "previousFrom": "2026-12-01T00:00:00+07:00",
      "previousTo": "2026-12-01T23:59:59.999+07:00",
      "timeMode": "full-day",
      "intradayFallbackStages": []
    }
  },
  "kpis": {
    "rawClayReceivedKg": { "value": 0, "prev": 0, "deltaPct": 0 },
    "pressedPieces": { "value": 0, "sqm": 0, "prev": 0, "deltaPct": 0 },
    "qcPassedGood": { "value": 0, "aPlus": 0, "sqm": 0, "passRatePct": null, "prev": 0, "deltaPct": 0 },
    "finishedDelivered": { "value": 0, "orderAllocated": 0, "stockDispatched": 0, "sqm": 0, "prev": 0, "deltaPct": 0 }
  },
  "stages": {
    "rawClay": { "...StageMetric", "unit": "kg", "gapNote": "ยังไม่มีการบันทึกสต็อกดินโม่แล้ว (กก.)" },
    "pressing": { "...StageMetric", "unit": "pieces", "breakdown": { "pressedOnly": 0, "openingAdded": 0, "toGlazing": 0, "toKilnBreeze": 0, "liveResting": 0, "liveReady": 0 } },
    "glazing": { "...StageMetric", "unit": "pieces", "breakdown": { "issuedGross": 0, "reversed": 0, "pressingWaste": 0, "glazingWaste": 0, "glazedGood": 0, "waitingGlaze": 0, "waitingKiln": 0, "waitingConfirmPieces": 0 } },
    "kiln": { "...StageMetric", "unit": "pieces", "breakdown": { "fromGlazing": 0, "fromBreeze": 0, "fromRepair": 0, "breezeWaiting": 0, "repairWaiting": 0, "kilnStatus": { "idle": 0, "firing": 0, "paused": 0, "disabled": 0 } } },
    "qc": { "...StageMetric", "unit": "pieces", "breakdown": { "passedGood": 0, "aPlus": 0, "otherGrades": 0, "waste": 0, "underfired": 0, "touchup": 0, "toOrder": 0, "toStock": 0, "draftPieces": 0, "passRatePct": null, "meshCompleted": 0, "meshWaiting": 0 } },
    "finishedStock": { "...StageMetric", "unit": "pieces", "breakdown": { "fromQc": 0, "opening": 0, "adjustNet": 0, "dispatched": 0 } }
  },
  "drilldowns": {
    "rawClay": [],
    "pressing": [],
    "glazing": [],
    "kiln": [],
    "qc": [],
    "finishedStock": []
  },
  "alerts": {
    "wasteSummary": [],
    "topDefects": [],
    "openOrders": []
  },
  "generalStock": {
    "categories": [],
    "lowStockItems": [],
    "topMovements": []
  }
}
```

### 5.3 หน้าเว็บ (`apps/web/src/components/executive/` & `apps/web/src/lib/executive.ts`)
ยึดแนวทาง **`ui-ux-pro-max`**, **[`MASTER.md`](file:///d:/LThai-ag-fortest/design-system/lthai/MASTER.md)**, และ **`vercel-react-best-practices`**:

- **การแยกไฟล์โมดูลหน้าเว็บ:**
  - `apps/web/src/lib/executive.ts` — types, ตัวช่วยคำนวณช่วงเวลา 24 ชม. (ไทย `+07:00`), ตัวจัดรูปแบบตัวเลข (`กก. / ตัน`, `แผ่น / ตร.ม.`, `%`), และตัวสร้างไฟล์ **CSV (UTF-8 BOM `\uFEFF`)** + unit tests
  - `apps/web/src/components/executive/panel.tsx` — หน้าหลัก (จัดการ state แท็บ, ช่วงเวลา, ตัวกรองดิน, fetch แบบยกเลิกคำขอเก่าด้วย `AbortController` เพื่อกัน race condition, และส่งออก CSV)
  - `apps/web/src/components/executive/time-bar.tsx` — แถบควบคุมช่วงเวลา 24 ชม. + ปุ่ม `<` / `>` + โหมดกำหนดเองด้วย `Clock24hField` + ตัวกรองประเภทดิน
  - `apps/web/src/components/executive/pipeline-section.tsx` — สายพานสมการปริมาณ 6 ขั้นตอน + แถบคั่นรอยต่อดินโม่ + แผงขยายเจาะรายละเอียด (`DrilldownPanel` พร้อมช่องค้นหาเร็ว ใช้ `useDeferredValue` ตาม `vercel-react-best-practices`)
  - `apps/web/src/components/executive/insights-section.tsx` — บล็อก 3 การ์ดจุดต้องติดตาม (`สัดส่วนของเสีย`, `5 อาการเสีย QC`, `ออเดอร์ค้างส่ง`) + บล็อกสรุปคลังทั่วไป + แผงอธิบายแท็บ **`การเงินและต้นทุน (เตรียมรองรับระยะถัดไป)`**
- **การเชื่อมต่อ Sidebar (`apps/web/src/components/workspace.tsx` & `apps/web/src/lib/model.ts`):**
  - เพิ่มกลุ่มเมนูแรก **`executive`** (`สำหรับผู้บริหาร`, สี `--nav-group-executive` ที่ผ่าน WCAG AA ≥ 4.5:1 ทั้ง Light/Dark) พร้อมรายการ **`ภาพรวมผู้บริหาร`** ที่มีป้ายเล็ก **`ทดลอง`** (`aria-label` ชัดเจน) และไอคอน SVG เส้นบาง `18px`
  - ให้สิทธิ์ `executive.read` เปิดเมนูนี้ได้ (ไม่บังคับสิทธิ์โมดูลอื่น)
- **มาตรฐาน UI/UX ที่บังคับใช้ (`ui-ux-pro-max` + `MASTER.md`):**
  1. **ปุ่มส่งออก CSV เห็นชัดตามคำขอผู้ใช้:** คลาส `.exec-export-btn` ขนาด **`min-height: 44px`**, **`padding: 10px 20px`**, ฟอนต์ `15px` ตัวหนา `700`, สีเน้น Primary (`.button.primary`) พร้อมไอคอนดาวน์โหลด SVG `18px` (`aria-hidden="true"`) และข้อความ **`ส่งออก CSV สรุปช่วงนี้`** วางตำแหน่งเด่นด้านขวาบนของหัวหน้าจอ (มีสถานะ disabled ชัดเจนขณะโหลดข้อมูล)
  2. **ย้ำสถานะ "รุ่นทดลอง" อย่างสุภาพและชัดเจน:** ป้าย `รุ่นทดลอง` ข้างหัวข้อ `<h1>` + `InlineAlert` โทน `info` ใต้หัวหน้าจอระบุว่าอยู่ในช่วงทดลองและจะมีการปรับปรุงต่อในอนาคต
  3. **การอ่านตัวเลขแบบลดความล้าสายตา:** ทุกตัวเลขใช้ `font-variant-numeric: tabular-nums` ชิดขวา, ฟอนต์ฐาน `15px` (ข้อความรอง ≥ `13.5px`), ป้ายเปอร์เซ็นต์เทียบช่วงก่อนใช้ **ลูกศร SVG + ข้อความ + สีอ่อนขอบบาง** ไม่พึ่งสีอย่างเดียว
  4. **ไม่เกิด Layout Shift / Waterfalls (`vercel-react-best-practices`):** โหลดข้อมูลใน 1 HTTP call, แสดง skeleton/loading indicator โดยไม่กระชากแถบควบคุมเวลา, แยก component เพื่อลด re-render (`rerender-memo` / `rerender-derived-state-no-effect`), และไม่สร้าง inline component ใน render
  5. **Responsive & Accessibility:** รองรับ Desktop `1440px`/`1280px`, Tablet `768px`, และ Mobile `375px` โดยไม่มีการล้นแนวนอน, ผ่าน WCAG AA ≥ 4.5:1 ทั้ง Light และ Dark Mode, รองรับ `:focus-visible`, `aria-expanded` บนแถวขยายรายละเอียด, และ `prefers-reduced-motion: reduce`

---

## 6. จุดต่อยอดในอนาคต (Future Extension Roadmap — บันทึกไว้เพื่อพัฒนาต่อ)

### 6.1 ระบบการเงินและต้นทุน (เป้าหมายระยะถัดไปที่ผู้ใช้แจ้งไว้)
เมื่อผู้ใช้พร้อมขยายส่วนการเงิน สามารถต่อยอดเข้ากับหน้าผู้บริหารได้ทันทีโดยไม่รื้อโครงสร้างเดิม:
1. **สิทธิ์:** เพิ่ม `executive.finance.read` แยกจาก `executive.read` เพื่อควบคุมการเห็นตัวเลขเงิน/กำไรแยกจากผู้ดูปริมาณผลิต
2. **แท็บ UI:** ปลดล็อกแท็บที่ 2 **`การเงินและต้นทุน`** ใน `ExecutivePanel` โดยใช้แถบควบคุมช่วงเวลา 24 ชม. และตัวกรองประเภทดินชุดเดียวกัน
3. **จุดเชื่อมโยงข้อมูล (Foreign Keys / Event Links) ในแต่ละขั้น:**
   - **วัตถุดิบดิน:** ผูก `ราคาต่อกก. / ค่าขนส่ง` เข้ากับ `raw_clay_documents` (ใบรับดิน) → คำนวณต้นทุนดินรับเข้าและมูลค่าดินที่เบิกเข้าโม่ตามช่วงเวลา
   - **คลังทั่วไป (เชื้อเพลิง/เคมี/อะไหล่):** ผูก `ต้นทุนต่อหน่วย` เข้ากับ `stock_movements` (`in`/`out`) → คำนวณค่าเชื้อเพลิงเตาเผาและวัสดุสิ้นเปลืองในช่วงเวลา
   - **ค่าแรงการผลิต:** ผูกอัตราค่าแรงรายแผ่น/รายวันเข้ากับ `pressing_entries`, `glazing_batches`, `qcDocuments` (ซึ่งเก็บ `employee_id` ไว้ครบแล้ว)
   - **รายรับและมูลค่าสต็อก:** ผูกราคาขายต่อแผ่น/ตร.ม. เข้ากับ `pressing_orders` และ `finished_stock_movements` (`out`) → สรุปรายรับเทียบต้นทุนและมูลค่าของเสียแต่ละขั้นเป็นตัวเงิน
4. **การปรับปรุงรุ่นทดลองส่วนปริมาณ:** เตรียมจุดเสียบขั้น **`ดินโม่แล้ว (กก.)`** ระหว่างขั้น 1 กับขั้น 2, เพิ่มมุมมองกราฟแนวโน้มรายวัน/รายเดือน, และฟอร์มพิมพ์สรุป A4/PDF เมื่อรูปแบบที่ผู้บริหารใช้งานจริงนิ่งแล้ว

---

## 7. ข้อตัดสินใจที่มอบหมายให้ผู้พัฒนา (Left to Builder) และแผนทดสอบ/QA

- **ผู้พัฒนาตัดสินใจรายละเอียดย่อยได้เอง:** ชื่อ CSS class ภายใน prefix `.exec-*`, รูปแบบคอลัมน์ในไฟล์ CSV (ต้องครบทั้งสรุป 6 ขั้นตอน + รายละเอียดช่วงเวลา/ประเภทดิน + สรุปคลังทั่วไป พร้อม UTF-8 BOM), และจำนวนแถวสูงสุดที่แสดงในตาราง drill-down ก่อนกรองด้วยช่องค้นหา
- **การทดสอบและ QA ตาม `AGENTS.md`:**
  1. Unit & integration tests ฝั่ง API (`apps/api/tests/executive.test.ts`): ตรวจความถูกต้องของสมการ `opening + received - deducted - transferred = closing` ทั้ง 6 ขั้น, กติกา `full-day` vs `intraday`, การแปลง `'จ้อ' -> 'ศิลาแลง'`, การเทียบช่วงก่อนหน้า, และสิทธิ์ `401/403`
  2. Unit tests ฝั่งเว็บ (`apps/web/tests/executive.test.ts`): ตรวจการคำนวณช่วงเวลา 24 ชม., การสร้าง CSV (UTF-8 BOM + escape comma/quote), และคง static guard ห้าม `<input type="datetime-local">` / `window.alert`
  3. ตั้งชุด Docker QA แยกจากฐานสำรองสดของ `lthai` ตามขั้นตอนใน `AGENTS.md` (ห้ามเขียนข้อมูลทดสอบลง `lthai` และห้ามแตะ `main`) พร้อมตรวจเบราว์เซอร์จริงทั้ง Light/Dark Mode, Desktop `1440px`, Mobile `375px`, การเลือกช่วงเวลา 24 ชม., และปุ่มส่งออก CSV

---

## 8. การอัปเกรดรุ่นทดลอง 1.1 (Experimental v1.1 — 3 ธันวาคม 2026)

ตามข้อสรุป Q1–Q5 ของผู้ใช้ เพิ่มความสามารถด้านการวิเคราะห์ภาพและประสบการณ์ใช้งานโดยไม่เพิ่มตารางฐานข้อมูลและไม่เพิ่ม dependency ภายนอก:

1. **ชุดกราฟวิเคราะห์ 3 ตัว (Pure Interactive SVG — 0 KB external chart bundle):**
   - **กราฟเส้นพร้อมพื้นที่ไล่สี (Production Trend Area/Line Chart):** เปรียบเทียบ `ปั๊มได้`, `ผ่าน QC คัดดี`, และ `ยอดส่งมอบรวม` แบ่งแกนเวลาอัตโนมัติตามช่วง (`วันนี้/กำหนดเองรายวัน` = รายชั่วโมง 24 ชม. `00:00–23:00`, `สัปดาห์/เดือน` = รายวัน, `ไตรมาส/ปี` = รายเดือน) พร้อม hover tooltip ดูยอดทุกจุด
   - **กราฟโดนัทคุณภาพ QC (QC Quality Donut):** แสดงสัดส่วน `ผ่านคัดดี`, `เสียเตา`, `ไม่สุก`, และ `แต้มซ่อม` พร้อม `% ผ่าน` กลางวง
   - **กราฟโดนัทสัดส่วนประเภทดิน (Clay Mix Donut):** แสดงสัดส่วนยอดผลิตแยก `ดินแดง / ดินขาว / ศิลาแลง / ดินสี` พร้อมคลิกเพื่อกรองทั้งหน้าได้ทันที
2. **สไตล์ Refined Glassmorphism บนโทนถนอมสายตา (`MASTER.md`):**
   - พื้นหลัง Soft Ambient Mesh Gradient อ่อนๆ + การ์ด `backdrop-filter: blur(14px)` ขอบไฮไลต์ 1px และเงาลึกนุ่มทั้ง Light และ Dark Mode โดยรักษา contrast ตัวอักษร ≥ 4.5:1 (WCAG AA) และรองรับ `prefers-reduced-motion`
3. **ส่วนหัวแบบเรียลไทม์และป้ายความน่าเชื่อถือตามข้อเท็จจริงจริง (Factual Badges Only — ไม่ใช้คำโฆษณาเกินจริง):**
   - ป้าย **`รุ่นทดลอง 1.1`** + 3 ป้ายข้อเท็จจริง: `ดึงข้อมูลจากฐานผลิตจริง · อัปเดต HH:MM น.`, `สรุปยอด 6 ขั้นตอน (อ่านอย่างเดียว)`, และ `เวลาไทย 24 ชม. (+07:00)` + แถบสถานะเตาเผาสด (ว่าง / กำลังเผา / หยุดเช็ก / ปิดใช้งาน) + ปุ่มใหญ่เห็นชัด `ส่งออก CSV สรุปช่วงนี้`
   - การ์ด KPI 4 ช่องแบบ Glassmorphism พร้อมไอคอน SVG เฉพาะแต่ละขั้น + มินิกราฟเส้น (Sparkline)
4. **อัปเดตสดแบบประหยัดภาระเครื่องและฐานข้อมูล (Low-Overhead Live Refresh):**
   - ฝั่งเว็บ: สวิตช์ `อัปเดตอัตโนมัติ (60 วิ)` ที่ **หยุดยิงคำขอทันทีเมื่อพับแท็บเบราว์เซอร์ (`visibilityState !== 'visible'`) หรืออยู่แท็บการเงิน**, ไม่ยิงซ้อนขณะกำลังโหลด, และกดปิด/เปิดหรือกด `โหลดล่าสุด` ได้ตลอดเวลา
   - ฝั่งเซิร์ฟเวอร์: เพิ่ม **Server Read Cache ระยะสั้น (TTL 15 วินาที, สูงสุด 32 รายการต่อ pool)** ในหน่วยความจำของ `store.ts` (ข้ามแคชทันทีเมื่อส่ง `?refresh=1` จากปุ่ม `โหลดล่าสุด`) เพื่อลดภาระคิวรี PostgreSQL เมื่อเปิดดูพร้อมกันหลายจอหรือสลับตัวกรองกลับไปมา
5. **ตารางวิเคราะห์สมการ 6 ขั้นตอนแบบ Glassmorphism (Desktop Table → Mobile Cards):**
   - บน Desktop แสดงทั้ง 6 ขั้นเป็นตารางวิเคราะห์แนวคอลัมน์ตรงกัน (`ขั้นตอน | ยกมา | +ได้มา | −เสีย/ปรับ | −ส่งต่อ | =คงเหลือ | เทียบช่วงก่อน | รายละเอียด`) พร้อมแถบรอยต่อ `ดินโม่แล้ว` และ `คิวรอเข้าเตา` และคลิกแถวเพื่อกางตารางเจาะรายละเอียดด้านล่าง; บนจอมือถือ (`≤ 920px`) ยุบเป็นการ์ดอัตโนมัติไม่ล้นแนวนอน
