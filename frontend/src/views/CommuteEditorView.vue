<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";

import AppIcon from "@/components/AppIcon.vue";
import SegmentedControl from "@/components/SegmentedControl.vue";
import TopBar from "@/components/TopBar.vue";
import { computeCustomRouteStats } from "@/composables/useCustomRouteStats";
import { useCommutesStore } from "@/stores/commutes";
import { useCustomRoutesStore } from "@/stores/customRoutes";
import { useFavoritesStore } from "@/stores/favorites";
import { useHomePrefsStore } from "@/stores/homePrefs";
import { useMetroStore } from "@/stores/metro";
import { COMMUTE_ICONS, COMMUTE_PRESETS, type Commute, type CommuteIcon } from "@/utils/commute";
import { buildIcs, DEFAULT_BUFFER_MINUTES, planLeave } from "@/utils/leave";
import { parseBusStopKey } from "@/utils/navigation";

const props = defineProps<{ id?: string }>();
const router = useRouter();
const commutes = useCommutesStore();
const customRoutes = useCustomRoutesStore();
const favorites = useFavoritesStore();
const prefs = useHomePrefsStore();
const metro = useMetroStore();

const ICON_LABELS: Record<CommuteIcon, string> = {
  briefcase: "公事包",
  home: "住家",
  school: "學校",
  heart: "愛心",
  run: "運動",
  route: "路線"
};
const DAYS = ["日", "一", "二", "三", "四", "五", "六"];

const form = reactive({
  name: "",
  icon: "briefcase" as CommuteIcon,
  mode: "metro" as "metro" | "bus",
  from: "",
  to: "",
  customRouteId: "",
  busKey: "",
  days: [1, 2, 3, 4, 5] as number[],
  start: "06:30",
  end: "10:00",
  arriveBy: "",
  // number 輸入框清空時會是空字串
  walkMinutes: 5 as number | string,
  bufferMinutes: DEFAULT_BUFFER_MINUTES as number | string,
  rideMinutes: "" as number | string
});
const error = ref("");

const stations = computed(() =>
  [...new Set(metro.lines.flatMap((l) => l.stations.map((s) => s.name)))].sort((a, b) =>
    a.localeCompare(b, "zh-TW")
  )
);
const busStops = computed(() => favorites.byType("bus-stop"));

const existing = props.id ? commutes.byId(props.id) : null;

onMounted(() => {
  metro.loadLines();
  if (!existing) return;
  Object.assign(form, {
    name: existing.name,
    icon: existing.icon,
    mode: existing.mode,
    from: existing.from ?? "",
    to: existing.to ?? "",
    customRouteId: existing.customRouteId ?? "",
    busKey: existing.bus
      ? `${existing.bus.routeId}|${existing.bus.direction}|${existing.bus.stop}`
      : "",
    days: [...existing.days],
    start: existing.start,
    end: existing.end,
    arriveBy: existing.arriveBy ?? "",
    walkMinutes: existing.walkMinutes ?? 5,
    bufferMinutes: existing.bufferMinutes ?? DEFAULT_BUFFER_MINUTES,
    rideMinutes: existing.rideMinutes ?? ""
  });
});

function applyPreset(preset: (typeof COMMUTE_PRESETS)[number]) {
  const { name, icon, start, end } = preset;
  Object.assign(form, { name, icon, start, end });
  // 上班：住家到公司；回家：反過來
  if (name === "上班") [form.from, form.to] = [prefs.homeStation, prefs.workStation];
  if (name === "回家") [form.from, form.to] = [prefs.workStation, prefs.homeStation];
}

function toggleDay(day: number) {
  form.days = form.days.includes(day)
    ? form.days.filter((d) => d !== day)
    : [...form.days, day].sort();
}

// 編輯舊通勤時，原本的公車站牌收藏可能已移除，仍要保留可選
const busOptions = computed(() => {
  const options = busStops.value.map((f) => ({ key: f.key, label: f.customName || f.label }));
  const bus = existing?.bus;
  if (bus) {
    const key = `${bus.routeId}|${bus.direction}|${bus.stop}`;
    if (!options.some((o) => o.key === key)) options.push({ key, label: bus.label });
  }
  return options;
});

// ---------- 出門時間建議
const estimate = ref<number | null>(null);
watch(
  () => [form.mode, form.from, form.to, form.customRouteId, metro.lines.length] as const,
  async ([mode, from, to, customRouteId]) => {
    estimate.value = null;
    if (mode !== "metro") return;
    let value: number | null = null;
    if (customRouteId) {
      const custom = customRoutes.byId(customRouteId);
      if (custom && metro.lines.length) {
        value = computeCustomRouteStats(custom.legs, metro.lines).estimatedMinutes;
      }
    } else if (from && to && from !== to) {
      value = await metro.estimateMinutes(from, to).catch(() => null);
    }
    // 查詢期間使用者改了起訖就丟掉舊結果
    if (from === form.from && to === form.to && customRouteId === form.customRouteId) {
      estimate.value = value;
    }
  },
  { immediate: true }
);

const optionalMinutes = (value: number | string) =>
  value === "" ? undefined : Math.min(600, Math.max(0, Math.round(Number(value))));

const timing = computed(() => ({
  arriveBy: form.arriveBy || undefined,
  walkMinutes: optionalMinutes(form.walkMinutes),
  bufferMinutes: optionalMinutes(form.bufferMinutes),
  rideMinutes: optionalMinutes(form.rideMinutes)
}));

const draft = computed<Commute>(() => ({
  id: existing?.id ?? "draft",
  name: form.name.trim() || "通勤",
  icon: form.icon,
  mode: form.mode,
  days: form.days,
  start: form.start,
  end: form.end,
  createdAt: existing?.createdAt ?? 0,
  ...timing.value
}));
const leave = computed(() => planLeave(draft.value, estimate.value));

function exportCalendar() {
  if (!leave.value) return;
  const ics = buildIcs(draft.value, leave.value);
  if (!ics) return (error.value = "請至少選擇一個星期");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "movego-commute.ics";
  link.click();
  URL.revokeObjectURL(url);
}

function save() {
  error.value = "";
  if (!form.name.trim()) return (error.value = "請輸入名稱");
  const commute: Commute = {
    id: existing?.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: form.name.trim().slice(0, 20),
    icon: form.icon,
    mode: form.mode,
    days: form.days,
    // 時段要嘛兩個都填，要嘛都不指定
    start: form.start && form.end ? form.start : "",
    end: form.start && form.end ? form.end : "",
    createdAt: existing?.createdAt ?? Date.now(),
    ...timing.value
  };
  if (form.mode === "bus") {
    const option = busOptions.value.find((o) => o.key === form.busKey);
    if (!option) return (error.value = "請選擇公車站牌");
    commute.bus = { ...parseBusStopKey(option.key), label: option.label };
  } else if (form.customRouteId) {
    commute.customRouteId = form.customRouteId;
  } else {
    if (!form.from || !form.to || form.from === form.to) {
      return (error.value = "請選擇不同的起點與終點");
    }
    commute.from = form.from;
    commute.to = form.to;
  }
  commutes.save(commute);
  router.push("/favorites");
}
</script>

<template>
  <div class="page page-narrow">
    <TopBar :title="id ? '編輯通勤' : '新增通勤'" back="history" />

    <div v-if="!id" class="presets">
      <button
        v-for="preset in COMMUTE_PRESETS"
        :key="preset.name"
        type="button"
        class="btn btn-outline"
        @click="applyPreset(preset)"
      >
        <AppIcon :name="preset.icon" :size="20" />{{ preset.name }}
      </button>
    </div>

    <form class="card" @submit.prevent="save">
      <label class="field">
        名稱
        <input v-model="form.name" class="input" maxlength="20" placeholder="例如：上班" />
      </label>

      <fieldset>
        <legend>圖示</legend>
        <div class="choices">
          <button
            v-for="icon in COMMUTE_ICONS"
            :key="icon"
            type="button"
            class="choice"
            :class="{ active: form.icon === icon }"
            :aria-pressed="form.icon === icon"
            :aria-label="ICON_LABELS[icon]"
            @click="form.icon = icon"
          >
            <AppIcon :name="icon" />
          </button>
        </div>
      </fieldset>

      <SegmentedControl
        v-model="form.mode"
        label="交通工具"
        :options="[
          { value: 'metro', label: '捷運' },
          { value: 'bus', label: '公車' }
        ]"
      />

      <template v-if="form.mode === 'metro'">
        <label v-if="customRoutes.items.length" class="field">
          走法
          <select v-model="form.customRouteId" class="input">
            <option value="">系統安排路線</option>
            <option v-for="r in customRoutes.items" :key="r.id" :value="r.id">{{ r.name }}</option>
          </select>
        </label>
        <template v-if="!form.customRouteId">
          <label class="field">
            起點
            <select v-model="form.from" class="input">
              <option value="" disabled>請選擇起點站</option>
              <option v-for="name in stations" :key="name" :value="name">{{ name }}</option>
            </select>
          </label>
          <label class="field">
            目的地
            <select v-model="form.to" class="input">
              <option value="" disabled>請選擇目的地站</option>
              <option v-for="name in stations" :key="name" :value="name">{{ name }}</option>
            </select>
          </label>
        </template>
      </template>

      <template v-else>
        <label v-if="busOptions.length" class="field">
          公車站牌
          <select v-model="form.busKey" class="input">
            <option value="" disabled>請選擇收藏的公車站牌</option>
            <option v-for="o in busOptions" :key="o.key" :value="o.key">{{ o.label }}</option>
          </select>
        </label>
        <p v-else class="muted">
          請先到
          <router-link class="link" to="/bus">公車頁</router-link>
          開啟路線，收藏你常搭的站牌。
        </p>
      </template>

      <fieldset>
        <legend>通勤時段（首頁會在這段時間優先顯示）</legend>
        <div class="choices">
          <button
            v-for="(label, day) in DAYS"
            :key="day"
            type="button"
            class="choice"
            :class="{ active: form.days.includes(day) }"
            :aria-pressed="form.days.includes(day)"
            :aria-label="`星期${label}`"
            @click="toggleDay(day)"
          >
            {{ label }}
          </button>
        </div>
        <div class="times">
          <input v-model="form.start" class="input" type="time" aria-label="開始時間" />
          <span>至</span>
          <input v-model="form.end" class="input" type="time" aria-label="結束時間" />
        </div>
      </fieldset>

      <fieldset>
        <legend>出門時間建議（選填）</legend>
        <label class="field">
          希望幾點抵達
          <input v-model="form.arriveBy" class="input" type="time" />
        </label>
        <template v-if="form.arriveBy">
          <div class="times">
            <label class="field grow">
              步行分鐘
              <input v-model="form.walkMinutes" class="input" type="number" min="0" max="600" />
            </label>
            <label class="field grow">
              緩衝分鐘
              <input v-model="form.bufferMinutes" class="input" type="number" min="0" max="600" />
            </label>
          </div>
          <label class="field">
            車程分鐘（含候車）
            <input
              v-model="form.rideMinutes"
              class="input"
              type="number"
              min="0"
              max="600"
              :placeholder="estimate === null ? '請自行填寫' : `粗估 ${estimate}`"
            />
          </label>
          <p v-if="leave" class="suggestion" role="status">
            建議 {{ leave.previousDay ? "前一天 " : "" }}<strong>{{ leave.leaveAt }}</strong> 出門
            <span class="muted">
              （車程 {{ leave.ride }}＋步行 {{ leave.walk }}＋緩衝 {{ leave.buffer }} 分）
            </span>
          </p>
          <p v-else class="muted">填入車程分鐘後會顯示建議時間。</p>
          <p class="muted hint">
            系統粗估只以站數與轉乘次數計算，未含候車與即時狀況；建議改填你實際的通勤時間。
          </p>
          <button
            type="button"
            class="btn btn-outline btn-block"
            :disabled="!leave"
            @click="exportCalendar"
          >
            加入行事曆（每週提醒）
          </button>
          <p class="muted hint">
            下載 .ics 檔後用行事曆開啟，關閉 MoveGo 也會由行事曆提醒。修改通勤後需重新加入。
          </p>
        </template>
      </fieldset>

      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button class="btn btn-block" type="submit">儲存通勤</button>
    </form>
  </div>
</template>

<style scoped>
.presets {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}

form {
  display: grid;
  gap: var(--space-4);
}

.field {
  display: grid;
  gap: var(--space-1);
  font-size: var(--font-sm);
  font-weight: 700;
}

fieldset {
  border: none;
  margin: 0;
  padding: 0;
  min-width: 0;
}

legend {
  padding: 0;
  margin-bottom: var(--space-2);
  font-size: var(--font-sm);
  font-weight: 700;
}

.choices {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.choice {
  min-width: 44px;
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-md);
  border: 1.5px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  font-weight: 700;
  cursor: pointer;
}

.choice.active {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-on-primary);
}

.times {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.times .input {
  flex: 1;
  min-width: 0;
}

.grow {
  flex: 1;
  min-width: 0;
}

.hint {
  font-size: var(--font-sm);
}

.error {
  margin: 0;
  color: var(--color-danger-text);
}
</style>
