/** 收藏、自訂路線與通勤的匯出／匯入格式（純函式）。 */
import type { CustomRoute, FavoriteItem, FavoriteType } from "../types";
import { isCommute, type Commute } from "./commute";

export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 1_000_000;
const MAX_ITEMS = 500;

const TYPES: FavoriteType[] = [
  "metro-station",
  "bus-route",
  "stop",
  "bus-stop",
  "bike",
  "parking",
  "rail-od",
  "rail-station"
];

export interface BackupData {
  favorites: FavoriteItem[];
  customRoutes: CustomRoute[];
  commutes: Commute[];
}

export interface Backup extends BackupData {
  app: "movego";
  version: number;
  exportedAt: string;
}

export const buildBackup = (data: BackupData, now = new Date()): Backup => ({
  app: "movego",
  version: BACKUP_VERSION,
  exportedAt: now.toISOString(),
  ...data
});

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= 200;
const optional = (v: unknown, type: "string" | "number") => v === undefined || typeof v === type;

const isFavorite = (v: Raw) =>
  TYPES.includes(v.type as FavoriteType) &&
  text(v.key) &&
  text(v.label) &&
  typeof v.addedAt === "number" &&
  optional(v.customName, "string") &&
  optional(v.order, "number") &&
  optional(v.lat, "number") &&
  optional(v.lng, "number");

const isLeg = (v: unknown) =>
  isObject(v) &&
  [v.lineId, v.lineName, v.from, v.to].every(text) &&
  /^#[0-9a-f]{3,8}$/i.test(String(v.lineColor));

const isCustomRoute = (v: Raw) =>
  text(v.id) &&
  text(v.name) &&
  typeof v.createdAt === "number" &&
  Array.isArray(v.legs) &&
  v.legs.every(isLeg);

/** 解析匯入檔；格式不對丟出中文錯誤，個別壞掉的項目略過並計數。 */
export function parseBackup(raw: string): { data: BackupData; skipped: number } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("檔案不是有效的 JSON");
  }
  if (!isObject(parsed) || parsed.app !== "movego") throw new Error("這不是 MoveGo 的備份檔");
  if (typeof parsed.version !== "number" || parsed.version > BACKUP_VERSION) {
    throw new Error("備份檔版本較新，請先更新 MoveGo");
  }
  let skipped = 0;
  const pick = <T>(value: unknown, valid: (item: Raw) => boolean): T[] => {
    const list = Array.isArray(value) ? value.slice(0, MAX_ITEMS) : [];
    const good = list.filter((item) => isObject(item) && valid(item));
    skipped += list.length - good.length;
    return good as T[];
  };
  return {
    data: {
      favorites: pick<FavoriteItem>(parsed.favorites, isFavorite),
      customRoutes: pick<CustomRoute>(parsed.customRoutes, isCustomRoute),
      commutes: pick<Commute>(parsed.commutes, isCommute)
    },
    skipped
  };
}

function union<T>(current: T[], incoming: T[], key: (item: T) => string): T[] {
  const seen = new Set(current.map(key));
  return [...current, ...incoming.filter((item) => !seen.has(key(item)) && seen.add(key(item)))];
}

/** 合併：重複的項目保留裝置上現有的版本。 */
export function mergeBackup(current: BackupData, incoming: BackupData): BackupData {
  return {
    favorites: union(current.favorites, incoming.favorites, (f) => `${f.type}:${f.key}`),
    customRoutes: union(current.customRoutes, incoming.customRoutes, (r) => r.id),
    commutes: union(current.commutes, incoming.commutes, (c) => c.id)
  };
}
