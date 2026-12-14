import { computeCustomRouteStats } from "../src/composables/useCustomRouteStats";
import { displayStatus, freshnessOf, parseMeta } from "../src/utils/freshness";
import { loadFromStorage } from "../src/utils/storage";

const NOW = Date.parse("2026-12-14T23:59:50+08:00");
const headers = (values: Record<string, string>) => ({
  get: (name: string) => values[name] ?? null
});

describe("資料狀態", () => {
  const live = parseMeta(headers({ "X-Data-Freshness": "LIVE", "X-Data-Max-Age": "60" }), NOW)!;

  it("到期加寬限後才算過期（跨午夜）", () => {
    expect(freshnessOf(live, NOW + 60_000, true)).toBe("LIVE");
    expect(freshnessOf(live, NOW + 91_000, true)).toBe("STALE");
  });

  it("離線時即時資料標為離線，靜態資料不變", () => {
    expect(freshnessOf(live, NOW, false)).toBe("OFFLINE");
    const fixed = parseMeta(headers({ "X-Data-Freshness": "CACHED" }), NOW)!;
    expect(freshnessOf(fixed, NOW + 86_400_000, false)).toBe("CACHED");
  });

  it("過期或離線不顯示倒數", () => {
    expect(displayStatus("約 3 分鐘", "STALE")).toBe("資料已過期");
    expect(displayStatus("約 3 分鐘", "OFFLINE")).toBe("目前離線");
    expect(displayStatus("約 3 分鐘", "CACHED")).toBe("約 3 分鐘");
  });

  it("沒有狀態標頭（舊版後端）回傳 null", () => {
    expect(parseMeta(headers({}))).toBeNull();
  });
});

describe("loadFromStorage", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    Object.assign(globalThis, {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v)
      }
    });
  });

  it("JSON 損毀或型別錯誤時回預設值並保留原文", () => {
    for (const raw of ["{oops", '{"a":1}', "null"]) {
      store.set("k", raw);
      expect(loadFromStorage<unknown[]>("k", [])).toEqual([]);
      expect(store.get("k:corrupt")).toBe(raw);
    }
  });

  it("只丟掉壞掉的項目", () => {
    store.set("k", '[{"id":"a"},null,3,{"x":1}]');
    expect(loadFromStorage<unknown[]>("k", [], (i) => typeof i.id === "string")).toEqual([
      { id: "a" }
    ]);
    expect(store.has("k:corrupt")).toBe(true);
  });
});

describe("支線拆出後的舊自訂路線", () => {
  const line = (id: string, names: string[]) => ({
    id,
    name: id,
    color: "#000",
    stations: names.map((name) => ({ id: name, name }))
  });
  const lines = [line("R", ["紅樹林", "淡水", "北投"]), line("R-spur", ["北投", "新北投"])];
  const leg = (from: string, to: string) => ({
    lineId: "R",
    lineName: "R",
    lineColor: "#000",
    from,
    to
  });

  it("仍算得出站數", () => {
    expect(computeCustomRouteStats([leg("北投", "新北投")], lines).totalStopCount).toBe(1);
    expect(computeCustomRouteStats([leg("紅樹林", "新北投")], lines).totalStopCount).toBe(3);
    expect(computeCustomRouteStats([leg("新北投", "淡水")], lines).totalStopCount).toBe(2);
  });
});
