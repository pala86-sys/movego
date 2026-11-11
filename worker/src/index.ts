/** Cloudflare Worker 進入點：/api/* 由這裡處理，其餘請求交給靜態資源（前端 PWA）。
 *
 * 只負責 HTTP 進出（路由、參數驗證、錯誤碼），商業邏輯全在各 service 模組。 */
import { getNearbyBikeStations } from "./bike";
import { getRouteDetail, searchRoutes } from "./bus";
import { tdxEnabled, type Env } from "./env";
import { getLiveboard, loadLines, planRoute, searchStationsIn } from "./metro";
import { getNearbyParkingLots } from "./parking";
import { getNearbyStops, searchStop } from "./stop";
import { TDXError } from "./tdx";

const UNAVAILABLE = "目前無法取得即時資料";

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

/** 必填的數字查詢參數；缺漏或不是數字回 422（與原 FastAPI 行為一致）。 */
function requireNumber(params: URLSearchParams, name: string): number {
  const raw = params.get(name);
  const value = raw === null || raw.trim() === "" ? NaN : Number(raw);
  if (!Number.isFinite(value)) throw new HttpError(422, `參數 ${name} 必須是數字`);
  return value;
}

function optionalNumber(params: URLSearchParams, name: string): number | null {
  return params.get(name) === null ? null : requireNumber(params, name);
}

function requireString(params: URLSearchParams, name: string): string {
  const value = params.get(name);
  if (value === null) throw new HttpError(422, `缺少參數 ${name}`);
  return value;
}

async function route(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    throw new HttpError(405, "Method Not Allowed");
  }
  const p = url.searchParams;
  const path = url.pathname.replace(/\/+$/, "");

  switch (path) {
    case "/api/health":
      return json({ status: "ok", use_tdx: tdxEnabled(env) });

    case "/api/metro/lines":
      return json(await loadLines(env));

    case "/api/metro/stations/search":
      return json(searchStationsIn(await loadLines(env), p.get("keyword") ?? ""));

    case "/api/metro/route": {
      const plan = planRoute(await loadLines(env), requireString(p, "from"), requireString(p, "to"));
      if (!plan) throw new HttpError(404, "找不到路線，請確認起訖站名稱");
      return json(plan);
    }

    case "/api/metro/liveboard": {
      const board = await getLiveboard(env, requireString(p, "station"));
      if (board === null) throw new HttpError(503, UNAVAILABLE);
      return json(board);
    }

    case "/api/bus/search":
      return json(await searchRoutes(env, p.get("keyword") ?? ""));

    case "/api/stop/search":
      return json(await searchStop(env, p.get("keyword") ?? ""));

    case "/api/stop/nearby":
      return json(await getNearbyStops(env, optionalNumber(p, "lat"), optionalNumber(p, "lng")));

    case "/api/parking/nearby": {
      const lots = await getNearbyParkingLots(env, requireNumber(p, "lat"), requireNumber(p, "lng"));
      if (lots === null) throw new HttpError(503, UNAVAILABLE);
      return json(lots);
    }

    case "/api/bike/nearby": {
      const stations = await getNearbyBikeStations(env, requireNumber(p, "lat"), requireNumber(p, "lng"));
      if (stations === null) throw new HttpError(503, UNAVAILABLE);
      return json(stations);
    }
  }

  // /api/bus/{route_id}：route_id 可含 ":"（例如 Taipei:307）
  if (path.startsWith("/api/bus/")) {
    let routeId: string;
    try {
      routeId = decodeURIComponent(path.slice("/api/bus/".length));
    } catch {
      throw new HttpError(404, "找不到此公車路線");
    }
    const detail = await getRouteDetail(env, routeId);
    if (!detail) throw new HttpError(404, "找不到此公車路線");
    return json(detail);
  }

  throw new HttpError(404, "Not Found");
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // 理論上 run_worker_first 只會把 /api/* 送進來；其他路徑保險起見交給靜態資源
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    try {
      return await route(request, env, url);
    } catch (err) {
      if (err instanceof HttpError) return json({ detail: err.message }, err.status);
      if (err instanceof TDXError) {
        console.warn("TDX 呼叫失敗：", err.message);
        return json({ detail: UNAVAILABLE }, 503);
      }
      console.error("未預期的錯誤：", err);
      return json({ detail: "Internal Server Error" }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
