<script setup lang="ts">
import { ICON_PATHS, type IconName } from "@/utils/icons";

withDefaults(defineProps<{ name: IconName; size?: number }>(), { size: 22 });
</script>

<template>
  <!-- 純裝飾；意義由旁邊的文字或按鈕的 aria-label 提供 -->
  <svg
    class="app-icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path :d="ICON_PATHS[name]" />
  </svg>
</template>

<style scoped>
.app-icon {
  flex-shrink: 0;
}
</style>
