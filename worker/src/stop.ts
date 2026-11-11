/** 站牌搜尋與附近站牌。 */
import { fetchNearbyStopsTdx, getBusStore } from "./bus";
import nearbyMock from "./data/nearby_stops.json";
import { tdxEnabled, type Env } from "./env";
import { haversineMeters } from "./geo";
import { fetchNearbyStationsTdx, type NearbyItem } from "./metro";
import { mockArrivalStatus } from "./mock";

// 找不到定位權限時，預設以台北車站為中心搜尋附近站牌
const DEFAULT_CENTER: [number, number] = [25.0478, 121.517];

/** 「台／臺」視為同字（TDX 站名用「臺」，使用者多半輸入「台」）。 */
const unifyTai = (text: string) => text.replace(/臺/g, "台");

/** 依站牌名稱搜尋，回傳該站牌上所有經過的公車路線與（模擬）到站狀態。 */
export async function searchStop(env: Env, keyword: string) {
  keyword = keyword.trim();
  if (!keyword) return [];

  // D1 以 LIKE 預先篩選，所以兩種寫法都要查；之後在記憶體內用統一字形精確比對
  const store = await getBusStore(env);
  const variants = new Set([keyword, keyword.replace(/台/g, "臺"), keyword.replace(/臺/g, "台")]);
  const byId = new Map<string, Awaited<ReturnType<typeof store.routesWithStop>>[number]>();
  for (const variant of variants) {
    for (const route of await store.routesWithStop(variant)) byId.set(route.id, route);
  }
  const routes = [...byId.values()];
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
    .map((stopName) => {
      const atStop: { route_id: string; route_name: string; direction: string; status: string }[] = [];
      for (const route of routes) {
        for (const direction of [route.outbound, route.inbound]) {
          if (direction?.stops.some((s) => s.name === stopName)) {
            atStop.push({
              route_id: route.id,
              route_name: route.name,
              direction: direction.direction,
              status: mockArrivalStatus(route.id, direction.direction, stopName),
            });
          }
        }
      }
      return { stop_name: stopName, routes: atStop };
    });
}

/** 依座標回傳附近站牌；TDX 啟用時為真實資料並依距離排序，否則回傳固定模擬清單。 */
export async function getNearbyStops(env: Env, lat: number | null, lng: number | null) {
  if (!tdxEnabled(env)) {
    return (nearbyMock as Partial<NearbyItem>[]).map((s) => ({
      id: s.id,
      name: s.name,
      type: s.type,
      lat: s.lat,
      lng: s.lng,
      lines: s.lines ?? [],
      routes: s.routes ?? [],
      distance_meters: null,
    }));
  }

  const [centerLat, centerLng] = lat !== null && lng !== null ? [lat, lng] : DEFAULT_CENTER;
  const [busStops, metroStations] = await Promise.all([
    fetchNearbyStopsTdx(env, centerLat, centerLng),
    fetchNearbyStationsTdx(env, centerLat, centerLng),
  ]);

  return [...busStops, ...metroStations]
    .map((item) => ({
      ...item,
      distance_meters: Math.round(haversineMeters(centerLat, centerLng, item.lat, item.lng)),
    }))
    .sort((a, b) => a.distance_meters - b.distance_meters)
    .slice(0, 30);
}
