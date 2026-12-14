<script setup lang="ts">
/** 新版本提示：使用者確認後才重新載入。收藏與設定在 localStorage，不受影響。 */
import { useRegisterSW } from "virtual:pwa-register/vue";

const CHECK_MS = 60 * 60 * 1000;

const { needRefresh, updateServiceWorker } = useRegisterSW({
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    // 長時間開著的 App 每小時檢查一次；背景或離線時不查
    setInterval(() => {
      if (!document.hidden && navigator.onLine) registration.update().catch(() => {});
    }, CHECK_MS);
  }
});
</script>

<template>
  <div v-if="needRefresh" class="update card" role="status">
    <span>MoveGo 有新版本</span>
    <button type="button" class="btn" @click="updateServiceWorker(true)">更新</button>
    <button type="button" class="btn btn-outline" @click="needRefresh = false">稍後</button>
  </div>
</template>

<style scoped>
.update {
  position: fixed;
  top: var(--space-2);
  left: var(--space-2);
  right: var(--space-2);
  z-index: 1300;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  max-width: 520px;
  margin: 0 auto;
}

.update span {
  flex: 1;
  font-weight: 700;
}
</style>
