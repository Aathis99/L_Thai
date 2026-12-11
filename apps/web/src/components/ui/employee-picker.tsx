"use client";

import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  buildEmployeeSearchHaystack,
  resolveHistoricalOption,
  type SelectableEmployee,
  type SlotRuleSummary,
} from "../../lib/employee-selection";

const MOBILE_BREAKPOINT = 640;

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function ChevronDownIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={open ? "emp-picker-chevron open" : "emp-picker-chevron"}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function CloseIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

interface IndexedOption {
  employee: SelectableEmployee;
  haystack: string;
}

const SingleOptionRow = memo(function SingleOptionRow({
  option,
  optionId,
  selected,
  highlighted,
  onSelect,
  onHover,
}: {
  option: SelectableEmployee;
  optionId: string;
  selected: boolean;
  highlighted: boolean;
  onSelect: (emp: SelectableEmployee) => void;
  onHover: () => void;
}) {
  return (
    <div
      id={optionId}
      role="option"
      aria-selected={selected}
      className={`emp-picker-option${selected ? " is-selected" : ""}${highlighted ? " is-highlighted" : ""}${option.historical ? " is-historical" : ""}`}
      onMouseEnter={onHover}
      onMouseDown={(event) => {
        event.preventDefault();
        onSelect(option);
      }}
    >
      <span className="emp-picker-option-check" aria-hidden="true">
        {selected ? <CheckIcon /> : null}
      </span>
      <span className="emp-picker-option-main">
        {option.code ? <span className="emp-picker-code">{option.code}</span> : null}
        <span className="emp-picker-name">{option.name}</span>
      </span>
      <span className="emp-picker-option-badges">
        {option.position_name ? <span className="emp-picker-pos-badge">{option.position_name}</span> : null}
        {option.historical ? <span className="emp-picker-historical-badge">ข้อมูลเดิม</span> : null}
      </span>
    </div>
  );
});

export interface EmployeePickerProps {
  label?: string;
  name?: string;
  options: readonly SelectableEmployee[];
  rule?: SlotRuleSummary | null;
  value?: number | string | null;
  defaultValue?: number | string | null;
  onChange?: (employeeId: number | null, employee: SelectableEmployee | null) => void;
  placeholder?: string;
  emptyLabel?: string;
  required?: boolean;
  disabled?: boolean;
  allowClear?: boolean;
  historicalFallback?: {
    name?: string | null;
    code?: string | null;
    position_name?: string | null;
  };
  ariaLabel?: string;
  compact?: boolean;
}

function parseOptionalId(raw: number | string | null | undefined): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const num = typeof raw === "number" ? raw : Number(raw);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

export function EmployeePicker({
  label,
  name,
  options,
  rule,
  value,
  defaultValue,
  onChange,
  placeholder = "เลือกหรือค้นหาพนักงาน…",
  emptyLabel = "ไม่ระบุพนักงาน",
  required = false,
  disabled = false,
  allowClear,
  historicalFallback,
  ariaLabel,
  compact = false,
}: EmployeePickerProps) {
  const isControlled = value !== undefined;
  const [internalId, setInternalId] = useState<number | null>(() => parseOptionalId(defaultValue));
  const selectedId = isControlled ? parseOptionalId(value) : internalId;

  useEffect(() => {
    if (!isControlled) {
      setInternalId(parseOptionalId(defaultValue));
    }
  }, [defaultValue, isControlled]);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isMobile, setIsMobile] = useState(false);
  const [popoverStyle, setPopoverStyle] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
    direction: "down" | "up";
  } | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const idBase = useId();
  const listboxId = `${idBase}-listbox`;
  const labelId = `${idBase}-label`;

  const canClear = allowClear ?? !required;

  const historicalOption = useMemo(
    () => resolveHistoricalOption(options, selectedId, historicalFallback),
    [options, selectedId, historicalFallback],
  );

  const allOptions = useMemo<SelectableEmployee[]>(() => {
    return historicalOption ? [historicalOption, ...options] : [...options];
  }, [historicalOption, options]);

  const indexedOptions = useMemo<IndexedOption[]>(
    () => allOptions.map((employee) => ({ employee, haystack: buildEmployeeSearchHaystack(employee) })),
    [allOptions],
  );

  const filteredOptions = useMemo<SelectableEmployee[]>(() => {
    const normalized = deferredQuery.trim().replace(/\s+/g, " ").toLowerCase();
    if (!normalized) return allOptions;
    const tokens = normalized.split(" ").filter(Boolean);
    return indexedOptions
      .filter((entry) => tokens.every((token) => entry.haystack.includes(token)))
      .map((entry) => entry.employee);
  }, [allOptions, deferredQuery, indexedOptions]);

  const selectedEmployee = useMemo(
    () => (selectedId == null ? null : allOptions.find((emp) => emp.id === selectedId) ?? null),
    [allOptions, selectedId],
  );

  const updatePopoverPosition = useCallback(() => {
    if (typeof window === "undefined") return;
    const mobile = window.innerWidth <= MOBILE_BREAKPOINT;
    setIsMobile(mobile);
    if (mobile || !triggerRef.current) {
      setPopoverStyle(null);
      return;
    }
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const spaceBelow = viewportH - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const direction: "down" | "up" = spaceBelow >= 260 || spaceBelow >= spaceAbove ? "down" : "up";
    const available = direction === "down" ? spaceBelow : spaceAbove;
    const maxHeight = Math.max(180, Math.min(340, available));
    const width = Math.min(Math.max(rect.width, 300), viewportW - 24);
    const left = Math.max(12, Math.min(rect.left, viewportW - width - 12));
    setPopoverStyle(
      direction === "down"
        ? { top: rect.bottom + 6, left, width, maxHeight, direction }
        : { bottom: viewportH - rect.top + 6, left, width, maxHeight, direction },
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePopoverPosition();
  }, [open, updatePopoverPosition]);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    const onResizeOrScroll = () => updatePopoverPosition();
    const onMouseDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    window.addEventListener("resize", onResizeOrScroll, { passive: true });
    window.addEventListener("scroll", onResizeOrScroll, { capture: true, passive: true });
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResizeOrScroll);
      window.removeEventListener("scroll", onResizeOrScroll, { capture: true });
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [open, updatePopoverPosition]);

  useEffect(() => {
    if (!open) return;
    const idx = selectedId == null ? 0 : filteredOptions.findIndex((opt) => opt.id === selectedId);
    setActiveIndex(idx >= 0 ? idx : 0);
  }, [open, filteredOptions, selectedId]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(".emp-picker-option.is-highlighted");
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  const closePicker = useCallback((returnFocus = false) => {
    setOpen(false);
    setQuery("");
    if (returnFocus) {
      window.requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);

  const commitSelection = useCallback(
    (emp: SelectableEmployee | null) => {
      const nextId = emp ? emp.id : null;
      if (!isControlled) setInternalId(nextId);
      onChange?.(nextId, emp);
      closePicker(true);
    },
    [closePicker, isControlled, onChange],
  );

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closePicker(true);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filteredOptions.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filteredOptions.length);
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filteredOptions.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length);
      }
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(Math.max(0, filteredOptions.length - 1));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const target = filteredOptions[activeIndex];
      if (target) commitSelection(target);
    }
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setOpen(true);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      closePicker(true);
    }
  };

  const activeOptionId =
    open && filteredOptions[activeIndex] ? `${idBase}-opt-${filteredOptions[activeIndex].id}` : undefined;

  const ruleText = rule?.label
    ? `${rule.label} (${options.length} คน)`
    : `พนักงานที่เลือกได้ (${options.length} คน)`;

  return (
    <div ref={rootRef} className={`field emp-picker-field${compact ? " is-compact" : ""}`}>
      {label ? (
        <span id={labelId} className="emp-picker-label">
          {label}
          {required ? <b aria-hidden="true"> *</b> : null}
        </span>
      ) : null}

      {name ? <input type="hidden" name={name} value={selectedId ?? ""} /> : null}
      {required ? (
        <input
          type="text"
          tabIndex={-1}
          aria-hidden="true"
          className="emp-picker-required-proxy"
          required
          value={selectedId ? String(selectedId) : ""}
          onChange={() => {}}
          onInvalid={(event) => {
            event.currentTarget.setCustomValidity(`กรุณาเลือก${label || "พนักงาน"}`);
          }}
          onInput={(event) => event.currentTarget.setCustomValidity("")}
        />
      ) : null}

      <div className={`emp-picker-control${open ? " is-open" : ""}${disabled ? " is-disabled" : ""}`}>
        <button
          ref={triggerRef}
          type="button"
          role="combobox"
          disabled={disabled}
          aria-labelledby={label ? labelId : undefined}
          aria-label={!label ? ariaLabel ?? placeholder : undefined}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={open ? listboxId : undefined}
          aria-activedescendant={activeOptionId}
          className="emp-picker-trigger"
          onClick={() => {
            if (!disabled) setOpen((prev) => !prev);
          }}
          onKeyDown={handleTriggerKeyDown}
        >
          {selectedEmployee ? (
            <span className="emp-picker-value">
              {selectedEmployee.code ? <span className="emp-picker-code">{selectedEmployee.code}</span> : null}
              <span className="emp-picker-name">{selectedEmployee.name}</span>
              {selectedEmployee.position_name ? (
                <span className="emp-picker-pos-badge">{selectedEmployee.position_name}</span>
              ) : null}
              {selectedEmployee.historical ? (
                <span className="emp-picker-historical-badge">ข้อมูลเดิม</span>
              ) : null}
            </span>
          ) : (
            <span className="emp-picker-placeholder">{canClear ? emptyLabel : placeholder}</span>
          )}
          <span className="emp-picker-icons">
            <ChevronDownIcon open={open} />
          </span>
        </button>

        {canClear && selectedEmployee && !disabled ? (
          <button
            type="button"
            className="emp-picker-clear-btn"
            aria-label={`ล้างค่า${label || "พนักงาน"}`}
            title="ล้างการเลือก"
            onClick={(event) => {
              event.stopPropagation();
              commitSelection(null);
            }}
          >
            <CloseIcon size={13} />
          </button>
        ) : null}
      </div>

      {open ? (
        <>
          {isMobile ? (
            <div
              className="emp-picker-sheet-backdrop"
              onClick={() => closePicker(true)}
              aria-hidden="true"
            />
          ) : null}

          <div
            className={isMobile ? "emp-picker-sheet" : "emp-picker-popover"}
            style={
              !isMobile && popoverStyle
                ? {
                    position: "fixed",
                    top: popoverStyle.top,
                    bottom: popoverStyle.bottom,
                    left: popoverStyle.left,
                    width: popoverStyle.width,
                  }
                : undefined
            }
          >
            {isMobile ? (
              <div className="emp-picker-sheet-head">
                <strong>{label || "เลือกพนักงาน"}</strong>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="ปิดรายการเลือกพนักงาน"
                  onClick={() => closePicker(true)}
                >
                  <CloseIcon size={18} />
                </button>
              </div>
            ) : null}

            <div className="emp-picker-search-bar">
              <span className="emp-picker-search-icon" aria-hidden="true">
                <SearchIcon />
              </span>
              <input
                ref={searchInputRef}
                type="search"
                className="emp-picker-search-input"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="พิมพ์รหัส ชื่อ นามสกุล หรือตำแหน่ง…"
                aria-label={`ค้นหา${label || "พนักงาน"}`}
                aria-controls={listboxId}
                aria-activedescendant={activeOptionId}
              />
            </div>

            <div className="emp-picker-rule-bar">
              <span>{ruleText}</span>
              {canClear && selectedEmployee ? (
                <button
                  type="button"
                  className="emp-picker-inline-clear"
                  onMouseDown={(event) => {
                    event.preventDefault();
                    commitSelection(null);
                  }}
                >
                  ล้างการเลือก
                </button>
              ) : null}
            </div>

            <div
              ref={listRef}
              id={listboxId}
              role="listbox"
              aria-label={label || "รายชื่อพนักงาน"}
              className="emp-picker-list"
              style={!isMobile && popoverStyle ? { maxHeight: popoverStyle.maxHeight } : undefined}
            >
              {canClear ? (
                <div
                  role="option"
                  aria-selected={selectedId === null}
                  className={`emp-picker-option emp-picker-option-empty${selectedId === null ? " is-selected" : ""}`}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    commitSelection(null);
                  }}
                >
                  <span className="emp-picker-option-check" aria-hidden="true">
                    {selectedId === null ? <CheckIcon /> : null}
                  </span>
                  <span className="emp-picker-option-main">{emptyLabel}</span>
                </div>
              ) : null}

              {filteredOptions.length === 0 ? (
                <div className="emp-picker-empty">
                  {options.length === 0
                    ? "ไม่พบพนักงานที่ตรงตามนโยบายของช่องนี้ (ตรวจสอบได้ที่ ตั้งค่าเลือกพนักงาน)"
                    : `ไม่พบพนักงานที่ตรงกับ "${query.trim()}"`}
                </div>
              ) : (
                filteredOptions.map((option, index) => (
                  <SingleOptionRow
                    key={option.id}
                    option={option}
                    optionId={`${idBase}-opt-${option.id}`}
                    selected={option.id === selectedId}
                    highlighted={index === activeIndex}
                    onSelect={commitSelection}
                    onHover={() => setActiveIndex(index)}
                  />
                ))
              )}
            </div>

            {!isMobile ? (
              <div className="emp-picker-foot">
                <span>↑↓ เลือก · Enter ยืนยัน · Esc ปิดรายการ</span>
              </div>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}

export interface EmployeeMultiPickerProps {
  label: string;
  options: readonly SelectableEmployee[];
  rule?: SlotRuleSummary | null;
  selectedIds: readonly number[];
  onChange: (nextIds: number[]) => void;
  historicalWorkers?: readonly SelectableEmployee[];
  required?: boolean;
  disabled?: boolean;
  searchPlaceholder?: string;
}

export function EmployeeMultiPicker({
  label,
  options,
  rule,
  selectedIds,
  onChange,
  historicalWorkers = [],
  required = false,
  disabled = false,
  searchPlaceholder = "ค้นหารหัส ชื่อ นามสกุล หรือตำแหน่ง…",
}: EmployeeMultiPickerProps) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const mergedOptions = useMemo<SelectableEmployee[]>(() => {
    const known = new Set(options.map((opt) => opt.id));
    const extras = historicalWorkers
      .filter((w) => !known.has(w.id))
      .map((w) => ({ ...w, historical: true }));
    return [...extras, ...options];
  }, [historicalWorkers, options]);

  const indexed = useMemo<IndexedOption[]>(
    () => mergedOptions.map((employee) => ({ employee, haystack: buildEmployeeSearchHaystack(employee) })),
    [mergedOptions],
  );

  const filtered = useMemo<SelectableEmployee[]>(() => {
    const normalized = deferredQuery.trim().replace(/\s+/g, " ").toLowerCase();
    if (!normalized) return mergedOptions;
    const tokens = normalized.split(" ").filter(Boolean);
    return indexed
      .filter((entry) => tokens.every((token) => entry.haystack.includes(token)))
      .map((entry) => entry.employee);
  }, [deferredQuery, indexed, mergedOptions]);

  const selectedEmployees = useMemo(() => {
    const byId = new Map(mergedOptions.map((emp) => [emp.id, emp]));
    return selectedIds
      .map((id) => byId.get(id))
      .filter((emp): emp is SelectableEmployee => Boolean(emp));
  }, [mergedOptions, selectedIds]);

  const toggle = useCallback(
    (id: number) => {
      if (disabled) return;
      if (selectedSet.has(id)) {
        onChange(selectedIds.filter((item) => item !== id));
      } else {
        onChange([...selectedIds, id]);
      }
    },
    [disabled, onChange, selectedIds, selectedSet],
  );

  const ruleText = rule?.label
    ? `${rule.label} (${options.length} คน)`
    : `พนักงานที่เลือกได้ (${options.length} คน)`;

  return (
    <div className="emp-multi-picker">
      <div className="emp-multi-head">
        <span className="emp-multi-title">
          {label} (เลือกแล้ว {selectedIds.length} คน)
          {required ? <b aria-hidden="true"> *</b> : null}
        </span>
        <span className="emp-multi-rule-chip">{ruleText}</span>
      </div>

      {selectedEmployees.length > 0 ? (
        <div className="emp-multi-chips" aria-live="polite">
          {selectedEmployees.map((emp) => (
            <span
              key={emp.id}
              className={`emp-multi-chip${emp.historical ? " is-historical" : ""}`}
            >
              {emp.code ? <span className="emp-picker-code">{emp.code}</span> : null}
              <span>{emp.name}</span>
              {emp.historical ? <span className="emp-picker-historical-badge">ข้อมูลเดิม</span> : null}
              {!disabled ? (
                <button
                  type="button"
                  className="emp-multi-chip-remove"
                  aria-label={`เอา ${emp.name} ออก`}
                  onClick={() => toggle(emp.id)}
                >
                  <CloseIcon size={12} />
                </button>
              ) : null}
            </span>
          ))}
        </div>
      ) : null}

      <div className="emp-multi-search-wrap">
        <span className="emp-picker-search-icon" aria-hidden="true">
          <SearchIcon />
        </span>
        <input
          type="search"
          className="emp-multi-search-input"
          value={query}
          disabled={disabled}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && query) {
              event.preventDefault();
              event.stopPropagation();
              setQuery("");
            }
          }}
          placeholder={searchPlaceholder}
          aria-label={`ค้นหา${label}`}
        />
      </div>

      <div className="emp-multi-grid" role="group" aria-label={label}>
        {filtered.length === 0 ? (
          <p className="emp-picker-empty">
            {mergedOptions.length === 0
              ? "ไม่พบพนักงานที่ตรงตามนโยบายของช่องนี้"
              : `ไม่พบพนักงานที่ตรงกับ "${query.trim()}"`}
          </p>
        ) : (
          filtered.map((emp) => {
            const checked = selectedSet.has(emp.id);
            return (
              <label
                key={emp.id}
                className={`emp-multi-item${checked ? " is-checked" : ""}${emp.historical ? " is-historical" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled}
                  onChange={() => toggle(emp.id)}
                />
                <span className="emp-multi-item-body">
                  <span className="emp-multi-item-line">
                    {emp.code ? <span className="emp-picker-code">{emp.code}</span> : null}
                    <span className="emp-picker-name">{emp.name}</span>
                  </span>
                  <span className="emp-picker-option-badges">
                    {emp.position_name ? <span className="emp-picker-pos-badge">{emp.position_name}</span> : null}
                    {emp.historical ? <span className="emp-picker-historical-badge">ข้อมูลเดิม</span> : null}
                  </span>
                </span>
              </label>
            );
          })
        )}
      </div>
    </div>
  );
}
