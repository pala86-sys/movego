/** App 開著且在前景時，定期檢查提醒；每個提醒只通知一次。關閉 App 後不會運作。 */
import { onMounted, onUnmounted, watch } from "vue";

import { fetchBusRoute } from "@/api/bus";
import { useRemindersStore } from "@/stores/reminders";
import { useToastStore } from "@/stores/toast";
import { freshnessOf } from "@/utils/freshness";
import { isExpired, shouldNotify } from "@/utils/reminder";

const INTERVAL_MS = 45_000;

export function useReminderWatcher() {
  const reminders = useRemindersStore();
  const toast = useToastStore();
  let timer: ReturnType<typeof setInterval> | undefined;
  let checking = false;

  function announce(message: string) {
    toast.show({ message, actionLabel: "知道了", action: () => {} }, 60_000);
    navigator.vibrate?.(300);
  }

  async function check() {
    if (checking || document.hidden || !navigator.onLine) return;
    checking = true;
    try {
      for (const r of reminders.items.filter((item) => isExpired(item))) {
        reminders.remove(r);
        announce(`${r.routeName}「${r.stop}」的到站提醒已超過一小時，自動取消`);
      }
      for (const routeId of new Set(reminders.items.map((r) => r.routeId))) {
        const { data, meta } = await fetchBusRoute(routeId);
        // 過期或無法取得的資料不拿來提醒
        const freshness = meta && freshnessOf(meta, Date.now(), navigator.onLine);
        if (!freshness || freshness === "STALE" || freshness === "UNAVAILABLE") continue;
        for (const r of reminders.items.filter((item) => item.routeId === routeId)) {
          const stop = data[r.direction].stops.find((s) => s.stop_name === r.stop);
          if (!stop || !shouldNotify(stop.status, r.minutes)) continue;
          reminders.remove(r);
          const demo = stop.is_mock ? "（示範資料）" : "";
          announce(`${r.routeName} ${stop.status}到「${r.stop}」${demo}`);
        }
      }
    } catch {
      // 這次查不到就等下一輪
    } finally {
      checking = false;
    }
  }

  onMounted(() => {
    timer = setInterval(check, INTERVAL_MS);
    document.addEventListener("visibilitychange", check);
    check();
  });
  onUnmounted(() => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", check);
  });
  // 新增提醒時立刻檢查一次
  watch(
    () => reminders.items.length,
    (now, before) => {
      if (now > before) check();
    }
  );
}
