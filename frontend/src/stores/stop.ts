/** 站牌搜尋與附近站牌的狀態管理。 */
import { defineStore } from "pinia";

import { fetchNearbyStops, fetchStopArrivals, searchStops } from "@/api/stop";
import { ApiError, RequestAbortedError } from "@/api/client";
import type { NearbyStop, StopSearchResult } from "@/types";
import type { DataMeta } from "@/utils/freshness";
import { placeKey, shouldSkip, type LastQuery } from "@/utils/nearby";

// 只保留最後一次站牌搜尋：新輸入進來就取消還沒回來的舊請求
let searchAbort: AbortController | null = null;
let arrivalsSeq = 0;

interface StopState {
  searchResults: StopSearchResult[];
  nearbyStops: NearbyStop[];
  loading: boolean;
  error: string | null;
  lastQuery: LastQuery | null;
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
    lastQuery: null,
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
      const key = placeKey(lat, lng);
      if (shouldSkip(this.lastQuery, key)) return false;
      this.lastQuery = { key, at: Date.now() };

      this.loading = true;
      this.error = null;
      try {
        const { data, meta } = await fetchNearbyStops(lat, lng);
        // 期間已換地點：舊結果丟棄
        if (this.lastQuery?.key !== key) return true;
        this.nearbyStops = data;
        this.nearbyMeta = meta;
      } catch (err) {
        if (this.lastQuery?.key !== key) return true;
        // 失敗後只保留短暫間隔，讓使用者可以重試
        this.lastQuery = { key, at: Date.now() - 50_000 };
        this.error = err instanceof ApiError ? err.message : "目前無法取得即時資料";
        // 換地點後失敗時，不留前一個地點的清單
        this.nearbyStops = [];
        this.nearbyMeta = null;
      } finally {
        if (this.lastQuery?.key === key) this.loading = false;
      }
      return true;
    }
  }
});
