/** 捷運：路線／站點、路線規劃（Dijkstra）、即時看板。 */
import { cached, cachedEntry } from "./cache";
import metroLinesMock from "./data/metro_lines.json";
import { tdxEnabled, type Env } from "./env";
import { metaFromEntries, type Result } from "./meta";
import {
  ageSeconds,
  EXPIRED,
  MAX_SOURCE_AGE_SECONDS,
  NO_DATA,
  SERVICE_STATUS,
  sourceTime,
} from "./status";
import { asArray, tdxGet, zhText, type Json } from "./tdx";

export interface MetroStation {
  id: string;
  name: string;
}
export interface MetroLine {
  id: string;
  name: string;
  color: string;
  stations: MetroStation[];
}
export interface MetroRouteLeg {
  line_id: string;
  line_name: string;
  line_color: string;
  board_station: string;
  alight_station: string;
  stop_count: number;
  /** 搭乘方向的終點站 */
  direction: string;
  /** 依序經過的車站（含上下車站） */
  stations: string[];
}
export interface MetroRoutePlan {
  from_station: string;
  to_station: string;
  legs: MetroRouteLeg[];
  transfer_count: number;
  total_stop_count: number;
  estimated_minutes: number;
}
export interface NearbyItem {
  id: string;
  name: string;
  type: "metro" | "bus";
  lat: number;
  lng: number;
  lines: string[];
  routes: string[];
}

// 每站平均行駛時間（分鐘），採固定估算值，不涉及即時資料
export const MINUTES_PER_STOP = 2;
export const MINUTES_PER_TRANSFER = 4;

// ---------------------------------------------------------------- TDX 轉換

// 台北捷運本體在 TRTC，環狀線由新北捷運公司營運，掛在 NTMC 底下
const RAIL_SYSTEMS = ["TRTC", "NTMC"];

const LINE_COLORS: Record<string, string> = {
  R: "#e3002c",
  G: "#008659",
  BL: "#0070bd",
  O: "#f8b61c",
  BR: "#c48c31",
  Y: "#fdb827",
  // 三鶯線識別色為淺藍色；官方色碼尚未取得，暫用近似值
  LB: "#79bce8",
};
const DEFAULT_COLOR = "#8a8a8a";

// StationOfLine 端點不會回傳路線中文名稱，用靜態對照表補上
const LINE_NAMES: Record<string, string> = {
  R: "淡水信義線",
  G: "松山新店線",
  BL: "板南線",
  O: "中和新蘆線",
  BR: "文湖線",
  Y: "環狀線",
  LB: "三鶯線",
};

// TDX 對有分岔的路線（中和新蘆線），Sequence 會跳號；用這張表標記跳號後那一段的第一站應接在主線哪一站之後。
const KNOWN_BRANCH_ATTACHMENTS: Record<string, string> = {
  "O|三重國小": "大橋頭",
};

// TDX 把這些支線的 Sequence 接著主線末端連號，無法靠跳號辨識，需依站名拆出。
const KNOWN_SPURS: Record<string, { station: string; attachTo: string }> = {
  R: { station: "新北投", attachTo: "北投" },
  G: { station: "小碧潭", attachTo: "七張" },
};

// 支線列車直通主線（不需轉乘）：直通範圍是從分岔站往主線起點方向。
const THROUGH_SERVICES: Record<string, { main: string; junction: string }> = {
  // TDX 的支線代號
  "O-seg1": { main: "O", junction: "大橋頭" },
  // 內建靜態路網（USE_TDX=false）的代號
  "O-LZ": { main: "O", junction: "大橋頭" },
  "O-LL": { main: "O", junction: "大橋頭" },
};

/** 把 KNOWN_SPURS 列出的支線站從主線拆出；分岔站不存在時保守不動。 */
export function splitKnownSpur(lineId: string, stations: MetroStation[]) {
  const spur = KNOWN_SPURS[lineId];
  const station = spur && stations.find((s) => s.name === spur.station);
  const junction = spur && stations.find((s) => s.name === spur.attachTo);
  if (!station || !junction) return { main: stations, branch: null };
  return { main: stations.filter((s) => s !== station), branch: [junction, station] };
}

// 官方已通車、但 TDX 尚未補上的路線端點延伸。key：路線代碼|TDX 目前端點站名；
// 等 TDX 補上同名站後自動變成 no-op。
const KNOWN_TERMINUS_EXTENSIONS: Record<string, { name: string; code: string }> = {
  "R|象山": { name: "廣慈/奉天宮", code: "R01" }, // 信義線東延段
};

export function applyTerminusExtensions(lineId: string, stations: MetroStation[]): MetroStation[] {
  for (const [key, ext] of Object.entries(KNOWN_TERMINUS_EXTENSIONS)) {
    const [extLine, anchor] = key.split("|");
    if (extLine !== lineId) continue;
    const names = stations.map((s) => s.name);
    if (names.includes(ext.name) || !names.includes(anchor)) continue;
    const idx = names.indexOf(anchor);
    const extStation = { id: ext.code, name: ext.name };
    if (idx === 0) stations = [extStation, ...stations];
    else if (idx === stations.length - 1) stations = [...stations, extStation];
    // anchor 不在端點（資料型態跟預期不同）就保守不動
  }
  return stations;
}

/** 依 Sequence 是否連續切段，避免把分岔路線裡不相鄰的站誤判成相鄰。 */
export function splitIntoContiguousSegments(stationsRaw: Json[]): Json[][] {
  const ordered = [...stationsRaw].sort((a, b) => (a.Sequence ?? 0) - (b.Sequence ?? 0));
  const segments: Json[][] = [];
  let prevSeq: number | null = null;
  for (const station of ordered) {
    const seq: number = station.Sequence ?? 0;
    if (prevSeq === null || seq !== prevSeq + 1) segments.push([]);
    segments[segments.length - 1].push(station);
    prevSeq = seq;
  }
  return segments;
}

export function statusFromLiveboardEntry(entry: Json, elapsedSeconds = 0): string {
  const serviceStatus = entry.ServiceStatus;
  if (serviceStatus !== undefined && serviceStatus !== null && serviceStatus !== 0) {
    return SERVICE_STATUS[serviceStatus as number] ?? NO_DATA;
  }
  const estimate = entry.EstimateTime;
  if (estimate === undefined || estimate === null) return NO_DATA;
  if (elapsedSeconds > MAX_SOURCE_AGE_SECONDS) return EXPIRED;
  const remaining = estimate - Math.floor(elapsedSeconds / 60);
  if (remaining <= 0) return "進站中";
  return `約 ${remaining} 分鐘`;
}

function toStations(segment: Json[]): MetroStation[] {
  return segment
    .filter((s) => zhText(s.StationName))
    .map((s) => ({ id: s.StationID ?? "", name: zhText(s.StationName) }));
}

async function fetchLinesTdx(env: Env): Promise<MetroLine[]> {
  // 路線拓樸極少變動；快取 6 小時，讓新站不必等重新部署就會出現
  return cached(env, "metro:lines", 6 * 60 * 60, async () => {
    const lines: MetroLine[] = [];
    for (const railSystem of RAIL_SYSTEMS) {
      const data = await tdxGet(env, `/v2/Rail/Metro/StationOfLine/${railSystem}`);
      for (const entry of asArray(data)) {
        const lineId: string = entry.LineID ?? "";
        const lineName = LINE_NAMES[lineId] ?? lineId;
        const lineColor = LINE_COLORS[lineId] ?? DEFAULT_COLOR;

        const segments = splitIntoContiguousSegments(entry.Stations ?? []).filter((s) => s.length);
        if (!segments.length) continue;

        let mainStations = toStations(segments[0]);
        if (!mainStations.length) continue;
        const spur = splitKnownSpur(lineId, applyTerminusExtensions(lineId, mainStations));
        lines.push({ id: lineId, name: lineName, color: lineColor, stations: spur.main });
        if (spur.branch) {
          lines.push({
            id: `${lineId}-spur`,
            name: `${lineName}（支線）`,
            color: lineColor,
            stations: spur.branch,
          });
        }

        segments.slice(1).forEach((segment, i) => {
          const branch = toStations(segment);
          if (!branch.length) return;
          const attachTo = KNOWN_BRANCH_ATTACHMENTS[`${lineId}|${branch[0].name}`];
          if (attachTo) branch.unshift({ id: "", name: attachTo });
          lines.push({
            id: `${lineId}-seg${i + 1}`,
            name: `${lineName}（支線）`,
            color: lineColor,
            stations: branch,
          });
        });
      }
    }
    return lines;
  });
}

// ---------------------------------------------------------------- 對外服務

export async function loadLines(env: Env): Promise<MetroLine[]> {
  if (!tdxEnabled(env)) return metroLinesMock as MetroLine[];
  return fetchLinesTdx(env);
}

/** 依關鍵字搜尋捷運站，回傳站名與所屬路線（去除重複站名）。 */
export function searchStationsIn(lines: MetroLine[], keyword: string) {
  keyword = keyword.trim();
  const found = new Map<string, Set<string>>();
  for (const line of lines) {
    for (const station of line.stations) {
      if (keyword && !station.name.includes(keyword)) continue;
      if (!found.has(station.name)) found.set(station.name, new Set());
      found.get(station.name)!.add(line.id);
    }
  }
  return [...found.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, ids]) => ({ name, line_ids: [...ids].sort() }));
}

// ---------------------------------------------------------------- 路線規劃

type NodeKey = string;
interface Edge {
  to: NodeKey;
  minutes: number;
  isTransfer: boolean;
}
interface Graph {
  graph: Map<NodeKey, Edge[]>;
  stationToNodes: Map<string, NodeKey[]>;
  /** 各線實際行駛的站序（含直通路段） */
  serviceStations: Map<string, string[]>;
}

const SEP = "\u0001";
const nodeKey = (lineId: string, name: string): NodeKey => `${lineId}${SEP}${name}`;
const nodeLine = (key: NodeKey) => key.slice(0, key.indexOf(SEP));
const nodeStation = (key: NodeKey) => key.slice(key.indexOf(SEP) + 1);

// 路網圖只跟「路線清單」有關，建好一次就快取；以 lines 物件 identity 當 key，換新 list 時自動重建。
const graphCache = new WeakMap<MetroLine[], Graph>();

/** 節點為 (line_id, station_name)，同線相鄰站相連，不同線同站名可轉乘。
 * 邊權重直接是「分鐘數」，Dijkstra 找到的最短路徑就是預估時間最短的路徑。 */
function buildGraph(lines: MetroLine[]): Graph {
  const hit = graphCache.get(lines);
  if (hit) return hit;

  const graph = new Map<NodeKey, Edge[]>();
  const stationToNodes = new Map<string, NodeKey[]>();
  const serviceStations = new Map<string, string[]>();
  const edgesOf = (k: NodeKey) => {
    let e = graph.get(k);
    if (!e) graph.set(k, (e = []));
    return e;
  };

  for (const line of lines) {
    let names = line.stations.map((s) => s.name);
    const through = THROUGH_SERVICES[line.id];
    if (through && names[0] === through.junction) {
      const main = lines.find((l) => l.id === through.main)?.stations.map((s) => s.name) ?? [];
      const at = main.indexOf(through.junction);
      if (at > 0) names = [...main.slice(0, at), ...names];
    }
    serviceStations.set(line.id, names);
    names.forEach((name, i) => {
      const node = nodeKey(line.id, name);
      edgesOf(node);
      if (!stationToNodes.has(name)) stationToNodes.set(name, []);
      stationToNodes.get(name)!.push(node);
      if (i > 0) {
        const prev = nodeKey(line.id, names[i - 1]);
        edgesOf(node).push({ to: prev, minutes: MINUTES_PER_STOP, isTransfer: false });
        edgesOf(prev).push({ to: node, minutes: MINUTES_PER_STOP, isTransfer: false });
      }
    });
  }
  for (const nodes of stationToNodes.values()) {
    for (const a of nodes) {
      for (const b of nodes) {
        if (a !== b) edgesOf(a).push({ to: b, minutes: MINUTES_PER_TRANSFER, isTransfer: true });
      }
    }
  }

  const built = { graph, stationToNodes, serviceStations };
  graphCache.set(lines, built);
  return built;
}

/** 簡單的二元最小堆，依 (cost, key) 排序。 */
class MinHeap {
  private items: [number, NodeKey][] = [];
  get size() {
    return this.items.length;
  }
  private less(a: [number, NodeKey], b: [number, NodeKey]) {
    return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  }
  push(item: [number, NodeKey]) {
    const a = this.items;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(a[i], a[p])) break;
      [a[i], a[p]] = [a[p], a[i]];
      i = p;
    }
  }
  pop(): [number, NodeKey] | undefined {
    const a = this.items;
    if (!a.length) return undefined;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && this.less(a[l], a[m])) m = l;
        if (r < a.length && this.less(a[r], a[m])) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top;
  }
}

/** 以預估時間最短為原則規劃路線；找不到或起訖相同回傳 null。 */
export function planRoute(
  lines: MetroLine[],
  fromStation: string,
  toStation: string,
): MetroRoutePlan | null {
  const { graph, stationToNodes, serviceStations } = buildGraph(lines);

  if (!stationToNodes.has(fromStation) || !stationToNodes.has(toStation)) return null;
  if (fromStation === toStation) return null;

  const starts = stationToNodes.get(fromStation)!;
  const targets = new Set(stationToNodes.get(toStation)!);

  const dist = new Map<NodeKey, number>();
  const prev = new Map<NodeKey, { parent: NodeKey; isTransfer: boolean } | null>();
  const pq = new MinHeap();
  for (const s of starts) {
    dist.set(s, 0);
    prev.set(s, null);
    pq.push([0, s]);
  }

  let bestTarget: NodeKey | null = null;
  while (pq.size) {
    const [cost, node] = pq.pop()!;
    if (cost > (dist.get(node) ?? Infinity)) continue;
    if (targets.has(node)) {
      bestTarget = node;
      break;
    }
    for (const edge of graph.get(node) ?? []) {
      const newCost = cost + edge.minutes;
      if (newCost < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, newCost);
        prev.set(edge.to, { parent: node, isTransfer: edge.isTransfer });
        pq.push([newCost, edge.to]);
      }
    }
  }
  if (bestTarget === null) return null;

  // 回溯路徑
  const path: { node: NodeKey; isTransfer: boolean }[] = [];
  let node = bestTarget;
  for (let p = prev.get(node); p; p = prev.get(node)) {
    path.push({ node, isTransfer: p.isTransfer });
    node = p.parent;
  }
  path.reverse();

  const linesById = new Map(lines.map((l) => [l.id, l]));
  const makeLeg = (lineId: string, board: string, alight: string): MetroRouteLeg => {
    const names = serviceStations.get(lineId)!;
    const from = names.indexOf(board);
    const to = names.indexOf(alight);
    const forward = to >= from;
    const passed = forward ? names.slice(from, to + 1) : names.slice(to, from + 1).reverse();
    return {
      line_id: lineId,
      line_name: linesById.get(lineId)!.name,
      line_color: linesById.get(lineId)!.color,
      board_station: board,
      alight_station: alight,
      stop_count: passed.length - 1,
      direction: forward ? names[names.length - 1] : names[0],
      stations: passed,
    };
  };

  const legs: MetroRouteLeg[] = [];
  let currentLine = nodeLine(node); // 回溯終點就是實際使用的起點節點
  let boardStation = fromStation;
  for (const { node: n, isTransfer } of path) {
    if (isTransfer) {
      legs.push(makeLeg(currentLine, boardStation, nodeStation(n)));
      currentLine = nodeLine(n);
      boardStation = nodeStation(n);
    }
  }
  legs.push(makeLeg(currentLine, boardStation, toStation));

  const totalStops = legs.reduce((sum, leg) => sum + leg.stop_count, 0);
  const transferCount = legs.length - 1;
  return {
    from_station: fromStation,
    to_station: toStation,
    legs,
    transfer_count: transferCount,
    total_stop_count: totalStops,
    estimated_minutes: totalStops * MINUTES_PER_STOP + transferCount * MINUTES_PER_TRANSFER,
  };
}

// ---------------------------------------------------------------- 即時看板／附近站

/** 依序查詢各捷運系統（TRTC／NTMC）；只要有一個成功就算成功，全部失敗才丟出錯誤。
 * 避免某個系統的端點暫時異常（例如 NTMC 回 400）就讓整個查詢掛掉。 */
async function eachRailSystem(fn: (railSystem: string) => Promise<void>): Promise<void> {
  let lastError: unknown = null;
  let succeeded = 0;
  for (const railSystem of RAIL_SYSTEMS) {
    try {
      await fn(railSystem);
      succeeded += 1;
    } catch (err) {
      lastError = err;
      console.warn(`捷運系統 ${railSystem} 查詢失敗，略過：`, String(err));
    }
  }
  if (succeeded === 0 && lastError) throw lastError;
}

/** 回傳指定站名的即時列車看板；未啟用 TDX 時回傳 null。呼叫端需先確認站名存在。 */
export async function getLiveboard(
  env: Env,
  stationName: string,
): Promise<Result<{ destination: string; status: string }[]> | null> {
  if (!tdxEnabled(env)) return null;
  // 免費額度很緊，快取 60 秒優先保護額度
  const entry = await cachedEntry(env, `metro:liveboard:${stationName}`, 60, async () => {
    const filter = `StationName/Zh_tw eq '${stationName.replace(/'/g, "''")}'`;
    const board: Json[] = [];
    await eachRailSystem(async (railSystem) => {
      const data = await tdxGet(env, `/v2/Rail/Metro/LiveBoard/${railSystem}`, { $filter: filter });
      board.push(...asArray(data));
    });
    return board;
  });
  const times = entry.value.map(sourceTime).filter((t): t is number => t !== null);
  return {
    data: entry.value.map((item) => ({
      destination: zhText(item.DestinationStationName) || item.TripHeadSign || "",
      status: statusFromLiveboardEntry(item, ageSeconds(item, entry.fetchedAt)),
    })),
    meta: {
      ...metaFromEntries([entry]),
      sourceUpdatedAt: times.length ? Math.min(...times) : undefined,
    },
  };
}

/** TDX 的營運日描述；欄位缺漏時回空字串，不自行推測。 */
export function serviceDayLabel(day: Json | string | null | undefined): string {
  if (!day) return "";
  if (typeof day === "string") return day;
  if (day.ServiceTag) return String(day.ServiceTag);
  const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].every((d) => day[d]);
  const weekend = !!(day.Saturday && day.Sunday);
  if (weekdays && weekend) return "每日";
  if (weekdays) return "平日";
  if (weekend) return "假日";
  return "";
}

export interface FirstLastTrain {
  line_id: string;
  destination: string;
  days: string;
  first: string;
  last: string;
}

/** 指定站名的首末班車（TDX 公告時刻）；未啟用 TDX 時回傳 null。整個系統一次抓回快取一天。 */
export async function getFirstLastTrains(
  env: Env,
  stationName: string,
): Promise<Result<FirstLastTrain[]> | null> {
  if (!tdxEnabled(env)) return null;
  const entries: Awaited<ReturnType<typeof cachedEntry<Json[]>>>[] = [];
  await eachRailSystem(async (railSystem) => {
    entries.push(
      await cachedEntry(env, `metro:firstlast:${railSystem}`, 24 * 60 * 60, async () =>
        asArray(await tdxGet(env, `/v2/Rail/Metro/FirstLastTimetable/${railSystem}`)),
      ),
    );
  });
  const data = entries
    .flatMap((entry) => entry.value)
    .filter((item) => zhText(item.StationName) === stationName)
    .filter((item) => item.FirstTrainTime && item.LastTrainTime)
    .map((item) => ({
      line_id: String(item.LineID ?? item.LineNo ?? ""),
      destination: zhText(item.DestinationStationName) || String(item.TripHeadSign ?? ""),
      days: serviceDayLabel(item.ServiceDay),
      first: String(item.FirstTrainTime),
      last: String(item.LastTrainTime),
    }));
  return { data, meta: metaFromEntries(entries) };
}

/** 指定座標附近的真實捷運站，同一站名（多線交會）合併成一筆。 */
export async function fetchNearbyStationsTdx(
  env: Env,
  lat: number,
  lng: number,
  radiusM = 500,
): Promise<NearbyItem[]> {
  const byName = new Map<string, NearbyItem>();
  await eachRailSystem(async (railSystem) => {
    const data = await tdxGet(env, `/v2/Rail/Metro/Station/${railSystem}`, {
      $spatialFilter: `nearby(${lat},${lng},${radiusM})`,
      $top: 30,
    });
    for (const item of asArray(data)) {
      const name = zhText(item.StationName);
      const stationId: string = item.StationID ?? "";
      if (!name) continue;
      const lineId = stationId.replace(/[0-9]+$/, ""); // "BL12" -> "BL"
      const position = item.StationPosition ?? {};
      if (!byName.has(name)) {
        byName.set(name, {
          id: item.StationUID ?? stationId,
          name,
          type: "metro",
          lat: position.PositionLat ?? lat,
          lng: position.PositionLon ?? lng,
          lines: [],
          routes: [],
        });
      }
      const entry = byName.get(name)!;
      if (lineId && !entry.lines.includes(lineId)) entry.lines.push(lineId);
    }
  });
  return [...byName.values()];
}
