// 把 TDX 台北市＋新北市的公車路線／站牌抓下來，產生 .generated/bus.sql，再匯入 D1：
//
//   TDX_CLIENT_ID=... TDX_CLIENT_SECRET=... npm run sync:bus
//   npm run db:sync:bus          # 匯入遠端 D1（本機測試用 db:sync:bus:local）
//
// 為什麼不放在 Worker 裡跑：StopOfRoute 全量回應有數 MB，Worker 免費方案單次請求 CPU 只有 10ms，
// 解析不完；在本機跑則沒有這個限制。公車路線很少變動，幾個月同步一次即可。
import { mkdirSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CITIES = ["Taipei", "NewTaipei"];
const AUTH_URL = "https://tdx.transportdata.tw/auth/realms/TDXConnect/protocol/openid-connect/token";
const API_BASE = "https://tdx.transportdata.tw/api/basic";

function loadCredentials() {
  let id = process.env.TDX_CLIENT_ID;
  let secret = process.env.TDX_CLIENT_SECRET;
  const devVars = join(root, ".dev.vars");
  if ((!id || !secret) && existsSync(devVars)) {
    for (const line of readFileSync(devVars, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*(TDX_CLIENT_ID|TDX_CLIENT_SECRET)\s*=\s*(.*?)\s*$/);
      if (m?.[1] === "TDX_CLIENT_ID") id ||= m[2];
      if (m?.[1] === "TDX_CLIENT_SECRET") secret ||= m[2];
    }
  }
  if (!id || !secret || id.startsWith("your_")) {
    console.error("請設定環境變數 TDX_CLIENT_ID / TDX_CLIENT_SECRET（或寫在 worker/.dev.vars）");
    process.exit(1);
  }
  return { id, secret };
}

const zh = (f) => (f ? f.Zh_tw || f.Zh_TW || "" : "");

async function getToken({ id, secret }) {
  const res = await fetch(AUTH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }),
  });
  if (!res.ok) throw new Error(`TDX 認證失敗：HTTP ${res.status}`);
  return (await res.json()).access_token;
}

async function tdxGet(token, path, params = {}) {
  const url = new URL(API_BASE + path);
  url.searchParams.set("$format", "JSON");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`TDX 呼叫失敗：${path} HTTP ${res.status}`);
  return res.json();
}

const sql = (s) => `'${String(s).replace(/'/g, "''")}'`;

const token = await getToken(loadCredentials());

console.log("下載路線基本資料…");
const meta = new Map();
for (const city of CITIES) {
  for (const item of await tdxGet(token, `/v2/Bus/Route/City/${city}`, { $top: 2000 })) {
    const name = zh(item.RouteName);
    if (name) meta.set(`${city}|${name}`, item.Operators?.[0]?.OperatorName?.Zh_tw ?? "");
  }
}

console.log("下載去回程站牌…");
const grouped = new Map(); // `${city}|${name}` -> { 0: stops, 1: stops }
for (const city of CITIES) {
  for (const entry of await tdxGet(token, `/v2/Bus/StopOfRoute/City/${city}`, { $top: 3000 })) {
    const name = zh(entry.RouteName);
    const direction = entry.Direction;
    if (!name || (direction !== 0 && direction !== 1)) continue;
    const stops = [...(entry.Stops ?? [])].sort((a, b) => (a.StopSequence ?? 0) - (b.StopSequence ?? 0));
    if (!stops.length) continue;
    const key = `${city}|${name}`;
    if (!grouped.has(key)) grouped.set(key, {});
    grouped.get(key)[direction] = stops;
  }
}

const lines = ["DELETE FROM bus_routes;"];
let count = 0;
for (const [key, dirs] of grouped) {
  if (!dirs[0] || !dirs[1]) continue; // 只收錄去回程站牌都齊全的路線
  const [city, name] = key.split("|");
  const pack = (stops) => JSON.stringify(stops.map((s) => [zh(s.StopName), s.StopUID ?? ""]));
  const edge = (stops) => [zh(stops[0].StopName), zh(stops.at(-1).StopName)];
  const [outFrom, outTo] = edge(dirs[0]);
  const [inFrom, inTo] = edge(dirs[1]);
  lines.push(
    `INSERT INTO bus_routes (id,name,operator,city,out_from,out_to,in_from,in_to,out_stops,in_stops) VALUES (` +
      [`${city}:${name}`, name, meta.get(key) ?? "", city, outFrom, outTo, inFrom, inTo, pack(dirs[0]), pack(dirs[1])]
        .map(sql)
        .join(",") +
      `);`,
  );
  count++;
}

mkdirSync(join(root, ".generated"), { recursive: true });
const out = join(root, ".generated", "bus.sql");
writeFileSync(out, lines.join("\n") + "\n", "utf8");
console.log(`完成：${count} 條路線 → ${out}`);
