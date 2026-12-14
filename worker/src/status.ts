/** 到站狀態文字與來源時間處理（純函式）。 */
import type { Json } from "./tdx";

export const NO_DATA = "無即時資料";
export const EXPIRED = "資料已過期";
/** 來源時間超過這個秒數的預估到站不再倒數 */
export const MAX_SOURCE_AGE_SECONDS = 600;

/** TDX StopStatus／ServiceStatus 共用代碼；0 代表正常。 */
export const SERVICE_STATUS: Record<number, string> = {
  1: "尚未發車",
  2: "交管不停靠",
  3: "末班車已過",
  4: "今日未營運",
};

export function sourceTime(entry: Json): number | null {
  const time = Date.parse(entry.SrcUpdateTime ?? entry.DataTime ?? entry.UpdateTime ?? "");
  return Number.isFinite(time) ? time : null;
}

/** 這筆預估時間產生至今幾秒；沒有可用的來源時間就以抓取時間起算。 */
export function ageSeconds(entry: Json, fetchedAt: number, now = Date.now()): number {
  const source = sourceTime(entry);
  return Math.max(0, (now - (source !== null && source <= now ? source : fetchedAt)) / 1000);
}
