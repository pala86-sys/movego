<script setup lang="ts">
/** 首頁的一筆通勤：捷運顯示預估時間，公車顯示該站到站狀態。 */
import { computed, onMounted, ref, watch } from "vue";

import { planMetroRoute } from "@/api/metro";
import AppIcon from "@/components/AppIcon.vue";
import StatusBadge from "@/components/StatusBadge.vue";
import { fetchBusRoute } from "@/api/bus";
import { computeCustomRouteStats } from "@/composables/useCustomRouteStats";
import { useFreshness } from "@/composables/useFreshness";
import { useCustomRoutesStore } from "@/stores/customRoutes";
import { useMetroStore } from "@/stores/metro";
import type { Commute } from "@/utils/commute";
import { minutesUntilLeave, planLeave } from "@/utils/leave";
import { displayStatus, type DataMeta } from "@/utils/freshness";
import { itemLocation } from "@/utils/navigation";

const props = defineProps<{
  commute: Commute;
  /** 目前時段的通勤：才會查即時到站，節省 TDX 額度 */
  active: boolean;
  /** 由首頁時鐘提供，出門提示才會跟著更新 */
  now?: Date;
}>();

const customRoutes = useCustomRoutesStore();
const metro = useMetroStore();

const minutes = ref<number | null>(null);
const arrival = ref<{ status: string; isMock: boolean } | null>(null);
const meta = ref<DataMeta | null>(null);

const custom = computed(() =>
  props.commute.customRouteId ? customRoutes.byId(props.commute.customRouteId) : null
);

const target = computed(() => {
  const c = props.commute;
  if (c.bus) {
    return itemLocation("bus-route", c.bus.routeId, undefined, {
      direction: c.bus.direction,
      stop: c.bus.stop
    });
  }
  if (c.customRouteId) return { path: "/custom-routes/" + c.customRouteId };
  return itemLocation("metro-station", c.to ?? "", c.from);
});

const detail = computed(() => {
  const c = props.commute;
  if (c.bus) return c.bus.label;
  if (c.customRouteId) return custom.value?.name ?? "自訂路線已刪除";
  return `${c.from} → ${c.to}`;
});

async function load() {
  const c = props.commute;
  try {
    if (c.bus) {
      if (!props.active) return;
      const { data, meta: m } = await fetchBusRoute(c.bus.routeId);
      const stop = data[c.bus.direction].stops.find((s) => s.stop_name === c.bus!.stop);
      arrival.value = stop ? { status: stop.status, isMock: stop.is_mock } : null;
      meta.value = m;
    } else if (c.customRouteId) {
      await metro.loadLines();
      if (custom.value && metro.lines.length) {
        minutes.value = computeCustomRouteStats(custom.value.legs, metro.lines).estimatedMinutes;
      }
    } else if (c.from && c.to) {
      minutes.value = (await planMetroRoute(c.from, c.to)).estimated_minutes;
    }
  } catch {
    // 查不到就只顯示路線名稱
    arrival.value = null;
  }
}

const leave = computed(() => planLeave(props.commute, minutes.value));
const soon = computed(() =>
  leave.value ? minutesUntilLeave(props.commute, leave.value, props.now) : null
);

const freshness = useFreshness(() => meta.value, load);
onMounted(load);
watch(() => [props.commute, props.active], load);
</script>

<template>
  <router-link class="list-item" :to="target">
    <span class="item-main">
      <AppIcon :name="commute.icon" />
      <span>
        <span class="item-title">{{ commute.name }}</span>
        <span v-if="active" class="now">現在時段</span>
        <span class="item-sub">{{ detail }}</span>
        <span v-if="leave" class="item-sub leave" :class="{ soon: soon !== null }">
          <template v-if="soon !== null">
            {{ soon === 0 ? "現在該出門了" : `${soon} 分鐘後該出門` }}・
          </template>
          建議 {{ leave.previousDay ? "前一天 " : "" }}{{ leave.leaveAt }} 出門（預估）
        </span>
      </span>
    </span>
    <StatusBadge
      v-if="arrival"
      :status="displayStatus(arrival.status, freshness)"
      :show-mock-tag="arrival.isMock"
    />
    <span v-else-if="minutes !== null" class="muted nowrap">預估 {{ minutes }} 分</span>
    <AppIcon v-else name="forward" />
  </router-link>
</template>

<style scoped>
.item-title,
.item-sub {
  display: inline-block;
}

.item-sub {
  display: block;
}

.now {
  margin-left: var(--space-2);
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--font-xs);
  font-weight: 700;
}

.leave.soon {
  color: var(--color-danger-text);
  font-weight: 800;
}

.nowrap {
  white-space: nowrap;
}
</style>
