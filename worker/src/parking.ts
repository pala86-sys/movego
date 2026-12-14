/** 停車場：附近路外停車場 + 即時剩餘車位（僅 TDX 啟用時提供，沒有模擬資料備援）。
 *
 * TDX 的雙北停車場清單是空的，所以清單改用市府開放資料的快照（scripts/build-parking.mjs）。
 * 剩餘車位：臺北市用 TDX（市府的即時檔已停止更新），新北市用市府開放資料（僅公有停車場）。 */
import { cachedEntry, type CacheEntry } from "./cache";
import snapshot from "./data/parking-lots.json";
import { tdxEnabled, type Env } from "./env";
import { haversineMeters } from "./geo";
import { metaFromEntries } from "./meta";
import { asArray, tdxGet, type Json } from "./tdx";

const RADIUS_M = 800;
const NTPC_AVAILABILITY =
  "https://data.ntpc.gov.tw/api/datasets/e09b35a5-a738-48cc-b0f5-570b67ad9c78/json";

export function statusFromAvailability(
  entry: Json | null | undefined,
): [status: string, total: number | null, available: number | null] {
  if (!entry) return ["無即時資料", null, null];
  // TDX 以負數表示「沒有資料」
  const count = (n: unknown) => (typeof n === "number" && n >= 0 ? n : null);
  const total = count(entry.TotalSpaces);
  const available = count(entry.AvailableSpaces);
  if (entry.FullStatus === 1) return ["已滿", total, available];
  if (entry.ServiceStatus !== undefined && entry.ServiceStatus !== null && entry.ServiceStatus !== 1) {
    return ["非服務時間", total, available];
  }
  return ["正常", total, available];
}

async function fetchTaipeiAvailability(env: Env): Promise<Json[]> {
  const data = await tdxGet(env, "/v1/Parking/OffStreet/ParkingAvailability/City/Taipei");
  return asArray((data as Json)?.ParkingAvailabilities)
    .filter((item) => item.CarParkID)
    .map((item) => ({
      CarParkID: item.CarParkID,
      TotalSpaces: item.TotalSpaces,
      AvailableSpaces: item.AvailableSpaces,
      FullStatus: item.FullStatus,
      ServiceStatus: item.ServiceStatus,
    }));
}

async function fetchNewTaipeiAvailability(): Promise<Json[]> {
  const items: Json[] = [];
  // 每頁上限 1000 筆，目前約 1300 筆
  for (let page = 0; page < 3; page++) {
    const response = await fetch(`${NTPC_AVAILABILITY}?page=${page}&size=1000`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`新北市停車資料 HTTP ${response.status}`);
    const rows = asArray(await response.json());
    for (const row of rows) {
      const available = Number(row.AVAILABLECAR);
      // 負值（-9）代表沒有提供即時車位
      if (!row.ID || !(available >= 0)) continue;
      items.push({
        CarParkID: String(row.ID),
        AvailableSpaces: available,
        FullStatus: available === 0 ? 1 : 0,
      });
    }
    if (rows.length < 1000) break;
  }
  return items;
}

/** 附近停車場（依距離排序）；TDX 未啟用時回傳 null。 */
export async function getNearbyParkingLots(env: Env, lat: number, lng: number) {
  if (!tdxEnabled(env)) return null;
  const nearby = snapshot.lots
    .map((lot) => ({ ...lot, distance_meters: Math.round(haversineMeters(lat, lng, lot.lat, lot.lng)) }))
    .filter((lot) => lot.distance_meters <= RADIUS_M)
    .sort((a, b) => a.distance_meters - b.distance_meters)
    .slice(0, 30);

  // 整個城市的即時車位每個使用者都一樣，快取 60 秒共用；只查畫面上用得到的城市
  const sources = [
    { city: "Taipei", load: () => fetchTaipeiAvailability(env) },
    { city: "NewTaipei", load: fetchNewTaipeiAvailability },
  ].filter((source) => nearby.some((lot) => lot.city === source.city));
  const entries: CacheEntry<Json[]>[] = [];
  const availabilityById = new Map<string, Json>();
  for (const { city, load } of sources) {
    try {
      const entry = await cachedEntry(env, `parking:availability:${city}`, 60, load);
      entries.push(entry);
      for (const item of entry.value) availabilityById.set(item.CarParkID, item);
    } catch (err) {
      // 車位數拿不到時仍列出停車場
      console.warn(`停車車位查詢失敗（${city}）：`, String(err));
    }
  }

  const data = nearby.map(({ city: _city, total, ...lot }) => {
    const [status, liveTotal, available] = statusFromAvailability(availabilityById.get(lot.id));
    const capacity = liveTotal ?? total;
    // 總車位數比剩餘數還小代表登記資料過時，不顯示總數
    const total_spaces = available !== null && available > capacity ? null : capacity;
    return { ...lot, total_spaces, available_spaces: available, status };
  });
  return { data, meta: metaFromEntries(entries) };
}
