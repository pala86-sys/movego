/** 公車前景到站提醒的規則（純函式）。 */
import type { BusDirectionKey } from "../types";

export const REMINDER_TTL_MS = 60 * 60 * 1000;
export const MAX_REMINDERS = 3;

export interface Reminder {
  routeId: string;
  direction: BusDirectionKey;
  stop: string;
  /** 顯示用路線名稱 */
  routeName: string;
  minutes: number;
  createdAt: number;
}

export const isReminder = (v: Record<string, unknown>) =>
  typeof v.routeId === "string" &&
  typeof v.stop === "string" &&
  typeof v.routeName === "string" &&
  typeof v.minutes === "number" &&
  typeof v.createdAt === "number" &&
  (v.direction === "outbound" || v.direction === "inbound");

export const isExpired = (r: Reminder, now = Date.now()) => now - r.createdAt > REMINDER_TTL_MS;

/** 只有明確的「進站中」或「約 N 分鐘」才提醒，其他狀態（無資料、末班已過…）不猜。 */
export function shouldNotify(status: string, minutes: number): boolean {
  if (status === "進站中") return true;
  const match = /^約 (\d+) 分鐘/.exec(status);
  return !!match && Number(match[1]) <= minutes;
}
