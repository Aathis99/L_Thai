import type { Db } from '../database.js';

export const shippingPermissions: Record<string, string> = {
  'shipping.read': 'ดูงานจัดส่งและพิมพ์ใบโอนจัดส่ง',
  'shipping.create': 'สร้างและแก้ไขใบร่างโอนจัดส่ง',
  'shipping.confirm': 'ยืนยันจัดส่งและบันทึกบิลขาย/วันที่รับสินค้า',
  'shipping.void': 'ยกเลิกใบโอนจัดส่งที่ยืนยันแล้ว',
};

export async function migrateShipping(db: Db): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS shipping_transfers (
      id SERIAL PRIMARY KEY,
      request_id TEXT UNIQUE,
      request_payload_hash TEXT,
      transfer_no TEXT NOT NULL CHECK (btrim(transfer_no) <> ''),
      doc_prefix TEXT NOT NULL DEFAULT 'T-B1' CHECK (btrim(doc_prefix) <> ''),
      packing_market TEXT NOT NULL DEFAULT 'domestic' CHECK (packing_market IN ('domestic', 'export')),
      transfer_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      source_warehouse TEXT NOT NULL DEFAULT 'TJ1' CHECK (btrim(source_warehouse) <> ''),
      destination_name TEXT NOT NULL DEFAULT 'สำนักงานกรุงเทพฯ PLANT 1' CHECK (btrim(destination_name) <> ''),
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'dispatched', 'received', 'voided')),
      carrier_name TEXT,
      destination_province TEXT,
      shipping_cost NUMERIC(12, 2) CHECK (shipping_cost IS NULL OR shipping_cost >= 0),
      note TEXT,
      requester_employee_id INTEGER REFERENCES employees(id),
      approver_employee_id INTEGER REFERENCES employees(id),
      lampang_account_employee_id INTEGER REFERENCES employees(id),
      sender_employee_id INTEGER REFERENCES employees(id),
      receiver_name TEXT,
      bkk_account_name TEXT,
      created_by INTEGER NOT NULL REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      dispatched_by INTEGER REFERENCES users(id),
      dispatched_at TIMESTAMPTZ,
      received_by INTEGER REFERENCES users(id),
      received_at TIMESTAMPTZ,
      voided_by INTEGER REFERENCES users(id),
      voided_at TIMESTAMPTZ,
      void_reason TEXT
    );
    ALTER TABLE shipping_transfers ADD COLUMN IF NOT EXISTS request_payload_hash TEXT;
    CREATE UNIQUE INDEX IF NOT EXISTS shipping_transfers_no_unique
      ON shipping_transfers (lower(btrim(transfer_no)));
    CREATE INDEX IF NOT EXISTS shipping_transfers_status_at_idx
      ON shipping_transfers (status, transfer_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS shipping_transfers_at_idx
      ON shipping_transfers (transfer_at DESC, id DESC);

    CREATE TABLE IF NOT EXISTS shipping_transfer_items (
      id SERIAL PRIMARY KEY,
      transfer_id INTEGER NOT NULL REFERENCES shipping_transfers(id) ON DELETE CASCADE,
      line_no INTEGER NOT NULL CHECK (line_no > 0),
      source_warehouse TEXT NOT NULL DEFAULT 'TJ1' CHECK (btrim(source_warehouse) <> ''),
      source_kind TEXT NOT NULL CHECK (source_kind IN ('order', 'finished_stock', 'manual')),
      order_id INTEGER REFERENCES pressing_orders(id),
      product_id INTEGER REFERENCES tile_products(id),
      type_id INTEGER REFERENCES pressing_types(id),
      clay TEXT,
      color_id INTEGER REFERENCES color_chart_entries(id),
      color_name TEXT,
      grade TEXT,
      finished_stock_movement_id INTEGER UNIQUE REFERENCES finished_stock_movements(id),
      product_label TEXT NOT NULL CHECK (btrim(product_label) <> ''),
      detail_label TEXT NOT NULL DEFAULT '',
      box_type_id INTEGER REFERENCES box_types(id),
      box_label_snapshot TEXT,
      pieces_per_box_snapshot INTEGER CHECK (pieces_per_box_snapshot IS NULL OR pieces_per_box_snapshot > 0),
      boxes INTEGER NOT NULL DEFAULT 0 CHECK (boxes >= 0),
      loose_pieces INTEGER NOT NULL DEFAULT 0 CHECK (loose_pieces >= 0),
      pieces INTEGER NOT NULL CHECK (pieces > 0),
      job_no TEXT,
      customer_name TEXT,
      line_note TEXT,
      sales_bill_date DATE,
      sales_bill_no TEXT,
      received_on DATE,
      received_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS shipping_transfer_items_transfer_idx
      ON shipping_transfer_items (transfer_id, line_no, id);
    CREATE INDEX IF NOT EXISTS shipping_transfer_items_order_idx
      ON shipping_transfer_items (order_id) WHERE order_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS shipping_transfer_items_movement_idx
      ON shipping_transfer_items (finished_stock_movement_id) WHERE finished_stock_movement_id IS NOT NULL;
  `);
}
