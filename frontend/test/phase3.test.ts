import { buildBackup, mergeBackup, parseBackup, type BackupData } from "../src/utils/backup";
import { isActiveNow, sortCommutes, type Commute } from "../src/utils/commute";
import { busStopKey, itemLocation, parseBusStopKey } from "../src/utils/navigation";
import { shouldNotify } from "../src/utils/reminder";
import { searchStations } from "../src/utils/search";

const commute = (change: Partial<Commute> = {}): Commute => ({
  id: "c1",
  name: "上班",
  icon: "briefcase",
  mode: "metro",
  from: "淡水",
  to: "台北車站",
  days: [1, 2, 3, 4, 5],
  start: "07:00",
  end: "09:30",
  createdAt: 1,
  ...change
});

const data: BackupData = {
  favorites: [{ type: "stop", key: "台北車站", label: "台北車站", addedAt: 1 }],
  customRoutes: [],
  commutes: [commute()]
};

describe("通勤時段", () => {
  // 2026-12-14 是星期一
  const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m);

  it("只在指定星期與時段內", () => {
    expect(isActiveNow(commute(), at(14, 8))).toBe(true);
    expect(isActiveNow(commute(), at(14, 10))).toBe(false);
    expect(isActiveNow(commute(), at(13, 8))).toBe(false);
    expect(isActiveNow(commute({ start: "", end: "" }), at(14, 8))).toBe(false);
  });

  it("跨午夜的時段以開始日為準", () => {
    const night = commute({ days: [1], start: "23:00", end: "01:00" });
    expect(isActiveNow(night, at(14, 23, 30))).toBe(true);
    expect(isActiveNow(night, at(15, 0, 30))).toBe(true);
    expect(isActiveNow(night, at(14, 0, 30))).toBe(false);
  });

  it("目前時段排最前", () => {
    const home = commute({ id: "c2", start: "17:00", end: "20:00", createdAt: 0 });
    expect(sortCommutes([home, commute()], at(14, 8)).map((c) => c.id)).toEqual(["c1", "c2"]);
  });
});

describe("備份檔", () => {
  it("匯出後可原樣匯入", () => {
    const { data: parsed, skipped } = parseBackup(JSON.stringify(buildBackup(data)));
    expect(parsed).toEqual(data);
    expect(skipped).toBe(0);
  });

  it("拒絕非本 App 或較新版本的檔案", () => {
    expect(() => parseBackup("abc")).toThrow("JSON");
    expect(() => parseBackup("{}")).toThrow("不是 MoveGo");
    expect(() => parseBackup('{"app":"movego","version":9}')).toThrow("版本較新");
  });

  it("壞掉的項目略過並計數，路線色不接受任意 CSS", () => {
    const leg = { lineId: "R", lineName: "紅線", lineColor: "url(x)", from: "a", to: "b" };
    const { data: parsed, skipped } = parseBackup(
      JSON.stringify({
        app: "movego",
        version: 1,
        favorites: [{ type: "evil", key: "a", label: "a", addedAt: 1 }, null],
        customRoutes: [{ id: "r", name: "r", createdAt: 1, legs: [leg] }],
        commutes: [{ id: "x" }]
      })
    );
    expect(parsed).toEqual({ favorites: [], customRoutes: [], commutes: [] });
    expect(skipped).toBe(4);
  });

  it("合併保留現有項目且不重複", () => {
    const incoming: BackupData = {
      ...data,
      favorites: [
        { ...data.favorites[0], customName: "別名" },
        { type: "stop", key: "西門", label: "西門", addedAt: 2 }
      ]
    };
    const merged = mergeBackup(data, incoming);
    expect(merged.favorites.map((f) => [f.key, f.customName])).toEqual([
      ["台北車站", undefined],
      ["西門", undefined]
    ]);
    expect(merged.commutes).toHaveLength(1);
  });
});

describe("指定方向站牌", () => {
  it("鍵值可還原成公車頁網址", () => {
    const key = busStopKey("Taipei:307", "inbound", "西門");
    expect(parseBusStopKey(key)).toEqual({
      routeId: "Taipei:307",
      direction: "inbound",
      stop: "西門"
    });
    expect(itemLocation("bus-stop", key)).toEqual({
      path: "/bus",
      query: { route: "Taipei:307", dir: "inbound", stop: "西門" }
    });
  });
});

describe("到站提醒", () => {
  it("只依明確的到站時間觸發", () => {
    expect(shouldNotify("進站中", 3)).toBe(true);
    expect(shouldNotify("約 3 分鐘", 3)).toBe(true);
    expect(shouldNotify("約 4 分鐘", 3)).toBe(false);
    for (const status of ["無即時資料", "末班車已過", "尚未發車"]) {
      expect(shouldNotify(status, 10)).toBe(false);
    }
  });
});

describe("捷運站搜尋", () => {
  const lines = [
    {
      id: "R",
      name: "淡水信義線",
      color: "#e3002c",
      stations: [
        { id: "R10", name: "台北車站" },
        { id: "R22", name: "北投" },
        { id: "R22A", name: "新北投" }
      ]
    }
  ];

  it("支援站代碼、臺台互通，相符者排前面", () => {
    expect(searchStations(lines, "r10")[0].name).toBe("台北車站");
    expect(searchStations(lines, "臺北")[0].name).toBe("台北車站");
    expect(searchStations(lines, "北投").map((s) => s.name)).toEqual(["北投", "新北投"]);
    expect(searchStations(lines, " ")).toEqual([]);
  });
});
