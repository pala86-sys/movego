/** 公車：路線／站牌讀 D1（沒有資料時退回內建 5 條示範路線），到站狀態在 TDX 啟用時即時查詢。 */
import { cachedEntry, type CacheEntry } from "./cache";
import busRoutesMock from "./data/bus_routes.json";
import { tdxEnabled, type Env } from "./env";
import { demoMeta, metaFromEntries, unavailableMeta, type Meta } from "./meta";
import type { NearbyItem } from "./metro";
import { mockArrivalStatus } from "./mock";
import {
  ageSeconds,
  EXPIRED,
  MAX_SOURCE_AGE_SECONDS,
  NO_DATA,
  SERVICE_STATUS,
  sourceTime,
} from "./status";
import { asArray, CITIES, tdxGet, TDXError, zhText, type Json } from "./tdx";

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

export function statusFromEta(entry: Json | null | undefined, elapsedSeconds = 0): string {
  if (!entry) return NO_DATA;
  const stopStatus: number = entry.StopStatus ?? 0;
  if (stopStatus !== 0) return SERVICE_STATUS[stopStatus] ?? NO_DATA;
  const estimate = entry.EstimateTime;
  if (estimate === undefined || estimate === null) return NO_DATA;
  if (elapsedSeconds > MAX_SOURCE_AGE_SECONDS) return EXPIRED;
  const remaining = estimate - elapsedSeconds;
  if (remaining <= 30) return "進站中";
  return `約 ${Math.max(Math.round(remaining / 60), 1)} 分鐘`;
}

/** 同一站可能有多筆（多班車、子路線）：取最快到的那筆；沒有預估時間的排後面。 */
export function pickSoonest(entries: Json[]): Json | undefined {
  const rank = (e: Json): number =>
    (e.StopStatus ?? 0) === 0 && typeof e.EstimateTime === "number" ? e.EstimateTime : Infinity;
  let best: Json | undefined;
  for (const entry of entries) if (!best || rank(entry) < rank(best)) best = entry;
  return best;
}

export interface StopEta {
  byUid: Record<string, Json[]>;
  fetchedAt: number;
}

function groupByStopUid(entries: Json[]): Record<string, Json[]> {
  const result: Record<string, Json[]> = {};
  for (const entry of entries) {
    if (entry.StopUID) (result[entry.StopUID] ??= []).push(entry);
  }
  return result;
}

/** 某站在某方向的到站狀態文字。 */
export function etaStatus(eta: StopEta, stopUid: string, directionCode: number): string {
  const all = eta.byUid[stopUid] ?? [];
  const sameDirection = all.filter((e) => e.Direction === directionCode);
  const entry = pickSoonest(sameDirection.length ? sameDirection : all);
  return statusFromEta(entry, entry ? ageSeconds(entry, eta.fetchedAt) : 0);
}

function fetchRouteEta(env: Env, city: string, routeName: string) {
  // 免費額度很緊，優先保護額度而非到站時間的絕對新鮮度
  return cachedEntry(env, `bus:eta:${city}:${routeName}`, 60, async () => {
    const data = await tdxGet(
      env,
      `/v2/Bus/EstimatedTimeOfArrival/City/${city}/${encodeURIComponent(routeName)}`,
    );
    return asArray(data);
  });
}

function fetchStopEtaByCity(env: Env, city: string, stopName: string) {
  return cachedEntry(env, `bus:stop-eta:${city}:${stopName}`, 60, async () => {
    const data = await tdxGet(env, `/v2/Bus/EstimatedTimeOfArrival/City/${city}`, {
      $filter: `StopName/Zh_tw eq '${stopName.replace(/'/g, "''")}'`,
    });
    return asArray(data);
  });
}

/** 指定站名在各城市的到站資料；單一城市失敗不影響另一個。 */
export async function getStopEta(env: Env, cities: string[], stopName: string) {
  const entries: CacheEntry<Json[]>[] = [];
  for (const city of cities) {
    try {
      entries.push(await fetchStopEtaByCity(env, city, stopName));
    } catch (err) {
      if (!(err instanceof TDXError)) throw err;
      console.warn("站牌到站查詢失敗：", err.message);
    }
  }
  if (!entries.length) return { eta: null, meta: unavailableMeta() };
  const eta: StopEta = {
    byUid: groupByStopUid(entries.flatMap((e) => e.value)),
    fetchedAt: Math.min(...entries.map((e) => e.fetchedAt)),
  };
  return { eta, meta: metaFromEntries(entries) };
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

/** TDX 已啟用但沒有真實路線資料可用；正式環境不得退回示範路線。 */
export class BusDataNotReady extends Error {}

let d1Checked: { at: number; usable: boolean } | null = null;

/** TDX 啟用時只用 D1 的真實資料；未啟用（開發／展示）時 D1 沒資料就用內建示範路線。 */
export async function getBusStore(env: Env): Promise<BusStore> {
  if (env.DB) {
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
    if (d1Checked.usable) return d1Store(env.DB);
  }
  if (tdxEnabled(env)) throw new BusDataNotReady();
  return memoryStore;
}

/** 測試用 */
export function resetBusStoreCheck(): void {
  d1Checked = null;
}

// ---------------------------------------------------------------- 對外服務

const MAX_SEARCH_RESULTS = 100;

export async function searchRoutes(env: Env, keyword: string) {
  if (!keyword.trim()) return [];
  return (await (await getBusStore(env)).summaries(keyword)).slice(0, MAX_SEARCH_RESULTS);
}

export async function getRouteDetail(env: Env, routeId: string) {
  const route = await (await getBusStore(env)).getRoute(routeId);
  if (!route || !route.outbound || !route.inbound) return null;

  const live = tdxEnabled(env);
  let eta: StopEta | null = null;
  let meta: Meta = live ? unavailableMeta() : demoMeta();
  if (live && route.city) {
    try {
      const entry = await fetchRouteEta(env, route.city, route.name);
      const times = entry.value.map(sourceTime).filter((t): t is number => t !== null);
      eta = { byUid: groupByStopUid(entry.value), fetchedAt: entry.fetchedAt };
      meta = {
        ...metaFromEntries([entry]),
        sourceUpdatedAt: times.length ? Math.max(...times) : undefined,
      };
    } catch (err) {
      // 到站查詢失敗時仍回傳靜態站牌清單
      if (!(err instanceof TDXError)) throw err;
      console.warn("到站查詢失敗：", err.message);
    }
  }

  const statusOf = (raw: RawDirection, stop: RawStop, directionCode: number) => {
    if (!live) return mockArrivalStatus(route.id, raw.direction, stop.name);
    return eta ? etaStatus(eta, stop.stop_uid, directionCode) : NO_DATA;
  };
  const build = (raw: RawDirection, directionCode: number) => ({
    direction: raw.direction,
    from_: raw.from,
    to: raw.to,
    stops: raw.stops.map((stop) => ({
      stop_name: stop.name,
      status: statusOf(raw, stop, directionCode),
      is_mock: !live,
    })),
  });

  return {
    data: {
      id: route.id,
      name: route.name,
      operator: route.operator,
      outbound: build(route.outbound, 0),
      inbound: build(route.inbound, 1),
    },
    meta,
  };
}
