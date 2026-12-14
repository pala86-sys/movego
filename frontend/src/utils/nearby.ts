/** 附近查詢的節流與篩選（純函式）。 */
import type { BikeStation } from "../types";

const SAME_PLACE_MS = 60_000;
const ANY_PLACE_MS = 10_000;

export interface LastQuery {
  key: string;
  at: number;
}

/** 約 100 公尺內視為同一地點，與後端的座標格一致。 */
export const placeKey = (lat?: number, lng?: number) =>
  lat == null || lng == null ? "default" : `${lat.toFixed(3)},${lng.toFixed(3)}`;

/** 保護 TDX 額度：同一地點 60 秒、任何地點 10 秒內不重打。 */
export function shouldSkip(last: LastQuery | null, key: string, now = Date.now()): boolean {
  if (!last) return false;
  const elapsed = now - last.at;
  return elapsed < (last.key === key ? SAME_PLACE_MS : ANY_PLACE_MS);
}

export const canRent = (s: BikeStation) => s.status === "正常" && (s.available_rent ?? 0) > 0;
export const canReturn = (s: BikeStation) => s.status === "正常" && (s.available_return ?? 0) > 0;

/** 站點沒車時，建議清單中最近的另一個有車站點（清單已依距離排序）。 */
export function alternativeFor(station: BikeStation, all: BikeStation[]): BikeStation | null {
  if (station.available_rent !== 0) return null;
  return all.find((s) => s.id !== station.id && canRent(s)) ?? null;
}

export const directionsUrl = (lat: number, lng: number) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
