/** 停車場：附近路外停車場 + 即時剩餘車位（僅 TDX 啟用時提供，沒有模擬資料備援）。
 *
 * 停車資訊掛在 TDX 的 /v1/Parking（不是 /v2）底下，回傳是「包一層外殼物件」而不是直接一個陣列。 */
import { cached } from "./cache";
import { tdxEnabled, type Env } from "./env";
import { haversineMeters } from "./geo";
import { asArray, CITIES, tdxGet, zhText, type Json } from "./tdx";

export function statusFromAvailability(
  entry: Json | null | undefined,
): [status: string, total: number | null, available: number | null] {
  if (!entry) return ["無即時資料", null, null];
  const total = entry.TotalSpaces ?? null;
  const available = entry.AvailableSpaces ?? null;
  if (entry.FullStatus === 1) return ["已滿", total, available];
  if (entry.ServiceStatus !== undefined && entry.ServiceStatus !== null && entry.ServiceStatus !== 1) {
    return ["非服務時間", total, available];
  }
  return ["正常", total, available];
}

async function fetchNearbyParkingLotsTdx(env: Env, lat: number, lng: number, radiusM = 800) {
  const lotsById = new Map<
    string,
    { id: string; name: string; address: string; lat: number; lng: number }
  >();
  for (const city of CITIES) {
    const data = await tdxGet(env, `/v1/Parking/OffStreet/CarPark/City/${city}`, {
      $spatialFilter: `nearby(${lat},${lng},${radiusM})`,
    });
    for (const item of asArray((data as Json)?.CarParks)) {
      const name = zhText(item.CarParkName);
      if (!item.CarParkID || !name) continue;
      const position = item.CarParkPosition ?? {};
      lotsById.set(item.CarParkID, {
        id: item.CarParkID,
        name,
        address: item.Address ?? "",
        lat: position.PositionLat ?? lat,
        lng: position.PositionLon ?? lng,
      });
    }
  }
  if (!lotsById.size) return [];

  // 整個城市的即時車位每個使用者都一樣，快取 60 秒共用，節省 TDX 免費額度
  const availabilityById = new Map<string, Json>();
  for (const city of CITIES) {
    const items = await cached(env, `parking:availability:${city}`, 60, async () => {
      const data = await tdxGet(env, `/v1/Parking/OffStreet/ParkingAvailability/City/${city}`);
      return asArray((data as Json)?.ParkingAvailabilities)
        .filter((item) => item.CarParkID)
        .map((item) => ({
          CarParkID: item.CarParkID,
          TotalSpaces: item.TotalSpaces,
          AvailableSpaces: item.AvailableSpaces,
          FullStatus: item.FullStatus,
          ServiceStatus: item.ServiceStatus,
        }));
    });
    for (const item of items) availabilityById.set(item.CarParkID, item);
  }

  return [...lotsById.values()].map((lot) => {
    const [status, total, available] = statusFromAvailability(availabilityById.get(lot.id));
    return { ...lot, total_spaces: total, available_spaces: available, status };
  });
}

/** 附近停車場（依距離排序）；TDX 未啟用時回傳 null。 */
export async function getNearbyParkingLots(env: Env, lat: number, lng: number) {
  if (!tdxEnabled(env)) return null;
  const lots = await fetchNearbyParkingLotsTdx(env, lat, lng);
  return lots
    .map((lot) => ({
      ...lot,
      distance_meters: Math.round(haversineMeters(lat, lng, lot.lat, lot.lng)),
    }))
    .sort((a, b) => a.distance_meters - b.distance_meters)
    .slice(0, 30);
}
