<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";

import AppIcon from "@/components/AppIcon.vue";
import DataFreshness from "@/components/DataFreshness.vue";
import SkeletonList from "@/components/SkeletonList.vue";
import StateBlock from "@/components/StateBlock.vue";
import StatusBadge from "@/components/StatusBadge.vue";
import TopBar from "@/components/TopBar.vue";
import { computeCustomRouteStats } from "@/composables/useCustomRouteStats";
import { useFreshness } from "@/composables/useFreshness";
import { useCustomRoutesStore } from "@/stores/customRoutes";
import { useFavoritesStore } from "@/stores/favorites";
import { useMetroStore } from "@/stores/metro";
import { useRecentQueriesStore } from "@/stores/recentQueries";
import { useSettingsStore } from "@/stores/settings";
import { useStopStore } from "@/stores/stop";
import { debounce } from "@/utils/debounce";
import { displayStatus } from "@/utils/freshness";
import type { IconName } from "@/utils/icons";
import { ITEM_ICONS, itemLocation } from "@/utils/navigation";

const router = useRouter();
const metroStore = useMetroStore();
const settings = useSettingsStore();
const stopStore = useStopStore();
const favoritesStore = useFavoritesStore();
const recentStore = useRecentQueriesStore();
const customRoutesStore = useCustomRoutesStore();

// ---------- 搜尋
const keyword = ref("");
const searched = ref(false);
const searching = ref(false);

// 站牌搜尋結果會連到站牌詳情（顯示公車路線），所以跟著「公車」開關走
const visibleMetroResults = computed(() => (settings.flags.metro ? metroStore.stationResults : []));
const visibleStopResults = computed(() => (settings.flags.bus ? stopStore.searchResults : []));

const runSearch = debounce(async (value: string) => {
  if (!value.trim()) {
    searched.value = false;
    return;
  }
  searching.value = true;
  searched.value = true;
  await Promise.all([
    settings.flags.metro ? metroStore.searchStations(value) : Promise.resolve(),
    settings.flags.bus ? stopStore.search(value) : Promise.resolve()
  ]);
  searching.value = false;
}, 300);

function goToStation(name: string) {
  recentStore.add("metro-station", name, name);
  router.push(itemLocation("metro-station", name));
}

function goToStop(name: string) {
  recentStore.add("stop", name, name);
  router.push(itemLocation("stop", name));
}

// ---------- 快捷入口：只列出實際可用的功能
const shortcuts = computed(() => {
  const list: { to: string; label: string; icon: IconName }[] = [];
  const flags = settings.flags;
  if (flags.metro) list.push({ to: "/metro", label: "捷運", icon: "metro" });
  if (flags.bus) list.push({ to: "/bus", label: "公車", icon: "bus" });
  if (flags.nearby) {
    list.push({ to: "/nearby", label: "附近站牌", icon: "nearby" });
    if (flags.nearbyYoubike) list.push({ to: "/nearby?tab=bike", label: "YouBike", icon: "bike" });
    if (flags.nearbyParking)
      list.push({ to: "/nearby?tab=parking", label: "停車場", icon: "parking" });
  }
  return list;
});

// ---------- 我的通勤
const commutes = computed(() => customRoutesStore.items.slice(0, 3));
const commuteMinutes = (id: string) => {
  const item = customRoutesStore.byId(id);
  if (!item || !metroStore.lines.length) return null;
  return computeCustomRouteStats(item.legs, metroStore.lines).estimatedMinutes;
};

// ---------- 收藏站牌即時資訊：只查最新收藏的一站，控制 TDX 額度
const favoriteStop = computed(() =>
  settings.flags.bus ? (favoritesStore.byType("stop")[0]?.key ?? null) : null
);
const loadFavoriteStop = () => {
  if (favoriteStop.value) stopStore.loadArrivals(favoriteStop.value);
};
const freshness = useFreshness(() => stopStore.arrivalsMeta, loadFavoriteStop);
const arrivals = computed(() =>
  stopStore.arrivals?.stop_name === favoriteStop.value ? stopStore.arrivals : null
);

const favoritePreview = computed(() => favoritesStore.items.slice(0, 6));
const recentPreview = computed(() => recentStore.items.slice(0, 6));

onMounted(() => {
  if (customRoutesStore.items.length) metroStore.loadLines();
  loadFavoriteStop();
});
watch(favoriteStop, loadFavoriteStop);
</script>

<template>
  <div class="page">
    <TopBar title="MoveGo" subtitle="想去哪，就出發。">
      <router-link class="icon-btn" to="/settings" aria-label="設定">
        <AppIcon name="settings" />
      </router-link>
    </TopBar>

    <label class="search">
      <AppIcon name="search" />
      <span class="visually-hidden">搜尋捷運站或站牌</span>
      <input
        v-model="keyword"
        class="input"
        type="search"
        inputmode="search"
        placeholder="搜尋捷運站、站牌名稱"
        @input="runSearch(keyword)"
      />
    </label>

    <div v-if="searched" class="card results" aria-live="polite">
      <SkeletonList v-if="searching" />
      <StateBlock
        v-else-if="visibleMetroResults.length === 0 && visibleStopResults.length === 0"
        :tone="stopStore.error ? 'error' : 'empty'"
        :message="stopStore.error ?? '找不到符合的捷運站或站牌'"
      />
      <ul v-else class="list">
        <li v-for="item in visibleMetroResults" :key="'m-' + item.name">
          <button type="button" class="list-item" @click="goToStation(item.name)">
            <span class="item-main"><AppIcon name="metro" />{{ item.name }}</span>
            <span class="muted">捷運站</span>
          </button>
        </li>
        <li v-for="item in visibleStopResults" :key="'s-' + item.stop_name">
          <button type="button" class="list-item" @click="goToStop(item.stop_name)">
            <span class="item-main"><AppIcon name="nearby" />{{ item.stop_name }}</span>
            <span class="muted">公車站牌</span>
          </button>
        </li>
      </ul>
    </div>

    <nav v-if="shortcuts.length" class="shortcuts" aria-label="交通工具">
      <router-link v-for="item in shortcuts" :key="item.to" :to="item.to" class="shortcut">
        <AppIcon :name="item.icon" :size="26" />
        <span>{{ item.label }}</span>
      </router-link>
    </nav>

    <div class="split">
      <div>
        <section v-if="settings.flags.customRoutes">
          <h2 class="section-title">我的通勤</h2>
          <div class="card">
            <ul v-if="commutes.length" class="list">
              <li v-for="item in commutes" :key="item.id">
                <router-link class="list-item" :to="'/custom-routes/' + item.id">
                  <span class="item-main"><AppIcon name="route" />{{ item.name }}</span>
                  <span v-if="commuteMinutes(item.id)" class="muted">
                    預估 {{ commuteMinutes(item.id) }} 分
                  </span>
                </router-link>
              </li>
            </ul>
            <StateBlock v-else icon="route" message="把常走的捷運走法存起來，一打開就看得到">
              <router-link class="btn btn-outline" to="/custom-routes/new">新增路線</router-link>
            </StateBlock>
          </div>
        </section>

        <section v-if="settings.flags.bus">
          <h2 class="section-title">收藏站牌到站</h2>
          <div class="card">
            <template v-if="favoriteStop">
              <router-link class="link" :to="itemLocation('stop', favoriteStop)">
                {{ favoriteStop }}
              </router-link>
              <DataFreshness
                :meta="stopStore.arrivalsMeta"
                :freshness="arrivals ? freshness : null"
                refreshable
                @refresh="loadFavoriteStop"
              />
              <SkeletonList v-if="stopStore.arrivalsLoading" :rows="3" />
              <StateBlock
                v-else-if="stopStore.arrivalsError"
                tone="error"
                :message="stopStore.arrivalsError"
                action="重試"
                @action="loadFavoriteStop"
              />
              <ul v-else-if="arrivals" class="list">
                <li
                  v-for="item in arrivals.routes.slice(0, 4)"
                  :key="item.route_id + item.direction"
                >
                  <div class="list-item">
                    <span class="item-title">
                      {{ item.route_name }}
                      <span class="muted">{{ item.direction }}</span>
                    </span>
                    <StatusBadge
                      :status="displayStatus(item.status, freshness)"
                      :show-mock-tag="item.is_mock"
                    />
                  </div>
                </li>
              </ul>
            </template>
            <StateBlock v-else icon="star" message="收藏站牌後，這裡會顯示它的到站資訊" />
          </div>
        </section>
      </div>

      <div>
        <section v-if="settings.flags.nearby">
          <h2 class="section-title">附近交通</h2>
          <div class="card">
            <router-link class="list-item" to="/nearby">
              <span class="item-main">
                <AppIcon name="locate" />
                <span>
                  <span class="item-title">查看附近站牌</span>
                  <span class="item-sub">按下定位後才會取得你的位置</span>
                </span>
              </span>
              <AppIcon name="forward" />
            </router-link>
          </div>
        </section>

        <section v-if="settings.flags.favorites">
          <h2 class="section-title">常用收藏</h2>
          <div class="card">
            <StateBlock
              v-if="!favoritePreview.length"
              icon="star"
              message="尚未收藏任何路線或站牌"
            />
            <ul v-else class="list">
              <li v-for="item in favoritePreview" :key="item.type + item.key">
                <router-link class="list-item" :to="itemLocation(item.type, item.key)">
                  <span class="item-main">
                    <AppIcon :name="ITEM_ICONS[item.type]" />{{ item.label }}
                  </span>
                  <AppIcon name="forward" />
                </router-link>
              </li>
            </ul>
            <router-link v-if="favoritePreview.length" to="/favorites" class="link">
              查看全部收藏
            </router-link>
          </div>
        </section>

        <section>
          <h2 class="section-title">最近查詢</h2>
          <div class="card">
            <StateBlock v-if="!recentPreview.length" icon="clock" message="尚無查詢紀錄" />
            <ul v-else class="list">
              <li v-for="item in recentPreview" :key="item.type + item.key">
                <router-link
                  class="list-item"
                  :to="itemLocation(item.type, item.key, item.fromKey)"
                >
                  <span class="item-main">
                    <AppIcon :name="ITEM_ICONS[item.type]" />{{ item.label }}
                  </span>
                  <AppIcon name="forward" />
                </router-link>
              </li>
            </ul>
          </div>
        </section>
      </div>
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
}

.results {
  margin-top: var(--space-2);
}

.shortcuts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
  gap: var(--space-2);
  margin: var(--space-4) 0;
}

.shortcut {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  min-height: 72px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-primary);
  font-size: var(--font-sm);
  font-weight: 700;
}

.shortcut span {
  color: var(--color-text);
}

.shortcut:hover {
  border-color: var(--color-primary);
}
</style>
