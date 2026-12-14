/** 收藏管理：捷運站、公車路線、站牌，第一版資料只存在 localStorage。 */
import { defineStore } from "pinia";

import type { FavoriteItem, FavoriteType } from "@/types";
import { loadFromStorage, saveToStorage } from "@/utils/storage";

const STORAGE_KEY = "movego:favorites";

function keyOf(type: FavoriteType, key: string): string {
  return `${type}:${key}`;
}

const rank = (item: FavoriteItem) => item.order ?? -item.addedAt;

export const useFavoritesStore = defineStore("favorites", {
  state: () => ({
    items: loadFromStorage<FavoriteItem[]>(
      STORAGE_KEY,
      [],
      (i) => typeof i.type === "string" && typeof i.key === "string"
    )
  }),
  getters: {
    isFavorite: (state) => (type: FavoriteType, key: string) =>
      state.items.some((item) => keyOf(item.type, item.key) === keyOf(type, key)),
    byType: (state) => (type: FavoriteType) =>
      state.items.filter((item) => item.type === type).sort((a, b) => rank(a) - rank(b))
  },
  actions: {
    persist() {
      saveToStorage(STORAGE_KEY, this.items);
    },
    toggle(type: FavoriteType, key: string, label: string, at?: { lat: number; lng: number }) {
      const exists = this.items.find((item) => keyOf(item.type, item.key) === keyOf(type, key));
      if (exists) {
        this.items = this.items.filter((item) => item !== exists);
      } else {
        this.items.push({
          type,
          key,
          label,
          addedAt: Date.now(),
          ...(at ? { lat: at.lat, lng: at.lng } : {})
        });
      }
      this.persist();
    },
    rename(type: FavoriteType, key: string, name: string) {
      const item = this.items.find((i) => keyOf(i.type, i.key) === keyOf(type, key));
      if (!item) return;
      const trimmed = name.trim().slice(0, 30);
      if (trimmed && trimmed !== item.label) item.customName = trimmed;
      else delete item.customName;
      this.persist();
    },
    /** 把項目移到同類清單的指定位置 */
    moveTo(type: FavoriteType, key: string, index: number) {
      const list = this.byType(type);
      const from = list.findIndex((i) => i.key === key);
      if (from === -1) return;
      const [item] = list.splice(from, 1);
      list.splice(Math.max(0, Math.min(index, list.length)), 0, item);
      list.forEach((entry, i) => (entry.order = i));
      this.persist();
    },
    replaceAll(items: FavoriteItem[]) {
      this.items = items;
      this.persist();
    },
    /** 復原剛移除的項目 */
    restore(item: FavoriteItem) {
      if (this.items.some((i) => keyOf(i.type, i.key) === keyOf(item.type, item.key))) return;
      this.items.push(item);
      this.persist();
    },
    clear() {
      this.items = [];
      this.persist();
    },
    remove(type: FavoriteType, key: string) {
      this.items = this.items.filter((item) => keyOf(item.type, item.key) !== keyOf(type, key));
      this.persist();
    }
  }
});
