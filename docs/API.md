# MoveGo API 規格

同網域、僅 `GET`／`HEAD`。回應為 JSON（UTF-8）。

## 端點

| 路徑 | 參數 | 說明 | 資料來源 |
|---|---|---|---|
| `/api/health` | — | `{status, use_tdx}` | — |
| `/api/metro/lines` | — | 路線與車站 | TDX `Rail/Metro/StationOfLine/{TRTC,NTMC}`（快取 6 小時） |
| `/api/metro/stations/search` | `keyword` | 站名搜尋 | 同上 |
| `/api/metro/first-last` | `station` | 首末班車（`line_id`、`destination`、`days`、`first`、`last`）；需 TDX，整系統快取 24 小時 | TDX `Rail/Metro/FirstLastTimetable` |
| `/api/metro/route` | `from`、`to` | 路線規劃（每段含 `stations`、`direction`）；時間為估算（每站 2 分、轉乘 4 分） | 同上 |
| `/api/metro/liveboard` | `station`（須為存在的站名） | 即時看板 | TDX `Rail/Metro/LiveBoard`（快取 60 秒） |
| `/api/bus/search` | `keyword`（空白回 `[]`，最多 100 筆） | 公車路線 | D1（`npm run sync:bus` 匯入） |
| `/api/bus/{routeId}` | 例：`Taipei:307` | 去返程站牌與到站狀態 | D1＋TDX `EstimatedTimeOfArrival`（快取 60 秒） |
| `/api/stop/search` | `keyword`（最多 50 個站名） | 站名與經過路線；TDX 啟用時 `status` 固定為「無即時資料」 | D1 |
| `/api/stop/arrivals` | `name`（完整站名） | 單一站牌各路線到站 | D1＋TDX ETA（以 `StopName` 篩選，快取 60 秒） |
| `/api/stop/nearby` | `lat`、`lng`（兩者皆給或皆省略） | 附近公車站牌與捷運站 | TDX（同座標格快取 10 分鐘） |
| `/api/parking/nearby` | `lat`、`lng` | 路外停車場（含收費說明 `fare`，可能為空字串） | TDX `Parking/OffStreet`（站點 10 分鐘、車位 60 秒） |
| `/api/bike/nearby` | `lat`、`lng` | YouBike 站點 | TDX `Bike`（站點 10 分鐘、車況 60 秒） |

「座標格」：經緯度取到小數三位（約 100 公尺）。

## 參數限制

- 文字參數與路線代碼最多 50 字。
- 緯度 21.5～26.5、經度 118～122.5（台灣地區）。

## 資料狀態（回應標頭）

不改變 JSON 結構，狀態放在標頭：

| 標頭 | 說明 |
|---|---|
| `X-Data-Source` | `TDX`、`D1`、`DEMO` |
| `X-Data-Freshness` | `LIVE`、`CACHED`、`UNAVAILABLE`、`DEMO` |
| `X-Fetched-At` | 向來源取得資料的時間（快取不會改寫） |
| `X-Source-Updated-At` | 來源時間戳記（有提供時） |
| `X-Data-Max-Age` | 剩餘有效秒數；沒有此標頭代表靜態資料 |
| `X-Data-Estimated` | `true` 代表時間為估算值 |

前端另外推得 `STALE`（超過有效期限 30 秒）與 `OFFLINE`（裝置離線），這兩種狀態不顯示倒數。

## 到站狀態字串

`進站中`、`約 N 分鐘`、`尚未發車`、`交管不停靠`、`末班車已過`、`今日未營運`、`無即時資料`、`資料已過期`。

公車倒數以來源時間（沒有則以抓取時間）扣除經過秒數；來源時間超過 10 分鐘顯示「資料已過期」。

## 錯誤格式

`{ "detail": "給使用者看的訊息", "errorCode": "..." }`

| HTTP | errorCode | 情境 |
|---|---|---|
| 404 | `NOT_FOUND` | 查無路線、站牌、車站或端點 |
| 405 | `METHOD_NOT_ALLOWED` | 非 GET／HEAD |
| 422 | `INVALID_PARAM`、`OUT_OF_SERVICE_AREA` | 參數錯誤 |
| 503 | `UPSTREAM_UNAVAILABLE` | TDX 失敗 |
| 503 | `UPSTREAM_RATE_LIMITED`（附 `Retry-After`） | TDX 限流冷卻中 |
| 503 | `FEATURE_DISABLED` | 此功能需要啟用 TDX |
| 503 | `DATA_NOT_READY` | TDX 已啟用但 D1 尚無公車路線 |
| 500 | `INTERNAL` | 未預期錯誤 |

公車路線詳情與站牌到站在 TDX 失敗時仍回 200 與靜態清單，`X-Data-Freshness: UNAVAILABLE`。

## 台鐵、高鐵與公告（Phase 4）

需要 `USE_TDX=true`；否則回 503 `FEATURE_DISABLED`。`RAIL_ENABLED`、`ALERTS_ENABLED` 設為 `"false"` 可單獨關閉。

| 端點 | 參數 | 快取 |
|---|---|---|
| `/api/rail/{tra\|thsr}/stations` | — | 24 小時 |
| `/api/rail/{tra\|thsr}/timetable` | `from`、`to`（站代碼）、`date`（今天起 30 天內） | 6 小時；台鐵當日誤點 60 秒 |
| `/api/rail/{tra\|thsr}/train` | `no`、`date` | 6 小時 |
| `/api/rail/tra/board` | `station` | 60 秒 |
| `/api/alerts` | `types`（可省略；`metro,bus,tra,thsr`） | 每個來源 15 分鐘 |

- `delay_minutes` 為 `null` 代表沒有即時回報，不代表準點。
- `/api/alerts` 回 `{alerts, unavailable}`；`unavailable` 是查詢失敗的來源。
