/** 台鐵（TDX v3）與高鐵（TDX v2）：車站、起訖時刻、車次停靠站、台鐵看板與誤點。
 *
 * 免費額度很緊（每分鐘 5 次、每月點數有限），所以只在使用者查詢時呼叫，且全部經快取。 */
import { cachedEntry } from "./cache";
import type { Env } from "./env";
import { metaFromEntries, type Result } from "./meta";
import { MAX_SOURCE_AGE_SECONDS } from "./status";
import { asArray, tdxGet, zhText, type Json } from "./tdx";

export type RailSystem = "tra" | "thsr";

const STATION_TTL = 24 * 60 * 60;
/** 台鐵時刻表資料約 4 小時更新一次 */
const TIMETABLE_TTL = 6 * 60 * 60;
const LIVE_TTL = 60;
export const MAX_DAYS_AHEAD = 30;

export interface RailStation {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface RailTrip {
  train_no: string;
  train_type: string;
  destination: string;
  departure: string;
  arrival: string;
  minutes: number;
  /** 抵達時間是隔天 */
  next_day: boolean;
  suspended: boolean;
  /** 台鐵當日行駛中列車的誤點分鐘；null 代表沒有即時資料（不等於準點） */
  delay_minutes: number | null;
}

export interface RailStop {
  id: string;
  name: string;
  arrival: string;
  departure: string;
}

export interface BoardEntry {
  train_no: string;
  train_type: string;
  destination: string;
  scheduled: string;
  delay_minutes: number;
  cancelled: boolean;
}

/** 台灣時區的 YYYY-MM-DD；offsetDays 可往後推。 */
export function taipeiDate(offsetDays = 0, now = Date.now()): string {
  return new Date(now + 8 * 3600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/** 只接受今天起 MAX_DAYS_AHEAD 天內的日期，避免任意日期耗用額度。 */
export function isQueryableDate(date: string, now = Date.now()): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !Number.isNaN(Date.parse(date)) &&
    date >= taipeiDate(0, now) &&
    date <= taipeiDate(MAX_DAYS_AHEAD, now)
  );
}

const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const hhmm = (value: unknown) => String(value ?? "").slice(0, 5);

/** 行駛時間；抵達時刻小於出發時刻代表跨日。 */
export function tripTime(departure: string, arrival: string) {
  const diff = minutesOf(arrival) - minutesOf(departure);
  return { minutes: (diff + 1440) % 1440, next_day: diff < 0 };
}

const stationsEntry = (env: Env, system: RailSystem) =>
  cachedEntry(env, `rail:${system}:stations`, STATION_TTL, async () => {
    const data = (await tdxGet(
      env,
      system === "tra" ? "/v3/Rail/TRA/Station" : "/v2/Rail/THSR/Station",
    )) as Json;
    const list = asArray(system === "tra" ? data?.Stations : data);
    return list
      .map(
        (s): RailStation => ({
          id: String(s.StationID ?? ""),
          name: zhText(s.StationName),
          lat: Number(s.StationPosition?.PositionLat ?? 0),
          lng: Number(s.StationPosition?.PositionLon ?? 0),
        }),
      )
      .filter((s) => s.id && s.name);
  });

export async function getStations(env: Env, system: RailSystem): Promise<Result<RailStation[]>> {
  const entry = await stationsEntry(env, system);
  // 站名清單幾乎不變，不讓前端標示過期
  return { data: entry.value, meta: { ...metaFromEntries([entry]), expiresAt: undefined } };
}

export async function hasStation(env: Env, system: RailSystem, id: string): Promise<boolean> {
  return (await stationsEntry(env, system)).value.some((s) => s.id === id);
}

function traTrips(data: Json): RailTrip[] {
  return asArray(data?.TrainTimetables).flatMap((item) => {
    const info: Json = item.TrainInfo ?? {};
    const stops = asArray(item.StopTimes);
    const from = stops[0];
    const to = stops[stops.length - 1];
    if (stops.length < 2 || !from.DepartureTime || !to.ArrivalTime) return [];
    const departure = hhmm(from.DepartureTime);
    const arrival = hhmm(to.ArrivalTime);
    return [
      {
        train_no: String(info.TrainNo ?? ""),
        train_type: zhText(info.TrainTypeName),
        destination: zhText(info.EndingStationName),
        departure,
        arrival,
        ...tripTime(departure, arrival),
        suspended: !!(info.SuspendedFlag || from.SuspendedFlag || to.SuspendedFlag),
        delay_minutes: null,
      },
    ];
  });
}

function thsrTrips(data: unknown): RailTrip[] {
  return asArray(data).flatMap((item) => {
    const info: Json = item.DailyTrainInfo ?? {};
    const departure = hhmm(item.OriginStopTime?.DepartureTime);
    const arrival = hhmm(item.DestinationStopTime?.ArrivalTime);
    if (!departure || !arrival) return [];
    return [
      {
        train_no: String(info.TrainNo ?? ""),
        train_type: "高鐵",
        destination: zhText(info.EndingStationName),
        departure,
        arrival,
        ...tripTime(departure, arrival),
        suspended: false,
        delay_minutes: null,
      },
    ];
  });
}

/** 全線行駛中台鐵列車的誤點分鐘；太舊的回報不採用。 */
const traDelaysEntry = (env: Env) =>
  cachedEntry(env, "rail:tra:delays", LIVE_TTL, async () => {
    const data = (await tdxGet(env, "/v3/Rail/TRA/TrainLiveBoard")) as Json;
    const delays: Record<string, number> = {};
    for (const train of asArray(data?.TrainLiveBoards)) {
      const updated = Date.parse(train.UpdateTime ?? "");
      if (!Number.isFinite(updated)) continue;
      if (Date.now() - updated > MAX_SOURCE_AGE_SECONDS * 1000) continue;
      if (typeof train.DelayTime === "number") delays[String(train.TrainNo)] = train.DelayTime;
    }
    return delays;
  });

export async function getTimetable(
  env: Env,
  system: RailSystem,
  from: string,
  to: string,
  date: string,
): Promise<Result<{ date: string; trains: RailTrip[]; delay_available: boolean }>> {
  const entry = await cachedEntry(
    env,
    `rail:${system}:od:${from}:${to}:${date}`,
    TIMETABLE_TTL,
    async () => {
      const trips =
        system === "tra"
          ? traTrips(
              (await tdxGet(
                env,
                `/v3/Rail/TRA/DailyTrainTimetable/OD/${from}/to/${to}/${date}`,
              )) as Json,
            )
          : thsrTrips(
              await tdxGet(env, `/v2/Rail/THSR/DailyTimetable/OD/${from}/to/${to}/${date}`),
            );
      return trips.sort((a, b) => a.departure.localeCompare(b.departure));
    },
  );

  let trains = entry.value;
  let delayEntry: Awaited<ReturnType<typeof traDelaysEntry>> | null = null;
  if (system === "tra" && date === taipeiDate()) {
    try {
      delayEntry = await traDelaysEntry(env);
      const delays = delayEntry.value;
      trains = trains.map((t) => ({ ...t, delay_minutes: delays[t.train_no] ?? null }));
    } catch (err) {
      // 誤點查詢失敗仍回傳時刻表
      console.warn("台鐵誤點查詢失敗：", String(err));
    }
  }
  return {
    data: { date, trains, delay_available: !!delayEntry },
    meta: metaFromEntries(delayEntry ? [entry, delayEntry] : [entry]),
  };
}

export async function getTrain(
  env: Env,
  system: RailSystem,
  trainNo: string,
  date: string,
): Promise<Result<{ train_no: string; stops: RailStop[] }> | null> {
  const entry = await cachedEntry(
    env,
    `rail:${system}:train:${trainNo}:${date}`,
    TIMETABLE_TTL,
    async () => {
      let raw: Json[];
      if (system === "tra") {
        const data = (await tdxGet(env, `/v3/Rail/TRA/DailyTrainTimetable/TrainDate/${date}`, {
          $filter: `TrainInfo/TrainNo eq '${trainNo}'`,
        })) as Json;
        raw = asArray(asArray(data?.TrainTimetables)[0]?.StopTimes);
      } else {
        const data = await tdxGet(
          env,
          `/v2/Rail/THSR/DailyTimetable/TrainNo/${trainNo}/TrainDate/${date}`,
        );
        raw = asArray(asArray(data)[0]?.StopTimes);
      }
      return raw.map(
        (s): RailStop => ({
          id: String(s.StationID ?? ""),
          name: zhText(s.StationName),
          arrival: hhmm(s.ArrivalTime),
          departure: hhmm(s.DepartureTime),
        }),
      );
    },
  );
  if (!entry.value.length) return null;
  return { data: { train_no: trainNo, stops: entry.value }, meta: metaFromEntries([entry]) };
}

/** 台鐵車站即時看板。 */
export async function getTraBoard(env: Env, stationId: string): Promise<Result<BoardEntry[]>> {
  const entry = await cachedEntry(env, `rail:tra:board:${stationId}`, LIVE_TTL, async () => {
    const data = (await tdxGet(env, `/v3/Rail/TRA/StationLiveBoard/Station/${stationId}`)) as Json;
    return asArray(data?.StationLiveBoards);
  });
  return {
    data: entry.value
      .map((b) => ({
        train_no: String(b.TrainNo ?? ""),
        train_type: zhText(b.TrainTypeName),
        destination: zhText(b.EndingStationName),
        scheduled: hhmm(b.ScheduleDepartureTime || b.ScheduleArrivalTime),
        delay_minutes: Number(b.DelayTime ?? 0),
        // RunningStatus：0 準點、1 誤點、2 取消
        cancelled: b.RunningStatus === 2,
      }))
      .sort((a, b) => a.scheduled.localeCompare(b.scheduled)),
    meta: metaFromEntries([entry]),
  };
}
