/** 全站共用的定位狀態：只在使用者按下按鈕時取得一次，不持續追蹤，也不寫入儲存空間。 */
import { defineStore } from "pinia";

export interface Coords {
  lat: number;
  lng: number;
}

export type LocateStatus = "idle" | "loading" | "granted" | "denied" | "timeout" | "unsupported";

/** 無法或不想定位時的手動選擇地區 */
export const AREAS: { label: string; lat: number; lng: number }[] = [
  { label: "台北車站", lat: 25.0478, lng: 121.517 },
  { label: "市政府・信義", lat: 25.041, lng: 121.5657 },
  { label: "西門町", lat: 25.0421, lng: 121.5079 },
  { label: "南港", lat: 25.052, lng: 121.6069 },
  { label: "士林", lat: 25.0935, lng: 121.5262 },
  { label: "板橋車站", lat: 25.0143, lng: 121.4637 },
  { label: "三重", lat: 25.0556, lng: 121.4846 },
  { label: "新店", lat: 24.9579, lng: 121.5376 },
  { label: "淡水", lat: 25.1678, lng: 121.4456 }
];

export const useLocationStore = defineStore("location", {
  state: () => ({
    coords: null as Coords | null,
    /** 手動選擇或「搜尋此區域」時的名稱；GPS 定位為 null */
    areaLabel: null as string | null,
    accuracy: null as number | null,
    status: "idle" as LocateStatus
  }),
  actions: {
    /** 取得目前位置；失敗時保留上一次有效位置。 */
    locate(): Promise<boolean> {
      if (!("geolocation" in navigator)) {
        this.status = "unsupported";
        return Promise.resolve(false);
      }
      this.status = "loading";
      return new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => {
            this.coords = { lat: coords.latitude, lng: coords.longitude };
            this.accuracy = coords.accuracy;
            this.areaLabel = null;
            this.status = "granted";
            resolve(true);
          },
          (error) => {
            this.status = error.code === error.TIMEOUT ? "timeout" : "denied";
            resolve(false);
          },
          { timeout: 8000, maximumAge: 30_000 }
        );
      });
    },
    setArea(coords: Coords, label: string) {
      this.coords = { lat: coords.lat, lng: coords.lng };
      this.accuracy = null;
      this.areaLabel = label;
      this.status = "idle";
    }
  }
});
