import { apiGetWithMeta } from "@/api/client";
import type { ParkingLot } from "@/types";

export function fetchNearbyParkingLots(lat: number, lng: number) {
  return apiGetWithMeta<ParkingLot[]>(`/parking/nearby?lat=${lat}&lng=${lng}`);
}
