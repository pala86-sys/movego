/** 統一資料狀態：以回應標頭傳給前端，不改變既有 JSON 結構。
 *
 * STALE／OFFLINE 由前端依 X-Data-Max-Age 與連線狀態判斷。
 */
import type { CacheEntry } from "./cache";

export type Freshness = "LIVE" | "CACHED" | "UNAVAILABLE" | "DEMO";

export interface Meta {
  source: "TDX" | "D1" | "DEMO";
  freshness: Freshness;
  fetchedAt: number;
  sourceUpdatedAt?: number;
  /** 沒有值代表靜態資料，不會在畫面上過期 */
  expiresAt?: number;
  isEstimated?: boolean;
}

export interface Result<T> {
  data: T;
  meta: Meta;
}

export const demoMeta = (): Meta => ({ source: "DEMO", freshness: "DEMO", fetchedAt: Date.now() });

export const unavailableMeta = (): Meta => ({
  source: "TDX",
  freshness: "UNAVAILABLE",
  fetchedAt: Date.now(),
});

/** 多份快取合成一個回應時，以最舊、最早到期者為準。 */
export function metaFromEntries(entries: CacheEntry<unknown>[]): Meta {
  if (!entries.length) return { source: "TDX", freshness: "LIVE", fetchedAt: Date.now() };
  return {
    source: "TDX",
    freshness: entries.every((e) => e.fromCache) ? "CACHED" : "LIVE",
    fetchedAt: Math.min(...entries.map((e) => e.fetchedAt)),
    expiresAt: Math.min(...entries.map((e) => e.expiresAt)),
  };
}

export function metaHeaders(meta: Meta, now = Date.now()): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Data-Source": meta.source,
    "X-Data-Freshness": meta.freshness,
    "X-Fetched-At": new Date(meta.fetchedAt).toISOString(),
  };
  if (meta.sourceUpdatedAt) {
    headers["X-Source-Updated-At"] = new Date(meta.sourceUpdatedAt).toISOString();
  }
  // 傳「剩餘秒數」而非絕對時間，避免使用者裝置時鐘不準造成誤判
  if (meta.expiresAt) {
    headers["X-Data-Max-Age"] = String(Math.max(0, Math.round((meta.expiresAt - now) / 1000)));
  }
  if (meta.isEstimated) headers["X-Data-Estimated"] = "true";
  return headers;
}
