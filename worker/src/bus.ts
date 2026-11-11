/** 公車：路線／站牌讀 D1（沒有資料時退回內建 5 條示範路線），到站狀態在 TDX 啟用時即時查詢。 */
import { cached } from "./cache";
import busRoutesMock from "./data/bus_routes.json";
import { tdxEnabled, type Env } from "./env";
import type { NearbyItem } from "./metro";
import { mockArrivalStatus } from "./mock";
import { asArray, CITIES, tdxGet, zhText, type Json } from "./tdx";

export interface RawStop {
  name: string;
  stop_uid: string;
}
export interface RawDirection {
  direction: string;
  from: string;
  to: string;
  stops: RawStop[];
}
export interface RawRoute {
  id: string;
  name: string;
  operator: string;
  city: string;
  outbound: RawDirection | null;
  inbound: RawDirection | null;
}

// ---------------------------------------------------------------- TDX 轉換（純函式）

export function makeRouteId(city: string, routeName: string): string {
  return `${city}:${routeName}`;
}

export function parseRouteId(routeId: string): [string, string] {
  const idx = routeId.indexOf(":");
  if (idx >= 0) {
    const city = routeId.slice(0, idx);
    if ((CITIES as readonly string[]).includes(city)) return [city, routeId.slice(idx + 1)];
  }
  // 未帶城市前綴時，預設先嘗試台北市
  return [CITIES[0], routeId];
}

export function statusFromEta(entry: Json | null | undefined): string {
  if (!entry) return "尚未發車";
  if ((entry.StopStatus ?? 0) === 1) return "尚未發車";
  const estimate = entry.EstimateTime;
  if (estimate === undefined || estimate === null) return "尚未發車";
  if (estimate <= 30) return "進站中";
  return `約 ${Math.max(Math.round(estimate / 60), 1)} 分鐘`;
}

async function fetchEtaByStopUid(
  env: Env,
  city: string,
  routeName: string,
): Promise<Record<string, Json>> {
  // 免費額度很緊，優先保護額度而非到站時間的絕對新鮮度
  return cached(env, `bus:eta:${city}:${routeName}`, 60, async () => {
    const data = await tdxGet(
      env,
      `/v2/Bus/EstimatedTimeOfArrival/City/${city}/${encodeURIComponent(routeName)}`,
    );
    const result: Record<string, Json> = {};
    for (const entry of asArray(data)) {
      if (entry.StopUID) result[entry.StopUID] = entry;
    }
    return result;
  });
}

/** 指定座標附近的真實公車站牌；同站名合併成一筆。 */
export async function fetchNearbyStopsTdx(
  env: Env,
  lat: number,
  lng: number,
  radiusM = 500,
): Promise<NearbyItem[]> {
  const byName = new Map<string, NearbyItem>();
  for (const city of CITIES) {
    const data = await tdxGet(env, `/v2/Bus/Stop/City/${city}`, {
      $spatialFilter: `nearby(${lat},${lng},${radiusM})`,
      $top: 30,
    });
    for (const item of asArray(data)) {
      const name = zhText(item.StopName);
      if (!item.StopUID || !name) continue;
      const position = item.StopPosition ?? {};
      if (!byName.has(name)) {
        byName.set(name, {
          id: item.StopUID,
          name,
          type: "bus",
          lat: position.PositionLat ?? lat,
          lng: position.PositionLon ?? lng,
          lines: [],
          routes: [],
        });
      }
    }
  }
  return [...byName.values()];
}

// ---------------------------------------------------------------- 資料來源

export interface RouteSummary {
  id: string;
  name: string;
  operator: string;
  from_: string;
  to: string;
}

/** 路線資料來源：D1（TDX 同步結果）或內建示範資料。 */
export interface BusStore {
  /** 有去程的路線摘要，可依路線名稱關鍵字過濾 */
  summaries(keyword: string): Promise<RouteSummary[]>;
  getRoute(routeId: string): Promise<RawRoute | null>;
  /** 站名包含 keyword 的路線（可能多撈，呼叫端會再精確過濾） */
  routesWithStop(keyword: string): Promise<RawRoute[]>;
}

function mockRoutes(): RawRoute[] {
  const toDirection = (
    label: string,
    d: { from: string; to: string; stops: string[] },
  ): RawDirection => ({
    direction: label,
    from: d.from,
    to: d.to,
    stops: d.stops.map((name) => ({ name, stop_uid: "" })),
  });
  return (busRoutesMock as Json[]).map((r) => ({
    id: r.id,
    name: r.name,
    operator: r.operator,
    city: "",
    outbound: toDirection("去程", r.outbound),
    inbound: toDirection("返程", r.inbound),
  }));
}

let mockCache: RawRoute[] | null = null;
const memoryStore: BusStore = {
  async summaries(keyword) {
    mockCache ??= mockRoutes();
    const kw = keyword.trim().toLowerCase();
    return mockCache
      .filter((r) => r.outbound && (!kw || r.name.toLowerCase().includes(kw)))
      .map((r) => ({
        id: r.id,
        name: r.name,
        operator: r.operator,
        from_: r.outbound!.from,
        to: r.outbound!.to,
      }));
  },
  async getRoute(routeId) {
    mockCache ??= mockRoutes();
    return mockCache.find((r) => r.id.toLowerCase() === routeId.toLowerCase()) ?? null;
  },
  async routesWithStop() {
    mockCache ??= mockRoutes();
    return mockCache;
  },
};

interface D1Row {
  id: string;
  name: string;
  operator: string;
  city: string;
  out_from: string;
  out_to: string;
  in_from: string;
  in_to: string;
  out_stops: string;
  in_stops: string;
}

function rowToRoute(row: D1Row): RawRoute {
  const parse = (label: string, from: string, to: string, json: string): RawDirection | null => {
    const stops = (JSON.parse(json) as [string, string][]).map(([name, stop_uid]) => ({
      name,
      stop_uid,
    }));
    return stops.length ? { direction: label, from, to, stops } : null;
  };
  return {
    id: row.id,
    name: row.name,
    operator: row.operator,
    city: row.city,
    outbound: parse("去程", row.out_from, row.out_to, row.out_stops),
    inbound: parse("返程", row.in_from, row.in_to, row.in_stops),
  };
}

const LIKE_ESCAPE = "ESCAPE '\\'";
const likeContains = (s: string) => `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

function d1Store(db: D1Database): BusStore {
  const summaryCols = "id,name,operator,out_from,out_to";
  type SummaryRow = Pick<D1Row, "id" | "name" | "operator" | "out_from" | "out_to">;
  return {
    async summaries(keyword) {
      const kw = keyword.trim();
      const stmt = kw
        ? db
            .prepare(
              `SELECT ${summaryCols} FROM bus_routes WHERE out_stops != '[]' AND name LIKE ?1 ${LIKE_ESCAPE} ORDER BY rowid`,
            )
            .bind(likeContains(kw))
        : db.prepare(`SELECT ${summaryCols} FROM bus_routes WHERE out_stops != '[]' ORDER BY rowid`);
      const { results } = await stmt.all<SummaryRow>();
      return results.map((r) => ({
        id: r.id,
        name: r.name,
        operator: r.operator,
        from_: r.out_from,
        to: r.out_to,
      }));
    },
    async getRoute(routeId) {
      const row = await db
        .prepare("SELECT * FROM bus_routes WHERE lower(id) = lower(?1)")
        .bind(routeId)
        .first<D1Row>();
      return row ? rowToRoute(row) : null;
    },
    async routesWithStop(keyword) {
      const { results } = await db
        .prepare(
          `SELECT * FROM bus_routes WHERE out_stops LIKE ?1 ${LIKE_ESCAPE} OR in_stops LIKE ?1 ${LIKE_ESCAPE} ORDER BY rowid`,
        )
        .bind(likeContains(keyword))
        .all<D1Row>();
      return results.map(rowToRoute);
    },
  };
}

let d1Checked: { at: number; usable: boolean } | null = null;

/** D1 已綁定且有資料時用 D1，否則用內建示範資料（結果在 isolate 內快取 60 秒）。 */
export async function getBusStore(env: Env): Promise<BusStore> {
  if (!env.DB) return memoryStore;
  const now = Date.now();
  if (!d1Checked || now - d1Checked.at > 60_000) {
    let usable = false;
    try {
      const row = await env.DB.prepare("SELECT 1 AS ok FROM bus_routes LIMIT 1").first();
      usable = row !== null;
    } catch {
      usable = false; // 資料表尚未建立
    }
    d1Checked = { at: now, usable };
  }
  return d1Checked.usable ? d1Store(env.DB) : memoryStore;
}

// ---------------------------------------------------------------- 對外服務

export async function searchRoutes(env: Env, keyword: string) {
  return (await getBusStore(env)).summaries(keyword);
}

function buildDirection(raw: RawDirection, routeId: string, etaByUid: Record<string, Json> | null) {
  return {
    direction: raw.direction,
    from_: raw.from,
    to: raw.to,
    stops: raw.stops.map((stop) =>
      etaByUid
        ? { stop_name: stop.name, status: statusFromEta(etaByUid[stop.stop_uid]), is_mock: false }
        : {
            stop_name: stop.name,
            status: mockArrivalStatus(routeId, raw.direction, stop.name),
            is_mock: true,
          },
    ),
  };
}

export async function getRouteDetail(env: Env, routeId: string) {
  const route = await (await getBusStore(env)).getRoute(routeId);
  if (!route || !route.outbound || !route.inbound) return null;

  // 內建示範路線沒有城市資訊（city 為空），無法查 TDX，維持模擬到站狀態
  const etaByUid =
    tdxEnabled(env) && route.city ? await fetchEtaByStopUid(env, route.city, route.name) : null;
  return {
    id: route.id,
    name: route.name,
    operator: route.operator,
    outbound: buildDirection(route.outbound, route.id, etaByUid),
    inbound: buildDirection(route.inbound, route.id, etaByUid),
  };
}
