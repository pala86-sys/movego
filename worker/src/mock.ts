/** 到站狀態模擬邏輯：同一個 站牌+路線+方向 在同一個 30 秒時間桶內結果穩定，之後緩慢變化。 */

/** 32-bit FNV-1a，只需要「穩定的偽隨機」，不需要密碼學強度。 */
function hash(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function mockArrivalStatus(
  routeId: string,
  direction: string,
  stopName: string,
  nowMs = Date.now(),
): string {
  const timeBucket = Math.floor(nowMs / 1000 / 30);
  const seed = hash(`${routeId}|${direction}|${stopName}|${timeBucket}`);
  const bucket = seed % 10;
  if (bucket === 0) return "進站中";
  if (bucket <= 6) return `約 ${(Math.floor(seed / 10) % 20) + 1} 分鐘`;
  return "尚未發車";
}
