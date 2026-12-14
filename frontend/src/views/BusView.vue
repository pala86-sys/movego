<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import AppIcon from "@/components/AppIcon.vue";
import DataFreshness from "@/components/DataFreshness.vue";
import FavoriteStar from "@/components/FavoriteStar.vue";
import SegmentedControl from "@/components/SegmentedControl.vue";
import SkeletonList from "@/components/SkeletonList.vue";
import StateBlock from "@/components/StateBlock.vue";
import StatusBadge from "@/components/StatusBadge.vue";
import TopBar from "@/components/TopBar.vue";
import { useFreshness } from "@/composables/useFreshness";
import { useBusStore } from "@/stores/bus";
import { useRecentQueriesStore } from "@/stores/recentQueries";
import { displayStatus } from "@/utils/freshness";
import { itemLocation } from "@/utils/navigation";

const busStore = useBusStore();
const recentStore = useRecentQueriesStore();
const route = useRoute();
const router = useRouter();

const keyword = ref("");
const direction = ref<"outbound" | "inbound">("outbound");
const hasSearched = ref(false);
const freshness = useFreshness(
  () => busStore.routeMeta,
  () => busStore.refreshRoute()
);

// 目前開啟的路線寫在網址上（/bus?route=…），收藏與最近查詢才能直接打開
const routeId = computed(() => (route.query.route as string | undefined) ?? "");

async function syncRoute() {
  const id = routeId.value;
  if (!id) {
    busStore.clearRoute();
    return;
  }
  direction.value = "outbound";
  await busStore.loadRoute(id);
  const loaded = busStore.currentRoute;
  if (loaded && loaded.id === id) recentStore.add("bus-route", id, `${loaded.name} 公車`);
}

onMounted(syncRoute);
watch(routeId, () => {
  if (route.path === "/bus") syncRoute();
});

// 改成手動送出才查詢（按 Enter 或搜尋按鈕），而不是打字就搜，
// 避免打「611」的過程中「6」「61」「611」各自觸發一次 TDX 呼叫，浪費免費額度。
function onSearch() {
  if (!keyword.value.trim()) return;
  hasSearched.value = true;
  busStore.search(keyword.value);
}

const current = computed(() => busStore.currentRoute);
const leg = computed(() => current.value?.[direction.value] ?? null);
const directionOptions = computed(() =>
  (["outbound", "inbound"] as const).map((value) => ({
    value,
    label: value === "outbound" ? "去程" : "返程",
    sub: current.value ? `往 ${current.value[value].to}` : ""
  }))
);
</script>

<template>
  <div class="page" :class="{ 'has-route': routeId }">
    <TopBar title="公車路線查詢" />

    <div class="split">
      <section class="search-pane" aria-label="路線搜尋">
        <form class="search-row" @submit.prevent="onSearch">
          <input
            v-model="keyword"
            class="input"
            type="search"
            inputmode="search"
            aria-label="公車號碼"
            placeholder="請輸入公車號碼"
          />
          <button class="btn" type="submit" :disabled="!keyword.trim()">
            <AppIcon name="search" :size="20" />搜尋
          </button>
        </form>

        <div class="card results" aria-live="polite">
          <SkeletonList v-if="busStore.searching" />
          <StateBlock
            v-else-if="busStore.searchError"
            tone="error"
            :message="busStore.searchError"
            action="重試"
            @action="onSearch"
          />
          <StateBlock v-else-if="!hasSearched" icon="bus" message="輸入路線號碼後按搜尋" />
          <StateBlock
            v-else-if="busStore.searchResults.length === 0"
            message="找不到符合的公車路線"
          />
          <ul v-else class="list">
            <li v-for="item in busStore.searchResults" :key="item.id">
              <router-link
                class="list-item"
                :class="{ selected: item.id === routeId }"
                :to="itemLocation('bus-route', item.id)"
              >
                <span>
                  <span class="item-title">{{ item.name }}</span>
                  <span class="item-sub">
                    {{ item.from_ }} → {{ item.to }} ‧ {{ item.operator }}
                  </span>
                </span>
                <AppIcon name="forward" />
              </router-link>
            </li>
          </ul>
        </div>
      </section>

      <section class="detail-pane" aria-label="路線內容">
        <button
          v-if="routeId"
          class="btn btn-outline back-to-search"
          type="button"
          @click="router.push('/bus')"
        >
          <AppIcon name="back" :size="20" />返回搜尋
        </button>

        <div v-if="busStore.loading" class="card"><SkeletonList :rows="6" /></div>
        <div v-else-if="busStore.error" class="card">
          <StateBlock tone="error" :message="busStore.error" action="重試" @action="syncRoute" />
        </div>

        <div v-else-if="current && leg" class="card">
          <div class="route-header">
            <div>
              <h2 class="route-number">{{ current.name }}</h2>
              <p class="muted">{{ leg.from_ }} → {{ leg.to }} ‧ {{ current.operator }}</p>
            </div>
            <FavoriteStar type="bus-route" :item-key="current.id" :label="current.name + ' 公車'" />
          </div>

          <SegmentedControl v-model="direction" :options="directionOptions" label="行駛方向" />

          <DataFreshness
            :meta="busStore.routeMeta"
            :freshness="freshness"
            refreshable
            @refresh="busStore.refreshRoute()"
          />

          <ol class="stops">
            <li v-for="(stop, index) in leg.stops" :key="index + stop.stop_name">
              <router-link class="stop-name" :to="itemLocation('stop', stop.stop_name)">
                {{ stop.stop_name }}
              </router-link>
              <StatusBadge
                :status="displayStatus(stop.status, freshness)"
                :show-mock-tag="stop.is_mock"
              />
            </li>
          </ol>
        </div>

        <div v-else class="card placeholder">
          <StateBlock icon="route" message="選擇一條路線，查看沿途站牌與到站資訊" />
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.search-row {
  display: flex;
  gap: var(--space-2);
}

.search-row .input {
  flex: 1;
  min-width: 0;
}

.search-row .btn {
  flex-shrink: 0;
}

.results {
  margin-top: var(--space-3);
}

.list-item.selected {
  background: var(--color-primary-soft);
}

.route-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
}

.route-header p {
  margin: 0 0 var(--space-3);
  font-size: var(--font-sm);
}

.route-number {
  font-size: var(--font-2xl);
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.stops {
  list-style: none;
  margin: 0 0 0 8px;
  padding: 0 0 0 20px;
  border-left: 3px solid var(--color-primary);
}

.stops li {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-height: 48px;
  border-bottom: 1px solid var(--color-border);
}

.stops li:last-child {
  border-bottom: none;
}

.stops li::before {
  content: "";
  position: absolute;
  left: -27px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: var(--color-surface);
  border: 2px solid var(--color-primary);
}

.stop-name {
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0;
  min-height: 44px;
  overflow-wrap: anywhere;
}

.back-to-search {
  margin-bottom: var(--space-3);
}

/* 手機一次只顯示一欄；平板以上左右並列 */
@media (max-width: 767px) {
  .has-route .search-pane,
  .page:not(.has-route) .detail-pane {
    display: none;
  }
}

@media (min-width: 768px) {
  .back-to-search {
    display: none;
  }
}
</style>
