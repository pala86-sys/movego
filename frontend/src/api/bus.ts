import { apiGet, apiGetWithMeta } from "@/api/client";
import type { BusRoute, BusRouteSummary } from "@/types";

export function searchBusRoutes(keyword: string, signal?: AbortSignal): Promise<BusRouteSummary[]> {
  return apiGet<BusRouteSummary[]>(`/bus/search?keyword=${encodeURIComponent(keyword)}`, {
    signal
  });
}

export function fetchBusRoute(routeId: string) {
  return apiGetWithMeta<BusRoute>(`/bus/${encodeURIComponent(routeId)}`);
}
