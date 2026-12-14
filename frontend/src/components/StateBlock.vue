<script setup lang="ts">
/** 空資料、錯誤、權限不足等狀態的共用呈現。 */
import AppIcon from "@/components/AppIcon.vue";
import type { IconName } from "@/utils/icons";

withDefaults(
  defineProps<{ message: string; tone?: "empty" | "error"; icon?: IconName; action?: string }>(),
  { tone: "empty", icon: undefined, action: undefined }
);

defineEmits<{ action: [] }>();
</script>

<template>
  <div class="state-block" :class="tone" :role="tone === 'error' ? 'alert' : undefined">
    <AppIcon :name="icon ?? (tone === 'error' ? 'alert' : 'inbox')" :size="28" />
    <p>{{ message }}</p>
    <button v-if="action" type="button" class="btn btn-outline" @click="$emit('action')">
      {{ action }}
    </button>
    <slot />
  </div>
</template>

<style scoped>
.state-block {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-5) var(--space-3);
  text-align: center;
  color: var(--color-text-muted);
}

.state-block p {
  margin: 0;
}

.state-block.error {
  color: var(--color-danger-text);
}
</style>
