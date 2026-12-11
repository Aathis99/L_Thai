import { fail } from '../auth.js';
import { all, audit, one, type Db } from '../database.js';
import { calendarDate, integer, pressingText } from '../pressing/catalog.js';
import { validateEmployeesForSlot } from '../employee-selection/service.js';
import { finishingRequest, type Body, type Recorder } from './requests.js';

export function listFinishingIssues(db: Db) {
  return all(db, `SELECT
      'issue'::text AS source_kind,
      NULL::integer AS bisque_output_id,
      NULL::integer AS bisque_round_id,
      i.id,i.type_id,i.order_id,i.destination,i.finishing_ready,i.issued_at,
      i.purpose,i.customer_reference,i.customer_pieces,i.color_id,i.color_name,i.pieces_per_sqm,
      i.clay,i.net_pieces,i.glazed_pieces,i.finishing_confirmed_pieces,i.production_destination,i.production_clay,
      o.product_id,o.product_snapshot->>'product_code' product_code,o.product_snapshot->>'name' product_name,o.production_clay_color,
      least(i.net_pieces,i.finishing_confirmed_pieces)-i.glazed_pieces AS unglazed_pieces
    FROM finishing_issues i JOIN pressing_orders o ON o.id=i.order_id
    UNION ALL
    SELECT
      'bisque'::text AS source_kind,
      bo.id AS bisque_output_id,
      bo.round_id AS bisque_round_id,
      -bo.id AS id,bo.type_id,bo.order_id,'color'::text AS destination,true AS finishing_ready,bo.unloaded_at AS issued_at,
      o.purpose,o.customer_reference,o.customer_pieces,o.color_id,o.color_name,coalesce(bo.pieces_per_sqm,o.pieces_per_sqm) AS pieces_per_sqm,
      bo.clay,bo.good_pieces::double precision AS net_pieces,
      coalesce((SELECT sum(b.pieces) FROM glazing_batches b WHERE b.bisque_output_id=bo.id),0)::double precision AS glazed_pieces,
      bo.good_pieces AS finishing_confirmed_pieces,o.production_destination,o.production_clay,
      o.product_id,o.product_snapshot->>'product_code' product_code,o.product_snapshot->>'name' product_name,o.production_clay_color,
      (bo.good_pieces - coalesce((SELECT sum(b.pieces) FROM glazing_batches b WHERE b.bisque_output_id=bo.id),0))::double precision AS unglazed_pieces
    FROM kiln_bisque_outputs bo JOIN pressing_orders o ON o.id=bo.order_id
    WHERE bo.good_pieces > 0
    ORDER BY issued_at DESC, id DESC`);
}

export async function listFinishingIssuesPaged(db: Db, query: Record<string, any>) {
  const page = Math.max(1, Math.trunc(Number(query.page) || 1));
  const pageSize = Math.min(100, Math.max(1, Math.trunc(Number(query.pageSize) || 25)));
  const status = typeof query.status === 'string' ? query.status.trim() : 'active';
  const search = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';

  const baseSql = `SELECT
      'issue'::text AS source_kind,
      NULL::integer AS bisque_output_id,
      NULL::integer AS bisque_round_id,
      i.id,i.type_id,i.order_id,i.destination,i.finishing_ready,i.issued_at,
      i.purpose,i.customer_reference,i.customer_pieces,i.color_id,i.color_name,i.pieces_per_sqm,
      i.clay,i.net_pieces,i.glazed_pieces,i.finishing_confirmed_pieces,i.production_destination,i.production_clay,
      o.product_id,o.product_snapshot->>'product_code' product_code,o.product_snapshot->>'name' product_name,o.production_clay_color,
      least(i.net_pieces,i.finishing_confirmed_pieces)-i.glazed_pieces AS unglazed_pieces
    FROM finishing_issues i JOIN pressing_orders o ON o.id=i.order_id
    WHERE i.destination='color' AND i.net_pieces > 0
    UNION ALL
    SELECT
      'bisque'::text AS source_kind,
      bo.id AS bisque_output_id,
      bo.round_id AS bisque_round_id,
      -bo.id AS id,bo.type_id,bo.order_id,'color'::text AS destination,true AS finishing_ready,bo.unloaded_at AS issued_at,
      o.purpose,o.customer_reference,o.customer_pieces,o.color_id,o.color_name,coalesce(bo.pieces_per_sqm,o.pieces_per_sqm) AS pieces_per_sqm,
      bo.clay,bo.good_pieces::double precision AS net_pieces,
      coalesce((SELECT sum(b.pieces) FROM glazing_batches b WHERE b.bisque_output_id=bo.id),0)::double precision AS glazed_pieces,
      bo.good_pieces AS finishing_confirmed_pieces,o.production_destination,o.production_clay,
      o.product_id,o.product_snapshot->>'product_code' product_code,o.product_snapshot->>'name' product_name,o.production_clay_color,
      (bo.good_pieces - coalesce((SELECT sum(b.pieces) FROM glazing_batches b WHERE b.bisque_output_id=bo.id),0))::double precision AS unglazed_pieces
    FROM kiln_bisque_outputs bo JOIN pressing_orders o ON o.id=bo.order_id
    WHERE bo.good_pieces > 0`;

  const where: string[] = [];
  const values: unknown[] = [];
  if (status === 'active') {
    where.push(`(NOT finishing_ready OR coalesce(unglazed_pieces, net_pieces) > 0)`);
  } else if (status === 'done') {
    where.push(`(finishing_ready AND coalesce(unglazed_pieces, 0) <= 0)`);
  }
  if (search) {
    values.push(`%${search}%`);
    const p = `$${values.length}`;
    where.push(`(abs(id)::text LIKE ${p} OR order_id::text LIKE ${p} OR lower(coalesce(customer_reference,'')) LIKE ${p} OR lower(coalesce(product_name,'')) LIKE ${p} OR lower(coalesce(product_code,'')) LIKE ${p} OR lower(coalesce(color_name,'')) LIKE ${p} OR lower(coalesce(clay,'')) LIKE ${p} OR (source_kind='bisque' AND 'ผ่านบรีส' LIKE ${p}))`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const offset = (page - 1) * pageSize;

  const [summaryRow, countRow, items] = await Promise.all([
    one(db, `WITH base AS (${baseSql})
      SELECT count(*) FILTER (WHERE NOT finishing_ready OR coalesce(unglazed_pieces, net_pieces) > 0)::integer AS active_count,
        count(*) FILTER (WHERE finishing_ready AND coalesce(unglazed_pieces, 0) <= 0)::integer AS done_count,
        count(*) FILTER (WHERE NOT finishing_ready)::integer AS pending_confirm_count,
        coalesce(sum(greatest(coalesce(unglazed_pieces, net_pieces), 0)) FILTER (WHERE NOT finishing_ready OR coalesce(unglazed_pieces, net_pieces) > 0), 0)::bigint AS total_unglazed_pieces
      FROM base`),
    one(db, `WITH base AS (${baseSql}) SELECT count(*)::integer AS total FROM base ${whereSql}`, values),
    all(db, `WITH base AS (${baseSql}) SELECT * FROM base ${whereSql} ORDER BY issued_at DESC, id DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`, [...values, pageSize, offset]),
  ]);

  const total = Number(countRow?.total ?? 0);
  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    summary: {
      activeCount: Number(summaryRow?.active_count ?? 0),
      doneCount: Number(summaryRow?.done_count ?? 0),
      pendingConfirmCount: Number(summaryRow?.pending_confirm_count ?? 0),
      totalUnglazedPieces: Number(summaryRow?.total_unglazed_pieces ?? 0),
    },
  };
}

export function listGlazing(db: Db) {
  return all(db, `SELECT b.*,to_char(b.worked_on,'YYYY-MM-DD') AS worked_on,
    (b.bisque_output_id IS NOT NULL) AS from_bisque,
    bo.round_id AS bisque_round_id,
    coalesce(i.order_id, bo.order_id) AS order_id,
    o.customer_reference,o.color_name,
    coalesce(i.type_id, bo.type_id) AS type_id,
    o.product_id,o.product_snapshot->>'product_code' product_code,o.product_snapshot->>'name' product_name,o.production_clay_color,
    ARRAY(SELECT concat_ws(' ',nullif(e.prefix,''),nullif(e.first_name,''),nullif(e.last_name,''))
      FROM glazing_batch_workers w JOIN employees e ON e.id=w.employee_id
      WHERE w.batch_id=b.id ORDER BY e.id) AS workers
    FROM glazing_batches b
    LEFT JOIN finishing_issues i ON i.id=b.issue_id
    LEFT JOIN kiln_bisque_outputs bo ON bo.id=b.bisque_output_id
    JOIN pressing_orders o ON o.id=coalesce(i.order_id, bo.order_id)
    ORDER BY b.id DESC`);
}

export async function listGlazingPaged(db: Db, query: Record<string, any>) {
  const page = Math.max(1, Math.trunc(Number(query.page) || 1));
  const pageSize = Math.min(100, Math.max(1, Math.trunc(Number(query.pageSize) || 50)));
  const from = typeof query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.from) ? query.from : '';
  const to = typeof query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.to) ? query.to : '';
  const search = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';

  const where: string[] = [];
  const values: unknown[] = [];
  if (from) {
    values.push(from);
    where.push(`b.worked_on >= $${values.length}::date`);
  }
  if (to) {
    values.push(to);
    where.push(`b.worked_on <= $${values.length}::date`);
  }
  if (search) {
    values.push(`%${search}%`);
    const p = `$${values.length}`;
    where.push(`(b.id::text LIKE ${p} OR coalesce(b.issue_id::text,'') LIKE ${p} OR coalesce(b.bisque_output_id::text,'') LIKE ${p} OR o.id::text LIKE ${p} OR lower(coalesce(o.customer_reference,'')) LIKE ${p} OR lower(coalesce(o.product_snapshot->>'name','')) LIKE ${p} OR lower(coalesce(o.product_snapshot->>'product_code','')) LIKE ${p} OR lower(coalesce(o.color_name,'')) LIKE ${p} OR lower(b.clay) LIKE ${p} OR EXISTS (SELECT 1 FROM glazing_batch_workers bw JOIN employees e ON e.id=bw.employee_id WHERE bw.batch_id=b.id AND (lower(coalesce(e.code,'')) LIKE ${p} OR lower(concat_ws(' ',nullif(e.prefix,''),e.first_name,nullif(e.last_name,''))) LIKE ${p})))`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const offset = (page - 1) * pageSize;

  const [summaryRow, countRow, items] = await Promise.all([
    one(db, `SELECT
      count(*)::integer AS total_batches,
      coalesce(sum(good_pieces),0)::bigint AS total_good_pieces,
      coalesce(sum(pressing_waste + glazing_waste),0)::bigint AS total_waste_pieces,
      count(*) FILTER (WHERE worked_on = (now() AT TIME ZONE 'Asia/Bangkok')::date)::integer AS today_batches,
      coalesce(sum(good_pieces) FILTER (WHERE worked_on = (now() AT TIME ZONE 'Asia/Bangkok')::date),0)::bigint AS today_good_pieces
      FROM glazing_batches`),
    one(db, `SELECT count(*)::integer AS total
      FROM glazing_batches b
      LEFT JOIN pressing_issues pi ON pi.id=b.issue_id
      LEFT JOIN kiln_bisque_outputs bo ON bo.id=b.bisque_output_id
      JOIN pressing_orders o ON o.id=coalesce(pi.order_id, bo.order_id)
      ${whereSql}`, values),
    all(db, `SELECT b.*,to_char(b.worked_on,'YYYY-MM-DD') AS worked_on,
      (b.bisque_output_id IS NOT NULL) AS from_bisque,
      bo.round_id AS bisque_round_id,
      coalesce(pi.order_id, bo.order_id) AS order_id,
      o.customer_reference,o.color_name,
      coalesce(pi.type_id, bo.type_id) AS type_id,
      o.product_id,
      o.product_snapshot->>'product_code' product_code,o.product_snapshot->>'name' product_name,o.production_clay_color,
      ARRAY(SELECT concat_ws(' ',nullif(e.prefix,''),nullif(e.first_name,''),nullif(e.last_name,''))
        FROM glazing_batch_workers w JOIN employees e ON e.id=w.employee_id
        WHERE w.batch_id=b.id ORDER BY e.id) AS workers
      FROM glazing_batches b
      LEFT JOIN pressing_issues pi ON pi.id=b.issue_id
      LEFT JOIN kiln_bisque_outputs bo ON bo.id=b.bisque_output_id
      JOIN pressing_orders o ON o.id=coalesce(pi.order_id, bo.order_id)
      ${whereSql}
      ORDER BY b.worked_on DESC, b.id DESC
      LIMIT $${values.length + 1} OFFSET $${values.length + 2}`, [...values, pageSize, offset]),
  ]);

  const total = Number(countRow?.total ?? 0);
  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    summary: {
      totalBatches: Number(summaryRow?.total_batches ?? 0),
      totalGoodPieces: Number(summaryRow?.total_good_pieces ?? 0),
      totalWastePieces: Number(summaryRow?.total_waste_pieces ?? 0),
      todayBatches: Number(summaryRow?.today_batches ?? 0),
      todayGoodPieces: Number(summaryRow?.today_good_pieces ?? 0),
    },
  };
}

export function confirmFinishingIssue(db: Db, body: Body, actor: Recorder) {
  const id = integer(body.issue_id, 'ใบเบิก');
  const pieces = integer(body.pieces, 'ยอดค้างที่ตรวจแล้ว');
  return finishingRequest(db, 'confirm-issue', body, { id, pieces }, async () => {
    const issue = await one(db, 'SELECT * FROM finishing_issues WHERE id=$1', [id]);
    if (!issue || (!issue.customer_pieces && issue.purpose !== 'stock') || ((issue.destination === 'color' || issue.destination === 'bisque') && !issue.color_id))
      fail('กรุณาเติมข้อมูลใบสั่งผลิตก่อนยืนยันใบเบิก', 409);
    if (issue.production_destination === 'color' && issue.destination === 'kiln')
      fail('ปลายทางใบเบิกต่างจากเส้นทางผลิตของใบสั่ง กรุณาตรวจและแก้ใบเบิกก่อนยืนยัน', 409);
    if (issue.production_destination === 'kiln' && issue.destination !== 'kiln')
      fail('ปลายทางใบเบิกต่างจากเส้นทางผลิตของใบสั่ง กรุณาตรวจและแก้ใบเบิกก่อนยืนยัน', 409);
    if (issue.clay !== issue.production_clay)
      fail('ประเภทดินในใบเบิกต่างจากใบสั่งผลิต กรุณาตรวจยอดค้างก่อนยืนยัน', 409);
    if (issue.finishing_ready) fail('ใบเบิกนี้ยืนยันแล้ว', 409);
    if (pieces > issue.net_pieces) fail('ยอดที่ยืนยันเกินยอดเบิกสุทธิ', 409);
    await db.query('UPDATE pressing_issues SET finishing_ready=true,finishing_confirmed_pieces=$2,finishing_clay=$3 WHERE id=$1',
      [id, pieces, issue.clay]);
    await audit(db, actor.username, 'ตรวจยืนยันยอดค้างใบเบิก', id + ' · ' + pieces + ' แผ่น');
    return id;
  });
}

function glazingCounts(body: Body, minimum = 1) {
  const pieces = integer(body.pieces, 'จำนวนแผ่นที่รับมาชุบ', minimum);
  const pressingWaste = integer(body.pressing_waste, 'แผ่นปั๊มเสีย', 0);
  const glazingWaste = integer(body.glazing_waste, 'แผ่นชุบเสีย', 0);
  const good = integer(body.good_pieces, 'แผ่นดีพร้อมเผา', 0);
  if (pressingWaste + glazingWaste + good !== pieces) fail('ผลชุบรวมต้องเท่ากับจำนวนที่รับมาชุบ');
  return { pieces, pressingWaste, glazingWaste, good };
}

export async function recordGlazing(db: Db, body: Body, actor: Recorder) {
  const hasBisque = body.bisque_output_id !== undefined && body.bisque_output_id !== null && body.bisque_output_id !== '';
  const bisqueOutputId = hasBisque ? integer(body.bisque_output_id, 'รายการแผ่นบรีส') : null;
  const issueId = hasBisque ? null : integer(body.issue_id, 'ใบเบิก');
  const workedOn = calendarDate(body.worked_on, 'วันที่ชุบ');
  const { pieces, pressingWaste, glazingWaste, good } = glazingCounts(body);
  if (!Array.isArray(body.worker_ids) || !body.worker_ids.length) fail('กรุณาเลือกผู้ทำงานอย่างน้อยหนึ่งคน');
  const workers = [...new Set(body.worker_ids.map(id => integer(id, 'ผู้ทำงาน')))].sort((a, b) => a - b);
  const payload = hasBisque
    ? { bisqueOutputId, workedOn, pieces, pressingWaste, glazingWaste, good, workers }
    : { issueId, workedOn, pieces, pressingWaste, glazingWaste, good, workers };
  return finishingRequest(db, 'glazing', body, payload, async () => {
    await validateEmployeesForSlot(db, 'glazing.worker', workers, 'ผู้ทำงานชุบเคลือบ');

    if (bisqueOutputId !== null) {
      const bo = await one(db, `SELECT bo.*,to_char(bo.unloaded_at AT TIME ZONE 'Asia/Bangkok','YYYY-MM-DD') AS unloaded_on,
        o.color_id,o.purpose,o.customer_pieces,coalesce(bo.pieces_per_sqm,o.pieces_per_sqm) AS eff_rate,
        coalesce((SELECT sum(b.pieces) FROM glazing_batches b WHERE b.bisque_output_id=bo.id),0)::double precision AS glazed_pieces
        FROM kiln_bisque_outputs bo JOIN pressing_orders o ON o.id=bo.order_id WHERE bo.id=$1`, [bisqueOutputId]);
      if (!bo) fail('ไม่พบรายการแผ่นบรีสพร้อมชุบ', 404);
      if ((!bo.customer_pieces && bo.purpose !== 'stock') || !bo.color_id)
        fail('ใบสั่งผลิตนี้ไม่มีข้อมูลสีเคลือบสำหรับงานชุบ', 409);
      if (workedOn < bo.unloaded_on) fail('วันที่ชุบต้องตรงกับหรือหลังวันที่เอาออกจากเตาบรีส');
      if (pieces > bo.good_pieces - bo.glazed_pieces)
        fail('จำนวนแผ่นเกินยอดบรีสดีที่ยังบันทึกชุบได้', 409);

      const { id } = await one(db, `INSERT INTO glazing_batches(issue_id,bisque_output_id,worked_on,pieces,pressing_waste,glazing_waste,
        good_pieces,clay,pieces_per_sqm,recorded_by) VALUES(NULL,$1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [bisqueOutputId, workedOn, pieces, pressingWaste, glazingWaste, good, bo.clay, bo.eff_rate, actor.id]);
      await db.query('INSERT INTO glazing_batch_workers(batch_id,employee_id) SELECT $1,unnest($2::integer[])', [id, workers]);
      await audit(db, actor.username, 'บันทึกชุดงานชุบเคลือบ (ผ่านบรีส)', String(id));
      return id;
    }

    const issue = await one(db, `SELECT *,to_char(issued_at AT TIME ZONE 'Asia/Bangkok','YYYY-MM-DD') AS issued_on
      FROM finishing_issues WHERE id=$1`, [issueId]);
    if (!issue || issue.destination !== 'color') fail('ไม่พบใบเบิกไปงานชุบ', 404);
    if (!issue.finishing_ready || (!issue.customer_pieces && issue.purpose !== 'stock') || !issue.color_id)
      fail('กรุณาตรวจยืนยันใบเบิกและข้อมูลใบสั่งผลิตก่อนบันทึกชุบ', 409);
    if (workedOn < issue.issued_on) fail('วันที่ชุบต้องตรงกับหรือหลังวันที่เบิก');
    if (pieces > Math.min(issue.net_pieces, issue.finishing_confirmed_pieces ?? Infinity) - issue.glazed_pieces)
      fail('จำนวนแผ่นเกินยอดเบิกที่ยังบันทึกชุบได้', 409);

    const { id } = await one(db, `INSERT INTO glazing_batches(issue_id,worked_on,pieces,pressing_waste,glazing_waste,
      good_pieces,clay,pieces_per_sqm,recorded_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [issueId, workedOn, pieces, pressingWaste, glazingWaste, good, issue.clay, issue.pieces_per_sqm, actor.id]);
    await db.query('INSERT INTO glazing_batch_workers(batch_id,employee_id) SELECT $1,unnest($2::integer[])', [id, workers]);
    await audit(db, actor.username, 'บันทึกชุดงานชุบเคลือบ', String(id));
    return id;
  });
}

export function correctGlazing(db: Db, body: Body, actor: Recorder) {
  const id = integer(body.batch_id, 'ชุดชุบ');
  const counts = glazingCounts(body, 0);
  const reason = pressingText(body.reason, 'เหตุผลที่แก้ผลชุบ', true);
  return finishingRequest(db, 'glazing-correction', body, { id, ...counts, reason }, async () => {
    const row = await one(db, `SELECT b.*,
      CASE
        WHEN b.issue_id IS NOT NULL THEN least(i.net_pieces,i.finishing_confirmed_pieces)-i.glazed_pieces+b.pieces
        ELSE bo.good_pieces - coalesce((SELECT sum(x.pieces) FROM glazing_batches x WHERE x.bisque_output_id=bo.id),0) + b.pieces
      END AS available,
      (coalesce((SELECT sum(pieces) FROM firing_loads WHERE batch_id=b.id),0)+
      coalesce((SELECT sum(pieces) FROM kiln_workflow_debits WHERE batch_id=b.id),0))::double precision AS loaded
      FROM glazing_batches b
      LEFT JOIN finishing_issues i ON i.id=b.issue_id
      LEFT JOIN kiln_bisque_outputs bo ON bo.id=b.bisque_output_id
      WHERE b.id=$1`, [id]);
    if (!row) fail('ไม่พบชุดงานชุบ', 404);
    if (counts.good < row.loaded) fail('ยอดดีใหม่ต่ำกว่ายอดเข้าเตาแล้ว', 409);
    if (counts.pieces > row.available) fail('จำนวนแผ่นเกินยอดเบิกที่ยังบันทึกชุบได้', 409);
    await db.query(`UPDATE glazing_batches SET pieces=$2,pressing_waste=$3,glazing_waste=$4,good_pieces=$5 WHERE id=$1`,
      [id, counts.pieces, counts.pressingWaste, counts.glazingWaste, counts.good]);
    await audit(db, actor.username, 'แก้ยอดงานชุบ',
      id + ' · ' + [row.pieces, row.pressing_waste, row.glazing_waste, row.good_pieces].join('/') +
      ' -> ' + [counts.pieces, counts.pressingWaste, counts.glazingWaste, counts.good].join('/') + ' · ' + reason);
    return id;
  });
}
