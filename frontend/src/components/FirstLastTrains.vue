<script setup lang="ts">
/** 首末班車：只顯示 TDX 公告資料；沒有資料就明說，不推估。 */
import { ref, watch } from "vue";

import { ApiError } from "@/api/client";
import { fetchFirstLastTrains, type FirstLastTrain } from "@/api/metro";
import StateBlock from "@/components/StateBlock.vue";

const props = defineProps<{ station: string }>();

const rows = ref<FirstLastTrain[]>([]);
const loading = ref(false);
const message = ref("");
const loaded = ref(false);

// 使用者展開時才查詢
async function load() {
  if (loaded.value || loading.value) return;
  const station = props.station;
  loading.value = true;
  message.value = "";
  try {
    const data = await fetchFirstLastTrains(station);
    if (station !== props.station) return;
    rows.value = data;
    loaded.value = true;
  } catch (err) {
    message.value =
      err instanceof ApiError && err.status !== 503 ? err.message : "目前無法取得首末班車資料";
  } finally {
    loading.value = false;
  }
}

const open = ref(false);
function onToggle(event: Event) {
  open.value = (event.target as HTMLDetailsElement).open;
  if (open.value) load();
}

watch(
  () => props.station,
  () => {
    rows.value = [];
    loaded.value = false;
    message.value = "";
    if (open.value) load();
  }
);
</script>

<template>
  <details class="card" @toggle="onToggle">
    <summary>首末班車</summary>
    <p v-if="loading" class="muted" role="status">查詢中…</p>
    <StateBlock v-else-if="message" tone="error" :message="message" action="重試" @action="load" />
    <StateBlock v-else-if="loaded && !rows.length" message="這一站沒有首末班車資料" />
    <template v-else-if="rows.length">
      <table>
        <thead>
          <tr>
            <th scope="col">往</th>
            <th scope="col">首班</th>
            <th scope="col">末班</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, i) in rows" :key="i">
            <th scope="row">
              {{ row.destination || "未提供" }}
              <span v-if="row.days" class="muted">{{ row.days }}</span>
            </th>
            <td>{{ row.first }}</td>
            <td>{{ row.last }}</td>
          </tr>
        </tbody>
      </table>
      <p class="muted">來源：TDX 公告時刻；實際以車站公告為準。</p>
    </template>
  </details>
</template>

<style scoped>
details {
  margin-top: var(--space-3);
}

summary {
  min-height: 44px;
  align-content: center;
  font-weight: 700;
  cursor: pointer;
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--font-sm);
}

th,
td {
  padding: var(--space-2) var(--space-1);
  border-bottom: 1px solid var(--color-border);
  text-align: left;
}

th .muted {
  margin-left: var(--space-2);
  font-weight: 400;
}

p {
  font-size: var(--font-sm);
}
</style>
