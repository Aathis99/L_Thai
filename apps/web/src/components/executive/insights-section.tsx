"use client";

import { memo } from "react";
import { formatNumber, type ExecutiveOverviewResponse } from "../../lib/executive";

export const InsightsSection = memo(function InsightsSection({
  data,
}: {
  data: ExecutiveOverviewResponse;
}) {
  return (
    <div className="exec-insights-wrap">
      <section className="exec-insights-grid" aria-label="จุดต้องติดตามในช่วงเวลาที่เลือก">
        <article className="exec-glass-card exec-insight-card">
          <h3>สัดส่วนของเสียแต่ละขั้น</h3>
          {data.alerts.wasteSummary.length === 0 ? (
            <p className="exec-empty">ไม่มีข้อมูลของเสียในช่วงนี้</p>
          ) : (
            <ul className="exec-stat-list">
              {data.alerts.wasteSummary.map((item) => (
                <li key={item.stageKey} className="exec-stat-item">
                  <div>
                    <span className="exec-stat-label">{item.label}</span>
                    <span className="exec-stat-sub">
                      {item.stageKey === "bisque_waste" ? "ฐานออกเตาบรีส" : "ฐานคัด/ชุบ"} {formatNumber(item.basePieces)} แผ่น
                    </span>
                  </div>
                  <div className="exec-stat-right">
                    <strong className={item.pieces > 0 ? "negative" : ""}>
                      {formatNumber(item.pieces)} แผ่น
                    </strong>
                    <span className="exec-pill neutral">
                      {item.ratePct !== null ? `${item.ratePct}%` : "-"}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="exec-glass-card exec-insight-card">
          <h3>5 อาการเสีย QC พบบ่อย</h3>
          {data.alerts.topDefects.length === 0 ? (
            <p className="exec-empty">ไม่มีอาการเสีย QC ในช่วงเวลาที่เลือก</p>
          ) : (
            <ul className="exec-stat-list">
              {data.alerts.topDefects.map((defect) => (
                <li key={defect.name} className="exec-stat-item">
                  <span className="exec-stat-label">{defect.name}</span>
                  <div className="exec-stat-right">
                    <strong className="negative">{formatNumber(defect.pieces)} แผ่น</strong>
                    <span className="exec-pill danger">
                      {defect.sharePct !== null ? `${defect.sharePct}%` : "-"}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="exec-glass-card exec-insight-card">
          <h3>ออเดอร์ค้างส่ง &amp; รอติดตาข่าย</h3>
          {data.alerts.openOrders.length === 0 ? (
            <p className="exec-empty">ไม่มีออเดอร์ลูกค้าค้างส่งในกลุ่มนี้</p>
          ) : (
            <ul className="exec-stat-list">
              {data.alerts.openOrders.slice(0, 6).map((ord) => (
                <li key={ord.orderId} className="exec-stat-item">
                  <div>
                    <span className="exec-stat-label">
                      {ord.reference} · {ord.productLabel}
                    </span>
                    <span className="exec-stat-sub">
                      {ord.clay} · {ord.colorName} · พร้อมส่ง {formatNumber(ord.readyPieces)} / {formatNumber(ord.customerPieces)}
                      {ord.meshWaitingPieces > 0 ? ` · รอติดตาข่าย ${formatNumber(ord.meshWaitingPieces)}` : ""}
                    </span>
                  </div>
                  <div className="exec-stat-right">
                    <span className="exec-pill warn">ขาด {formatNumber(ord.missingPieces)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>

      <section className="exec-glass-card exec-general-stock" aria-label="สรุปคลังทั่วไปของโรงงาน">
        <div className="exec-section-head">
          <div>
            <h2>สรุปคลังทั่วไปของโรงงาน</h2>
            <p className="exec-section-sub">
              ความเคลื่อนไหวในช่วงที่เลือกและสถานะสินค้าหมด/ใกล้หมด แยกตามหมวด (ไม่รวมหน่วยข้ามสินค้า)
            </p>
          </div>
          <span className="exec-pill neutral">
            ใกล้หมด/หมด {formatNumber(data.generalStock.lowStockItems.length)} รายการ
          </span>
        </div>

        <div className="exec-general-grid">
          <div className="exec-table-wrap">
            <table className="exec-table">
              <thead>
                <tr>
                  <th>หมวดหมู่คลังทั่วไป</th>
                  <th className="num">รายการใช้งาน</th>
                  <th className="num">รับเข้า (ครั้ง)</th>
                  <th className="num">เบิกออก (ครั้ง)</th>
                  <th className="num">ใกล้หมด</th>
                  <th className="num">หมดสต็อก</th>
                </tr>
              </thead>
              <tbody>
                {data.generalStock.categories.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="exec-empty">ยังไม่มีหมวดหมู่คลังทั่วไป</td>
                  </tr>
                ) : (
                  data.generalStock.categories.map((cat) => (
                    <tr key={cat.id}>
                      <td>
                        <strong>{cat.name}</strong> <span className="exec-code">{cat.code}</span>
                      </td>
                      <td className="num">{formatNumber(cat.activeItems)}</td>
                      <td className="num positive">{formatNumber(cat.inEvents)}</td>
                      <td className="num">{formatNumber(cat.outEvents)}</td>
                      <td className="num">
                        {cat.lowStockCount > 0 ? (
                          <span className="exec-pill warn">{formatNumber(cat.lowStockCount)}</span>
                        ) : (
                          "0"
                        )}
                      </td>
                      <td className="num">
                        {cat.outOfStockCount > 0 ? (
                          <span className="exec-pill danger">{formatNumber(cat.outOfStockCount)}</span>
                        ) : (
                          "0"
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="exec-lowstock-box">
            <h3>รายการหมด / ใกล้หมดที่ต้องเติม</h3>
            {data.generalStock.lowStockItems.length === 0 ? (
              <p className="exec-empty">ทุกรายการในคลังทั่วไปยังอยู่ในเกณฑ์ปกติ</p>
            ) : (
              <ul className="exec-stat-list">
                {data.generalStock.lowStockItems.slice(0, 6).map((item) => (
                  <li key={item.id} className="exec-stat-item">
                    <div>
                      <span className="exec-stat-label">
                        {item.name} <span className="exec-code">{item.code}</span>
                      </span>
                      <span className="exec-stat-sub">
                        {item.categoryName} · เกณฑ์เตือน {formatNumber(item.minQuantity)} {item.unit}
                      </span>
                    </div>
                    <div className="exec-stat-right">
                      <span className={`exec-pill ${item.status === "out" ? "danger" : "warn"}`}>
                        {item.status === "out" ? "หมดสต็อก" : `เหลือ ${formatNumber(item.quantity)} ${item.unit}`}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
});

export function FinanceRoadmapCard() {
  return (
    <section className="exec-glass-card exec-finance-preview" aria-label="แผนต่อยอดระบบการเงินและต้นทุน">
      <div className="exec-finance-head">
        <span className="exec-pill warn">เตรียมรองรับระยะถัดไป</span>
        <h2>การเงินและต้นทุนโรงงาน (อยู่ในแผนพัฒนาต่อยอด)</h2>
      </div>
      <p className="exec-section-sub">
        ส่วนงานผู้บริหารชุดนี้เป็น <strong>รุ่นทดลองฝั่งปริมาณ</strong> ที่วางโครงสร้างและสิทธิ์แยกไว้พร้อมเสียบข้อมูลการเงินในภายหลังโดยไม่ต้องรื้อระบบเดิม:
      </p>
      <div className="exec-roadmap-grid">
        <div className="exec-roadmap-item">
          <h3>1. ต้นทุนวัตถุดิบดิน</h3>
          <p>ผูกราคาต่อกก. และค่าขนส่งเข้ากับใบรับวัตถุดิบดิน เพื่อคำนวณมูลค่าดินรับเข้าและดินที่เบิกเข้าโม่ตามช่วงเวลา</p>
        </div>
        <div className="exec-roadmap-item">
          <h3>2. เชื้อเพลิงและคลังทั่วไป</h3>
          <p>ผูกต้นทุนต่อหน่วยเข้ากับบัญชีรับ–เบิกคลังทั่วไป (น้ำมัน, แก๊ส, เคมีเคลือบ, อะไหล่) เพื่อสรุปค่าใช้จ่ายหน้างาน</p>
        </div>
        <div className="exec-roadmap-item">
          <h3>3. ค่าแรงและมูลค่าของเสีย</h3>
          <p>เชื่อมยอดงานปั๊ม ชุบ และ QC ที่ระบุพนักงานอยู่แล้ว เพื่อคิดต้นทุนค่าแรงและมูลค่าของเสียแต่ละขั้นตอน</p>
        </div>
        <div className="exec-roadmap-item">
          <h3>4. รายรับและมูลค่าสต็อกสำเร็จ</h3>
          <p>ผูกราคาขายเข้ากับออเดอร์ลูกค้าและการเบิกออกสินค้าสำเร็จ แสดงภาพรวมรายรับเทียบต้นทุนภายใต้สิทธิ์การเงินเฉพาะ</p>
        </div>
      </div>
    </section>
  );
}
