<script setup lang="ts">
import { computed } from "vue";

import AppIcon from "@/components/AppIcon.vue";
import { useFavoritesStore } from "@/stores/favorites";
import { useToastStore } from "@/stores/toast";
import type { FavoriteType } from "@/types";

const props = defineProps<{
  type: FavoriteType;
  itemKey: string;
  label: string;
  /** YouBike／停車場：收藏時一併記下座標 */
  at?: { lat: number; lng: number };
}>();

const favorites = useFavoritesStore();
const toast = useToastStore();
const active = computed(() => favorites.isFavorite(props.type, props.itemKey));

function onToggle() {
  favorites.toggle(props.type, props.itemKey, props.label, props.at);
  toast.show(
    { message: active.value ? `已收藏 ${props.label}` : `已取消收藏 ${props.label}` },
    2500
  );
}
</script>

<template>
  <button
    class="icon-btn star-btn"
    :class="{ active }"
    type="button"
    :aria-label="active ? `取消收藏 ${label}` : `收藏 ${label}`"
    :aria-pressed="active"
    @click="onToggle"
  >
    <AppIcon name="star" />
  </button>
</template>

<style scoped>
.star-btn.active {
  color: var(--color-warning);
}

.star-btn.active :deep(path) {
  fill: currentColor;
}
</style>
