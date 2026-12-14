/** Cloudflare Worker 進入點：/api/* 由這裡處理，其餘請求交給靜態資源（前端 PWA）。
 *
 * 只負責 HTTP 進出（路由、參數驗證、錯誤碼），商業邏輯全在各 service 模組。 */
import { getNearbyBikeStations } from "./bike";
import { BusDataNotReady, getRouteDetail, searchRoutes } from "./bus";
import { tdxEnabled, type Env } from "./env";
import { demoMeta, metaHeaders, type Meta } from "./meta";
import { getFirstLastTrains, getLiveboard, loadLines, planRoute, searchStationsIn } from "./metro";
import { getNearbyParkingLots } from "./parking";
import {
  getStations,
  getTimetable,
  getTrain,
  getTraBoard,
  hasStation,
  isQueryableDate,
  MAX_DAYS_AHEAD,
  type RailSystem,
} from "./rail";
import { getNearbyStops, getStopArrivals, searchStop } from "./stop";
import { TDXError } from "./tdx";

const UNAVAILABLE = "目前無法取得即時資料";
const MAX_TEXT = 50;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly errorCode: string,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

const invalid = (message: string) => new HttpError(422, message, "INVALID_PARAM");
const notFound = (message: string) => new HttpError(404, message, "NOT_FOUND");
const tdxRequired = () => new HttpError(503, UNAVAILABLE, "FEATURE_DISABLED");

function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}

const errorResponse = (err: HttpError) =>
  json(
    { detail: err.message, errorCode: err.errorCode },
    err.status,
    err.retryAfter ? { "Retry-After": String(err.retryAfter) } : {},
  );

const reply = ({ data, meta }: { data: unknown; meta: Meta }) => json(data, 200, metaHeaders(meta));

/** 靜態資料（路線、站名）：只標來源，不會過期。 */
function staticReply(env: Env, data: unknown, source: Meta["source"], estimated = false): Response {
  const meta: Meta = tdxEnabled(env)
    ? { source, freshness: "CACHED", fetchedAt: Date.now() }
    : demoMeta();
  return reply({ data, meta: { ...meta, isEstimated: estimated } });
}

/** 必填的數字查詢參數；缺漏或不是數字回 422。 */
function requireNumber(params: URLSearchParams, name: string): number {
  const raw = params.get(name);
  const value = raw === null || raw.trim() === "" ? NaN : Number(raw);
  if (!Number.isFinite(value)) throw invalid(`參數 ${name} 必須是數字`);
  return value;
}

/** 座標限制在台灣（含離島）範圍，範圍外不打上游。 */
function requireCoords(params: URLSearchParams): [number, number] {
  const lat = requireNumber(params, "lat");
  const lng = requireNumber(params, "lng");
  if (lat < 21.5 || lat > 26.5 || lng < 118 || lng > 122.5) {
    throw new HttpError(422, "目前僅支援台灣地區的位置", "OUT_OF_SERVICE_AREA");
  }
  return [lat, lng];
}

function text(params: URLSearchParams, name: string): string {
  const value = (params.get(name) ?? "").trim();
  if (value.length > MAX_TEXT) throw invalid(`參數 ${name} 過長`);
  return value;
}

function requireText(params: URLSearchParams, name: string): string {
  const value = text(params, name);
  if (!value) throw invalid(`缺少參數 ${name}`);
  return value;
}

/** 鐵路需要 TDX；可用環境變數 RAIL_ENABLED="false" 關閉以節省額度。 */
function requireRail(env: Env) {
  if (!tdxEnabled(env) || env.RAIL_ENABLED === "false") {
    throw new HttpError(503, "此功能需要 TDX 資料，目前未啟用", "FEATURE_DISABLED");
  }
}

function requireDate(params: URLSearchParams): string {
  const date = requireText(params, "date");
  if (!isQueryableDate(date)) throw invalid(`日期需在今天起 ${MAX_DAYS_AHEAD} 天內`);
  return date;
}

async function requireStation(env: Env, system: RailSystem, params: URLSearchParams, name: string) {
  const id = requireText(params, name);
  if (!/^\d{4}$/.test(id) || !(await hasStation(env, system, id))) throw notFound("查無此車站");
  return id;
}

async function rail(env: Env, system: RailSystem, action: string, p: URLSearchParams) {
  requireRail(env);
  if (action === "stations") return reply(await getStations(env, system));
  if (action === "timetable") {
    const date = requireDate(p);
    const from = await requireStation(env, system, p, "from");
    const to = await requireStation(env, system, p, "to");
    if (from === to) throw invalid("起訖站不可相同");
    return reply(await getTimetable(env, system, from, to, date));
  }
  if (action === "train") {
    const no = requireText(p, "no");
    if (!/^\d{1,5}$/.test(no)) throw invalid("車次格式不正確");
    const result = await getTrain(env, system, no, requireDate(p));
    if (!result) throw notFound("查無此車次");
    return reply(result);
  }
  if (action === "board" && system === "tra") {
    return reply(await getTraBoard(env, await requireStation(env, system, p, "station")));
  }
  throw notFound("Not Found");
}

async function route(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    throw new HttpError(405, "Method Not Allowed", "METHOD_NOT_ALLOWED");
  }
  const p = url.searchParams;
  const path = url.pathname.replace(/\/+$/, "");

  switch (path) {
    case "/api/health":
      return json({ status: "ok", use_tdx: tdxEnabled(env) });

    case "/api/metro/lines":
      return staticReply(env, await loadLines(env), "TDX");

    case "/api/metro/stations/search": {
      const keyword = text(p, "keyword");
      return staticReply(env, searchStationsIn(await loadLines(env), keyword), "TDX");
    }

    case "/api/metro/route": {
      const from = requireText(p, "from");
      const to = requireText(p, "to");
      const plan = planRoute(await loadLines(env), from, to);
      if (!plan) throw notFound("找不到路線，請確認起訖站名稱");
      return staticReply(env, plan, "TDX", true);
    }

    case "/api/metro/liveboard": {
      const station = requireText(p, "station");
      if (!tdxEnabled(env)) throw tdxRequired();
      // 只接受存在的站名，避免任意字串耗用 TDX 與 KV 額度
      const lines = await loadLines(env);
      if (!lines.some((l) => l.stations.some((s) => s.name === station))) {
        throw notFound("查無此捷運站");
      }
      return reply((await getLiveboard(env, station))!);
    }

    case "/api/metro/first-last": {
      const station = requireText(p, "station");
      if (!tdxEnabled(env)) throw tdxRequired();
      const lines = await loadLines(env);
      if (!lines.some((l) => l.stations.some((s) => s.name === station))) {
        throw notFound("查無此捷運站");
      }
      return reply((await getFirstLastTrains(env, station))!);
    }

    case "/api/bus/search":
      return staticReply(env, await searchRoutes(env, text(p, "keyword")), "D1");

    case "/api/stop/search":
      return staticReply(env, await searchStop(env, text(p, "keyword")), "D1");

    case "/api/stop/arrivals": {
      const result = await getStopArrivals(env, requireText(p, "name"));
      if (!result) throw notFound("找不到這個站牌");
      return reply(result);
    }

    case "/api/stop/nearby": {
      const hasCoords = p.has("lat") || p.has("lng");
      const [lat, lng] = hasCoords ? requireCoords(p) : [null, null];
      return reply(await getNearbyStops(env, lat, lng));
    }

    case "/api/parking/nearby": {
      const result = await getNearbyParkingLots(env, ...requireCoords(p));
      if (result === null) throw tdxRequired();
      return reply(result);
    }

    case "/api/bike/nearby": {
      const result = await getNearbyBikeStations(env, ...requireCoords(p));
      if (result === null) throw tdxRequired();
      return reply(result);
    }
  }

  const railMatch = /^\/api\/rail\/(tra|thsr)\/(stations|timetable|train|board)$/.exec(path);
  if (railMatch) return rail(env, railMatch[1] as RailSystem, railMatch[2], p);

  // /api/bus/{route_id}：route_id 可含 ":"（例如 Taipei:307）
  if (path.startsWith("/api/bus/")) {
    let routeId: string;
    try {
      routeId = decodeURIComponent(path.slice("/api/bus/".length));
    } catch {
      throw notFound("找不到此公車路線");
    }
    if (routeId.length > MAX_TEXT) throw invalid("路線代碼過長");
    const detail = await getRouteDetail(env, routeId);
    if (!detail) throw notFound("找不到此公車路線");
    return reply(detail);
  }

  throw notFound("Not Found");
}

/** 紀錄用的端點名稱：不含路線代碼等參數。 */
function routeName(path: string): string {
  if (path.startsWith("/api/bus/") && path !== "/api/bus/search") return "/api/bus/:id";
  return path;
}

async function rateLimited(request: Request, env: Env): Promise<boolean> {
  if (!env.API_LIMITER) return false;
  try {
    const key = request.headers.get("CF-Connecting-IP") ?? "unknown";
    return !(await env.API_LIMITER.limit({ key })).success;
  } catch {
    // 限流服務故障時照常服務
    return false;
  }
}

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {

    if (await rateLimited(request, env)) {
      return errorResponse(new HttpError(429, "查詢太頻繁，請稍後再試", "RATE_LIMITED", 60));
    }

    try {
      return await route(request, env, url);
    } catch (err) {
      if (err instanceof HttpError) return errorResponse(err);
      if (err instanceof BusDataNotReady) {
        return errorResponse(new HttpError(503, "公車路線資料尚未就緒", "DATA_NOT_READY"));
      }
      if (err instanceof TDXError) {
        console.warn("TDX 呼叫失敗：", err.message);
        return errorResponse(
          err.retryAfter
            ? new HttpError(503, "即時資料查詢繁忙，請稍後再試", "UPSTREAM_RATE_LIMITED", err.retryAfter)
            : new HttpError(503, UNAVAILABLE, "UPSTREAM_UNAVAILABLE"),
        );
      }
      console.error("未預期的錯誤：", err);
      return errorResponse(new HttpError(500, "Internal Server Error", "INTERNAL"));
    }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // 理論上 run_worker_first 只會把 /api/* 送進來；其他路徑保險起見交給靜態資源
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    const started = Date.now();
    const response = await handleApi(request, env, url);
    // 簡易監控：次數、錯誤率、回應時間、快取命中（cache=CACHED）。不記參數、座標與 IP
    console.log(
      JSON.stringify({
        evt: "api",
        route: response.status === 404 ? "not-found" : routeName(url.pathname),
        status: response.status,
        ms: Date.now() - started,
        cache: response.headers.get("X-Data-Freshness") ?? undefined,
      }),
    );
    return response;
  },
} satisfies ExportedHandler<Env>;
