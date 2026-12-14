<script setup lang="ts">
withDefaults(defineProps<{ rows?: number }>(), { rows: 4 });
</script>

<template>
  <div class="skeleton-list" role="status">
    <span class="visually-hidden">載入中</span>
    <div v-for="i in rows" :key="i" class="skeleton-row" aria-hidden="true"></div>
  </div>
</template>

<style scoped>
.skeleton-row {
  height: 20px;
  margin: 16px 0;
  border-radius: var(--radius-sm);
  background: var(--color-border);
  animation: pulse 1.2s ease-in-out infinite;
}

.skeleton-row:nth-child(even) {
  width: 72%;
}

@keyframes pulse {
  50% {
    opacity: 0.45;
  }
}
</style>
