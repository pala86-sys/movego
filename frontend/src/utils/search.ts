/** 全站搜尋的本機比對（純函式）。 */
import type { MetroLine } from "../types";

/** 「台／臺」視為同字、不分大小寫、忽略空白。 */
export const normalize = (text: string) =>
  text.toLowerCase().replace(/臺/g, "台").replace(/\s/g, "");

export const matches = (text: string, keyword: string) =>
  normalize(text).includes(normalize(keyword));

export interface StationHit {
  name: string;
  codes: string[];
}

/** 以站名或站代碼（如 R10）比對捷運站；完全相符與開頭相符者排前面。 */
export function searchStations(lines: MetroLine[], keyword: string, limit = 8): StationHit[] {
  const needle = normalize(keyword);
  if (!needle) return [];
  const codes = new Map<string, Set<string>>();
  for (const line of lines) {
    for (const s of line.stations) {
      const set = codes.get(s.name) ?? new Set<string>();
      if (s.id) set.add(s.id);
      codes.set(s.name, set);
    }
  }
  const score = (hit: StationHit) => {
    const name = normalize(hit.name);
    if (name === needle || hit.codes.some((c) => c.toLowerCase() === needle)) return 0;
    return name.startsWith(needle) ? 1 : 2;
  };
  return [...codes]
    .map(([name, set]) => ({ name, codes: [...set] }))
    .filter(
      (hit) =>
        normalize(hit.name).includes(needle) ||
        hit.codes.some((c) => c.toLowerCase().startsWith(needle))
    )
    .sort((a, b) => score(a) - score(b))
    .slice(0, limit);
}
