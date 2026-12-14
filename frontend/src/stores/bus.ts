/** 公車頁籤的狀態管理。 */
import { defineStore } from "pinia";

import { fetchBusRoute, searchBusRoutes } from "@/api/bus";
import { ApiError, RequestAbortedError } from "@/api/client";
import type { BusRoute, BusRouteSummary } from "@/types";
import type { DataMeta } from "@/utils/freshness";

// 只保留最後一次搜尋：新輸入進來就取消還沒回來的舊請求
let searchAbort: AbortController | null = null;
// 切換路線後，較慢的舊回應直接丟棄
let routeSeq = 0;

interface BusState {
  searchResults: BusRouteSummary[];
  searching: boolean;
  searchError: string | null;
  currentRoute: BusRoute | null;
  routeMeta: DataMeta | null;
  loading: boolean;
  error: string | null;
}

export const useBusStore = defineStore("bus", {
  state: (): BusState => ({
    searchResults: [],
    searching: false,
    searchError: null,
    currentRoute: null,
    routeMeta: null,
    loading: false,
    error: null
  }),
  actions: {
    async search(keyword: string) {
      if (!keyword.trim()) {
        this.searchResults = [];
        return;
      }
      searchAbort?.abort();
      const controller = new AbortController();
      searchAbort = controller;
      this.searching = true;
      this.searchError = null;
      try {
        this.searchResults = await searchBusRoutes(keyword, controller.signal);
      } catch (err) {
        if (err instanceof RequestAbortedError) return;
        this.searchError = err instanceof ApiError ? err.message : "目前無法取得即時資料";
      } finally {
        // 只有「最新那次」搜尋能收掉 loading；被取代的舊請求不要動它
        if (searchAbort === controller) this.searching = false;
      }
    },
    async loadRoute(routeId: string) {
      const seq = ++routeSeq;
      this.loading = true;
      this.error = null;
      this.currentRoute = null;
      this.routeMeta = null;
      try {
        const { data, meta } = await fetchBusRoute(routeId);
        if (seq !== routeSeq) return;
        this.currentRoute = data;
        this.routeMeta = meta;
      } catch (err) {
        if (seq !== routeSeq) return;
        this.error = err instanceof ApiError ? err.message : "目前無法取得即時資料";
      } finally {
        if (seq === routeSeq) this.loading = false;
      }
    },
    /** 更新到站資訊但不清空畫面；失敗時保留舊資料，由資料狀態標示過期。 */
    async refreshRoute() {
      const id = this.currentRoute?.id;
      if (!id) return;
      const seq = routeSeq;
      try {
        const { data, meta } = await fetchBusRoute(id);
        if (seq !== routeSeq) return;
        this.currentRoute = data;
        this.routeMeta = meta;
      } catch {
        // 保留舊資料
      }
    },
    clearRoute() {
      routeSeq++;
      this.currentRoute = null;
      this.routeMeta = null;
      this.loading = false;
      this.error = null;
    }
  }
});
