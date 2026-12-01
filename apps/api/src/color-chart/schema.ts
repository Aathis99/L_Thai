import type { Db } from '../database.js';

export const COLOR_CHART_IMAGE_MAX_BYTES = 256 * 1024;

export async function migrateColorChart(db: Db): Promise<void> {
  await db.query(`CREATE TABLE IF NOT EXISTS color_chart_entries (
    id SERIAL PRIMARY KEY,
    display_order INTEGER NOT NULL UNIQUE CHECK (display_order > 0),
    name TEXT NOT NULL CHECK (name <> ''),
    normalized_name TEXT NOT NULL UNIQUE CHECK (normalized_name <> ''),
    note TEXT
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS color_reference_temperatures (
    color_id integer PRIMARY KEY REFERENCES color_chart_entries(id) ON DELETE CASCADE,
    temperature_c double precision NOT NULL CHECK(temperature_c>0 AND temperature_c<'Infinity'::double precision)
  )`);
  await db.query(`ALTER TABLE color_reference_temperatures ADD COLUMN IF NOT EXISTS temperature_max_c double precision
    CHECK(temperature_max_c>temperature_c AND temperature_max_c<'Infinity'::double precision)`);
  await db.query(`CREATE TABLE IF NOT EXISTS firing_atmospheres (
    code TEXT PRIMARY KEY CHECK(btrim(code)<>''),
    name_th TEXT NOT NULL CHECK(btrim(name_th)<>''),
    name_en TEXT NOT NULL CHECK(btrim(name_en)<>'')
  )`);
  await db.query(`INSERT INTO firing_atmospheres(code,name_th,name_en)
    VALUES ('O','ออกซิเจน','Oxygen'),('R','รีดักชัน','Reduction') ON CONFLICT(code) DO NOTHING`);
  await db.query(`ALTER TABLE color_chart_entries ADD COLUMN IF NOT EXISTS atmosphere_code TEXT
    REFERENCES firing_atmospheres(code)`);
  await db.query(`CREATE TABLE IF NOT EXISTS kiln_cones (
    code TEXT PRIMARY KEY CHECK(btrim(code)<>'')
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS color_chart_images (
    entry_id INTEGER PRIMARY KEY REFERENCES color_chart_entries(id) ON DELETE CASCADE,
    image_bytes BYTEA NOT NULL CHECK (octet_length(image_bytes) BETWEEN 1 AND ${COLOR_CHART_IMAGE_MAX_BYTES})
  )`);
}
