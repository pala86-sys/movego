<script setup lang="ts">
/** 垂直時間軸：一段搭乘一個區塊，中途站可展開／收合。 */
import { reactive, watch } from "vue";

import RouteBadge from "@/components/RouteBadge.vue";
import type { TimelineLeg } from "@/types";

const props = defineProps<{ legs: TimelineLeg[] }>();

const open = reactive<Record<number, boolean>>({});
watch(
  () => props.legs,
  () => Object.keys(open).forEach((k) => delete open[Number(k)])
);

const middle = (leg: TimelineLeg) => leg.stations.slice(1, -1);
const stationLink = (name: string) => "/metro/station/" + encodeURIComponent(name);
</script>

<template>
  <ol class="timeline">
    <li v-for="(leg, i) in legs" :key="i" class="leg" :style="{ '--line': leg.color }">
      <p v-if="i > 0" class="transfer">在 {{ leg.board }} 轉乘</p>
      <div class="leg-head">
        <RouteBadge :label="leg.lineName" :color="leg.color" />
        <span v-if="leg.direction" class="muted">往 {{ leg.direction }} 方向</span>
      </div>
      <ul class="rail">
        <li class="stop end">
          <router-link :to="stationLink(leg.board)">{{ leg.board }}</router-link>
          <span class="muted">上車</span>
        </li>
        <li v-if="middle(leg).length" class="toggle-row">
          <button
            type="button"
            class="toggle"
            :aria-expanded="!!open[i]"
            @click="open[i] = !open[i]"
          >
            {{ open[i] ? "收合中途站" : `中途 ${middle(leg).length} 站` }}
          </button>
        </li>
        <template v-if="open[i]">
          <li v-for="name in middle(leg)" :key="name" class="stop">
            <router-link :to="stationLink(name)">{{ name }}</router-link>
          </li>
        </template>
        <li class="stop end">
          <router-link :to="stationLink(leg.alight)">{{ leg.alight }}</router-link>
          <span class="muted">下車・共 {{ leg.stopCount }} 站</span>
        </li>
      </ul>
    </li>
  </ol>
</template>

<style scoped>
ol,
ul {
  list-style: none;
  margin: 0;
  padding: 0;
}

.leg + .leg {
  margin-top: var(--space-3);
}

.transfer {
  margin: 0 0 var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--color-surface-2);
  font-size: var(--font-sm);
  font-weight: 700;
}

.leg-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  font-size: var(--font-sm);
}

.rail {
  position: relative;
  margin: var(--space-2) 0 0 8px;
  padding-left: 22px;
  border-left: 4px solid var(--line);
}

.stop {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-height: 44px;
  font-size: var(--font-sm);
}

.stop::before {
  content: "";
  position: absolute;
  left: -29px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--color-surface);
  border: 2px solid var(--line);
}

.stop.end {
  font-size: var(--font-md);
  font-weight: 700;
}

.stop.end::before {
  left: -31px;
  width: 14px;
  height: 14px;
  border-width: 3px;
}

.stop a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
}

.stop .muted {
  font-size: var(--font-sm);
  font-weight: 400;
}

.toggle {
  min-height: 44px;
  padding: 0;
  border: none;
  background: none;
  color: var(--color-primary);
  font-size: var(--font-sm);
  font-weight: 700;
  cursor: pointer;
}
</style>
