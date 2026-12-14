export interface Env {
  ASSETS: Fetcher;
  /** 公車路線資料庫（TDX 批次同步結果）；未綁定或沒資料時退回內建示範路線 */
  DB?: D1Database;
  /** 跨 isolate 共用的短時效快取（TDX token、即時資料），省 TDX 免費額度 */
  CACHE?: KVNamespace;
  USE_TDX?: string;
  /** 依來源 IP 限流；未綁定（本機測試）時不限 */
  API_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> };
  /** "false" 可單獨關閉台鐵／高鐵，節省 TDX 額度 */
  RAIL_ENABLED?: string;
  TDX_CLIENT_ID?: string;
  TDX_CLIENT_SECRET?: string;
}

/** 是否啟用真實 TDX 串接；所有 service 一律透過這個函式判斷。
 *
 * 未啟用時各功能的行為：
 * - 捷運／公車路線、站牌搜尋、附近站牌：回退到內建模擬資料。
 * - 捷運即時看板、附近停車場、附近 YouBike：回傳 null，代表「此功能需要 TDX」。
 */
export function tdxEnabled(env: Env): boolean {
  return (env.USE_TDX ?? "").toLowerCase() === "true";
}
