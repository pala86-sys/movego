<script setup lang="ts">
import { computed, onMounted } from "vue";
import { useRouter } from "vue-router";

import StateBlock from "@/components/StateBlock.vue";
import StationTimeline from "@/components/StationTimeline.vue";
import TopBar from "@/components/TopBar.vue";
import { computeCustomRouteStats, toTimelineLegs } from "@/composables/useCustomRouteStats";
import { useCustomRoutesStore } from "@/stores/customRoutes";
import { useMetroStore } from "@/stores/metro";
import { useToastStore } from "@/stores/toast";

const props = defineProps<{ id: string }>();
const router = useRouter();
const customRoutesStore = useCustomRoutesStore();
const metroStore = useMetroStore();
const toast = useToastStore();

const route = computed(() => customRoutesStore.byId(props.id));
const stats = computed(() =>
  route.value ? computeCustomRouteStats(route.value.legs, metroStore.lines) : null
);

const timeline = computed(() =>
  route.value ? toTimelineLegs(route.value.legs, metroStore.lines) : []
);

onMounted(() => {
  metroStore.loadLines();
});

function remove() {
  const removed = route.value;
  if (!removed) return;
  customRoutesStore.remove(props.id);
  toast.show({
    message: `已刪除 ${removed.name}`,
    actionLabel: "復原",
    action: () => customRoutesStore.restore(removed)
  });
  router.push("/favorites");
}
</script>

<template>
  <div class="page page-narrow">
    <TopBar :title="route?.name || '自訂路線'" back="/favorites" />

    <div v-if="!route" class="card"><StateBlock message="找不到這條自訂路線" /></div>

    <div v-else class="card">
      <dl v-if="stats">
        <div>
          <dt>預估時間</dt>
          <dd>{{ stats.estimatedMinutes }} 分</dd>
        </div>
        <div>
          <dt>轉乘</dt>
          <dd>{{ stats.transferCount }} 次</dd>
        </div>
        <div>
          <dt>經過</dt>
          <dd>{{ stats.totalStopCount }} 站</dd>
        </div>
      </dl>

      <StationTimeline :legs="timeline" />

      <div class="action-row">
        <router-link class="btn btn-outline" :to="'/custom-routes/' + id + '/edit'">
          編輯
        </router-link>
        <button class="btn btn-outline btn-danger" type="button" @click="remove">刪除</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
dl {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-5);
  margin: 0 0 var(--space-3);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--color-border);
}

dt {
  font-size: var(--font-xs);
  color: var(--color-text-muted);
}

dd {
  margin: 0;
  font-size: var(--font-lg);
  font-weight: 800;
  color: var(--color-primary);
}

.action-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-2);
  margin-top: var(--space-4);
}
</style>
