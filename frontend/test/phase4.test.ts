import { parseBackup, buildBackup } from "../src/utils/backup";
import { itemLocation } from "../src/utils/navigation";
import { delayText, parseRailKey, taipeiNow } from "../src/utils/rail";

describe("鐵路收藏", () => {
  it("區間與車站收藏開到對應畫面", () => {
    expect(itemLocation("rail-od", "thsr|1000|1070")).toEqual({
      path: "/rail",
      query: { sys: "thsr", from: "1000", to: "1070" }
    });
    expect(itemLocation("rail-station", "tra|1000")).toEqual({
      path: "/rail",
      query: { sys: "tra", from: "1000", tab: "board" }
    });
    expect(parseRailKey("tra|1000|1020")).toEqual({ system: "tra", from: "1000", to: "1020" });
  });

  it("鐵路收藏可匯出再匯入", () => {
    const item = { type: "rail-od" as const, key: "tra|1000|1020", label: "台鐵", addedAt: 1 };
    const file = JSON.stringify(buildBackup({ favorites: [item], customRoutes: [], commutes: [] }));
    expect(parseBackup(file).data.favorites).toEqual([item]);
  });

  it("誤點文字與台灣日期", () => {
    expect([delayText(0), delayText(5)]).toEqual(["準點", "晚 5 分"]);
    expect(taipeiNow(0, Date.parse("2026-12-14T16:30:00Z"))).toEqual({
      date: "2026-12-15",
      time: "00:30"
    });
  });
});
