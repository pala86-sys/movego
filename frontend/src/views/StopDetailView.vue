<script setup lang="ts">
import { computed, onMounted, watch } from "vue";

import DataFreshness from "@/components/DataFreshness.vue";
import FavoriteStar from "@/components/FavoriteStar.vue";
import SkeletonList from "@/components/SkeletonList.vue";
import StateBlock from "@/components/StateBlock.vue";
import StatusBadge from "@/components/StatusBadge.vue";
import TopBar from "@/components/TopBar.vue";
import { useFreshness } from "@/composables/useFreshness";
import { useStopStore } from "@/stores/stop";
import { displayStatus } from "@/utils/freshness";
import { itemLocation } from "@/utils/navigation";

const props = defineProps<{ name: string }>();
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
  <div class="page page-narrow">
    <TopBar :title="name" subtitle="公車到站資訊" back="history">
      <FavoriteStar type="stop" :item-key="name" :label="name" />
    </TopBar>

    <div v-if="stopStore.arrivalsLoading" class="card"><SkeletonList /></div>
    <div v-else-if="stopStore.arrivalsError" class="card">
      <StateBlock tone="error" :message="stopStore.arrivalsError" action="重試" @action="load" />
    </div>
    <div v-else-if="!result" class="card"><StateBlock message="找不到這個站牌的資料" /></div>

    <div v-else class="card">
      <DataFreshness
        :meta="stopStore.arrivalsMeta"
        :freshness="freshness"
        refreshable
        @refresh="load"
      />
      <h2 class="section-title">經過路線</h2>
      <div v-for="route in result.routes" :key="route.route_id + route.direction" class="list-item">
        <router-link class="link" :to="itemLocation('bus-route', route.route_id)">
          {{ route.route_name }}（{{ route.direction }}）
        </router-link>
        <StatusBadge
          :status="displayStatus(route.status, freshness)"
          :show-mock-tag="route.is_mock"
        />
      </div>
    </div>
  </div>
</template>
