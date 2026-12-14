import { apiGet, apiGetWithMeta } from "@/api/client";
import type { NearbyStop, StopSearchResult } from "@/types";

export function searchStops(keyword: string, signal?: AbortSignal): Promise<StopSearchResult[]> {
  return apiGet<StopSearchResult[]>(`/stop/search?keyword=${encodeURIComponent(keyword)}`, {
    signal
  });
}

export function fetchNearbyStops(lat?: number, lng?: number) {
  const query = lat != null && lng != null ? `?lat=${lat}&lng=${lng}` : "";
  return apiGetWithMeta<NearbyStop[]>(`/stop/nearby${query}`);
}

export function fetchStopArrivals(name: string) {
  return apiGetWithMeta<StopSearchResult>(`/stop/arrivals?name=${encodeURIComponent(name)}`);
}
