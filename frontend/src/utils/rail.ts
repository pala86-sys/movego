/** 台鐵／高鐵與交通公告的型別與純函式。 */

export type RailSystem = "tra" | "thsr";
export const RAIL_LABELS: Record<RailSystem, string> = { tra: "台鐵", thsr: "高鐵" };
export const TICKET_URLS: Record<RailSystem, string> = {
  tra: "https://tip.railway.gov.tw/",
  thsr: "https://irs.thsrc.com.tw/IMINT/"
};

export interface RailStation {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface RailTrip {
  train_no: string;
  train_type: string;
  destination: string;
  departure: string;
  arrival: string;
  minutes: number;
  next_day: boolean;
  suspended: boolean;
  delay_minutes: number | null;
}

export interface RailStop {
  id: string;
  name: string;
  arrival: string;
  departure: string;
}

export interface BoardEntry {
  train_no: string;
  train_type: string;
  destination: string;
  scheduled: string;
  delay_minutes: number;
  cancelled: boolean;
}

export type AlertType = "metro" | "bus" | "tra" | "thsr";
export const ALERT_LABELS: Record<AlertType, string> = {
  metro: "捷運",
  bus: "公車",
  tra: "台鐵",
  thsr: "高鐵"
};

export interface Alert {
  id: string;
  type: AlertType;
  title: string;
  description: string;
  affected: string[];
  published_at: string;
  updated_at: string;
  starts_at: string;
  ends_at: string;
  source: string;
  url: string;
}

/** 大台北常用車站，排在選單最前面（依 TDX 站名，台／臺視為同字）。 */
export const COMMON_STATIONS: Record<RailSystem, string[]> = {
  tra: ["基隆", "汐止", "汐科", "南港", "松山", "台北", "萬華", "板橋"],
  thsr: ["南港", "台北", "板橋"]
};

/** 可在站內或鄰近轉乘鐵路的捷運站（依捷運站名）。 */
export const METRO_TRANSFERS: Record<string, RailSystem[]> = {
  台北車站: ["tra", "thsr"],
  板橋: ["tra", "thsr"],
  南港: ["tra", "thsr"],
  松山: ["tra"]
};

/** 鐵路車站對應可轉乘的捷運站名；沒有則回 null。 */
export function metroStationFor(system: RailSystem, railName: string): string | null {
  const name = railName.replace(/臺/g, "台");
  const metro = name === "台北" ? "台北車站" : name;
  return METRO_TRANSFERS[metro]?.includes(system) ? metro : null;
}

export const delayText = (minutes: number) => (minutes > 0 ? `晚 ${minutes} 分` : "準點");

/** 區間鍵值："tra|1000|1020"；單一車站："tra|1000"。 */
export const railKey = (system: RailSystem, ...ids: string[]) => [system, ...ids].join("|");

export function parseRailKey(key: string) {
  const [system, from = "", to = ""] = key.split("|");
  return { system: (system === "thsr" ? "thsr" : "tra") as RailSystem, from, to };
}

/** 台灣時區的日期與時間 */
export function taipeiNow(offsetDays = 0, now = Date.now()) {
  const iso = new Date(now + 8 * 3600_000 + offsetDays * 86_400_000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

export interface Interests {
  /** 使用者在意的交通工具 */
  types: AlertType[];
  /** 公車路線名與捷運站名等關鍵字 */
  keywords: string[];
}

/** 公告是否與收藏／通勤有關：公車與捷運需對到路線或站名（全線公告除外），鐵路以交通工具為準。 */
export function isRelevant(alert: Alert, interests: Interests): boolean {
  if (!interests.types.includes(alert.type)) return false;
  if (alert.type === "tra" || alert.type === "thsr") return true;
  if (alert.type === "metro" && !alert.affected.length) return true;
  return interests.keywords.some(
    (word) =>
      alert.affected.includes(word) || (alert.type === "metro" && alert.title.includes(word))
  );
}
