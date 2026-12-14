<script setup lang="ts">
/** 首頁公告：只查使用者在意的交通工具，沒有收藏與通勤時不耗用查詢額度。 */
import { computed, onMounted, ref, watch } from "vue";

import { fetchAlerts } from "@/api/rail";
import AppIcon from "@/components/AppIcon.vue";
import { useInterests } from "@/composables/useInterests";
import { ALERT_LABELS, isRelevant, type Alert } from "@/utils/rail";

const interests = useInterests();
const alerts = ref<Alert[]>([]);
const failed = ref(false);
const loaded = ref(false);
const partial = ref(false);
const related = computed(() =>
  alerts.value.filter((a) => isRelevant(a, interests.value)).slice(0, 3)
);
const types = computed(() => [...interests.value.types].sort().join(","));

async function load() {
  failed.value = false;
  loaded.value = false;
  if (!interests.value.types.length) return;
  try {
    const { data } = await fetchAlerts(interests.value.types);
    alerts.value = data.alerts;
    partial.value = data.unavailable.length > 0;
    loaded.value = true;
  } catch {
    alerts.value = [];
    failed.value = true;
  }
}

onMounted(load);
watch(types, load);
</script>

<template>
  <div class="card">
    <ul v-if="related.length" class="list">
      <li v-for="alert in related" :key="alert.id">
        <router-link class="list-item" :to="{ path: '/alerts', query: { type: alert.type } }">
          <span class="item-main">
            <AppIcon name="alert" />{{ ALERT_LABELS[alert.type] }}：{{ alert.title }}
          </span>
        </router-link>
      </li>
    </ul>
    <p v-else class="muted">
      <template v-if="failed">目前無法取得公告</template>
      <template v-else-if="loaded && partial">部分公告暫時無法取得</template>
      <template v-else-if="loaded">與你的收藏、通勤相關的公告：目前沒有</template>
      <template v-else-if="!interests.types.length"
        >收藏路線或設定通勤後，相關公告會顯示在這裡</template
      >
      <template v-else>查詢中…</template>
    </p>
    <router-link class="link" to="/alerts">查看全部交通公告</router-link>
  </div>
</template>
