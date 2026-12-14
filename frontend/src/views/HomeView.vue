<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";

import AppIcon from "@/components/AppIcon.vue";
import CommuteCard from "@/components/CommuteCard.vue";
import DataFreshness from "@/components/DataFreshness.vue";
import HomeAlerts from "@/components/HomeAlerts.vue";
import SkeletonList from "@/components/SkeletonList.vue";
import StateBlock from "@/components/StateBlock.vue";
import StatusBadge from "@/components/StatusBadge.vue";
import TopBar from "@/components/TopBar.vue";
import UnifiedSearch from "@/components/UnifiedSearch.vue";
import { useFreshness } from "@/composables/useFreshness";
import { useCommutesStore } from "@/stores/commutes";
import { useCustomRoutesStore } from "@/stores/customRoutes";
import { useFavoritesStore } from "@/stores/favorites";
import { useHomePrefsStore, type HomeCardId, type ShortcutId } from "@/stores/homePrefs";
import { useRecentQueriesStore } from "@/stores/recentQueries";
import { useSettingsStore } from "@/stores/settings";
import { useStopStore } from "@/stores/stop";
import { isActiveNow, sortCommutes } from "@/utils/commute";
import { displayStatus } from "@/utils/freshness";
import type { IconName } from "@/utils/icons";
import { ITEM_ICONS, itemLocation, parseBusStopKey } from "@/utils/navigation";

const settings = useSettingsStore();
const prefs = useHomePrefsStore();
const stopStore = useStopStore();
const favoritesStore = useFavoritesStore();
const recentStore = useRecentQueriesStore();
const customRoutesStore = useCustomRoutesStore();
const commutesStore = useCommutesStore();

// ---------- 卡片顯示與順序
const visibleCards = computed(() => {
  const { flags } = settings;
  const available: Record<HomeCardId, boolean> = {
    shortcuts: true,
    commute: true,
    alerts: true,
    arrivals: flags.bus,
    nearby: flags.nearby,
    favorites: flags.favorites,
    recent: true
  };
  return prefs.cards.filter((id) => available[id] && !prefs.hidden.includes(id));
});

// ---------- 快捷入口：只列出實際可用的功能
const shortcuts = computed(() => {
  const { flags } = settings;
  const all: Record<ShortcutId, { to: string; label: string; icon: IconName; on: boolean }> = {
    metro: { to: "/metro", label: "捷運", icon: "metro", on: flags.metro },
    bus: { to: "/bus", label: "公車", icon: "bus", on: flags.bus },
    nearby: { to: "/nearby", label: "附近站牌", icon: "nearby", on: flags.nearby },
    bike: {
      to: "/nearby?tab=bike",
      label: "YouBike",
      icon: "bike",
      on: flags.nearby && flags.nearbyYoubike
    },
    parking: {
      to: "/nearby?tab=parking",
      label: "停車場",
      icon: "parking",
      on: flags.nearby && flags.nearbyParking
    },
    rail: { to: "/rail", label: "台鐵高鐵", icon: "train", on: true },
    alerts: { to: "/alerts", label: "交通公告", icon: "alert", on: true }
  };
  return prefs.shortcuts.map((id) => all[id]).filter((item) => item.on);
});

// ---------- 我的通勤：目前時段的排最前面
const now = ref(new Date());
let clock: ReturnType<typeof setInterval> | undefined;
const commutes = computed(() => sortCommutes(commutesStore.items, now.value).slice(0, 4));
const customRoutes = computed(() =>
  settings.flags.customRoutes ? customRoutesStore.items.slice(0, 3) : []
);

// ---------- 收藏站牌即時資訊：只查一站，控制 TDX 額度
const favoriteStop = computed(() => {
  if (!visibleCards.value.includes("arrivals")) return null;
  const stop = favoritesStore.byType("stop")[0];
  if (stop) return stop.key;
  const busStop = favoritesStore.byType("bus-stop")[0];
  return busStop ? parseBusStopKey(busStop.key).stop : null;
});
const loadFavoriteStop = () => {
  if (favoriteStop.value) stopStore.loadArrivals(favoriteStop.value);
};
const freshness = useFreshness(() => stopStore.arrivalsMeta, loadFavoriteStop);
const arrivals = computed(() =>
  stopStore.arrivals?.stop_name === favoriteStop.value ? stopStore.arrivals : null
);

const favoritePreview = computed(() =>
  [...favoritesStore.items]
    .sort((a, b) => (a.order ?? -a.addedAt) - (b.order ?? -b.addedAt))
    .slice(0, 6)
);
const recentPreview = computed(() => recentStore.items.slice(0, 6));

onMounted(() => {
  clock = setInterval(() => (now.value = new Date()), 60_000);
  loadFavoriteStop();
});
onUnmounted(() => clearInterval(clock));
watch(favoriteStop, loadFavoriteStop);
</script>

<template>
  <div class="page">
    <TopBar title="MoveGo" subtitle="想去哪，就出發。">
      <router-link class="icon-btn" to="/settings" aria-label="設定">
        <AppIcon name="settings" />
      </router-link>
    </TopBar>

    <UnifiedSearch />

    <div class="cards">
      <template v-for="id in visibleCards" :key="id">
        <nav v-if="id === 'shortcuts'" class="shortcuts wide" aria-label="交通工具">
          <router-link v-for="item in shortcuts" :key="item.to" :to="item.to" class="shortcut">
            <AppIcon :name="item.icon" :size="26" />
            <span>{{ item.label }}</span>
          </router-link>
        </nav>

        <section v-else-if="id === 'commute'">
          <h2 class="section-title">我的通勤</h2>
          <div class="card">
            <ul v-if="commutes.length" class="list">
              <li v-for="item in commutes" :key="item.id">
                <CommuteCard :commute="item" :active="isActiveNow(item, now)" :now="now" />
              </li>
            </ul>
            <template v-else>
              <ul v-if="customRoutes.length" class="list">
                <li v-for="item in customRoutes" :key="item.id">
                  <router-link class="list-item" :to="'/custom-routes/' + item.id">
                    <span class="item-main"><AppIcon name="route" />{{ item.name }}</span>
                    <AppIcon name="forward" />
                  </router-link>
                </li>
              </ul>
              <StateBlock
                v-else
                icon="briefcase"
                message="設定上班、回家路線，會依時段排在最前面"
              />
              <router-link class="btn btn-outline btn-block" to="/commute/new">
                <AppIcon name="plus" :size="20" />新增通勤
              </router-link>
            </template>
          </div>
        </section>

        <section v-else-if="id === 'alerts'">
          <h2 class="section-title">交通公告</h2>
          <HomeAlerts />
        </section>

        <section v-else-if="id === 'arrivals'">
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

        <section v-else-if="id === 'nearby'">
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

        <section v-else-if="id === 'favorites'">
          <h2 class="section-title">常用收藏</h2>
          <div class="card">
            <StateBlock
              v-if="!favoritePreview.length"
              icon="star"
              message="尚未收藏任何路線或站牌"
            />
            <ul v-else class="list">
              <li v-for="item in favoritePreview" :key="item.type + item.key">
                <router-link
                  class="list-item"
                  :to="
                    itemLocation(item.type, item.key, undefined, { lat: item.lat, lng: item.lng })
                  "
                >
                  <span class="item-main">
                    <AppIcon :name="ITEM_ICONS[item.type]" />{{ item.customName || item.label }}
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

        <section v-else>
          <h2 class="section-title">最近查詢</h2>
          <div class="card">
            <StateBlock v-if="!recentPreview.length" icon="clock" message="尚無查詢紀錄" />
            <ul v-else class="list">
              <li v-for="item in recentPreview" :key="item.type + item.key">
                <router-link
                  class="list-item"
                  :to="
                    itemLocation(item.type, item.key, item.fromKey, {
                      direction: item.direction,
                      stop: item.stop
                    })
                  "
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
      </template>
    </div>

    <router-link class="link" to="/settings">調整首頁卡片（在設定頁）</router-link>
  </div>
</template>

<style scoped>
.cards {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  column-gap: var(--space-5);
  align-items: start;
  margin-top: var(--space-2);
}

.cards > * {
  min-width: 0;
}

.cards .section-title {
  margin-top: var(--space-3);
}

@media (min-width: 768px) {
  .cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .wide {
    grid-column: 1 / -1;
  }
}

.shortcuts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
  gap: var(--space-2);
  margin-top: var(--space-3);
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
