<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRouter } from "vue-router";

import DataFreshness from "@/components/DataFreshness.vue";
import LeafletMap from "@/components/LeafletMap.vue";
import TopBar from "@/components/TopBar.vue";
import { useFreshness } from "@/composables/useFreshness";
import { useGeolocation } from "@/composables/useGeolocation";
import { useBikeStore } from "@/stores/bike";
import { useParkingStore } from "@/stores/parking";
import { useSettingsStore } from "@/stores/settings";
import { useStopStore } from "@/stores/stop";

const COOLDOWN_MS = 60000;

const stopStore = useStopStore();
const parkingStore = useParkingStore();
const bikeStore = useBikeStore();
const settings = useSettingsStore();
const router = useRouter();
const stopFreshness = useFreshness(() => stopStore.nearbyMeta);
const parkingFreshness = useFreshness(() => parkingStore.meta);
const bikeFreshness = useFreshness(() => bikeStore.meta);
const { coords, status, request } = useGeolocation();
// 附近停車場／YouBike 各自用獨立的一份定位狀態，避免跟附近站牌共用同一個 coords watch，
// 導致按其中一顆按鈕時意外把其他區塊的 TDX 額度也一起打掉。
const {
  coords: parkingCoords,
  status: parkingLocateStatus,
  request: requestParkingLocation
} = useGeolocation();
const {
  coords: bikeCoords,
  status: bikeLocateStatus,
  request: requestBikeLocation
} = useGeolocation();

const TAIPEI_STATION = { lat: 25.0478, lng: 121.517 };
const center = computed(() => coords.value ?? TAIPEI_STATION);
const isRealData = computed(() => stopStore.nearbyStops.some((s) => s.distance_meters !== null));

// 每秒更新一次，讓「冷卻中」的秒數顯示會跳動；只是給使用者看的倒數，實際節流邏輯在 store 裡
const nowTick = ref(Date.now());
let tickTimer: ReturnType<typeof setInterval> | undefined;

const cooldownRemainingSec = computed(() => {
  if (stopStore.lastNearbyFetchAt === null) return 0;
  const remaining = COOLDOWN_MS - (nowTick.value - stopStore.lastNearbyFetchAt);
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
});

const parkingCooldownRemainingSec = computed(() => {
  if (parkingStore.lastFetchAt === null) return 0;
  const remaining = COOLDOWN_MS - (nowTick.value - parkingStore.lastFetchAt);
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
});

const bikeCooldownRemainingSec = computed(() => {
  if (bikeStore.lastFetchAt === null) return 0;
  const remaining = COOLDOWN_MS - (nowTick.value - bikeStore.lastFetchAt);
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
});

onMounted(() => {
  // 不在這裡自動抓取：附近站牌／附近停車場都只在使用者按按鈕時才會打 API，避免一進頁面就消耗 TDX 額度
  tickTimer = setInterval(() => (nowTick.value = Date.now()), 1000);
});

onUnmounted(() => {
  if (tickTimer) clearInterval(tickTimer);
});

function onLocate() {
  if (cooldownRemainingSec.value > 0) return;
  request();
}

watch(coords, (value) => {
  if (value) stopStore.loadNearby(value.lat, value.lng);
});

function onSearchParking() {
  if (parkingCooldownRemainingSec.value > 0) return;
  // 如果已經定位過（不管是附近站牌那顆按鈕還是這裡自己），直接沿用，不用再跳一次權限詢問
  const known = coords.value ?? parkingCoords.value;
  if (known) {
    parkingStore.loadNearby(known.lat, known.lng);
  } else {
    // 還沒定位過：先要求定位，拿到座標後由下面的 watch 接著查停車場，
    // 避免像之前那樣悄悄用台北車站當預設值，查出離使用者實際位置很遠的結果。
    requestParkingLocation();
  }
}

watch(parkingCoords, (value) => {
  if (value) parkingStore.loadNearby(value.lat, value.lng);
});

function onSearchBike() {
  if (bikeCooldownRemainingSec.value > 0) return;
  const known = coords.value ?? bikeCoords.value ?? parkingCoords.value;
  if (known) {
    bikeStore.loadNearby(known.lat, known.lng);
  } else {
    requestBikeLocation();
  }
}

watch(bikeCoords, (value) => {
  if (value) bikeStore.loadNearby(value.lat, value.lng);
});

function bikeRentClass(availableRent: number | null): string {
  if (availableRent === null) return "spaces-unknown";
  if (availableRent === 0) return "spaces-full";
  if (availableRent <= 3) return "spaces-low";
  return "spaces-ok";
}

function openStop(id: string) {
  const stop = stopStore.nearbyStops.find((s) => s.id === id);
  if (!stop) return;
  if (stop.type === "metro") router.push({ path: "/metro", query: { to: stop.name } });
  else router.push({ path: "/stop/" + encodeURIComponent(stop.name) });
}

function spacesLabel(availableSpaces: number | null, totalSpaces: number | null): string {
  if (availableSpaces === null || totalSpaces === null) return "無即時資料";
  return `剩 ${availableSpaces} / ${totalSpaces} 位`;
}

function spacesClass(availableSpaces: number | null): string {
  if (availableSpaces === null) return "spaces-unknown";
  if (availableSpaces === 0) return "spaces-full";
  if (availableSpaces <= 10) return "spaces-low";
  return "spaces-ok";
}
</script>

<template>
  <div class="page">
    <TopBar title="附近站牌" />

    <button
      class="btn locate-btn"
      type="button"
      :disabled="cooldownRemainingSec > 0"
      @click="onLocate"
    >
      📍
      {{
        status === "loading"
          ? "定位中…"
          : cooldownRemainingSec > 0
            ? `請稍候 ${cooldownRemainingSec} 秒再更新`
            : "查詢附近站牌"
      }}
    </button>
    <div v-if="status === 'denied'" class="hint-text">
      無法取得定位權限，顯示台北車站周邊做為預設位置
    </div>
    <div v-else-if="status === 'unsupported'" class="hint-text">
      此裝置不支援定位，顯示台北車站周邊做為預設位置
    </div>
    <div v-else-if="cooldownRemainingSec > 0" class="hint-text">
      為了不超過即時資料查詢限制，更新頻率限制在 60 秒一次
    </div>

    <div class="map-wrap">
      <LeafletMap :stops="stopStore.nearbyStops" :center="center" @select="openStop" />
    </div>

    <div class="section-title">
      附近站牌清單{{ isRealData ? "" : stopStore.lastNearbyFetchAt ? "（模擬資料）" : "" }}
    </div>
    <DataFreshness :meta="stopStore.nearbyMeta" :freshness="stopFreshness" />
    <div v-if="stopStore.error" class="error-hint">{{ stopStore.error }}</div>
    <div v-else class="card">
      <div v-if="stopStore.lastNearbyFetchAt === null" class="empty-hint">
        按上方「查詢附近站牌」開始查詢
      </div>
      <div v-else-if="stopStore.nearbyStops.length === 0" class="empty-hint">附近沒有找到站牌</div>
      <div
        v-for="stop in stopStore.nearbyStops"
        :key="stop.id"
        class="list-item"
        @click="openStop(stop.id)"
      >
        <span>{{ stop.type === "metro" ? "🚇" : "🚌" }} {{ stop.name }}</span>
        <span v-if="stop.distance_meters !== null" class="distance"
          >{{ stop.distance_meters }} 公尺</span
        >
        <span v-else class="arrow">›</span>
      </div>
    </div>

    <template v-if="settings.flags.nearbyParking">
      <div class="section-title">附近停車場</div>
      <button
        class="btn btn-outline locate-btn"
        type="button"
        :disabled="parkingCooldownRemainingSec > 0"
        @click="onSearchParking"
      >
        🅿️
        {{
          parkingLocateStatus === "loading" || parkingStore.loading
            ? "定位查詢中…"
            : parkingCooldownRemainingSec > 0
              ? `請稍候 ${parkingCooldownRemainingSec} 秒再更新`
              : "查詢附近停車場"
        }}
      </button>
      <div v-if="parkingLocateStatus === 'denied'" class="hint-text">
        無法取得定位權限，請開啟定位權限後再試一次
      </div>
      <div v-else-if="parkingLocateStatus === 'unsupported'" class="hint-text">
        此裝置不支援定位
      </div>
      <div v-else-if="parkingCooldownRemainingSec > 0" class="hint-text">
        為了不超過即時資料查詢限制，更新頻率限制在 60 秒一次
      </div>

      <DataFreshness :meta="parkingStore.meta" :freshness="parkingFreshness" />
      <div v-if="parkingStore.error" class="error-hint">{{ parkingStore.error }}</div>
      <div v-else class="card">
        <div v-if="parkingStore.lastFetchAt === null" class="empty-hint">
          按上方按鈕查詢附近停車場剩餘車位
        </div>
        <div v-else-if="parkingStore.lots.length === 0" class="empty-hint">附近沒有找到停車場</div>
        <div v-for="lot in parkingStore.lots" :key="lot.id" class="list-item parking-item">
          <div class="parking-info">
            <div class="parking-name">{{ lot.name }}</div>
            <div class="parking-address">{{ lot.address }}</div>
          </div>
          <div class="parking-meta">
            <span class="spaces" :class="spacesClass(lot.available_spaces)">
              {{ spacesLabel(lot.available_spaces, lot.total_spaces) }}
            </span>
            <span v-if="lot.distance_meters !== null" class="distance"
              >{{ lot.distance_meters }} 公尺</span
            >
          </div>
        </div>
      </div>
    </template>

    <template v-if="settings.flags.nearbyYoubike">
      <div class="section-title">附近 YouBike</div>
      <button
        class="btn btn-outline locate-btn"
        type="button"
        :disabled="bikeCooldownRemainingSec > 0"
        @click="onSearchBike"
      >
        🚲
        {{
          bikeLocateStatus === "loading" || bikeStore.loading
            ? "定位查詢中…"
            : bikeCooldownRemainingSec > 0
              ? `請稍候 ${bikeCooldownRemainingSec} 秒再更新`
              : "查詢附近 YouBike"
        }}
      </button>
      <div v-if="bikeLocateStatus === 'denied'" class="hint-text">
        無法取得定位權限，請開啟定位權限後再試一次
      </div>
      <div v-else-if="bikeLocateStatus === 'unsupported'" class="hint-text">此裝置不支援定位</div>
      <div v-else-if="bikeCooldownRemainingSec > 0" class="hint-text">
        為了不超過即時資料查詢限制，更新頻率限制在 60 秒一次
      </div>

      <DataFreshness :meta="bikeStore.meta" :freshness="bikeFreshness" />
      <div v-if="bikeStore.error" class="error-hint">{{ bikeStore.error }}</div>
      <div v-else class="card">
        <div v-if="bikeStore.lastFetchAt === null" class="empty-hint">
          按上方按鈕查詢附近 YouBike 站點
        </div>
        <div v-else-if="bikeStore.stations.length === 0" class="empty-hint">
          附近沒有找到 YouBike 站點
        </div>
        <div v-for="station in bikeStore.stations" :key="station.id" class="list-item parking-item">
          <div class="parking-info">
            <div class="parking-name">{{ station.name }}</div>
            <div class="parking-address">{{ station.address }}</div>
          </div>
          <div class="parking-meta">
            <span v-if="station.status !== '正常'" class="spaces spaces-unknown">{{
              station.status
            }}</span>
            <template v-else>
              <span class="spaces" :class="bikeRentClass(station.available_rent)">
                可借 {{ station.available_rent ?? "—" }}
              </span>
              <span
                v-if="
                  station.available_rent_general !== null ||
                  station.available_rent_electric !== null
                "
                class="bike-detail"
              >
                一般 {{ station.available_rent_general ?? "—" }} ／ 電輔
                {{ station.available_rent_electric ?? "—" }}
              </span>
              <span class="bike-detail">可還 {{ station.available_return ?? "—" }}</span>
            </template>
            <span v-if="station.distance_meters !== null" class="distance"
              >{{ station.distance_meters }} 公尺</span
            >
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.locate-btn {
  width: 100%;
  margin-bottom: 8px;
}

.hint-text {
  font-size: 13px;
  color: var(--color-text-muted);
  text-align: center;
  margin-bottom: 10px;
}

.map-wrap {
  margin-bottom: 6px;
}

.distance {
  color: var(--color-primary);
  font-weight: 700;
  font-size: 14px;
  white-space: nowrap;
}

.arrow {
  color: var(--color-text-muted);
}

.parking-item {
  align-items: flex-start;
  cursor: default;
}

.parking-info {
  flex: 1;
  min-width: 0;
}

.parking-name {
  font-weight: 700;
  font-size: 15px;
}

.parking-address {
  font-size: 12px;
  color: var(--color-text-muted);
  margin-top: 2px;
}

.bike-detail {
  font-size: 12px;
  color: var(--color-text-muted);
  white-space: nowrap;
}

.parking-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  flex-shrink: 0;
}

.spaces {
  font-size: 14px;
  font-weight: 800;
  white-space: nowrap;
}

.spaces-ok {
  color: var(--color-success);
}

.spaces-low {
  color: var(--color-warning);
}

.spaces-full {
  color: var(--color-danger);
}

.spaces-unknown {
  color: var(--color-text-muted);
  font-weight: 600;
}
</style>
