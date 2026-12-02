import type { Db } from '../database.js';

export const stockPermissions = {
  'stock.read': 'ดูสต็อกและประวัติ',
  'stock.manage': 'จัดการสต็อก รับเข้า–เบิกออก และปรับยอด',
} as const;

const DEFAULT_CATEGORIES = [
  { code: 'FUEL', name: 'น้ำมันและเชื้อเพลิง', description: 'ดีเซล แก๊ส น้ำมันเครื่อง น้ำมันหล่อลื่น', sortOrder: 10 },
  { code: 'SUPPLIES', name: 'อุปกรณ์และของใช้', description: 'ไม้กวาด ถุงมือ ผ้าปิดจมูก อุปกรณ์หน้างานทั่วไป', sortOrder: 20 },
  { code: 'CHEMICALS', name: 'น้ำยาและสารเคมี', description: 'น้ำยาทำความสะอาด เคมีเคลือบ สารผสม', sortOrder: 30 },
  { code: 'PARTS', name: 'อะไหล่และซ่อมบำรุง', description: 'สายพาน น็อต ตลับลูกปืน อะไหล่เครื่องจักรและเตา', sortOrder: 40 },
] as const;

export async function migrateStock(db: Db): Promise<void> {
  const alreadyExists = (await db.query(
    `SELECT 1 FROM information_schema.tables
     WHERE table_schema = current_schema() AND table_name = 'stock_categories'`,
  )).rows.length > 0;

  await db.query(`
    CREATE TABLE IF NOT EXISTS stock_categories (
      id SERIAL PRIMARY KEY,
      code TEXT NOT NULL CHECK (btrim(code) <> ''),
      name TEXT NOT NULL CHECK (btrim(name) <> ''),
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 100,
      active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS stock_categories_code_unique ON stock_categories(lower(code));
    CREATE UNIQUE INDEX IF NOT EXISTS stock_categories_name_unique ON stock_categories(lower(name));

    CREATE TABLE IF NOT EXISTS stock_items (
      id SERIAL PRIMARY KEY,
      category_id INTEGER NOT NULL REFERENCES stock_categories(id),
      code TEXT NOT NULL CHECK (btrim(code) <> ''),
      name TEXT NOT NULL CHECK (btrim(name) <> ''),
      tags TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL CHECK (btrim(unit) <> ''),
      quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
      min_quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (min_quantity >= 0),
      location TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      active BOOLEAN NOT NULL DEFAULT true,
      created_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS stock_items_code_unique ON stock_items(lower(code));
    CREATE INDEX IF NOT EXISTS stock_items_category_idx ON stock_items(category_id, active);

    CREATE TABLE IF NOT EXISTS stock_item_images (
      item_id INTEGER PRIMARY KEY REFERENCES stock_items(id) ON DELETE CASCADE,
      content_type TEXT NOT NULL DEFAULT 'image/webp',
      image_data BYTEA NOT NULL,
      byte_size INTEGER NOT NULL CHECK (byte_size > 0),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id SERIAL PRIMARY KEY,
      item_id INTEGER NOT NULL REFERENCES stock_items(id),
      movement_type TEXT NOT NULL CHECK (movement_type IN ('in', 'out', 'adjust')),
      quantity_delta NUMERIC(14,3) NOT NULL CHECK (quantity_delta <> 0),
      balance_after NUMERIC(14,3) NOT NULL CHECK (balance_after >= 0),
      occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      employee_id INTEGER REFERENCES employees(id),
      department TEXT NOT NULL DEFAULT '',
      reference TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      recorded_by INTEGER NOT NULL REFERENCES users(id),
      recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      voided_at TIMESTAMPTZ,
      voided_by INTEGER REFERENCES users(id),
      void_reason TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS stock_movements_item_idx ON stock_movements(item_id, occurred_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS stock_movements_occurred_idx ON stock_movements(occurred_at DESC, id DESC);

    CREATE TABLE IF NOT EXISTS finished_stock_movements (
      id SERIAL PRIMARY KEY,
      product_id INTEGER REFERENCES tile_products(id),
      type_id INTEGER NOT NULL REFERENCES pressing_types(id),
      clay TEXT NOT NULL CHECK (clay IN ('แดง','ขาว','ศิลาแลง','สี')),
      color_id INTEGER,
      color_name TEXT,
      grade TEXT,
      movement_type TEXT NOT NULL CHECK (movement_type IN ('opening', 'out', 'adjust')),
      pieces_delta INTEGER NOT NULL CHECK (pieces_delta <> 0),
      occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      employee_id INTEGER REFERENCES employees(id),
      department TEXT NOT NULL DEFAULT '',
      reference TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      recorded_by INTEGER NOT NULL REFERENCES users(id),
      recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      voided_at TIMESTAMPTZ,
      voided_by INTEGER REFERENCES users(id),
      void_reason TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS finished_stock_movements_occurred_idx
      ON finished_stock_movements(occurred_at DESC, id DESC);
  `);

  if (!alreadyExists) {
    for (const category of DEFAULT_CATEGORIES) {
      await db.query(
        `INSERT INTO stock_categories(code, name, description, sort_order)
         VALUES($1, $2, $3, $4)
         ON CONFLICT DO NOTHING`,
        [category.code, category.name, category.description, category.sortOrder],
      );
    }
  }
}
