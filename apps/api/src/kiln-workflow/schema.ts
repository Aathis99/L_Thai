import type {Db} from '../database.js';
import {emptyState} from '../kiln-prototype/model.js';

export async function migrateKilnWorkflow(db:Db){
 await db.query(`
  CREATE TABLE IF NOT EXISTS kiln_workflow_state(id integer PRIMARY KEY CHECK(id=1),revision integer NOT NULL,state jsonb NOT NULL);
  CREATE TABLE IF NOT EXISTS kiln_workflow_events(
   id serial PRIMARY KEY,request_id text NOT NULL UNIQUE,payload jsonb NOT NULL,revision integer NOT NULL,
   actor text NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),before_state jsonb NOT NULL,after_state jsonb NOT NULL);
  ALTER TABLE kiln_workflow_events ADD COLUMN IF NOT EXISTS changes jsonb;
  CREATE INDEX IF NOT EXISTS kiln_workflow_events_recorded_at_idx ON kiln_workflow_events(recorded_at DESC, id DESC);
  CREATE TABLE IF NOT EXISTS firing_shape_ranges(type_id integer PRIMARY KEY REFERENCES pressing_types(id),minimum integer NOT NULL CHECK(minimum>0),maximum integer NOT NULL CHECK(maximum>=minimum));
  CREATE TABLE IF NOT EXISTS kiln_order_grade_policies(order_id integer PRIMARY KEY REFERENCES pressing_orders(id),accepted jsonb NOT NULL);
  CREATE TABLE IF NOT EXISTS kiln_workflow_sources(source_id text PRIMARY KEY,order_id integer NOT NULL REFERENCES pressing_orders(id),type_id integer NOT NULL REFERENCES pressing_types(id));
  DO $$
  DECLARE
    c RECORD;
  BEGIN
    FOR c IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'kiln_workflow_sources'::regclass
        AND contype = 'u'
        AND pg_get_constraintdef(oid) = 'UNIQUE (order_id)'
    LOOP
      EXECUTE format('ALTER TABLE kiln_workflow_sources DROP CONSTRAINT %I', c.conname);
    END LOOP;
  END $$;
  CREATE INDEX IF NOT EXISTS kiln_workflow_sources_order_idx ON kiln_workflow_sources(order_id);
  CREATE TABLE IF NOT EXISTS kiln_workflow_debits(
   id serial PRIMARY KEY,reservation_id integer NOT NULL,source_id text NOT NULL REFERENCES kiln_workflow_sources(source_id),
   issue_id integer REFERENCES pressing_issues(id),batch_id integer REFERENCES glazing_batches(id),
   pieces integer NOT NULL CHECK(pieces>0),status text NOT NULL CHECK(status IN('reserved','loaded')),
   UNIQUE NULLS NOT DISTINCT(reservation_id,issue_id,batch_id));
  ALTER TABLE kiln_workflow_debits ALTER COLUMN issue_id DROP NOT NULL;
  DO $$
  BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'kiln_workflow_debits'::regclass AND conname = 'kiln_workflow_debits_origin_check'
    ) THEN
      ALTER TABLE kiln_workflow_debits
        ADD CONSTRAINT kiln_workflow_debits_origin_check CHECK (issue_id IS NOT NULL OR batch_id IS NOT NULL);
    END IF;
  END $$;
  CREATE INDEX IF NOT EXISTS kiln_workflow_debits_batch ON kiln_workflow_debits(batch_id);
  CREATE INDEX IF NOT EXISTS kiln_workflow_debits_issue ON kiln_workflow_debits(issue_id);
  CREATE TABLE IF NOT EXISTS kiln_bisque_outputs(
   id serial PRIMARY KEY,
   round_id integer NOT NULL,
   load_id integer NOT NULL UNIQUE,
   order_id integer NOT NULL REFERENCES pressing_orders(id),
   type_id integer NOT NULL REFERENCES pressing_types(id),
   clay text NOT NULL,
   pieces_per_sqm double precision,
   loaded_pieces integer NOT NULL CHECK(loaded_pieces>0),
   good_pieces integer NOT NULL CHECK(good_pieces>=0),
   waste_pieces integer NOT NULL CHECK(waste_pieces>=0),
   unloaded_at timestamptz NOT NULL,
   recorded_by integer NOT NULL REFERENCES users(id),
   recorded_at timestamptz NOT NULL DEFAULT now(),
   CHECK(good_pieces::bigint + waste_pieces = loaded_pieces)
  );
  CREATE INDEX IF NOT EXISTS kiln_bisque_outputs_order_idx ON kiln_bisque_outputs(order_id);
  ALTER TABLE glazing_batches ALTER COLUMN issue_id DROP NOT NULL;
  ALTER TABLE glazing_batches ADD COLUMN IF NOT EXISTS bisque_output_id integer REFERENCES kiln_bisque_outputs(id);
  CREATE INDEX IF NOT EXISTS glazing_batches_bisque_output_idx ON glazing_batches(bisque_output_id);
  DO $$
  BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'glazing_batches'::regclass AND conname = 'glazing_batches_source_xor_check'
    ) THEN
      ALTER TABLE glazing_batches
        ADD CONSTRAINT glazing_batches_source_xor_check CHECK ((issue_id IS NOT NULL) <> (bisque_output_id IS NOT NULL));
    END IF;
  END $$;
  CREATE TABLE IF NOT EXISTS kiln_workflow_allocations(
   id integer PRIMARY KEY,qc_id integer NOT NULL,order_id integer NOT NULL REFERENCES pressing_orders(id),type_id integer NOT NULL REFERENCES pressing_types(id),
   clay text NOT NULL,color_id integer,color_name text,grade text NOT NULL CHECK(grade IN('A+','A-','B')),
   destination text NOT NULL CHECK(destination IN('order','stock')),pieces integer NOT NULL CHECK(pieces>0),
   recorded_at timestamptz NOT NULL,recorded_by integer NOT NULL REFERENCES users(id));
  CREATE INDEX IF NOT EXISTS kiln_workflow_allocations_order_idx ON kiln_workflow_allocations(order_id);
  CREATE INDEX IF NOT EXISTS kiln_workflow_allocations_destination_idx ON kiln_workflow_allocations(destination);
  CREATE TABLE IF NOT EXISTS kiln_round_images(
   id serial PRIMARY KEY,round_id integer NOT NULL,position smallint NOT NULL CHECK(position BETWEEN 1 AND 3),
   bytes bytea NOT NULL CHECK(octet_length(bytes)>0 AND octet_length(bytes)<=1048576),
   created_at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(round_id,position));
  CREATE INDEX IF NOT EXISTS kiln_round_images_round ON kiln_round_images(round_id);
  CREATE OR REPLACE VIEW finishing_order_balances AS
   SELECT o.id,o.customer_pieces,coalesce(a.pieces,0)::double precision AS ready_pieces,
    (o.customer_pieces-coalesce(a.pieces,0))::double precision AS missing_pieces
   FROM pressing_orders o LEFT JOIN (
    SELECT order_id,sum(pieces) AS pieces FROM (
     SELECT order_id,pieces FROM firing_qc_allocations WHERE voided_at IS NULL
     UNION ALL SELECT order_id,pieces FROM kiln_workflow_allocations WHERE destination='order'
    ) allocations GROUP BY order_id
   ) a ON a.order_id=o.id WHERE o.customer_pieces IS NOT NULL;
 `);
 await db.query('INSERT INTO kiln_workflow_state VALUES(1,0,$1) ON CONFLICT DO NOTHING',[JSON.stringify(emptyState())]);
}
