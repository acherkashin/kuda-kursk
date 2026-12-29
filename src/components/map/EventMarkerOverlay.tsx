import { useLayoutEffect, useRef } from "react";
import { EventMarkerButton } from "../ui/EventMarkerButton";
import { createPortal } from "react-dom";
import type { Map as LibreMap } from "maplibre-gl";
import { getPlaceName, type PlaceFeature } from "../../domain/places";
import { resolvePublicPath } from "../../services/publicPath";
import { createMarkerLayout, type MarkerLayout } from "./markerLayout";

type Props = {
  map: LibreMap;
  places: PlaceFeature[];
  activePlace: PlaceFeature | null;
  onPlaceSelect: ((place: PlaceFeature, source: "map") => void) | undefined;
};

export function EventMarkerOverlay({ map, places, activePlace, onPlaceSelect }: Props) {
  const layerRef = useRef<HTMLDivElement>(null);
  const previousLayout = useRef(new Map<string, MarkerLayout>());
  const dragged = useRef(false);

  useLayoutEffect(() => {
    const layer = layerRef.current;
    const origin = places[0]?.geometry.coordinates;
    if (!layer || !origin) return;
    const anchors = Array.from(layer.children) as HTMLDivElement[];
    let zoom = NaN;
    let bearing = NaN;
    let pitch = NaN;
    let layoutDirty = true;

    const followCamera = () => {
      // Kursk uses a flat Mercator map. At constant zoom and bearing, panning
      // translates every point by the same amount, even between whole pixels.
      const wrap = 360 * Math.round((map.getCenter().lng - origin[0]) / 360);
      const base = map.project([origin[0] + wrap, origin[1]]);
      layer.style.transform = `translate3d(${base.x}px,${base.y}px,0)`;
      if (zoom === map.getZoom() && bearing === map.getBearing() && pitch === 0 && map.getPitch() === 0) return;

      zoom = map.getZoom();
      bearing = map.getBearing();
      pitch = map.getPitch();
      layoutDirty = true;
      places.forEach(({ geometry }, index) => {
        const [lng, lat] = geometry.coordinates;
        const point = map.project([lng + wrap, lat]);
        anchors[index]!.style.transform = `translate(${point.x - base.x}px,${point.y - base.y}px)`;
      });
    };

    const settle = () => {
      if (!layoutDirty || map.isMoving()) return;
      const layout = createMarkerLayout(places.map(place => ({
        id: place.id,
        isActive: place.id === activePlace?.id,
        point: map.project(place.geometry.coordinates)
      })), {
        anchorStrength: 0.04, iterations: 40, maxOverlapRatio: 0,
        maxOffset: window.matchMedia("(max-width: 700px)").matches ? 136 : 204,
        previousLayout: previousLayout.current
      });
      places.forEach((place, index) => {
        const { markerOffset: [x, y], sortKey } = layout.get(String(place.id))!;
        const anchor = anchors[index]!;
        anchor.style.zIndex = String(sortKey);
        anchor.style.setProperty("--marker-offset", `${x}px ${y}px`);
      });
      previousLayout.current = layout;
      layoutDirty = false;
    };
    const resize = () => { layoutDirty = true; followCamera(); settle(); };
    const markDrag = () => { dragged.current = true; };
    followCamera();
    settle();
    map.on("move", followCamera);
    map.on("moveend", settle);
    map.on("movestart", markDrag);
    map.on("resize", resize);
    return () => {
      map.off("move", followCamera);
      map.off("moveend", settle);
      map.off("movestart", markDrag);
      map.off("resize", resize);
    };
  }, [map, places, activePlace]);

  return createPortal(
    <div ref={layerRef} className="pointer-events-none absolute top-0 left-0" aria-label="Мероприятия на карте">
      {places.map(place => {
        const name = getPlaceName(place);
        const date = String(place.properties.eventMarkerLabel ?? "");
        const count = place.properties.eventGroupCount;
        const title = typeof count === "number" && count > 1
          ? `Мероприятия на площадке «${place.properties.event?.venue || place.properties.balloonContent.address}», ${count} событий`
          : name;
        const thumbnail = place.properties.balloonContent.mapThumbnail;
        return (
          <div key={place.id} className="absolute top-0 left-0 hover:z-[9999]! focus-within:z-[9999]!">
            <EventMarkerButton
              id={place.id}
              name={name}
              label={[title, date, place.properties.eventMarkerNew === true ? "Есть новые события" : ""].filter(Boolean).join(", ")}
              isNew={place.properties.eventMarkerNew === true}
              date={date}
              thumbnail={resolvePublicPath(thumbnail)}
              selected={place.id === activePlace?.id}
              onPointerDown={() => { dragged.current = false; }}
              onClick={event => {
                if (!dragged.current || event.detail === 0) onPlaceSelect?.(place, "map");
              }}
            />
          </div>
        );
      })}
    </div>, map.getCanvasContainer()
  );
}
