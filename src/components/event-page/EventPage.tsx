import { ArrowLeftIcon, ArrowUpRightIcon, CalendarDaysIcon, MapPinIcon } from "lucide-react";
import { eventCategories, eventStartDateTime, formatEventDate, type EventDetails } from "../../domain/events";
import { EVENTS_MAP_SLUG, mainMap } from "../../domain/mapCatalog";
import type { Coordinates } from "../../domain/places";
import { buildRouteUrl } from "../../domain/routeLinks";
import { EventParticipationDetails } from "../place-details/EventParticipationDetails";
import { ButtonLink } from "../ui/ButtonLink";

type EventPageProps = {
  id: string;
  name: string;
  description: string;
  address: string;
  image: string;
  category?: string | undefined;
  details: EventDetails;
  coordinates: Coordinates;
  announcement: string;
  endDate: string;
  ended: boolean;
};

export function EventPage({
  id, name, description, address, image, category, details, coordinates, announcement, endDate, ended
}: EventPageProps) {
  const [longitude, latitude] = coordinates;
  const routeUrl = buildRouteUrl({ provider: "yandex", destination: { longitude, latitude } });
  const categoryLabel = eventCategories.find(({ slug }) => slug === category)?.label;
  const paragraphs = description.split(/\n\s*\n/);

  return (
    <>
      <header className="border-b border-[var(--color-line)] bg-[var(--color-surface)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-8">
          <a
            href="/maps/main/"
            className="flex min-h-11 items-center gap-2.5 rounded-lg text-sm font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
          >
            <img src={mainMap.logo} width="32" height="32" alt="" className="rounded-lg" />
            {mainMap.title}
          </a>
          <ButtonLink href={`/maps/${EVENTS_MAP_SLUG}/`} shape="pill">
            <ArrowLeftIcon aria-hidden="true" size={16} />
            К афише
          </ButtonLink>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-10 lg:py-12" data-event-id={id} data-event-end={endDate}>
        <article className="grid gap-7 sm:gap-9">
          <div className={`grid items-center gap-5 rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-rest)] sm:p-7 lg:p-8 ${image ? "md:grid-cols-2 lg:gap-10" : ""}`}>
            <div className="grid min-w-0 justify-items-start gap-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                {categoryLabel && <p className="text-sm font-semibold text-[var(--color-accent-strong)]">{categoryLabel}</p>}
                <p hidden={!ended} data-event-status="" className="rounded-full bg-[var(--color-surface-lower)] px-3 py-1 text-sm font-semibold text-[var(--color-text-secondary)]">
                  Мероприятие завершилось
                </p>
              </div>
              <h1 className="max-w-3xl text-[clamp(1.75rem,4vw,3.25rem)] leading-[1.08] font-bold tracking-[-0.04em] text-balance wrap-break-word">
                {name}
              </h1>
              <ul aria-label="Даты мероприятия по Москве" className="grid gap-2 text-sm font-semibold tabular-nums sm:text-base">
                {details.dates.map((date) => (
                  <li key={eventStartDateTime(date)} className="flex items-start gap-2.5">
                    <CalendarDaysIcon aria-hidden="true" size={18} className="mt-0.5 shrink-0 text-[var(--color-accent-strong)]" />
                    <span>
                      <time dateTime={eventStartDateTime(date)}>{formatEventDate(date.date)}{date.time ? ` · ${date.time}` : ""}</time>
                      {date.endDate && <> — <time dateTime={date.endDate}>{formatEventDate(date.endDate)}</time></>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            {image && (
              <img src={image} alt="" fetchPriority="high" className="aspect-[16/10] w-full rounded-2xl bg-[var(--color-surface-lower)] object-cover" />
            )}
          </div>

          <div className="grid min-w-0 gap-7 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-12">
            <section aria-labelledby="event-description-title" className="grid min-w-0 content-start justify-items-start gap-4 px-1 sm:px-2">
              <h2 id="event-description-title" className="text-xl font-bold tracking-tight sm:text-2xl">О мероприятии</h2>
              <div className="grid max-w-prose gap-3 text-base leading-relaxed wrap-break-word whitespace-pre-line text-[var(--color-text-secondary)]">
                {paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
              </div>
              <ButtonLink href={announcement} target="_blank" rel="noreferrer" data-event-announcement="" className="ym-disable-tracklink mt-1">
                Открыть анонс
                <ArrowUpRightIcon aria-hidden="true" size={16} />
              </ButtonLink>
            </section>

            <section
              aria-labelledby="event-location-title"
              className="grid min-w-0 self-start gap-4 overflow-hidden rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-rest)] sm:p-5"
              data-event-location=""
            >
              <div className="flex gap-3">
                <MapPinIcon aria-hidden="true" size={21} className="mt-0.5 shrink-0 text-[var(--color-accent-strong)]" />
                <div className="min-w-0">
                  <h2 id="event-location-title" className="text-lg font-bold tracking-tight">Место проведения</h2>
                  {details.venue && <p className="mt-1 font-semibold wrap-break-word">{details.venue}</p>}
                  <p className="mt-1 text-sm leading-relaxed wrap-break-word text-[var(--color-text-secondary)]">{address}</p>
                </div>
              </div>
              <div
                hidden
                data-event-map=""
                data-longitude={longitude}
                data-latitude={latitude}
                className="relative h-52 overflow-hidden rounded-xl bg-[var(--color-surface-lower)] sm:h-60 [&_.maplibregl-ctrl-bottom-right]:right-1! [&_.maplibregl-ctrl-bottom-right]:bottom-1! [&_.maplibregl-ctrl-attrib]:rounded-sm [&_.maplibregl-ctrl-attrib]:bg-[var(--color-surface)]! [&_.maplibregl-ctrl-attrib]:text-[11px] [&_.maplibregl-ctrl-attrib]:leading-6 [&_.maplibregl-ctrl-attrib_a]:underline!"
              />
              <ButtonLink href={routeUrl} target="_blank" rel="noreferrer" data-event-route="" className="ym-disable-tracklink justify-self-start">
                Построить маршрут
                <ArrowUpRightIcon aria-hidden="true" size={16} />
              </ButtonLink>
              <div data-event-has-price={String(details.price !== null)} hidden={details.price === null && (ended || details.booking === null)}>
                <EventParticipationDetails price={details.price} booking={ended ? null : details.booking} />
              </div>
            </section>
          </div>
        </article>
      </main>
    </>
  );
}
