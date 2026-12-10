import { memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { splitAlertCopy } from "../../lib/alerts";
import {
  count,
  createEmptyLineDraft,
  createPressingRequestKey,
  destinations,
  duplicateLineDraft,
  findDuplicateDraftLines,
  orderPurposes,
  tileName,
  type OrderLineDraft,
  type PressingData,
  type ProductionOrderGroup,
  type TileType,
} from "../../lib/pressing";
import {
  catalogOrderSelection,
  isBodyProductionReady,
  productLabel,
  productProfiles,
  readyProductionProfiles,
  type CatalogBody,
  type CatalogProduct,
  type CatalogState,
} from "../../lib/tile-catalog";
import { groupProfilesByBody, indexBodiesById } from "../../lib/tile-catalog-view";
import { InlineAlert } from "../alert/inline-alert";
import { scrollFormToAlert, useAlert } from "../alert/provider";
import { Field } from "../fields";
import ProductPicker from "./product-picker";
import { Choice, Modal, type PressingActions } from "./shared";

const MAX_GROUP_LINES = 50;
const UNGLAZED_COLOR_VALUE = "__UNGLAZED__";

interface LineComputed {
  bareStock: boolean;
  product?: CatalogProduct;
  clayType?: NonNullable<CatalogState["clay_types"]>[number];
  type?: CatalogState["profiles"][number];
  bodyReady: boolean;
  effectiveRates: {
    pieces_per_rack: number;
    rest_days: number;
    pieces_per_sqm: number | null;
    destination: "color" | "kiln";
  } | null;
  mesh: boolean;
  qty: number;
  percent: number;
  allowance: number;
  targetPieces: number;
  targetSqm: number | null;
  readyToSubmit: boolean;
  errorHint: string;
}

function computeLineState(
  draft: OrderLineDraft,
  purpose: "customer" | "stock",
  productsById: Map<number, CatalogProduct>,
  bodiesById: Map<number, CatalogBody>,
  allProfiles: readonly CatalogState["profiles"][number][],
  preformProfiles: readonly CatalogState["profiles"][number][],
  clayTypesById: Map<number, NonNullable<CatalogState["clay_types"]>[number]>,
): LineComputed {
  const bareStock = purpose === "stock" && draft.stockKind === "preform";
  const product = !bareStock && draft.productId ? productsById.get(Number(draft.productId)) : undefined;
  const productBody = product?.body_id != null ? bodiesById.get(product.body_id) : undefined;
  const bodyReady = isBodyProductionReady(productBody);
  const profilesForProduct = product ? productProfiles(product, allProfiles) : [];
  const clayType = !bareStock && draft.clayTypeId ? clayTypesById.get(Number(draft.clayTypeId)) : undefined;
  const type = bareStock
    ? preformProfiles.find((item) => item.id === Number(draft.typeId))
    : profilesForProduct.find(
        (item) =>
          item.clay_type_id === Number(draft.clayTypeId) &&
          (item.clay_color_id ?? null) === (clayType?.code === "COLORED" ? Number(draft.clayColorId) : null),
      );
  const clayValid = Boolean(clayType?.active && (clayType.code !== "COLORED" || draft.clayColorId));
  const effectiveRates = type
    ? {
        pieces_per_rack: type.pieces_per_rack,
        rest_days: type.rest_days,
        pieces_per_sqm: type.pieces_per_sqm,
        destination: type.destination,
      }
    : !bareStock && bodyReady && productBody
      ? {
          pieces_per_rack: productBody.pieces_per_rack,
          rest_days: productBody.rest_days,
          pieces_per_sqm: productBody.pieces_per_sqm,
          destination: productBody.destination,
        }
      : null;

  const mesh = !bareStock && product?.mounting_type === "mesh";
  const qtyNum = Number(draft.quantity);
  const qty = /^\d+$/.test(draft.quantity.trim()) && qtyNum >= 1 ? qtyNum : 0;
  const pctNum = Number(draft.allowancePercent);
  const percentValid = /^\d+$/.test(draft.allowancePercent.trim()) && pctNum >= 5 && pctNum <= 20;
  const percent = percentValid ? pctNum : 10;
  const allowance = purpose === "customer" && qty > 0 ? Math.ceil((qty * percent) / 100) : 0;
  const targetPieces = purpose === "customer" ? qty + allowance : qty;
  const targetSqm =
    targetPieces > 0 && effectiveRates?.pieces_per_sqm && effectiveRates.pieces_per_sqm > 0
      ? targetPieces / effectiveRates.pieces_per_sqm
      : null;

  let errorHint = "";
  if (bareStock) {
    if (!type) errorHint = "กรุณาเลือกประเภทดินและสีที่ผสม";
  } else {
    if (!product) errorHint = "กรุณาเลือกรายการสินค้า";
    else if (mesh && purpose !== "customer") errorHint = "รุ่นติดตาข่ายต้องสั่งเป็นออเดอร์ลูกค้าเท่านั้น";
    else if (!bodyReady && !profilesForProduct.length) errorHint = "สินค้านี้ยังไม่ได้ตั้งค่าผลิตที่ทะเบียนกระเบื้อง";
    else if (!clayType) errorHint = "กรุณาเลือกประเภทดิน";
    else if (clayType.code === "COLORED" && !draft.clayColorId) errorHint = "กรุณาเลือกสีดินที่ผสมในเนื้อดิน";
    else if (!clayValid || (!type && !bodyReady)) errorHint = "รอตั้งค่าผลิตของสินค้าและดินที่เลือก";
  }

  const isUnglazed = draft.colorId === UNGLAZED_COLOR_VALUE;
  const resolvedDestination: "color" | "kiln" = isUnglazed ? "kiln" : "color";
  if (!errorHint && effectiveRates && !bareStock && !draft.colorId) {
    errorHint = "กรุณาเลือกสีเคลือบ หรือเลือกไม่เคลือบ (เผาตรง)";
  }
  if (!errorHint && qty < 1) {
    errorHint = purpose === "customer" ? "กรุณาระบุยอดลูกค้าสั่ง (แผ่น)" : "กรุณาระบุยอดสั่งเก็บสต็อก (แผ่น)";
  }
  if (!errorHint && purpose === "customer" && !percentValid) {
    errorHint = "เปอร์เซ็นต์เผื่อต้องเป็นจำนวนเต็ม 5–20";
  }

  return {
    bareStock,
    product,
    clayType,
    type,
    bodyReady,
    effectiveRates: effectiveRates ? { ...effectiveRates, destination: resolvedDestination } : null,
    mesh,
    qty,
    percent,
    allowance,
    targetPieces,
    targetSqm,
    readyToSubmit: !errorHint,
    errorHint,
  };
}

interface OrderLineCardProps {
  index: number;
  totalLines: number;
  draft: OrderLineDraft;
  purpose: "customer" | "stock";
  isDuplicate: boolean;
  computed: LineComputed;
  productOptions: { value: number; label: string }[];
  preformOptions: { value: number; label: string }[];
  clayTypeOptions: { value: number; label: string }[];
  clayColorOptions: { value: number; label: string }[];
  colorOptions: { value: string; label: string }[];
  onPatch: (key: string, patch: Partial<OrderLineDraft>) => void;
  onDuplicate: (key: string) => void;
  onRemove: (key: string) => void;
}

const OrderLineCard = memo(function OrderLineCard({
  index,
  totalLines,
  draft,
  purpose,
  isDuplicate,
  computed,
  productOptions,
  preformOptions,
  clayTypeOptions,
  clayColorOptions,
  colorOptions,
  onPatch,
  onDuplicate,
  onRemove,
}: OrderLineCardProps) {
  return (
    <article className={`order-draft-line${isDuplicate ? " order-draft-line-dup" : ""}`}>
      <header className="order-draft-line-head">
        <div className="order-draft-line-title">
          <span className="order-draft-num">รายการที่ {index + 1}</span>
          {computed.targetPieces > 0 ? (
            <span className="order-draft-pill">
              สั่งปั๊ม {count(computed.targetPieces)} แผ่น
              {computed.targetSqm != null ? ` · ${count(Number(computed.targetSqm.toFixed(2)))} ตร.ม.` : ""}
            </span>
          ) : null}
          {computed.mesh ? <span className="badge muted-badge">ติดตาข่าย</span> : null}
          {isDuplicate ? (
            <span className="badge warning">ซ้ำกับรายการอื่นในใบสั่งนี้</span>
          ) : null}
        </div>
        <div className="order-draft-line-actions">
          <button
            type="button"
            className="button secondary order-draft-icon-btn"
            disabled={totalLines >= MAX_GROUP_LINES}
            onClick={() => onDuplicate(draft.key)}
            title="คัดลอกบรรทัดนี้เป็นรายการถัดไป"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="9" y="9" width="13" height="13" rx="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
            คัดลอก
          </button>
          {totalLines > 1 ? (
            <button
              type="button"
              className="button danger-soft order-draft-icon-btn"
              onClick={() => onRemove(draft.key)}
              aria-label={`ลบรายการที่ ${index + 1}`}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 6h18" />
                <path d="M8 6V4h8v2" />
                <path d="M19 6l-1 14H6L5 6" />
              </svg>
              ลบ
            </button>
          ) : null}
        </div>
      </header>

      <div className="form-grid">
        {purpose === "stock" ? (
          <Choice
            label="รูปแบบรายการเก็บสต็อก"
            name={`stock_kind_${draft.key}`}
            value={draft.stockKind}
            onChange={(value) =>
              onPatch(draft.key, {
                stockKind: value as "product" | "preform",
                productId: "",
                typeId: "",
                clayTypeId: "",
                clayColorId: "",
                colorId: "",
              })
            }
            options={[
              { value: "product", label: "สินค้ารุ่นไม่ติดตาข่าย" },
              { value: "preform", label: "ดินพื้นตามประเภทผลิต ไม่ระบุสินค้า" },
            ]}
          />
        ) : null}

        {!computed.bareStock ? (
          <ProductPicker
            value={draft.productId}
            options={productOptions}
            onChange={(value) =>
              onPatch(draft.key, {
                productId: value,
                typeId: "",
                clayTypeId: "",
                clayColorId: "",
              })
            }
          />
        ) : (
          <Choice
            label="ประเภทดิน / สีที่ผสม"
            name={`type_id_${draft.key}`}
            value={draft.typeId}
            onChange={(value) => onPatch(draft.key, { typeId: value })}
            options={preformOptions}
          />
        )}

        {!computed.bareStock ? (
          <>
            <Choice
              label="ประเภทดิน"
              name={`clay_type_id_${draft.key}`}
              value={draft.clayTypeId}
              onChange={(value) => onPatch(draft.key, { clayTypeId: value, clayColorId: "" })}
              options={clayTypeOptions}
            />
            {computed.clayType?.code === "COLORED" ? (
              <Choice
                label="สีดินที่ผสมในเนื้อดิน"
                name={`clay_color_id_${draft.key}`}
                value={draft.clayColorId}
                onChange={(value) => onPatch(draft.key, { clayColorId: value })}
                options={clayColorOptions}
              />
            ) : null}
          </>
        ) : null}

        {computed.effectiveRates ? (
          <Choice
            label="สีเคลือบ / การเคลือบ"
            name={`color_id_${draft.key}`}
            value={draft.colorId}
            empty={computed.bareStock ? "ยังไม่ระบุสีเคลือบ" : "กรุณาเลือกสีเคลือบ หรือไม่เคลือบ"}
            onChange={(value) => onPatch(draft.key, { colorId: value })}
            options={colorOptions}
          />
        ) : null}

        <Field
          label={purpose === "customer" ? "ยอดลูกค้าสั่ง (แผ่น)" : "ยอดสั่งเก็บสต็อก (แผ่น)"}
          name={`quantity_${draft.key}`}
          type="number"
          min={1}
          step={1}
          value={draft.quantity}
          onChange={(event) => onPatch(draft.key, { quantity: event.target.value })}
          required
        />

        {purpose === "customer" ? (
          <Field
            label="เปอร์เซ็นต์เผื่อ (5–20%)"
            name={`allowance_${draft.key}`}
            type="number"
            min={5}
            max={20}
            step={1}
            value={draft.allowancePercent}
            onChange={(event) => onPatch(draft.key, { allowancePercent: event.target.value })}
            required
          />
        ) : null}
      </div>

      {computed.effectiveRates ? (
        <div className="order-draft-rates">
          <span>แผ่น/ไม้: <strong>{count(computed.effectiveRates.pieces_per_rack)}</strong></span>
          <span>วันพัก: <strong>{count(computed.effectiveRates.rest_days)} วัน</strong></span>
          {computed.effectiveRates.pieces_per_sqm != null ? (
            <span>แผ่น/ตร.ม.: <strong>{count(computed.effectiveRates.pieces_per_sqm)}</strong></span>
          ) : null}
          <span>ปลายทาง: <strong>{destinations[computed.effectiveRates.destination]}</strong></span>
          {purpose === "customer" && computed.qty > 0 ? (
            <span>ยอดเผื่อ: <strong>+{count(computed.allowance)} แผ่น</strong></span>
          ) : null}
        </div>
      ) : null}

      {computed.clayType?.code === "COLORED" && clayColorOptions.length === 0 ? (
        <p className="helper">ยังไม่มีสีดินให้เลือก เพิ่มเมื่อข้อมูลพร้อมได้ที่ทะเบียนประเภทดิน</p>
      ) : null}
      {!computed.bareStock && computed.product && !computed.bodyReady && !computed.type ? (
        <p className="helper">สินค้านี้ยังไม่มีค่าผลิตครบ กรุณาตั้งค่าที่ทะเบียนกระเบื้องก่อนเปิดใบสั่ง</p>
      ) : null}
    </article>
  );
});

export default function OrderGroupForm({
  types,
  colors,
  catalog,
  appendGroup,
  api,
  onSaved,
  onClose,
}: Pick<PressingActions, "api" | "onSaved"> & {
  types: TileType[];
  colors: PressingData["colors"];
  catalog?: CatalogState;
  appendGroup?: ProductionOrderGroup;
  onClose: () => void;
}) {
  const isAppend = Boolean(appendGroup);
  const formRef = useRef<HTMLFormElement>(null);
  const nextKeyRef = useRef(2);
  const idempotencyRef = useRef<{ signature: string; requestId: string } | null>(null);
  const { toast, clearToasts } = useAlert();
  const scope = isAppend ? "order-group-append" : "order-group-create";

  const [purpose, setPurpose] = useState<"customer" | "stock">(appendGroup?.purpose ?? "customer");
  const [reference, setReference] = useState(appendGroup?.customer_reference ?? "");
  const [customerName, setCustomerName] = useState(appendGroup?.customer_name ?? "");
  const [note, setNote] = useState(appendGroup?.note ?? "");
  const [lines, setLines] = useState<OrderLineDraft[]>(() => [createEmptyLineDraft("line-1", "product")]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => clearToasts(scope), [clearToasts, scope]);

  const close = () => {
    clearToasts(scope);
    onClose();
  };

  const bodiesById = useMemo(() => indexBodiesById(catalog?.bodies ?? []), [catalog?.bodies]);
  const { readyByBody } = useMemo(() => groupProfilesByBody(catalog?.profiles ?? []), [catalog?.profiles]);
  const allProfiles: CatalogState["profiles"] = useMemo(
    () => catalog?.profiles ?? types.map((item) => ({ ...item, body_id: item.body_id ?? null })),
    [catalog?.profiles, types],
  );
  const preformProfiles = useMemo(() => readyProductionProfiles(allProfiles), [allProfiles]);

  const productsById = useMemo(() => {
    const map = new Map<number, CatalogProduct>();
    for (const p of catalog?.products ?? []) map.set(p.id, p);
    return map;
  }, [catalog?.products]);

  const clayTypesById = useMemo(() => {
    const map = new Map<number, NonNullable<CatalogState["clay_types"]>[number]>();
    for (const c of catalog?.clay_types ?? []) map.set(c.id, c);
    return map;
  }, [catalog?.clay_types]);

  const productOptions = useMemo(() => {
    const filtered = (catalog?.products ?? []).filter(
      (item) => item.active && (purpose !== "stock" || item.mounting_type !== "mesh"),
    );
    return filtered.map((item) => {
      const ready =
        item.body_id != null &&
        (isBodyProductionReady(bodiesById.get(item.body_id)) ||
          (readyByBody.get(item.body_id)?.length ?? 0) > 0);
      return {
        value: item.id,
        label: `${productLabel(item)}${ready ? "" : " · รอตั้งค่าผลิต"}`,
      };
    });
  }, [bodiesById, catalog?.products, purpose, readyByBody]);

  const preformOptions = useMemo(
    () =>
      preformProfiles.map((item) => ({
        value: item.id,
        label: `${tileName(preformProfiles, item.id)} · #${item.id}${item.body_id === null ? " · ประเภทเดิมยังไม่จับคู่" : ""}`,
      })),
    [preformProfiles],
  );

  const clayTypeOptions = useMemo(
    () => (catalog?.clay_types ?? []).filter((c) => c.active).map((c) => ({ value: c.id, label: c.name })),
    [catalog?.clay_types],
  );

  const clayColorOptions = useMemo(
    () => (catalog?.clay_colors ?? []).filter((c) => c.active).map((c) => ({ value: c.id, label: `${c.code} · ${c.name}` })),
    [catalog?.clay_colors],
  );

  const colorOptions = useMemo(
    () => [
      { value: UNGLAZED_COLOR_VALUE, label: "ไม่เคลือบ (เผาตรงรอบเดียวจบ)" },
      ...colors.map((color) => ({ value: String(color.id), label: color.name })),
    ],
    [colors],
  );

  const computedLines = useMemo(
    () =>
      lines.map((draft) =>
        computeLineState(draft, purpose, productsById, bodiesById, allProfiles, preformProfiles, clayTypesById),
      ),
    [allProfiles, bodiesById, clayTypesById, lines, preformProfiles, productsById, purpose],
  );

  const duplicateIndices = useMemo(() => findDuplicateDraftLines(lines, purpose), [lines, purpose]);

  const grandTotals = useMemo(() => {
    let totalPieces = 0;
    let totalSqm = 0;
    let hasSqm = false;
    let readyCount = 0;
    for (const item of computedLines) {
      if (item.readyToSubmit) readyCount += 1;
      totalPieces += item.targetPieces;
      if (item.targetSqm != null) {
        totalSqm += item.targetSqm;
        hasSqm = true;
      }
    }
    return {
      lineCount: lines.length,
      readyCount,
      totalPieces,
      totalSqm: hasSqm ? totalSqm : null,
    };
  }, [computedLines, lines.length]);

  const handlePatch = useCallback((key: string, patch: Partial<OrderLineDraft>) => {
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }, []);

  const handleDuplicate = useCallback((key: string) => {
    setLines((prev) => {
      if (prev.length >= MAX_GROUP_LINES) return prev;
      const idx = prev.findIndex((item) => item.key === key);
      if (idx === -1) return prev;
      const nextKey = `line-${nextKeyRef.current++}`;
      const copy = duplicateLineDraft(prev[idx], nextKey);
      return [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)];
    });
  }, []);

  const handleRemove = useCallback((key: string) => {
    setLines((prev) => (prev.length <= 1 ? prev : prev.filter((line) => line.key !== key)));
  }, []);

  const handleAddLine = useCallback(() => {
    setLines((prev) => {
      if (prev.length >= MAX_GROUP_LINES) return prev;
      const nextKey = `line-${nextKeyRef.current++}`;
      return [...prev, createEmptyLineDraft(nextKey, "product")];
    });
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    clearToasts(scope);

    if (!isAppend && purpose === "customer" && !reference.trim()) {
      const msg = "กรุณาระบุเลขอ้างอิงออเดอร์ลูกค้า";
      setError(msg);
      scrollFormToAlert(formRef.current);
      return;
    }

    const errors: string[] = [];
    const builtItems: Record<string, unknown>[] = [];
    for (let i = 0; i < lines.length; i += 1) {
      const draft = lines[i];
      const c = computedLines[i];
      if (!c.readyToSubmit) {
        errors.push(`รายการที่ ${i + 1}: ${c.errorHint}`);
        continue;
      }

      let identityFields: Record<string, unknown>;
      if (c.bareStock) {
        identityFields = {
          ...catalogOrderSelection(catalog?.products ?? [], allProfiles, null, Number(draft.typeId), purpose),
          expected_clay_type_id: c.type?.clay_type_id,
          expected_clay_color_id: c.type?.clay_color_id,
        };
      } else if (c.type) {
        identityFields = {
          ...catalogOrderSelection(catalog?.products ?? [], allProfiles, Number(draft.productId), c.type.id, purpose),
          clay_type_id: c.clayType?.id,
          clay_color_id: c.clayType?.code === "COLORED" ? Number(draft.clayColorId) : null,
          expected_clay_type_id: c.type.clay_type_id,
          expected_clay_color_id: c.type.clay_color_id,
        };
      } else {
        identityFields = {
          product_id: Number(draft.productId),
          clay_type_id: Number(draft.clayTypeId),
          clay_color_id: c.clayType?.code === "COLORED" ? Number(draft.clayColorId) : null,
        };
      }

      const isUnglazed = draft.colorId === UNGLAZED_COLOR_VALUE;
      builtItems.push({
        ...identityFields,
        ...(purpose === "customer"
          ? { customer_pieces: c.qty, allowance_percent: c.percent }
          : { target_pieces: c.qty }),
        production_destination: isUnglazed ? "kiln" : "color",
        color_id: !isUnglazed && draft.colorId ? Number(draft.colorId) : null,
      });
    }

    if (errors.length > 0) {
      const msg = errors.length === 1 ? errors[0] : `กรุณาตรวจสอบข้อมูลให้ครบ (${errors.length} รายการ): ${errors[0]}`;
      setError(msg);
      scrollFormToAlert(formRef.current);
      const copy = splitAlertCopy(msg, "ข้อมูลใบสั่งผลิตยังไม่ครบ");
      toast.error(copy.title, copy.detail, { scope });
      return;
    }

    const payloadBody = isAppend
      ? { items: builtItems }
      : {
          purpose,
          customer_reference: reference.trim() || null,
          customer_name: customerName.trim() || null,
          note: note.trim() || null,
          items: builtItems,
        };
    const signature = JSON.stringify(payloadBody);
    const requestId =
      idempotencyRef.current?.signature === signature
        ? idempotencyRef.current.requestId
        : createPressingRequestKey();
    idempotencyRef.current = { signature, requestId };

    setBusy(true);
    try {
      const path = isAppend
        ? `/pressing/order-groups/${appendGroup!.group_id}/items`
        : "/pressing/order-groups";
      await api(path, "POST", { request_id: requestId, ...payloadBody });
      await onSaved(
        isAppend
          ? `เพิ่ม ${builtItems.length} รายการเข้าใบสั่งผลิตแล้ว`
          : `บันทึกใบสั่งผลิตแล้ว (${builtItems.length} รายการ)`,
      );
      close();
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "บันทึกใบสั่งผลิตไม่สำเร็จ";
      setError(msg);
      scrollFormToAlert(formRef.current);
      const copy = splitAlertCopy(msg, "บันทึกใบสั่งผลิตไม่สำเร็จ");
      toast.error(copy.title, copy.detail, { scope });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={
        isAppend
          ? `เพิ่มรายการในใบสั่ง #G${appendGroup!.group_id} · ${appendGroup!.customer_reference ?? orderPurposes[appendGroup!.purpose]}`
          : "เพิ่มใบสั่งผลิต (รองรับหลายรายการ)"
      }
      size="lg"
      busy={busy}
      onClose={close}
    >
      <form ref={formRef} onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="modal-body order-group-form-body">
          {error ? <InlineAlert tone="error" {...splitAlertCopy(error, "บันทึกใบสั่งผลิตไม่สำเร็จ")} /> : null}

          {duplicateIndices.size > 0 ? (
            <InlineAlert
              tone="warning"
              title="พบรายการที่มีสินค้า ดิน และสีเคลือบซ้ำกันในใบสั่งนี้"
              detail={`รายการที่ ${Array.from(duplicateIndices).map((i) => i + 1).join(", ")} มีรายละเอียดเหมือนกัน กรุณาตรวจสอบก่อนบันทึก (หากตั้งใจแยกบรรทัดสามารถบันทึกต่อได้)`}
            />
          ) : null}

          <fieldset disabled={busy} className="pressing-fieldset">
            {isAppend ? (
              <section className="form-section">
                <span className="form-section-title">ข้อมูลหัวใบสั่งผลิตเดิม</span>
                <div className="order-draft-append-summary">
                  <span className="badge neutral">{orderPurposes[appendGroup!.purpose]}</span>
                  <strong>{appendGroup!.customer_reference ?? "ไม่ระบุเลขอ้างอิง"}</strong>
                  <span className="subtext">มีอยู่แล้ว {count(appendGroup!.line_count)} รายการ</span>
                </div>
              </section>
            ) : (
              <section className="form-section">
                <span className="form-section-title">1. หัวใบสั่งผลิต (ใช้ร่วมกันทุกรายการในใบนี้)</span>
                <div className="form-grid">
                  <Choice
                    label="ที่มาของใบสั่งผลิต"
                    name="purpose"
                    value={purpose}
                    onChange={(value) => {
                      const nextPurpose = value as "customer" | "stock";
                      setPurpose(nextPurpose);
                      setLines((prev) =>
                        prev.map((line) => ({
                          ...line,
                          stockKind: "product",
                          ...(nextPurpose === "stock" && productsById.get(Number(line.productId))?.mounting_type === "mesh"
                            ? { productId: "", clayTypeId: "", clayColorId: "" }
                            : {}),
                        })),
                      );
                    }}
                    options={[
                      { value: "customer", label: "ตามออเดอร์ลูกค้า" },
                      { value: "stock", label: "ผลิตเก็บสต็อก" },
                    ]}
                  />
                  <Field
                    label={purpose === "customer" ? "เลขอ้างอิงออเดอร์ (JOB NO)" : "เลขอ้างอิงงานสั่งเก็บสต็อก (ไม่บังคับ)"}
                    name="customer_reference"
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    required={purpose === "customer"}
                  />
                  <Field
                    label="ชื่อลูกค้า (ไม่บังคับ — ส่งต่อไปหน้างานจัดส่งอัตโนมัติ)"
                    name="customer_name"
                    maxLength={160}
                    placeholder="เช่น บจ.กรณิศ ก่อสร้าง"
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                  />
                </div>
                <label className="field">
                  <span>หมายเหตุใบสั่งผลิต (ไม่บังคับ)</span>
                  <input
                    type="text"
                    name="note"
                    maxLength={500}
                    placeholder="เช่น ชื่อโครงการ กำหนดส่ง หรือข้อกำชับหน้างาน"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </label>
              </section>
            )}

            <section className="form-section">
              <div className="order-draft-section-head">
                <span className="form-section-title">
                  {isAppend ? "รายการสินค้าที่จะเพิ่ม" : "2. รายการสินค้าในใบสั่งผลิต"} ({count(lines.length)} รายการ)
                </span>
                <button
                  type="button"
                  className="button secondary"
                  disabled={lines.length >= MAX_GROUP_LINES}
                  onClick={handleAddLine}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 5v14" />
                    <path d="M5 12h14" />
                  </svg>
                  เพิ่มรายการ
                </button>
              </div>

              <div className="order-draft-list">
                {lines.map((draft, index) => (
                  <OrderLineCard
                    key={draft.key}
                    index={index}
                    totalLines={lines.length}
                    draft={draft}
                    purpose={purpose}
                    isDuplicate={duplicateIndices.has(index)}
                    computed={computedLines[index]}
                    productOptions={productOptions}
                    preformOptions={preformOptions}
                    clayTypeOptions={clayTypeOptions}
                    clayColorOptions={clayColorOptions}
                    colorOptions={colorOptions}
                    onPatch={handlePatch}
                    onDuplicate={handleDuplicate}
                    onRemove={handleRemove}
                  />
                ))}
              </div>

              <div className="order-draft-add-bottom">
                <button
                  type="button"
                  className="button secondary"
                  disabled={lines.length >= MAX_GROUP_LINES}
                  onClick={handleAddLine}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 5v14" />
                    <path d="M5 12h14" />
                  </svg>
                  เพิ่มรายการถัดไป
                </button>
              </div>
            </section>
          </fieldset>
        </div>

        <div className="modal-foot order-draft-foot">
          <div className="order-draft-totals" role="status" aria-live="polite">
            <strong>รวม {count(grandTotals.lineCount)} รายการ</strong>
            <span>สั่งปั๊มรวม {count(grandTotals.totalPieces)} แผ่น</span>
            {grandTotals.totalSqm != null ? (
              <span>{count(Number(grandTotals.totalSqm.toFixed(2)))} ตร.ม.</span>
            ) : null}
          </div>
          <div className="pressing-actions">
            <button type="button" className="button secondary" disabled={busy} onClick={close}>
              ยกเลิก
            </button>
            <button type="submit" className="button primary" disabled={busy}>
              {busy
                ? "กำลังบันทึก…"
                : isAppend
                  ? `เพิ่ม ${count(lines.length)} รายการ`
                  : `บันทึกใบสั่งผลิต (${count(lines.length)} รายการ)`}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
