import { MapIcon } from "lucide-react";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { CatalogListContent } from "../src/components/catalog/CatalogListContent";
import { ResultsSummary } from "../src/components/filters/ResultsSummary";
import { ButtonLink } from "../src/components/ui/ButtonLink";
import { parseMapPlaces } from "../src/data/validateGeoJsonPlace";
import { catalogListEntries, catalogListHeading, catalogPath, listCategories, type ListMapSlug } from "../src/domain/catalogList";
import { filterPlacesByEventSelection } from "../src/domain/eventFilters";
import { eventPagePath } from "../src/domain/eventPage";
import { getMoscowDate, hasUpcomingEventDate, isEventInterestSlug } from "../src/domain/events";
import { EVENTS_MAP_SLUG, findMapBySlug, mainMap } from "../src/domain/mapCatalog";
import { getAvailablePlaceCategories, isPlaceCategorySlug } from "../src/domain/placeCategories";
import { filterVisiblePlaces, getPlaceId } from "../src/domain/places";
import { createListSeoMetadata, type SeoMetadata } from "../src/domain/seoMetadata";
import type { EventFeature } from "./eventContent";

type ListPage = { pathname: string; metadata: SeoMetadata; markup: string };

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function pathWithBase(base: string, pathname: string): string {
  return `${base.replace(/\/$/, "")}${pathname}`;
}

export async function createCatalogListPages(root: string, base: string, events: EventFeature[]): Promise<ListPage[]> {
  const places = parseMapPlaces(JSON.parse(await readFile(path.join(root, "public", mainMap.dataPath), "utf8")));
  const today = getMoscowDate();
  const upcoming = filterVisiblePlaces(events.filter(({ properties }) => hasUpcomingEventDate(properties.event.dates, today)));
  const pages: ListPage[] = [];

  for (const slug of [mainMap.slug, EVENTS_MAP_SLUG] as const satisfies readonly ListMapSlug[]) {
    const map = findMapBySlug(slug)!;
    const isEvents = slug === EVENTS_MAP_SLUG;
    const dataset = isEvents ? upcoming : places;
    const categories = isEvents ? listCategories(slug) : getAvailablePlaceCategories(places);
    const listUrl = catalogPath(slug, "list");
    const mapUrl = `${catalogPath(slug, "map")}/`;
    const getPath = (pathname: string) => pathWithBase(base, pathname);

    for (const category of [undefined, ...categories]) {
      const pathname = catalogPath(slug, "list", category?.slug);
      const selection = category
        ? {
            categories: isPlaceCategorySlug(category.slug) ? [category.slug] : [],
            interests: isEventInterestSlug(category.slug) ? [category.slug] : []
          }
        : { categories: [], interests: [] };
      const entries = catalogListEntries(filterPlacesByEventSelection(dataset, selection), slug, today);
      const markup = renderToStaticMarkup(
        <main className="flex h-dvh min-h-dvh flex-col bg-[var(--color-page)]">
          <div className="mx-auto w-full max-w-[932px] shrink-0 px-4 pt-3">
            <nav aria-label="Разделы" className="flex min-h-14 items-center sm:min-h-[60px] gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 text-sm font-semibold shadow-[var(--shadow-rest)]">
              <img src={getPath(map.logo)} width={32} height={32} alt="Куда в Курске" className="rounded-lg" />
              {[
                { slug: mainMap.slug, label: "Места" },
                { slug: EVENTS_MAP_SLUG, label: "Мероприятия" }
              ].map((section) => (
                <a
                  key={section.slug}
                  href={getPath(catalogPath(section.slug, "list"))}
                  aria-current={section.slug === slug ? "page" : undefined}
                  className="rounded-lg px-2 py-2 aria-[current=page]:bg-[var(--color-accent-soft)] aria-[current=page]:text-[var(--color-accent-strong)]"
                >{section.label}</a>
              ))}
            </nav>
            <nav aria-label="Категории" className="flex min-h-11 items-center gap-1.5 overflow-x-auto whitespace-nowrap">
              <a href={getPath(listUrl)} className="shrink-0 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs font-medium">Все</a>
              {categories.map((item) => (
                <a
                  key={item.slug}
                  href={getPath(catalogPath(slug, "list", item.slug))}
                  aria-current={category?.slug === item.slug ? "page" : undefined}
                  className="shrink-0 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs font-medium aria-[current=page]:bg-[var(--color-accent-soft)] aria-[current=page]:text-[var(--color-accent-strong)]"
                >{item.label}</a>
              ))}
            </nav>
          </div>
          <CatalogListContent
            headingId="catalog-preview-heading"
            title={catalogListHeading(slug, category)}
            entries={entries}
            state="ready"
            detailsOpen={false}
            summary={<ResultsSummary count={entries.length} total={dataset.length} isFiltered={!!category} isEventsMap={isEvents} isList emptyCategory={!!category && !entries.length} />}
            emptyCategoryHref={category && !entries.length ? getPath(listUrl) : undefined}
            emptyCategoryLabel={isEvents ? "Вся афиша" : "Все места"}
            getImageSrc={getPath}
            getHref={(place) => getPath(isEvents
              ? eventPagePath(getPlaceId(place))
              : `${pathname}?${new URLSearchParams({ place: getPlaceId(place) })}`)}
          />
          <div className="shrink-0 self-center pb-[max(16px,env(safe-area-inset-bottom))]">
            <ButtonLink href={getPath(mapUrl)} variant="primary" shape="pill" className="px-4">
              <MapIcon size={18} aria-hidden="true" />
              Карта
            </ButtonLink>
          </div>
        </main>
      );
      pages.push({ pathname, metadata: createListSeoMetadata(map, slug, category), markup });
    }
  }

  return pages;
}
