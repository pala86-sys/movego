<script setup lang="ts">
import { ALERT_LABELS, type Alert } from "@/utils/rail";

defineProps<{ alert: Alert }>();

const upcoming = (value: string) => !!value && Date.parse(value) > Date.now();

function time(value: string) {
  if (!value) return "";
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).format(new Date(value));
}
</script>

<template>
  <article class="alert">
    <h3>
      <span class="kind">{{ ALERT_LABELS[alert.type] }}</span>
      <span v-if="upcoming(alert.starts_at)" class="kind">尚未開始</span>
      {{ alert.title }}
    </h3>
    <p v-if="alert.description && alert.description !== alert.title">{{ alert.description }}</p>
    <dl>
      <template v-if="alert.affected.length">
        <dt>影響範圍</dt>
        <dd>{{ alert.affected.join("、") }}</dd>
      </template>
      <template v-if="alert.starts_at || alert.ends_at">
        <dt>期間</dt>
        <dd>{{ time(alert.starts_at) }} – {{ time(alert.ends_at) || "未公布結束時間" }}</dd>
      </template>
      <template v-if="alert.published_at">
        <dt>發布</dt>
        <dd>{{ time(alert.published_at) }}</dd>
      </template>
      <template v-if="alert.updated_at">
        <dt>更新</dt>
        <dd>{{ time(alert.updated_at) }}</dd>
      </template>
      <dt>來源</dt>
      <dd>
        {{ alert.source }}・<a :href="alert.url" target="_blank" rel="noopener noreferrer"
          >官方網站</a
        >
      </dd>
    </dl>
  </article>
</template>

<style scoped>
.alert {
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--color-border);
  overflow-wrap: anywhere;
}

h3 {
  margin: 0 0 var(--space-1);
  font-size: var(--font-md);
}

.kind {
  display: inline-block;
  margin-right: var(--space-1);
  padding: 0 8px;
  border-radius: var(--radius-sm);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--font-xs);
}

p {
  margin: 0 0 var(--space-1);
  font-size: var(--font-sm);
}

dl {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 2px var(--space-2);
  margin: 0;
  font-size: var(--font-xs);
  color: var(--color-text-muted-strong);
}

dd {
  margin: 0;
}
</style>
