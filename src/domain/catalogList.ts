import { EVENT_INTERESTS_SEARCH_PARAM, parseEventCategoriesParam, parseEventInterestsParam } from "./eventFilters";
import { eventCategories, eventInterests, firstEventDateFrom, formatEventDate, isEventInterestSlug, type EventCategorySlug, type EventDate, type EventInterestSlug } from "./events";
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
  return firstEventDateFrom(place.properties.event?.dates ?? [], from);
}

const russianNameOrder = new Intl.Collator("ru", { sensitivity: "base" });

const eventPeriodFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Moscow"
});

function formatListEventPeriod({ date, endDate }: EventDate): string {
  return endDate ? eventPeriodFormatter.formatRange(
    new Date(`${date}T00:00:00+03:00`), new Date(`${endDate}T00:00:00+03:00`)
  ) : formatEventDate(date, "short");
}

export function catalogListEntries(places: PlaceFeature[], slug: ListMapSlug, from: string, rangeEnd?: string) {
  return places.map((place) => {
    const date = slug === EVENTS_MAP_SLUG ? nextListEventDate(place, from) : undefined;
    const periods = date ? (place.properties.event?.dates ?? []).filter(({ date: start, endDate }) =>
      start <= (rangeEnd ?? date) && (endDate ?? start) >= from
    ).map(formatListEventPeriod) : [];
    return { place, date, dateLabel: periods.length ? [...new Set(periods)].join(", ") : undefined };
  }).sort((first, second) =>
    (first.date ?? "").localeCompare(second.date ?? "") ||
    russianNameOrder.compare(getPlaceName(first.place), getPlaceName(second.place))
  );
}

export type CatalogListEventTag = { slug: EventCategorySlug | EventInterestSlug; label: string };

/** Краткий формат и аудитория только из подтверждённых категории и интересов. */
export function catalogListEventTags(place: PlaceFeature): CatalogListEventTag[] {
  const { event, categories } = place.properties;
  if (!event) return [];

  const category = eventCategories.find(({ slug }) => categories?.includes(slug));
  const isMasterclass = event.interests?.includes("masterclass") ?? false;
  const tags: CatalogListEventTag[] = [];
  // Мастер-класс конкретнее общей категории «Культура».
  if (category && !(isMasterclass && category.slug === "culture")) {
    tags.push({ slug: category.slug, label: category.slug === "excursion" ? "Экскурсия" : category.label });
  }
  if (isMasterclass) tags.push({ slug: "masterclass", label: "Мастер-класс" });
  if (event.interests?.includes("kids")) tags.push({ slug: "kids", label: "Для детей" });
  return tags;
}

export function catalogListSubtitle(place: PlaceFeature, dateLabel?: string) {
  return [
    dateLabel,
    place.properties.event?.venue || place.properties.balloonContent.address
  ].filter(Boolean).join(" · ");
}
