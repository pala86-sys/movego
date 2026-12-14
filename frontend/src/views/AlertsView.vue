<script setup lang="ts">
/** 交通公告中心：與收藏、通勤相關的排在前面。 */
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import AlertCard from "@/components/AlertCard.vue";
import DataFreshness from "@/components/DataFreshness.vue";
import SegmentedControl from "@/components/SegmentedControl.vue";
import SkeletonList from "@/components/SkeletonList.vue";
import StateBlock from "@/components/StateBlock.vue";
import TopBar from "@/components/TopBar.vue";
import { useFreshness } from "@/composables/useFreshness";
import { useRailStore } from "@/stores/rail";
import { useInterests } from "@/composables/useInterests";
import type { DataMeta } from "@/utils/freshness";
import { ALERT_LABELS, isRelevant, type Alert, type AlertType } from "@/utils/rail";

const route = useRoute();
const router = useRouter();
const railStore = useRailStore();
const interests = useInterests();

const type = computed(() =>
  String(route.query.type ?? "") in ALERT_LABELS ? (route.query.type as AlertType) : "all"
);
const options = [
  { value: "all", label: "全部" },
  ...Object.entries(ALERT_LABELS).map(([value, label]) => ({ value, label }))
];

const alerts = ref<Alert[]>([]);
const unavailable = ref<string[]>([]);
const meta = ref<DataMeta | null>(null);
const loading = ref(false);
const error = ref("");
let request = 0;

async function load() {
  const id = ++request;
  loading.value = true;
  error.value = "";
  try {
    const result = await railStore.alerts(type.value === "all" ? [] : [type.value]);
    if (id !== request) return;
    alerts.value = result.data.alerts;
    unavailable.value = result.data.unavailable;
    meta.value = result.meta;
  } catch (err) {
    if (id !== request) return;
    alerts.value = [];
    meta.value = null;
    error.value = (err as Error).message;
  } finally {
    if (id === request) loading.value = false;
  }
}

const freshness = useFreshness(() => meta.value, load);
const related = computed(() => alerts.value.filter((a) => isRelevant(a, interests.value)));
const others = computed(() => alerts.value.filter((a) => !related.value.includes(a)));

onMounted(load);
watch(type, load);
</script>

<template>
  <div class="page page-narrow">
    <TopBar title="交通公告" back="history" />
    <SegmentedControl
      :model-value="type"
      label="交通工具"
      :options="options"
      @update:model-value="router.replace({ query: $event === 'all' ? {} : { type: $event } })"
    />

    <DataFreshness :meta="meta" :freshness="freshness" refreshable @refresh="load" />
    <p v-if="unavailable.length" class="warn" role="status">
      {{ unavailable.join("、") }}公告暫時無法取得。
    </p>

    <div v-if="loading && !alerts.length" class="card"><SkeletonList /></div>
    <div v-else-if="error" class="card">
      <StateBlock tone="error" :message="error" action="重試" @action="load" />
    </div>
    <div v-else-if="!alerts.length" class="card">
      <StateBlock
        icon="inbox"
        :message="unavailable.length ? '其他來源目前沒有異常公告' : '目前沒有異常公告'"
      />
    </div>
    <template v-else>
      <template v-if="related.length">
        <h2 class="section-title">與你的收藏、通勤相關</h2>
        <div class="card">
          <AlertCard v-for="alert in related" :key="alert.id" :alert="alert" />
        </div>
      </template>
      <h2 v-if="related.length && others.length" class="section-title">其他公告</h2>
      <div v-if="others.length" class="card">
        <AlertCard v-for="alert in others" :key="alert.id" :alert="alert" />
      </div>
    </template>
    <p class="muted small">公告由各營運單位提供，可能有延遲；YouBike 與天災公告目前未整合。</p>
  </div>
</template>

<style scoped>
.warn {
  color: var(--color-danger-text);
  font-size: var(--font-sm);
}

.small {
  font-size: var(--font-sm);
}
</style>
