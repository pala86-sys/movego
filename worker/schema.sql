-- 公車路線與去回程站牌（TDX 批次同步結果）。一條路線一列，站牌以 JSON 陣列儲存：
-- [["站名","StopUID"], ...]。D1 沒有資料時，Worker 會自動退回內建的 5 條示範路線。
CREATE TABLE IF NOT EXISTS bus_routes (
  id        TEXT PRIMARY KEY,
  name      TEXT NOT NULL,
  operator  TEXT NOT NULL DEFAULT '',
  city      TEXT NOT NULL DEFAULT '',
  out_from  TEXT NOT NULL DEFAULT '',
  out_to    TEXT NOT NULL DEFAULT '',
  in_from   TEXT NOT NULL DEFAULT '',
  in_to     TEXT NOT NULL DEFAULT '',
  out_stops TEXT NOT NULL DEFAULT '[]',
  in_stops  TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_bus_routes_name ON bus_routes(name);
