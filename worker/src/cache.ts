/** 短時效快取：isolate 記憶體（最快）＋ KV（跨 isolate 共用，選配）。
 *
 * - 只快取成功結果；呼叫丟例外不會被快取，下次仍會重試。
 * - 同一個 key 若已有呼叫進行中，後到的請求共用同一個 Promise，避免冷快取時併發打爆 TDX 額度。
 * - KV 的 expirationTtl 最小 60 秒，因此 ttl 會被補到至少 60 秒。
 */
import type { Env } from "./env";

const memory = new Map<string, { expires: number; value: unknown }>();
const inflight = new Map<string, Promise<unknown>>();

export async function cached<T>(
  env: Env,
  key: string,
  ttlSeconds: number,
  fn: () => Promise<T>,
): Promise<T> {
  const now = Date.now();
  const hit = memory.get(key);
  if (hit && hit.expires > now) return hit.value as T;

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const task = (async () => {
    if (env.CACHE) {
      try {
        const stored = await env.CACHE.get(key, "json");
        if (stored !== null) {
          memory.set(key, { expires: Date.now() + ttlSeconds * 1000, value: stored });
          return stored as T;
        }
      } catch {
        // KV 讀取失敗就當作沒快取，直接打來源
      }
    }
    const value = await fn();
    memory.set(key, { expires: Date.now() + ttlSeconds * 1000, value });
    if (env.CACHE) {
      try {
        await env.CACHE.put(key, JSON.stringify(value), {
          expirationTtl: Math.max(Math.ceil(ttlSeconds), 60),
        });
      } catch {
        // 寫入失敗不影響回應
      }
    }
    if (memory.size > 200) {
      for (const [k, v] of memory) if (v.expires <= Date.now()) memory.delete(k);
    }
    return value;
  })();

  inflight.set(key, task);
  try {
    return await task;
  } finally {
    inflight.delete(key);
  }
}

/** 測試用：清空記憶體快取。 */
export function clearMemoryCache(): void {
  memory.clear();
  inflight.clear();
}
