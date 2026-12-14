# 部署與回滾（MoveGo 2.0）

**2026-12-14 已部署**（版本 `4d395d0b-ebf5-419c-ad44-b6a0b56a063c`，由 `movego-2.0/phase-6` 分支部署）。回滾到改版前：

```bash
cd worker
npx wrangler rollback b45933b8-9181-4a2b-9f5d-cd2a1cf9d205
```

`main` 尚未合併，**不要從 `main` 執行部署**，否則會換回舊版。以下步驟供之後的部署使用。

## 目前分支

`movego-2.0/phase-1` 到 `phase-6` 依序疊加，`phase-6` 包含全部內容。`main` 仍是正式站版本，尚未推送任何新分支。

## 部署前

1. 合併：`git switch main`，再 `git merge --no-ff movego-2.0/phase-6`。
2. 兩邊測試與建置：`worker` 執行 `npm run typecheck`、`npm test`；`frontend` 執行 `npm run lint`、`npm test`、`npm run build`。
3. 記下目前正式版本（回滾用）：`cd worker`，`npx wrangler deployments list`。
4. 確認 Cloudflare 上已有 `TDX_CLIENT_ID`、`TDX_CLIENT_SECRET`：`npx wrangler secret list`。
5. 到 TDX 會員中心確認本月剩餘點數。

## 部署

```bash
cd worker
npm run deploy
```

- 本版**沒有資料庫結構變更**，不需執行 `db:init`。
- 新增設定：限流綁定 `API_LIMITER`、關閉呼叫紀錄（`invocation_logs: false`）。需要 wrangler 4.36 以上。
- 公車路線資料沿用 D1 既有內容。

## 部署後檢查

| 項目 | 預期 |
|---|---|
| `/api/health` | `use_tdx: true` |
| 首頁回應標頭 | 有 `Content-Security-Policy` |
| 公車路線搜尋與到站 | 有資料，非示範資料 |
| 捷運看板、首末班車 | 有資料或明確的失敗訊息 |
| 台鐵、高鐵查詢 | 有班次 |
| 附近（地圖） | 圖磚與站點顯示 |
| 瀏覽器主控台 | 沒有 CSP 違規 |
| `npx wrangler tail` | 只見 `evt: api / tdx` 紀錄，沒有座標 |

首末班車、台鐵看板、停車場收費欄位尚未用正式金鑰驗證過，請特別確認。

## 既有使用者的升級

舊版是自動更新。新版 Service Worker 下載後會等到所有 MoveGo 分頁關閉才接手；之後的版本才會出現「有新版本」提示。收藏與設定存在瀏覽器，不受影響。

## 回滾

```bash
cd worker
npx wrangler rollback
```

- 可指定版本：`npx wrangler rollback <version-id>`。
- 只回滾 Worker 與靜態檔；本版沒有資料庫變更。
- 已升級的使用者會在下次開啟時取得舊版。新類型收藏（站牌方向、YouBike、停車場、鐵路）保留在瀏覽器，舊版不顯示。
- 只想關掉鐵路功能：設定變數 `RAIL_ENABLED="false"` 後重新部署。
- TDX 額度用完：`USE_TDX="false"` 會改用示範資料（畫面有標示），不建議長期用在正式站。
