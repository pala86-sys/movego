<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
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
import { useRemindersStore } from "@/stores/reminders";
import { useToastStore } from "@/stores/toast";
import type { BusDirectionKey } from "@/types";
import { MAX_REMINDERS } from "@/utils/reminder";
import { displayStatus } from "@/utils/freshness";
import { busStopKey, itemLocation } from "@/utils/navigation";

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

// 目前開啟的路線寫在網址上（/bus?route=…&dir=…&stop=…），收藏與最近查詢才能直接打開
const routeId = computed(() => (route.query.route as string | undefined) ?? "");
const followed = computed(() => (route.query.stop as string | undefined) ?? "");
const queryDirection = computed<BusDirectionKey>(() =>
  route.query.dir === "inbound" ? "inbound" : "outbound"
);
const opened = ref("");
const stopList = ref<HTMLOListElement | null>(null);

function remember() {
  const loaded = busStore.currentRoute;
  if (!loaded || loaded.id !== routeId.value) return;
  recentStore.add("bus-route", loaded.id, `${loaded.name} 公車`, undefined, {
    direction: direction.value,
    stop: followed.value || undefined
  });
}

async function scrollToFollowed() {
  await nextTick();
  stopList.value?.querySelector(".followed")?.scrollIntoView({ block: "center" });
}

async function syncRoute() {
  const id = routeId.value;
  opened.value = "";
  direction.value = queryDirection.value;
  if (!id) {
    busStore.clearRoute();
    return;
  }
  if (busStore.currentRoute?.id !== id) await busStore.loadRoute(id);
  remember();
  scrollToFollowed();
}

onMounted(syncRoute);
watch([routeId, queryDirection, followed], () => {
  if (route.path === "/bus") syncRoute();
});

function setDirection(value: BusDirectionKey) {
  // 換方向後原本關注的站牌不一定存在，網址只保留路線與方向
  router.replace({ path: "/bus", query: { route: routeId.value, dir: value } });
}

// ---------- 站牌操作：收藏指定方向站牌、到站提醒
const reminders = useRemindersStore();
const toast = useToastStore();
const stopLabel = (stop: string) => `${busStore.currentRoute?.name} 往 ${leg.value?.to}・${stop}`;
const reminderFor = (stop: string) =>
  reminders.find({ routeId: routeId.value, direction: direction.value, stop });

function setReminder(stop: string, minutes: number) {
  const added = reminders.add({
    routeId: routeId.value,
    direction: direction.value,
    stop,
    routeName: `${busStore.currentRoute?.name} 公車`,
    minutes,
    createdAt: Date.now()
  });
  toast.show({
    message: added
      ? `已設定：「${stop}」剩 ${minutes} 分鐘內提醒（需保持 App 開啟）`
      : `最多同時設定 ${MAX_REMINDERS} 個提醒`
  });
}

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
        <div v-if="reminders.items.length" class="card reminder-list">
          <p class="muted hint">到站提醒只在 App 開啟且位於前景時運作。</p>
          <div
            v-for="r in reminders.items"
            :key="r.routeId + r.direction + r.stop"
            class="reminder"
          >
            <span>
              <AppIcon name="bell" :size="16" />
              {{ r.routeName }}・{{ r.stop }}（{{ r.minutes }} 分）
            </span>
            <button type="button" class="btn btn-outline" @click="reminders.remove(r)">取消</button>
          </div>
        </div>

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

          <SegmentedControl
            :model-value="direction"
            :options="directionOptions"
            label="行駛方向"
            @update:model-value="setDirection"
          />

          <DataFreshness
            :meta="busStore.routeMeta"
            :freshness="freshness"
            refreshable
            @refresh="busStore.refreshRoute()"
          />

          <p class="muted hint">點站牌名稱可收藏或設定到站提醒。</p>
          <ol ref="stopList" class="stops">
            <li
              v-for="(stop, index) in leg.stops"
              :key="index + stop.stop_name"
              :class="{ followed: stop.stop_name === followed }"
            >
              <div class="stop-row">
                <button
                  type="button"
                  class="stop-name"
                  :aria-expanded="opened === stop.stop_name"
                  @click="opened = opened === stop.stop_name ? '' : stop.stop_name"
                >
                  {{ stop.stop_name }}
                  <AppIcon v-if="reminderFor(stop.stop_name)" name="bell" :size="16" />
                </button>
                <StatusBadge
                  :status="displayStatus(stop.status, freshness)"
                  :show-mock-tag="stop.is_mock"
                />
              </div>
              <div v-if="opened === stop.stop_name" class="stop-actions">
                <FavoriteStar
                  type="bus-stop"
                  :item-key="busStopKey(current.id, direction, stop.stop_name)"
                  :label="stopLabel(stop.stop_name)"
                />
                <router-link class="link" :to="itemLocation('stop', stop.stop_name)">
                  所有路線
                </router-link>
                <template v-if="reminderFor(stop.stop_name)">
                  <button
                    type="button"
                    class="btn btn-outline"
                    @click="reminders.remove({ routeId, direction, stop: stop.stop_name })"
                  >
                    取消提醒（{{ reminderFor(stop.stop_name)!.minutes }} 分）
                  </button>
                </template>
                <template v-else>
                  <span class="muted">提前提醒：</span>
                  <button
                    v-for="minutes in [3, 5, 10]"
                    :key="minutes"
                    type="button"
                    class="btn btn-outline"
                    @click="setReminder(stop.stop_name, minutes)"
                  >
                    {{ minutes }} 分
                  </button>
                </template>
              </div>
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
  border-bottom: 1px solid var(--color-border);
}

.stops li.followed {
  background: var(--color-primary-soft);
}

.stop-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-height: 48px;
}

.stop-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  padding-bottom: var(--space-2);
  font-size: var(--font-sm);
}

.hint {
  font-size: var(--font-sm);
  margin: var(--space-2) 0;
}

.reminder-list {
  margin-bottom: var(--space-3);
}

.reminder {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.stops li:last-child {
  border-bottom: none;
}

.stops li::before {
  content: "";
  position: absolute;
  left: -27px;
  top: 19px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: var(--color-surface);
  border: 2px solid var(--color-primary);
}

.stop-name {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex: 1;
  min-width: 0;
  min-height: 44px;
  padding: 0;
  border: none;
  background: none;
  color: inherit;
  font-size: var(--font-md);
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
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
