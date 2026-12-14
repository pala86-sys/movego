# 大台北即時交通查詢 PWA

手機優先的大台北捷運／公車／站牌查詢工具，可安裝成 PWA（加入 Android／iPhone 主畫面）。
整個專案跑在 Cloudflare 上（Worker + D1 + KV + 靜態資源）。即時到站資料由 TDX 提供（`USE_TDX=true` 時生效）；`USE_TDX=false`（開發／展示）時使用內建模擬資料，畫面會標示「示範資料」。

改版文件：[稽核](docs/AUDIT.md)、[路線圖](docs/ROADMAP.md)、[API](docs/API.md)、[更新紀錄](docs/CHANGELOG.md)、[測試](docs/TEST_REPORT.md)、[設計系統](docs/DESIGN_SYSTEM.md)。

## 專案資料夾架構

```
MoveGo/
├── README.md
├── .gitignore
├── scripts/
│   └── gen_icons.py          # 產生開發用 PWA 圖示（純 stdlib，不依賴 Pillow）
│
├── worker/                   # Cloudflare Worker（API 與前端靜態檔的唯一入口）
│   ├── wrangler.jsonc        # Worker／D1／KV／靜態資源設定
│   ├── schema.sql            # D1 資料表（公車路線／站牌）
│   ├── .dev.vars.example     # 本機開發用 TDX 金鑰範例（實際 .dev.vars 不會被提交）
│   ├── scripts/sync-bus.mjs  # 從 TDX 同步全量公車路線，產生匯入 D1 的 SQL
│   ├── test/                 # vitest 純函式測試
│   └── src/
│       ├── index.ts          # 路由、參數驗證、錯誤碼（僅負責 HTTP 進出）
│       ├── env.ts            # 環境變數與 tdxEnabled()
│       ├── tdx.ts            # TDX OAuth + API 用戶端
│       ├── cache.ts          # 記憶體 + KV 短時效快取（保護 TDX 免費額度）
│       ├── metro.ts / bus.ts / stop.ts / bike.ts / parking.ts   各功能商業邏輯
│       ├── mock.ts / geo.ts  # 模擬到站狀態、距離計算
│       └── data/             # 內建模擬資料（metro_lines / bus_routes / nearby_stops）
│
└── frontend/                  # Vue 3 + Vite + TypeScript PWA
    ├── index.html
    ├── vite.config.ts          # 含 PWA 設定（vite-plugin-pwa）
    ├── public/icons/           # PWA 圖示
    └── src/
        ├── main.ts
        ├── App.vue
        ├── router/             # 5 個頁籤路由
        ├── views/              # 頁面（僅負責畫面呈現）
        │   ├── HomeView.vue      首頁
        │   ├── MetroView.vue     捷運
        │   ├── BusView.vue       公車
        │   ├── NearbyView.vue    附近
        │   ├── FavoritesView.vue 收藏
        │   └── StopDetailView.vue
        ├── components/         # 可重用 UI 元件（BottomNav、StatusBadge…）
        ├── stores/             # Pinia 狀態管理（呼叫 API、loading/error 狀態）
        ├── api/                # 唯一與後端溝通的呼叫層，前端不含任何金鑰
        ├── composables/        # 深色模式、定位、防抖等邏輯
        ├── utils/              # localStorage 工具
        └── types/              # 前後端共用的資料型別
```

**UI 與邏輯分離的原則：**
- `views/*.vue` 只負責畫面呈現與使用者互動，不直接呼叫 `fetch`。
- `stores/*.ts` 負責狀態管理與呼叫 `api/*.ts`，並處理 loading／錯誤狀態。
- `api/*.ts` 是唯一與後端溝通的地方；前端完全不會接觸任何 API 金鑰。
- Worker 的 `index.ts` 只負責 HTTP 進出；商業邏輯（路線規劃、TDX 資料轉換、模擬到站狀態）都在各功能模組。

## 技術架構

| 項目 | 技術 |
|---|---|
| 前端 | Vue 3 + Vite + TypeScript + Pinia + Vue Router |
| PWA | vite-plugin-pwa（可加入 Android／iPhone 主畫面，支援離線） |
| 地圖 | Leaflet + OpenStreetMap |
| 後端 | Cloudflare Worker（TypeScript） |
| 資料庫／快取 | D1（公車路線與站牌）、KV（TDX token 與即時資料快取） |
| 即時交通資料 | TDX API（`USE_TDX=true`） |

## 第一版功能

- 首頁：搜尋框、附近站牌、常用收藏、最近查詢
- 捷運：輸入起訖站，顯示搭乘路線、轉乘站、經過站數、預估時間
- 公車：路線號碼搜尋、去程／返程／沿途站牌
- 站牌搜尋：顯示該站牌所有經過路線
- 到站狀態：TDX 即時資料，標示更新時間與資料狀態；`USE_TDX=false` 時為標示清楚的模擬值
- 附近停車場：臺北市、新北市路外停車場（市府開放資料清單＋即時剩餘車位；清單更新用 `npm run sync:parking`）
- 附近 YouBike：站點即時可借／可還，一般車與電輔車分開顯示（需 TDX）
- 收藏：車站、公車路線、指定方向站牌、YouBike、停車場；可改名、排序、匯出匯入（只存在本機）
- 台鐵與高鐵時刻查詢（需 TDX）
- 通勤出門時間建議，可加入行事曆
- 全站搜尋、我的通勤、公車前景到站提醒、捷運首末班車（需 TDX）、首頁個人化
- 設定：可勾選要顯示哪些功能，沒勾的功能其按鈕與分頁都會隱藏（存 localStorage，預設 YouBike 關、其餘全開）
- 外觀：淺色／深色／跟隨系統、文字大小、減少動畫
- 版面：手機底部導覽、平板側欄、桌面 Sidebar 與雙欄
- 附近：地圖與清單同步，可定位或手動選地區
- 可安裝為 PWA；離線時仍可開啟首頁與收藏內容
- 資料取得失敗時顯示「目前無法取得即時資料」，不會顯示錯誤或虛構的數字

## 在電腦上啟動（開發模式）

### 1. 啟動 Worker（API）

```bash
cd worker
npm install
copy .dev.vars.example .dev.vars    # 填入 TDX 金鑰，或維持 USE_TDX=false 使用模擬資料
npm run db:init:local               # 只需第一次：建立本機 D1 資料表
npm run dev
```

確認正常：瀏覽 http://127.0.0.1:8787/api/health 應回傳 `{"status":"ok","use_tdx":false}`（填了金鑰且 `USE_TDX=true` 時為 `true`）。本機 D1／KV 由 wrangler 自動模擬。**`.dev.vars` 已被 `.gitignore` 排除，金鑰不會進版本控制。**

### 2. 啟動前端

另開一個終端機：

```bash
cd frontend
npm install
npm run dev
```

瀏覽器開啟 http://localhost:5173 。開發模式下前端會透過 Vite proxy 將 `/api/*` 轉送到 `http://127.0.0.1:8787`，不需要另外設定 CORS。

## 在手機上測試

1. 確認電腦與手機連在**同一個 Wi‑Fi**。
2. 在電腦上查詢區網 IP（Windows 可執行 `ipconfig`，找 IPv4 位址，例如 `192.168.1.23`）。
3. 前端 `vite.config.ts` 已設定 `server.host: true`，區網內可直接連線（`/api` 由 Vite 代理到本機的 Worker）。
4. 在手機瀏覽器（iPhone 用 Safari、Android 用 Chrome）輸入：

   ```
   http://192.168.1.23:5173
   ```

   （把 IP 換成你電腦的實際區網 IP）
5. 若手機打不開，檢查 Windows 防火牆是否封鎖了 5173 連接埠，或暫時允許私人網路存取。

### 安裝成 PWA

- **Android（Chrome）**：開啟網址後，右上角選單 →「加入主畫面」或畫面下方會自動跳出安裝提示。
- **iPhone（Safari）**：開啟網址後，點分享圖示 → 「加入主畫面」。

安裝後即可像原生 App 一樣從主畫面啟動，首頁與收藏內容在離線時仍可查看。

## 執行正式建置（build）

```bash
cd frontend
npm run build
npm run preview -- --host
```

`npm run build` 會產生含 Service Worker 的 `dist/`，可用 `npm run preview` 在區網測試離線快取行為，。正式部署請見下方「部署到 Cloudflare」。

前端程式碼檢查（非建置必要步驟）：`npm run lint` 跑 ESLint（含「`views/` 不得直接 import `@/api`」的分層檢查），`npm run format` 用 Prettier 統一排版。

## 執行測試

```bash
cd worker
npm test
cd ../frontend
npm test      # 借用 worker 的 vitest，需先在 worker/ 執行過 npm install
```

測試涵蓋路線規劃、資料轉換、快取期限、參數驗證、限流與資料狀態；上游以假資料取代，不會連資料庫或打 TDX。

## TDX 即時資料串接

專案已串接 TDX 公車、捷運、停車場與 YouBike API（`USE_TDX=true` 時生效），細節：

- **公車路線／站牌是一次性批次同步進 D1**，不是每次搜尋都即時打 TDX：執行 `npm run sync:bus`（在 `worker/` 內）用 4 次 TDX 呼叫（台北市＋新北市，路線清單＋去回程站牌各 2 次）下載全部路線（近千條）並產生 SQL，再用 `npm run db:sync:bus` 匯入。之後搜尋、瀏覽路線一律讀 D1、完全不消耗 TDX 額度。只有**查看路線詳情時的到站狀態**才會即時打 TDX（1 次，含去回程），而且有 60 秒快取。TDX 啟用但 D1 沒有資料時回傳「公車路線資料尚未就緒」；只有 `USE_TDX=false` 才使用內建 5 條示範路線。
- 捷運：路線與站點資料（含環狀線）快取 6 小時，`/api/metro/liveboard` 即時到站看板快取 60 秒。TRTC／NTMC 任一系統失敗時，只要另一個成功仍會回傳結果。
- 附近站牌／YouBike：座標查詢無法預先同步，維持即時呼叫 TDX；停車場清單用內建的市府開放資料快照。整個城市的即時車況／車位會快取 60 秒共用，以節省免費額度（約每分鐘 5 次）。
- 站牌搜尋視「台／臺」為同一字（TDX 站名用「臺」）。
- API 呼叫失敗時（額度用完、網路問題）一律回傳「目前無法取得即時資料」，不會退回模擬資料。
- 公車路線同步放在本機跑而不是 Worker 內：Worker 免費方案單次請求 CPU 只有 10ms，解析數 MB 的 TDX 回應會超時；路線很少變動，幾個月同步一次即可。
- 憑證只存在 Cloudflare 的 secret（`wrangler secret put` 或後台 Variables and Secrets）與本機 `worker/.dev.vars`，前端完全不會接觸。

## 部署到 Cloudflare（Worker + 靜態資源，單一服務）

整個專案跑在 Cloudflare 上：[worker/](worker/) 是 TypeScript 寫的 Worker（取代原本的 FastAPI 後端），
同時負責 `/api/*` 與提供前端 PWA 靜態檔（`frontend/dist`）。前後端同網域，因此**不需要 CORS，也不需要 `VITE_API_BASE_URL`**，
沒有冷啟動等待。

```
worker/
  src/index.ts      路由與錯誤處理（HTTP 進出）
  src/{metro,bus,stop,bike,parking}.ts   各功能邏輯
  src/tdx.ts        TDX OAuth + API 用戶端
  src/cache.ts      記憶體 + KV 短時效快取（保護 TDX 免費額度）
  src/data/*.json   內建模擬資料（USE_TDX=false 時使用）
  schema.sql        D1 資料表（公車路線／站牌）
  scripts/sync-bus.mjs   從 TDX 同步全量公車路線，產生匯入 D1 的 SQL
```

### 第一次部署

```bash
cd worker
npm install
npx wrangler login

# 1. 設定 TDX 金鑰（只存在 Cloudflare，不會進版本控制）
npx wrangler secret put TDX_CLIENT_ID
npx wrangler secret put TDX_CLIENT_SECRET

# 2. 建置前端並部署（首次會自動建立 D1 資料庫與 KV 命名空間）
npm run deploy

# 3. 建立公車路線資料表，並從 TDX 同步全量路線（約幾分鐘；路線很少變動，之後幾個月再同步一次即可）
npm run db:init
TDX_CLIENT_ID=... TDX_CLIENT_SECRET=... npm run sync:bus
npm run db:sync:bus
```

> 步驟 3 之前，公車功能會顯示「公車路線資料尚未就緒」；`db:sync:bus` 匯入後自動切換成真實路線，不需重新部署。
> 若不想串接 TDX，把 [worker/wrangler.jsonc](worker/wrangler.jsonc) 的 `USE_TDX` 改成 `"false"` 即可，全部使用模擬資料。
> 若 `wrangler deploy` 沒有自動建立 D1/KV（舊版 wrangler），請自行 `wrangler d1 create movego` / `wrangler kv namespace create CACHE`，把回傳的 id 填進 wrangler.jsonc。

### 回滾

完整的部署檢查與回滾步驟見 [docs/DEPLOY.md](docs/DEPLOY.md)，額度與成本見 [docs/COST.md](docs/COST.md)。

## 尚未包含（刻意留給後續版本）

- 帳號系統與跨裝置收藏同步
- 站牌搜尋清單不查到站（避免超過 TDX 額度）；進入站牌詳情才查該站即時到站
