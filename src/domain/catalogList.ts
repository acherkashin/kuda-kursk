import { EVENT_INTERESTS_SEARCH_PARAM, parseEventCategoriesParam, parseEventInterestsParam } from "./eventFilters";
import { eventCategories, eventInterests, formatEventDate, isEventInterestSlug } from "./events";
import { EVENTS_MAP_SLUG, mainMap } from "./mapCatalog";
import { parsePlaceCategory, placeCategories, PLACE_CATEGORY_SEARCH_PARAM } from "./placeCategories";
import { getPlaceName, type PlaceFeature } from "./places";

export type CatalogView = "map" | "list";
export type ListMapSlug = typeof mainMap.slug | typeof EVENTS_MAP_SLUG;

export function isListMapSlug(slug: string | undefined): slug is ListMapSlug {
  return slug === mainMap.slug || slug === EVENTS_MAP_SLUG;
}

export function listCategories(slug: ListMapSlug) {
  return slug === EVENTS_MAP_SLUG ? [...eventCategories, ...eventInterests] : placeCategories;
}

export function catalogListHeading(slug: ListMapSlug, category?: { label: string }): string {
  const title = slug === EVENTS_MAP_SLUG ? "Афиша Курска" : "Интересные места Курска";
  return category ? `${title} — ${category.label.replace(/^\p{Extended_Pictographic}\s+/u, "")}` : title;
}

export function catalogPath(slug: string, view: CatalogView, category?: string) {
  if (view === "map") return `/maps/${slug}`;
  return category ? `/maps/${slug}/list/${category}/` : `/maps/${slug}/list/`;
}

export function catalogSearchParams(search: string, category?: string): URLSearchParams {
  const params = new URLSearchParams(search);
  if (category) {
    params.delete(PLACE_CATEGORY_SEARCH_PARAM);
    params.delete(EVENT_INTERESTS_SEARCH_PARAM);
    params.set(isEventInterestSlug(category) ? EVENT_INTERESTS_SEARCH_PARAM : PLACE_CATEGORY_SEARCH_PARAM, category);
  }
  return params;
}

export function catalogTarget(slug: ListMapSlug, view: CatalogView, filters: URLSearchParams) {
  const params = new URLSearchParams(filters);
  const placeCategory = parsePlaceCategory(params.get(PLACE_CATEGORY_SEARCH_PARAM));
  const selected = slug === EVENTS_MAP_SLUG
    ? [...parseEventCategoriesParam(params.get(PLACE_CATEGORY_SEARCH_PARAM)), ...parseEventInterestsParam(params.get(EVENT_INTERESTS_SEARCH_PARAM))]
    : placeCategory ? [placeCategory] : [];
  const category = view === "list" && selected.length === 1 ? selected[0] : undefined;

  if (category) {
    params.delete(PLACE_CATEGORY_SEARCH_PARAM);
    params.delete(EVENT_INTERESTS_SEARCH_PARAM);
  }
  const search = params.toString();
  return { pathname: catalogPath(slug, view, category), search: search ? `?${search}` : "" };
}

export function nextListEventDate(place: PlaceFeature, from: string) {
  return place.properties.event?.dates.reduce<string | undefined>((nearest, { date, endDate }) => {
    if ((endDate ?? date) < from) return nearest;
    const candidate = date < from ? from : date;
    return !nearest || candidate < nearest ? candidate : nearest;
  }, undefined);
}

const russianNameOrder = new Intl.Collator("ru", { sensitivity: "base" });

export function catalogListEntries(places: PlaceFeature[], slug: ListMapSlug, from: string) {
  return places.map((place) => ({
    place,
    date: slug === EVENTS_MAP_SLUG ? nextListEventDate(place, from) : undefined
  })).sort((first, second) =>
    (first.date ?? "").localeCompare(second.date ?? "") ||
    russianNameOrder.compare(getPlaceName(first.place), getPlaceName(second.place))
  );
}

export function catalogListSubtitle(place: PlaceFeature, date?: string) {
  return [
    date ? formatEventDate(date, "short") : null,
    place.properties.event?.venue || place.properties.balloonContent.address
  ].filter(Boolean).join(" · ");
}
