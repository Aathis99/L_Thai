# ออกแบบระบบศูนย์รวมสต็อกโรงงาน (Centralized Stock Hub)

วันที่: 2 ธันวาคม 2026  
สาขาพัฒนา: `new_feature`  
สถานะ: ผ่านการตรวจทานกับโค้ดและสคีมาฐานข้อมูลจริง (Builder Check) พร้อมรอการอนุมัติ  
อ้างอิง: [GLOSSARY.md](../../../GLOSSARY.md), [docs/erp.md](../../erp.md), [ADR 0013](../../adr/0013-centralized-stock-hub-and-inventory-ledger.md), [MASTER.md](../../../design-system/lthai/MASTER.md)

---

## 1. เป้าหมายและขอบเขต

ยกระดับเมนู `สต็อก` ให้เป็นศูนย์รวมสต็อกของโรงงานที่ใช้งานง่าย ค้นหาเร็ว แยกหมวดหมู่ชัดเจน แสดงตารางพร้อมภาพสินค้า (**แบบที่ 2**) และบันทึกประวัติผู้ขอเบิก/ผู้นำเข้าครบทุกครั้ง:

1. **ภาพรวมสต็อก (`overview`)** *(แสดงเมื่อมีสิทธิ์ `stock.read`)*: การ์ด KPI 4 ช่อง (รายการทั้งหมดที่เปิดใช้งาน, ใกล้หมด, หมดสต็อก, ความเคลื่อนไหววันนี้), การ์ดสรุปทุกหมวด รวมถึงการ์ดสรุปแบบอ่านอย่างเดียวของ `วัตถุดิบดิน` (เมื่อมี `raw_clay.read`) และ `สต็อกดินปั๊ม` (เมื่อมี `pressing.read`), และตารางแจ้งเตือนรายการที่เปิดใช้งานซึ่งหมดสต็อกหรือใกล้หมด โดยกด `+ รับเข้า` ได้ทันที
2. **สต็อกกระเบื้อง — สินค้าสำเร็จ (`finished`)** *(แสดงเมื่อมี `stock.read` หรือ `finishing.read`)*: ยอดคงเหลือสุทธิจาก QC + ยอดปรับ/ยอดยกมา − ยอดเบิกออก พร้อมภาพตัวอย่างสีจาก `ชาร์ตสี` อัตโนมัติ, ช่องค้นหาและตัวกรอง (ประเภทดิน/สี/เกรด), ปุ่ม `− เบิกออก` (ระบุผู้ขอเบิกจากพนักงาน แผนก วัตถุประสงค์/อ้างอิง), ปุ่ม `ปรับยอดตรวจนับ` และ `+ ตั้งยอดยกมา`
3. **สต็อกดินปั๊ม (`pressed`)** *(แสดงเมื่อมี `pressing.read`)*: แสดง `PressingPanel stockOnly` ตามเดิม
4. **คลังทั่วไปของโรงงาน (แท็บแยกตามหมวดหมู่แบบยืดหยุ่น)** *(แสดงเมื่อมี `stock.read`)*: ตั้งต้น 4 หมวด (`น้ำมันและเชื้อเพลิง`, `อุปกรณ์และของใช้`, `น้ำยาและสารเคมี`, `อะไหล่และซ่อมบำรุง`) และเพิ่ม/แก้ไข/จัดลำดับ/ปิดใช้งานหมวดหมู่ได้เอง
5. **ประวัติรับ–เบิก (`history`)** *(แสดงเมื่อมี `stock.read`)*: รวมประวัติรับเข้า เบิกออก ปรับยอด และรายการยกเลิกของทั้งคลังทั่วไปและสต็อกกระเบื้อง ค้นหาและกรองตามประเภท/หมวดหมู่/พนักงานได้

### นอกขอบเขตของรอบนี้
- ยังไม่ทำระบบราคาต่อหน่วย มูลค่าสต็อก ใบขอซื้อ (PR/PO) หรือคิวอนุมัติเบิก 2 ขั้นตอน (ตัดยอดทันทีใน 1 ขั้นตอน)
- ไม่ย้ายหน้า `รับดินและวัตถุดิบ` มารวมฟอร์มแก้ไข (คงเมนูเดิมและแสดงเฉพาะสรุปอ่านอย่างเดียวในภาพรวม)

---

## 2. แผนผังข้อมูลและฐานข้อมูล (PostgreSQL Schema)

เพิ่มโมดูล `apps/api/src/stock/` และเรียก `migrateStock(db)` ต่อท้าย `migrateRawClay(db)` ใน `apps/api/src/database.ts` (ทุกตารางสร้างแบบ `CREATE TABLE IF NOT EXISTS` ปลอดภัยต่อฐานข้อมูลเดิม):

### 2.1 ตารางคลังทั่วไป (`stock_*`)

1. **`stock_categories`**
   - `id SERIAL PRIMARY KEY`
   - `code TEXT NOT NULL` — unique case-insensitive (`stock_categories_code_unique ON stock_categories(lower(code))`)
   - `name TEXT NOT NULL` — unique case-insensitive (`stock_categories_name_unique ON stock_categories(lower(name))`)
   - `description TEXT NOT NULL DEFAULT ''`
   - `sort_order INTEGER NOT NULL DEFAULT 100`
   - `active BOOLEAN NOT NULL DEFAULT true`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - **Seed เริ่มต้น (รันครั้งเดียว บันทึกใน `data_migrations` คีย์ `'stock_default_categories_v1'`):**
     - `FUEL` · `น้ำมันและเชื้อเพลิง` (`sort_order = 10`)
     - `SUPPLIES` · `อุปกรณ์และของใช้` (`sort_order = 20`)
     - `CHEMICALS` · `น้ำยาและสารเคมี` (`sort_order = 30`)
     - `PARTS` · `อะไหล่และซ่อมบำรุง` (`sort_order = 40`)

2. **`stock_items`**
   - `id SERIAL PRIMARY KEY`
   - `category_id INTEGER NOT NULL REFERENCES stock_categories(id)`
   - `code TEXT NOT NULL` — unique case-insensitive (`stock_items_code_unique ON stock_items(lower(code))`). หากผู้ใช้เว้นว่าง ระบบสร้างอัตโนมัติใน transaction เป็น `<CAT_CODE>-001` โดยหาเลขต่อท้ายจำนวนเต็มสูงสุดของ `<CAT_CODE>-(\d+)` แล้ว `+ 1` เติมศูนย์ให้ครบ 3 หลัก
   - `name TEXT NOT NULL`
   - `tags TEXT NOT NULL DEFAULT ''` — หมวดย่อย/คำค้นหา เช่น `"ไม้กวาด, ทำความสะอาด"`
   - `unit TEXT NOT NULL` — หน่วยนับ เช่น `ชิ้น`, `อัน`, `ลิตร`, `แกลลอน`, `ถัง`, `กล่อง`, `คู่`, `กก.` หรือกำหนดเอง
   - `quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (quantity >= 0)`
   - `min_quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (min_quantity >= 0)`
   - `location TEXT NOT NULL DEFAULT ''` — จุดเก็บ/ชั้นวาง
   - `note TEXT NOT NULL DEFAULT ''`
   - `active BOOLEAN NOT NULL DEFAULT true`
   - `created_by INTEGER REFERENCES users(id)`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - Index: `stock_items_category_idx ON stock_items(category_id, active)`

3. **`stock_item_images`** (0–1 รูปต่อ 1 รายการ, เก็บ WebP ใน PostgreSQL)
   - `item_id INTEGER PRIMARY KEY REFERENCES stock_items(id) ON DELETE CASCADE`
   - `content_type TEXT NOT NULL DEFAULT 'image/webp'`
   - `image_data BYTEA NOT NULL`
   - `byte_size INTEGER NOT NULL`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - อัปโหลดผ่าน `PUT /api/stock/items/:id/image` (binary raw body ≤ 8 MiB, `content-encoding: identity`, รับเฉพาะ JPEG/PNG/WebP ภาพนิ่ง ตรวจสอบ `apng`/`acTL` เหมือน `raw-clay/images.ts`), บีบอัดด้วย Sharp (`autoOrient().resize(1200, 1200, { fit: 'inside', withoutEnlargement: true }).webp({ quality })`, พยายามลดคุณภาพ `85 → 75 → 65` ให้ ≤ 512 KiB)

4. **`stock_movements`** (บัญชีเคลื่อนไหวคลังทั่วไป — ไม่ลบแถว)
   - `id SERIAL PRIMARY KEY`
   - `item_id INTEGER NOT NULL REFERENCES stock_items(id)`
   - `movement_type TEXT NOT NULL CHECK (movement_type IN ('in', 'out', 'adjust'))`
   - `quantity_delta NUMERIC(14,3) NOT NULL` — ค่าบวกสำหรับ `in`, ค่าลบสำหรับ `out`, ค่าบวก/ลบไม่เท่ากับ 0 สำหรับ `adjust`
   - `balance_after NUMERIC(14,3) NOT NULL` — ยอดคงเหลือ ณ ขณะบันทึก (snapshot สำหรับแสดงผลเท่านั้น ไม่ใช้คำนวณย้อนยอด)
   - `occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `employee_id INTEGER REFERENCES employees(id)` — ผู้ขอเบิก/ผู้นำเข้า/ผู้ตรวจนับ (`NULL` ได้เฉพาะกรณี `ยอดตั้งต้น`)
   - `department TEXT NOT NULL DEFAULT ''` — แผนก (ดึงอัตโนมัติจากพนักงานและแก้ได้ตอนบันทึก)
   - `reference TEXT NOT NULL DEFAULT ''`
   - `note TEXT NOT NULL DEFAULT ''` — บังคับกรอกเมื่อ `movement_type = 'adjust'`
   - `recorded_by INTEGER NOT NULL REFERENCES users(id)`
   - `recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `voided_at TIMESTAMPTZ`
   - `voided_by INTEGER REFERENCES users(id)`
   - `void_reason TEXT NOT NULL DEFAULT ''`
   - Indexes: `stock_movements_item_idx ON stock_movements(item_id, occurred_at DESC, id DESC)`, `stock_movements_occurred_idx ON stock_movements(occurred_at DESC, id DESC)`

### 2.2 ตารางเคลื่อนไหวสต็อกกระเบื้อง (`finished_stock_movements`)

รองรับการเบิกออก ปรับยอดตรวจนับ และตั้งยอดยกมากระเบื้อง โดยไม่แก้ไขตารางรับเข้าของ QC เดิม:

- `id SERIAL PRIMARY KEY`
- `product_id INTEGER REFERENCES tile_products(id)` *(nullable เพื่อรองรับข้อมูลเดิม)*
- `type_id INTEGER NOT NULL REFERENCES pressing_types(id)`
- `clay TEXT NOT NULL CHECK (clay IN ('แดง','ขาว','ศิลาแลง','สี'))` *(ตาม `GLOSSARY.md` ห้ามใช้คำว่า `จ้อ`)*
- `color_id INTEGER` *(ไม่ผูก FK กับ `color_chart_entries` เพื่อให้ตรงกับ `finished_stock_receipts` / `kiln_workflow_allocations` และรองรับสีที่เคยถูกลบในข้อมูลเก่า; ตรวจว่าสีมีอยู่จริงเฉพาะเมื่อทำ `opening`)*
- `color_name TEXT` *(normalize สตริงว่าง `''` เป็น `NULL` เสมอ)*
- `grade TEXT` *(normalize สตริงว่าง `''` เป็น `NULL` เสมอ)*
- `movement_type TEXT NOT NULL CHECK (movement_type IN ('opening', 'out', 'adjust'))`
- `pieces_delta INTEGER NOT NULL CHECK (pieces_delta <> 0)` — `> 0` สำหรับ `opening`, `< 0` สำหรับ `out`, `!= 0` สำหรับ `adjust`
- `occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `employee_id INTEGER REFERENCES employees(id)`
- `department TEXT NOT NULL DEFAULT ''`
- `reference TEXT NOT NULL DEFAULT ''`
- `note TEXT NOT NULL DEFAULT ''` — บังคับกรอกเมื่อ `adjust`
- `recorded_by INTEGER NOT NULL REFERENCES users(id)`
- `recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `voided_at TIMESTAMPTZ`
- `voided_by INTEGER REFERENCES users(id)`
- `void_reason TEXT NOT NULL DEFAULT ''`
- Index: `finished_stock_movements_occurred_idx ON finished_stock_movements(occurred_at DESC, id DESC)`

### 2.3 กฎความถูกต้องของยอดคงเหลือ (Invariants & Precision)
- **ความแม่นยำของตัวเลข `NUMERIC(14,3)`:** เนื่องจาก `pg` คืนค่า `NUMERIC` และ `BIGINT` เป็น `string` การคำนวณฝั่ง API ทั้งหมดทำด้วยจำนวนเต็มระดับมิลลิหน่วย (`Math.round(val * 1000)` พร้อมตรวจไม่เกินทศนิยม 3 ตำแหน่ง) และส่งค่าใน JSON เป็น `number` (`::double precision` / `::integer`) เพื่อป้องกัน bug ต่อสตริงหรือ floating-point drift
- **คลังทั่วไป (`stock_items.quantity`):**
  - `POST /api/stock/items`: รองรับ `opening_quantity >= 0` (ทศนิยมไม่เกิน 3 ตำแหน่ง); ถ้า `> 0` จะบันทึก `stock_movements` แถวแรก (`movement_type = 'in'`, `employee_id = NULL`, `reference = 'ยอดตั้งต้น'`) ทันที (และทำให้ `movement_count = 1`)
  - `in`: `quantity > 0` → `newQty = current + quantity`
  - `out`: `quantity > 0` และ `quantity <= current` (ห้ามติดลบ → `409 Conflict` พร้อมแจ้งยอดคงเหลือจริง)
  - `adjust`: กรอก `actual_quantity >= 0` + เหตุผลบังคับ (`note`) → `delta = actual_quantity - current` (ถ้า `delta === 0` คืน `400` แจ้งว่ายอดตรงอยู่แล้ว)
  - `void`: เฉพาะรายการที่ `voided_at IS NULL`, บังคับ `reason`, คำนวณ `revertedQty = current - quantity_delta` — ถ้า `< 0` คืน `409 Conflict` (`ไม่สามารถยกเลิกรายการนี้ได้ เพราะจะทำให้ยอดคงเหลือติดลบ`)
  - **ลบถาวร vs ปิดใช้งาน:** `DELETE /api/stock/items/:id` ลบได้เฉพาะเมื่อ `NOT EXISTS (SELECT 1 FROM stock_movements WHERE item_id=$1)` ถ้ามีประวัติแล้วคืน `409 Conflict` และใช้การปิดใช้งาน (`active = false`) แทน
- **สต็อกกระเบื้อง (`finished_stock`):**
  - คีย์จัดกลุ่ม SKU ตรงกับ `finishedStockTotals`: `(product_id ?? null, type_id, clay, color_id ?? null, color_name ?? null, grade ?? null)`
  - ยอดคงเหลือสุทธิของกลุ่ม = `SUM(active QC receipts จาก finished_stock_receipts & kiln_workflow_allocations destination='stock') + SUM(active finished_stock_movements.pieces_delta)`
  - `out`, `adjust`, `opening`, `void` ตรวจไม่ให้ยอดสุทธิติดลบภายใน transaction (`pg_advisory_xact_lock(20261109)`)
  - **ป้องกัน QC แก้ยอดรับสต็อกจนติดลบ:** เพิ่มฟังก์ชันร่วม `assertFinishedStockNonNegative(db)` เรียกใน `apps/api/src/kiln-workflow/store.ts` (`saveWorkflow` หลัง `projectAllocations`) และ `apps/api/src/finishing/qc.ts` (`voidReceipt`) เพื่อบล็อก (`409 Conflict`) หากการลดยอดจัดสรรเข้าสต็อกใน QC จะทำให้ยอดกระเบื้องสุทธิติดลบเพราะถูกเบิกออกไปแล้ว
  - **ป้องกันการลบ `pressing_types` ที่ถูกอ้างอิง:** เพิ่มเช็ก `EXISTS (SELECT 1 FROM finished_stock_movements WHERE type_id=$1)` ใน `apps/api/src/pressing/catalog.ts` (`removeType`) เพื่อให้ปิดใช้งานแทนลบติด FK
- **สถานะ KPI และการแจ้งเตือน:**
  - คำนวณเฉพาะรายการที่เปิดใช้งาน (`active = true`) เท่านั้น
  - `out` (`quantity === 0`) และ `low` (`quantity > 0 && min_quantity > 0 && quantity <= min_quantity`) แยกกันชัดเจนไม่ซ้ำซ้อนในการ์ด KPI และแสดงรวมในตารางแจ้งเตือนของหน้าภาพรวมโดยเรียง `หมดสต็อก` ขึ้นก่อน `ใกล้หมด`

---

## 3. สิทธิ์การใช้งาน (2 ระดับตาม Q7)

เพิ่ม `stockPermissions` ใน `apps/api/src/database.ts` และรวมเข้า `PERMISSIONS` + `grantAdminProductionPermissions` (บทบาทผู้ดูแลระบบ `id=1` ได้รับอัตโนมัติ):

| รหัสสิทธิ์ | ชื่อแสดงในหน้าบทบาท | ความสามารถ |
|---|---|---|
| `stock.read` | `ดูสต็อกและประวัติ` | เปิดเมนู `สต็อก`, ดูภาพรวม, ค้นหาคลังทั่วไปและสต็อกกระเบื้อง, ดูประวัติรับ–เบิก |
| `stock.manage` | `จัดการสต็อก รับเข้า–เบิกออก และปรับยอด` | เพิ่ม/แก้/ปิดใช้งานรายการและหมวดหมู่, อัปโหลด/ลบรูป, รับเข้า, เบิกออก, ปรับยอด, ยกเลิกรายการ (ต้องมีควบคู่ `stock.read` ตามมาตรฐาน `routeAccess('stock.read').mutate('stock.manage', ...)`) |

หมายเหตุความเข้ากันได้:
- เพิ่ม `has(permission: string): boolean` ใน `SessionRouteAccess` (`apps/api/src/app.ts`) เพื่อรองรับเงื่อนไข `stock.read || finishing.read` อย่างสะอาด
- ผู้ใช้เดิมที่มีเฉพาะ `pressing.read` ยังเข้าเมนู `สต็อก` → แท็บ `สต็อกดินปั๊ม` ได้โดยไม่ยิง `/api/stock/state`
- ผู้ใช้เดิมที่มีเฉพาะ `finishing.read` ยังเข้าเมนู `สต็อก` → แท็บ `สต็อกกระเบื้อง` ได้ โดย `/api/stock/state` จะส่งเฉพาะส่วน `finished_*` และตัดข้อมูลคลังทั่วไป/พนักงานออกทั้งหมด (redacted)

---

## 4. API Endpoints (`/api/stock/*`)

เชื่อมต่อ `handleStockRoute` ใน `apps/api/src/app.ts` และเพิ่ม `STOCK_ITEM_IMAGE_PATH = /^\/stock\/items\/([^/]+)\/image$/` ในเงื่อนไข `imageUpload` คู่กับ `COLOR_CHART_IMAGE_PATH`:

| Method & Path | สิทธิ์ | หน้าที่ |
|---|---|---|
| `GET /api/stock/state` | `stock.read` หรือ `finishing.read` | คืน `finished_balances` (พร้อม `has_color_image`, `color_image_etag` จาก `md5(image_bytes)`), `finished_receipts`, `finished_movements`, `tile_types`, `color_chart_options`, `tile_products`; และเฉพาะเมื่อมี `stock.read` จะคืน `categories`, `items` (พร้อม `has_image`, `image_updated_at`, `movement_count`), `employees` (`WHERE active = 1 AND archived = 0`, เฉพาะ `id, code, prefix, first_name, last_name, department` ไม่ส่งเลขบัตร/ประกันสังคม), `movements` (ล่าสุด 300), `summary` และ `pressing_summary` (เมื่อมี `pressing.read`) |
| `GET /api/stock/movements` | `stock.read` | ค้นหาประวัติรับ–เบิกฝั่ง server (`scope=all\|general\|finished`, `type`, `category_id`, `q`, `include_voided`, `limit`) |
| `POST /api/stock/categories` | `stock.manage` | เพิ่มหมวดหมู่ใหม่ |
| `PUT /api/stock/categories/:id` | `stock.manage` | แก้ไขชื่อ/รหัส/คำอธิบาย/ลำดับ/สถานะเปิด–ปิดหมวดหมู่ |
| `DELETE /api/stock/categories/:id` | `stock.manage` | ลบหมวดหมู่เฉพาะเมื่อไม่มีรายการผูกอยู่ |
| `POST /api/stock/items` | `stock.manage` | เพิ่มรายการสินค้าใหม่ (สร้างรหัสอัตโนมัติถ้าเว้นว่าง และสร้าง movement ยอดตั้งต้นถ้า `opening_quantity > 0`) |
| `PUT /api/stock/items/:id` | `stock.manage` | แก้ไขข้อมูลสินค้าและเปิด/ปิดใช้งาน |
| `DELETE /api/stock/items/:id` | `stock.manage` | ลบถาวรเฉพาะเมื่อยังไม่มีประวัติเคลื่อนไหว (`409` ถ้ามีประวัติแล้ว) |
| `GET /api/stock/items/:id/image` | `stock.read` | ส่ง `image/webp` พร้อม override `Cache-Control: private, max-age=60` และ `ETag` (`304`) |
| `PUT /api/stock/items/:id/image` | `stock.manage` | อัปโหลดและบีบอัดภาพสินค้าเป็น WebP เก็บใน `stock_item_images` |
| `DELETE /api/stock/items/:id/image` | `stock.manage` | ลบภาพสินค้า |
| `GET /api/stock/color-swatch/:colorId` | `stock.read` หรือ `finishing.read` | อ่านภาพสีจาก `color_chart_images` พร้อม `Cache-Control: private, max-age=60` และ `ETag` (`304`) |
| `POST /api/stock/movements` | `stock.manage` | บันทึกรับเข้า (`in`) / เบิกออก (`out`) / ปรับยอด (`adjust`) คลังทั่วไป |
| `POST /api/stock/movements/:id/void` | `stock.manage` | ยกเลิกรายการเคลื่อนไหวคลังทั่วไปพร้อม `reason` |
| `POST /api/stock/finished/movements` | `stock.manage` | บันทึกเบิกออก (`out`) / ปรับยอด (`adjust`) / ตั้งยอดยกมา (`opening`) ของสต็อกกระเบื้อง |
| `POST /api/stock/finished/movements/:id/void` | `stock.manage` | ยกเลิกรายการเคลื่อนไหวสต็อกกระเบื้องพร้อม `reason` |

---

## 5. การออกแบบ UX/UI (`apps/web/src/components/stock/`)

ยึดตาม [MASTER.md](../../../design-system/lthai/MASTER.md) (Warm Low-Glare Sage, ฟอนต์ 15px, ปุ่ม/ช่องกรอกสูง ≥ 40px, ไอคอน inline SVG ไม่มี emoji, ผ่าน WCAG AA Light/Dark) และ System-Wide Alert (`useAlert().toast`, `InlineAlert`, ห้าม `window.alert`/`window.confirm`):

### 5.1 โครงสร้างคอมโพเนนต์ (แยกโมดูลชัดเจน ไม่มี barrel file)
- `apps/web/src/lib/stock.ts` — types, `StockTab = 'overview' | 'finished' | 'pressed' | 'history' | \`category:${number}\`` (คงความเข้ากันได้กับ `workspace.tsx` `openStock(() => void navigate('stock', { stockTab: 'finished' }))` และคงลำดับ `["pressed", "finished"]` เมื่อไม่มี `stock.read`), pure filter/search/KPI helpers, `Map`-based O(1) lookup helpers
- `apps/web/src/components/stock/panel.tsx` — Shell หลัก (sync `initialTab` ด้วย `useEffect`, โหลด `/stock/state` เฉพาะเมื่อมี `stock.read || finishing.read`, โหลด `/raw-clay/state` แบบ parallel เฉพาะเมื่อมี `stock.read && raw_clay.read`, KPI Strip 4 การ์ด, แถบ Category Pills เลื่อนแนวนอนได้, ปุ่มจัดการหมวดหมู่/โหลดล่าสุด)
- `apps/web/src/components/stock/overview-tab.tsx` — การ์ดสรุปทุกหมวด (รวมการ์ดอ่านอย่างเดียว `วัตถุดิบดิน` และ `สต็อกดินปั๊ม`) + ตารางแจ้งเตือนหมดสต็อก/ใกล้หมด
- `apps/web/src/components/stock/general-tab.tsx` — แท็บหมวดคลังทั่วไป: Search-First toolbar (ค้นหาชื่อ/รหัส/แท็ก/จุดเก็บ), ตัวกรองสถานะ (`ทั้งหมด / ใกล้หมด / หมดสต็อก / ปิดใช้งาน`), ปุ่ม `+ เพิ่มรายการใหม่`, และ **ตารางแบบที่ 2 (มีภาพสินค้าขนาด 44×44 px)** คลิกภาพเปิด Lightbox ขยายได้ พร้อมปุ่ม `+ รับเข้า`, `− เบิกออก`, `ปรับยอด`, `แก้ไข`
- `apps/web/src/components/stock/finished.tsx` — ตารางสต็อกกระเบื้อง **แบบที่ 2 (ภาพสีจากชาร์ตสี 44×44 px)** พร้อมค้นหา, กรองประเภทดิน/สี/เกรด, ปุ่ม `− เบิกออก`, `ปรับยอด`, `+ ตั้งยอดยกมา` และประวัติรับเข้าจาก QC + ประวัติเบิก/ปรับยอด
- `apps/web/src/components/stock/history-tab.tsx` — ประวัติรับเข้า–เบิกออก–ปรับยอดรวม กรองตามประเภท/คำค้น/รวมรายการยกเลิก พร้อมปุ่ม `ยกเลิกรายการ` พร้อมเหตุผล
- `apps/web/src/components/stock/modals.tsx` — โมดัลมาตรฐาน 3 ชั้น (`modal-head` / `modal-body` / `modal-foot`):
  1. `StockMoveDialog` (`md` 560px): รับเข้า / เบิกออก / ปรับยอด (เลือกพนักงาน ดึงแผนกอัตโนมัติแก้ได้ วันเวลา default ปัจจุบัน)
  2. `StockItemDialog` (`lg` 800px): เพิ่ม/แก้ไขสินค้า + อัปโหลด/ลบรูป (0–1 รูป พรีวิวทันที) + ปิดใช้งาน/ลบถาวร
  3. `StockCategoryDialog` (`md` 560px): จัดการหมวดหมู่ (เพิ่ม/แก้ชื่อ/ลำดับ/เปิด–ปิด)
  4. `FinishedMoveDialog` (`md` 560px): เบิกออก / ปรับยอด / ตั้งยอดยกมากระเบื้อง
  5. `VoidMovementDialog` (`md` 560px): ยืนยันยกเลิกรายการพร้อมกรอกเหตุผล (ปุ่ม Destructive ทึบ)
  6. `ImagePreviewDialog` (`md` 560px): Lightbox ดูภาพสินค้า/ภาพสีขนาดใหญ่

### 5.2 การเข้าถึงและประสิทธิภาพ
- ภาพในตารางใช้ `loading="lazy" decoding="async"` พร้อม fallback placeholder SVG เมื่อยังไม่มีรูป
- ตารางทุกหน้าห่อด้วย `overflow-x: auto` ตัวเลขใช้ `tabular-nums` ชิดขวา ใช้งานได้ทั้ง Desktop (`1440px`/`1280px`) และ Mobile (`375px`)

---

## 6. แผนการทดสอบและยืนยันคุณภาพ (QA Isolation)

1. **Unit & Integration Tests (TDD):**
   - `apps/api/tests/stock.test.ts`: ทดสอบ migration + 4 หมวดตั้งต้น, auto-code `<CAT_CODE>-001`, item CRUD + opening quantity movement + delete guard + soft deactivate, image upload/WebP compression/ETag/DELETE + invalid MIME/oversized, stock in/out/adjust/void + non-negative guard + exact 3-decimal math, finished-tile opening/out/adjust/void + QC `saveWorkflow` negative-stock guard, 2-level permission matrix (`stock.read`, `stock.manage`, `finishing.read`-only redaction, `403`), และไม่รั่ว SSN/taxpayer_id
   - `apps/web/tests/stock.test.ts`: ทดสอบ `visibleStockTabs`, KPI & status (`ok/low/out`, ไม่นับรายการปิดใช้งาน), search, finished-tile net balance รวม QC + movements + voided
2. **QA Database & Live Browser E2E:**
   - สำรองฐาน `lthai` จาก `lthai-docker` → กู้คืนลงฐาน QA แยก `lthai_stock_qa` → รันเซิร์ฟเวอร์ QA แยกชี้ไปที่ `lthai_stock_qa` เท่านั้น
   - ทดสอบผ่านเบราว์เซอร์จริงทั้ง Light/Dark Mode และ Desktop/Mobile (`1440px`, `375px`): เพิ่มสินค้าพร้อมรูปภาพ, ค้นหา "ไม้กวาด" / "ดีเซล" / "น้ำยา", กดขยายภาพ Lightbox, ทดลองรับเข้า–เบิกออก–กันยอดติดลบ–ปรับยอด–ยกเลิกรายการพร้อมเหตุผล, เบิกสต็อกกระเบื้อง, ตรวจ 0 console/page/network errors
3. **Production Deployment (เมื่อผู้ใช้ยืนยัน):**
   - สำรองฐาน `lthai` อีกรอบ → merge `new_feature` เข้า `main` (เมื่อผู้ใช้สั่ง) → rebuild `lthai-docker` → ตรวจระบบจริงบนพอร์ต `3001` → ลบฐานและเซิร์ฟเวอร์ QA ทั้งหมด
