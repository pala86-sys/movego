/** 由原 Python pytest（metro planner / tdx transforms / bike）移植的純函式測試，不發網路請求。 */
import { describe, expect, it } from "vitest";
import { statusFromAvailability as bikeStatus } from "../src/bike";
import { makeRouteId, parseRouteId, statusFromEta } from "../src/bus";
import {
  applyTerminusExtensions,
  MINUTES_PER_STOP,
  MINUTES_PER_TRANSFER,
  planRoute,
  searchStationsIn,
  splitIntoContiguousSegments,
  statusFromLiveboardEntry,
  type MetroLine,
} from "../src/metro";
import { mockArrivalStatus } from "../src/mock";
import { statusFromAvailability as parkingStatus } from "../src/parking";

const st = (name: string) => ({ id: name, name });

// 綠線 G: G1-G2-G3-G4；藍線 B: B1-G3-B2（G3 為轉乘站）
const LINES: MetroLine[] = [
  { id: "G", name: "綠線", color: "#008659", stations: ["G1", "G2", "G3", "G4"].map(st) },
  { id: "B", name: "藍線", color: "#0070bd", stations: ["B1", "G3", "B2"].map(st) },
];

describe("planRoute", () => {
  it("single line, no transfer", () => {
    const plan = planRoute(LINES, "G1", "G4")!;
    expect(plan.transfer_count).toBe(0);
    expect(plan.total_stop_count).toBe(3);
    expect(plan.estimated_minutes).toBe(3 * MINUTES_PER_STOP);
    expect(plan.legs.map((l) => l.line_id)).toEqual(["G"]);
    expect(plan.legs[0].board_station).toBe("G1");
    expect(plan.legs[0].alight_station).toBe("G4");
  });

  it("one transfer", () => {
    const plan = planRoute(LINES, "G1", "B2")!;
    expect(plan.transfer_count).toBe(1);
    expect(plan.legs.map((l) => l.line_id)).toEqual(["G", "B"]);
    expect(plan.total_stop_count).toBe(3);
    expect(plan.legs[0].alight_station).toBe("G3");
    expect(plan.legs[1].board_station).toBe("G3");
    expect(plan.estimated_minutes).toBe(3 * MINUTES_PER_STOP + MINUTES_PER_TRANSFER);
  });

  it("starting at an interchange uses the line that is actually ridden", () => {
    const plan = planRoute(LINES, "G3", "B2")!;
    expect(plan.transfer_count).toBe(0);
    expect(plan.legs.map((l) => l.line_id)).toEqual(["B"]);
  });

  it("same or unknown station returns null", () => {
    expect(planRoute(LINES, "G2", "G2")).toBeNull();
    expect(planRoute(LINES, "G1", "不存在的站")).toBeNull();
    expect(planRoute(LINES, "也不存在", "G4")).toBeNull();
  });

  it("searchStations dedupes shared station name", () => {
    expect(searchStationsIn(LINES, "G3")).toEqual([{ name: "G3", line_ids: ["B", "G"] }]);
  });
});

describe("applyTerminusExtensions", () => {
  const names = (s: { name: string }[]) => s.map((x) => x.name);
  it("prepends when anchor is first", () => {
    const out = applyTerminusExtensions("R", [
      { id: "R02", name: "象山" },
      { id: "R03", name: "台北101/世貿" },
    ]);
    expect(names(out)).toEqual(["廣慈/奉天宮", "象山", "台北101/世貿"]);
  });
  it("appends when anchor is last", () => {
    const out = applyTerminusExtensions("R", [
      { id: "R03", name: "台北101/世貿" },
      { id: "R02", name: "象山" },
    ]);
    expect(names(out)).toEqual(["台北101/世貿", "象山", "廣慈/奉天宮"]);
  });
  it("is a no-op when already present, anchor absent, or other line", () => {
    const has = [st("廣慈/奉天宮"), st("象山")];
    expect(names(applyTerminusExtensions("R", has))).toEqual(["廣慈/奉天宮", "象山"]);
    expect(names(applyTerminusExtensions("R", [st("台北車站")]))).toEqual(["台北車站"]);
    expect(names(applyTerminusExtensions("BL", [st("市政府"), st("象山")]))).toEqual(["市政府", "象山"]);
  });
});

describe("statusFromEta", () => {
  it("handles missing / not departed", () => {
    expect(statusFromEta(null)).toBe("無即時資料");
    expect(statusFromEta({ StopStatus: 1, EstimateTime: 10 })).toBe("尚未發車");
    expect(statusFromEta({ StopStatus: 0 })).toBe("無即時資料");
  });
  it("arriving and minutes", () => {
    expect(statusFromEta({ EstimateTime: 20 })).toBe("進站中");
    expect(statusFromEta({ EstimateTime: 200 })).toBe("約 3 分鐘");
    expect(statusFromEta({ EstimateTime: 40 })).toBe("約 1 分鐘");
  });
});

describe("route id", () => {
  it("round trips and defaults", () => {
    expect(parseRouteId(makeRouteId("NewTaipei", "橘20"))).toEqual(["NewTaipei", "橘20"]);
    expect(parseRouteId("307")).toEqual(["Taipei", "307"]);
    expect(parseRouteId("Foo:bar")).toEqual(["Taipei", "Foo:bar"]);
  });
});

describe("splitIntoContiguousSegments", () => {
  it("keeps contiguous sequence together", () => {
    const raw = [{ Sequence: 1 }, { Sequence: 2 }, { Sequence: 3 }];
    expect(splitIntoContiguousSegments(raw)).toEqual([raw]);
  });
  it("splits on gaps and sorts first", () => {
    const segs = splitIntoContiguousSegments([
      { Sequence: 51 },
      { Sequence: 1 },
      { Sequence: 50 },
      { Sequence: 2 },
    ]);
    expect(segs.map((s) => s.length)).toEqual([2, 2]);
    expect(segs[0][0].Sequence).toBe(1);
  });
});

describe("statusFromLiveboardEntry", () => {
  it("covers the cases", () => {
    expect(statusFromLiveboardEntry({ ServiceStatus: 1, EstimateTime: 3 })).toBe("尚未發車");
    expect(statusFromLiveboardEntry({})).toBe("無即時資料");
    expect(statusFromLiveboardEntry({ EstimateTime: 0 })).toBe("進站中");
    expect(statusFromLiveboardEntry({ EstimateTime: 5 })).toBe("約 5 分鐘");
  });
});

describe("bike statusFromAvailability", () => {
  it("none → no data", () => {
    expect(bikeStatus(null)).toEqual({ status: "無即時資料", rent: null, general: null, electric: null, ret: null });
  });
  it("normal with split", () => {
    expect(
      bikeStatus({
        ServiceStatus: 1,
        AvailableRentBikes: 12,
        AvailableReturnBikes: 8,
        AvailableRentBikesDetail: { GeneralBikes: 9, ElectricBikes: 3 },
      }),
    ).toEqual({ status: "正常", rent: 12, general: 9, electric: 3, ret: 8 });
  });
  it("missing detail keeps total only; status codes", () => {
    expect(bikeStatus({ ServiceStatus: 1, AvailableRentBikes: 5, AvailableReturnBikes: 10 })).toMatchObject({
      rent: 5,
      general: null,
      electric: null,
      ret: 10,
    });
    expect(bikeStatus({ ServiceStatus: 2 }).status).toBe("暫停營運");
    expect(bikeStatus({ ServiceStatus: 0 }).status).toBe("停止營運");
    expect(bikeStatus({ AvailableRentBikes: 3 }).status).toBe("正常");
  });
});

describe("parking statusFromAvailability", () => {
  it("covers the cases", () => {
    expect(parkingStatus(null)).toEqual(["無即時資料", null, null]);
    expect(parkingStatus({ FullStatus: 1, TotalSpaces: 10, AvailableSpaces: 0 })).toEqual(["已滿", 10, 0]);
    expect(parkingStatus({ ServiceStatus: 2, TotalSpaces: 10, AvailableSpaces: 5 })[0]).toBe("非服務時間");
    expect(parkingStatus({ ServiceStatus: 1, TotalSpaces: 10, AvailableSpaces: 5 })).toEqual(["正常", 10, 5]);
  });
});

describe("mockArrivalStatus", () => {
  it("is stable within a 30s bucket and in the allowed set", () => {
    const t = 1_700_000_000_000;
    const a = mockArrivalStatus("307", "去程", "台北車站", t);
    expect(mockArrivalStatus("307", "去程", "台北車站", t + 5000)).toBe(a);
    expect(a).toMatch(/^(進站中|約 \d+ 分鐘|尚未發車)$/);
  });
});
