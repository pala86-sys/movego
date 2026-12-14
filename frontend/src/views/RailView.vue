<script setup lang="ts">
/** 台鐵／高鐵：起訖時刻表與台鐵車站看板。查詢條件都在網址上，方便收藏與分享。 */
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import AppIcon from "@/components/AppIcon.vue";
import DataFreshness from "@/components/DataFreshness.vue";
import FavoriteStar from "@/components/FavoriteStar.vue";
import SegmentedControl from "@/components/SegmentedControl.vue";
import SkeletonList from "@/components/SkeletonList.vue";
import StateBlock from "@/components/StateBlock.vue";
import StationPicker from "@/components/StationPicker.vue";
import TopBar from "@/components/TopBar.vue";
import { useFreshness } from "@/composables/useFreshness";
import { useRailStore } from "@/stores/rail";
import { useRecentQueriesStore } from "@/stores/recentQueries";
import { useSettingsStore } from "@/stores/settings";
import type { DataMeta } from "@/utils/freshness";
import {
  COMMON_STATIONS,
  delayText,
  metroStationFor,
  RAIL_LABELS,
  railKey,
  taipeiNow,
  TICKET_URLS,
  type BoardEntry,
  type RailStation,
  type RailStop,
  type RailSystem,
  type RailTrip
} from "@/utils/rail";

const route = useRoute();
const router = useRouter();
const railStore = useRailStore();
const settings = useSettingsStore();
const recent = useRecentQueriesStore();

const text = (value: unknown) => (typeof value === "string" ? value : "");
const system = computed<RailSystem>(() => (route.query.sys === "thsr" ? "thsr" : "tra"));
const tab = computed(() =>
  system.value === "tra" && route.query.tab === "board" ? "board" : "timetable"
);
const from = computed(() => text(route.query.from));
const to = computed(() => text(route.query.to));

const update = (change: Record<string, string>) =>
  router.replace({ query: { ...route.query, ...change } });

// ---------- 車站
const stations = ref<RailStation[]>([]);
const stationError = ref("");
const nameOf = (id: string) => stations.value.find((s) => s.id === id)?.name ?? "";

async function loadStations() {
  const wanted = system.value;
  stations.value = [];
  stationError.value = "";
  try {
    const list = await railStore.stations(wanted);
    if (wanted === system.value) stations.value = list;
  } catch (err) {
    if (wanted === system.value) stationError.value = (err as Error).message;
  }
}

// 起訖站的接駁資訊：可轉乘的捷運站與附近 YouBike
const connections = computed(() =>
  [from.value, tab.value === "board" ? "" : to.value].flatMap((id) => {
    const station = stations.value.find((s) => s.id === id);
    if (!station) return [];
    const metroName = metroStationFor(system.value, station.name);
    const bike =
      settings.flags.nearby && settings.flags.nearbyYoubike && station.lat
        ? { tab: "bike", id: "", lat: String(station.lat), lng: String(station.lng) }
        : null;
    return metroName || bike ? [{ id, name: station.name, metroName, bike }] : [];
  })
);

// ---------- 日期與時間（台灣時區）
const today = taipeiNow().date;
const maxDate = taipeiNow(30).date;
const date = ref(today);
const after = ref(taipeiNow().time);

// ---------- 時刻表
const trains = ref<RailTrip[]>([]);
const delayAvailable = ref(false);
const meta = ref<DataMeta | null>(null);
const loading = ref(false);
const error = ref("");
const searched = ref(false);
const shown = computed(() => trains.value.filter((t) => t.departure >= after.value));
const ready = computed(() => !!from.value && !!to.value && from.value !== to.value);
let request = 0;

function reset() {
  request += 1;
  trains.value = [];
  board.value = [];
  meta.value = null;
  error.value = "";
  searched.value = false;
  loading.value = false;
  opened.value = "";
}

async function load() {
  const id = ++request;
  const current = { system: system.value, from: from.value, to: to.value, date: date.value };
  loading.value = true;
  error.value = "";
  try {
    if (tab.value === "board") {
      const result = await railStore.board(current.from);
      if (id !== request) return;
      board.value = result.data;
      meta.value = result.meta;
    } else {
      const result = await railStore.timetable(
        current.system,
        current.from,
        current.to,
        current.date
      );
      if (id !== request) return;
      trains.value = result.data.trains;
      delayAvailable.value = result.data.delay_available;
      meta.value = result.meta;
      const label = `${RAIL_LABELS[current.system]} ${nameOf(current.from)} → ${nameOf(current.to)}`;
      recent.add("rail-od", railKey(current.system, current.from, current.to), label);
    }
    searched.value = true;
  } catch (err) {
    if (id !== request) return;
    error.value = (err as Error).message;
  } finally {
    if (id === request) loading.value = false;
  }
}

const freshness = useFreshness(
  () => meta.value,
  () => tab.value === "board" && load()
);

// ---------- 停靠站
const opened = ref("");
const stops = ref<RailStop[]>([]);
const stopsError = ref("");

async function toggleStops(trainNo: string) {
  if (opened.value === trainNo) {
    opened.value = "";
    return;
  }
  opened.value = trainNo;
  stops.value = [];
  stopsError.value = "";
  try {
    const result = await railStore.train(system.value, trainNo, date.value);
    if (opened.value === trainNo) stops.value = result.stops;
  } catch (err) {
    if (opened.value === trainNo) stopsError.value = (err as Error).message;
  }
}

// ---------- 車站看板
const board = ref<BoardEntry[]>([]);

watch(system, loadStations);
// 查今天以外的日期時，不沿用現在時刻過濾
watch(date, (value) => (after.value = value === today ? taipeiNow().time : "00:00"));
watch([system, tab, from, to, date], () => {
  reset();
  if (tab.value === "board" && from.value) load();
});

onMounted(async () => {
  await loadStations();
  // 從收藏或最近查詢進來時直接查
  if (tab.value === "board" ? from.value : ready.value) load();
});
</script>

<template>
  <div class="page page-narrow">
    <TopBar title="台鐵・高鐵" back="history" />

    <SegmentedControl
      :model-value="system"
      label="鐵路系統"
      :options="[
        { value: 'tra', label: '台鐵' },
        { value: 'thsr', label: '高鐵' }
      ]"
      @update:model-value="router.replace({ query: { sys: $event } })"
    />
    <SegmentedControl
      v-if="system === 'tra'"
      class="gap"
      :model-value="tab"
      label="查詢方式"
      :options="[
        { value: 'timetable', label: '起訖時刻' },
        { value: 'board', label: '車站看板' }
      ]"
      @update:model-value="update({ tab: $event })"
    />

    <div v-if="stationError" class="card gap">
      <StateBlock tone="error" :message="stationError" action="重試" @action="loadStations" />
    </div>
    <div v-else-if="!stations.length" class="card gap"><SkeletonList :rows="2" /></div>
    <form v-else class="card gap form" @submit.prevent="load">
      <StationPicker
        :label="tab === 'board' ? '車站' : '出發站'"
        :model-value="from"
        :stations="stations"
        :common="COMMON_STATIONS[system]"
        @update:model-value="update({ from: $event })"
      />
      <template v-if="tab === 'timetable'">
        <button
          type="button"
          class="btn btn-outline"
          :disabled="!from && !to"
          @click="update({ from: to, to: from })"
        >
          <AppIcon name="swap" :size="20" />起訖互換
        </button>
        <StationPicker
          label="到達站"
          :model-value="to"
          :stations="stations"
          :common="COMMON_STATIONS[system]"
          @update:model-value="update({ to: $event })"
        />
        <div class="when">
          <label>
            日期
            <input v-model="date" class="input" type="date" :min="today" :max="maxDate" required />
          </label>
          <label>
            出發時間之後
            <input v-model="after" class="input" type="time" />
          </label>
        </div>
        <button type="submit" class="btn btn-primary btn-block" :disabled="!ready || loading">
          查詢班次
        </button>
        <p v-if="from && from === to" class="error-text" role="alert">起訖站不可相同</p>
      </template>
    </form>

    <div v-if="from && stations.length" class="stars">
      <span v-if="tab === 'timetable' && ready" class="star-row">
        收藏區間
        <FavoriteStar
          type="rail-od"
          :item-key="railKey(system, from, to)"
          :label="`${RAIL_LABELS[system]} ${nameOf(from)} → ${nameOf(to)}`"
        />
      </span>
      <span class="star-row">
        收藏{{ nameOf(from) }}站
        <FavoriteStar
          type="rail-station"
          :item-key="railKey(system, from)"
          :label="`${RAIL_LABELS[system]} ${nameOf(from)}站`"
        />
      </span>
    </div>

    <div v-if="loading || error || searched" class="card gap" aria-live="polite">
      <DataFreshness
        v-if="tab === 'board'"
        :meta="meta"
        :freshness="freshness"
        refreshable
        @refresh="load"
      />
      <SkeletonList v-if="loading" />
      <StateBlock v-else-if="error" tone="error" :message="error" action="重試" @action="load" />

      <template v-else-if="tab === 'board'">
        <StateBlock v-if="!board.length" icon="train" message="目前沒有即將進站的列車" />
        <ul v-else class="list">
          <li v-for="item in board" :key="item.train_no" class="trip">
            <span class="time">{{ item.scheduled }}</span>
            <span class="info">
              {{ item.train_type }} {{ item.train_no }} 次
              <span class="muted">往 {{ item.destination }}</span>
            </span>
            <span class="tag" :class="{ late: item.cancelled || item.delay_minutes > 0 }">
              {{ item.cancelled ? "取消" : delayText(item.delay_minutes) }}
            </span>
          </li>
        </ul>
      </template>

      <template v-else>
        <p class="muted small">
          以下為表定時刻<template v-if="delayAvailable">，標示「晚／準點」者為即時回報</template>。
        </p>
        <StateBlock
          v-if="!shown.length"
          icon="train"
          :message="trains.length ? '這個時間之後沒有班次' : '當日沒有直達班次'"
        />
        <ul v-else class="list">
          <li v-for="trip in shown" :key="trip.train_no">
            <button
              type="button"
              class="trip trip-button"
              :aria-expanded="opened === trip.train_no"
              @click="toggleStops(trip.train_no)"
            >
              <span class="time">
                {{ trip.departure }} → {{ trip.arrival }}<sup v-if="trip.next_day">+1</sup>
              </span>
              <span class="info">
                {{ trip.train_type }} {{ trip.train_no }} 次
                <span class="muted">{{ trip.minutes }} 分・往 {{ trip.destination }}</span>
              </span>
              <span v-if="trip.suspended" class="tag late">停駛</span>
              <span
                v-else-if="trip.delay_minutes !== null"
                class="tag"
                :class="{ late: trip.delay_minutes > 0 }"
              >
                {{ delayText(trip.delay_minutes) }}
              </span>
            </button>
            <div v-if="opened === trip.train_no" class="stops">
              <StateBlock v-if="stopsError" tone="error" :message="stopsError" />
              <SkeletonList v-else-if="!stops.length" :rows="3" />
              <ol v-else>
                <li
                  v-for="stop in stops"
                  :key="stop.id"
                  :class="{ mine: [from, to].includes(stop.id) }"
                >
                  <span>{{ stop.name }}</span>
                  <span class="muted">{{ stop.departure || stop.arrival }}</span>
                </li>
              </ol>
            </div>
          </li>
        </ul>
      </template>
    </div>

    <div v-if="connections.length" class="card gap">
      <h2 class="section-title">接駁</h2>
      <div v-for="item in connections" :key="item.id" class="connection">
        <span>{{ item.name }}站</span>
        <router-link
          v-if="item.metroName && settings.flags.metro"
          class="btn btn-outline"
          :to="'/metro/station/' + encodeURIComponent(item.metroName)"
        >
          捷運{{ item.metroName }}
        </router-link>
        <router-link
          v-if="item.bike"
          class="btn btn-outline"
          :to="{ path: '/nearby', query: item.bike }"
        >
          附近 YouBike
        </router-link>
      </div>
    </div>

    <p class="muted small">
      票價、餘票與訂票請至
      <a :href="TICKET_URLS[system]" target="_blank" rel="noopener noreferrer">
        {{ RAIL_LABELS[system] }}官方購票網站</a
      >。
      <router-link :to="{ path: '/alerts', query: { type: system } }">
        查看{{ RAIL_LABELS[system] }}公告
      </router-link>
    </p>
  </div>
</template>

<style scoped>
.gap {
  margin-top: var(--space-3);
}

.form {
  display: grid;
  gap: var(--space-2);
}

.when {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: var(--space-2);
}

.when label {
  display: grid;
  gap: var(--space-1);
  font-size: var(--font-sm);
  font-weight: 700;
}

.connection {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) 0;
}

.connection span {
  flex: 1;
}

.stars {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-3);
  margin-top: var(--space-2);
}

.star-row {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--font-sm);
}

.trip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-3);
  width: 100%;
  min-height: 56px;
  padding: var(--space-2) var(--space-1);
  border-bottom: 1px solid var(--color-border);
}

.trip-button {
  border-width: 0 0 1px;
  background: none;
  color: var(--color-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.time {
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.info {
  flex: 1;
  min-width: 140px;
  display: flex;
  flex-direction: column;
  font-size: var(--font-sm);
}

.tag {
  font-size: var(--font-sm);
  font-weight: 700;
}

.tag.late,
.error-text {
  color: var(--color-danger-text);
}

.stops ol {
  list-style: none;
  padding: var(--space-2) var(--space-3);
  margin: 0;
  background: var(--color-surface-2);
}

.stops li {
  display: flex;
  justify-content: space-between;
  padding: 4px 0;
}

.stops li.mine {
  font-weight: 800;
}

.small {
  font-size: var(--font-sm);
}
</style>
