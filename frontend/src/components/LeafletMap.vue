<script setup lang="ts">
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { onMounted, onUnmounted, ref, watch } from "vue";

import { iconSvg, type IconName } from "@/utils/icons";

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  label: string;
  kind: "metro" | "bus" | "parking" | "bike";
}

const props = defineProps<{
  markers: MapMarker[];
  center: { lat: number; lng: number };
  selectedId: string | null;
  /** 有值時顯示使用者位置 */
  userLocation: { lat: number; lng: number } | null;
}>();

const emit = defineEmits<{
  select: [id: string];
  searchArea: [center: { lat: number; lng: number }];
}>();

const ICONS: Record<MapMarker["kind"], IconName> = {
  metro: "metro",
  bus: "bus",
  parking: "parking",
  bike: "bike"
};
const MOVED_METERS = 250;

const mapEl = ref<HTMLDivElement | null>(null);
const moved = ref(false);
let map: L.Map | null = null;
let layer: L.LayerGroup | null = null;
let userMarker: L.CircleMarker | null = null;
let resizer: ResizeObserver | null = null;
const byId = new Map<string, L.Marker>();

function renderMarkers() {
  if (!layer) return;
  layer.clearLayers();
  byId.clear();
  for (const item of props.markers) {
    const marker = L.marker([item.lat, item.lng], {
      icon: L.divIcon({
        className: `map-pin ${item.kind}`,
        html: iconSvg(ICONS[item.kind]),
        iconSize: [32, 32]
      }),
      title: item.label,
      alt: item.label
    });
    // 用 textContent 放站名，避免上游文字被當成 HTML
    const label = document.createElement("span");
    label.textContent = item.label;
    marker.bindPopup(label);
    marker.on("click", () => emit("select", item.id));
    layer.addLayer(marker);
    byId.set(item.id, marker);
  }
  focusSelected();
}

function focusSelected() {
  const marker = props.selectedId ? byId.get(props.selectedId) : undefined;
  if (!marker || !map) return;
  map.panTo(marker.getLatLng());
  marker.openPopup();
}

function renderUser() {
  userMarker?.remove();
  userMarker = null;
  if (!map || !props.userLocation) return;
  userMarker = L.circleMarker([props.userLocation.lat, props.userLocation.lng], {
    radius: 8,
    weight: 3,
    color: "#ffffff",
    fillColor: "#0070bd",
    fillOpacity: 1
  }).addTo(map);
}

function onSearchArea() {
  if (!map) return;
  const { lat, lng } = map.getCenter();
  moved.value = false;
  emit("searchArea", { lat, lng });
}

onMounted(() => {
  if (!mapEl.value) return;
  map = L.map(mapEl.value).setView([props.center.lat, props.center.lng], 16);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19
  }).addTo(map);
  layer = L.layerGroup().addTo(map);
  // 只有使用者拖曳才提示「搜尋此區域」，程式移動地圖不算
  map.on("dragend", () => {
    moved.value =
      map!.distance(map!.getCenter(), [props.center.lat, props.center.lng]) > MOVED_METERS;
  });
  resizer = new ResizeObserver(() => map?.invalidateSize());
  resizer.observe(mapEl.value);
  renderMarkers();
  renderUser();
});

watch(() => props.markers, renderMarkers);
watch(() => props.selectedId, focusSelected);
watch(() => props.userLocation, renderUser);
watch(
  () => [props.center.lat, props.center.lng],
  ([lat, lng]) => {
    moved.value = false;
    map?.setView([lat, lng]);
  }
);

onUnmounted(() => {
  resizer?.disconnect();
  map?.remove();
  map = null;
});
</script>

<template>
  <div class="map-root">
    <div ref="mapEl" class="leaflet-map" aria-label="附近站點地圖"></div>
    <button v-if="moved" type="button" class="btn btn-outline search-area" @click="onSearchArea">
      搜尋此區域
    </button>
  </div>
</template>

<style>
.map-root {
  position: relative;
  height: 100%;
  isolation: isolate;
}

.leaflet-map {
  width: 100%;
  height: 100%;
  border-radius: var(--radius-lg);
}

.search-area {
  position: absolute;
  top: 8px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1000;
  white-space: nowrap;
  box-shadow: var(--elevation-overlay);
}

.map-pin {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  border: 2px solid #ffffff;
  color: #ffffff;
  background: #0070bd;
}

.map-pin.bus {
  background: #15803d;
}

.map-pin.parking {
  background: #4f46e5;
}

.map-pin.bike {
  background: #b45309;
}
</style>
