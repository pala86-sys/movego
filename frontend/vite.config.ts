import { readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";

import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
    // 台灣時區的建置日期
    __BUILD_DATE__: JSON.stringify(new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10))
  },
  plugins: [
    vue(),
    VitePWA({
      // 有新版本時先提示，使用者按下才重新載入，避免打斷操作
      registerType: "prompt",
      devOptions: { enabled: true },
      includeAssets: ["icons/icon-192.png", "icons/icon-512.png", "favicon.ico"],
      manifest: {
        name: "MoveGo 智慧交通生活助手",
        short_name: "MoveGo",
        description: "想去哪，就出發。大台北捷運、公車、台鐵、高鐵查詢",
        theme_color: "#0070bd",
        background_color: "#ffffff",
        display: "standalone",
        start_url: "/",
        scope: "/",
        lang: "zh-TW",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable"
          }
        ]
      },
      workbox: {
        cleanupOutdatedCaches: true,
        navigateFallback: "/index.html",
        // API 請求不可被 SPA fallback 吃掉
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            // 只快取靜態性質的 API（捷運路網、路線搜尋）供離線使用。
            // 到站、車位等即時資料一律走網路，避免舊倒數被當成即時資訊。
            urlPattern: ({ url }) =>
              url.pathname === "/api/metro/lines" ||
              url.pathname === "/api/metro/route" ||
              url.pathname === "/api/metro/stations/search" ||
              url.pathname === "/api/bus/search" ||
              url.pathname === "/api/stop/search",
            handler: "NetworkFirst",
            options: {
              cacheName: "movego-static-api-v2",
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 7 }
            }
          },
          {
            urlPattern: /^https:\/\/[abc]\.tile\.openstreetmap\.org\/.*/,
            handler: "CacheFirst",
            options: {
              cacheName: "map-tiles-cache",
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 14 }
            }
          }
        ]
      }
    })
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url))
    }
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8787", // wrangler dev 預設埠（改用舊 FastAPI 後端時改回 8000）
        changeOrigin: true
      }
    }
  }
});
