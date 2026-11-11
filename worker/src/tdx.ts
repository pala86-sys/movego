/** TDX（運輸資料流通服務）API 用戶端：OAuth2 認證＋通用 GET。
 * 金鑰只存在 Worker 的 secret 裡，前端永遠不會接觸。 */
import { cached } from "./cache";
import type { Env } from "./env";

const AUTH_URL = "https://tdx.transportdata.tw/auth/realms/TDXConnect/protocol/openid-connect/token";
const API_BASE = "https://tdx.transportdata.tw/api/basic";

/** 台北市 + 新北市：大台北生活圈的公車、停車場、YouBike 都要合併這兩個 City 一起查 */
export const CITIES = ["Taipei", "NewTaipei"] as const;

export class TDXError extends Error {}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = Record<string, any>;

/** TDX 的多語欄位取繁中值；欄位缺漏或大小寫不一致時回空字串。 */
export function zhText(field: Json | null | undefined): string {
  if (!field) return "";
  return field.Zh_tw || field.Zh_TW || "";
}

async function getAccessToken(env: Env): Promise<string> {
  if (!env.TDX_CLIENT_ID || !env.TDX_CLIENT_SECRET) {
    throw new TDXError("尚未設定 TDX_CLIENT_ID / TDX_CLIENT_SECRET");
  }
  // token 效期通常 24 小時；快取 1 小時，所有 isolate 共用同一顆，避免重複換發
  return cached(env, "tdx:token", 3600, async () => {
    let response: Response;
    try {
      response = await fetch(AUTH_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "client_credentials",
          client_id: env.TDX_CLIENT_ID!,
          client_secret: env.TDX_CLIENT_SECRET!,
        }),
      });
    } catch (err) {
      throw new TDXError(`TDX 認證失敗：${err}`);
    }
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
  const token = await getAccessToken(env);
  const url = new URL(`${API_BASE}${path}`);
  url.searchParams.set("$format", "JSON");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  let response: Response;
  try {
    response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  } catch (err) {
    throw new TDXError(`TDX API 呼叫失敗：${path} (${err})`);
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
