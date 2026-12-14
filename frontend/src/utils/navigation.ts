/** 收藏／最近查詢項目對應的詳細頁，點下去直接看到同一個項目。 */
import type { FavoriteType } from "../types";
import type { IconName } from "./icons";

export function itemLocation(type: FavoriteType, key: string, fromKey?: string) {
  if (type === "bus-route") return { path: "/bus", query: { route: key } };
  if (type === "stop") return { path: "/stop/" + encodeURIComponent(key) };
  return { path: "/metro", query: fromKey ? { from: fromKey, to: key } : { to: key } };
}

export const ITEM_ICONS: Record<FavoriteType, IconName> = {
  "metro-station": "metro",
  "bus-route": "bus",
  stop: "nearby"
};
