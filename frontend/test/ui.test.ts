import { contrastRatio, textColorOn } from "../src/utils/color";
import { alternativeFor, placeKey, shouldSkip } from "../src/utils/nearby";
import { itemLocation } from "../src/utils/navigation";
import type { BikeStation } from "../src/types";

const station = (id: string, rent: number | null): BikeStation => ({
  id,
  name: id,
  address: "",
  lat: 25,
  lng: 121.5,
  status: "正常",
  available_rent: rent,
  available_return: 1,
  available_rent_general: null,
  available_rent_electric: null,
  distance_meters: 1
});

describe("路線色上的文字", () => {
  it("黃線用深色字、藍線用白字，且對比達 AA", () => {
    expect(textColorOn("#f8b61c")).toBe("#0f172a");
    expect(textColorOn("#0070bd")).toBe("#ffffff");
    for (const color of ["#f8b61c", "#0070bd", "#e3002c", "#008659", "#c48c31"]) {
      expect(contrastRatio(color, textColorOn(color))).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("附近查詢節流", () => {
  const last = { key: placeKey(25.0478, 121.517), at: 1_000 };
  it("同一地點 60 秒內略過，換地點 10 秒後可查", () => {
    expect(shouldSkip(last, placeKey(25.04781, 121.51702), 50_000)).toBe(true);
    expect(shouldSkip(last, placeKey(25.0143, 121.4637), 5_000)).toBe(true);
    expect(shouldSkip(last, placeKey(25.0143, 121.4637), 12_000)).toBe(false);
    expect(shouldSkip(last, last.key, 62_000)).toBe(false);
  });
});

describe("YouBike 替代站點", () => {
  it("只有確定沒車時才建議有車的站", () => {
    const all = [station("a", 0), station("b", 0), station("c", 3)];
    expect(alternativeFor(all[0], all)?.id).toBe("c");
    expect(alternativeFor(all[2], all)).toBeNull();
    expect(alternativeFor(station("x", null), all)).toBeNull();
  });
});

describe("收藏項目的目的地", () => {
  it("公車路線直接開到該路線", () => {
    expect(itemLocation("bus-route", "TPE1")).toEqual({ path: "/bus", query: { route: "TPE1" } });
    expect(itemLocation("metro-station", "淡水", "台北車站")).toEqual({
      path: "/metro",
      query: { from: "台北車站", to: "淡水" }
    });
  });
});
