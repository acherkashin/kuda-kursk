import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { addCartoBasemapApiKey } from "../config/cartoBasemap";
import { mapConfig } from "../domain/mapConfig";

export function mountVenueMap(container: HTMLElement) {
  const longitude = Number(container.dataset.longitude);
  const latitude = Number(container.dataset.latitude);
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return;

  container.hidden = false;
  let map: maplibregl.Map;
  try {
    map = new maplibregl.Map({
      container,
      style: mapConfig.styleUrl,
      center: [longitude, latitude],
      zoom: 15,
      interactive: false,
      attributionControl: false,
      locale: { "Map.Title": "Карта площадки" },
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      transformRequest: addCartoBasemapApiKey
    });
  } catch {
    container.hidden = true;
    return;
  }

  map.addControl(new maplibregl.AttributionControl({ compact: false }));
  const marker = new maplibregl.Marker({ color: "var(--color-accent)", scale: 0.9 })
    .setLngLat([longitude, latitude])
    .addTo(map);
  marker.getElement().setAttribute("aria-hidden", "true");

  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    marker.remove();
    map.remove();
    container.hidden = true;
  };
  map.once("error", remove);
  return remove;
}
