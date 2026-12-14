// 抓臺北市、新北市的停車場開放資料，轉成 WGS84 座標後寫入 src/data/parking-lots.json：
//
//   npm run sync:parking      # 之後重新部署
//
// 為什麼不在 Worker 裡即時抓：臺北市檔案約 3 MB，Worker 免費方案單次請求 CPU 只有 10ms。
// 停車場清單很少變動，幾個月更新一次即可。
// 資料授權：政府資料開放授權條款第 1 版（data.gov.tw 資料集 128435、122955）。
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "data", "parking-lots.json");
const TAIPEI = "https://tcgbusfs.blob.core.windows.net/blobtcmsv/TCMSV_alldesc.json";
const NEW_TAIPEI = "https://data.ntpc.gov.tw/api/datasets/b1464ef0-9c7c-4a6f-abf7-6bdf32847e68/json";

/** TWD97 二度分帶（中央經線 121°）轉 WGS84。 */
export function twd97ToWgs84(x, y) {
  const a = 6378137;
  const f = 1 / 298.257222101;
  const k0 = 0.9999;
  const e2 = f * (2 - f);
  const ep2 = e2 / (1 - e2);
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const mu = y / k0 / (a * (1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256));
  const phi =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu);
  const c = ep2 * Math.cos(phi) ** 2;
  const t = Math.tan(phi) ** 2;
  const n = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
  const r = (a * (1 - e2)) / (1 - e2 * Math.sin(phi) ** 2) ** 1.5;
  const d = (x - 250000) / (n * k0);
  const lat =
    phi -
    ((n * Math.tan(phi)) / r) *
      (d ** 2 / 2 -
        ((5 + 3 * t + 10 * c - 4 * c ** 2 - 9 * ep2) * d ** 4) / 24 +
        ((61 + 90 * t + 298 * c + 45 * t ** 2 - 252 * ep2 - 3 * c ** 2) * d ** 6) / 720);
  const lng =
    (d - ((1 + 2 * t + c) * d ** 3) / 6 + ((5 - 2 * c + 28 * t - 3 * c ** 2 + 8 * ep2 + 24 * t ** 2) * d ** 5) / 120) /
    Math.cos(phi);
  return [(lat * 180) / Math.PI, 121 + (lng * 180) / Math.PI];
}

function toLot(city, id, name, address, fare, x, y, total) {
  let [px, py] = [Number(x), Number(y)];
  if (px > 1_000_000) [px, py] = [py, px]; // 少數資料 X、Y 填反
  const spaces = Number(total);
  if (!id || !name || !(spaces > 0) || !(px > 0) || !(py > 0)) return null;
  const [lat, lng] = twd97ToWgs84(px, py);
  if (lat < 24.6 || lat > 25.35 || lng < 121.25 || lng > 122.05) return null;
  return {
    city,
    id: String(id),
    name: String(name).trim(),
    address: String(address ?? "").trim(),
    fare: String(fare ?? "").trim().slice(0, 200),
    lat: Math.round(lat * 1e5) / 1e5,
    lng: Math.round(lng * 1e5) / 1e5,
    total: spaces,
  };
}

async function getJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!res.ok) throw new Error(`下載失敗 HTTP ${res.status}: ${url}`);
  return res.json();
}

async function main() {
  const taipei = (await getJson(TAIPEI)).data;
  const lots = taipei.park
    .map((p) => toLot("Taipei", p.id, p.name, p.address, p.payex, p.tw97x, p.tw97y, p.totalcar))
    .filter(Boolean);
  const taipeiCount = lots.length;
  for (let page = 0; page < 20; page++) {
    const rows = await getJson(`${NEW_TAIPEI}?page=${page}&size=1000`);
    if (!rows.length) break;
    for (const p of rows) {
      const lot = toLot("NewTaipei", p.ID, p.NAME, p.ADDRESS, p.PAYEX, p.TW97X, p.TW97Y, p.TOTALCAR);
      if (lot) lots.push(lot);
    }
  }
  // 來源異常時不要用很短的清單蓋掉舊資料
  if (taipeiCount < 500 || lots.length - taipeiCount < 300) {
    throw new Error(`筆數異常（臺北 ${taipeiCount}、新北 ${lots.length - taipeiCount}），未寫入`);
  }
  const snapshot = {
    generatedAt: new Date().toISOString(),
    taipeiUpdatedAt: taipei.UPDATETIME,
    lots,
  };
  writeFileSync(out, JSON.stringify(snapshot) + "\n");
  console.log(`臺北 ${taipeiCount}、新北 ${lots.length - taipeiCount} 個停車場 → ${out}`);
}

await main();
