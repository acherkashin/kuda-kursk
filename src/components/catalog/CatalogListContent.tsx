import { isNewEvent } from "../../domain/events";
import { EventFormatTags } from "../ui/EventFormatTags";
import { NewEventBadge } from "../ui/NewEventBadge";
import { ChevronRightIcon } from "lucide-react";
import type { MouseEvent, ReactNode, Ref } from "react";
import { catalogListEventTags, catalogListSubtitle, type catalogListEntries } from "../../domain/catalogList";
import { getPlaceId, getPlaceName, type PlaceFeature } from "../../domain/places";
import { ButtonLink } from "../ui/ButtonLink";

export type CatalogListContentProps = {
  title: string;
  today?: string;
  entries: ReturnType<typeof catalogListEntries>;
  state: "loading" | "ready" | "error";
  summary?: ReactNode;
  emptyCategoryHref?: string | undefined;
  emptyCategoryLabel?: string;
  detailsOpen: boolean;
  onSelect?: (event: MouseEvent<HTMLAnchorElement>, place: PlaceFeature) => void;
  getImageSrc: (path: string) => string;
  getHref: (place: PlaceFeature) => string;
  scrollContainer?: Ref<HTMLElement>;
  headingId?: string;
};

export function CatalogListContent({ title, today, entries, state, summary, emptyCategoryHref, emptyCategoryLabel = "Все места", detailsOpen, onSelect, getImageSrc, getHref, scrollContainer, headingId = "catalog-heading" }: CatalogListContentProps) {
  return (
    <section ref={scrollContainer} aria-labelledby={headingId} aria-busy={state === "loading"} inert={detailsOpen} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="mx-auto w-full max-w-[932px] px-4 pt-1 pb-3 sm:pt-2">
        <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1">
          <h1 id={headingId} className="text-2xl leading-tight font-bold tracking-tight text-[var(--color-text)] sm:text-3xl">{title}</h1>
          {state === "ready" && summary ? (
            <div aria-live="polite" className={entries.length ? "max-w-36 text-right sm:max-w-none" : "col-span-full"}>
              {summary}
            </div>
          ) : null}
        </div>
        {state === "loading" ? <p role="status" className="text-sm text-[var(--color-text-secondary)]">Загрузка…</p> : null}
        {state === "ready" ? (
          <>
            {entries.length ? (
              <ul className="divide-y divide-[var(--color-line)] overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]">
                {entries.map(({ place, dateLabel }) => {
                  const name = getPlaceName(place);
                  const isNew = isNewEvent(place.properties.event?.addedDate, today);
                  const { image, mapThumbnail } = place.properties.balloonContent;
                  const subtitle = catalogListSubtitle(place, dateLabel);
                  const tags = catalogListEventTags(place);
                  const rowId = `${headingId}-${encodeURIComponent(getPlaceId(place))}`;
                  const subtitleId = subtitle ? `${rowId}-subtitle` : undefined;
                  const formatId = `${rowId}-format`;
                  return (
                    <li key={getPlaceId(place)}>
                      <a
                        className="flex min-h-16 items-center gap-3 px-3 py-2 text-[var(--color-text)] no-underline transition-colors hover:bg-[var(--color-surface-lower)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-accent)] sm:gap-4 sm:px-4"
                        href={getHref(place)}
                        aria-label={isNew ? `${name}, новое событие` : name}
                        aria-describedby={[subtitleId, tags.length ? formatId : undefined].filter(Boolean).join(" ") || undefined}
                        onClick={onSelect ? (event) => onSelect(event, place) : undefined}
                      >
                        {mapThumbnail || image ? <img src={getImageSrc(mapThumbnail || image)} alt="" width={56} height={56} loading="lazy" decoding="async" className="size-12 flex-none rounded-lg object-cover sm:size-14" /> : null}
                        <span className="min-w-0 flex-1">
                          <span className="block leading-snug font-semibold">{name}</span>
                          {tags.length ? <EventFormatTags id={formatId} tags={tags} /> : null}
                          {subtitle || isNew ? <span id={subtitleId} className="mt-0.5 block text-sm text-[var(--color-muted)]">{isNew ? <><NewEventBadge />{" "}</> : null}{subtitle}</span> : null}
                        </span>
                        <ChevronRightIcon size={18} aria-hidden="true" className="flex-none text-[var(--color-muted)]" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {emptyCategoryHref ? (
              <ButtonLink href={emptyCategoryHref}>{emptyCategoryLabel}</ButtonLink>
            ) : null}
          </>
        ) : null}
      </div>
    </section>
  );
}
