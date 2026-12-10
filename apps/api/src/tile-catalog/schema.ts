import {all,type Db} from '../database.js';

export async function migrateTileCatalog(db:Db){
 // Replace old CHECK expressions without invalidating existing rows midway through the transaction.
 const checks=await all(db,`WITH owned AS MATERIALIZED (
  SELECT oid,conrelid,conname FROM pg_constraint WHERE connamespace=(SELECT oid FROM pg_namespace WHERE nspname=current_schema()) AND contype='c'
 ) SELECT conrelid::regclass::text AS relation,conname,pg_get_constraintdef(oid) definition FROM owned WHERE pg_get_constraintdef(oid) LIKE '%จ้อ%'`);
 const quote=(s:string)=>'"'+s.replaceAll('"','""')+'"';
 for(const c of checks){
  await db.query(`ALTER TABLE ${c.relation} DROP CONSTRAINT ${quote(c.conname)}`);
  await db.query(`ALTER TABLE ${c.relation} ADD CONSTRAINT ${quote(c.conname)} ${c.definition.replaceAll("'จ้อ'","'ศิลาแลง'")} NOT VALID`);
 }
 for(const [table,column] of [['pressing_types','clay'],['pressing_orders','production_clay'],['pressing_stock_sources','source_clay'],['pressing_issues','finishing_clay'],['glazing_batches','clay'],['firing_loads','clay'],['firing_clay_ranges','clay'],['finished_stock_receipts','clay'],['kiln_workflow_allocations','clay']])
  await db.query(`UPDATE ${table} SET ${column}='ศิลาแลง' WHERE ${column}='จ้อ'`);
 for(const c of checks)await db.query(`ALTER TABLE ${c.relation} VALIDATE CONSTRAINT ${quote(c.conname)}`);
 await db.query(`UPDATE kiln_workflow_state SET state=jsonb_set(state,'{items}',
  coalesce((SELECT jsonb_agg(CASE WHEN item->>'clay'='จ้อ' THEN jsonb_set(item,'{clay}','"ศิลาแลง"') ELSE item END)
   FROM jsonb_array_elements(state->'items') item),'[]'::jsonb)) WHERE state->'items' @> '[{"clay":"จ้อ"}]'::jsonb;
  CREATE TABLE IF NOT EXISTS tile_bodies(
   id serial PRIMARY KEY,name text NOT NULL CHECK(btrim(name)<>''),shape text,size_1 double precision CHECK(size_1>0 AND size_1<'Infinity'),
   size_2 double precision CHECK(size_2>0 AND size_2<'Infinity'),size_unit text NOT NULL DEFAULT 'in',thickness_mm double precision CHECK(thickness_mm>0 AND thickness_mm<'Infinity'));
  CREATE TABLE IF NOT EXISTS tile_products(
   id serial PRIMARY KEY,product_code text NOT NULL CHECK(btrim(product_code)<>''),name text NOT NULL CHECK(btrim(name)<>''),shape text,
   size_1 double precision CHECK(size_1>0 AND size_1<'Infinity'),size_2 double precision CHECK(size_2>0 AND size_2<'Infinity'),size_unit text NOT NULL DEFAULT 'in',
   thickness_mm double precision CHECK(thickness_mm>0 AND thickness_mm<'Infinity'),mounting_type text CHECK(mounting_type='mesh'),
   body_id integer REFERENCES tile_bodies(id),active boolean NOT NULL DEFAULT true,
   description_raw text NOT NULL DEFAULT '',notes text,source_key text UNIQUE,source_row integer,import_fingerprint text);
  ALTER TABLE pressing_types ADD COLUMN IF NOT EXISTS body_id integer REFERENCES tile_bodies(id);
  ALTER TABLE pressing_types ALTER COLUMN width DROP NOT NULL;
  ALTER TABLE pressing_types ALTER COLUMN length DROP NOT NULL;
  DROP INDEX IF EXISTS pressing_types_body_clay_color;
  ALTER TABLE pressing_orders ADD COLUMN IF NOT EXISTS product_id integer REFERENCES tile_products(id);
  ALTER TABLE pressing_orders ADD COLUMN IF NOT EXISTS product_snapshot jsonb;
  ALTER TABLE pressing_orders ADD COLUMN IF NOT EXISTS requires_mesh boolean NOT NULL DEFAULT false;
  ALTER TABLE pressing_orders ADD COLUMN IF NOT EXISTS production_clay_color text;
  ALTER TABLE pressing_orders ADD COLUMN IF NOT EXISTS production_pieces_per_rack integer;
  ALTER TABLE pressing_orders ADD COLUMN IF NOT EXISTS production_rest_days integer;
  ALTER TABLE tile_bodies ADD COLUMN IF NOT EXISTS pieces_per_rack integer CHECK(pieces_per_rack>0);
  ALTER TABLE tile_bodies ADD COLUMN IF NOT EXISTS rest_days integer CHECK(rest_days>=0);
  ALTER TABLE tile_bodies ADD COLUMN IF NOT EXISTS pieces_per_sqm double precision CHECK(pieces_per_sqm>0 AND pieces_per_sqm<'Infinity');
  ALTER TABLE tile_bodies ADD COLUMN IF NOT EXISTS destination text CHECK(destination IN ('color','kiln'));
  ALTER TABLE tile_bodies ADD COLUMN IF NOT EXISTS recommend_bisque boolean NOT NULL DEFAULT false;
  UPDATE tile_bodies b SET pieces_per_rack=src.pieces_per_rack,rest_days=src.rest_days,pieces_per_sqm=src.pieces_per_sqm,destination=src.destination
   FROM (SELECT DISTINCT ON (body_id) body_id,pieces_per_rack,rest_days,pieces_per_sqm,destination FROM pressing_types
    WHERE body_id IS NOT NULL AND active=true AND pieces_per_rack>0 AND rest_days>=0 AND pieces_per_sqm IS NOT NULL AND pieces_per_sqm>0 AND destination IN ('color','kiln')
    ORDER BY body_id,id DESC) src
   WHERE b.id=src.body_id AND b.pieces_per_rack IS NULL;
  CREATE TABLE IF NOT EXISTS tile_catalog_migrations(
    key text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now(),
    details jsonb NOT NULL DEFAULT '{}'::jsonb
  );
  DO $$
  BEGIN
    IF EXISTS (SELECT 1 FROM tile_products LIMIT 1)
       AND NOT EXISTS (SELECT 1 FROM tile_catalog_migrations WHERE key = 'tile_bodies_recommend_bisque_seed_v1') THEN
      UPDATE tile_bodies b
      SET recommend_bisque = true
      WHERE EXISTS (
        SELECT 1 FROM tile_products p
        WHERE p.body_id = b.id
          AND upper(btrim(p.product_code)) IN (
            'LT-W53', 'LT-W54',
            'LT-428', 'LT-466', 'LT-8621', 'LT-8624', 'LT-488', 'LT-8821', 'LT-8824', 'LT-4812'
          )
      );
      INSERT INTO tile_catalog_migrations(key, details)
      VALUES ('tile_bodies_recommend_bisque_seed_v1', jsonb_build_object('codes', ARRAY['LT-W53','LT-W54','LT-428','LT-466','LT-8621','LT-8624','LT-488','LT-8821','LT-8824','LT-4812']))
      ON CONFLICT (key) DO NOTHING;
    END IF;
  END $$;
  CREATE TABLE IF NOT EXISTS tile_mesh_entries(
   id serial PRIMARY KEY,order_id integer NOT NULL REFERENCES pressing_orders(id),pieces integer NOT NULL CHECK(pieces>0),
   lines jsonb NOT NULL,recorded_by integer NOT NULL REFERENCES users(id),recorded_at timestamptz NOT NULL DEFAULT now(),
   voided_at timestamptz,voided_by integer REFERENCES users(id),reason text);
  CREATE INDEX IF NOT EXISTS tile_mesh_entries_order_idx ON tile_mesh_entries(order_id);
  CREATE TABLE IF NOT EXISTS box_types(
   id serial PRIMARY KEY,
   code text NOT NULL CHECK(btrim(code)<>''),
   name text NOT NULL CHECK(btrim(name)<>''),
   width_cm double precision CHECK(width_cm>0 AND width_cm<'Infinity'),
   length_cm double precision CHECK(length_cm>0 AND length_cm<'Infinity'),
   height_cm double precision CHECK(height_cm>0 AND height_cm<'Infinity'),
   note text,
   active boolean NOT NULL DEFAULT true,
   created_at timestamptz NOT NULL DEFAULT now(),
   updated_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE UNIQUE INDEX IF NOT EXISTS box_types_code_unique ON box_types(lower(btrim(code)));
  ALTER TABLE tile_products ADD COLUMN IF NOT EXISTS box_type_id integer REFERENCES box_types(id);
  ALTER TABLE tile_products ADD COLUMN IF NOT EXISTS pieces_per_box_domestic integer CHECK(pieces_per_box_domestic>0);
  ALTER TABLE tile_products ADD COLUMN IF NOT EXISTS pieces_per_box_export integer CHECK(pieces_per_box_export>0);
  ALTER TABLE tile_products ADD COLUMN IF NOT EXISTS packing_note text;
  CREATE INDEX IF NOT EXISTS tile_products_box_type_idx ON tile_products(box_type_id);
  CREATE TABLE IF NOT EXISTS tile_product_images(
   product_id integer PRIMARY KEY REFERENCES tile_products(id) ON DELETE CASCADE,
   content_type text NOT NULL DEFAULT 'image/webp',
   image_data bytea NOT NULL CHECK(octet_length(image_data)>0 AND octet_length(image_data)<=262144),
   byte_size integer NOT NULL CHECK(byte_size>0 AND byte_size<=262144),
   updated_at timestamptz NOT NULL DEFAULT now()
  );
  UPDATE pressing_orders o SET production_pieces_per_rack=coalesce(o.production_pieces_per_rack,t.pieces_per_rack),
    production_rest_days=coalesce(o.production_rest_days,t.rest_days),production_clay_color=coalesce(o.production_clay_color,t.clay_color),
    pieces_per_sqm=coalesce(o.pieces_per_sqm,t.pieces_per_sqm),production_destination=coalesce(o.production_destination,t.destination),
    production_clay=coalesce(o.production_clay,t.clay) FROM pressing_types t WHERE t.id=o.type_id;
 `);
}
