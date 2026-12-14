/** 外觀偏好：主題（淺色／深色／跟隨系統）、文字大小、減少動畫。同步到 <html> 的 data-* 屬性。 */
import { computed, reactive } from "vue";

import { loadFromStorage, saveToStorage } from "@/utils/storage";

// 沿用舊版鍵值："light"／"dark"；沒有存值代表跟隨系統
const THEME_KEY = "movego:theme";
const APPEARANCE_KEY = "movego:appearance";

export type ThemePreference = "light" | "dark" | "system";
export type TextSize = "normal" | "large" | "xlarge";

const state = reactive({
  preference: "system" as ThemePreference,
  systemDark: false,
  textSize: "normal" as TextSize,
  reduceMotion: false
});

const resolved = computed<"light" | "dark">(() =>
  state.preference === "system" ? (state.systemDark ? "dark" : "light") : state.preference
);

function apply() {
  const root = document.documentElement;
  root.setAttribute("data-theme", resolved.value);
  root.setAttribute("data-text-size", state.textSize);
  root.setAttribute("data-motion", state.reduceMotion ? "reduce" : "normal");
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", resolved.value === "dark" ? "#141e2e" : "#0070bd");
}

function readTheme(): ThemePreference {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}

export function initTheme() {
  const media = window.matchMedia?.("(prefers-color-scheme: dark)");
  state.systemDark = !!media?.matches;
  media?.addEventListener("change", (event) => {
    state.systemDark = event.matches;
    apply();
  });
  state.preference = readTheme();
  const saved = loadFromStorage<{ textSize?: TextSize; reduceMotion?: boolean }>(
    APPEARANCE_KEY,
    {}
  );
  state.textSize =
    saved.textSize === "large" || saved.textSize === "xlarge" ? saved.textSize : "normal";
  state.reduceMotion = saved.reduceMotion === true;
  apply();
}

function setPreference(preference: ThemePreference) {
  state.preference = preference;
  try {
    if (preference === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, preference);
  } catch {
    // 儲存被封鎖時只在本次有效
  }
  apply();
}

function setAppearance(change: { textSize?: TextSize; reduceMotion?: boolean }) {
  Object.assign(state, change);
  saveToStorage(APPEARANCE_KEY, {
    textSize: state.textSize,
    reduceMotion: state.reduceMotion
  });
  apply();
}

export function useTheme() {
  return {
    theme: resolved,
    appearance: state,
    setPreference,
    setAppearance,
    toggle: () => setPreference(resolved.value === "dark" ? "light" : "dark")
  };
}
