/** 首頁個人化：卡片順序、隱藏項目、起始頁、住家與公司附近車站。只存在本機。 */
import { defineStore } from "pinia";

import { loadFromStorage, saveToStorage } from "@/utils/storage";

const STORAGE_KEY = "movego:home";

export const HOME_CARDS = [
  { id: "shortcuts", label: "交通工具快捷入口" },
  { id: "commute", label: "我的通勤" },
  { id: "alerts", label: "交通公告" },
  { id: "arrivals", label: "收藏站牌到站" },
  { id: "nearby", label: "附近交通" },
  { id: "favorites", label: "常用收藏" },
  { id: "recent", label: "最近查詢" }
] as const;
export type HomeCardId = (typeof HOME_CARDS)[number]["id"];

export const START_PAGES = [
  { value: "/", label: "首頁" },
  { value: "/metro", label: "捷運" },
  { value: "/bus", label: "公車" },
  { value: "/nearby", label: "附近" },
  { value: "/favorites", label: "收藏" }
];

export const SHORTCUT_IDS = [
  "metro",
  "bus",
  "nearby",
  "bike",
  "parking",
  "rail",
  "alerts"
] as const;
export type ShortcutId = (typeof SHORTCUT_IDS)[number];

interface Prefs {
  order: string[];
  hidden: string[];
  shortcutOrder: string[];
  startPage: string;
  homeStation: string;
  workStation: string;
}

const defaults = (): Prefs => ({
  order: HOME_CARDS.map((c) => c.id),
  hidden: [],
  shortcutOrder: [...SHORTCUT_IDS],
  startPage: "/",
  homeStation: "",
  workStation: ""
});

/** 保留已知項目的使用者順序，之後新增的項目補在後面。 */
export function mergeOrder<T extends string>(saved: unknown, all: readonly T[]): T[] {
  const known = (Array.isArray(saved) ? saved : []).filter((id): id is T => all.includes(id));
  return [...new Set([...known, ...all])];
}

export const useHomePrefsStore = defineStore("homePrefs", {
  state: (): Prefs => ({ ...defaults(), ...loadFromStorage<Partial<Prefs>>(STORAGE_KEY, {}) }),
  getters: {
    cards: (state) =>
      mergeOrder(
        state.order,
        HOME_CARDS.map((c) => c.id)
      ),
    shortcuts: (state) => mergeOrder(state.shortcutOrder, SHORTCUT_IDS)
  },
  actions: {
    update(change: Partial<Prefs>) {
      this.$patch(change);
      saveToStorage(STORAGE_KEY, this.$state);
    },
    move(list: "order" | "shortcutOrder", id: string, delta: number) {
      const items: string[] = [...(list === "order" ? this.cards : this.shortcuts)];
      const from = items.indexOf(id);
      const to = from + delta;
      if (from === -1 || to < 0 || to >= items.length) return;
      items.splice(to, 0, ...items.splice(from, 1));
      this.update({ [list]: items });
    },
    toggleHidden(id: string) {
      const hidden = this.hidden.includes(id)
        ? this.hidden.filter((h) => h !== id)
        : [...this.hidden, id];
      this.update({ hidden });
    },
    /** 重設版面與起始頁；住家與公司車站保留 */
    resetLayout() {
      const { order, hidden, shortcutOrder, startPage } = defaults();
      this.update({ order, hidden, shortcutOrder, startPage });
    },
    clear() {
      this.update(defaults());
    }
  }
});
