import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { assertBenchDatabase, assertConnectedDatabase, parseArgs } from './safety.mjs';

function extractPlanMetrics(planNode, stats = { seqScans: [], indexScans: [], totalSharedHit: 0, totalSharedRead: 0 }) {
  if (!planNode) return stats;
  const nodeType = planNode['Node Type'] || '';
  const rel = planNode['Relation Name'] || null;
  if (nodeType === 'Seq Scan' && rel) {
    stats.seqScans.push({ table: rel, rows: planNode['Actual Rows'] ?? 0, timeMs: Number((planNode['Actual Total Time'] ?? 0).toFixed(2)) });
  } else if (nodeType.includes('Index') && rel) {
    stats.indexScans.push({ table: rel, index: planNode['Index Name'] ?? '', rows: planNode['Actual Rows'] ?? 0 });
  }
  stats.totalSharedHit += planNode['Shared Hit Blocks'] ?? 0;
  stats.totalSharedRead += planNode['Shared Read Blocks'] ?? 0;
  for (const child of planNode.Plans ?? []) {
    extractPlanMetrics(child, stats);
  }
  return stats;
}

const BENCH_QUERIES = [
  {
    name: 'pressing.listStock (unbounded LATERAL)',
    sql: `SELECT s.id, s.type_id, s.entry_id, s.ready_on, s.destination,
            coalesce(s.opening_pieces, e.effective_pieces) AS original_pieces,
            (coalesce(s.opening_pieces, e.effective_pieces) - coalesce(issued.pieces, 0) - coalesce(released.pieces, 0))::integer AS remaining_pieces
          FROM pressing_stock_sources s
          LEFT JOIN LATERAL (SELECT sum(pieces) AS pieces FROM pressing_net_issue_lines WHERE source_id = s.id) issued ON true
          LEFT JOIN LATERAL (SELECT sum(pieces) AS pieces FROM pressing_releases WHERE source_id = s.id) released ON true
          LEFT JOIN pressing_effective_entries e ON e.id = s.entry_id
          ORDER BY s.ready_on NULLS FIRST, s.id`,
  },
  {
    name: 'pressing.listEntries (full history via view)',
    sql: `SELECT e.id, e.order_id, e.pressed_on, e.employee_id, e.effective_pieces, e.recorded_at
          FROM pressing_effective_entries e
          ORDER BY e.pressed_on DESC, e.id DESC`,
  },
  {
    name: 'pressing.listOrders (agg + EXISTS pressing_issues)',
    sql: `SELECT o.id, o.type_id, o.target_pieces, o.purpose,
            coalesce(sum(e.effective_pieces), 0)::integer AS pressed_pieces,
            EXISTS(SELECT 1 FROM pressing_issues i WHERE i.order_id = o.id) AS has_issues
          FROM pressing_orders o
          LEFT JOIN pressing_effective_entries e ON e.order_id = o.id
          GROUP BY o.id
          ORDER BY o.id DESC`,
  },
  {
    name: 'pressing.listIssues (full history + jsonb_agg)',
    sql: `SELECT i.id, i.order_id, i.type_id, i.issued_at,
            coalesce(jsonb_agg(jsonb_build_object('source_id', l.source_id, 'pieces', l.pieces)) FILTER (WHERE l.id IS NOT NULL), '[]'::jsonb) AS lines
          FROM pressing_issues i
          LEFT JOIN pressing_net_issue_lines l ON l.issue_id = i.id
          GROUP BY i.id
          ORDER BY i.issued_at DESC, i.id DESC`,
  },
  {
    name: 'finishing.issues (view w/ 2 correlated subqueries)',
    sql: `SELECT * FROM finishing_issues ORDER BY issued_at DESC, id DESC`,
  },
  {
    name: 'finishing.glazing (batches + correlated workers array)',
    sql: `SELECT b.id, b.issue_id, b.worked_on, b.pieces, b.good_pieces,
            ARRAY(SELECT employee_id FROM glazing_batch_workers w WHERE w.batch_id = b.id ORDER BY employee_id) AS workers
          FROM glazing_batches b
          ORDER BY b.worked_on DESC, b.id DESC`,
  },
  {
    name: 'kiln.readState + last 100 events (full before/after JSONB)',
    sql: `SELECT id, revision, actor, recorded_at, payload->'command' AS command, before_state, after_state
          FROM kiln_workflow_events
          ORDER BY id DESC LIMIT 100`,
  },
  {
    name: 'kiln.singleStateRow (monolithic JSONB read)',
    sql: `SELECT revision, pg_column_size(state) AS state_bytes, state FROM kiln_workflow_state WHERE id = 1`,
  },
  {
    name: 'rawClay.readLedger (jsonb_agg all docs)',
    sql: `SELECT coalesce(jsonb_agg(document ORDER BY id), '[]'::jsonb) AS documents FROM raw_clay_documents`,
  },
  {
    name: 'rawClay.revisionsContainment (movements @> unindexed JSONB)',
    sql: `SELECT id, document_id, version, at FROM raw_clay_revisions WHERE movements @> '[{"documentId": 50}]'::jsonb ORDER BY id DESC`,
  },
  {
    name: 'stock.itemsWithMovementCount (correlated count)',
    sql: `SELECT i.id, i.code, i.name, i.quantity,
            (SELECT count(*)::integer FROM stock_movements m WHERE m.item_id = i.id) AS movement_count
          FROM stock_items i
          ORDER BY i.category_id, i.code`,
  },
  {
    name: 'audit.latest300 (PK desc)',
    sql: `SELECT id, actor, action, target, created_at FROM audit ORDER BY id DESC LIMIT 300`,
  },
  {
    name: 'audit.dateRangeFilter (unindexed created_at)',
    sql: `SELECT id, actor, action, target, created_at FROM audit WHERE created_at >= now() - interval '30 days' ORDER BY created_at DESC LIMIT 50`,
  },
  {
    name: 'kiln.eventsSlim (no before/after JSONB, LIMIT 25)',
    sql: `SELECT id, revision, actor, recorded_at, payload->'command' AS command FROM kiln_workflow_events ORDER BY id DESC LIMIT 25`,
  },
  {
    name: 'pressing.entries30dPaged (indexed pressed_on LIMIT 50)',
    sql: `SELECT id, order_id, pressed_on, employee_id, effective_pieces, recorded_at FROM pressing_effective_entries WHERE pressed_on >= current_date - 30 ORDER BY pressed_on DESC, id DESC LIMIT 50`,
  },
];

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const outPath = args.out ?? null;
  const dbUrl = process.env.DATABASE_URL;
  assertBenchDatabase(dbUrl, { requireConfirm: true });

  const pool = new pg.Pool({ connectionString: dbUrl, max: 2 });
  const client = await pool.connect();
  try {
    const dbName = await assertConnectedDatabase(client);
    await client.query('ANALYZE');

    const { rows: [dbSize] } = await client.query(
      `SELECT pg_database_size(current_database())::bigint AS bytes,
              current_setting('server_version') AS pg_version,
              current_setting('shared_buffers') AS shared_buffers,
              current_setting('work_mem') AS work_mem,
              current_setting('max_connections') AS max_connections`,
    );

    const { rows: tables } = await client.query(`
      SELECT c.relname AS table_name,
             coalesce(s.n_live_tup, 0)::bigint AS live_rows,
             pg_table_size(c.oid)::bigint AS table_bytes,
             pg_indexes_size(c.oid)::bigint AS index_bytes,
             pg_total_relation_size(c.oid)::bigint AS total_bytes,
             coalesce(pg_total_relation_size(c.reltoastrelid), 0)::bigint AS toast_bytes
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
      WHERE n.nspname = 'public' AND c.relkind = 'r'
      ORDER BY pg_total_relation_size(c.oid) DESC
      LIMIT 25
    `);

    const { rows: [kilnStats] } = await client.query(`
      SELECT
        (SELECT octet_length(state::text) FROM kiln_workflow_state WHERE id = 1)::bigint AS state_text_bytes,
        (SELECT pg_column_size(state) FROM kiln_workflow_state WHERE id = 1)::bigint AS state_disk_bytes,
        (SELECT count(*)::integer FROM kiln_workflow_events) AS event_count,
        (SELECT coalesce(avg(pg_column_size(before_state) + pg_column_size(after_state)), 0)::bigint FROM kiln_workflow_events) AS avg_event_disk_bytes,
        (SELECT coalesce(avg(octet_length(before_state::text) + octet_length(after_state::text)), 0)::bigint FROM kiln_workflow_events) AS avg_event_text_bytes
    `);

    const queryPlans = [];
    for (const q of BENCH_QUERIES) {
      // Run once to warm buffers, then measure EXPLAIN ANALYZE
      await client.query(q.sql);
      const res = await client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${q.sql}`);
      const planJson = res.rows[0]['QUERY PLAN'][0];
      const metrics = extractPlanMetrics(planJson.Plan);
      queryPlans.push({
        name: q.name,
        planningMs: Number((planJson['Planning Time'] ?? 0).toFixed(2)),
        executionMs: Number((planJson['Execution Time'] ?? 0).toFixed(2)),
        actualRows: planJson.Plan?.['Actual Rows'] ?? 0,
        sharedHitBlocks: metrics.totalSharedHit,
        sharedReadBlocks: metrics.totalSharedRead,
        seqScans: metrics.seqScans,
        indexScanCount: metrics.indexScans.length,
      });
    }

    const report = {
      generatedAt: new Date().toISOString(),
      database: dbName,
      postgres: {
        version: dbSize.pg_version,
        sharedBuffers: dbSize.shared_buffers,
        workMem: dbSize.work_mem,
        maxConnections: Number(dbSize.max_connections),
        totalBytes: Number(dbSize.bytes),
        totalMb: Number((Number(dbSize.bytes) / 1024 / 1024).toFixed(2)),
      },
      kilnGrowthAnalysis: {
        stateTextMb: Number((Number(kilnStats.state_text_bytes || 0) / 1024 / 1024).toFixed(2)),
        stateDiskMb: Number((Number(kilnStats.state_disk_bytes || 0) / 1024 / 1024).toFixed(2)),
        eventCount: kilnStats.event_count,
        avgEventDiskKb: Number((Number(kilnStats.avg_event_disk_bytes || 0) / 1024).toFixed(1)),
        avgEventTextMb: Number((Number(kilnStats.avg_event_text_bytes || 0) / 1024 / 1024).toFixed(2)),
        projected10kEventsDiskGb: Number(((Number(kilnStats.avg_event_disk_bytes || 0) * 10_000) / 1024 / 1024 / 1024).toFixed(2)),
        projected10kEventsTextGb: Number(((Number(kilnStats.avg_event_text_bytes || 0) * 10_000) / 1024 / 1024 / 1024).toFixed(2)),
      },
      topTables: tables.map((t) => ({
        table: t.table_name,
        liveRows: Number(t.live_rows),
        totalMb: Number((Number(t.total_bytes) / 1024 / 1024).toFixed(2)),
        tableMb: Number((Number(t.table_bytes) / 1024 / 1024).toFixed(2)),
        indexMb: Number((Number(t.index_bytes) / 1024 / 1024).toFixed(2)),
        toastMb: Number((Number(t.toast_bytes) / 1024 / 1024).toFixed(2)),
      })),
      queryPlans,
    };

    console.log(JSON.stringify(report, null, 2));
    if (outPath) {
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
    }
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[bench:db] FAILED:', err);
  process.exit(1);
});
