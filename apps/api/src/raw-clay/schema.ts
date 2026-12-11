import type {Db} from '../database.js';
export const rawClayPermissions={'raw_clay.read':'ดูรับดินและวัตถุดิบ','raw_clay.record':'บันทึกรับดินและเบิกเข้าโม่','raw_clay.confirm':'ยืนยันรับดินและเบิกเข้าโม่','raw_clay.correct':'แก้ไขและยกเลิกวัตถุดิบ','raw_clay.adjust':'ปรับยอดตรวจนับวัตถุดิบ','raw_clay.suppliers.manage':'ดูแลทะเบียนผู้ขายวัตถุดิบดิน'};
export async function migrateRawClay(db:Db):Promise<void>{await db.query(`
 CREATE TABLE IF NOT EXISTS raw_clay_state(id integer PRIMARY KEY CHECK(id=1),revision integer NOT NULL DEFAULT 0);
 INSERT INTO raw_clay_state(id) VALUES(1) ON CONFLICT DO NOTHING;
 CREATE TABLE IF NOT EXISTS raw_clay_documents(id serial PRIMARY KEY,document jsonb NOT NULL);
 CREATE TABLE IF NOT EXISTS raw_clay_images(id serial PRIMARY KEY,document_id integer NOT NULL REFERENCES raw_clay_documents(id),bytes bytea NOT NULL CHECK(octet_length(bytes)<=1048576),created_at timestamptz NOT NULL DEFAULT now());
 CREATE INDEX IF NOT EXISTS raw_clay_images_document_idx ON raw_clay_images(document_id);
 CREATE TABLE IF NOT EXISTS raw_clay_revisions(id serial PRIMARY KEY,document_id integer NOT NULL REFERENCES raw_clay_documents(id),version integer NOT NULL,document jsonb NOT NULL,actor text NOT NULL,reason text NOT NULL,at timestamptz NOT NULL DEFAULT now(),movements jsonb NOT NULL,UNIQUE(document_id,version));
 CREATE TABLE IF NOT EXISTS raw_clay_requests(request_id uuid PRIMARY KEY,actor_id integer NOT NULL REFERENCES users(id),fingerprint text NOT NULL,response jsonb NOT NULL);
 CREATE INDEX IF NOT EXISTS raw_clay_history_document ON raw_clay_revisions(document_id,version);
 CREATE INDEX IF NOT EXISTS raw_clay_revisions_movements_gin ON raw_clay_revisions USING GIN (movements jsonb_path_ops);
 CREATE TABLE IF NOT EXISTS raw_clay_suppliers(
  id serial PRIMARY KEY, name text NOT NULL, accepting boolean NOT NULL DEFAULT true,
  merged_into integer REFERENCES raw_clay_suppliers(id), version integer NOT NULL DEFAULT 1,
  CHECK(merged_into IS NULL OR (merged_into<>id AND NOT accepting)));
 CREATE TABLE IF NOT EXISTS raw_clay_supplier_aliases(
  name_key text PRIMARY KEY, name text NOT NULL, supplier_id integer NOT NULL REFERENCES raw_clay_suppliers(id) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS raw_clay_supplier_merges(
  source_id integer PRIMARY KEY REFERENCES raw_clay_suppliers(id), target_id integer NOT NULL REFERENCES raw_clay_suppliers(id),
  occurred_at timestamptz NOT NULL, sequence integer NOT NULL UNIQUE, actor text NOT NULL, reason text NOT NULL);
 CREATE TABLE IF NOT EXISTS raw_clay_supplier_history(
  revision integer PRIMARY KEY, action text NOT NULL, supplier_id integer NOT NULL, actor text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(), reason text NOT NULL, before_value jsonb, after_value jsonb,
  stock_before jsonb, stock_after jsonb);
 CREATE TABLE IF NOT EXISTS raw_clay_opening_allocations(
  document_id integer PRIMARY KEY REFERENCES raw_clay_documents(id), allocations jsonb NOT NULL,
  source_hash text NOT NULL, actor text NOT NULL, at timestamptz NOT NULL DEFAULT now(), revision integer NOT NULL);
 CREATE TABLE IF NOT EXISTS milling_documents(id serial PRIMARY KEY, document jsonb NOT NULL);
 CREATE TABLE IF NOT EXISTS milling_revisions(
  id serial PRIMARY KEY, document_id integer NOT NULL REFERENCES milling_documents(id),
  version integer NOT NULL, document jsonb NOT NULL, actor text NOT NULL, reason text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(), movements jsonb NOT NULL, UNIQUE(document_id, version));
 CREATE INDEX IF NOT EXISTS milling_revisions_doc_idx ON milling_revisions(document_id, version);
 CREATE INDEX IF NOT EXISTS milling_revisions_movements_gin ON milling_revisions USING GIN (movements jsonb_path_ops);
 CREATE TABLE IF NOT EXISTS milling_batch_sources(
  milling_doc_id integer NOT NULL REFERENCES milling_documents(id) ON DELETE CASCADE,
  raw_issue_doc_id integer NOT NULL REFERENCES raw_clay_documents(id),
  status text NOT NULL CHECK(status IN ('draft','confirmed','cancelled')),
  PRIMARY KEY(milling_doc_id, raw_issue_doc_id));
 CREATE UNIQUE INDEX IF NOT EXISTS milling_batch_sources_open_uidx
  ON milling_batch_sources(raw_issue_doc_id) WHERE status <> 'cancelled';
 CREATE TABLE IF NOT EXISTS milling_requests(
  request_id uuid PRIMARY KEY, actor_id integer NOT NULL REFERENCES users(id),
  fingerprint text NOT NULL, response jsonb NOT NULL);
 `);}
