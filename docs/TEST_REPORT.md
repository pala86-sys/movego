# 測試結果

## 2026-12-14 Phase 1

環境：Windows 10、Node 24.15.0。

| 項目 | 指令 | 修改前 | 修改後 |
|---|---|---|---|
| Worker 型別檢查 | `npm run typecheck` | 通過 | 通過 |
| Worker 測試 | `npm test` | 19 通過 | 40 通過 |
| 前端 lint | `npm run lint` | 通過 | 通過 |
| 前端測試 | `npm test` | 無 | 7 通過 |
| 前端型別檢查與建置 | `npm run build` | 通過 | 通過 |

`logic.test.ts` 改了 3 個預期值：缺資料原本預期「尚未發車」，依新規格改為「無即時資料」。

### 瀏覽器驗證（本機 `wrangler dev`，`USE_TDX=false`）

- 站牌詳情、公車路線顯示「示範資料」標示。
- 以攔截 `fetch` 模擬即時資料後斷訊：到期後顯示「資料已過期」，倒數消失。
- 捷運頁改動輸入後查詢按鈕停用。
- 375×812：捷運、公車頁無水平溢出；主控台無錯誤。

### 尚未驗證
- 真實 TDX 回應（需金鑰）；上游行為皆以假資料測試。
- PWA 安裝、Service Worker 升級與離線、實機、iOS Safari。
- E2E 框架尚未建立；Lighthouse 未量測。
