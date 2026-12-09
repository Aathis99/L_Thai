import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { productInput, tileFixture } from './tile-test-helpers.js';

test('multi-item order groups support atomic create, replay, rollback, append, edit guards, delete cleanup, and downstream pressing', async (t) => {
  const f = await tileFixture(t);
  const api = (path: string, method = 'GET', body?: unknown) => f.call(path, method, body);
  const { pool } = f;

  const posId = (await api('/positions', 'POST', { name: 'คนงาน' })).body.id;
  const workerId = (
    await api('/employees', 'POST', { code: 'W01', first_name: 'สมชาย', last_name: 'ใจดี', position_id: posId })
  ).body.id;

  const color1 = (await api('/color-chart', 'POST', { name: 'น้ำเงินโคบอลต์' })).body.id;
  const color2 = (await api('/color-chart', 'POST', { name: 'เขียวหยก' })).body.id;
  const catalogBefore = await f.state();
  const redClay = catalogBefore.clay_types.find((c: any) => c.code === 'RED');
  const whiteClay = catalogBefore.clay_types.find((c: any) => c.code === 'WHITE');

  const p1 = (
    await api('/catalog/products', 'POST', {
      ...productInput,
      product_code: 'LT-422',
      name: 'กระเบื้อง 2*2',
      shape: 'สี่เหลี่ยมจัตุรัส',
      size_1: 2,
      size_2: 2,
      size_unit: 'in',
    })
  ).body.id;
  const p2 = (
    await api('/catalog/products', 'POST', {
      ...productInput,
      product_code: 'LT-428',
      name: 'กระเบื้อง 2*8 หนา 2 ซม.',
      shape: 'สี่เหลี่ยมผืนผ้า',
      size_1: 2,
      size_2: 8,
      size_unit: 'in',
      thickness_mm: 20,
    })
  ).body.id;
  const pMesh = (
    await api('/catalog/products', 'POST', {
      ...productInput,
      product_code: 'LT-F01',
      name: 'ใบพัด',
      shape: 'ใบพัด',
      size_1: 3,
      size_2: null,
      size_unit: 'in',
      mounting_type: 'mesh',
    })
  ).body.id;

  for (const [productId, name, rack, sqm] of [
    [p1, 'LT-422 · 2*2', 250, 360],
    [p2, 'LT-428 · 2*8 หนา 2 ซม.', 40, 64],
    [pMesh, 'LT-F01 · ใบพัด (ติดตาข่าย)', 100, 260],
  ] as const) {
    assert.equal(
      (
        await api(`/catalog/products/${productId}/production-settings`, 'POST', {
          expected_body_id: null,
          body_id: null,
          new_body_name: name,
          production: { pieces_per_rack: rack, rest_days: 0, pieces_per_sqm: sqm, destination: 'color' },
        })
      ).status,
      201,
    );
  }

  // 1. Rollback atomically if one item fails (mesh product cannot be in stock order)
  const badStock = await api('/pressing/order-groups', 'POST', {
    purpose: 'stock',
    customer_reference: 'ST-BAD',
    items: [
      { product_id: p1, clay_type_id: redClay.id, color_id: color1, target_pieces: 500 },
      { product_id: pMesh, clay_type_id: redClay.id, color_id: color1, target_pieces: 300 },
    ],
  });
  assert.equal(badStock.status, 400);
  assert.match(badStock.body.error, /รายการที่ 2:/);
  assert.equal(Number((await pool.query('SELECT count(*) FROM pressing_order_groups')).rows[0].count), 0);
  assert.equal(Number((await pool.query('SELECT count(*) FROM pressing_orders')).rows[0].count), 0);

  // 2. Atomic multi-item customer order (3 distinct lines) + idempotent replay
  const reqId = `grp-${randomUUID()}`;
  const createPayload = {
    request_id: reqId,
    purpose: 'customer',
    customer_reference: 'OD-2026-001',
    note: 'ส่งโครงการเชียงใหม่',
    items: [
      { product_id: p1, clay_type_id: redClay.id, color_id: color1, customer_pieces: 500, allowance_percent: 10 },
      { product_id: p2, clay_type_id: whiteClay.id, color_id: color2, customer_pieces: 200, allowance_percent: 15 },
      { product_id: pMesh, clay_type_id: redClay.id, color_id: color1, customer_pieces: 300, allowance_percent: 10 },
    ],
  };
  const created = await api('/pressing/order-groups', 'POST', createPayload);
  assert.equal(created.status, 201);
  assert.equal(created.body.order_ids.length, 3);
  const groupId = created.body.id as number;
  const [line1Id, line2Id, line3Id] = created.body.order_ids as number[];

  // Replay with same request_id returns identical group without creating duplicates
  const replay = await api('/pressing/order-groups', 'POST', createPayload);
  assert.equal(replay.status, 201);
  assert.equal(replay.body.id, groupId);
  assert.deepEqual(replay.body.order_ids, [line1Id, line2Id, line3Id]);

  // 3. List grouped orders + verify metadata & summary
  const listed = await api('/pressing/order-groups?page=1&pageSize=15&status=short');
  assert.equal(listed.status, 200);
  assert.equal(listed.body.total, 1);
  assert.equal(listed.body.summary.totalGroups, 1);
  assert.equal(listed.body.summary.shortGroups, 1);
  assert.equal(listed.body.summary.totalOrders, 3);
  assert.equal(listed.body.summary.shortOrders, 3);
  const group = listed.body.items[0];
  assert.equal(group.group_id, groupId);
  assert.equal(group.customer_reference, 'OD-2026-001');
  assert.equal(group.note, 'ส่งโครงการเชียงใหม่');
  assert.equal(group.line_count, 3);
  assert.equal(group.can_delete, true);
  assert.equal(group.can_edit_reference, true);
  assert.deepEqual(
    group.lines.map((l: any) => [l.id, l.line_no, l.group_line_count, l.target_pieces]),
    [
      [line1Id, 1, 3, 550],
      [line2Id, 2, 3, 230],
      [line3Id, 3, 3, 330],
    ],
  );

  // 4. Edit header reference & note while unused -> updates both header and all child rows
  const renamed = await api(`/pressing/order-groups/${groupId}`, 'PUT', {
    customer_reference: 'OD-2026-001-REV',
    note: 'ส่งด่วนต้นเดือน',
  });
  assert.equal(renamed.status, 200);
  const childRefs = (await pool.query('SELECT DISTINCT customer_reference FROM pressing_orders WHERE group_id=$1', [groupId])).rows;
  assert.deepEqual(childRefs, [{ customer_reference: 'OD-2026-001-REV' }]);

  // 5. Append a 4th item to existing group -> inherits updated reference & sequential line_no = 4
  const appended = await api(`/pressing/order-groups/${groupId}/items`, 'POST', {
    request_id: `add-${randomUUID()}`,
    items: [
      { product_id: p1, clay_type_id: whiteClay.id, color_id: color2, customer_pieces: 100, allowance_percent: 10 },
    ],
  });
  assert.equal(appended.status, 201);
  assert.equal(appended.body.order_ids.length, 4);
  const line4Id = appended.body.order_ids[3] as number;
  const line4Row = (await pool.query('SELECT line_no, customer_reference FROM pressing_orders WHERE id=$1', [line4Id])).rows[0];
  assert.equal(line4Row.line_no, 4);
  assert.equal(line4Row.customer_reference, 'OD-2026-001-REV');

  // 6. Record pressing output on line 1 (full 550 pieces = 2 racks of 250 + 50 loose)
  const pressed = await api('/pressing/entries', 'POST', {
    request_id: `ent-${randomUUID()}`,
    order_id: line1Id,
    pressed_on: '2026-12-08',
    employee_id: workerId,
    full_racks: 2,
    loose_pieces: 50,
  });
  assert.equal(pressed.status, 201);

  // 7. Guards once line 1 is used:
  // - Cannot rename customer_reference (409)
  const blockedRename = await api(`/pressing/order-groups/${groupId}`, 'PUT', {
    customer_reference: 'OD-CHANGED',
    note: 'อัปเดตหมายเหตุได้',
  });
  assert.equal(blockedRename.status, 409);

  // - Can STILL update note while keeping same reference
  const noteOnly = await api(`/pressing/order-groups/${groupId}`, 'PUT', {
    note: 'อัปเดตหมายเหตุหลังเริ่มปั๊ม',
  });
  assert.equal(noteOnly.status, 200);

  // - Cannot delete whole group (409)
  const blockedGroupDel = await api(`/pressing/order-groups/${groupId}`, 'DELETE');
  assert.equal(blockedGroupDel.status, 409);

  // - Can STILL delete unused line 4 individually
  const delLine4 = await api(`/pressing/orders/${line4Id}`, 'DELETE');
  assert.equal(delLine4.status, 200);

  // Verify group progress reflects 1/3 complete and updated note
  const afterPress = await api('/pressing/order-groups?page=1&pageSize=15&status=short');
  assert.equal(afterPress.body.items[0].line_count, 3);
  assert.equal(afterPress.body.items[0].completed_lines, 1);
  assert.equal(afterPress.body.items[0].short_lines, 2);
  assert.equal(afterPress.body.items[0].note, 'อัปเดตหมายเหตุหลังเริ่มปั๊ม');
  assert.equal(afterPress.body.items[0].can_delete, false);
  assert.equal(afterPress.body.items[0].can_edit_reference, false);

  // 8. Deleting the last line of a separate unused group auto-deletes its empty header
  const tempGroup = await api('/pressing/order-groups', 'POST', {
    purpose: 'stock',
    customer_reference: 'ST-TEMP',
    items: [{ product_id: p1, clay_type_id: redClay.id, color_id: color1, target_pieces: 250 }],
  });
  assert.equal(tempGroup.status, 201);
  const tempGroupId = tempGroup.body.id as number;
  const tempLineId = tempGroup.body.order_ids[0] as number;
  assert.equal((await api(`/pressing/orders/${tempLineId}`, 'DELETE')).status, 200);
  const remainingTempGroup = (await pool.query('SELECT id FROM pressing_order_groups WHERE id=$1', [tempGroupId])).rows;
  assert.equal(remainingTempGroup.length, 0);

  // 9. Deleting an entire unused multi-line group removes both lines and header
  const tempMulti = await api('/pressing/order-groups', 'POST', {
    purpose: 'stock',
    items: [
      { product_id: p1, clay_type_id: redClay.id, color_id: color1, target_pieces: 250 },
      { product_id: p2, clay_type_id: whiteClay.id, color_id: color2, target_pieces: 80 },
    ],
  });
  assert.equal(tempMulti.status, 201);
  assert.equal((await api(`/pressing/order-groups/${tempMulti.body.id}`, 'DELETE')).status, 200);
  const remainingMulti = (await pool.query('SELECT id FROM pressing_order_groups WHERE id=$1', [tempMulti.body.id])).rows;
  assert.equal(remainingMulti.length, 0);

  // 10. Downstream kiln workflow still loads all 3 lines of the active order group cleanly
  const kiln = await api('/kiln/state');
  assert.equal(kiln.status, 200);
  const kilnItems = (kiln.body.state?.items ?? []) as any[];
  const kilnOrderIds = new Set(kilnItems.map((item: any) => item.orderId));
  assert.ok(kilnOrderIds.has(line1Id));
  assert.ok(kilnOrderIds.has(line2Id));
  assert.ok(kilnOrderIds.has(line3Id));
});
