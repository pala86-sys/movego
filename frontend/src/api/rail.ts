import { apiGet, apiGetWithMeta } from "@/api/client";
import type {
  Alert,
  AlertType,
  BoardEntry,
  RailStation,
  RailStop,
  RailSystem,
  RailTrip
} from "@/utils/rail";

const stationCache = new Map<RailSystem, Promise<RailStation[]>>();

/** 車站清單幾乎不變，整個工作階段只取一次；失敗時下次重試。 */
export function fetchRailStations(system: RailSystem): Promise<RailStation[]> {
  let pending = stationCache.get(system);
  if (!pending) {
    pending = apiGet<RailStation[]>(`/rail/${system}/stations`);
    pending.catch(() => stationCache.delete(system));
    stationCache.set(system, pending);
  }
  return pending;
}

export function fetchRailTimetable(system: RailSystem, from: string, to: string, date: string) {
  const query = new URLSearchParams({ from, to, date });
  return apiGetWithMeta<{ date: string; trains: RailTrip[]; delay_available: boolean }>(
    `/rail/${system}/timetable?${query}`
  );
}

export function fetchRailTrain(system: RailSystem, no: string, date: string) {
  const query = new URLSearchParams({ no, date });
  return apiGet<{ train_no: string; stops: RailStop[] }>(`/rail/${system}/train?${query}`);
}

export function fetchTraBoard(station: string) {
  return apiGetWithMeta<BoardEntry[]>(`/rail/tra/board?station=${encodeURIComponent(station)}`);
}

export function fetchAlerts(types: AlertType[] = []) {
  const query = types.length ? `?types=${types.join(",")}` : "";
  return apiGetWithMeta<{ alerts: Alert[]; unavailable: string[] }>(`/alerts${query}`);
}
