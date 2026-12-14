<script setup lang="ts">
/** 收藏、自訂路線與通勤的匯出／匯入。匯入前先預覽，覆蓋需另外確認。 */
import { ref } from "vue";

import AppIcon from "@/components/AppIcon.vue";
import { useCommutesStore } from "@/stores/commutes";
import { useCustomRoutesStore } from "@/stores/customRoutes";
import { useFavoritesStore } from "@/stores/favorites";
import { useToastStore } from "@/stores/toast";
import {
  buildBackup,
  MAX_BACKUP_BYTES,
  mergeBackup,
  parseBackup,
  type BackupData
} from "@/utils/backup";

const favorites = useFavoritesStore();
const customRoutes = useCustomRoutesStore();
const commutes = useCommutesStore();
const toast = useToastStore();

const pending = ref<{ data: BackupData; skipped: number } | null>(null);
const error = ref("");
const confirmReplace = ref(false);

const current = (): BackupData => ({
  favorites: favorites.items,
  customRoutes: customRoutes.items,
  commutes: commutes.items
});

function exportFile() {
  const backup = buildBackup(current());
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `movego-backup-${backup.exportedAt.slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

async function choose(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  pending.value = null;
  confirmReplace.value = false;
  error.value = "";
  if (!file) return;
  if (file.size > MAX_BACKUP_BYTES) {
    error.value = "檔案太大，不像是 MoveGo 備份檔";
    return;
  }
  try {
    pending.value = parseBackup(await file.text());
  } catch (err) {
    error.value = err instanceof Error ? err.message : "無法讀取檔案";
  }
}

function apply(data: BackupData, message: string) {
  favorites.replaceAll(data.favorites);
  customRoutes.replaceAll(data.customRoutes);
  commutes.replaceAll(data.commutes);
  pending.value = null;
  toast.show({ message }, 3000);
}
</script>

<template>
  <div class="backup">
    <button type="button" class="btn btn-outline btn-block" @click="exportFile">
      <AppIcon name="download" :size="20" />匯出收藏與通勤
    </button>
    <label class="btn btn-outline btn-block file">
      <AppIcon name="upload" :size="20" />匯入備份檔
      <input type="file" class="visually-hidden" accept=".json,application/json" @change="choose" />
    </label>
    <p v-if="error" class="error" role="alert">{{ error }}</p>

    <div v-if="pending" class="confirm" role="status">
      <p>
        檔案內有 {{ pending.data.favorites.length }} 個收藏、{{
          pending.data.customRoutes.length
        }}
        條自訂路線、{{ pending.data.commutes.length }} 筆通勤<template v-if="pending.skipped"
          >，另有 {{ pending.skipped }} 筆格式不符已略過</template
        >。
      </p>
      <button
        type="button"
        class="btn"
        @click="apply(mergeBackup(current(), pending.data), '已合併匯入')"
      >
        合併（重複的保留現有）
      </button>
      <button
        v-if="!confirmReplace"
        type="button"
        class="btn btn-outline btn-danger"
        @click="confirmReplace = true"
      >
        覆蓋現有資料
      </button>
      <button
        v-else
        type="button"
        class="btn btn-outline btn-danger"
        @click="apply(pending.data, '已覆蓋匯入')"
      >
        確定覆蓋，現有收藏會被取代
      </button>
      <button type="button" class="btn btn-outline" @click="pending = null">取消</button>
    </div>
  </div>
</template>

<style scoped>
.backup {
  display: grid;
  gap: var(--space-2);
}

.file:focus-within {
  outline: 3px solid var(--color-primary);
  outline-offset: 2px;
}

.error {
  margin: 0;
  color: var(--color-danger-text);
  font-size: var(--font-sm);
}

.confirm {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.confirm p {
  width: 100%;
  margin: 0;
  font-size: var(--font-sm);
}
</style>
