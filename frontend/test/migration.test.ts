/** 舊版（main 分支）寫入的 localStorage 資料，升級後要原樣讀得到。 */
import { createPinia, setActivePinia } from "pinia";

import { useCustomRoutesStore } from "../src/stores/customRoutes";
import { useFavoritesStore } from "../src/stores/favorites";
import { useRecentQueriesStore } from "../src/stores/recentQueries";
import { useSettingsStore } from "../src/stores/settings";

const data = new Map<string, string>();

beforeEach(() => {
  data.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key)
  });
  setActivePinia(createPinia());
});
afterEach(() => vi.unstubAllGlobals());

const save = (key: string, value: unknown) => data.set(key, JSON.stringify(value));

describe("舊版資料遷移", () => {
  it("收藏保留並維持新到舊排序，改動後舊欄位仍在", () => {
    const old = [
      { type: "stop", key: "西門", label: "西門", addedAt: 1 },
      { type: "bus-route", key: "Taipei:307", label: "307 公車", addedAt: 2 },
      { type: "stop", key: "公館", label: "公館", addedAt: 3 }
    ];
    save("movego:favorites", old);
    const store = useFavoritesStore();
    expect(store.items).toEqual(old);
    expect(store.byType("stop").map((i) => i.key)).toEqual(["公館", "西門"]);
    store.rename("stop", "西門", "公司");
    expect(JSON.parse(data.get("movego:favorites")!)[0]).toEqual({ ...old[0], customName: "公司" });
  });

  it("自訂路線、最近查詢與功能開關", () => {
    const route = { id: "a", name: "上班", createdAt: 1, legs: [] };
    save("movego:custom-routes", [route]);
    save("movego:recent-queries", [
      { type: "metro-station", key: "淡水", label: "淡水", queriedAt: 1, fromKey: "北投" }
    ]);
    save("movego:settings", { bus: false });
    expect(useCustomRoutesStore().byId("a")).toEqual(route);
    expect(useRecentQueriesStore().items[0].fromKey).toBe("北投");
    const { flags } = useSettingsStore();
    expect([flags.bus, flags.metro, flags.nearbyYoubike]).toEqual([false, true, false]);
  });

  it("損毀的資料不讓 App 壞掉，並保留原文", () => {
    data.set("movego:favorites", "{壞掉");
    expect(useFavoritesStore().items).toEqual([]);
    expect(data.get("movego:favorites:corrupt")).toBe("{壞掉");
  });
});
