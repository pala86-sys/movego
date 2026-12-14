/** 收藏／最近查詢項目對應的詳細頁，點下去直接看到同一個項目。 */
import type { BusDirectionKey, FavoriteType } from "../types";
import type { IconName } from "./icons";
import { parseRailKey } from "./rail";

export function itemLocation(
  type: FavoriteType,
  key: string,
  fromKey?: string,
  extra: { direction?: string; stop?: string; lat?: number; lng?: number } = {}
) {
  if (type === "bus-route") {
    const query: Record<string, string> = { route: key };
    if (extra.direction) query.dir = extra.direction;
    if (extra.stop) query.stop = extra.stop;
    return { path: "/bus", query };
  }
  if (type === "bus-stop") {
    const { routeId, direction, stop } = parseBusStopKey(key);
    return { path: "/bus", query: { route: routeId, dir: direction, stop } };
  }
  if (type === "rail-od" || type === "rail-station") {
    const { system, from, to } = parseRailKey(key);
    const query: Record<string, string> = { sys: system, from };
    if (to) query.to = to;
    // 台鐵單站收藏開車站看板
    else if (system === "tra") query.tab = "board";
    return { path: "/rail", query };
  }
  if (type === "bike" || type === "parking") {
    const query: Record<string, string> = { tab: type, id: key };
    if (extra.lat !== undefined && extra.lng !== undefined) {
      query.lat = String(extra.lat);
      query.lng = String(extra.lng);
    }
    return { path: "/nearby", query };
  }
  if (type === "stop") return { path: "/stop/" + encodeURIComponent(key) };
  return { path: "/metro", query: fromKey ? { from: fromKey, to: key } : { to: key } };
}

/** 指定路線、方向、站牌的收藏鍵值 */
export const busStopKey = (routeId: string, direction: BusDirectionKey, stop: string) =>
  `${routeId}|${direction}|${stop}`;

export function parseBusStopKey(key: string) {
  const [routeId, direction, ...rest] = key.split("|");
  return {
    routeId,
    direction: (direction === "inbound" ? "inbound" : "outbound") as BusDirectionKey,
    stop: rest.join("|")
  };
}

export const ITEM_ICONS: Record<FavoriteType, IconName> = {
  "metro-station": "metro",
  "bus-route": "bus",
  stop: "nearby",
  "bus-stop": "bus",
  bike: "bike",
  parking: "parking",
  "rail-od": "train",
  "rail-station": "train"
};

export const TYPE_LABELS: Record<FavoriteType, string> = {
  "metro-station": "捷運站",
  "bus-route": "公車路線",
  "bus-stop": "公車站牌（指定方向）",
  stop: "站牌",
  bike: "YouBike 站點",
  parking: "停車場",
  "rail-od": "鐵路區間",
  "rail-station": "鐵路車站"
};
