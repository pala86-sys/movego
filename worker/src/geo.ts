/** 座標距離計算，給附近站牌／停車場／YouBike 共用。 */

/** 取到小數三位（約 100 公尺），讓鄰近使用者共用同一份上游查詢。 */
export const roundCoord = (value: number) => Math.round(value * 1000) / 1000;

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const p1 = rad(lat1);
  const p2 = rad(lat2);
  const dp = rad(lat2 - lat1);
  const dl = rad(lng2 - lng1);
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}
