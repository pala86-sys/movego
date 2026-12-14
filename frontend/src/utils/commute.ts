/** 通勤資料格式與時段判斷（純函式）。 */
import type { BusDirectionKey } from "../types";

export const COMMUTE_ICONS = ["briefcase", "home", "school", "heart", "run", "route"] as const;
export type CommuteIcon = (typeof COMMUTE_ICONS)[number];

export const COMMUTE_PRESETS: { name: string; icon: CommuteIcon; start: string; end: string }[] = [
  { name: "上班", icon: "briefcase", start: "06:30", end: "10:00" },
  { name: "回家", icon: "home", start: "16:30", end: "21:00" },
  { name: "上學", icon: "school", start: "06:30", end: "09:00" },
  { name: "約會", icon: "heart", start: "", end: "" },
  { name: "運動", icon: "run", start: "", end: "" }
];

export interface Commute {
  id: string;
  name: string;
  icon: CommuteIcon;
  mode: "metro" | "bus";
  /** 捷運：起訖站名 */
  from?: string;
  to?: string;
  /** 捷運：改用自己排的自訂路線 */
  customRouteId?: string;
  /** 公車：指定路線、方向與站牌 */
  bus?: { routeId: string; direction: BusDirectionKey; stop: string; label: string };
  /** 適用星期，0 為星期日 */
  days: number[];
  /** "HH:MM"；空字串代表不指定時段 */
  start: string;
  end: string;
  createdAt: number;
  /** 出門建議：希望抵達時間 "HH:MM"、步行與緩衝分鐘、自行填寫的車程 */
  arriveBy?: string;
  walkMinutes?: number;
  bufferMinutes?: number;
  rideMinutes?: number;
}

const text = (v: unknown) => typeof v === "string";
const minutes = (v: unknown) => v === undefined || (typeof v === "number" && v >= 0 && v <= 600);

/** 讀取或匯入時的結構檢查 */
export function isCommute(value: Record<string, unknown>): boolean {
  if (!text(value.id) || !text(value.name) || !text(value.start) || !text(value.end)) return false;
  if (!Array.isArray(value.days) || !value.days.every((d) => typeof d === "number")) return false;
  if (!(COMMUTE_ICONS as readonly unknown[]).includes(value.icon)) return false;
  if (value.arriveBy !== undefined && !/^\d{2}:\d{2}$/.test(String(value.arriveBy))) return false;
  if (![value.walkMinutes, value.bufferMinutes, value.rideMinutes].every(minutes)) return false;
  if (value.mode === "metro") {
    return text(value.customRouteId) || (text(value.from) && text(value.to));
  }
  const bus = value.bus as Record<string, unknown> | undefined;
  return (
    value.mode === "bus" &&
    !!bus &&
    text(bus.routeId) &&
    text(bus.stop) &&
    text(bus.label) &&
    (bus.direction === "outbound" || bus.direction === "inbound")
  );
}

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** 現在是否落在通勤時段；跨午夜的時段以開始日的星期為準。 */
export function isActiveNow(commute: Commute, now = new Date()): boolean {
  if (!commute.start || !commute.end) return false;
  const start = minutesOf(commute.start);
  const end = minutesOf(commute.end);
  const current = now.getHours() * 60 + now.getMinutes();
  const today = now.getDay();
  if (start <= end) return commute.days.includes(today) && current >= start && current <= end;
  if (current >= start) return commute.days.includes(today);
  return current <= end && commute.days.includes((today + 6) % 7);
}

/** 符合目前時段的排最前面，其餘維持建立順序。 */
export function sortCommutes(items: Commute[], now = new Date()): Commute[] {
  return [...items].sort(
    (a, b) => Number(isActiveNow(b, now)) - Number(isActiveNow(a, now)) || a.createdAt - b.createdAt
  );
}
