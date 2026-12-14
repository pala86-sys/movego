<script setup lang="ts">
import AppIcon from "@/components/AppIcon.vue";
import StateBlock from "@/components/StateBlock.vue";
import TopBar from "@/components/TopBar.vue";
import { useCustomRoutesStore } from "@/stores/customRoutes";
import { useFavoritesStore } from "@/stores/favorites";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toast";
import type { CustomRoute, FavoriteItem } from "@/types";
import { ITEM_ICONS, itemLocation } from "@/utils/navigation";

const favoritesStore = useFavoritesStore();
const customRoutesStore = useCustomRoutesStore();
const settings = useSettingsStore();
const toast = useToastStore();

const groups: { type: FavoriteItem["type"]; label: string }[] = [
  { type: "metro-station", label: "捷運站" },
  { type: "bus-route", label: "公車路線" },
  { type: "stop", label: "站牌" }
];

function remove(item: FavoriteItem) {
  favoritesStore.remove(item.type, item.key);
  toast.show({
    message: `已移除 ${item.label}`,
    actionLabel: "復原",
    action: () => favoritesStore.restore(item)
  });
}

function removeCustomRoute(route: CustomRoute) {
  customRoutesStore.remove(route.id);
  toast.show({
    message: `已刪除 ${route.name}`,
    actionLabel: "復原",
    action: () => customRoutesStore.restore(route)
  });
}
</script>

<template>
  <div class="page">
    <TopBar title="我的收藏" />

    <div class="columns">
      <section v-if="settings.flags.customRoutes">
        <h2 class="section-title">自訂路線</h2>
        <div class="card">
          <StateBlock
            v-if="customRoutesStore.items.length === 0"
            icon="route"
            message="還沒有自訂路線，可以把你自己知道比較快的走法存起來"
          />
          <ul v-else class="list">
            <li v-for="route in customRoutesStore.items" :key="route.id">
              <div class="row">
                <router-link class="list-item" :to="'/custom-routes/' + route.id">
                  <span class="item-main"><AppIcon name="route" />{{ route.name }}</span>
                </router-link>
                <button
                  class="icon-btn"
                  type="button"
                  :aria-label="`刪除自訂路線 ${route.name}`"
                  @click="removeCustomRoute(route)"
                >
                  <AppIcon name="trash" />
                </button>
              </div>
            </li>
          </ul>
          <router-link to="/custom-routes/new" class="btn btn-outline btn-block add">
            <AppIcon name="plus" :size="20" />新增自訂路線
          </router-link>
        </div>
      </section>

      <section v-if="favoritesStore.items.length === 0">
        <h2 class="section-title">收藏</h2>
        <div class="card">
          <StateBlock icon="star" message="尚未收藏任何捷運站、公車路線或站牌" />
        </div>
      </section>

      <template v-for="group in groups" :key="group.type">
        <section v-if="favoritesStore.byType(group.type).length > 0">
          <h2 class="section-title">{{ group.label }}</h2>
          <div class="card">
            <ul class="list">
              <li v-for="item in favoritesStore.byType(group.type)" :key="item.key">
                <div class="row">
                  <router-link class="list-item" :to="itemLocation(item.type, item.key)">
                    <span class="item-main">
                      <AppIcon :name="ITEM_ICONS[item.type]" />{{ item.label }}
                    </span>
                  </router-link>
                  <button
                    class="icon-btn"
                    type="button"
                    :aria-label="`移除收藏 ${item.label}`"
                    @click="remove(item)"
                  >
                    <AppIcon name="close" />
                  </button>
                </div>
              </li>
            </ul>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>

<style scoped>
.columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
  gap: 0 var(--space-5);
  align-items: start;
}

.columns .section-title {
  margin-top: var(--space-3);
}

.row {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  border-bottom: 1px solid var(--color-border);
}

.list li:last-child .row {
  border-bottom: none;
}

.row .list-item {
  flex: 1;
  min-width: 0;
  border-bottom: none;
}

.add {
  margin-top: var(--space-2);
}
</style>
