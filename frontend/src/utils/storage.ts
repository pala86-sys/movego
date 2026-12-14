/** localStorage 讀寫工具，統一處理序列化與例外，避免各處重複 try/catch。 */

const kindOf = (value: unknown) =>
  Array.isArray(value) ? "array" : value === null ? "null" : typeof value;

/** 清單資料中缺少這些欄位的項目視為損毀 */
export type ItemCheck = (item: Record<string, unknown>) => boolean;

export function loadFromStorage<T>(key: string, fallback: T, isValidItem?: ItemCheck): T {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (kindOf(parsed) === kindOf(fallback)) {
      if (!Array.isArray(parsed) || !isValidItem) return parsed as T;
      const valid = parsed.filter(
        (item) => kindOf(item) === "object" && isValidItem(item as Record<string, unknown>)
      );
      if (valid.length !== parsed.length) backup(key, raw);
      return valid as T;
    }
  } catch {
    // 下面統一處理
  }
  if (raw) backup(key, raw);
  return fallback;
}

/** 讀到損毀資料時先留一份原文，避免之後寫入時把使用者資料整個蓋掉。 */
function backup(key: string, raw: string): void {
  try {
    localStorage.setItem(`${key}:corrupt`, raw);
  } catch {
    // 儲存空間不足時無法備份
  }
}

export function saveToStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 儲存空間不足或被封鎖時靜默略過，不影響主要功能
  }
}
