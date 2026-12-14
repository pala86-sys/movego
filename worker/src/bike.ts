/** YouBike：附近站點基本資料 + 即時可借/可還（僅 TDX 啟用時提供，沒有模擬資料備援）。 */
import { cachedEntry, type CacheEntry } from "./cache";
import { tdxEnabled, type Env } from "./env";
import { haversineMeters, roundCoord } from "./geo";
import { metaFromEntries } from "./meta";
import { asArray, CITIES, tdxGet, zhText, type Json } from "./tdx";

// TDX Bike Availability 的 ServiceStatus：0=停止營運, 1=正常, 2=暫停營運
const STATUS_LABELS: Record<number, string> = { 0: "停止營運", 1: "正常", 2: "暫停營運" };

export interface BikeAvailability {
  status: string;
  rent: number | null;
  general: number | null;
  electric: number | null;
  ret: number | null;
}

/** 即時車況 → 狀態字串與數量（純函式）。 */
export function statusFromAvailability(entry: Json | null | undefined): BikeAvailability {
  if (!entry) return { status: "無即時資料", rent: null, general: null, electric: null, ret: null };
  const detail = entry.AvailableRentBikesDetail ?? {};
  return {
    status: STATUS_LABELS[entry.ServiceStatus as number] ?? "正常",
    rent: entry.AvailableRentBikes ?? null,
    general: detail.GeneralBikes ?? null,
    electric: detail.ElectricBikes ?? null,
    ret: entry.AvailableReturnBikes ?? null,
  };
}

async function fetchStationsTdx(env: Env, lat: number, lng: number, radiusM = 500) {
  const stationsByUid = new Map<
    string,
    { id: string; name: string; address: string; lat: number; lng: number; capacity: number | null }
  >();
  for (const city of CITIES) {
    const data = await tdxGet(env, `/v2/Bike/Station/City/${city}`, {
      $spatialFilter: `nearby(${lat},${lng},${radiusM})`,
      $top: 30,
    });
    for (const item of asArray(data)) {
      const name = zhText(item.StationName);
      if (!item.StationUID || !name) continue;
      const position = item.StationPosition ?? {};
      stationsByUid.set(item.StationUID, {
        id: item.StationUID,
        name,
        address: zhText(item.StationAddress),
        lat: position.PositionLat ?? lat,
        lng: position.PositionLon ?? lng,
        capacity: item.BikesCapacity ?? null,
      });
    }
  }
  return [...stationsByUid.values()];
}

async function fetchNearbyBikeStationsTdx(env: Env, lat: number, lng: number) {
  const [cellLat, cellLng] = [roundCoord(lat), roundCoord(lng)];
  const stationEntry = await cachedEntry(env, `nearby:bike:${cellLat},${cellLng}`, 6 * 60 * 60, () =>
    fetchStationsTdx(env, cellLat, cellLng),
  );
  const entries: CacheEntry<Json[]>[] = [];
  if (!stationEntry.value.length) return { stations: [], entries };

  // 整個城市的即時車況很大且每個使用者都一樣，快取 60 秒共用，大幅節省 TDX 免費額度
  const availabilityByUid = new Map<string, Json>();
  for (const city of CITIES) {
    const entry = await cachedEntry(env, `bike:availability:${city}`, 60, async () => {
      const compact: Json[] = [];
      for (const item of asArray(await tdxGet(env, `/v2/Bike/Availability/City/${city}`))) {
        if (!item.StationUID) continue;
        compact.push({
          StationUID: item.StationUID,
          ServiceStatus: item.ServiceStatus,
          AvailableRentBikes: item.AvailableRentBikes,
          AvailableReturnBikes: item.AvailableReturnBikes,
          AvailableRentBikesDetail: item.AvailableRentBikesDetail,
        });
      }
      return compact;
    });
    entries.push(entry);
    for (const item of entry.value) availabilityByUid.set(item.StationUID, item);
  }

  const stations = stationEntry.value.map((station) => ({
    ...station,
    ...statusFromAvailability(availabilityByUid.get(station.id)),
  }));
  return { stations, entries };
}

/** 附近 YouBike 站點（依距離排序）；TDX 未啟用時回傳 null。 */
export async function getNearbyBikeStations(env: Env, lat: number, lng: number) {
  if (!tdxEnabled(env)) return null;
  const { stations, entries } = await fetchNearbyBikeStationsTdx(env, lat, lng);
  const data = stations
    .map((s) => ({
      id: s.id,
      name: s.name,
      address: s.address,
      lat: s.lat,
      lng: s.lng,
      capacity: s.capacity,
      available_rent: s.rent,
      available_rent_general: s.general,
      available_rent_electric: s.electric,
      available_return: s.ret,
      status: s.status,
      distance_meters: Math.round(haversineMeters(lat, lng, s.lat, s.lng)),
    }))
    .sort((a, b) => a.distance_meters - b.distance_meters)
    .slice(0, 30);
  return { data, meta: metaFromEntries(entries) };
}
