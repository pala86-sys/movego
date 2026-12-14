<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";

import AppIcon from "@/components/AppIcon.vue";
import FavoriteStar from "@/components/FavoriteStar.vue";
import MetroMapPicker from "@/components/MetroMapPicker.vue";
import SegmentedControl from "@/components/SegmentedControl.vue";
import SkeletonList from "@/components/SkeletonList.vue";
import StateBlock from "@/components/StateBlock.vue";
import StationTimeline from "@/components/StationTimeline.vue";
import TopBar from "@/components/TopBar.vue";
import { debounce } from "@/utils/debounce";
import {
  computeCustomRouteStats,
  MINUTES_PER_STOP,
  toTimelineLegs
} from "@/composables/useCustomRouteStats";
import { useCustomRoutesStore } from "@/stores/customRoutes";
import { useFavoritesStore } from "@/stores/favorites";
import { useHomePrefsStore } from "@/stores/homePrefs";
import { useMetroStore } from "@/stores/metro";
import { useRecentQueriesStore } from "@/stores/recentQueries";
import { useSettingsStore } from "@/stores/settings";
import type { MetroStationSearchItem, TimelineLeg } from "@/types";

const route = useRoute();
const metroStore = useMetroStore();
const recentStore = useRecentQueriesStore();
const favoritesStore = useFavoritesStore();
const customRoutesStore = useCustomRoutesStore();
const settings = useSettingsStore();
const prefs = useHomePrefsStore();

const fromInput = ref("");
const toInput = ref("");
const fromStation = ref("");
const toStation = ref("");
const activeField = ref<"from" | "to" | null>(null);
const suggestions = ref<MetroStationSearchItem[]>([]);
const showMapPicker = ref(false);
const resultEl = ref<HTMLElement | null>(null);

// 查詢成功後，如果剛好有存過同一組起訖點的自訂路線，讓使用者選要看系統算的還是自訂的
const selectedView = ref("system");
const matchingCustomRoutes = computed(() => {
  const plan = metroStore.routePlan;
  if (!settings.flags.customRoutes || !plan) return [];
  return customRoutesStore.items.filter(
    (r) =>
      r.legs.length > 0 &&
      r.legs[0].from === plan.from_station &&
      r.legs[r.legs.length - 1].to === plan.to_station
  );
});
const selectedCustomRoute = computed(
  () => matchingCustomRoutes.value.find((r) => r.id === selectedView.value) ?? null
);
const viewOptions = computed(() => [
  { value: "system", label: "系統安排" },
  ...matchingCustomRoutes.value.map((r, i) => ({
    value: r.id,
    label: `自訂安排${matchingCustomRoutes.value.length > 1 ? i + 1 : ""}`
  }))
]);

const summary = computed(() => {
  const custom = selectedCustomRoute.value;
  if (custom) {
    const stats = computeCustomRouteStats(custom.legs, metroStore.lines);
    return {
      minutes: stats.estimatedMinutes,
      transfers: stats.transferCount,
      stops: stats.totalStopCount
    };
  }
  const plan = metroStore.routePlan!;
  return {
    minutes: plan.estimated_minutes,
    transfers: plan.transfer_count,
    stops: plan.total_stop_count
  };
});

const timeline = computed<TimelineLeg[]>(() => {
  if (selectedCustomRoute.value) {
    return toTimelineLegs(selectedCustomRoute.value.legs, metroStore.lines);
  }
  return (metroStore.routePlan?.legs ?? []).map((leg) => ({
    lineName: leg.line_name,
    color: leg.line_color,
    board: leg.board_station,
    alight: leg.alight_station,
    stopCount: leg.stop_count,
    direction: leg.direction,
    stations: leg.stations ?? [leg.board_station, leg.alight_station]
  }));
});

// 快速選站：住家與公司、收藏、最近查詢
const quickStations = computed(() => {
  const names = [
    ...[prefs.homeStation, prefs.workStation].filter(Boolean),
    ...favoritesStore.byType("metro-station").map((f) => f.key),
    ...recentStore.items
      .filter((r) => r.type === "metro-station")
      .flatMap((r) => (r.fromKey ? [r.key, r.fromKey] : [r.key]))
  ];
  return [...new Set(names)].slice(0, 8);
});

function setStation(role: "from" | "to", name: string) {
  if (role === "from") {
    fromInput.value = name;
    fromStation.value = name;
  } else {
    toInput.value = name;
    toStation.value = name;
  }
  showMapPicker.value = false;
}

const pickQuick = (name: string) => setStation(fromStation.value ? "to" : "from", name);

function swap() {
  [fromInput.value, toInput.value] = [toInput.value, fromInput.value];
  [fromStation.value, toStation.value] = [toStation.value, fromStation.value];
  suggestions.value = [];
  if (metroStore.routePlan) search();
}

// 起點/終點各自獨立呼叫 API，避免共用同一份搜尋狀態造成兩個欄位互相覆蓋建議清單
let requestSeq = 0;
const runSuggest = debounce(async (value: string, field: "from" | "to") => {
  if (!value.trim()) {
    if (activeField.value === field) suggestions.value = [];
    return;
  }
  const seq = ++requestSeq;
  const result = await metroStore.fetchStationSuggestions(value);
  if (seq === requestSeq && activeField.value === field) {
    suggestions.value = result;
  }
}, 250);

function onFocus(field: "from" | "to") {
  activeField.value = field;
  suggestions.value = [];
}

function onInputChange(field: "from" | "to") {
  const value = field === "from" ? fromInput.value : toInput.value;
  // 輸入框內容一變就重新認定車站：完全相符的站名才算選定
  const name = value.trim();
  const known = metroStore.lines.some((l) => l.stations.some((s) => s.name === name));
  if (field === "from") fromStation.value = known ? name : "";
  else toStation.value = known ? name : "";
  runSuggest(value, field);
}

function pickSuggestion(name: string) {
  if (activeField.value) setStation(activeField.value, name);
  suggestions.value = [];
  activeField.value = null;
}

async function search() {
  if (!fromStation.value || !toStation.value) return;
  selectedView.value = "system";
  suggestions.value = [];
  await metroStore.planRoute(fromStation.value, toStation.value);
  if (metroStore.routePlan) {
    recentStore.add(
      "metro-station",
      toStation.value,
      `${fromStation.value} → ${toStation.value}`,
      fromStation.value
    );
    await nextTick();
    resultEl.value?.scrollIntoView({ block: "nearest" });
  }
}

// 從首頁／收藏帶參數進來時直接恢復查詢
function applyQuery() {
  const from = route.query.from as string | undefined;
  const to = route.query.to as string | undefined;
  if (from) setStation("from", from);
  if (to) setStation("to", to);
  if (from && to) search();
}

onMounted(() => {
  metroStore.loadLines();
  applyQuery();
});
watch(() => route.query, applyQuery);
</script>

<template>
  <div class="page">
    <TopBar title="捷運路線查詢" />

    <div class="split">
      <section aria-label="查詢條件">
        <form class="card" @submit.prevent="search">
          <div class="fields">
            <div class="field-stack">
              <label class="field">
                <span class="field-label">起點</span>
                <input
                  v-model="fromInput"
                  class="input"
                  placeholder="輸入起點站名"
                  autocomplete="off"
                  @focus="onFocus('from')"
                  @input="onInputChange('from')"
                />
              </label>
              <label class="field">
                <span class="field-label">終點</span>
                <input
                  v-model="toInput"
                  class="input"
                  placeholder="輸入終點站名"
                  autocomplete="off"
                  @focus="onFocus('to')"
                  @input="onInputChange('to')"
                />
              </label>
            </div>
            <button class="icon-btn" type="button" aria-label="起點與終點互換" @click="swap">
              <AppIcon name="swap" />
            </button>
          </div>

          <ul v-if="activeField && suggestions.length > 0" class="suggestions">
            <li v-for="item in suggestions" :key="item.name">
              <button type="button" class="list-item" @click="pickSuggestion(item.name)">
                {{ item.name }}
              </button>
            </li>
          </ul>

          <button class="btn btn-block" type="submit" :disabled="!fromStation || !toStation">
            查詢路線
          </button>
          <button class="btn btn-outline btn-block" type="button" @click="showMapPicker = true">
            <AppIcon name="map" :size="20" />用路線圖選站
          </button>
        </form>

        <template v-if="quickStations.length">
          <h2 class="section-title">常用與最近車站</h2>
          <div class="chips">
            <button
              v-for="name in quickStations"
              :key="name"
              type="button"
              class="chip"
              @click="pickQuick(name)"
            >
              {{ name }}
            </button>
          </div>
        </template>
      </section>

      <section ref="resultEl" aria-label="查詢結果" aria-live="polite">
        <div v-if="metroStore.loading" class="card"><SkeletonList /></div>

        <div v-else-if="metroStore.error" class="card">
          <StateBlock tone="error" :message="metroStore.error" action="重試" @action="search" />
        </div>

        <template v-else-if="metroStore.routePlan">
          <SegmentedControl
            v-if="matchingCustomRoutes.length > 0"
            v-model="selectedView"
            :options="viewOptions"
            label="路線安排"
            class="view-switch"
          />
          <div class="card">
            <div class="summary">
              <dl>
                <div>
                  <dt>預估總時間</dt>
                  <dd>{{ summary.minutes }} 分</dd>
                </div>
                <div>
                  <dt>轉乘</dt>
                  <dd>{{ summary.transfers }} 次</dd>
                </div>
                <div>
                  <dt>經過</dt>
                  <dd>{{ summary.stops }} 站</dd>
                </div>
              </dl>
              <FavoriteStar
                type="metro-station"
                :item-key="metroStore.routePlan.to_station"
                :label="metroStore.routePlan.to_station"
              />
            </div>
            <p class="estimate muted">
              預估值：乘車約 {{ summary.stops * MINUTES_PER_STOP }} 分、轉乘約
              {{ summary.minutes - summary.stops * MINUTES_PER_STOP }}
              分，未含候車與步行。
              <template v-if="selectedCustomRoute">（{{ selectedCustomRoute.name }}）</template>
            </p>
            <StationTimeline :legs="timeline" />
          </div>
        </template>

        <div v-else class="card">
          <StateBlock icon="route" message="輸入起點與終點，查看搭乘路線" />
        </div>
      </section>
    </div>

    <MetroMapPicker
      v-if="showMapPicker"
      @pick="(role, name) => setStation(role, name)"
      @close="showMapPicker = false"
    />
  </div>
</template>

<style scoped>
.fields {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin-bottom: var(--space-3);
}

.field-stack {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: var(--space-2);
}

.field-label {
  display: block;
  margin-bottom: var(--space-1);
  font-size: var(--font-sm);
  font-weight: 700;
  color: var(--color-text-muted-strong);
}

form .btn + .btn {
  margin-top: var(--space-2);
}

.suggestions {
  list-style: none;
  margin: 0 0 var(--space-3);
  padding: 0 var(--space-2);
  max-height: 220px;
  overflow-y: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.chip {
  min-height: 44px;
  padding: 0 var(--space-4);
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  font-size: var(--font-sm);
  font-weight: 700;
  cursor: pointer;
}

.view-switch {
  margin-bottom: var(--space-3);
}

.summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

dl {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-5);
  margin: 0;
}

dt {
  font-size: var(--font-xs);
  color: var(--color-text-muted);
}

dd {
  margin: 0;
  font-size: var(--font-lg);
  font-weight: 800;
  color: var(--color-primary);
}

.estimate {
  font-size: var(--font-xs);
  margin: var(--space-2) 0 var(--space-3);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--color-border);
}
</style>
