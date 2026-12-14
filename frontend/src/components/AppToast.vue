<script setup lang="ts">
import { useToastStore } from "@/stores/toast";

const toast = useToastStore();
</script>

<template>
  <div class="toast-region" role="status" aria-live="polite">
    <div v-if="toast.current" class="toast">
      <span>{{ toast.current.message }}</span>
      <button v-if="toast.current.actionLabel" type="button" @click="toast.runAction()">
        {{ toast.current.actionLabel }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.toast-region {
  position: fixed;
  left: 50%;
  bottom: calc(var(--nav-height) + var(--safe-bottom) + 12px);
  transform: translateX(-50%);
  width: min(420px, calc(100vw - 32px));
  z-index: 1200;
}

.toast {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--color-text);
  color: var(--color-bg);
  box-shadow: var(--elevation-overlay);
  font-size: var(--font-sm);
}

.toast button {
  min-height: 44px;
  min-width: 44px;
  border: none;
  background: none;
  color: inherit;
  font-weight: 800;
  text-decoration: underline;
  cursor: pointer;
}

@media (min-width: 768px) {
  .toast-region {
    bottom: 24px;
  }
}
</style>
