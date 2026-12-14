import { apiGetWithMeta } from "@/api/client";
import type { BikeStation } from "@/types";

export function fetchNearbyBikeStations(lat: number, lng: number) {
  return apiGetWithMeta<BikeStation[]>(`/bike/nearby?lat=${lat}&lng=${lng}`);
}
