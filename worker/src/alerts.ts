/** 交通異常公告：TDX 的捷運、公車（雙北）、台鐵、高鐵通阻資料。
 *
 * 只回傳「非正常營運」且尚未結束的公告；每個來源快取 15 分鐘保護額度。 */
import { cachedEntry, type CacheEntry } from "./cache";
import type { Env } from "./env";
import { metaFromEntries, type Result } from "./meta";
import { asArray, CITIES, tdxGet, zhText, type Json } from "./tdx";

export const ALERT_TYPES = ["metro", "bus", "tra", "thsr"] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

const ALERT_TTL = 15 * 60;
const MAX_ROUTES = 30;
const MAX_TEXT = 1000;

export interface Alert {
  id: string;
  type: AlertType;
  title: string;
  description: string;
  /** 受影響的路線或站名 */
  affected: string[];
  published_at: string;
  updated_at: string;
  starts_at: string;
  ends_at: string;
  source: string;
  url: string;
}

const OFFICIAL: Record<AlertType, string> = {
  metro: "https://www.metro.taipei",
  bus: "https://pto.gov.taipei",
  tra: "https://www.trc.com.tw",
  thsr: "https://www.thsrc.com.tw",
};

/** 去掉 HTML 標籤與多餘空白；畫面一律以文字呈現。 */
const clean = (value: unknown) =>
  String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TEXT);

/** 只接受 https 連結，否則改用營運單位官網。 */
const safeUrl = (value: unknown, type: AlertType) =>
  typeof value === "string" && value.startsWith("https://") ? value : OFFICIAL[type];

/** 0001 年之類的佔位時間視為沒有提供。 */
const time = (value: unknown) => {
  const text = String(value ?? "");
  return Date.parse(text) > Date.parse("2000-01-01") ? text : "";
};

/** 「正常營運」的佔位公告。軌道 Status 1、高鐵 Status 空字串代表正常。 */
export function isNormal(type: AlertType, raw: Json): boolean {
  if (type === "thsr") return !raw.Status;
  return raw.Status === 1;
}

function affectedOf(raw: Json): string[] {
  const scope: Json = raw.Scope ?? {};
  const names = [
    ...asArray(scope.Routes).map((r) => zhText(r.RouteName)),
    ...asArray(scope.Lines).map((l) => zhText(l.LineName) || String(l.LineID ?? "")),
    ...asArray(scope.Stations).map((s) => zhText(s.StationName)),
    ...asArray(scope.Trains).map((t) => (t.TrainNo ? `${t.TrainNo} 次` : "")),
  ].filter(Boolean);
  return [...new Set(names)].slice(0, MAX_ROUTES);
}

export function toAlert(type: AlertType, raw: Json, source: string): Alert {
  return {
    id: `${type}:${source}:${raw.AlertID ?? raw.Title}`,
    type,
    title: clean(raw.Title) || "營運異常",
    description: clean(raw.Description),
    affected: affectedOf(raw),
    published_at: time(raw.PublishTime),
    updated_at: time(raw.UpdateTime ?? raw.SrcUpdateTime),
    starts_at: time(raw.StartTime),
    ends_at: time(raw.EndTime),
    source,
    url: safeUrl(raw.AlertURL, type),
  };
}

const SOURCES: Record<AlertType, { path: string; source: string }[]> = {
  metro: [
    { path: "/v2/Rail/Metro/Alert/TRTC", source: "台北捷運" },
    { path: "/v2/Rail/Metro/Alert/NTMC", source: "新北捷運" },
  ],
  bus: CITIES.map((city) => ({
    path: `/v2/Bus/Alert/City/${city}`,
    source: city === "Taipei" ? "臺北市公車" : "新北市公車",
  })),
  tra: [{ path: "/v3/Rail/TRA/Alert", source: "臺鐵" }],
  thsr: [{ path: "/v2/Rail/THSR/AlertInfo", source: "台灣高鐵" }],
};

export async function getAlerts(
  env: Env,
  types: AlertType[],
  now = Date.now(),
): Promise<Result<{ alerts: Alert[]; unavailable: string[] }>> {
  const entries: CacheEntry<unknown>[] = [];
  const alerts: Alert[] = [];
  const unavailable: string[] = [];
  let lastError: unknown = null;

  for (const type of types) {
    for (const { path, source } of SOURCES[type]) {
      try {
        const entry = await cachedEntry(env, `alerts:${source}`, ALERT_TTL, async () => {
          const data = (await tdxGet(env, path)) as Json;
          const list = asArray(Array.isArray(data) ? data : data?.Alerts);
          // 只快取整理過的異常公告，原始資料可能很大
          return list.filter((raw) => !isNormal(type, raw)).map((raw) => toAlert(type, raw, source));
        });
        entries.push(entry);
        alerts.push(...entry.value.filter((a) => !a.ends_at || Date.parse(a.ends_at) > now));
      } catch (err) {
        lastError = err;
        unavailable.push(source);
        console.warn(`公告來源 ${source} 查詢失敗：`, String(err));
      }
    }
  }
  if (!entries.length && lastError) throw lastError;

  alerts.sort((a, b) => (b.updated_at || "").localeCompare(a.updated_at || ""));
  return { data: { alerts, unavailable }, meta: metaFromEntries(entries) };
}
