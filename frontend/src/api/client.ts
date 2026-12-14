/** 統一的後端 API 呼叫層：前端只透過這層與後端溝通，不會接觸任何金鑰或第三方 API。
 *
 * 本機開發時走 Vite proxy（相對路徑 /api）；正式部署時（Cloudflare Worker）API 與前端同網域，維持相對路徑即可；若後端是不同網域的獨立服務，
 * 需在建置時透過 VITE_API_BASE_URL 指定完整後端網址（例如 https://api.example.com/api）。
 */
import { parseMeta, type DataMeta } from "@/utils/freshness";

const BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";
const TIMEOUT_MS = 12_000;
const RETRY_DELAY_MS = 800;
const UNAVAILABLE = "目前無法取得即時資料";

export class ApiError extends Error {
  /** HTTP 狀態碼；網路、逾時或解析失敗時為 0。 */
  readonly status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }

  /** 後端明確回「查無此資源」（404），而不是暫時性的服務中斷。 */
  get isNotFound(): boolean {
    return this.status === 404;
  }
}

/** 請求被 AbortController 取消時丟出；呼叫端（多半是搜尋輸入）通常直接忽略即可。 */
export class RequestAbortedError extends ApiError {
  constructor() {
    super("已取消", 0);
  }
}

interface RequestOptions {
  /** 傳入 AbortSignal 可在下一次輸入時取消尚未完成的搜尋請求。 */
  signal?: AbortSignal;
}

export interface ApiResult<T> {
  data: T;
  meta: DataMeta | null;
}

async function fetchOnce(path: string, signal?: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, TIMEOUT_MS);
  const cancel = () => controller.abort();
  signal?.addEventListener("abort", cancel);
  try {
    if (signal?.aborted) throw new RequestAbortedError();
    return await fetch(`${BASE_URL}${path}`, { signal: controller.signal });
  } catch (err) {
    if (signal?.aborted) throw new RequestAbortedError();
    if (timedOut) throw new ApiError("連線逾時，請稍後再試");
    if (err instanceof ApiError) throw err;
    throw new ApiError(navigator.onLine ? UNAVAILABLE : "目前處於離線狀態");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

async function errorFrom(response: Response): Promise<ApiError> {
  let detail = "";
  try {
    detail = ((await response.json()) as { detail?: string }).detail ?? "";
  } catch {
    // 非 JSON 錯誤頁
  }
  // 後端的 404／422／429／503 訊息是給使用者看的中文；其他狀態一律用通用訊息
  const show = [404, 422, 429, 503].includes(response.status) && detail;
  return new ApiError(show ? detail : UNAVAILABLE, response.status);
}

async function send<T>(path: string, signal?: AbortSignal): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetchOnce(path, signal);
    // 閘道暫時性錯誤只重試一次；503／429 代表上游忙碌，重試只會更糟
    if (response.status === 502 || response.status === 504) throw new ApiError(UNAVAILABLE);
  } catch (err) {
    if (err instanceof RequestAbortedError || !navigator.onLine) throw err;
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    response = await fetchOnce(path, signal);
  }

  if (!response.ok) throw await errorFrom(response);

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(UNAVAILABLE);
  }
  if (data === null || typeof data !== "object") throw new ApiError(UNAVAILABLE);
  return { data: data as T, meta: parseMeta(response.headers) };
}

// 不可取消的相同請求共用同一個 Promise，避免不同元件同時查詢
const inflight = new Map<string, Promise<ApiResult<unknown>>>();

export function apiGetWithMeta<T>(
  path: string,
  options: RequestOptions = {}
): Promise<ApiResult<T>> {
  if (options.signal) return send<T>(path, options.signal);
  let pending = inflight.get(path) as Promise<ApiResult<T>> | undefined;
  if (!pending) {
    pending = send<T>(path).finally(() => inflight.delete(path));
    inflight.set(path, pending);
  }
  return pending;
}

export async function apiGet<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return (await apiGetWithMeta<T>(path, options)).data;
}
