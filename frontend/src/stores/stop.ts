/** 站牌搜尋與附近站牌的狀態管理。 */
import { defineStore } from "pinia";

import { fetchNearbyStops, fetchStopArrivals, searchStops } from "@/api/stop";
import { ApiError, RequestAbortedError } from "@/api/client";
import type { NearbyStop, StopSearchResult } from "@/types";
import type { DataMeta } from "@/utils/freshness";

// 只保留最後一次站牌搜尋：新輸入進來就取消還沒回來的舊請求
let searchAbort: AbortController | null = null;
let arrivalsSeq = 0;

// 附近站牌背後會同時打台北市/新北市公車與捷運共 4 支 TDX 請求，
// TDX 免費方案每分鐘只有 5 次額度，所以無論從哪裡觸發（首頁、附近頁、定位按鈕），
// 60 秒內最多只實際打一次，避免短時間內重複觸發把額度用光。
const NEARBY_MIN_INTERVAL_MS = 60000;

interface StopState {
  searchResults: StopSearchResult[];
  nearbyStops: NearbyStop[];
  loading: boolean;
  error: string | null;
  lastNearbyFetchAt: number | null;
  nearbyMeta: DataMeta | null;
  arrivals: StopSearchResult | null;
  arrivalsMeta: DataMeta | null;
  arrivalsLoading: boolean;
  arrivalsError: string | null;
}

export const useStopStore = defineStore("stop", {
  state: (): StopState => ({
    searchResults: [],
    nearbyStops: [],
    loading: false,
    error: null,
    lastNearbyFetchAt: null,
    nearbyMeta: null,
    arrivals: null,
    arrivalsMeta: null,
    arrivalsLoading: false,
    arrivalsError: null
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
      this.loading = true;
      this.error = null;
      try {
        this.searchResults = await searchStops(keyword, controller.signal);
      } catch (err) {
        if (err instanceof RequestAbortedError) return;
        this.error = err instanceof ApiError ? err.message : "目前無法取得即時資料";
      } finally {
        if (searchAbort === controller) this.loading = false;
      }
    },
    async loadArrivals(name: string) {
      if (this.arrivals?.stop_name !== name) {
        this.arrivals = null;
        this.arrivalsMeta = null;
      }
      this.arrivalsLoading = this.arrivals === null;
      this.arrivalsError = null;
      const seq = ++arrivalsSeq;
      try {
        const { data, meta } = await fetchStopArrivals(name);
        if (seq !== arrivalsSeq) return;
        this.arrivals = data;
        this.arrivalsMeta = meta;
      } catch (err) {
        if (seq !== arrivalsSeq || this.arrivals) return;
        this.arrivalsError = err instanceof ApiError ? err.message : "目前無法取得即時資料";
      } finally {
        if (seq === arrivalsSeq) this.arrivalsLoading = false;
      }
    },
    async loadNearby(lat?: number, lng?: number) {
      const now = Date.now();
      if (
        this.lastNearbyFetchAt !== null &&
        now - this.lastNearbyFetchAt < NEARBY_MIN_INTERVAL_MS
      ) {
        return; // 60 秒節流：沿用現有資料，不重打 API
      }
      this.lastNearbyFetchAt = now;

      this.loading = true;
      this.error = null;
      try {
        const { data, meta } = await fetchNearbyStops(lat, lng);
        this.nearbyStops = data;
        this.nearbyMeta = meta;
      } catch (err) {
        this.error = err instanceof ApiError ? err.message : "目前無法取得即時資料";
      } finally {
        this.loading = false;
      }
    }
  }
});
