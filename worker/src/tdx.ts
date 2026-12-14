/** TDX（運輸資料流通服務）API 用戶端：OAuth2 認證＋通用 GET。
 * 金鑰只存在 Worker 的 secret 裡，前端永遠不會接觸。 */
import { cached, dropCached } from "./cache";
import type { Env } from "./env";

const AUTH_URL = "https://tdx.transportdata.tw/auth/realms/TDXConnect/protocol/openid-connect/token";
const API_BASE = "https://tdx.transportdata.tw/api/basic";
const TIMEOUT_MS = 8000;
const DEFAULT_COOLDOWN_SECONDS = 30;
const MAX_COOLDOWN_SECONDS = 300;

/** 台北市 + 新北市：大台北生活圈的公車、停車場、YouBike 都要合併這兩個 City 一起查 */
export const CITIES = ["Taipei", "NewTaipei"] as const;

export class TDXError extends Error {
  constructor(
    message: string,
    /** 有值代表被 TDX 限流，值為建議等待秒數 */
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = Record<string, any>;

/** TDX 的多語欄位取繁中值；欄位缺漏或大小寫不一致時回空字串。 */
export function zhText(field: Json | null | undefined): string {
  if (!field) return "";
  return field.Zh_tw || field.Zh_TW || "";
}

/** 紀錄用：去掉站碼、車次、日期與路線名稱，避免留下使用者查了什麼。 */
export function logPath(url: string | URL): string {
  return new URL(String(url)).pathname
    .replace(/^\/api\/basic/, "")
    .replace(/(\/City\/[A-Za-z]+)\/.+$/, "$1/:route")
    .replace(/\/\d[\d-]*(?=\/|$)/g, "/:n");
}

// 限流冷卻（每個 isolate 各自記錄）：期間內直接失敗，不再打上游
let cooldownUntil = 0;

/** 測試用 */
export function resetCooldown(): void {
  cooldownUntil = 0;
}

async function send(url: string | URL, init: RequestInit, label: string): Promise<Response> {
  const waitMs = cooldownUntil - Date.now();
  if (waitMs > 0) throw new TDXError(`TDX 限流冷卻中：${label}`, Math.ceil(waitMs / 1000));
  let response: Response;
  const started = Date.now();
  const log = (status: number) =>
    console.log(
      JSON.stringify({ evt: "tdx", api: logPath(url), status, ms: Date.now() - started }),
    );
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    log(response.status);
  } catch (err) {
    log(0);
    throw new TDXError(`${label} 呼叫失敗：${err}`);
  }
  if (response.status === 429) {
    const header = Number(response.headers.get("Retry-After"));
    const seconds = Math.min(header > 0 ? header : DEFAULT_COOLDOWN_SECONDS, MAX_COOLDOWN_SECONDS);
    cooldownUntil = Date.now() + seconds * 1000;
    console.warn(`TDX 限流（429），冷卻 ${seconds} 秒：${label}`);
    throw new TDXError(`TDX 限流：${label}`, seconds);
  }
  return response;
}

async function getAccessToken(env: Env): Promise<string> {
  if (!env.TDX_CLIENT_ID || !env.TDX_CLIENT_SECRET) {
    throw new TDXError("尚未設定 TDX_CLIENT_ID / TDX_CLIENT_SECRET");
  }
  // token 效期通常 24 小時；快取 1 小時，所有 isolate 共用同一顆，避免重複換發
  return cached(env, "tdx:token", 3600, async () => {
    const response = await send(
      AUTH_URL,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "client_credentials",
          client_id: env.TDX_CLIENT_ID!,
          client_secret: env.TDX_CLIENT_SECRET!,
        }),
      },
      "TDX 認證",
    );
    if (!response.ok) throw new TDXError(`TDX 認證失敗：HTTP ${response.status}`);
    const payload = (await response.json()) as Json;
    if (!payload.access_token) throw new TDXError("TDX 認證回應缺少 access_token");
    return payload.access_token as string;
  });
}

/** 呼叫 TDX Basic API，例如 path='/v2/Bus/Route/City/Taipei'，回傳已解析的 JSON。 */
export async function tdxGet(
  env: Env,
  path: string,
  params: Record<string, string | number> = {},
): Promise<unknown> {
  const url = new URL(`${API_BASE}${path}`);
  url.searchParams.set("$format", "JSON");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  const call = async () => {
    const token = await getAccessToken(env);
    return send(url, { headers: { Authorization: `Bearer ${token}` } }, `TDX API ${path}`);
  };
  let response = await call();
  if (response.status === 401) {
    // token 被提前撤銷：丟掉快取換一顆，只重試一次
    await dropCached(env, "tdx:token");
    response = await call();
  }
  if (!response.ok) throw new TDXError(`TDX API 呼叫失敗：${path} (HTTP ${response.status})`);
  try {
    return await response.json();
  } catch (err) {
    throw new TDXError(`TDX API 回應無法解析：${path} (${err})`);
  }
}

export function asArray(data: unknown): Json[] {
  return Array.isArray(data) ? (data as Json[]) : [];
}
