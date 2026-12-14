import { createPinia } from "pinia";
import { createApp } from "vue";

import App from "@/App.vue";
import router from "@/router";
import { captureInstallPrompt } from "@/composables/useInstall";
import { initTheme } from "@/composables/useTheme";

import "@/assets/main.css";

const app = createApp(App);

app.use(createPinia());
app.use(router);

initTheme();
captureInstallPrompt();

// 舊版 Service Worker 曾快取即時到站資料，升級後清掉
globalThis.caches?.delete("movego-api-cache").catch(() => {});

app.mount("#app");
