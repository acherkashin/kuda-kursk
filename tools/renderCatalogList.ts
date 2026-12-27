import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseMapPlaces } from "../src/data/validateGeoJsonPlace";
import { catalogListEntries, catalogListHeading, catalogListSubtitle, catalogPath, listCategories, type ListMapSlug } from "../src/domain/catalogList";
import { filterPlacesByEventSelection } from "../src/domain/eventFilters";
import { eventPagePath } from "../src/domain/eventPage";
import { getMoscowDate, hasUpcomingEventDate, isEventInterestSlug } from "../src/domain/events";
import { EVENTS_MAP_SLUG, findMapBySlug, mainMap } from "../src/domain/mapCatalog";
import { getAvailablePlaceCategories, isPlaceCategorySlug } from "../src/domain/placeCategories";
import { filterVisiblePlaces, getPlaceId, getPlaceName } from "../src/domain/places";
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
    const link = (pathname: string, label: string) =>
      `<a class="text-[var(--color-accent-strong)] underline" href="${escapeHtml(pathWithBase(base, pathname))}">${escapeHtml(label)}</a>`;
    const categoryLinks = categories.map((category) => link(catalogPath(slug, "list", category.slug), category.label));

    for (const category of [undefined, ...categories]) {
      const pathname = catalogPath(slug, "list", category?.slug);
      const selection = category
        ? {
            categories: isPlaceCategorySlug(category.slug) ? [category.slug] : [],
            interests: isEventInterestSlug(category.slug) ? [category.slug] : []
          }
        : { categories: [], interests: [] };
      const entries = catalogListEntries(filterPlacesByEventSelection(dataset, selection), slug, today);
      const items = entries.map(({ place, date }) => {
        const href = isEvents
          ? eventPagePath(getPlaceId(place))
          : `${pathname}?${new URLSearchParams({ place: getPlaceId(place) })}`;
        const subtitle = catalogListSubtitle(place, date);
        return `<li class="py-2">${link(href, getPlaceName(place))}${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ""}</li>`;
      }).join("\n");
      const content = items ? `<ul class="mt-4 divide-y divide-[var(--color-line)]">${items}</ul>`
        : `<p class="mt-4">${isEvents ? "Предстоящих мероприятий пока нет" : "В этой категории пока нет мест"}. ${link(listUrl, isEvents ? "Вся афиша" : "Все места")}</p>`;
      const title = catalogListHeading(slug, category);
      const markup = `<main class="mx-auto max-w-[932px] p-4">
  <h1 class="mb-3 text-2xl font-bold">${escapeHtml(title)}</h1>
  <nav aria-label="Разделы и категории" class="flex flex-wrap gap-3">
    ${link(mapUrl, "Карта")} ${category ? link(listUrl, isEvents ? "Вся афиша" : "Все места") : ""} ${categoryLinks.join(" ")}
  </nav>
  ${content}
</main>`;
      pages.push({ pathname, metadata: createListSeoMetadata(map, slug, category), markup });
    }
  }

  return pages;
}
