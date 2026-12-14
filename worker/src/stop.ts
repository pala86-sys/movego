/** 站牌搜尋、單一站牌到站與附近站牌。 */
import { cachedEntry } from "./cache";
import { etaStatus, fetchNearbyStopsTdx, getBusStore, getStopEta, type RawRoute } from "./bus";
import nearbyMock from "./data/nearby_stops.json";
import { tdxEnabled, type Env } from "./env";
import { haversineMeters, roundCoord } from "./geo";
import { demoMeta, metaFromEntries } from "./meta";
import { fetchNearbyStationsTdx, type NearbyItem } from "./metro";
import { mockArrivalStatus } from "./mock";
import { NO_DATA } from "./status";

// 找不到定位權限時，預設以台北車站為中心搜尋附近站牌
const DEFAULT_CENTER: [number, number] = [25.0478, 121.517];
const MAX_STOP_NAMES = 50;

/** 「台／臺」視為同字（TDX 站名用「臺」，使用者多半輸入「台」）。 */
const unifyTai = (text: string) => text.replace(/臺/g, "台");

async function findRoutes(env: Env, keyword: string): Promise<RawRoute[]> {
  // D1 以 LIKE 預先篩選，所以兩種寫法都要查
  const store = await getBusStore(env);
  const variants = new Set([keyword, keyword.replace(/台/g, "臺"), keyword.replace(/臺/g, "台")]);
  const byId = new Map<string, RawRoute>();
  for (const variant of variants) {
    for (const route of await store.routesWithStop(variant)) byId.set(route.id, route);
  }
  return [...byId.values()];
}

function routesAtStop(routes: RawRoute[], stopName: string) {
  return routes.flatMap((route) =>
    [route.outbound, route.inbound].flatMap((direction, code) => {
      const stop = direction?.stops.find((s) => s.name === stopName);
      if (!direction || !stop) return [];
      return [{ route, direction: direction.direction, code, stopUid: stop.stop_uid }];
    }),
  );
}

function toItem(env: Env, at: ReturnType<typeof routesAtStop>[number], stopName: string) {
  const live = tdxEnabled(env);
  return {
    route_id: at.route.id,
    route_name: at.route.name,
    direction: at.direction,
    status: live ? NO_DATA : mockArrivalStatus(at.route.id, at.direction, stopName),
    is_mock: !live,
  };
}

/** 依站牌名稱搜尋。TDX 啟用時不在搜尋結果查到站（避免耗盡額度），到站請用 getStopArrivals。 */
export async function searchStop(env: Env, keyword: string) {
  keyword = keyword.trim();
  if (!keyword) return [];

  const routes = await findRoutes(env, keyword);
  const needle = unifyTai(keyword);

  const matchedNames = new Set<string>();
  for (const route of routes) {
    for (const direction of [route.outbound, route.inbound]) {
      for (const stop of direction?.stops ?? []) {
        if (unifyTai(stop.name).includes(needle)) matchedNames.add(stop.name);
      }
    }
  }

  return [...matchedNames]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, MAX_STOP_NAMES)
    .map((stopName) => ({
      stop_name: stopName,
      routes: routesAtStop(routes, stopName).map((at) => toItem(env, at, stopName)),
    }));
}

/** 單一站牌（站名完全相符）上各路線的到站狀態；查無站牌回傳 null。 */
export async function getStopArrivals(env: Env, stopName: string) {
  const routes = await findRoutes(env, stopName);
  const at = routesAtStop(routes, stopName);
  if (!at.length) return null;

  const items = at.map((a) => toItem(env, a, stopName));
  const data = { stop_name: stopName, routes: items };
  if (!tdxEnabled(env)) return { data, meta: demoMeta() };

  const cities = [...new Set(at.map((a) => a.route.city).filter(Boolean))];
  const { eta, meta } = await getStopEta(env, cities, stopName);
  if (eta) {
    at.forEach((a, i) => {
      items[i].status = etaStatus(eta, a.stopUid, a.code);
    });
  }
  return { data, meta };
}

/** 依座標回傳附近站牌；TDX 啟用時為真實資料並依距離排序，否則回傳固定模擬清單。 */
export async function getNearbyStops(env: Env, lat: number | null, lng: number | null) {
  if (!tdxEnabled(env)) {
    const data = (nearbyMock as Partial<NearbyItem>[]).map((s) => ({
      id: s.id,
      name: s.name,
      type: s.type,
      lat: s.lat,
      lng: s.lng,
      lines: s.lines ?? [],
      routes: s.routes ?? [],
      distance_meters: null,
    }));
    return { data, meta: demoMeta() };
  }

  const [centerLat, centerLng] = lat !== null && lng !== null ? [lat, lng] : DEFAULT_CENTER;
  const [cellLat, cellLng] = [roundCoord(centerLat), roundCoord(centerLng)];
  // 站牌位置幾乎不變：同一座標格的使用者共用 6 小時，少打幾次 TDX（免費會員每分鐘 5 次）
  const entry = await cachedEntry(env, `nearby:stop:${cellLat},${cellLng}`, 6 * 60 * 60, async () => {
    const [busStops, metroStations] = await Promise.all([
      fetchNearbyStopsTdx(env, cellLat, cellLng),
      fetchNearbyStationsTdx(env, cellLat, cellLng),
    ]);
    return [...busStops, ...metroStations];
  });

  const data = entry.value
    .map((item) => ({
      ...item,
      distance_meters: Math.round(haversineMeters(centerLat, centerLng, item.lat, item.lng)),
    }))
    .sort((a, b) => a.distance_meters - b.distance_meters)
    .slice(0, 30);
  // 站牌清單是靜態資料，不帶到期時間
  return { data, meta: { ...metaFromEntries([entry]), expiresAt: undefined } };
}
