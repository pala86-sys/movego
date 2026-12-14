/** 資料狀態判斷（純函式）。伺服器提供 LIVE／CACHED／UNAVAILABLE／DEMO，STALE／OFFLINE 由前端推得。 */

export type ServerFreshness = "LIVE" | "CACHED" | "UNAVAILABLE" | "DEMO";
export type Freshness = ServerFreshness | "STALE" | "OFFLINE";

export interface DataMeta {
  source: string;
  freshness: ServerFreshness;
  /** 來源資料取得時間（ISO 8601） */
  fetchedAt: string;
  sourceUpdatedAt: string | null;
  /** 以本機時鐘表示的到期時間；null 代表靜態資料 */
  expiresAtMs: number | null;
}

/** 到期後的寬限時間，讓自動更新有機會先完成，避免畫面閃爍。 */
export const STALE_GRACE_MS = 30_000;

export function parseMeta(
  headers: { get(name: string): string | null },
  receivedAt = Date.now()
): DataMeta | null {
  const freshness = headers.get("X-Data-Freshness") as ServerFreshness | null;
  if (!freshness) return null;
  const maxAge = headers.get("X-Data-Max-Age");
  return {
    source: headers.get("X-Data-Source") ?? "",
    freshness,
    fetchedAt: headers.get("X-Fetched-At") ?? new Date(receivedAt).toISOString(),
    sourceUpdatedAt: headers.get("X-Source-Updated-At"),
    expiresAtMs: maxAge === null ? null : receivedAt + Number(maxAge) * 1000
  };
}

export function freshnessOf(meta: DataMeta, now: number, online: boolean): Freshness {
  if (meta.freshness === "DEMO" || meta.freshness === "UNAVAILABLE") return meta.freshness;
  if (meta.expiresAtMs === null) return meta.freshness;
  if (!online) return "OFFLINE";
  if (now > meta.expiresAtMs + STALE_GRACE_MS) return "STALE";
  return meta.freshness;
}

/** 過期或離線時，不得再顯示倒數。 */
export function displayStatus(status: string, freshness: Freshness | null): string {
  if (freshness === "STALE") return "資料已過期";
  if (freshness === "OFFLINE") return "目前離線";
  return status;
}
