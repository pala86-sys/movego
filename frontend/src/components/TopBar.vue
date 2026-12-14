<script setup lang="ts">
import { useRouter } from "vue-router";

import AppIcon from "@/components/AppIcon.vue";
import { useTheme } from "@/composables/useTheme";

const props = defineProps<{
  title: string;
  subtitle?: string;
  /** 返回的目的地；"history" 表示回上一頁 */
  back?: string;
}>();

const { theme, toggle } = useTheme();
const router = useRouter();

function goBack() {
  // 直接開啟深層網址時沒有上一頁，回首頁避免死路
  if (props.back === "history") {
    if (window.history.state?.back) router.back();
    else router.push("/");
  } else if (props.back) router.push(props.back);
}
</script>

<template>
  <header class="top-bar">
    <button v-if="back" class="icon-btn" type="button" aria-label="返回" @click="goBack">
      <AppIcon name="back" />
    </button>
    <div class="titles">
      <h1>{{ title }}</h1>
      <p v-if="subtitle">{{ subtitle }}</p>
    </div>
    <slot />
    <button class="icon-btn" type="button" aria-label="切換深色模式" @click="toggle">
      <AppIcon :name="theme === 'dark' ? 'sun' : 'moon'" />
    </button>
  </header>
</template>

<style scoped>
.top-bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-4);
}

.titles {
  flex: 1;
  min-width: 0;
}

h1 {
  font-size: var(--font-xl);
  line-height: 1.3;
  overflow-wrap: anywhere;
}

p {
  margin: 0;
  font-size: var(--font-sm);
  color: var(--color-text-muted-strong);
}
</style>
