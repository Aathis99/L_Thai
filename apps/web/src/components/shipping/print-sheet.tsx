"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { count } from "../../lib/pressing";
import {
  formatBoxFraction,
  formatShippingDateTime,
  formatThaiDate,
  packingMarketLabels,
  type ShippingTransferDetail,
} from "../../lib/shipping";
import "./print.css";

export default function ShippingPrintSheet({
  transfer,
  onClose,
}: {
  transfer: ShippingTransferDetail;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const title = transfer.status === "draft" ? "ใบโอนสินค้า (ใบร่าง)" : "ใบโอนสินค้า";
  const totalBoxes = transfer.items.reduce((sum, item) => sum + item.boxes, 0);
  const totalLoose = transfer.items.reduce((sum, item) => sum + item.loose_pieces, 0);
  const totalPieces = transfer.items.reduce((sum, item) => sum + item.pieces, 0);

  const minRows = 15;
  const blankRows = Math.max(0, minRows - transfer.items.length);

  const signatories = [
    { role: "ผู้ขอเบิก", name: transfer.requester_employee_name },
    { role: "ผู้อนุมัติ", name: transfer.approver_employee_name },
    { role: "บัญชี-ลำปาง", name: transfer.lampang_account_employee_name },
    { role: "ผู้ส่งของ", name: transfer.sender_employee_name },
    { role: "ผู้รับของ", name: transfer.receiver_name },
    { role: "บัญชี-กรุงเทพฯ", name: transfer.bkk_account_name },
  ];

  const overlay = (
    <div className="ship-print-overlay" role="dialog" aria-modal="true" aria-label={`พิมพ์ใบโอน ${transfer.transfer_no}`}>
      <div className="ship-print-tools">
        <div>
          <strong>ตัวอย่างพิมพ์ A4 แนวนอน · {transfer.transfer_no}</strong>
          <span className="subtext" style={{ display: "inline", marginLeft: 10 }}>
            ({title} · มาตรฐานบรรจุ: {packingMarketLabels[transfer.packing_market]})
          </span>
        </div>
        <div className="row-actions">
          <button type="button" className="button primary" onClick={() => window.print()}>
            พิมพ์ / บันทึก PDF
          </button>
          <button type="button" className="button secondary" onClick={onClose}>
            ปิดหน้าตัวอย่าง
          </button>
        </div>
      </div>

      <article className="ship-paper">
        {transfer.status === "voided" ? (
          <div className="ship-paper-void-banner">
            เอกสารนี้ถูกยกเลิกแล้ว ({transfer.void_reason || "ไม่ระบุเหตุผล"})
          </div>
        ) : null}

        <table className="ship-paper-head-table">
          <tbody>
            <tr>
              <td rowSpan={2} className="ship-paper-title" style={{ width: "25%" }}>
                {title}
              </td>
              <td rowSpan={2} style={{ width: "14%", textAlign: "center", fontWeight: 600, whiteSpace: "nowrap" }}>
                Customer from
              </td>
              <td rowSpan={2} className="ship-paper-dest" style={{ width: "29%" }}>
                {transfer.destination_name}
              </td>
              <td className="ship-paper-docmeta" style={{ width: "32%" }}>
                เลขที่ &nbsp; {transfer.transfer_no}
              </td>
            </tr>
            <tr>
              <td className="ship-paper-docmeta">
                วันที่ &nbsp; {formatThaiDate(transfer.transfer_at)}
              </td>
            </tr>
          </tbody>
        </table>

        <table className="ship-paper-table">
          <colgroup>
            <col style={{ width: "4.5%" }} />
            <col style={{ width: "6.5%" }} />
            <col style={{ width: "11%" }} />
            <col style={{ width: "13.5%" }} />
            <col style={{ width: "7.5%" }} />
            <col style={{ width: "7.5%" }} />
            <col style={{ width: "9%" }} />
            <col style={{ width: "17.5%" }} />
            <col style={{ width: "7.5%" }} />
            <col style={{ width: "8%" }} />
            <col style={{ width: "7.5%" }} />
          </colgroup>
          <thead>
            <tr>
              <th rowSpan={2}>ลำดับ</th>
              <th rowSpan={2}>โอนออก<br />จากคลัง</th>
              <th rowSpan={2} colSpan={2}>รายการ</th>
              <th rowSpan={2}>จำนวน<br />(กล่อง)</th>
              <th rowSpan={2}>จำนวน<br />(ชิ้น)</th>
              <th rowSpan={2}>JOB NO</th>
              <th rowSpan={2}>ลูกค้า</th>
              <th colSpan={2}>รายละเอียดบิลขาย</th>
              <th rowSpan={2}>วันที่<br />รับสินค้า</th>
            </tr>
            <tr>
              <th>วันที่</th>
              <th>เลขที่</th>
            </tr>
          </thead>
          <tbody>
            {transfer.items.map((item) => (
              <tr key={item.id}>
                <td className="center">{item.line_no}</td>
                <td className="center">{item.source_warehouse}</td>
                <td>{item.product_label}</td>
                <td>{item.detail_label}</td>
                <td className="center">{formatBoxFraction(item.boxes, item.loose_pieces)}</td>
                <td className="num">{count(item.pieces)}</td>
                <td className="center">{item.job_no || ""}</td>
                <td>
                  {item.customer_name || ""}
                  {item.line_note ? ` ${item.line_note}` : ""}
                </td>
                <td className="center">{item.sales_bill_date ? formatThaiDate(item.sales_bill_date) : ""}</td>
                <td className="center">{item.sales_bill_no || ""}</td>
                <td className="center">{item.received_on ? formatThaiDate(item.received_on) : ""}</td>
              </tr>
            ))}
            {Array.from({ length: blankRows }, (_, idx) => (
              <tr key={`blank-${idx}`}>
                <td className="center">{transfer.items.length + idx + 1}</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
              </tr>
            ))}
            <tr className="ship-paper-total-row">
              <td colSpan={4} style={{ textAlign: "right" }}>รวมทั้งหมด ({count(transfer.items.length)} รายการ)</td>
              <td className="center">{formatBoxFraction(totalBoxes, totalLoose)}</td>
              <td className="num">{count(totalPieces)}</td>
              <td colSpan={5}>
                {[
                  transfer.carrier_name ? `ขนส่ง: ${transfer.carrier_name}` : "",
                  transfer.destination_province ? `พื้นที่: ${transfer.destination_province}` : "",
                  transfer.note ? `หมายเหตุ: ${transfer.note}` : "",
                ].filter(Boolean).join(" · ") || " "}
              </td>
            </tr>
          </tbody>
        </table>

        <table className="ship-paper-sig-table">
          <tbody>
            <tr>
              {signatories.map((sig) => (
                <td key={sig.role} className="ship-paper-sig-role">{sig.role}</td>
              ))}
            </tr>
            <tr>
              {signatories.map((sig) => (
                <td key={`${sig.role}-sign`} className="ship-paper-sig-space">
                  {sig.name ? `(${sig.name})` : "................................"}
                </td>
              ))}
            </tr>
            <tr>
              {signatories.map((sig) => (
                <td key={`${sig.role}-date`} className="ship-paper-sig-date">
                  Date …………………
                </td>
              ))}
            </tr>
          </tbody>
        </table>

        <div className="ship-paper-foot-note">
          <span>พิมพ์จากระบบ LThai ERP · เวลาเอกสาร {formatShippingDateTime(transfer.transfer_at)} (24 ชม.)</span>
          <span>มาตรฐานบรรจุ: {packingMarketLabels[transfer.packing_market]}</span>
        </div>
      </article>
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(overlay, document.body);
}
