import { eventCategories, eventInterests, isEventCategorySlug, isEventInterestSlug, type EventCategorySlug, type EventInterestSlug } from "./events";
import type { PlaceCategorySlug } from "./placeCategories";
import type { PlaceFeature } from "./places";

export const EVENT_INTERESTS_SEARCH_PARAM = "interests";

/**
 * Выбор посетителя на афише: любые несколько пунктов из шести фильтров.
 * Событие проходит, если совпадает хотя бы с одним выбранным пунктом.
 */
export type EventSelection = {
  categories: readonly PlaceCategorySlug[];
  interests: readonly EventInterestSlug[];
};

export function parseEventCategoriesParam(value: string | null): EventCategorySlug[] {
  if (!value) {
    return [];
  }

  const parts = new Set(value.split(",").map((part) => part.trim()).filter(isEventCategorySlug));
  return eventCategories.map(({ slug }) => slug).filter((slug) => parts.has(slug));
}

export function formatEventCategoriesParam(categories: readonly EventCategorySlug[]): string | null {
  if (categories.length === 0) {
    return null;
  }

  const selected = new Set(categories);
  return eventCategories
    .map(({ slug }) => slug)
    .filter((slug) => selected.has(slug))
    .join(",");
}

export function parseEventInterestsParam(value: string | null): EventInterestSlug[] {
  if (!value) {
    return [];
  }

  const parts = new Set(value.split(",").map((part) => part.trim()).filter(isEventInterestSlug));
  return eventInterests.map(({ slug }) => slug).filter((slug) => parts.has(slug));
}

export function formatEventInterestsParam(interests: readonly EventInterestSlug[]): string | null {
  if (interests.length === 0) {
    return null;
  }

  const selected = new Set(interests);
  return eventInterests
    .map(({ slug }) => slug)
    .filter((slug) => selected.has(slug))
    .join(",");
}

export function getAvailableEventInterests(places: readonly PlaceFeature[]) {
  return eventInterests.filter((interest) =>
    places.some((place) => place.properties.event?.interests?.includes(interest.slug))
  );
}

export function placeMatchesEventSelection(place: PlaceFeature, selection: EventSelection): boolean {
  const { categories, interests } = selection;
  if (categories.length === 0 && interests.length === 0) {
    return true;
  }

  if (categories.some((category) => place.properties.categories?.includes(category))) {
    return true;
  }

  return interests.some((interest) => place.properties.event?.interests?.includes(interest));
}

export function filterPlacesByEventSelection(places: readonly PlaceFeature[], selection: EventSelection): PlaceFeature[] {
  if (selection.categories.length === 0 && selection.interests.length === 0) {
    return [...places];
  }

  return places.filter((place) => placeMatchesEventSelection(place, selection));
}
