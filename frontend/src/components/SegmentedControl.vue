<script setup lang="ts" generic="T extends string">
defineProps<{
  modelValue: T;
  options: { value: T; label: string; sub?: string }[];
  label: string;
}>();

defineEmits<{ "update:modelValue": [value: T] }>();
</script>

<template>
  <div class="segmented" role="group" :aria-label="label">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      class="segment"
      :class="{ active: option.value === modelValue }"
      :aria-pressed="option.value === modelValue"
      @click="$emit('update:modelValue', option.value)"
    >
      <span>{{ option.label }}</span>
      <span v-if="option.sub" class="segment-sub">{{ option.sub }}</span>
    </button>
  </div>
</template>

<style scoped>
.segmented {
  display: flex;
  gap: 4px;
  padding: 4px;
  border-radius: var(--radius-md);
  background: var(--color-surface-2);
  border: 1px solid var(--color-border);
}

.segment {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 4px 8px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-muted-strong);
  font-size: var(--font-sm);
  font-weight: 700;
  cursor: pointer;
}

.segment.active {
  background: var(--color-primary);
  color: var(--color-on-primary);
}

.segment-sub {
  font-size: var(--font-xs);
  font-weight: 500;
  overflow-wrap: anywhere;
}
</style>
