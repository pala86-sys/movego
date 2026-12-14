<script setup lang="ts">
import { computed, ref } from "vue";

import AppIcon from "@/components/AppIcon.vue";
import StateBlock from "@/components/StateBlock.vue";
import TopBar from "@/components/TopBar.vue";
import { useCommutesStore } from "@/stores/commutes";
import { useCustomRoutesStore } from "@/stores/customRoutes";
import { useFavoritesStore } from "@/stores/favorites";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toast";
import type { CustomRoute, FavoriteItem, FavoriteType } from "@/types";
import type { Commute } from "@/utils/commute";
import { ITEM_ICONS, itemLocation, TYPE_LABELS } from "@/utils/navigation";

const favoritesStore = useFavoritesStore();
const customRoutesStore = useCustomRoutesStore();
const commutesStore = useCommutesStore();
const settings = useSettingsStore();
const toast = useToastStore();

const keyword = ref("");
const editing = ref(false);

const nameOf = (item: FavoriteItem) => item.customName || item.label;
const matches = (text: string) => text.toLowerCase().includes(keyword.value.trim().toLowerCase());

const groups = computed(() =>
  (Object.keys(TYPE_LABELS) as FavoriteType[])
    .map((type) => ({
      type,
      label: TYPE_LABELS[type],
      items: favoritesStore
        .byType(type)
        .filter((item) => matches(nameOf(item)) || matches(item.label))
    }))
    .filter((group) => group.items.length > 0)
);
const commutes = computed(() => commutesStore.items.filter((c) => matches(c.name)));
const customRoutes = computed(() => customRoutesStore.items.filter((r) => matches(r.name)));

// 搜尋中只看得到部分項目，這時不開放排序
const canSort = computed(() => editing.value && !keyword.value.trim());

const target = (item: FavoriteItem) =>
  itemLocation(item.type, item.key, undefined, { lat: item.lat, lng: item.lng });

// ---------- 排序
let dragged: { type: FavoriteType; key: string } | null = null;

function onDrop(type: FavoriteType, index: number) {
  if (dragged?.type === type) favoritesStore.moveTo(type, dragged.key, index);
  dragged = null;
}

const rename = (item: FavoriteItem, event: Event) =>
  favoritesStore.rename(item.type, item.key, (event.target as HTMLInputElement).value);

// ---------- 刪除（皆可復原）
function undoable(message: string, undo: () => void) {
  toast.show({ message, actionLabel: "復原", action: undo });
}

function remove(item: FavoriteItem) {
  favoritesStore.remove(item.type, item.key);
  undoable(`已移除 ${nameOf(item)}`, () => favoritesStore.restore(item));
}

function removeCustomRoute(route: CustomRoute) {
  customRoutesStore.remove(route.id);
  undoable(`已刪除 ${route.name}`, () => customRoutesStore.restore(route));
}

function removeCommute(commute: Commute) {
  commutesStore.remove(commute.id);
  undoable(`已刪除 ${commute.name}`, () => commutesStore.save(commute));
}
</script>

<template>
  <div class="page">
    <TopBar title="我的收藏">
      <button
        type="button"
        class="btn btn-outline"
        :aria-pressed="editing"
        @click="editing = !editing"
      >
        {{ editing ? "完成" : "編輯" }}
      </button>
    </TopBar>

    <input
      v-model="keyword"
      class="input"
      type="search"
      aria-label="搜尋收藏"
      placeholder="搜尋收藏"
    />

    <div class="columns">
      <section>
        <h2 class="section-title">我的通勤</h2>
        <div class="card">
          <StateBlock
            v-if="commutes.length === 0"
            icon="briefcase"
            :message="keyword ? '沒有符合的通勤' : '設定上班、回家等常走路線，首頁會依時段顯示'"
          />
          <ul v-else class="list">
            <li v-for="commute in commutes" :key="commute.id">
              <div class="row">
                <router-link class="list-item" :to="'/commute/' + commute.id">
                  <span class="item-main"><AppIcon :name="commute.icon" />{{ commute.name }}</span>
                </router-link>
                <button
                  class="icon-btn"
                  type="button"
                  :aria-label="`刪除通勤 ${commute.name}`"
                  @click="removeCommute(commute)"
                >
                  <AppIcon name="trash" />
                </button>
              </div>
            </li>
          </ul>
          <router-link to="/commute/new" class="btn btn-outline btn-block add">
            <AppIcon name="plus" :size="20" />新增通勤
          </router-link>
        </div>
      </section>

      <section v-if="settings.flags.customRoutes">
        <h2 class="section-title">自訂路線</h2>
        <div class="card">
          <StateBlock
            v-if="customRoutes.length === 0"
            icon="route"
            :message="
              keyword ? '沒有符合的自訂路線' : '還沒有自訂路線，可以把你自己知道比較快的走法存起來'
            "
          />
          <ul v-else class="list">
            <li v-for="route in customRoutes" :key="route.id">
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

      <section v-if="groups.length === 0">
        <h2 class="section-title">收藏</h2>
        <div class="card">
          <StateBlock
            icon="star"
            :message="keyword ? '沒有符合的收藏' : '尚未收藏任何車站、路線或站點'"
          />
        </div>
      </section>

      <section v-for="group in groups" :key="group.type">
        <h2 class="section-title">{{ group.label }}</h2>
        <div class="card">
          <ul class="list">
            <li
              v-for="(item, index) in group.items"
              :key="item.key"
              :draggable="canSort"
              @dragstart="dragged = { type: item.type, key: item.key }"
              @dragover.prevent
              @drop.prevent="onDrop(group.type, index)"
            >
              <div class="row">
                <router-link v-if="!editing" class="list-item" :to="target(item)">
                  <span class="item-main">
                    <AppIcon :name="ITEM_ICONS[item.type]" />{{ nameOf(item) }}
                  </span>
                </router-link>
                <template v-else>
                  <span v-if="canSort" class="grip" aria-hidden="true">
                    <AppIcon name="grip" />
                  </span>
                  <input
                    class="input"
                    :value="nameOf(item)"
                    :aria-label="`${item.label} 的顯示名稱`"
                    maxlength="30"
                    @change="rename(item, $event)"
                  />
                  <template v-if="canSort">
                    <button
                      class="icon-btn"
                      type="button"
                      :disabled="index === 0"
                      :aria-label="`上移 ${nameOf(item)}`"
                      @click="favoritesStore.moveTo(item.type, item.key, index - 1)"
                    >
                      <AppIcon name="up" />
                    </button>
                    <button
                      class="icon-btn"
                      type="button"
                      :disabled="index === group.items.length - 1"
                      :aria-label="`下移 ${nameOf(item)}`"
                      @click="favoritesStore.moveTo(item.type, item.key, index + 1)"
                    >
                      <AppIcon name="down" />
                    </button>
                  </template>
                </template>
                <button
                  class="icon-btn"
                  type="button"
                  :aria-label="`移除收藏 ${nameOf(item)}`"
                  @click="remove(item)"
                >
                  <AppIcon name="close" />
                </button>
              </div>
            </li>
          </ul>
        </div>
      </section>
    </div>

    <router-link class="link" to="/settings">匯出或匯入收藏（在設定頁）</router-link>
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
  margin-top: var(--space-4);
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

.row .list-item,
.row .input {
  flex: 1;
  min-width: 0;
  border-bottom: none;
}

.row .input {
  margin: var(--space-1) 0;
  border: 1.5px solid var(--color-border);
}

.grip {
  display: inline-flex;
  color: var(--color-text-muted);
  cursor: grab;
}

.icon-btn:disabled {
  opacity: 0.35;
  cursor: default;
}

.add {
  margin-top: var(--space-2);
}
</style>
