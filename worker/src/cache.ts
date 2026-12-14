/** 短時效快取：isolate 記憶體（最快）＋ KV（跨 isolate 共用，選配）。
 *
 * - 只快取成功結果；呼叫丟例外不會被快取，下次仍會重試。
 * - 同一個 key 若已有呼叫進行中，後到的請求共用同一個 Promise，避免冷快取時併發打爆 TDX 額度。
 * - 有效期限在「取得來源資料時」決定並一起存入 KV；重新讀取快取不會延長期限。
 * - KV 的 expirationTtl 最小 60 秒，那只是清除時間，是否過期以信封內的 expiresAt 為準。
 */
import type { Env } from "./env";

export interface CacheEntry<T> {
  value: T;
  fetchedAt: number;
  expiresAt: number;
  fromCache: boolean;
}

type Stored = Omit<CacheEntry<unknown>, "fromCache">;

// 信封格式或快取內容的結構改變時遞增，舊資料自然失效
const KV_PREFIX = "v2:";
const MEMORY_LIMIT = 500;

const memory = new Map<string, Stored>();
const inflight = new Map<string, Promise<CacheEntry<unknown>>>();

function remember(key: string, entry: Stored): void {
  if (memory.size >= MEMORY_LIMIT) {
    for (const [k, v] of memory) if (v.expiresAt <= Date.now()) memory.delete(k);
    if (memory.size >= MEMORY_LIMIT) memory.clear();
  }
  memory.set(key, entry);
}

export async function cachedEntry<T>(
  env: Env,
  key: string,
  ttlSeconds: number,
  fn: () => Promise<T>,
): Promise<CacheEntry<T>> {
  const hit = memory.get(key);
  if (hit && hit.expiresAt > Date.now()) return { ...(hit as CacheEntry<T>), fromCache: true };

  const pending = inflight.get(key);
  if (pending) return pending as Promise<CacheEntry<T>>;

  const task = (async (): Promise<CacheEntry<T>> => {
    if (env.CACHE) {
      try {
        const stored = (await env.CACHE.get(KV_PREFIX + key, "json")) as Stored | null;
        if (stored && stored.expiresAt > Date.now()) {
          remember(key, stored);
          return { ...(stored as CacheEntry<T>), fromCache: true };
        }
      } catch {
        // KV 讀取失敗就當作沒快取，直接打來源
      }
    }
    const value = await fn();
    const fetchedAt = Date.now();
    const entry = { value, fetchedAt, expiresAt: fetchedAt + ttlSeconds * 1000 };
    remember(key, entry);
    if (env.CACHE) {
      try {
        await env.CACHE.put(KV_PREFIX + key, JSON.stringify(entry), {
          expirationTtl: Math.max(Math.ceil(ttlSeconds), 60),
        });
      } catch {
        // 寫入失敗不影響回應
      }
    }
    return { ...entry, fromCache: false };
  })();

  inflight.set(key, task);
  try {
    return await task;
  } finally {
    inflight.delete(key);
  }
}

export async function cached<T>(
  env: Env,
  key: string,
  ttlSeconds: number,
  fn: () => Promise<T>,
): Promise<T> {
  return (await cachedEntry(env, key, ttlSeconds, fn)).value;
}

export async function dropCached(env: Env, key: string): Promise<void> {
  memory.delete(key);
  try {
    await env.CACHE?.delete(KV_PREFIX + key);
  } catch {
    // 刪除失敗就等它自然過期
  }
}

/** 測試用：清空記憶體快取。 */
export function clearMemoryCache(): void {
  memory.clear();
  inflight.clear();
}
