<script setup lang="ts">
import { textColorOn } from "@/utils/color";

defineProps<{ label: string; color: string }>();
</script>

<template>
  <span class="route-badge" :style="{ background: color, color: textColorOn(color) }">{{
    label
  }}</span>
</template>

<style scoped>
.route-badge {
  display: inline-block;
  flex-shrink: 0;
  padding: 3px 10px;
  border-radius: var(--radius-sm);
  font-size: var(--font-sm);
  font-weight: 700;
}
</style>
