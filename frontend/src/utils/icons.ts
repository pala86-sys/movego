/** 自繪線條圖示（24×24）。地圖標記與 AppIcon 共用。 */
export const ICON_PATHS = {
  train:
    "M6 3h12a2 2 0 012 2v10a2 2 0 01-2 2H6a2 2 0 01-2-2V5a2 2 0 012-2zM4 9h16M12 3v6M8 13h.01M16 13h.01M7 21l2-4M17 21l-2-4M6 21h12",
  home: "M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10",
  metro:
    "M7 3h10a3 3 0 013 3v8a3 3 0 01-3 3H7a3 3 0 01-3-3V6a3 3 0 013-3zM4 10h16M8.5 13.5h.01M15.5 13.5h.01M8 17l-2 4M16 17l2 4",
  bus: "M5 4h14a1 1 0 011 1v12H4V5a1 1 0 011-1zM4 11h16M12 4v7M7 14h.01M17 14h.01M7 17v3M17 17v3",
  nearby:
    "M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z",
  settings:
    "M4 7h10M18 7h2M4 17h4M12 17h8M16 9.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM10 19.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4",
  bike: "M6 20a4 4 0 100-8 4 4 0 000 8zM18 20a4 4 0 100-8 4 4 0 000 8zM6 16l4-7h6l2 7M10 9l3 7H6M14 6h3",
  parking:
    "M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2zM9 17V7h4a3 3 0 010 6H9",
  route:
    "M6 19a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM18 10a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM8.5 16.5H15a3 3 0 000-6H9a3 3 0 010-6h6.5",
  map: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14",
  swap: "M7 4v16M7 4L3 8M7 4l4 4M17 20V4M17 20l-4-4M17 20l4-4",
  sun: "M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19",
  moon: "M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z",
  back: "M15 5l-7 7 7 7",
  forward: "M9 5l7 7-7 7",
  close: "M6 6l12 12M18 6L6 18",
  refresh: "M20 11a8 8 0 00-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0014.5 4.5L20 16M20 20v-4h-4",
  locate: "M12 18a6 6 0 100-12 6 6 0 000 12zM12 2v4M12 18v4M2 12h4M18 12h4",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  navigate: "M12 3l7 18-7-4-7 4z",
  plus: "M12 5v14M5 12h14",
  clock: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 3",
  alert: "M12 4l9 16H3zM12 10v4M12 17h.01",
  inbox: "M4 13l2-8h12l2 8v6H4zM4 13h5l1 3h4l1-3h5",
  bell: "M6 17V11a6 6 0 0112 0v6l2 2H4zM10 21h4",
  briefcase: "M3 8h18v12H3zM9 8V5h6v3M3 13h18",
  school: "M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5M22 9v6",
  heart: "M12 20S3 15 3 9a4.5 4.5 0 019-1 4.5 4.5 0 019 1c0 6-9 11-9 11z",
  run: "M14 6a2 2 0 100-4 2 2 0 000 4zM7 11l4-3 3 2-2 5 4 3 1 4M12 15l-3 3H4M14 10l3 3h3",
  up: "M5 15l7-7 7 7",
  down: "M5 9l7 7 7-7",
  grip: "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01",
  edit: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  download: "M12 3v12M7 10l5 5 5-5M4 21h16",
  upload: "M12 15V3M7 8l5-5 5 5M4 21h16"
} as const;

export type IconName = keyof typeof ICON_PATHS;

/** 給 Leaflet divIcon 用的 SVG 字串（只含本檔常數，沒有外部輸入）。 */
export function iconSvg(name: IconName, size = 16): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON_PATHS[name]}"/></svg>`;
}
