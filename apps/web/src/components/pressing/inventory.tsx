import { useEffect, useMemo, useRef, useState } from "react";
import { evaluateBisqueRecommendation } from "../../lib/bisque-recommendation";
import {
  allocations, bangkokDate, count, formInteger, formText, issueDestinations, openingStockPayload, orderName, tileName, timestamp,
  type Allocation, type IssueDestination, type IssueReversal, type PressingData, type StockIssue, type StockSource,
} from "../../lib/pressing";
import { paginateSlice, resolveQuickRange, type QuickRangePreset } from "../../lib/pagination";
import { Field } from "../fields";
import { PaginationBar, QuickRangeBar } from "../ui/pagination";
import { usePersistedPageSize, usePersistedScopeState } from "../../lib/workspace-state";
import { Card, Check, Choice, Facts, FormDialog, HistoryDialog, Section, type PressingActions } from "./shared";

type Editor =
  | { kind: "opening" | "issue" }
  | { kind: "ready" | "release"; source: StockSource }
  | { kind: "reverse" | "history"; issue: StockIssue };

type DialogProps = Pick<PressingActions, "api" | "onSaved"> & { onClose: () => void };

function sourceName(source: StockSource) {
  return `แหล่งสต็อก #${source.id} · ${source.entry_id === null ? "ยอดตั้งต้น" : `รายการปั๊ม #${source.entry_id}`}`;
}

function availability(source: StockSource, orderId: number, canTransfer: boolean) {
  const options: { value: Allocation | "transfer"; label: string; pieces: number }[] = [];
  if (source.general_pieces > 0) {
    options.push({ value: "general", label: allocations.general, pieces: source.general_pieces });
  }
  if (source.restricted_pieces > 0 && orderId === source.order_id) {
    options.push({ value: "order", label: allocations.order, pieces: source.restricted_pieces });
  }
  if (canTransfer && orderId && source.order_id && orderId !== source.order_id && source.transferable_pieces > 0) {
    options.push({ value: "transfer", label: "ยืนยันย้ายยอดปั๊มส่วนเกิน", pieces: source.transferable_pieces });
  }
  return options;
}

export default function Inventory({ data, actions, reloadNonce = 0 }: { data: PressingData; actions: PressingActions; reloadNonce?: number }) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [defaultInvState] = useState(() => {
    const initRange = resolveQuickRange("30d");
    return {
      filter: "",
      stockPage: 1,
      issuePreset: "30d" as QuickRangePreset,
      issueFrom: initRange.from,
      issueTo: initRange.to,
      issuePage: 1,
    };
  });
  const { state: invState, setState: setInvState } = usePersistedScopeState(
    "pressing.inventory",
    defaultInvState,
  );
  const { filter, stockPage, issuePreset, issueFrom, issueTo, issuePage } = invState;
  const setFilter = (next: string) => setInvState((prev) => ({ ...prev, filter: next, stockPage: 1, issuePage: 1 }));
  const setStockPage = (next: number) => setInvState((prev) => ({ ...prev, stockPage: next }));
  const setIssuePreset = (next: QuickRangePreset) => setInvState((prev) => ({ ...prev, issuePreset: next, issuePage: 1 }));
  const setIssueFrom = (next: string) => setInvState((prev) => ({ ...prev, issueFrom: next, issuePage: 1 }));
  const setIssueTo = (next: string) => setInvState((prev) => ({ ...prev, issueTo: next, issuePage: 1 }));
  const setIssuePage = (next: number) => setInvState((prev) => ({ ...prev, issuePage: next }));
  const [stockPageSize, setStockPageSizeRaw] = usePersistedPageSize("pressing.inventory.stock", 20, [20, 50, 100]);
  const setStockPageSize = (next: number) => {
    setStockPageSizeRaw(next);
    setInvState((prev) => ({ ...prev, stockPage: 1 }));
  };
  const [issuePageSize, setIssuePageSizeRaw] = usePersistedPageSize("pressing.inventory.issues", 20, [20, 50, 100]);
  const setIssuePageSize = (next: number) => {
    setIssuePageSizeRaw(next);
    setInvState((prev) => ({ ...prev, issuePage: 1 }));
  };
  const [issues, setIssues] = useState<StockIssue[]>([]);
  const [issuesTotal, setIssuesTotal] = useState(0);
  const [loadingIssues, setLoadingIssues] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingIssues(true);
    const params = new URLSearchParams({
      page: String(issuePage),
      pageSize: String(issuePageSize),
    });
    if (filter) params.set("type_id", filter);
    if (issueFrom) params.set("from", issueFrom);
    if (issueTo) params.set("to", issueTo);
    actions.api<{ items: StockIssue[]; total: number }>(`/pressing/issues?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setIssues(res.items);
        setIssuesTotal(res.total);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingIssues(false);
      });
    return () => { active = false; };
  }, [actions.api, filter, issueFrom, issueTo, issuePage, issuePageSize, reloadNonce]);

  const canManage = actions.can("pressing.manage");
  const canIssue = actions.can("pressing.issue");
  const canRelease = actions.can("pressing.release");
  const canCorrect = actions.can("pressing.correct");
  const readyStock = data.stock.filter((source) => source.ready && source.remaining_pieces > 0);
  const activeTypes = data.types.filter((tile) => tile.active);
  const allSources = (filter ? data.stock.filter((source) => source.type_id === Number(filter)) : data.stock).slice().reverse();
  const pagedSources = paginateSlice(allSources, stockPage, stockPageSize);
  const sources = pagedSources.items;
  const close = () => setEditor(null);
  const dialog = { api: actions.api, onSaved: actions.onSaved, onClose: close };

  return (
    <div className="pressing-stack">
      <Section title={`สต็อกงานปั๊มคงเหลือ (${count(allSources.length)} แหล่ง)`} action={(canManage || canIssue) && (
        <div className="pressing-actions">
          {canManage && (
            <button className="button success" disabled={!activeTypes.length} onClick={() => setEditor({ kind: "opening" })}>ลงยอดตั้งต้น</button>
          )}
          {canIssue && (
            <button className="button success" disabled={!readyStock.length} onClick={() => setEditor({ kind: "issue" })}>เบิกสต็อก</button>
          )}
        </div>
      )}>
        {!!data.types.length && (
          <div className="pressing-filter">
            <Choice label="กรองตามประเภทกระเบื้อง" name="stock_filter" empty="ทุกประเภทกระเบื้อง" value={filter} onChange={setFilter}
              options={data.types.map((tile) => ({ value: tile.id, label: tileName(data.types, tile.id) }))} />
          </div>
        )}
        {sources.length ? (
          <>
          <div className="pressing-cards">
            {sources.map((source) => {
              const order = data.orders.find((item) => item.id === source.order_id);
              const awaitingConfirmation = source.entry_id === null && source.ready_on === null && !source.ready;
              return (
                <Card key={source.id} title={sourceName(source)}
                  meta={<span className={`badge ${source.ready ? "good" : "muted-badge"}`}>
                    {source.ready ? "ครบเงื่อนไขพัก" : awaitingConfirmation ? "รอยืนยันความพร้อม" : "รอครบกำหนดพัก"}
                  </span>}
                  actions={(canIssue && awaitingConfirmation || canRelease && source.restricted_pieces > 0) && (
                    <>
                      {canIssue && awaitingConfirmation && (
                        <button className="button success" onClick={() => setEditor({ kind: "ready", source })}>ยืนยันความพร้อมยอดตั้งต้น</button>
                      )}
                      {canRelease && source.restricted_pieces > 0 && (
                        <button className="button success" onClick={() => setEditor({ kind: "release", source })}>ปล่อยส่วนเกิน</button>
                      )}
                    </>
                  )}
                >
                  <p>{tileName(data.types, source.type_id)}{order && ` · ${orderName(order)}`}</p>
                  <Facts values={{
                    "คงเหลือ (แผ่น)": count(source.remaining_pieces),
                    "ยอดผูกใบสั่ง (แผ่น)": count(source.restricted_pieces),
                    "ยอดทั่วไป (แผ่น)": count(source.general_pieces),
                    "ประเภทดิน": source.source_clay ? `ดิน${source.source_clay}` : null,
                    ...(source.pressed_on ? { "วันที่ปั๊ม": source.pressed_on } : { "วันที่ตรวจยอดตั้งต้น": source.as_of }),
                    "วันครบกำหนดพัก": source.ready_on,
                  }} />
                </Card>
              );
            })}
          </div>
          {allSources.length > stockPageSize && (
            <PaginationBar
              page={pagedSources.page}
              pageSize={stockPageSize}
              total={allSources.length}
              pageSizeOptions={[20, 40, 60]}
              unitLabel="แหล่ง"
              onPageChange={setStockPage}
              onPageSizeChange={setStockPageSize}
            />
          )}
          </>
        ) : <p>ยังไม่มีแหล่งสต็อกคงเหลือ</p>}
      </Section>
      <Section title={`ประวัติการเบิก (${count(issuesTotal)} ใบ)`}>
        <div style={{ marginBottom: 12 }}>
          <QuickRangeBar
            preset={issuePreset}
            from={issueFrom}
            to={issueTo}
            onChange={({ preset, from, to }) => {
              setIssuePreset(preset);
              setIssueFrom(from);
              setIssueTo(to);
            }}
          />
        </div>
        {issues.length ? (
          <>
          <div className="pressing-cards">
            {issues.map((issue) => {
              const order = data.orders.find((item) => item.id === issue.order_id);
              return (
                <Card key={issue.id} title={`ใบเบิก #${issue.id} · ${tileName(data.types, issue.type_id)}`}
                  meta={(
                    <div className="pressing-badge-row">
                      <span className={`badge ${issue.destination === "bisque" ? "bisque-badge" : issue.destination === "kiln" ? "warning" : "info"}`}>
                        {issueDestinations[issue.destination]}
                      </span>
                      {issue.pooled && <span className="badge neutral">เบิกจากกองรวม</span>}
                    </div>
                  )}
                  actions={
                    <>
                      {canCorrect && (
                        <button className="button warning" onClick={() => setEditor({ kind: "reverse", issue })}>ย้อนรายการเบิก</button>
                      )}
                      <button className="button secondary" onClick={() => setEditor({ kind: "history", issue })}>ประวัติการย้อนเบิก</button>
                    </>
                  }
                >
                  <Facts values={{
                    "ปลายทางเบิก": issueDestinations[issue.destination],
                    "ใบสั่งผลิต": order ? orderName(order) : null,
                    "ผู้ยืนยันเบิก": issue.issued_by_username,
                    "เวลายืนยันเบิก": timestamp(issue.issued_at),
                  }} />
                  <ul className="pressing-line-list">
                    {issue.lines.map((line) => (
                      <li key={line.id}>แหล่งสต็อก #{line.source_id} · {allocations[line.allocation]} · {count(line.pieces)} แผ่น</li>
                    ))}
                  </ul>
                </Card>
              );
            })}
          </div>
          <PaginationBar
            page={issuePage}
            pageSize={issuePageSize}
            total={issuesTotal}
            pageSizeOptions={[20, 40, 60]}
            unitLabel="ใบเบิก"
            loading={loadingIssues}
            onPageChange={setIssuePage}
            onPageSizeChange={setIssuePageSize}
          />
          </>
        ) : <p>{loadingIssues ? "กำลังโหลดประวัติการเบิก…" : "ไม่พบประวัติการเบิกในช่วงเวลานี้"}</p>}
      </Section>
      {editor?.kind === "opening" && canManage && <OpeningForm {...dialog} data={data} />}
      {editor?.kind === "issue" && canIssue && <IssueForm {...dialog} data={data} readyStock={readyStock} canTransfer={canRelease} />}
      {editor?.kind === "ready" && canIssue && (
        <FormDialog {...dialog} title="ยืนยันความพร้อมยอดตั้งต้น" path={`/stock/${editor.source.id}/ready`}
          submitLabel="ยืนยันความพร้อม" build={(form) => ({ confirmed_ready: form.has("confirmed_ready") })}
        >
          <p>{sourceName(editor.source)}</p>
          <Check label="ตรวจสภาพจริงแล้วและพร้อมเบิก" name="confirmed_ready" required />
        </FormDialog>
      )}
      {editor?.kind === "release" && canRelease && (
        <FormDialog {...dialog} title="ปล่อยส่วนเกินเข้ายอดทั่วไป" path="/releases" keyField="request_id" submitLabel="ยืนยันปล่อยส่วนเกิน"
          build={(form) => ({ source_id: editor.source.id, pieces: formInteger(form, "pieces", "จำนวนแผ่นที่ปล่อย") })}
        >
          <p>{sourceName(editor.source)}</p>
          <p className="helper">ยอดที่ยังผูกใบสั่ง {count(editor.source.restricted_pieces)} แผ่น ระบบจะตรวจส่วนเกินที่ยังปล่อยได้ของทั้งใบสั่ง</p>
          <Field label="จำนวนแผ่นที่ปล่อย" name="pieces" type="number" min={1} max={editor.source.restricted_pieces} step={1} required />
        </FormDialog>
      )}
      {editor?.kind === "reverse" && canCorrect && <ReversalForm {...dialog} issue={editor.issue} />}
      {editor?.kind === "history" && (
        <HistoryDialog<IssueReversal> api={actions.api} title={`ประวัติการย้อนเบิก · ใบเบิก #${editor.issue.id}`}
          path={`/issues/${editor.issue.id}/reversals`} onClose={close}
          render={(item) => (
            <Card title={item.reason} meta={`${item.reversed_by_username} · ${timestamp(item.reversed_at)}`}>
              <ul className="pressing-line-list">
                {item.lines.map((line) => (
                  <li key={line.issue_line_id}>
                    แหล่งสต็อก #{line.source_id} · {allocations[line.allocation]} · คืน {count(line.pieces)} แผ่น จากยอดก่อนย้อน {count(line.previous_pieces)} แผ่น
                  </li>
                ))}
              </ul>
            </Card>
          )}
        />
      )}
    </div>
  );
}

function OpeningForm({ data, ...dialog }: DialogProps & { data: PressingData }) {
  return (
    <FormDialog {...dialog} title="ลงยอดตั้งต้น" path="/opening" keyField="source_key" submitLabel="บันทึกยอดตั้งต้น"
      build={openingStockPayload}
    >
      <p className="helper">ใช้รหัสเดิมทุกครั้งสำหรับยอดตรวจนับจากแหล่งเดียวกัน</p>
      <Field label="รหัสอ้างอิงยอดตรวจนับ" name="source_key" required />
      <Choice label="ประเภทกระเบื้อง" name="type_id"
        options={data.types.filter((tile) => tile.active).map((tile) => ({ value: tile.id, label: tileName(data.types, tile.id) }))} />
      <div className="form-grid">
        <Field label="วันที่ตรวจยอดตั้งต้น" name="as_of" type="date" required defaultValue={bangkokDate()} />
        <Field label="จำนวนแผ่นตั้งต้น" name="pieces" type="number" min={1} step={1} required />
        <Field label="วันครบกำหนดพัก (ถ้าทราบ)" name="ready_on" type="date" />
      </div>
      <Check label="ตรวจยืนยันพร้อมเบิกแล้ว (กรณีไม่ทราบวันครบกำหนดพัก)" name="ready_confirmed" />
    </FormDialog>
  );
}

function IssueForm({
  data, readyStock, canTransfer, ...dialog
}: DialogProps & { data: PressingData; readyStock: StockSource[]; canTransfer: boolean }) {
  const [type, setType] = useState("");
  const [destination, setDestination] = useState<IssueDestination | "">("");
  const [order, setOrder] = useState("");
  const [lines, setLines] = useState([0]);
  const nextLine = useRef(1);

  const selectedTile = useMemo(
    () => data.types.find((tile) => tile.id === Number(type)) ?? null,
    [data.types, type],
  );
  const selectedBody = useMemo(
    () => (selectedTile?.body_id != null ? data.catalog?.bodies.find((b) => b.id === selectedTile.body_id) ?? null : null),
    [data.catalog?.bodies, selectedTile?.body_id],
  );
  const destinationOrder = useMemo(
    () => data.orders.find((item) => item.id === Number(order)) ?? null,
    [data.orders, order],
  );
  const isUnglazedOrder = destinationOrder?.production_destination === "kiln";

  const bisqueRec = useMemo(() => {
    if (!type || isUnglazedOrder) return { recommended: false, reasons: [] as string[] };
    return evaluateBisqueRecommendation({
      clay: destinationOrder?.production_clay ?? selectedTile?.clay,
      colorName: destinationOrder?.color_name,
      recommendBisque: destinationOrder?.recommend_bisque ?? selectedTile?.recommend_bisque ?? selectedBody?.recommend_bisque,
    });
  }, [type, isUnglazedOrder, destinationOrder, selectedTile?.clay, selectedTile?.recommend_bisque, selectedBody?.recommend_bisque]);

  const matchingType = readyStock.filter((source) => source.type_id === Number(type));
  const reference = destinationOrder?.customer_reference;
  const sourcePriority = (source: StockSource) => source.order_id === Number(order) ? 0 :
    reference && data.orders.some(item => item.id === source.order_id && item.customer_reference === reference) ? 1 : 2;
  // Q3: Raw pressed-clay stock of the same (type_id, clay) is shared freely across color, bisque, and kiln issues.
  const matchingSources = matchingType.filter((source) =>
    (!destinationOrder?.production_clay || source.source_clay === destinationOrder.production_clay) &&
    availability(source, Number(order), canTransfer).length > 0,
  ).sort((a, b) => sourcePriority(a) - sourcePriority(b));

  const clearLines = () => setLines([nextLine.current++]);

  function applyDefaultDestination(nextTypeId: string, nextOrderId: string) {
    if (!nextTypeId) {
      setDestination("");
      return;
    }
    const nextOrder = data.orders.find((item) => item.id === Number(nextOrderId)) ?? null;
    if (nextOrder?.production_destination === "kiln") {
      setDestination("kiln");
      return;
    }
    const nextTile = data.types.find((tile) => tile.id === Number(nextTypeId)) ?? null;
    const nextBody = nextTile?.body_id != null
      ? data.catalog?.bodies.find((b) => b.id === nextTile.body_id) ?? null
      : null;
    const rec = evaluateBisqueRecommendation({
      clay: nextOrder?.production_clay ?? nextTile?.clay,
      colorName: nextOrder?.color_name,
      recommendBisque: nextOrder?.recommend_bisque ?? nextTile?.recommend_bisque ?? nextBody?.recommend_bisque,
    });
    setDestination(rec.recommended ? "bisque" : "color");
  }

  function resolveAutoOrderId(nextTypeId: string): string {
    const typeNum = Number(nextTypeId);
    if (!typeNum) return "";
    const typeOrders = data.orders.filter((item) => item.type_id === typeNum);
    if (typeOrders.length === 1) return String(typeOrders[0].id);
    const boundOrderIds = new Set(
      readyStock
        .filter((s) => s.type_id === typeNum && s.order_id != null && s.restricted_pieces > 0)
        .map((s) => s.order_id!),
    );
    if (boundOrderIds.size === 1) {
      const onlyId = [...boundOrderIds][0];
      if (typeOrders.some((item) => item.id === onlyId)) return String(onlyId);
    }
    return "";
  }

  return (
    <FormDialog {...dialog} title="เบิกสต็อก" path="/issues" keyField="request_id" submitLabel="ยืนยันการเบิก"
      build={(form) => {
        const dest = formText(form, "destination");
        if (dest !== "color" && dest !== "bisque" && dest !== "kiln") {
          throw new Error("กรุณาเลือกปลายทางเบิก");
        }
        return {
          type_id: formInteger(form, "type_id", "ประเภทกระเบื้อง"),
          destination: dest,
          order_id: formText(form, "order_id") ? formInteger(form, "order_id", "ใบสั่งผลิต") : null,
          confirmed_ready: form.has("confirmed_ready"),
          pooled: form.has("pooled"),
          lines: lines.map((_, index) => ({
            source_id: formInteger(form, `source_id_${index}`, "แหล่งสต็อก"),
            allocation: formText(form, `allocation_${index}`),
            pieces: formInteger(form, `pieces_${index}`, "จำนวนแผ่นที่เบิก"),
          })),
        };
      }}
    >
      <div className="form-grid">
        <Choice label="ประเภทกระเบื้อง" name="type_id" value={type} onChange={(value) => {
          const autoOrder = resolveAutoOrderId(value);
          setType(value);
          setOrder(autoOrder);
          applyDefaultDestination(value, autoOrder);
          clearLines();
        }}
          options={data.types.filter((tile) => readyStock.some((source) => source.type_id === tile.id))
            .map((tile) => ({ value: tile.id, label: tileName(data.types, tile.id) }))}
        />
        <Choice label="ใบสั่งผลิตที่ใช้ยอด" name="order_id" empty="ไม่ระบุใบสั่งผลิต" value={order} onChange={(value) => {
          setOrder(value);
          applyDefaultDestination(type, value);
          clearLines();
        }}
          options={data.orders.filter((item) => item.type_id === Number(type))
            .map((item) => ({
              value: item.id,
              label: `${orderName(item)}${item.production_destination === "kiln" ? " · ไม่เคลือบ" : item.color_name ? ` · ${item.color_name}` : ""}`,
            }))}
        />
      </div>

      <input type="hidden" name="destination" value={destination} />

      {type ? (
        <div className="bisque-routing-box">
          <div className="bisque-routing-head">
            <span className="bisque-routing-label">ปลายทางเบิกดินปั๊ม</span>
            {bisqueRec.recommended && !isUnglazedOrder ? (
              <span className="badge bisque-badge">
                แนะนำ: เผาบรีสก่อนชุบ (รอบ 1)
              </span>
            ) : null}
          </div>

          {isUnglazedOrder ? (
            <div className="bisque-rec-banner info" role="status">
              <strong>ไม่เคลือบ (เผาตรงรอบเดียวจบ)</strong>
              <span>ใบสั่งนี้กำหนดเป็นงานไม่เคลือบ ระบบส่งเข้าคิวเตาเผาตรงอัตโนมัติ</span>
            </div>
          ) : (
            <>
              {bisqueRec.recommended ? (
                <div className="bisque-rec-banner" role="status">
                  <strong>เข้าเกณฑ์แนะนำให้เผาบรีสก่อนชุบ:</strong>
                  <div className="bisque-reason-chips">
                    {bisqueRec.reasons.map((reason) => (
                      <span key={reason} className="bisque-reason-chip">{reason}</span>
                    ))}
                  </div>
                </div>
              ) : null}
              <div className="bisque-route-toggle" role="radiogroup" aria-label="เลือกปลายทางเบิกดินปั๊ม">
                <button
                  type="button"
                  role="radio"
                  aria-checked={destination === "color"}
                  className={`bisque-route-btn${destination === "color" ? " is-active" : ""}`}
                  onClick={() => setDestination("color")}
                >
                  <strong>ชุบ/เคลือบสีเลย</strong>
                  <small>เผารอบเดียว (เข้าคิวงานชุบสี)</small>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={destination === "bisque"}
                  className={`bisque-route-btn is-bisque${destination === "bisque" ? " is-active" : ""}`}
                  onClick={() => setDestination("bisque")}
                >
                  <strong>เผาบรีสก่อนชุบ (รอบ 1)</strong>
                  <small>เผาบรีส → ชุบเคลือบ → เผาเคลือบรอบ 2</small>
                </button>
                {!destinationOrder ? (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={destination === "kiln"}
                    className={`bisque-route-btn${destination === "kiln" ? " is-active" : ""}`}
                    onClick={() => setDestination("kiln")}
                  >
                    <strong>ไม่เคลือบ (เผาตรง)</strong>
                    <small>เผารอบเดียวจบ ไม่ผ่านชุบสี</small>
                  </button>
                ) : null}
              </div>
            </>
          )}
        </div>
      ) : null}

      {type && destination && !matchingSources.length && (
        <p className="helper">ไม่พบยอดพร้อมเบิกตามที่เลือก หากต้องการใช้ยอดผูกใบสั่ง ให้เลือกใบสั่งผลิตเดิมของยอดนั้น</p>
      )}
      {lines.map((line, index) => (
        <div className="pressing-line" key={line}>
          <div className="pressing-line-head">
            <strong>รายการเบิก {index + 1}</strong>
            {lines.length > 1 && (
              <button type="button" className="button secondary" onClick={() => setLines(lines.filter((id) => id !== line))}>
                ลบรายการเบิก {index + 1}
              </button>
            )}
          </div>
          <IssueFields line={index} sources={matchingSources} orderId={Number(order)} canTransfer={canTransfer} />
        </div>
      ))}
      <div className="pressing-actions">
        <button type="button" className="button primary" disabled={!matchingSources.length} onClick={() => setLines([...lines, nextLine.current++])}>
          เพิ่มรายการเบิก
        </button>
      </div>
      <Check label="เบิกจากกองรวม" name="pooled" />
      <Check label="ตรวจสภาพจริงแล้วและยืนยันว่าพร้อมเบิก" name="confirmed_ready" required />
    </FormDialog>
  );
}

function IssueFields({ line, sources, orderId, canTransfer }: { line: number; sources: StockSource[]; orderId: number; canTransfer: boolean }) {
  const [sourceId, setSourceId] = useState(() => (sources.length === 1 ? String(sources[0].id) : ""));
  const [allocation, setAllocation] = useState(() => {
    if (sources.length !== 1) return "";
    const opts = availability(sources[0], orderId, canTransfer);
    return opts.length === 1 ? opts[0].value : "";
  });
  const source = sources.find((item) => item.id === Number(sourceId));
  const options = source ? availability(source, orderId, canTransfer) : [];
  const maximum = options.find((option) => option.value === allocation)?.pieces;
  return (
    <div className="form-grid">
      <Choice label="แหล่งสต็อก" name={`source_id_${line}`} value={sourceId} onChange={(value) => {
        setSourceId(value);
        const picked = sources.find((item) => item.id === Number(value));
        const nextOpts = picked ? availability(picked, orderId, canTransfer) : [];
        setAllocation(nextOpts.length === 1 ? nextOpts[0].value : "");
      }} options={sources.map((item) => ({
        value: item.id,
        label: `${sourceName(item)} · ${item.order_id ? `ใบสั่ง #${item.order_id} · ` : ""}คงเหลือ ${count(item.remaining_pieces)} แผ่น · ${item.pressed_on ?? item.as_of ?? ""}`,
      }))} />
      <Choice label="ส่วนสต็อกที่เบิก" name={`allocation_${line}`} value={allocation} onChange={setAllocation}
        options={options.map((option) => ({ value: option.value, label: `${option.label} · ${count(option.pieces)} แผ่น` }))} />
      <Field label="จำนวนแผ่นที่เบิก" name={`pieces_${line}`} type="number" min={1} max={maximum} step={1} required />
    </div>
  );
}

function ReversalForm({ issue, ...dialog }: DialogProps & { issue: StockIssue }) {
  return (
    <FormDialog {...dialog} title={`ย้อนรายการเบิก · ใบเบิก #${issue.id}`} path={`/issues/${issue.id}/reversals`}
      keyField="request_id" intent="warning" submitLabel="ยืนยันย้อนเบิก"
      build={(form) => {
        const lines = issue.lines.filter((line) => formText(form, `line_${line.id}`)).map((line) => ({
          issue_line_id: line.id,
          pieces: formInteger(form, `line_${line.id}`, "จำนวนแผ่นที่คืน"),
        }));
        if (!lines.length) throw new Error("กรุณาระบุจำนวนแผ่นที่คืนอย่างน้อยหนึ่งรายการ");
        return { reason: formText(form, "reason"), lines };
      }}
    >
      <p className="helper">กรอกจำนวนที่ต้องการคืนเฉพาะรายการที่ย้อน ระบบจะคืนเข้าที่เดิมและตรวจยอดที่เคยย้อนแล้ว</p>
      {issue.lines.map((line) => (
        <Field key={line.id} label={`คืนแหล่ง #${line.source_id} · ${allocations[line.allocation]} (เบิกเดิม ${count(line.pieces)} แผ่น)`}
          name={`line_${line.id}`} type="number" min={1} max={line.pieces} step={1} />
      ))}
      <Field label="เหตุผลที่ย้อนเบิก" name="reason" required />
    </FormDialog>
  );
}
