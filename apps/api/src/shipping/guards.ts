import { fail } from '../auth.js';
import { all, one, type Db } from '../database.js';

/**
 * Ensures every order with confirmed shipping transfers (dispatched or received)
 * still has enough ready-to-ship pieces (completed mesh if requires_mesh, else QC allocated).
 * Called after QC mutations, legacy allocation voids, and mesh voids.
 */
export async function assertShippingOrderBalances(db: Db): Promise<void> {
  const violated = await all(
    db,
    `WITH shipped AS (
       SELECT
         i.order_id,
         sum(i.pieces)::integer AS shipped_pieces,
         string_agg(DISTINCT t.transfer_no, ', ' ORDER BY t.transfer_no) AS transfer_nos
       FROM shipping_transfer_items i
       JOIN shipping_transfers t ON t.id = i.transfer_id
       WHERE i.source_kind = 'order'
         AND i.order_id IS NOT NULL
         AND t.status IN ('dispatched', 'received')
       GROUP BY i.order_id
     ),
     mesh_done AS (
       SELECT order_id, sum(pieces)::integer AS completed_pieces
       FROM tile_mesh_entries
       WHERE voided_at IS NULL
       GROUP BY order_id
     )
     SELECT
       s.order_id,
       s.shipped_pieces,
       s.transfer_nos,
       o.customer_reference,
       o.requires_mesh,
       CASE
         WHEN o.requires_mesh THEN coalesce(m.completed_pieces, 0)
         ELSE coalesce(b.ready_pieces, 0)
       END::integer AS ready_pieces
     FROM shipped s
     JOIN pressing_orders o ON o.id = s.order_id
     LEFT JOIN finishing_order_balances b ON b.id = s.order_id
     LEFT JOIN mesh_done m ON m.order_id = s.order_id
     WHERE s.shipped_pieces > CASE
       WHEN o.requires_mesh THEN coalesce(m.completed_pieces, 0)
       ELSE coalesce(b.ready_pieces, 0)
     END
     LIMIT 1`,
  );

  if (violated.length > 0) {
    const row = violated[0];
    const ref = row.customer_reference ? ` (${row.customer_reference})` : '';
    const stageLabel = row.requires_mesh ? 'ยอดติดตาข่ายเสร็จ' : 'ยอดพร้อมส่งจาก QC';
    fail(
      `ไม่สามารถลด${stageLabel}ของใบสั่ง #${row.order_id}${ref} ต่ำกว่ายอดที่ยืนยันจัดส่งแล้ว (${row.shipped_pieces} แผ่น · ใบโอน ${row.transfer_nos}) กรุณายกเลิกใบโอนจัดส่งที่เกี่ยวข้องก่อน`,
      409,
    );
  }
}

/**
 * Prevents voiding a finished_stock_movements row directly from Stock when it belongs
 * to an active (dispatched or received) shipping transfer.
 */
export async function assertFinishedMovementNotLinkedToShipping(db: Db, movementId: number): Promise<void> {
  const linked = await one(
    db,
    `SELECT t.id, t.transfer_no
     FROM shipping_transfer_items i
     JOIN shipping_transfers t ON t.id = i.transfer_id
     WHERE i.finished_stock_movement_id = $1
       AND t.status IN ('dispatched', 'received')
     LIMIT 1`,
    [movementId],
  );
  if (linked) {
    fail(
      `รายการเบิกสต็อกนี้ผูกอยู่กับใบโอนจัดส่ง ${linked.transfer_no} กรุณายกเลิกที่หน้า "งานจัดส่ง" เพื่อคืนยอดสต็อกและปรับสถานะใบโอนให้ตรงกัน`,
      409,
    );
  }
}
