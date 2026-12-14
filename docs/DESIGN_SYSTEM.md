# 設計系統

Token 定義在 `frontend/src/assets/main.css`。

## 色彩

| 語意 | 淺色 | 深色 |
|---|---|---|
| 品牌主色 `--color-primary` | `#0070BD` | `#5AB0EA` |
| 主要文字 `--color-text` | `#0F172A` | `#E6EDF5` |
| 次要文字 `--color-text-muted` | `#64748B` | `#94A3B8` |
| 背景 `--color-bg` | `#F4F7FB` | `#0B1220` |
| 卡片 `--color-surface` | `#FFFFFF` | `#141E2E` |
| 邊框 `--color-border` | `#E2E8F0` | `#28374D` |
| 成功／提醒／錯誤 | `#16A34A`／`#F59E0B`／`#DC2626` | `#4ADE80`／`#FBBF24`／`#F87171` |

- 小字使用 `--color-success-text`、`--color-warning-text`、`--color-danger-text`。
- 灰底上的次要文字使用 `--color-text-muted-strong`。
- 路線色上的文字色由 `utils/color.ts` 依對比自動挑選。

## 尺度

- 字級 `--font-xs`～`--font-2xl` 一律用 rem；文字大小設定：100%／112.5%／125%。
- 間距 `--space-1`～`--space-6`；圓角 `--radius-sm/md/lg/pill`。
- 以邊框分層，陰影 `--elevation-overlay` 只用於浮層。

## 版面

| 寬度 | 導覽 | 內容 |
|---|---|---|
| < 768 | 底部列 | 單欄；附近頁為地圖＋可展開清單 |
| 768–1023 | 左側窄欄 | 雙欄 `.split` |
| ≥ 1024 | Sidebar | 雙欄，左欄最寬 420px |

## 元件

| 元件 | 用途 |
|---|---|
| `.btn`、`.btn-outline`、`.icon-btn`、`.input`、`.card`、`.list-item` | 基本控制項 |
| `AppIcon` | 線條 SVG 圖示（`utils/icons.ts`） |
| `TopBar`、`BottomNav` | 標題列、主導覽 |
| `SegmentedControl` | 二到三選項切換 |
| `StateBlock`、`SkeletonList` | 空資料、錯誤、載入 |
| `AppToast`（`stores/toast.ts`） | 操作回饋與復原 |
| `RouteBadge`、`StationTimeline` | 路線標籤、站序時間軸 |
| `StatusBadge`、`DataFreshness` | 到站狀態、資料新鮮度 |
| `LeafletMap` | 地圖與標記 |

## 規範

- 可點區域至少 44×44 CSS px；可操作項目一律用 `<button>` 或連結。
- 功能圖示用 SVG，不用 Emoji。
- 狀態不能只靠顏色，需有文字或數字。
