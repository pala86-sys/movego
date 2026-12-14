<script setup lang="ts">
import { computed, onMounted, watch } from "vue";

import DataFreshness from "@/components/DataFreshness.vue";
import FavoriteStar from "@/components/FavoriteStar.vue";
import FirstLastTrains from "@/components/FirstLastTrains.vue";
import SkeletonList from "@/components/SkeletonList.vue";
import StateBlock from "@/components/StateBlock.vue";
import StatusBadge from "@/components/StatusBadge.vue";
import TopBar from "@/components/TopBar.vue";
import { useFreshness } from "@/composables/useFreshness";
import { useMetroStore } from "@/stores/metro";
import { displayStatus } from "@/utils/freshness";
import { METRO_TRANSFERS, RAIL_LABELS } from "@/utils/rail";

const props = defineProps<{ name: string }>();
const metroStore = useMetroStore();

const entries = computed(() => metroStore.liveboard);
const refresh = () => metroStore.refreshLiveboard(props.name);
const freshness = useFreshness(() => metroStore.liveboardMeta, refresh);
const load = () => metroStore.loadLiveboard(props.name);

onMounted(load);
watch(() => props.name, load);
</script>

<template>
  <div class="page page-narrow">
    <TopBar :title="name" subtitle="即時到站看板" back="history">
      <FavoriteStar type="metro-station" :item-key="name" :label="name" />
    </TopBar>

    <div class="card">
      <DataFreshness
        :meta="metroStore.liveboardMeta"
        :freshness="freshness"
        refreshable
        @refresh="refresh"
      />
      <SkeletonList v-if="metroStore.liveboardLoading" />
      <StateBlock
        v-else-if="metroStore.liveboardError"
        tone="error"
        :message="metroStore.liveboardError"
        action="重試"
        @action="load"
      />
      <StateBlock v-else-if="entries.length === 0" icon="metro" message="目前沒有即將進站的列車。看板只列出快到站的班次，請稍後重新整理" />
      <ul v-else class="list">
        <li v-for="(entry, index) in entries" :key="index">
          <div class="list-item">
            <span class="item-title">往 {{ entry.destination }}</span>
            <StatusBadge :status="displayStatus(entry.status, freshness)" />
          </div>
        </li>
      </ul>
    </div>

    <FirstLastTrains :station="name" />

    <div v-if="METRO_TRANSFERS[name]" class="card transfer">
      <span>本站可轉乘</span>
      <router-link
        v-for="system in METRO_TRANSFERS[name]"
        :key="system"
        class="btn btn-outline"
        :to="{ path: '/rail', query: { sys: system } }"
      >
        {{ RAIL_LABELS[system] }}時刻
      </router-link>
    </div>

    <div class="actions">
      <router-link class="btn btn-outline" :to="{ path: '/metro', query: { from: name } }">
        從這裡出發
      </router-link>
      <router-link class="btn btn-outline" :to="{ path: '/metro', query: { to: name } }">
        到這裡
      </router-link>
    </div>
    <p class="muted note">出口與無障礙設施資料尚未提供。</p>
  </div>
</template>

<style scoped>
.transfer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.note {
  font-size: var(--font-sm);
}
</style>
