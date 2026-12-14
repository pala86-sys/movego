<script setup lang="ts">
import { computed } from "vue";

import type { DataMeta, Freshness } from "@/utils/freshness";

const props = defineProps<{
  meta: DataMeta | null;
  freshness: Freshness | null;
  refreshable?: boolean;
}>();

defineEmits<{ refresh: [] }>();

const LABELS: Record<Freshness, string> = {
  LIVE: "即時資料",
  CACHED: "快取資料",
  STALE: "資料已過期",
  OFFLINE: "離線中，非即時資料",
  UNAVAILABLE: "目前無法取得即時資料",
  DEMO: "示範資料，非真實到站資訊"
};

const time = computed(() => {
  if (!props.meta || props.freshness === "UNAVAILABLE" || props.freshness === "DEMO") return "";
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).format(new Date(props.meta.sourceUpdatedAt ?? props.meta.fetchedAt));
});

const warning = computed(() => !!props.freshness && !["LIVE", "CACHED"].includes(props.freshness));
</script>

<template>
  <div v-if="freshness" class="freshness" :class="{ warning }" role="status">
    <span
      >{{ LABELS[freshness] }}<template v-if="time"> ・ {{ time }} 更新</template></span
    >
    <button v-if="refreshable" type="button" class="refresh-btn" @click="$emit('refresh')">
      重新整理
    </button>
  </div>
</template>

<style scoped>
.freshness {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 44px;
  font-size: var(--font-sm);
  color: var(--color-text-muted);
}

.freshness.warning {
  color: var(--color-danger-text);
  font-weight: 600;
}

.refresh-btn {
  min-height: 44px;
  padding: 0 12px;
  border: none;
  background: none;
  color: var(--color-primary);
  font-weight: 700;
  font-size: var(--font-sm);
  cursor: pointer;
  white-space: nowrap;
}
</style>
