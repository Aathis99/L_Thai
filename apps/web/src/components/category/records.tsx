import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { splitAlertCopy } from "../../lib/alerts";
import type { Api, SessionUser } from "../../lib/types";
import { InlineAlert } from "../alert/inline-alert";
import { useAlert } from "../alert/provider";

export type CategoryRecordsProps<T> = {
  api: Api;
  user: SessionUser;
  data: T;
  onSaved: (text: string) => Promise<void>;
  refresh?: () => Promise<void>;
  loading?: boolean;
};

export function CategoryRecords<T>({ api, user, load, Component, hideRefreshBar = false }: {
  api: Api;
  user: SessionUser;
  load: (api: Api) => Promise<T>;
  Component: ComponentType<CategoryRecordsProps<T>>;
  hideRefreshBar?: boolean;
}) {
  const { toast } = useAlert();
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const latest = useRef(0);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const refresh = useCallback(async () => {
    const version = ++latest.current;
    setLoading(true);
    setError("");
    const task = (async () => {
      try {
        const result = await load(api);
        if (latest.current === version) {
          setData(result);
          return true;
        }
        return false;
      } catch (cause) {
        if (latest.current === version) {
          setError(cause instanceof Error ? cause.message : "โหลดข้อมูลหมวดหมู่ไม่สำเร็จ");
        }
        return false;
      } finally {
        if (latest.current === version) setLoading(false);
      }
    })();
    inFlight.current = task;
    const ok = await task;
    if (!ok && latest.current !== version && inFlight.current && inFlight.current !== task) {
      return await inFlight.current;
    }
    return ok;
  }, [api, load]);

  useEffect(() => {
    const onFocus = () => void refresh();
    void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      latest.current++;
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  const showFallbackRefreshBar = !hideRefreshBar || data === undefined;

  return <>
    {showFallbackRefreshBar && (
      <div className="pressing-actions">
        <button className="button secondary" onClick={() => void refresh()} disabled={loading}>โหลดรายการใหม่</button>
      </div>
    )}
    {loading && data === undefined && <p className="pressing-status" role="status">กำลังโหลดข้อมูล…</p>}
    {error && (
      <InlineAlert
        tone="error"
        {...splitAlertCopy(error, "โหลดข้อมูลหมวดหมู่ไม่สำเร็จ")}
        action={
          <button type="button" className="button secondary" onClick={() => void refresh()} disabled={loading}>
            ลองใหม่
          </button>
        }
      />
    )}
    {data !== undefined && (
      <Component
        api={api}
        user={user}
        data={data}
        refresh={async () => { await refresh(); }}
        loading={loading}
        onSaved={async text => {
          toast.success(text);
          const refreshed = await refresh();
          if (!refreshed) {
            throw new Error("บันทึกสำเร็จแล้ว แต่โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณากดโหลดรายการใหม่ก่อนทำรายการถัดไป");
          }
        }}
      />
    )}
  </>;
}
