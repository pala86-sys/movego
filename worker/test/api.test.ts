/** API 層整合測試：以假的 TDX／KV／D1 呼叫 worker.fetch，不發任何網路請求。 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBusStoreCheck, etaStatus, statusFromEta, pickSoonest } from "../src/bus";
import { cachedEntry, clearMemoryCache } from "../src/cache";
import snapshot from "../src/data/parking-lots.json";
import type { Env } from "../src/env";
import worker from "../src/index";
import { planRoute, splitKnownSpur, statusFromLiveboardEntry, type MetroLine, loadLines } from "../src/metro";
import { statusFromAvailability } from "../src/parking";
import { logPath, resetCooldown } from "../src/tdx";

const NOW = Date.parse("2026-12-14T10:00:00+08:00");

function fakeKv() {
  const store = new Map<string, string>();
  return {
    store,
    get: async (key: string) => (store.has(key) ? JSON.parse(store.get(key)!) : null),
    put: async (key: string, value: string) => void store.set(key, value),
    delete: async (key: string) => void store.delete(key),
  };
}

const ROW = {
  id: "Taipei:307",
  name: "307",
  operator: "測試客運",
  city: "Taipei",
  out_from: "甲站",
  out_to: "乙站",
  in_from: "乙站",
  in_to: "甲站",
  out_stops: JSON.stringify([
    ["甲站", "S1"],
    ["乙站", "S2"],
  ]),
  in_stops: JSON.stringify([
    ["乙站", "S3"],
    ["甲站", "S4"],
  ]),
};

function fakeDb(): D1Database {
  const statement = {
    bind: () => statement,
    first: async () => ROW,
    all: async () => ({ results: [ROW] }),
  };
  return { prepare: () => statement } as unknown as D1Database;
}

const env = (extra: Record<string, unknown> = {}) =>
  ({
    USE_TDX: "true",
    TDX_CLIENT_ID: "test-id",
    TDX_CLIENT_SECRET: "test-secret",
    ...extra,
  }) as unknown as Env;

const get = (path: string, e: Env = env()) =>
  worker.fetch(new Request(`https://test.invalid${path}`), e);

/** 假 TDX：token 一律成功，其餘交給 handler。 */
function stubTdx(handler: (url: URL) => Response) {
  const spy = vi.fn(async (input: string | URL) => {
    const url = new URL(String(input));
    return url.pathname.includes("/token") ? Response.json({ access_token: "t" }) : handler(url);
  });
  vi.stubGlobal("fetch", spy);
  return spy;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  clearMemoryCache();
  resetCooldown();
  resetBusStoreCheck();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("快取有效期限", () => {
  it("讀取 KV 不會延長期限", async () => {
    const e = env({ CACHE: fakeKv() });
    let calls = 0;
    const load = () => cachedEntry(e, "k", 60, async () => ++calls);
    await load();
    vi.setSystemTime(NOW + 59_000);
    clearMemoryCache(); // 模擬另一個 isolate
    const hit = await load();
    expect(hit).toMatchObject({ value: 1, fromCache: true, expiresAt: NOW + 60_000 });
    vi.setSystemTime(NOW + 61_000);
    expect((await load()).value).toBe(2);
  });
});

describe("到站狀態", () => {
  it("區分停駛代碼與無資料", () => {
    expect(statusFromEta(undefined)).toBe("無即時資料");
    expect(statusFromEta({ StopStatus: 2 })).toBe("交管不停靠");
    expect(statusFromEta({ StopStatus: 3 })).toBe("末班車已過");
    expect(statusFromEta({ StopStatus: 4 })).toBe("今日未營運");
    expect(statusFromLiveboardEntry({ ServiceStatus: 3 })).toBe("末班車已過");
  });

  it("倒數扣除經過時間，過舊不再倒數", () => {
    expect(statusFromEta({ EstimateTime: 300 }, 120)).toBe("約 3 分鐘");
    expect(statusFromEta({ EstimateTime: 300 }, 601)).toBe("資料已過期");
    expect(statusFromLiveboardEntry({ EstimateTime: 5 }, 130)).toBe("約 3 分鐘");
  });

  it("同站多筆取最近一班，跨午夜的來源時間正確計算", () => {
    expect(pickSoonest([{ EstimateTime: 600 }, { EstimateTime: 90 }, {}])).toEqual({
      EstimateTime: 90,
    });
    vi.setSystemTime(Date.parse("2026-12-15T00:01:00+08:00"));
    const eta = {
      fetchedAt: Date.now(),
      byUid: {
        S1: [{ Direction: 0, EstimateTime: 300, SrcUpdateTime: "2026-12-14T23:59:00+08:00" }],
      },
    };
    expect(etaStatus(eta, "S1", 0)).toBe("約 3 分鐘");
  });

  it("停車位負值視為沒有資料", () => {
    expect(statusFromAvailability({ TotalSpaces: 10, AvailableSpaces: -1 })).toEqual([
      "正常",
      10,
      null,
    ]);
  });
});

describe("捷運支線", () => {
  const line = (id: string, names: string[]): MetroLine => ({
    id,
    name: id,
    color: "#000",
    stations: names.map((name) => ({ id: name, name })),
  });

  it("新北投接在北投，而不是淡水", () => {
    const { main, branch } = splitKnownSpur("R", line("R", ["北投", "淡水", "新北投"]).stations);
    expect(main.map((s) => s.name)).toEqual(["北投", "淡水"]);
    expect(branch!.map((s) => s.name)).toEqual(["北投", "新北投"]);
  });

  it("內建靜態路網的蘆洲、迴龍支線也直通主線", async () => {
    const lines = await loadLines({ USE_TDX: "false" } as never);
    expect(planRoute(lines, "迴龍", "南勢角")!.transfer_count).toBe(0);
    expect(planRoute(lines, "蘆洲", "南勢角")!.transfer_count).toBe(0);
  });

  it("蘆洲直達南勢角不算轉乘，迴龍往蘆洲仍需轉乘", () => {
    const lines = [
      line("O", ["南勢角", "民權西路", "大橋頭", "迴龍"]),
      line("O-seg1", ["大橋頭", "蘆洲"]),
    ];
    expect(planRoute(lines, "蘆洲", "南勢角")).toMatchObject({
      transfer_count: 0,
      total_stop_count: 3,
    });
    expect(planRoute(lines, "迴龍", "南勢角")!.legs.map((l) => l.line_id)).toEqual(["O"]);
    expect(planRoute(lines, "迴龍", "蘆洲")!.transfer_count).toBe(1);
    // 直通路段的中途站與行駛方向
    expect(planRoute(lines, "蘆洲", "南勢角")!.legs[0]).toMatchObject({
      stations: ["蘆洲", "大橋頭", "民權西路", "南勢角"],
      direction: "南勢角",
    });
  });
});

describe("參數驗證", () => {
  it.each([
    ["/api/stop/nearby?lat=999&lng=999", "OUT_OF_SERVICE_AREA"],
    ["/api/stop/nearby?lat=25", "INVALID_PARAM"],
    ["/api/bike/nearby?lat=abc&lng=121", "INVALID_PARAM"],
    [`/api/stop/search?keyword=${"a".repeat(51)}`, "INVALID_PARAM"],
    ["/api/metro/liveboard", "INVALID_PARAM"],
  ])("%s → 422 %s", async (path, code) => {
    const spy = stubTdx(() => Response.json([]));
    const res = await get(path);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ errorCode: code });
    expect(spy).not.toHaveBeenCalled();
  });

  it("空白公車搜尋不回傳全部路線", async () => {
    expect(await (await get("/api/bus/search?keyword=")).json()).toEqual([]);
  });

  it("不存在的捷運站不查看板", async () => {
    const spy = stubTdx((url) =>
      Response.json(
        url.pathname.includes("StationOfLine")
          ? [{ LineID: "R", Stations: [{ Sequence: 1, StationName: { Zh_tw: "淡水" } }] }]
          : [],
      ),
    );
    expect((await get("/api/metro/liveboard?station=亂打")).status).toBe(404);
    expect(spy.mock.calls.some(([u]) => String(u).includes("LiveBoard"))).toBe(false);
  });
});

describe("資料狀態", () => {
  it("TDX 啟用但沒有 D1 資料時不回傳示範路線", async () => {
    const res = await get("/api/bus/search?keyword=307");
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ errorCode: "DATA_NOT_READY" });
  });

  it("未啟用 TDX 時明確標示 DEMO", async () => {
    const res = await get("/api/stop/arrivals?name=台北車站", env({ USE_TDX: "false" }));
    expect(res.headers.get("X-Data-Freshness")).toBe("DEMO");
    const body = (await res.json()) as { routes: { is_mock: boolean }[] };
    expect(body.routes.every((r) => r.is_mock)).toBe(true);
  });

  it("TDX 啟用時站牌搜尋不含模擬到站", async () => {
    const body = (await (
      await get("/api/stop/search?keyword=甲", env({ DB: fakeDb() }))
    ).json()) as { routes: { status: string; is_mock: boolean }[] }[];
    expect(body[0].routes.every((r) => r.status === "無即時資料" && !r.is_mock)).toBe(true);
  });

  it("站牌到站：LIVE → CACHED，不重打上游", async () => {
    const spy = stubTdx(() =>
      Response.json([{ StopUID: "S1", Direction: 0, EstimateTime: 240 }]),
    );
    const e = env({ DB: fakeDb() });
    const path = "/api/stop/arrivals?name=甲站";
    const first = await get(path, e);
    expect(first.headers.get("X-Data-Freshness")).toBe("LIVE");
    expect(first.headers.get("X-Data-Max-Age")).toBe("60");
    vi.setSystemTime(NOW + 30_000);
    const second = await get(path, e);
    expect(second.headers.get("X-Data-Freshness")).toBe("CACHED");
    expect(second.headers.get("X-Data-Max-Age")).toBe("30");
    expect(await second.json()).toMatchObject({
      routes: [{ direction: "去程", status: "約 4 分鐘" }, { status: "無即時資料" }],
    });
    expect(spy).toHaveBeenCalledTimes(2); // token + ETA
  });

  it("TDX 失敗時路線仍回傳靜態站牌", async () => {
    stubTdx(() => new Response("", { status: 500 }));
    const res = await get("/api/bus/Taipei%3A307", env({ DB: fakeDb() }));
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Data-Freshness")).toBe("UNAVAILABLE");
    expect(await res.json()).toMatchObject({
      outbound: { stops: [{ status: "無即時資料" }, { status: "無即時資料" }] },
    });
  });
});

describe("TDX 限流與授權", () => {
  const path = "/api/bike/nearby?lat=25.04&lng=121.51";

  it("429 後進入冷卻，不再打上游", async () => {
    const spy = stubTdx(() => new Response("", { status: 429, headers: { "Retry-After": "20" } }));
    const res = await get(path);
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBe("20");
    const calls = spy.mock.calls.length;
    expect(await (await get(path)).json()).toMatchObject({ errorCode: "UPSTREAM_RATE_LIMITED" });
    expect(spy.mock.calls.length).toBe(calls);
  });

  it("401 換一次 token 後重試", async () => {
    let first = true;
    const spy = stubTdx(() => {
      const status = first ? 401 : 200;
      first = false;
      return new Response("[]", { status });
    });
    expect((await get(path)).status).toBe(200);
    expect(spy.mock.calls.filter(([u]) => String(u).includes("/token"))).toHaveLength(2);
  });
});

describe("首末班車", () => {
  beforeEach(() => {
    clearMemoryCache();
    resetCooldown();
  });
  afterEach(() => vi.unstubAllGlobals());

  const station = { StationName: { Zh_tw: "台北車站" }, LineID: "R" };

  it("只回指定車站、缺時間的資料略過，且整個系統只查一次", async () => {
    const spy = stubTdx((url) => {
      if (url.pathname.includes("StationOfLine")) {
        return Response.json([
          { LineID: "R", Stations: [{ Sequence: 1, StationName: { Zh_tw: "台北車站" } }] },
        ]);
      }
      return Response.json([
        {
          ...station,
          DestinationStationName: { Zh_tw: "淡水" },
          ServiceDay: { ServiceTag: "平日" },
          FirstTrainTime: "06:00",
          LastTrainTime: "00:30",
        },
        { ...station, FirstTrainTime: "06:00" },
        { StationName: { Zh_tw: "別站" }, FirstTrainTime: "06:00", LastTrainTime: "00:00" },
      ]);
    });
    const path = `/api/metro/first-last?station=${encodeURIComponent("台北車站")}`;
    const data = (await (await get(path)).json()) as unknown[];
    // TRTC 與 NTMC 兩個假系統回同一份
    expect(data[0]).toEqual({
      line_id: "R",
      destination: "淡水",
      days: "平日",
      first: "06:00",
      last: "00:30",
    });
    expect(data).toHaveLength(2);
    await get(path);
    const calls = spy.mock.calls.filter(([u]) => String(u).includes("FirstLast"));
    expect(calls).toHaveLength(2);
  });

  it("未啟用 TDX 時回 FEATURE_DISABLED，不給假時刻", async () => {
    const res = await get(
      `/api/metro/first-last?station=${encodeURIComponent("台北車站")}`,
      env({ USE_TDX: "false" }),
    );
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ errorCode: "FEATURE_DISABLED" });
  });
});

describe("台鐵與高鐵", () => {
  beforeEach(() => {
    clearMemoryCache();
    resetCooldown();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const name = (zh: string) => ({ Zh_tw: zh });
  const stations = {
    Stations: [
      { StationID: "1000", StationName: name("臺北") },
      { StationID: "1020", StationName: name("板橋") },
    ],
  };
  const stop = (id: string, arrival: string, departure: string) => ({
    StationID: id,
    StationName: name(id),
    ArrivalTime: arrival,
    DepartureTime: departure,
  });
  const train = (no: string, from: string, to: string) => ({
    TrainInfo: { TrainNo: no, TrainTypeName: name("區間"), EndingStationName: name("鶯歌") },
    StopTimes: [stop("1000", from, from), stop("1020", to, to)],
  });

  function stubRail() {
    return stubTdx((url) => {
      if (url.pathname.endsWith("/Station")) return Response.json(stations);
      if (url.pathname.includes("/OD/")) {
        return Response.json({
          TrainTimetables: [train("2", "23:50", "00:10"), train("1", "09:00", "09:12")],
        });
      }
      if (url.pathname.endsWith("/TrainLiveBoard")) {
        return Response.json({
          TrainLiveBoards: [
            { TrainNo: "1", DelayTime: 4, UpdateTime: "2026-12-14T09:59:00+08:00" },
            { TrainNo: "2", DelayTime: 9, UpdateTime: "2026-12-14T08:00:00+08:00" },
          ],
        });
      }
      return new Response("", { status: 404 });
    });
  }

  const timetable = (date: string, extra = "from=1000&to=1020") =>
    `/api/rail/tra/timetable?${extra}&date=${date}`;

  it("時刻依出發排序、跨日計算正確，當日才附誤點且忽略過舊回報", async () => {
    stubRail();
    const res = await get(timetable("2026-12-14"));
    const body = (await res.json()) as { delay_available: boolean; trains: unknown[] };
    expect(body.delay_available).toBe(true);
    expect(body.trains).toMatchObject([
      { train_no: "1", minutes: 12, next_day: false, delay_minutes: 4 },
      { train_no: "2", minutes: 20, next_day: true, delay_minutes: null },
    ]);
  });

  it("未來日期只回表定時刻，不查即時誤點", async () => {
    const spy = stubRail();
    const body = (await (await get(timetable("2026-12-20"))).json()) as Record<string, unknown>;
    expect(body.delay_available).toBe(false);
    expect(spy.mock.calls.some(([u]) => String(u).includes("TrainLiveBoard"))).toBe(false);
  });

  it("過去或太遠的日期、相同起訖與不存在的車站都擋下", async () => {
    stubRail();
    expect((await get(timetable("2026-12-13"))).status).toBe(422);
    expect((await get(timetable("2027-03-01"))).status).toBe(422);
    expect((await get(timetable("2026-12-14", "from=1000&to=1000"))).status).toBe(422);
    expect((await get(timetable("2026-12-14", "from=1000&to=9999"))).status).toBe(404);
  });

  it("未啟用 TDX 或關閉功能時回 FEATURE_DISABLED", async () => {
    for (const e of [env({ USE_TDX: "false" }), env({ RAIL_ENABLED: "false" })]) {
      expect((await get("/api/rail/tra/stations", e)).status).toBe(503);
    }
  });
});

describe("限流與監控紀錄", () => {
  afterEach(() => vi.restoreAllMocks());

  it("超過每個 IP 的上限回 429 並附 Retry-After", async () => {
    const limiter = { limit: vi.fn(async () => ({ success: false })) };
    const res = await get("/api/health", env({ API_LIMITER: limiter }));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("60");
  });

  it("限流服務故障時照常回應", async () => {
    const limiter = { limit: async () => Promise.reject(new Error("down")) };
    expect((await get("/api/health", env({ API_LIMITER: limiter }))).status).toBe(200);
  });

  it("紀錄不含座標、路線代碼與站碼", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await get("/api/stop/nearby?lat=25.0478&lng=121.517", env({ USE_TDX: "false" }));
    await get("/api/bus/Taipei%3A307", env({ USE_TDX: "false" }));
    const text = log.mock.calls.flat().join(" ");
    expect(text).toContain('"route":"/api/stop/nearby"');
    expect(text).not.toMatch(/25\.0478|121\.517|307/);
    expect(
      logPath("https://x/api/basic/v3/Rail/TRA/DailyTrainTimetable/OD/1000/to/1020/2026-12-15"),
    ).toBe("/v3/Rail/TRA/DailyTrainTimetable/OD/:n/to/:n/:n");
    expect(logPath("https://x/api/basic/v2/Bus/EstimatedTimeOfArrival/City/Taipei/307")).toBe(
      "/v2/Bus/EstimatedTimeOfArrival/City/Taipei/:route",
    );
  });
});

describe("停車場（開放資料清單）", () => {
  const near = (city: string) => snapshot.lots.find((lot) => lot.city === city)!;
  const url = (lot: { lat: number; lng: number }) =>
    `/api/parking/nearby?lat=${lot.lat}&lng=${lot.lng}`;
  type Lot = { id: string; available_spaces: number | null; total_spaces: number; status: string };

  it("臺北市車位數來自 TDX，不再向 TDX 查清單", async () => {
    const lot = near("Taipei");
    const paths: string[] = [];
    stubTdx((u) => {
      paths.push(u.pathname);
      return Response.json({ ParkingAvailabilities: [{ CarParkID: lot.id, AvailableSpaces: 7 }] });
    });
    const data = (await (await get(url(lot))).json()) as Lot[];
    expect(data.find((l) => l.id === lot.id)).toMatchObject({
      available_spaces: 7,
      total_spaces: lot.total,
      status: "正常",
    });
    expect(paths.some((p) => p.includes("/CarPark/"))).toBe(false);
  });

  it("新北市車位數來自市府資料，負值視為沒有資料", async () => {
    const lot = near("NewTaipei");
    stubTdx((u) =>
      u.hostname === "data.ntpc.gov.tw"
        ? Response.json([{ ID: lot.id, AVAILABLECAR: "-9" }])
        : Response.json({ ParkingAvailabilities: [] }),
    );
    const data = (await (await get(url(lot))).json()) as Lot[];
    expect(data.find((l) => l.id === lot.id)).toMatchObject({
      available_spaces: null,
      status: "無即時資料",
    });
  });

  it("剩餘數超過登記總數時不顯示總數", async () => {
    const lot = near("NewTaipei");
    stubTdx(() => Response.json([{ ID: lot.id, AVAILABLECAR: String(lot.total + 1) }]));
    const data = (await (await get(url(lot))).json()) as Lot[];
    expect(data.find((l) => l.id === lot.id)).toMatchObject({
      total_spaces: null,
      available_spaces: lot.total + 1,
    });
  });

  it("車位查詢失敗時仍列出停車場", async () => {
    stubTdx(() => new Response("busy", { status: 429 }));
    const response = await get(url(near("Taipei")));
    expect(response.status).toBe(200);
    expect(((await response.json()) as Lot[]).length).toBeGreaterThan(0);
  });
});
