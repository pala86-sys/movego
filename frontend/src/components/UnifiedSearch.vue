<script setup lang="ts">
/** 全站搜尋：本機資料立即比對，公車路線與站牌延遲查詢；點結果直接進詳細頁。 */
import { computed, onMounted, ref } from "vue";
import { useRouter, type RouteLocationRaw } from "vue-router";

import { searchBusRoutes } from "@/api/bus";
import { fetchRailStations } from "@/api/rail";
import { searchStops } from "@/api/stop";
import AppIcon from "@/components/AppIcon.vue";
import SkeletonList from "@/components/SkeletonList.vue";
import StateBlock from "@/components/StateBlock.vue";
import { useBikeStore } from "@/stores/bike";
import { useCommutesStore } from "@/stores/commutes";
import { useCustomRoutesStore } from "@/stores/customRoutes";
import { useFavoritesStore } from "@/stores/favorites";
import { useMetroStore } from "@/stores/metro";
import { useParkingStore } from "@/stores/parking";
import { useRecentQueriesStore } from "@/stores/recentQueries";
import { useRecentSearchesStore } from "@/stores/recentSearches";
import { useSettingsStore } from "@/stores/settings";
import type { BusRouteSummary, FavoriteType } from "@/types";
import { debounce } from "@/utils/debounce";
import type { IconName } from "@/utils/icons";
import { ITEM_ICONS, itemLocation, TYPE_LABELS } from "@/utils/navigation";
import { RAIL_LABELS, railKey, type RailStation, type RailSystem } from "@/utils/rail";
import { matches, searchStations } from "@/utils/search";

interface Hit {
  id: string;
  label: string;
  note: string;
  icon: IconName;
  to: RouteLocationRaw;
  recent?: { type: FavoriteType; key: string; label: string };
}

const router = useRouter();
const settings = useSettingsStore();
const metro = useMetroStore();
const favorites = useFavoritesStore();
const commutes = useCommutesStore();
const customRoutes = useCustomRoutesStore();
const bike = useBikeStore();
const parking = useParkingStore();
const recentQueries = useRecentQueriesStore();
const searches = useRecentSearchesStore();

const keyword = ref("");
const focused = ref(false);
const loading = ref(false);
const failed = ref(false);
const routes = ref<BusRouteSummary[]>([]);
const stops = ref<string[]>([]);
const railStations = ref<{ system: RailSystem; station: RailStation }[]>([]);
let railRequested = false;

/** 第一次輸入時才抓鐵路車站清單；未啟用或失敗就只是沒有這一組結果。 */
async function loadRail() {
  if (railRequested) return;
  railRequested = true;
  const systems: RailSystem[] = ["tra", "thsr"];
  const results = await Promise.allSettled(systems.map(fetchRailStations));
  railStations.value = results.flatMap((r, i) =>
    r.status === "fulfilled" ? r.value.map((station) => ({ system: systems[i], station })) : []
  );
}

let abort: AbortController | null = null;
const remote = debounce(async (value: string) => {
  abort?.abort();
  if (!value.trim() || !settings.flags.bus) {
    loading.value = false;
    return;
  }
  const controller = new AbortController();
  abort = controller;
  const [r, s] = await Promise.allSettled([
    searchBusRoutes(value, controller.signal),
    searchStops(value, controller.signal)
  ]);
  if (controller !== abort || controller.signal.aborted) return;
  routes.value = r.status === "fulfilled" ? r.value.slice(0, 8) : [];
  stops.value = s.status === "fulfilled" ? s.value.slice(0, 8).map((x) => x.stop_name) : [];
  failed.value = r.status === "rejected" || s.status === "rejected";
  loading.value = false;
}, 300);

function onInput() {
  // 新輸入一進來就丟掉舊結果，避免短暫顯示上一個關鍵字的內容
  abort?.abort();
  routes.value = [];
  stops.value = [];
  failed.value = false;
  loading.value = !!keyword.value.trim() && settings.flags.bus;
  remote(keyword.value);
  if (keyword.value.trim()) loadRail();
}

const groups = computed(() => {
  const word = keyword.value.trim();
  if (!word) return [];
  const { flags } = settings;

  const mine: Hit[] = [
    ...commutes.items
      .filter((c) => matches(c.name, word))
      .map((c) => ({
        id: "c" + c.id,
        label: c.name,
        note: "通勤",
        icon: c.icon,
        to: { path: "/commute/" + c.id }
      })),
    ...(flags.customRoutes ? customRoutes.items : [])
      .filter((r) => matches(r.name, word))
      .map((r) => ({
        id: "r" + r.id,
        label: r.name,
        note: "自訂路線",
        icon: "route" as const,
        to: { path: "/custom-routes/" + r.id }
      })),
    ...favorites.items
      .filter((f) => matches(f.customName ?? "", word) || matches(f.label, word))
      .map((f) => ({
        id: "f" + f.type + f.key,
        label: f.customName || f.label,
        note: TYPE_LABELS[f.type],
        icon: ITEM_ICONS[f.type],
        to: itemLocation(f.type, f.key, undefined, { lat: f.lat, lng: f.lng })
      }))
  ];

  const place = (
    type: "bike" | "parking",
    item: { id: string; name: string; lat: number; lng: number }
  ) => ({
    id: type + item.id,
    label: item.name,
    note: TYPE_LABELS[type],
    icon: ITEM_ICONS[type],
    to: itemLocation(type, item.id, undefined, { lat: item.lat, lng: item.lng })
  });

  return [
    { title: "我的收藏與路線", hits: mine.slice(0, 8) },
    {
      title: "捷運站",
      hits: (flags.metro ? searchStations(metro.lines, word) : []).map((s) => ({
        id: "m" + s.name,
        label: s.name,
        note: s.codes.join("・"),
        icon: "metro" as const,
        to: { path: "/metro/station/" + encodeURIComponent(s.name) },
        recent: { type: "metro-station" as const, key: s.name, label: s.name }
      }))
    },
    {
      title: "台鐵・高鐵車站",
      hits: railStations.value
        .filter((r) => matches(r.station.name, word))
        .slice(0, 8)
        .map(({ system, station }) => ({
          id: system + station.id,
          label: station.name,
          note: RAIL_LABELS[system],
          icon: "train" as const,
          to: itemLocation("rail-station", railKey(system, station.id)),
          recent: {
            type: "rail-station" as const,
            key: railKey(system, station.id),
            label: `${RAIL_LABELS[system]} ${station.name}站`
          }
        }))
    },
    {
      title: "公車路線",
      hits: routes.value.map((r) => ({
        id: "b" + r.id,
        label: r.name,
        note: `${r.from_} → ${r.to}`,
        icon: "bus" as const,
        to: itemLocation("bus-route", r.id),
        recent: { type: "bus-route" as const, key: r.id, label: `${r.name} 公車` }
      }))
    },
    {
      title: "公車站牌",
      hits: stops.value.map((name) => ({
        id: "s" + name,
        label: name,
        note: "站牌",
        icon: "nearby" as const,
        to: itemLocation("stop", name),
        recent: { type: "stop" as const, key: name, label: name }
      }))
    },
    // 只搜得到本次已在「附近」查過的站點，不另外耗用 TDX 額度
    {
      title: "附近的 YouBike 與停車場",
      hits: [
        ...(flags.nearbyYoubike ? bike.stations : [])
          .filter((s) => matches(s.name, word))
          .map((s) => place("bike", s)),
        ...(flags.nearbyParking ? parking.lots : [])
          .filter((s) => matches(s.name, word))
          .map((s) => place("parking", s))
      ].slice(0, 8)
    }
  ].filter((group) => group.hits.length > 0) as { title: string; hits: Hit[] }[];
});

function open(hit: Hit) {
  searches.add(keyword.value);
  if (hit.recent) recentQueries.add(hit.recent.type, hit.recent.key, hit.recent.label);
  router.push(hit.to);
}

function reuse(word: string) {
  keyword.value = word;
  onInput();
}

onMounted(() => {
  if (settings.flags.metro) metro.loadLines();
});
</script>

<template>
  <div role="search" @focusin="focused = true">
    <label class="search">
      <AppIcon name="search" />
      <span class="visually-hidden">搜尋車站、公車路線、站牌與收藏</span>
      <input
        v-model="keyword"
        class="input"
        type="search"
        inputmode="search"
        autocomplete="off"
        placeholder="搜尋車站、公車、站牌、收藏"
        @input="onInput"
        @keydown.esc="
          keyword = '';
          focused = false;
          onInput();
        "
      />
    </label>

    <div v-if="!keyword.trim() && focused && searches.items.length" class="card panel">
      <div class="panel-head">
        <span class="muted">最近搜尋</span>
        <button type="button" class="link clear" @click="searches.clear()">清除</button>
      </div>
      <div class="chips">
        <button
          v-for="word in searches.items"
          :key="word"
          type="button"
          class="btn btn-outline"
          @click="reuse(word)"
        >
          {{ word }}
        </button>
      </div>
    </div>

    <div v-if="keyword.trim()" class="card panel" aria-live="polite">
      <template v-for="group in groups" :key="group.title">
        <h2 class="section-title">{{ group.title }}</h2>
        <ul class="list">
          <li v-for="hit in group.hits" :key="hit.id">
            <button type="button" class="list-item" @click="open(hit)">
              <span class="item-main"><AppIcon :name="hit.icon" />{{ hit.label }}</span>
              <span class="muted note">{{ hit.note }}</span>
            </button>
          </li>
        </ul>
      </template>
      <SkeletonList v-if="loading" :rows="2" />
      <StateBlock v-else-if="failed" tone="error" message="公車路線與站牌暫時無法搜尋" />
      <StateBlock v-else-if="groups.length === 0" message="找不到符合的結果" />
    </div>
  </div>
</template>

<style scoped>
.search {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-text-muted);
}

.search .input {
  flex: 1;
  min-width: 0;
}

.panel {
  margin-top: var(--space-2);
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.clear {
  border: none;
  background: none;
  cursor: pointer;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.note {
  font-size: var(--font-sm);
  text-align: right;
}
</style>
