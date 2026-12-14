/** 自訂路線的站數／轉乘／預估時間統計，即時依目前捷運站點資料算出來，不存在自訂路線本身。 */
import type { CustomRouteLeg, MetroLine } from "@/types";

// 跟後端 worker/src/metro.ts 的 MINUTES_PER_STOP / MINUTES_PER_TRANSFER 保持一致，
// 讓自訂路線跟系統路線的時間估算邏輯相同，數字才有可比性。
export const MINUTES_PER_STOP = 2;
const MINUTES_PER_TRANSFER = 4;

/** 上車站到下車站依序經過的站名；目前資料找不到時回空陣列。 */
export function legStations(leg: CustomRouteLeg, lines: MetroLine[]): string[] {
  // 支線站（新北投、小碧潭）曾併在主線裡，舊的自訂路線仍存主線 lineId，所以連支線一起找
  const candidates = lines.filter((l) => l.id === leg.lineId || l.id.startsWith(`${leg.lineId}-`));
  const slice = (names: string[], from: number, to: number) =>
    from <= to ? names.slice(from, to + 1) : names.slice(to, from + 1).reverse();
  for (const line of candidates) {
    const names = line.stations.map((s) => s.name);
    const from = names.indexOf(leg.from);
    const to = names.indexOf(leg.to);
    if (from !== -1 && to !== -1) return slice(names, from, to);
  }
  // 起訖分屬主線與支線時（例如 淡水 → 新北投），經分岔站計算
  const main = candidates.find((l) => l.id === leg.lineId);
  for (const branch of candidates) {
    if (branch === main || !main) continue;
    const trunk = main.stations.map((s) => s.name);
    const spur = branch.stations.map((s) => s.name);
    const junction = trunk.indexOf(spur[0]);
    const startsOnTrunk = trunk.includes(leg.from);
    const [onTrunk, onSpur] = startsOnTrunk ? [leg.from, leg.to] : [leg.to, leg.from];
    if (junction !== -1 && trunk.includes(onTrunk) && spur.includes(onSpur)) {
      const path = [
        ...slice(trunk, trunk.indexOf(onTrunk), junction),
        ...spur.slice(1, spur.indexOf(onSpur) + 1)
      ];
      return startsOnTrunk ? path : path.reverse();
    }
  }
  return [];
}

export function legStopCount(leg: CustomRouteLeg, lines: MetroLine[]): number {
  return Math.max(legStations(leg, lines).length - 1, 0);
}

export interface CustomRouteStats {
  totalStopCount: number;
  transferCount: number;
  estimatedMinutes: number;
}

export function computeCustomRouteStats(
  legs: CustomRouteLeg[],
  lines: MetroLine[]
): CustomRouteStats {
  const totalStopCount = legs.reduce((sum, leg) => sum + legStopCount(leg, lines), 0);
  const transferCount = Math.max(legs.length - 1, 0);
  const estimatedMinutes = totalStopCount * MINUTES_PER_STOP + transferCount * MINUTES_PER_TRANSFER;
  return { totalStopCount, transferCount, estimatedMinutes };
}

/** 轉成時間軸元件的格式。 */
export function toTimelineLegs(legs: CustomRouteLeg[], lines: MetroLine[]) {
  return legs.map((leg) => {
    const stations = legStations(leg, lines);
    return {
      lineName: leg.lineName,
      color: leg.lineColor,
      board: leg.from,
      alight: leg.to,
      stopCount: Math.max(stations.length - 1, 0),
      stations: stations.length ? stations : [leg.from, leg.to]
    };
  });
}
