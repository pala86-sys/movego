<script setup lang="ts">
/** 主導覽：手機是底部列，平板是左側窄欄，桌面是含品牌名稱的 Sidebar。 */
import { computed } from "vue";
import { useRoute } from "vue-router";

import AppIcon from "@/components/AppIcon.vue";
import { useSettingsStore } from "@/stores/settings";
import type { IconName } from "@/utils/icons";

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  /** 其他也屬於這個分頁的路徑前綴 */
  also?: string[];
}

const settings = useSettingsStore();
const route = useRoute();

// 首頁與設定一律顯示；其餘分頁看「設定」頁的勾選狀態
const items = computed<NavItem[]>(() => [
  { to: "/", label: "首頁", icon: "home" },
  ...(settings.flags.metro ? [{ to: "/metro", label: "捷運", icon: "metro" as const }] : []),
  ...(settings.flags.bus
    ? [{ to: "/bus", label: "公車", icon: "bus" as const, also: ["/stop"] }]
    : []),
  ...(settings.flags.nearby ? [{ to: "/nearby", label: "附近", icon: "nearby" as const }] : []),
  ...(settings.flags.favorites
    ? [
        {
          to: "/favorites",
          label: "收藏",
          icon: "star" as const,
          also: ["/custom-routes", "/commute"]
        }
      ]
    : []),
  { to: "/settings", label: "設定", icon: "settings" }
]);

const isActive = (item: NavItem) =>
  item.to === "/"
    ? route.path === "/"
    : [item.to, ...(item.also ?? [])].some(
        (prefix) => route.path === prefix || route.path.startsWith(prefix + "/")
      );
</script>

<template>
  <nav class="app-nav" aria-label="主要導覽">
    <div class="brand">
      <strong>MoveGo</strong>
      <span>想去哪，就出發。</span>
    </div>
    <router-link
      v-for="item in items"
      :key="item.to"
      :to="item.to"
      class="nav-item"
      :class="{ active: isActive(item) }"
      :aria-current="isActive(item) ? 'page' : undefined"
    >
      <AppIcon :name="item.icon" />
      <span>{{ item.label }}</span>
    </router-link>
  </nav>
</template>

<style scoped>
.app-nav {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  height: calc(var(--nav-height) + var(--safe-bottom));
  padding-bottom: var(--safe-bottom);
  display: flex;
  background: var(--color-surface);
  border-top: 1px solid var(--color-border);
  z-index: 1100;
}

.brand {
  display: none;
}

.nav-item {
  flex: 1;
  min-width: 0;
  min-height: 48px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  color: var(--color-text-muted);
  font-size: var(--font-xs);
  font-weight: 600;
}

.nav-item.active {
  color: var(--color-primary);
  font-weight: 800;
}

@media (min-width: 768px) {
  .app-nav {
    top: 0;
    right: auto;
    width: calc(var(--rail-width) + var(--safe-left));
    height: auto;
    padding: var(--space-3) var(--space-2) var(--space-3) calc(var(--space-2) + var(--safe-left));
    flex-direction: column;
    gap: var(--space-1);
    overflow-y: auto;
    border-top: none;
    border-right: 1px solid var(--color-border);
  }
  .nav-item {
    flex: none;
    min-height: 60px;
    border-radius: var(--radius-md);
  }
  .nav-item:hover {
    background: var(--color-surface-2);
  }
  .nav-item.active {
    background: var(--color-primary-soft);
  }
}

@media (min-width: 1024px) {
  .app-nav {
    width: calc(var(--sidebar-width) + var(--safe-left));
    padding: var(--space-4) var(--space-3);
  }
  .brand {
    display: flex;
    flex-direction: column;
    padding: 0 var(--space-3) var(--space-4);
  }
  .brand strong {
    font-size: var(--font-lg);
    color: var(--color-primary);
  }
  .brand span {
    font-size: var(--font-xs);
    color: var(--color-text-muted);
  }
  .nav-item {
    flex-direction: row;
    justify-content: flex-start;
    gap: var(--space-3);
    min-height: 48px;
    padding: 0 var(--space-3);
    font-size: var(--font-md);
  }
}
</style>
