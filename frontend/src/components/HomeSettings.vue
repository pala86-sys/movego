<script setup lang="ts">
/** 首頁個人化：卡片與快捷入口順序、起始頁、住家與公司車站。 */
import { computed, onMounted } from "vue";

import AppIcon from "@/components/AppIcon.vue";
import { HOME_CARDS, START_PAGES, useHomePrefsStore } from "@/stores/homePrefs";
import { useMetroStore } from "@/stores/metro";

const prefs = useHomePrefsStore();
const metro = useMetroStore();
onMounted(() => metro.loadLines());

const stations = computed(() =>
  [...new Set(metro.lines.flatMap((l) => l.stations.map((s) => s.name)))].sort((a, b) =>
    a.localeCompare(b, "zh-TW")
  )
);

const CARD_LABELS = Object.fromEntries(HOME_CARDS.map((c) => [c.id, c.label]));
const SHORTCUT_LABELS = {
  metro: "捷運",
  bus: "公車",
  nearby: "附近站牌",
  bike: "YouBike",
  parking: "停車場",
  rail: "台鐵高鐵",
  alerts: "交通公告"
};

const value = (event: Event) => (event.target as HTMLSelectElement).value;
</script>

<template>
  <div class="card">
    <label class="field">
      開啟 App 時顯示
      <select
        class="input"
        :value="prefs.startPage"
        @change="prefs.update({ startPage: value($event) })"
      >
        <option v-for="page in START_PAGES" :key="page.value" :value="page.value">
          {{ page.label }}
        </option>
      </select>
    </label>
    <label class="field">
      住家附近車站
      <select
        class="input"
        :value="prefs.homeStation"
        @change="prefs.update({ homeStation: value($event) })"
      >
        <option value="">未設定</option>
        <option v-for="name in stations" :key="name" :value="name">{{ name }}</option>
      </select>
    </label>
    <label class="field">
      公司／學校附近車站
      <select
        class="input"
        :value="prefs.workStation"
        @change="prefs.update({ workStation: value($event) })"
      >
        <option value="">未設定</option>
        <option v-for="name in stations" :key="name" :value="name">{{ name }}</option>
      </select>
    </label>

    <h3>首頁卡片（勾選顯示）</h3>
    <ul class="list">
      <li v-for="(id, index) in prefs.cards" :key="id">
        <div class="row">
          <label>
            <input
              type="checkbox"
              :checked="!prefs.hidden.includes(id)"
              @change="prefs.toggleHidden(id)"
            />
            {{ CARD_LABELS[id] }}
          </label>
          <button
            type="button"
            class="icon-btn"
            :disabled="index === 0"
            :aria-label="`上移 ${CARD_LABELS[id]}`"
            @click="prefs.move('order', id, -1)"
          >
            <AppIcon name="up" />
          </button>
          <button
            type="button"
            class="icon-btn"
            :disabled="index === prefs.cards.length - 1"
            :aria-label="`下移 ${CARD_LABELS[id]}`"
            @click="prefs.move('order', id, 1)"
          >
            <AppIcon name="down" />
          </button>
        </div>
      </li>
    </ul>

    <h3>常用交通工具順序</h3>
    <ul class="list">
      <li v-for="(id, index) in prefs.shortcuts" :key="id">
        <div class="row">
          <span>{{ SHORTCUT_LABELS[id] }}</span>
          <button
            type="button"
            class="icon-btn"
            :disabled="index === 0"
            :aria-label="`上移 ${SHORTCUT_LABELS[id]}`"
            @click="prefs.move('shortcutOrder', id, -1)"
          >
            <AppIcon name="up" />
          </button>
          <button
            type="button"
            class="icon-btn"
            :disabled="index === prefs.shortcuts.length - 1"
            :aria-label="`下移 ${SHORTCUT_LABELS[id]}`"
            @click="prefs.move('shortcutOrder', id, 1)"
          >
            <AppIcon name="down" />
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.field {
  display: grid;
  gap: var(--space-1);
  margin-bottom: var(--space-3);
  font-size: var(--font-sm);
  font-weight: 700;
}

h3 {
  margin: var(--space-3) 0 var(--space-1);
  font-size: var(--font-sm);
}

.row {
  display: flex;
  align-items: center;
  border-bottom: 1px solid var(--color-border);
}

.row > label,
.row > span {
  flex: 1;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 44px;
}

input[type="checkbox"] {
  width: 24px;
  height: 24px;
  accent-color: var(--color-primary);
}

.icon-btn:disabled {
  opacity: 0.35;
  cursor: default;
}
</style>
