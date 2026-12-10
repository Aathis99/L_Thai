"use client";

export function RestoredFilterBanner({
  visible,
  onClear,
  label = "กำลังแสดงผลตามตัวกรองและหน้าตารางที่จดจำไว้",
}: {
  visible: boolean;
  onClear: () => void;
  label?: string;
}) {
  if (!visible) return null;
  return (
    <div className="workspace-restored-bar" role="status">
      <span>{label}</span>
      <button type="button" className="quiet" onClick={onClear}>
        ล้างค่า
      </button>
    </div>
  );
}
