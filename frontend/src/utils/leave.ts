/** 出門時間建議與行事曆匯出（純函式）。全部在裝置上計算。 */
import type { Commute } from "./commute";

export const DEFAULT_BUFFER_MINUTES = 5;
/** 進入出門時間前幾分鐘開始提示 */
export const SOON_MINUTES = 10;

export interface LeavePlan {
  /** "HH:MM" */
  leaveAt: string;
  /** 出門時間落在抵達日的前一天 */
  previousDay: boolean;
  ride: number;
  walk: number;
  buffer: number;
  total: number;
}

const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const pad = (n: number) => String(n).padStart(2, "0");
const toClock = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

/** 抵達時間減去車程、步行與緩衝。沒有抵達時間或車程就不給建議。 */
export function planLeave(commute: Commute, estimatedRide: number | null): LeavePlan | null {
  const ride = commute.rideMinutes ?? estimatedRide;
  if (!commute.arriveBy || ride === null) return null;
  const walk = commute.walkMinutes ?? 0;
  const buffer = commute.bufferMinutes ?? DEFAULT_BUFFER_MINUTES;
  const total = ride + walk + buffer;
  const leave = toMinutes(commute.arriveBy) - total;
  return {
    leaveAt: toClock(((leave % 1440) + 1440) % 1440),
    previousDay: leave < 0,
    ride,
    walk,
    buffer,
    total
  };
}

/** 今天適用且即將到出門時間時，回傳剩餘分鐘；否則 null。 */
export function minutesUntilLeave(
  commute: Commute,
  plan: LeavePlan,
  now = new Date()
): number | null {
  const arrivalDay = plan.previousDay ? (now.getDay() + 1) % 7 : now.getDay();
  if (!commute.days.includes(arrivalDay)) return null;
  const left = toMinutes(plan.leaveAt) - (now.getHours() * 60 + now.getMinutes());
  return left >= 0 && left <= SOON_MINUTES ? left : null;
}

const ICS_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const escape = (text: string) => text.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

/** 每週重複、提前 5 分鐘提醒的行事曆事件（台灣時區）。沒有選星期時回傳 null。 */
export function buildIcs(commute: Commute, plan: LeavePlan, now = new Date()): string | null {
  const days = commute.days.map((d) => (plan.previousDay ? (d + 6) % 7 : d));
  if (!days.length) return null;
  // 第一次事件：今天起第一個符合的星期（以台灣日期計算）
  const taipei = new Date(now.getTime() + 8 * 3600_000);
  let offset = 0;
  while (!days.includes((taipei.getUTCDay() + offset) % 7)) offset += 1;
  const first = new Date(taipei.getTime() + offset * 86_400_000);
  const date = first.toISOString().slice(0, 10).replace(/-/g, "");
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const title = escape(`出門：${commute.name}`);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//MoveGo//Commute//ZH-TW",
    "BEGIN:VTIMEZONE",
    "TZID:Asia/Taipei",
    "BEGIN:STANDARD",
    "DTSTART:19800101T000000",
    "TZOFFSETFROM:+0800",
    "TZOFFSETTO:+0800",
    "END:STANDARD",
    "END:VTIMEZONE",
    "BEGIN:VEVENT",
    `UID:${commute.id}@movego`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=Asia/Taipei:${date}T${plan.leaveAt.replace(":", "")}00`,
    "DURATION:PT15M",
    `RRULE:FREQ=WEEKLY;BYDAY=${days.map((d) => ICS_DAYS[d]).join(",")}`,
    `SUMMARY:${title}`,
    `DESCRIPTION:${escape(`希望 ${commute.arriveBy} 抵達，預留 ${plan.total} 分鐘`)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:-PT5M",
    `DESCRIPTION:${title}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    ""
  ].join("\r\n");
}
