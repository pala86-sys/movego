<script setup lang="ts">
import { computed, onMounted, watch } from "vue";
import { useRouter } from "vue-router";

import DataFreshness from "@/components/DataFreshness.vue";
import FavoriteStar from "@/components/FavoriteStar.vue";
import StatusBadge from "@/components/StatusBadge.vue";
import TopBar from "@/components/TopBar.vue";
import { useFreshness } from "@/composables/useFreshness";
import { useStopStore } from "@/stores/stop";
import { displayStatus } from "@/utils/freshness";

const props = defineProps<{ name: string }>();
const router = useRouter();
const stopStore = useStopStore();

const load = () => stopStore.loadArrivals(props.name);
const freshness = useFreshness(() => stopStore.arrivalsMeta, load);
const result = computed(() =>
  stopStore.arrivals?.stop_name === props.name ? stopStore.arrivals : null
);

onMounted(load);
watch(() => props.name, load);
</script>

<template>
  <div class="page">
    <TopBar :title="name" />
    <button class="btn btn-outline back-btn" type="button" @click="router.back()">‹ 返回</button>

    <div v-if="stopStore.arrivalsLoading" class="card"><div class="empty-hint">查詢中…</div></div>
    <div v-else-if="stopStore.arrivalsError" class="error-hint" role="alert">
      {{ stopStore.arrivalsError }}
      <button class="btn btn-outline retry-btn" type="button" @click="load">重試</button>
    </div>
    <div v-else-if="!result" class="card"><div class="empty-hint">找不到這個站牌的資料</div></div>

    <div v-else class="card">
      <div class="stop-header">
        <div class="stop-name">{{ name }}</div>
        <FavoriteStar type="stop" :item-key="name" :label="name" />
      </div>
      <DataFreshness
        :meta="stopStore.arrivalsMeta"
        :freshness="freshness"
        refreshable
        @refresh="load"
      />
      <div class="section-title" style="margin-top: 0">經過路線</div>
      <div v-for="route in result.routes" :key="route.route_id + route.direction" class="list-item">
        <span>{{ route.route_name }}（{{ route.direction }}）</span>
        <StatusBadge
          :status="displayStatus(route.status, freshness)"
          :show-mock-tag="route.is_mock"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.back-btn {
  margin-bottom: 14px;
}

.retry-btn {
  display: flex;
  margin: 10px auto 0;
}

.stop-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.stop-name {
  font-size: 20px;
  font-weight: 800;
}
</style>
