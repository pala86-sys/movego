# MoveGo 2.0 路線圖

最後更新：2026-12-14。新的工作階段請先讀本檔與 [AUDIT.md](AUDIT.md)。

## Phase 1 基礎稽核與穩定性 — 完成（分支 `movego-2.0/phase-1`，未部署）

- [x] 稽核、API 與改版文件
- [x] 正式環境移除模擬到站；無資料不再顯示「尚未發車」
- [x] 快取期限不再因 KV 讀取而延長；即時 API 不進 Service Worker 快取
- [x] 資料狀態 LIVE／CACHED／STALE／OFFLINE／UNAVAILABLE／DEMO
- [x] 參數驗證、錯誤碼、上游逾時、429 冷卻、401 換 token
- [x] 捷運支線、蘆洲直通、三鶯線名稱
- [x] Worker 與前端單元／整合測試

部署前待確認：

- [ ] 以真實 TDX 金鑰驗證：`/api/stop/arrivals` 的 `StopName` 篩選、StopStatus 代碼、支線拆分結果
- [ ] 正式 D1 已有公車路線（否則公車功能回 `DATA_NOT_READY`）
- [ ] 三鶯線官方色碼（目前暫用 `#79bce8`）

## Phase 2 全站 UI／UX — 完成（分支 `movego-2.0/phase-2`，未部署）

- [x] Design Tokens、共用元件、SVG 圖示取代 Emoji
- [x] 底部導覽／側欄／Sidebar、雙欄版面
- [x] 首頁、捷運（時間軸）、公車、附近（地圖＋清單）、收藏、設定改版
- [x] 深色模式（含跟隨系統）、文字大小、減少動畫
- [x] 360～1920 寬度檢查

未做／留待之後：

- [ ] E2E 測試框架（需下載 Playwright，待同意）
- [ ] 地圖標記叢集（需新增套件）
- [ ] 手機清單只有「展開／顯示地圖」按鈕，尚無拖曳手勢
- [ ] 「問題回報」入口：需先決定聯絡管道
- [ ] 附近頁尚未把捷運、公車、YouBike、停車場放在同一張地圖（目前分類切換）
- [ ] 實機（Android、iOS Safari）檢查

已知問題：

- 內建示範路網（`worker/src/data/metro_lines.json`，僅 `USE_TDX=false` 使用）缺站：R、BR、Y 線與正式資料不一致。
- Worker 已開啟 observability，請求紀錄可能含附近查詢的座標；隱私說明已載明。是否遮蔽或關閉待決定。
- 停車場收費欄位取自 TDX `FareDescription`，尚未以真實回應驗證。

## Phase 3 智慧通勤

全站搜尋、我的通勤、收藏排序與匯出匯入（含版本與遷移）、公車收藏直達路線（含方向與關注站牌）、最近查詢恢復、首末班車、前景到站提醒、首頁個人化。

## Phase 4 交通服務

台鐵 → 高鐵 → 交通公告 → 轉乘資訊。每項先確認 TDX 授權、更新頻率與額度。

## Phase 5 進階

出門時間建議、背景通知、多工具路線規劃。資料或成本不足就記錄阻礙並延後。

## Phase 6 發布準備

Lighthouse、Rate Limiting、監控（呼叫量／命中率／錯誤率／限流）、PWA 更新提示、相依套件弱點、部署與回滾演練。

## 技術決策

- 資料狀態用回應標頭傳遞，JSON 結構不變，舊版前端仍可運作。
- `X-Data-Max-Age` 傳剩餘秒數，不依賴使用者裝置時鐘。
- 即時 API 不做 SW 快取；只有路網與路線搜尋保留離線快取。
- 支線拆分與直通服務用 `worker/src/metro.ts` 的對照表處理，TDX 資料改變時需回頭檢查。
- 前端測試借用 Worker 的 vitest（未新增套件），之後可改為前端自己的 devDependency。
- KV 鍵加上 `v2:` 前綴，舊快取自然失效。
