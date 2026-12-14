import { apiGet, apiGetWithMeta } from "@/api/client";
import type {
  MetroLine,
  MetroLiveboardEntry,
  MetroRoutePlan,
  MetroStationSearchItem
} from "@/types";

export function fetchMetroLines(): Promise<MetroLine[]> {
  return apiGet<MetroLine[]>("/metro/lines");
}

export function searchMetroStations(
  keyword: string,
  signal?: AbortSignal
): Promise<MetroStationSearchItem[]> {
  return apiGet<MetroStationSearchItem[]>(
    `/metro/stations/search?keyword=${encodeURIComponent(keyword)}`,
    { signal }
  );
}

export function planMetroRoute(from: string, to: string): Promise<MetroRoutePlan> {
  return apiGet<MetroRoutePlan>(
    `/metro/route?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
  );
}

export function fetchMetroLiveboard(station: string) {
  return apiGetWithMeta<MetroLiveboardEntry[]>(
    `/metro/liveboard?station=${encodeURIComponent(station)}`
  );
}

export interface FirstLastTrain {
  line_id: string;
  destination: string;
  days: string;
  first: string;
  last: string;
}

export function fetchFirstLastTrains(station: string): Promise<FirstLastTrain[]> {
  return apiGet<FirstLastTrain[]>(`/metro/first-last?station=${encodeURIComponent(station)}`);
}
