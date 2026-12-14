/** 附近 YouBike 站點的狀態管理。 */
import { defineStore } from "pinia";

import { fetchNearbyBikeStations } from "@/api/bike";
import { ApiError } from "@/api/client";
import type { BikeStation } from "@/types";
import type { DataMeta } from "@/utils/freshness";
import { placeKey, shouldSkip, type LastQuery } from "@/utils/nearby";

interface BikeState {
  stations: BikeStation[];
  loading: boolean;
  error: string | null;
  lastQuery: LastQuery | null;
  meta: DataMeta | null;
}

export const useBikeStore = defineStore("bike", {
  state: (): BikeState => ({
    stations: [],
    loading: false,
    error: null,
    lastQuery: null,
    meta: null
  }),
  actions: {
    async loadNearby(lat: number, lng: number) {
      const key = placeKey(lat, lng);
      if (shouldSkip(this.lastQuery, key)) return false;
      this.lastQuery = { key, at: Date.now() };

      this.loading = true;
      this.error = null;
      try {
        const { data, meta } = await fetchNearbyBikeStations(lat, lng);
        // 期間已換地點：舊結果丟棄
        if (this.lastQuery?.key !== key) return true;
        this.stations = data;
        this.meta = meta;
      } catch (err) {
        if (this.lastQuery?.key !== key) return true;
        // 失敗後只保留短暫間隔，讓使用者可以重試
        this.lastQuery = { key, at: Date.now() - 50_000 };
        this.error = err instanceof ApiError ? err.message : "目前無法取得即時資料";
        this.stations = [];
        this.meta = null;
      } finally {
        if (this.lastQuery?.key === key) this.loading = false;
      }
      return true;
    }
  }
});
