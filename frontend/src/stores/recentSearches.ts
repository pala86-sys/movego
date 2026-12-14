/** 全站搜尋的最近關鍵字。 */
import { defineStore } from "pinia";

import { loadFromStorage, saveToStorage } from "@/utils/storage";

const STORAGE_KEY = "movego:recent-searches";
const MAX_ITEMS = 8;

export const useRecentSearchesStore = defineStore("recentSearches", {
  state: () => {
    const saved = loadFromStorage<unknown[]>(STORAGE_KEY, []);
    return { items: saved.filter((v): v is string => typeof v === "string") };
  },
  actions: {
    add(keyword: string) {
      const value = keyword.trim();
      if (!value) return;
      this.items = [value, ...this.items.filter((v) => v !== value)].slice(0, MAX_ITEMS);
      saveToStorage(STORAGE_KEY, this.items);
    },
    clear() {
      this.items = [];
      saveToStorage(STORAGE_KEY, this.items);
    }
  }
});
