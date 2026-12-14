<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import AppIcon from "@/components/AppIcon.vue";
import DataFreshness from "@/components/DataFreshness.vue";
import FavoriteStar from "@/components/FavoriteStar.vue";
import LeafletMap, { type MapMarker } from "@/components/LeafletMap.vue";
import SegmentedControl from "@/components/SegmentedControl.vue";
import SkeletonList from "@/components/SkeletonList.vue";
import StateBlock from "@/components/StateBlock.vue";
import TopBar from "@/components/TopBar.vue";
import { useFreshness } from "@/composables/useFreshness";
import { useBikeStore } from "@/stores/bike";
import { AREAS, useLocationStore } from "@/stores/location";
import { useParkingStore } from "@/stores/parking";
import { useSettingsStore } from "@/stores/settings";
import { useStopStore } from "@/stores/stop";
import { useToastStore } from "@/stores/toast";
import { itemLocation } from "@/utils/navigation";
import { alternativeFor, canRent, canReturn, directionsUrl } from "@/utils/nearby";

type Tab = "stop" | "parking" | "bike";

const stopStore = useStopStore();
const parkingStore = useParkingStore();
const bikeStore = useBikeStore();
const locationStore = useLocationStore();
const settings = useSettingsStore();
const toast = useToastStore();
const route = useRoute();
const router = useRouter();

const tabs = computed(() => [
  { value: "stop" as Tab, label: "站牌" },
  ...(settings.flags.nearbyParking ? [{ value: "parking" as Tab, label: "停車場" }] : []),
  ...(settings.flags.nearbyYoubike ? [{ value: "bike" as Tab, label: "YouBike" }] : [])
]);
const tab = computed<Tab>({
  get: () => tabs.value.find((t) => t.value === route.query.tab)?.value ?? "stop",
  set: (value) => router.replace({ path: "/nearby", query: { tab: value } })
});

const stopFilter = ref<"all" | "bus" | "metro">("all");
const parkingFilter = ref<"all" | "free">("all");
const bikeFilter = ref<"all" | "rent" | "return">("all");
const selectedId = ref<string | null>(null);
const expanded = ref(false);
const listEl = ref<HTMLElement | null>(null);

const center = computed(() => locationStore.coords ?? AREAS[0]);

// ---------- 查詢：只在使用者定位、選地區或切換分類時發出
function load() {
  const at = locationStore.coords;
  if (!at) return false;
  if (tab.value === "stop") return stopStore.loadNearby(at.lat, at.lng);
  if (tab.value === "parking") return parkingStore.loadNearby(at.lat, at.lng);
  return bikeStore.loadNearby(at.lat, at.lng);
}
watch([() => locationStore.coords, tab], () => {
  selectedId.value = null;
  load();
});
load();

// 從收藏或搜尋點進來：移到該站點附近並選取它
watch(
  () => [route.query.id, route.query.lat, route.query.lng],
  async ([id, lat, lng]) => {
    if (typeof id !== "string") return;
    const at = { lat: Number(lat), lng: Number(lng) };
    if (lat && lng && Number.isFinite(at.lat) && Number.isFinite(at.lng)) {
      locationStore.setArea(at, "收藏的站點附近");
    }
    await nextTick();
    selectedId.value = id;
  },
  { immediate: true }
);

async function refresh() {
  if ((await load()) === false) toast.show({ message: "剛更新過，請稍後再試" }, 3000);
}

function chooseArea(event: Event) {
  const area = AREAS.find((a) => a.label === (event.target as HTMLSelectElement).value);
  if (area) locationStore.setArea(area, area.label);
}

const locationText = computed(() => {
  if (locationStore.status === "loading") return "定位中…";
  if (locationStore.status === "denied") return "沒有定位權限，請改選地區";
  if (locationStore.status === "timeout") return "定位逾時，請重試或改選地區";
  if (locationStore.status === "unsupported") return "此裝置不支援定位，請選擇地區";
  if (!locationStore.coords) return "定位或選擇地區後開始查詢";
  if (locationStore.areaLabel) return `查詢地點：${locationStore.areaLabel}`;
  const accuracy = locationStore.accuracy ?? 0;
  return accuracy > 200 ? `定位誤差約 ${Math.round(accuracy)} 公尺` : "使用目前位置";
});

// ---------- 清單
const stops = computed(() =>
  stopStore.nearbyStops.filter((s) => stopFilter.value === "all" || s.type === stopFilter.value)
);
const lots = computed(() =>
  parkingStore.lots.filter((l) => parkingFilter.value === "all" || (l.available_spaces ?? 0) > 0)
);
const stations = computed(() =>
  bikeStore.stations.filter(
    (s) => bikeFilter.value === "all" || (bikeFilter.value === "rent" ? canRent(s) : canReturn(s))
  )
);

const current = computed(() => {
  if (tab.value === "stop") {
    return {
      items: stops.value,
      meta: stopStore.nearbyMeta,
      loading: stopStore.loading,
      error: stopStore.error,
      queried: stopStore.lastQuery !== null,
      empty: "附近沒有找到站牌"
    };
  }
  if (tab.value === "parking") {
    return {
      items: lots.value,
      meta: parkingStore.meta,
      loading: parkingStore.loading,
      error: parkingStore.error,
      queried: parkingStore.lastQuery !== null,
      // 完全沒有資料時不能斷定附近沒有停車場：TDX 的雙北停車場清單目前是空的
      empty: parkingStore.lots.length
        ? "附近沒有符合條件的停車場"
        : "目前查不到停車場資料，資料來源可能未提供，不代表附近沒有停車場"
    };
  }
  return {
    items: stations.value,
    meta: bikeStore.meta,
    loading: bikeStore.loading,
    error: bikeStore.error,
    queried: bikeStore.lastQuery !== null,
    empty: "附近沒有符合條件的 YouBike 站點"
  };
});
const freshness = useFreshness(() => current.value.meta);

const markers = computed<MapMarker[]>(() => {
  if (tab.value === "stop") {
    return stops.value.map((s) => ({
      id: s.id,
      lat: s.lat,
      lng: s.lng,
      label: s.name,
      kind: s.type
    }));
  }
  const kind = tab.value === "parking" ? "parking" : "bike";
  const source = tab.value === "parking" ? lots.value : stations.value;
  return source.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, label: s.name, kind }));
});

watch(
  () => current.value.items,
  () => {
    const id = route.query.id;
    if (typeof id === "string" && current.value.items.some((item) => item.id === id)) {
      selectFromMap(id);
    }
  }
);

async function selectFromMap(id: string) {
  selectedId.value = id;
  await nextTick();
  listEl.value?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({
    block: "nearest"
  });
}

function showOnMap(id: string) {
  selectedId.value = id;
  expanded.value = false;
}

const openStop = (name: string, type: "metro" | "bus") =>
  type === "metro" ? itemLocation("metro-station", name) : itemLocation("stop", name);

const countClass = (count: number | null, low: number) => {
  if (count === null) return "count-unknown";
  if (count === 0) return "count-none";
  return count <= low ? "count-low" : "count-ok";
};
</script>

<template>
  <div class="page nearby" :class="{ expanded }">
    <div class="controls">
      <TopBar title="附近交通" />

      <div class="location-row">
        <button
          class="btn"
          type="button"
          :disabled="locationStore.status === 'loading'"
          @click="locationStore.locate()"
        >
          <AppIcon name="locate" :size="20" />定位
        </button>
        <select
          class="input"
          aria-label="手動選擇地區"
          :value="locationStore.areaLabel ?? ''"
          @change="chooseArea"
        >
          <option value="" disabled>選擇地區</option>
          <option v-for="area in AREAS" :key="area.label" :value="area.label">
            {{ area.label }}
          </option>
        </select>
      </div>
      <p class="location-text muted" role="status">{{ locationText }}</p>

      <SegmentedControl v-if="tabs.length > 1" v-model="tab" :options="tabs" label="交通類型" />
    </div>

    <div class="map-area">
      <LeafletMap
        :markers="markers"
        :center="center"
        :selected-id="selectedId"
        :user-location="locationStore.areaLabel ? null : locationStore.coords"
        @select="selectFromMap"
        @search-area="(point) => locationStore.setArea(point, '地圖目前範圍')"
      />
    </div>

    <div class="sheet card">
      <button type="button" class="handle" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ expanded ? "顯示地圖" : "展開清單" }}
      </button>

      <div ref="listEl" class="sheet-body">
        <SegmentedControl
          v-if="tab === 'stop'"
          v-model="stopFilter"
          label="站牌類型"
          :options="[
            { value: 'all', label: '全部' },
            { value: 'bus', label: '公車' },
            { value: 'metro', label: '捷運' }
          ]"
        />
        <SegmentedControl
          v-else-if="tab === 'parking'"
          v-model="parkingFilter"
          label="停車場篩選"
          :options="[
            { value: 'all', label: '全部' },
            { value: 'free', label: '有空位' }
          ]"
        />
        <SegmentedControl
          v-else
          v-model="bikeFilter"
          label="站點篩選"
          :options="[
            { value: 'all', label: '全部' },
            { value: 'rent', label: '有車可借' },
            { value: 'return', label: '有位可還' }
          ]"
        />

        <DataFreshness
          :meta="current.meta"
          :freshness="freshness"
          :refreshable="!!locationStore.coords"
          @refresh="refresh"
        />

        <SkeletonList v-if="current.loading" />
        <StateBlock
          v-else-if="current.error"
          tone="error"
          :message="current.error"
          action="重試"
          @action="refresh"
        />
        <StateBlock
          v-else-if="!current.queried"
          icon="locate"
          message="按「定位」或選擇地區開始查詢"
        />
        <StateBlock v-else-if="current.items.length === 0" :message="current.empty" />

        <ul v-else-if="tab === 'stop'" class="list">
          <li v-for="stop in stops" :key="stop.id" :data-id="stop.id">
            <div class="row" :class="{ selected: stop.id === selectedId }">
              <router-link class="row-main" :to="openStop(stop.name, stop.type)">
                <AppIcon :name="stop.type" />
                <span>
                  <span class="item-title">{{ stop.name }}</span>
                  <span v-if="stop.distance_meters !== null" class="item-sub">
                    直線 {{ stop.distance_meters }} 公尺
                  </span>
                </span>
              </router-link>
              <button
                type="button"
                class="icon-btn"
                :aria-label="`在地圖上顯示 ${stop.name}`"
                @click="showOnMap(stop.id)"
              >
                <AppIcon name="map" />
              </button>
            </div>
          </li>
        </ul>

        <ul v-else-if="tab === 'parking'" class="list">
          <li v-for="lot in lots" :key="lot.id" :data-id="lot.id">
            <div class="row" :class="{ selected: lot.id === selectedId }">
              <button type="button" class="row-main" @click="showOnMap(lot.id)">
                <span>
                  <span class="item-title">{{ lot.name }}</span>
                  <span class="item-sub">{{ lot.address }}</span>
                  <span class="item-sub">收費：{{ lot.fare || "未提供" }}</span>
                  <span class="metrics">
                    <strong :class="countClass(lot.available_spaces, 10)">
                      {{
                        lot.available_spaces === null
                          ? "車位數未提供"
                          : `剩 ${lot.available_spaces}${lot.total_spaces === null ? "" : ` / ${lot.total_spaces}`} 位`
                      }}
                    </strong>
                    <span>{{ lot.status }}</span>
                    <span v-if="lot.distance_meters !== null">
                      直線 {{ lot.distance_meters }} 公尺
                    </span>
                  </span>
                </span>
              </button>
              <FavoriteStar
                type="parking"
                :item-key="lot.id"
                :label="lot.name"
                :at="{ lat: lot.lat, lng: lot.lng }"
              />
              <a
                class="icon-btn"
                :href="directionsUrl(lot.lat, lot.lng)"
                target="_blank"
                rel="noopener noreferrer"
                :aria-label="`用 Google 地圖導航到 ${lot.name}`"
              >
                <AppIcon name="navigate" />
              </a>
            </div>
          </li>
        </ul>

        <ul v-else class="list">
          <li v-for="station in stations" :key="station.id" :data-id="station.id">
            <div class="row" :class="{ selected: station.id === selectedId }">
              <button type="button" class="row-main" @click="showOnMap(station.id)">
                <span>
                  <span class="item-title">{{ station.name }}</span>
                  <span class="item-sub">{{ station.address }}</span>
                  <span class="metrics">
                    <template v-if="station.status === '正常'">
                      <strong :class="countClass(station.available_rent, 3)">
                        可借 {{ station.available_rent ?? "未提供" }}
                      </strong>
                      <strong :class="countClass(station.available_return, 3)">
                        可還 {{ station.available_return ?? "未提供" }}
                      </strong>
                      <span
                        v-if="
                          station.available_rent_general !== null ||
                          station.available_rent_electric !== null
                        "
                      >
                        一般 {{ station.available_rent_general ?? "—" }}・電輔
                        {{ station.available_rent_electric ?? "—" }}
                      </span>
                    </template>
                    <strong v-else class="count-unknown">{{ station.status }}</strong>
                    <span v-if="station.distance_meters !== null">
                      直線 {{ station.distance_meters }} 公尺
                    </span>
                  </span>
                  <span v-if="alternativeFor(station, bikeStore.stations)" class="item-sub">
                    附近可借：{{ alternativeFor(station, bikeStore.stations)!.name }}
                  </span>
                </span>
              </button>
              <FavoriteStar
                type="bike"
                :item-key="station.id"
                :label="station.name"
                :at="{ lat: station.lat, lng: station.lng }"
              />
              <a
                class="icon-btn"
                :href="directionsUrl(station.lat, station.lng)"
                target="_blank"
                rel="noopener noreferrer"
                :aria-label="`用 Google 地圖導航到 ${station.name}`"
              >
                <AppIcon name="navigate" />
              </a>
            </div>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>

<style scoped>
.location-row {
  display: flex;
  gap: var(--space-2);
}

.location-row .btn {
  flex-shrink: 0;
}

.location-row .input {
  min-width: 0;
}

.location-text {
  margin: var(--space-1) 0 var(--space-2);
  font-size: var(--font-sm);
}

/* 手機：地圖佔滿剩餘高度，下方清單可展開 */
.nearby {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  height: calc(100dvh - var(--nav-height) - var(--safe-bottom));
  padding-bottom: var(--space-2);
}

.map-area {
  flex: 1;
  min-height: 140px;
}

.sheet {
  flex: 0 0 46%;
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding-top: 0;
}

.nearby.expanded .map-area {
  display: none;
}

.nearby.expanded .sheet {
  flex: 1;
}

.handle {
  flex-shrink: 0;
  min-height: 44px;
  border: none;
  background: none;
  color: var(--color-primary);
  font-size: var(--font-sm);
  font-weight: 700;
  cursor: pointer;
}

.sheet-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

/* 矮螢幕（橫向手機）改為整頁捲動 */
@media (max-width: 767px) and (max-height: 640px) {
  .nearby {
    height: auto;
  }
  .map-area {
    flex: none;
    height: 260px;
  }
  .sheet {
    flex: none;
  }
  .handle {
    display: none;
  }
  .nearby.expanded .map-area {
    display: block;
  }
}

@media (min-width: 768px) {
  .nearby {
    display: grid;
    grid-template-columns: minmax(300px, 420px) minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-areas:
      "controls map"
      "sheet map";
    column-gap: var(--space-5);
    height: 100dvh;
    min-height: 480px;
  }
  .controls {
    grid-area: controls;
  }
  .sheet {
    grid-area: sheet;
    padding-top: var(--space-3);
  }
  .map-area,
  .nearby.expanded .map-area {
    grid-area: map;
    display: block;
  }
  .handle {
    display: none;
  }
}

.row {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  border-radius: var(--radius-sm);
}

.row.selected {
  background: var(--color-primary-soft);
}

.row-main {
  flex: 1;
  min-width: 0;
  min-height: 56px;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-1);
  border: none;
  background: none;
  color: inherit;
  font-size: var(--font-md);
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
}

.row-main > span {
  display: block;
  min-width: 0;
}

.item-title,
.item-sub {
  display: block;
}

.metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 2px var(--space-3);
  font-size: var(--font-sm);
}

.count-ok {
  color: var(--color-success-text);
}

.count-low {
  color: var(--color-warning-text);
}

.count-none {
  color: var(--color-danger-text);
}

.count-unknown {
  color: var(--color-text-muted);
}
</style>
