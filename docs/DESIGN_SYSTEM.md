# 設計系統

狀態：**Phase 2 尚未實作**。下表為目標值，現行值在 `frontend/src/assets/main.css`。

## 色彩（目標）

| 語意 | 淺色 | 現行 |
|---|---|---|
| 品牌主色 | `#0070BD` | 相同 |
| 主要文字 | `#0F172A` | `#12202e` |
| 次要文字 | `#64748B` | `#5b6b7a` |
| 背景 | `#F4F7FB` | 相同 |
| 卡片 | `#FFFFFF` | 相同 |
| 邊框 | `#E2E8F0` | `#dfe6ee` |
| 成功 | `#16A34A` | `#1a9d5c` |
| 提醒 | `#F59E0B` | `#e08a00` |
| 錯誤 | `#DC2626` | `#d0364a` |

- 深色模式使用獨立語意變數。
- 成功與提醒色在白底上作為小字對比不足，文字需用加深版本。
- 捷運路線色依營運單位官方識別色。

## 規範

- 可點區域至少 44×44 CSS px；支援鍵盤與清楚的焦點樣式。
- WCAG AA 對比；支援字體放大與 `prefers-reduced-motion`。
- 功能圖示用 SVG，不用 Emoji。
- 優先擴充既有元件：`StatusBadge`、`DataFreshness`、`FavoriteStar`、`TopBar`、`BottomNav`、`LeafletMap`。
