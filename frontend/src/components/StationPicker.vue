<script setup lang="ts">
/** 可搜尋的車站選擇器；常用車站排前面。 */
import { computed, ref } from "vue";

import type { RailStation } from "@/utils/rail";
import { matches, normalize } from "@/utils/search";

const props = defineProps<{
  label: string;
  modelValue: string;
  stations: RailStation[];
  common: string[];
}>();
const emit = defineEmits<{ "update:modelValue": [value: string] }>();

const open = ref(false);
const keyword = ref("");

const current = computed(() => props.stations.find((s) => s.id === props.modelValue)?.name ?? "");
const list = computed(() => {
  const word = keyword.value.trim();
  if (word) return props.stations.filter((s) => matches(s.name, word)).slice(0, 30);
  const common = props.common.flatMap(
    (name) => props.stations.find((s) => normalize(s.name) === normalize(name)) ?? []
  );
  return [...common, ...props.stations.filter((s) => !common.includes(s))];
});

function choose(id: string) {
  emit("update:modelValue", id);
  open.value = false;
  keyword.value = "";
}
</script>

<template>
  <div class="picker">
    <button
      type="button"
      class="input trigger"
      :aria-expanded="open"
      :aria-label="`${label}：${current || '尚未選擇'}`"
      @click="open = !open"
    >
      <span class="muted">{{ label }}</span>
      <strong>{{ current || "請選擇" }}</strong>
    </button>
    <div v-if="open" class="dropdown">
      <input
        v-model="keyword"
        class="input"
        type="search"
        autocomplete="off"
        :aria-label="`搜尋${label}`"
        placeholder="輸入站名"
        @keydown.esc="open = false"
      />
      <ul class="list options">
        <li v-for="station in list" :key="station.id">
          <button type="button" class="list-item" @click="choose(station.id)">
            {{ station.name }}
          </button>
        </li>
        <li v-if="!list.length" class="muted none">找不到車站</li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.picker {
  min-width: 0;
}

.trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  cursor: pointer;
}

.dropdown {
  margin-top: var(--space-1);
}

.options {
  max-height: 260px;
  overflow-y: auto;
}

.none {
  padding: var(--space-2);
}
</style>
