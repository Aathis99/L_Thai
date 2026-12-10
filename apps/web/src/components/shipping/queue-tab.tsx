"use client";

import { useMemo, useState } from "react";
import { count } from "../../lib/pressing";
import {
  computeBoxesFromPieces,
  formatBoxFraction,
  stockQueueKey,
  type ShippingOrderQueueItem,
  type ShippingStockQueueItem,
} from "../../lib/shipping";
import { Section } from "../pressing/shared";

export default function ShippingQueueTab({
  orderQueue,
  stockQueue,
  canCreate,
  onCreateFromSelection,
}: {
  orderQueue: ShippingOrderQueueItem[];
  stockQueue: ShippingStockQueueItem[];
  canCreate: boolean;
  onCreateFromSelection: (orders: ShippingOrderQueueItem[], stocks: ShippingStockQueueItem[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<number>>(() => new Set());
  const [selectedStockKeys, setSelectedStockKeys] = useState<Set<string>>(() => new Set());

  const q = search.trim().toLowerCase();

  const filteredOrders = useMemo(() => {
    if (!q) return orderQueue;
    return orderQueue.filter((item) =>
      [item.job_no, item.customer_name, item.product_code, item.product_name, item.detail_label, `#${item.order_id}`]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [orderQueue, q]);

  const filteredStocks = useMemo(() => {
    if (!q) return stockQueue;
    return stockQueue.filter((item) =>
      [item.product_code, item.product_name, item.type_name, item.clay, item.color_name, item.grade]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [q, stockQueue]);

  const toggleOrder = (orderId: number) => {
    setSelectedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  };

  const toggleStock = (key: string) => {
    setSelectedStockKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectedOrders = useMemo(
    () => orderQueue.filter((item) => selectedOrderIds.has(item.order_id)),
    [orderQueue, selectedOrderIds],
  );
  const selectedStocks = useMemo(
    () => stockQueue.filter((item) => selectedStockKeys.has(stockQueueKey(item))),
    [stockQueue, selectedStockKeys],
  );
  const totalSelected = selectedOrders.length + selectedStocks.length;

  const launchDraft = () => {
    onCreateFromSelection(selectedOrders, selectedStocks);
    setSelectedOrderIds(new Set());
    setSelectedStockKeys(new Set());
  };

  return (
    <div className="shipping-queue-wrap">
      <div className="shipping-toolbar">
        <label className="search shipping-search">
          <input
            type="search"
            placeholder="ค้น JOB NO, ชื่อลูกค้า, รหัส/ชื่อสินค้า, หรือสี…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        {canCreate ? (
          <div className="shipping-toolbar-actions">
            {totalSelected > 0 ? (
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setSelectedOrderIds(new Set());
                  setSelectedStockKeys(new Set());
                }}
              >
                ล้างที่เลือก ({count(totalSelected)})
              </button>
            ) : null}
            <button
              type="button"
              className="button primary"
              onClick={launchDraft}
            >
              {totalSelected > 0
                ? `+ สร้างใบโอนจากที่เลือก (${count(totalSelected)} รายการ)`
                : "+ สร้างใบโอนเปล่า / รายการอิสระ"}
            </button>
          </div>
        ) : null}
      </div>

      <Section
        title={`คิวออเดอร์พร้อมส่งคงเหลือ (${count(filteredOrders.length)} รายการ)`}
      >
        {filteredOrders.length === 0 ? (
          <p className="helper">
            {orderQueue.length === 0
              ? "ยังไม่มีรายการออเดอร์ที่พร้อมจัดส่ง (ต้องผ่าน QC จัดสรรให้ออเดอร์ และติดตาข่ายเสร็จหากเป็นรุ่นติดตาข่าย)"
              : "ไม่พบรายการที่ตรงกับคำค้นหา"}
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {canCreate ? <th style={{ width: 42 }}>เลือก</th> : null}
                  <th>JOB NO / ลูกค้า</th>
                  <th>สินค้า / รายละเอียด</th>
                  <th className="num-col">พร้อมส่ง (แผ่น)</th>
                  <th className="num-col">ส่งแล้ว (แผ่น)</th>
                  <th className="num-col">คงเหลือรอส่ง</th>
                  <th>ประมาณกล่อง (ในประเทศ)</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((item) => {
                  const checked = selectedOrderIds.has(item.order_id);
                  const est = computeBoxesFromPieces(item.available_pieces, item.pieces_per_box_domestic);
                  return (
                    <tr key={item.order_id}>
                      {canCreate ? (
                        <td>
                          <input
                            type="checkbox"
                            checked={checked}
                            aria-label={`เลือกใบสั่ง #${item.order_id}`}
                            onChange={() => toggleOrder(item.order_id)}
                          />
                        </td>
                      ) : null}
                      <td>
                        <strong>{item.job_no || `#${item.order_id}`}</strong>
                        <span className="subtext">
                          {item.customer_name || "ไม่ระบุชื่อลูกค้า"} · ใบสั่ง #{item.order_id}
                        </span>
                      </td>
                      <td>
                        <strong>
                          {item.product_code ? `${item.product_code} · ` : ""}
                          {item.product_name}
                        </strong>
                        <span className="subtext">
                          {item.detail_label}
                          {item.requires_mesh ? " · ติดตาข่ายแล้ว" : ""}
                        </span>
                      </td>
                      <td className="num-col">{count(item.ready_pieces)}</td>
                      <td className="num-col">{count(item.shipped_pieces)}</td>
                      <td className="num-col">
                        <strong>{count(item.available_pieces)}</strong>
                        {item.draft_pieces > 0 ? (
                          <span className="subtext">อยู่ในร่าง {count(item.draft_pieces)}</span>
                        ) : null}
                      </td>
                      <td>
                        {item.pieces_per_box_domestic ? (
                          <>
                            <strong>{formatBoxFraction(est.boxes, est.loosePieces)}</strong>
                            <span className="subtext">
                              กล่อง {item.box_code || "—"} ({count(item.pieces_per_box_domestic)} แผ่น/กล่อง)
                            </span>
                          </>
                        ) : (
                          <span className="subtext">ยังไม่ตั้งค่ากล่อง</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section
        title={`สต็อกสินค้าสำเร็จพร้อมเบิกจัดส่ง (${count(filteredStocks.length)} รายการ)`}
      >
        {filteredStocks.length === 0 ? (
          <p className="helper">
            {stockQueue.length === 0 ? "ยังไม่มีสต็อกสินค้าสำเร็จคงเหลือ" : "ไม่พบรายการที่ตรงกับคำค้นหา"}
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {canCreate ? <th style={{ width: 42 }}>เลือก</th> : null}
                  <th>สินค้า / ขนาด</th>
                  <th>ดิน / สี / เกรด</th>
                  <th className="num-col">คงเหลือ (แผ่น)</th>
                  <th>ประมาณกล่อง (ในประเทศ)</th>
                </tr>
              </thead>
              <tbody>
                {filteredStocks.map((item) => {
                  const key = stockQueueKey(item);
                  const checked = selectedStockKeys.has(key);
                  const est = computeBoxesFromPieces(item.balance, item.pieces_per_box_domestic);
                  return (
                    <tr key={key}>
                      {canCreate ? (
                        <td>
                          <input
                            type="checkbox"
                            checked={checked}
                            aria-label={`เลือกสต็อก ${item.product_name || item.type_name}`}
                            onChange={() => toggleStock(key)}
                          />
                        </td>
                      ) : null}
                      <td>
                        <strong>
                          {item.product_code ? `${item.product_code} · ` : ""}
                          {item.product_name || item.type_name || `${item.type_width}×${item.type_length}`}
                        </strong>
                      </td>
                      <td>
                        ดิน{item.clay}
                        {item.production_clay_color ? ` (${item.production_clay_color})` : ""}
                        {item.color_name ? ` · ${item.color_name}` : ""}
                        {item.grade ? ` · เกรด ${item.grade}` : ""}
                      </td>
                      <td className="num-col"><strong>{count(item.balance)}</strong></td>
                      <td>
                        {item.pieces_per_box_domestic ? (
                          <>
                            <strong>{formatBoxFraction(est.boxes, est.loosePieces)}</strong>
                            <span className="subtext">
                              กล่อง {item.box_code || "—"} ({count(item.pieces_per_box_domestic)} แผ่น/กล่อง)
                            </span>
                          </>
                        ) : (
                          <span className="subtext">ยังไม่ตั้งค่ากล่อง</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
