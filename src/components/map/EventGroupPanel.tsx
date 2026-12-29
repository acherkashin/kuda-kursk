import { isNewEvent } from "../../domain/events";
import { NewEventBadge } from "../ui/NewEventBadge";
import { XIcon } from "lucide-react";
import { sessionLabel, upcomingSessions } from "../../domain/eventMarkers";
import { getPlaceName, type PlaceFeature } from "../../domain/places";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";

type Props = { today?: string; places: PlaceFeature[]; onClose: () => void; onSelect: (place: PlaceFeature) => void };

export function EventGroupPanel({ today, places, onClose, onSelect }: Props) {
  const firstPlace = places[0];
  return (
    <aside aria-label="Мероприятия на площадке" className="fixed top-4 right-4 bottom-4 z-4 w-[min(410px,calc(100vw-32px))] overflow-y-auto rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-panel)] max-[700px]:top-auto max-[700px]:right-3 max-[700px]:bottom-[max(12px,env(safe-area-inset-bottom))] max-[700px]:left-3 max-[700px]:max-h-[60dvh] max-[700px]:w-auto">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--color-text)]">{firstPlace?.properties.event?.venue ?? "Мероприятия на площадке"}</h2>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{firstPlace?.properties.balloonContent.address}</p>
        </div>
        <IconButton aria-label="Закрыть список мероприятий" onClick={onClose} type="button"><XIcon aria-hidden="true" size={20} /></IconButton>
      </div>
      <ul className="mt-4 space-y-3">
        {places.map((place) => {
          const { mapThumbnail, image, description } = place.properties.balloonContent;
          const thumbnail = mapThumbnail || image;
          const name = getPlaceName(place);
          const excerpt = description.trim();
          return (
            <li key={place.id} className="flex items-start gap-3 rounded-xl border border-[var(--color-line)] p-3">
              {thumbnail ? (
                <img
                  src={thumbnail}
                  alt=""
                  width={64}
                  height={64}
                  loading="lazy"
                  decoding="async"
                  className="size-16 shrink-0 rounded-lg object-cover"
                />
              ) : null}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[var(--color-accent-strong)]">{upcomingSessions(place).map((session) => sessionLabel(session)).join(", ")}</p>
                <p className="mt-1 text-sm font-semibold text-[var(--color-text)]">{name} {isNewEvent(place.properties.event?.addedDate, today) ? <NewEventBadge /> : null}</p>
                {excerpt ? (
                  <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-[var(--color-text-secondary)]">{excerpt}</p>
                ) : null}
                <Button className="mt-2" size="sm" aria-label={`Подробнее: ${name}`} onClick={() => onSelect(place)} type="button">Подробнее</Button>
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
