/** 追蹤一份即時資料的狀態；到期且畫面在前景時自動重新查詢。離開頁面即停止。 */
import { computed, onMounted, onUnmounted, ref } from "vue";

import { freshnessOf, type DataMeta } from "@/utils/freshness";

const TICK_MS = 5000;
const MIN_RELOAD_INTERVAL_MS = 15_000;

export function useFreshness(meta: () => DataMeta | null, reload?: () => unknown) {
  const now = ref(Date.now());
  const online = ref(navigator.onLine);
  let lastReload = 0;
  let timer: ReturnType<typeof setInterval> | undefined;

  function check() {
    now.value = Date.now();
    online.value = navigator.onLine;
    const expiresAt = meta()?.expiresAtMs;
    if (!reload || !expiresAt || document.hidden || !online.value) return;
    if (now.value >= expiresAt && now.value - lastReload >= MIN_RELOAD_INTERVAL_MS) {
      lastReload = now.value;
      reload();
    }
  }

  onMounted(() => {
    timer = setInterval(check, TICK_MS);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    window.addEventListener("offline", check);
  });

  onUnmounted(() => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("online", check);
    window.removeEventListener("offline", check);
  });

  return computed(() => {
    const value = meta();
    // now 只在計時器觸發時更新；新資料進來時用當下時間，避免沿用舊的判斷
    return value ? freshnessOf(value, Math.max(now.value, Date.now()), online.value) : null;
  });
}
