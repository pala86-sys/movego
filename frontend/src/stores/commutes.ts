/** 我的通勤：使用者自訂的常走路線與時段，只存在 localStorage。 */
import { defineStore } from "pinia";

import { loadFromStorage, saveToStorage } from "@/utils/storage";
import { isCommute, type Commute } from "@/utils/commute";

const STORAGE_KEY = "movego:commutes";

export const useCommutesStore = defineStore("commutes", {
  state: () => ({
    items: loadFromStorage<Commute[]>(STORAGE_KEY, [], isCommute)
  }),
  getters: {
    byId: (state) => (id: string) => state.items.find((c) => c.id === id) ?? null
  },
  actions: {
    persist() {
      saveToStorage(STORAGE_KEY, this.items);
    },
    save(commute: Commute) {
      const index = this.items.findIndex((c) => c.id === commute.id);
      if (index === -1) this.items.push(commute);
      else this.items[index] = commute;
      this.persist();
    },
    remove(id: string) {
      this.items = this.items.filter((c) => c.id !== id);
      this.persist();
    },
    replaceAll(items: Commute[]) {
      this.items = items;
      this.persist();
    },
    clear() {
      this.replaceAll([]);
    }
  }
});
