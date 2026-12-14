<script setup lang="ts">
import { computed, ref } from "vue";

import BackupPanel from "@/components/BackupPanel.vue";
import HomeSettings from "@/components/HomeSettings.vue";
import SegmentedControl from "@/components/SegmentedControl.vue";
import TopBar from "@/components/TopBar.vue";
import { useInstall } from "@/composables/useInstall";
import { useTheme, type TextSize, type ThemePreference } from "@/composables/useTheme";
import { useCommutesStore } from "@/stores/commutes";
import { useCustomRoutesStore } from "@/stores/customRoutes";
import { useFavoritesStore } from "@/stores/favorites";
import { useHomePrefsStore } from "@/stores/homePrefs";
import { useRecentQueriesStore } from "@/stores/recentQueries";
import { useRecentSearchesStore } from "@/stores/recentSearches";
import { useRemindersStore } from "@/stores/reminders";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toast";
import type { FeatureFlags } from "@/types";

const settings = useSettingsStore();
const recentStore = useRecentQueriesStore();
const favoritesStore = useFavoritesStore();
const customRoutesStore = useCustomRoutesStore();
const toast = useToastStore();
const commutesStore = useCommutesStore();
const homePrefs = useHomePrefsStore();
const searchesStore = useRecentSearchesStore();
const remindersStore = useRemindersStore();
const { appearance, setPreference, setAppearance } = useTheme();

const { canInstall, installed, install } = useInstall();

const version = __APP_VERSION__;
const buildDate = __BUILD_DATE__;

const themeValue = computed({
  get: () => appearance.preference,
  set: (value: ThemePreference) => setPreference(value)
});
const textSize = computed({
  get: () => appearance.textSize,
  set: (value: TextSize) => setAppearance({ textSize: value })
});

interface Row {
  key: keyof FeatureFlags;
  label: string;
  desc: string;
  /** 只有在父旗標開啟時才有意義 */
  requires?: keyof FeatureFlags;
}

const sections: { title: string; rows: Row[] }[] = [
  {
    title: "主要分頁",
    rows: [
      { key: "metro", label: "捷運", desc: "捷運路線查詢、路線圖選站" },
      { key: "bus", label: "公車", desc: "公車路線號碼搜尋、沿途站牌" },
      { key: "nearby", label: "附近", desc: "地圖查詢附近的站牌" },
      { key: "favorites", label: "收藏", desc: "收藏的捷運站、公車路線、站牌" }
    ]
  },
  {
    title: "附近頁與其他功能",
    rows: [
      { key: "nearbyParking", label: "附近停車場", desc: "路外停車場剩餘車位", requires: "nearby" },
      { key: "nearbyYoubike", label: "附近 YouBike", desc: "站點可借／可還", requires: "nearby" },
      { key: "customRoutes", label: "自訂路線安排", desc: "手動排出轉乘走法並存起來" }
    ]
  }
];

const isDisabled = (row: Row) => (row.requires ? !settings.flags[row.requires] : false);

// ---------- 資料管理：每個動作先說明影響，按第二次才執行
type Action = "recent" | "cache" | "reset" | "all";
const pending = ref<Action | null>(null);
const actions: { id: Action; label: string; impact: string; done: string }[] = [
  {
    id: "recent",
    label: "清除最近查詢",
    impact: "最近查詢與搜尋紀錄會清空；收藏與通勤不受影響。",
    done: "已清除最近查詢"
  },
  {
    id: "cache",
    label: "清除離線快取",
    impact: "已下載的地圖圖磚與路網資料會刪除，下次需要網路重新載入。",
    done: "已清除離線快取"
  },
  {
    id: "reset",
    label: "重設設定",
    impact: "功能開關、外觀與首頁版面恢復預設；收藏、通勤與查詢紀錄保留。",
    done: "設定已恢復預設"
  },
  {
    id: "all",
    label: "清除所有個人資料",
    impact: "收藏、通勤、自訂路線、住家與公司車站、查詢紀錄與設定全部刪除，無法復原。",
    done: "已清除所有個人資料"
  }
];

async function clearCache() {
  if (!("caches" in window)) return;
  // 只刪執行期快取；App 本身的預快取保留，離線仍可開啟
  const names = await caches.keys();
  await Promise.all(
    names.filter((n) => !n.startsWith("workbox-precache")).map((n) => caches.delete(n))
  );
}

function resetSettings() {
  settings.reset();
  setPreference("system");
  setAppearance({ textSize: "normal", reduceMotion: false });
}

async function run(action: (typeof actions)[number]) {
  pending.value = null;
  if (action.id === "recent") {
    recentStore.clear();
    searchesStore.clear();
  } else if (action.id === "cache") await clearCache();
  else if (action.id === "reset") {
    resetSettings();
    homePrefs.resetLayout();
  } else {
    recentStore.clear();
    favoritesStore.clear();
    customRoutesStore.clear();
    searchesStore.clear();
    commutesStore.clear();
    remindersStore.clear();
    homePrefs.clear();
    resetSettings();
  }
  toast.show({ message: action.done }, 3000);
}
</script>

<template>
  <div class="page page-narrow">
    <TopBar title="設定" />

    <h2 class="section-title">外觀</h2>
    <div class="card">
      <p class="field-label">主題</p>
      <SegmentedControl
        v-model="themeValue"
        label="主題"
        :options="[
          { value: 'light', label: '淺色' },
          { value: 'dark', label: '深色' },
          { value: 'system', label: '跟隨系統' }
        ]"
      />
      <p class="field-label">文字大小</p>
      <SegmentedControl
        v-model="textSize"
        label="文字大小"
        :options="[
          { value: 'normal', label: '標準' },
          { value: 'large', label: '大' },
          { value: 'xlarge', label: '特大' }
        ]"
      />
      <label class="toggle-row">
        <span class="toggle-text">
          <span class="item-title">減少動畫</span>
          <span class="item-sub">系統已開啟減少動態效果時也會自動套用</span>
        </span>
        <input
          type="checkbox"
          :checked="appearance.reduceMotion"
          @change="setAppearance({ reduceMotion: ($event.target as HTMLInputElement).checked })"
        />
      </label>
    </div>

    <template v-for="section in sections" :key="section.title">
      <h2 class="section-title">{{ section.title }}</h2>
      <div class="card">
        <label
          v-for="row in section.rows"
          :key="row.key"
          class="toggle-row"
          :class="{ disabled: isDisabled(row) }"
        >
          <span class="toggle-text">
            <span class="item-title">{{ row.label }}</span>
            <span class="item-sub">
              {{ row.desc }}{{ isDisabled(row) ? "（需先開啟「附近」）" : "" }}
            </span>
          </span>
          <input
            type="checkbox"
            :disabled="isDisabled(row)"
            :checked="settings.flags[row.key]"
            @change="settings.set(row.key, ($event.target as HTMLInputElement).checked)"
          />
        </label>
      </div>
    </template>

    <h2 class="section-title">首頁個人化</h2>
    <HomeSettings />

    <h2 class="section-title">備份與還原</h2>
    <div class="card"><BackupPanel /></div>

    <h2 class="section-title">資料管理</h2>
    <div class="card">
      <div v-for="action in actions" :key="action.id" class="data-row">
        <button
          type="button"
          class="btn btn-outline btn-block"
          :class="{ 'btn-danger': action.id === 'all' }"
          :aria-expanded="pending === action.id"
          @click="pending = pending === action.id ? null : action.id"
        >
          {{ action.label }}
        </button>
        <div v-if="pending === action.id" class="confirm">
          <p>{{ action.impact }}</p>
          <button type="button" class="btn" @click="run(action)">確定{{ action.label }}</button>
          <button type="button" class="btn btn-outline" @click="pending = null">取消</button>
        </div>
      </div>
    </div>

    <h2 class="section-title">安裝到主畫面</h2>
    <div class="card">
      <p v-if="installed">你正在使用已安裝的 MoveGo。</p>
      <template v-else>
        <button v-if="canInstall" type="button" class="btn btn-block" @click="install">
          安裝 MoveGo
        </button>
        <ul>
          <li>iPhone／iPad：用 Safari 開啟，點「分享」→「加入主畫面」。</li>
          <li>Android：Chrome 選單 →「安裝應用程式」或「加到主畫面」。</li>
          <li>電腦：Chrome 或 Edge 網址列右側的安裝圖示。</li>
        </ul>
      </template>
    </div>

    <h2 class="section-title">關於 MoveGo</h2>
    <div class="card about">
      <p>版本 {{ version }}（建置日期 {{ buildDate }}）</p>
      <details>
        <summary>更新內容</summary>
        <ul>
          <li>全新介面：側邊導覽、雙欄版面、地圖與清單並用</li>
          <li>捷運路線改為時間軸顯示，可展開中途站</li>
          <li>公車路線有固定網址，收藏可直接開啟</li>
          <li>資料過期、無資料與示範資料會明確標示</li>
          <li>全站搜尋、我的通勤、收藏排序與備份</li>
          <li>公車前景到站提醒、捷運首末班車、首頁個人化</li>
          <li>台鐵與高鐵時刻查詢、出門時間建議</li>
          <li>有新版本時先詢問再更新</li>
        </ul>
      </details>
      <details>
        <summary>資料來源</summary>
        <ul>
          <li>交通資料：交通部 TDX 運輸資料流通服務</li>
          <li>
            停車場：臺北市停車管理工程處、新北市政府交通局開放資料（政府資料開放授權條款第 1
            版）
          </li>
          <li>地圖：© OpenStreetMap 貢獻者</li>
        </ul>
      </details>
      <details>
        <summary>隱私權說明</summary>
        <ul>
          <li>收藏、通勤、住家與公司車站、查詢紀錄與設定只存在你的裝置上，不需要帳號。</li>
          <li>只有在你按下「定位」時才取得位置，不會持續追蹤。</li>
          <li>
            查詢附近交通時，座標會傳到本服務以查詢資料；本服務的紀錄不含請求網址與座標，查詢結果會以約
            100 公尺精度的座標短暫快取。為避免濫用，會依 IP 位址限制查詢頻率。
          </li>
          <li>顯示地圖時，你的瀏覽器會向 OpenStreetMap 下載目前畫面範圍的圖磚。</li>
          <li>點「導航」才會開啟 Google 地圖並帶入目的地座標。</li>
        </ul>
      </details>
      <details>
        <summary>使用條款</summary>
        <ul>
          <li>到站時間、車位與車輛數量僅供參考，請以現場公告與營運單位資訊為準。</li>
          <li>本服務非交通主管機關或營運單位的官方服務。</li>
        </ul>
      </details>
    </div>
  </div>
</template>

<style scoped>
.field-label {
  margin: var(--space-2) 0 var(--space-1);
  font-size: var(--font-sm);
  font-weight: 700;
}

.toggle-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: 56px;
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--color-border);
  cursor: pointer;
}

.toggle-row:last-child {
  border-bottom: none;
}

.toggle-row.disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.toggle-text {
  flex: 1;
  min-width: 0;
}

.item-title,
.item-sub {
  display: block;
}

input[type="checkbox"] {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  accent-color: var(--color-primary);
  cursor: inherit;
}

.data-row + .data-row {
  margin-top: var(--space-2);
}

.confirm {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  padding: var(--space-2) 0 var(--space-3);
}

.confirm p {
  width: 100%;
  margin: 0;
  font-size: var(--font-sm);
}

.about {
  font-size: var(--font-sm);
}

summary {
  min-height: 44px;
  display: list-item;
  align-content: center;
  font-weight: 700;
  cursor: pointer;
}

details ul {
  margin: 0 0 var(--space-2);
  padding-left: var(--space-5);
}
</style>
