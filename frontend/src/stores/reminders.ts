/** 進行中的到站提醒。存在本機，重新整理頁面後仍有效（最長一小時）。 */
import { defineStore } from "pinia";

import { loadFromStorage, saveToStorage } from "@/utils/storage";
import { isExpired, isReminder, MAX_REMINDERS, type Reminder } from "@/utils/reminder";

const STORAGE_KEY = "movego:reminders";

const same = (a: Reminder, b: Pick<Reminder, "routeId" | "direction" | "stop">) =>
  a.routeId === b.routeId && a.direction === b.direction && a.stop === b.stop;

export const useRemindersStore = defineStore("reminders", {
  state: () => ({
    items: loadFromStorage<Reminder[]>(STORAGE_KEY, [], isReminder).filter((r) => !isExpired(r))
  }),
  getters: {
    find: (state) => (target: Pick<Reminder, "routeId" | "direction" | "stop">) =>
      state.items.find((r) => same(r, target)) ?? null
  },
  actions: {
    persist() {
      saveToStorage(STORAGE_KEY, this.items);
    },
    /** 超過上限回傳 false；同一站重新設定會覆蓋 */
    add(reminder: Reminder): boolean {
      const others = this.items.filter((r) => !same(r, reminder));
      if (others.length >= MAX_REMINDERS) return false;
      this.items = [...others, reminder];
      this.persist();
      return true;
    },
    remove(target: Pick<Reminder, "routeId" | "direction" | "stop">) {
      this.items = this.items.filter((r) => !same(r, target));
      this.persist();
    },
    clear() {
      this.items = [];
      this.persist();
    }
  }
});
