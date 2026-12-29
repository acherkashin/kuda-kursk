import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CatalogBottomControls } from "../components/catalog/CatalogBottomControls";
import { CatalogViewLink } from "../components/catalog/CatalogViewLink";
import { CatalogList } from "../components/catalog/CatalogList";
import { AnalyticsConsent } from "../components/analytics-consent/AnalyticsConsent";
import { AboutProjectDialog } from "../components/about-project/AboutProjectDialog";
import { ResultsSummary } from "../components/filters/ResultsSummary";
import { MapFallback } from "../components/map/MapFallback";
import type { MapFitBoundsRequest } from "../components/map/KurskMap";
import { MapTopControls } from "../components/map/MapTopControls";
import { EventGroupPanel } from "../components/map/EventGroupPanel";
import { eventMarkerKey, eventMarkerLabel, groupEventMarkers } from "../domain/eventMarkers";
import { PublicMapFallback } from "../components/map/PublicMapFallback";
import { PwaInstallNotice } from "../components/pwa/PwaInstallNotice";
import { ANALYTICS_CONSENT_UI_ENABLED, isAnalyticsSessionOptOutActive } from "../config/analytics";
import { loadPlaces } from "../data/loadPlaces";
import type { AnalyticsConsent as AnalyticsConsentRecord } from "../domain/analyticsEvents";
import type { PwaInstallAnalyticsSource } from "../domain/analyticsEvents";
import { EVENT_ARCHIVE_DATA_PATH, eventPagePath, isEventId } from "../domain/eventPage";
import {
  EVENT_INTERESTS_SEARCH_PARAM,
  filterPlacesByEventSelection,
  formatEventCategoriesParam,
  formatEventInterestsParam,
  parseEventCategoriesParam,
  parseEventInterestsParam,
  placeMatchesEventSelection,
  type EventSelection
} from "../domain/eventFilters";
import {
  EVENT_DATE_SEARCH_PARAM, EVENT_NEW_SEARCH_PARAM, isNewEvent, eventCategories, eventInterests, formatEventDateRangeParam,
  isEventCategorySlug, isEventInterestSlug, occursInEventDateRange, parseEventDateRange, type EventDateRange
} from "../domain/events";
import { EVENTS_MAP_SLUG, findMapBySlug, mainMap } from "../domain/mapCatalog";
import { formatMapZoom, MAP_ZOOM_SEARCH_PARAM, parseMapZoom } from "../domain/mapUrlState";
import {
  getAvailablePlaceCategories,
  parsePlaceCategory,
  PLACE_CATEGORY_SEARCH_PARAM
} from "../domain/placeCategories";
import { getPlaceId, type PlaceFeature } from "../domain/places";
import type { RouteProvider } from "../domain/routeLinks";
import { searchPlaces } from "../domain/search";
import { catalogListEntries, catalogListHeading, catalogPath, catalogSearchParams, catalogTarget, isListMapSlug, listCategories } from "../domain/catalogList";
import { createListSeoMetadata, createMapSeoMetadata } from "../domain/seoMetadata";
import { createAnalyticsAdapter } from "../services/analytics/analyticsAdapter";
import { readStoredAnalyticsConsent, storeAnalyticsConsent } from "../services/analytics/analyticsConsentStorage";
import { loadYandexMetrika } from "../services/analytics/yandexMetrika";
import { subscribeToForegroundResume } from "../services/pwa/foregroundResume";
import { usePwaInstallPrompt } from "../services/pwa/usePwaInstallPrompt";
import { resolvePublicPath } from "../services/publicPath";
import { updatePageMetadata } from "../services/updatePageMetadata";
import { useLocation, useNavigate, useParams } from "react-router";
import { useUpcomingEvents } from "./useUpcomingEvents";

const KurskMap = lazy(async () => ({ default: (await import("../components/map/KurskMap")).KurskMap }));
const PlaceDetailsPanel = lazy(async () => ({ default: (await import("../components/place-details/PlaceDetailsPanel")).PlaceDetailsPanel }));
const EMPTY_PLACES: PlaceFeature[] = [];

function writeFacet(params: URLSearchParams, key: string, value: string | null) {
  if (value) params.set(key, value);
  else params.delete(key);
}

type MapLoad = { slug: string; places: PlaceFeature[] } | { slug: string; error: true };

export function App() {
  const [mapLoad, setMapLoad] = useState<MapLoad | null>(null);
  const [activePlace, setActivePlace] = useState<PlaceFeature | null>(null);
  const [activeEventGroupKey, setActiveEventGroupKey] = useState<string | null>(null);
  const [fitBoundsRequest, setFitBoundsRequest] = useState<MapFitBoundsRequest | null>(null);
  const [query, setQuery] = useState("");
  const fitBoundsRequestIdRef = useRef(0);
  const handledAutomaticFitKeyRef = useRef<string | null>(null);
  const trackedEventsLoad = useRef<MapLoad | null>(null);
  const [analyticsConsent, setAnalyticsConsent] = useState<AnalyticsConsentRecord | null>(() => readStoredAnalyticsConsent());
  const analyticsEnabled =
    !isAnalyticsSessionOptOutActive() && analyticsConsent?.status === "accepted";
  const analytics = useMemo(
    () => createAnalyticsAdapter(import.meta.env.VITE_YANDEX_METRIKA_ID, analyticsEnabled),
    [analyticsEnabled]
  );
  const handlePwaAppInstalled = useCallback(
    (platform: "android" | "ios" | "other") => {
      analytics.track({ name: "pwa_app_installed", params: { platform } });
    },
    [analytics]
  );
  const pwaInstall = usePwaInstallPrompt({ onAppInstalled: handlePwaAppInstalled });
  const { slug, view, listCategory } = useParams();
  const isList = view === "list";
  const location = useLocation();
  const navigate = useNavigate();
  const searchParams = useMemo(() => catalogSearchParams(location.search, listCategory), [listCategory, location.search]);
  const searchParamsRef = useRef(searchParams);
  const isAboutOpen = searchParams.has("about");
  const currentMap = useMemo(() => findMapBySlug(slug), [slug]);
  const isEventsMap = currentMap?.slug === EVENTS_MAP_SLUG;
  const listMapSlug = isListMapSlug(currentMap?.slug) ? currentMap.slug : undefined;
  const showMapNavigation = listMapSlug !== undefined;
  const currentLoad = mapLoad && mapLoad.slug === currentMap?.slug ? mapLoad : null;
  const loadState = currentLoad ? "error" in currentLoad ? "error" : "ready" : "loading";
  useLayoutEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!isList || loadState !== "loading" ||
        params.has(EVENT_NEW_SEARCH_PARAM) || params.has(EVENT_DATE_SEARCH_PARAM) || params.has(PLACE_CATEGORY_SEARCH_PARAM) || params.has(EVENT_INTERESTS_SEARCH_PARAM)) {
      document.getElementById("catalog-preview")?.remove();
    }
  }, [isList, loadState, location.search]);

  const places = currentLoad && "places" in currentLoad ? currentLoad.places : EMPTY_PLACES;
  const { upcoming: basePlaces, today } = useUpcomingEvents(places, isEventsMap);
  const showOnlyNew = isEventsMap && searchParams.get(EVENT_NEW_SEARCH_PARAM) === "1";
  const dateParam = searchParams.get(EVENT_DATE_SEARCH_PARAM);
  const selectedDateRange = useMemo(() => isEventsMap ? parseEventDateRange(dateParam, today) : null, [dateParam, isEventsMap, today]);
  const normalizedDateParam = formatEventDateRangeParam(selectedDateRange);
  const datePlaces = useMemo(
    () => selectedDateRange || showOnlyNew ? basePlaces.filter(({ properties }) =>
      properties.event && (!selectedDateRange || occursInEventDateRange(properties.event.dates, selectedDateRange)) &&
      (!showOnlyNew || isNewEvent(properties.event.addedDate, today))) : basePlaces,
    [basePlaces, selectedDateRange, showOnlyNew, today]
  );
  const placeCategories = useMemo(() => getAvailablePlaceCategories(basePlaces), [basePlaces]);
  const pageCategory = listMapSlug && listCategory
    ? listCategories(listMapSlug).find(({ slug }) => slug === listCategory)
    : undefined;
  const availableCategories = isEventsMap ? eventCategories : placeCategories;
  const interestsParam = searchParams.get(EVENT_INTERESTS_SEARCH_PARAM);
  const activeInterests = useMemo(() => parseEventInterestsParam(interestsParam), [interestsParam]);
  const categoriesParam = searchParams.get(PLACE_CATEGORY_SEARCH_PARAM);
  const parsedCategory = parsePlaceCategory(categoriesParam);
  const activeCategory = parsedCategory &&
    (listCategory === parsedCategory || placeCategories.some(({ slug }) => slug === parsedCategory))
    ? parsedCategory : null;
  const activeEventCategories = useMemo(() => parseEventCategoriesParam(categoriesParam), [categoriesParam]);
  const eventSelection = useMemo<EventSelection>(
    () => isEventsMap
      ? { categories: activeEventCategories, interests: activeInterests }
      : { categories: activeCategory ? [activeCategory] : [], interests: [] },
    [activeCategory, activeEventCategories, activeInterests, isEventsMap]
  );
  const categoryPlaces = useMemo(
    () => filterPlacesByEventSelection(datePlaces, eventSelection),
    [datePlaces, eventSelection]
  );
  const placeById = useMemo(() => new Map(datePlaces.map((place) => [getPlaceId(place), place])), [datePlaces]);
  const selectedPlaceId = searchParams.get("place")?.trim() ?? "";
  const mapZoom = parseMapZoom(searchParams.get(MAP_ZOOM_SEARCH_PARAM)) ?? undefined;
  const visiblePlaces = useMemo(() => searchPlaces(categoryPlaces, query), [categoryPlaces, query]);
  const listEntries = useMemo(
    () => isList && listMapSlug ? catalogListEntries(visiblePlaces, listMapSlug, selectedDateRange?.start ?? today, selectedDateRange?.end) : [],
    [isList, listMapSlug, selectedDateRange, today, visiblePlaces]
  );
  const eventGroups = useMemo(() => !isList && isEventsMap ? groupEventMarkers(visiblePlaces) : [], [isEventsMap, isList, visiblePlaces]);
  const mapPlaces = useMemo(() => isEventsMap ? eventGroups.map((group) => ({
    ...group[0]!, properties: { ...group[0]!.properties, eventMarkerLabel: eventMarkerLabel(group, today, selectedDateRange ?? undefined), eventGroupCount: group.length, eventMarkerNew: group.some(place => isNewEvent(place.properties.event?.addedDate, today)) }
  })) : visiblePlaces, [eventGroups, isEventsMap, selectedDateRange, today, visiblePlaces]);
  const activeEventGroup = eventGroups.find((group) => group[0] && eventMarkerKey(group[0]) === activeEventGroupKey);
  const hasActiveSearch = query.trim().length > 0;
  const isFiltered = hasActiveSearch || eventSelection.categories.length > 0 || activeInterests.length > 0 || selectedDateRange !== null || showOnlyNew;
  const hasActivePlace = activePlace !== null || !!activeEventGroup;
  const hasAnalyticsNotice =
    !hasActivePlace && !isAboutOpen && ANALYTICS_CONSENT_UI_ENABLED && !analyticsConsent;
  const showPwaInstallNotice =
    currentMap !== undefined &&
    currentMap !== null &&
    !hasActivePlace &&
    !isAboutOpen &&
    !hasAnalyticsNotice &&
    pwaInstall.shouldShowFloatingNotice;
  const hasFloatingNotice = hasAnalyticsNotice || showPwaInstallNotice;

  useEffect(() => {
    searchParamsRef.current = searchParams;
  }, [searchParams]);

  useEffect(() => {
    if (!currentMap) return;
    if (isList && listMapSlug) {
      const metadata = createListSeoMetadata(currentMap, listMapSlug, pageCategory);
      const hasDynamicFilters = [...new URLSearchParams(location.search).keys()]
        .some((key) => key === EVENT_NEW_SEARCH_PARAM || key === EVENT_DATE_SEARCH_PARAM || key === PLACE_CATEGORY_SEARCH_PARAM || key === EVENT_INTERESTS_SEARCH_PARAM);
      updatePageMetadata({ ...metadata, noIndex: hasDynamicFilters });
    } else {
      updatePageMetadata(createMapSeoMetadata(currentMap));
    }
  }, [currentMap, isList, listMapSlug, location.search, pageCategory]);

  const updateSearchParams = useCallback(
    (update: (nextSearchParams: URLSearchParams) => void, options?: { replace?: boolean }) => {
      // BrowserRouter updates history before React commits the next view.
      // Events from the outgoing map must not replace the new list route.
      if (window.location.pathname !== resolvePublicPath(location.pathname)) return;
      const nextSearchParams = new URLSearchParams(searchParamsRef.current);
      update(nextSearchParams);
      searchParamsRef.current = nextSearchParams;

      const target = isList && listMapSlug
        ? catalogTarget(listMapSlug, "list", nextSearchParams)
        : { pathname: location.pathname, search: nextSearchParams.toString() };
      navigate({ ...target, hash: location.hash }, options);
    },
    [isList, listMapSlug, location.hash, location.pathname, navigate]
  );

  useEffect(() => {
    if (isEventsMap && dateParam !== normalizedDateParam) {
      updateSearchParams((params) => writeFacet(params, EVENT_DATE_SEARCH_PARAM, normalizedDateParam), { replace: true });
    }
  }, [dateParam, isEventsMap, normalizedDateParam, updateSearchParams]);

  const resetSearch = useCallback(() => {
    setQuery("");
  }, []);

  const requestPlacesFit = useCallback((placesToFit: PlaceFeature[]) => {
    if (isList) return;
    fitBoundsRequestIdRef.current += 1;
    setFitBoundsRequest({ id: fitBoundsRequestIdRef.current, places: placesToFit });
  }, [isList]);

  useEffect(() => {
    if (!currentMap) {
      return;
    }

    let cancelled = false;
    let loading = false;
    const refresh = () => {
      if (loading || cancelled) return;
      loading = true;
      void loadPlaces(currentMap.dataPath, { revalidate: true })
        .then((loadedPlaces) => {
          if (cancelled) return;
          setMapLoad(previous =>
            previous?.slug === currentMap.slug && "places" in previous &&
            JSON.stringify(previous.places) === JSON.stringify(loadedPlaces)
              ? previous
              : { slug: currentMap.slug, places: loadedPlaces }
          );
        })
        .catch(() => {
          if (cancelled) return;
          // Keep the last working map visible if refreshing fails or is offline.
          setMapLoad(previous => previous?.slug === currentMap.slug && "places" in previous
            ? previous
            : { slug: currentMap.slug, error: true });
        })
        .finally(() => { loading = false; });
    };

    setMapLoad(null);
    refresh();
    const unsubscribe = subscribeToForegroundResume(refresh);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [currentMap]);

  useEffect(() => {
    setActivePlace(null);
    setActiveEventGroupKey(null);
    setFitBoundsRequest(null);
    handledAutomaticFitKeyRef.current = null;
    resetSearch();
  }, [currentMap?.slug, resetSearch]);

  const dateFitKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (isList || !isEventsMap || loadState !== "ready") { dateFitKeyRef.current = null; return; }
    const key = `${normalizedDateParam ?? "all"}:${showOnlyNew}`;
    if (dateFitKeyRef.current === key) return;
    const initial = dateFitKeyRef.current === null;
    dateFitKeyRef.current = key;
    if (!initial || normalizedDateParam || showOnlyNew) {
      setActiveEventGroupKey(null);
      requestPlacesFit(visiblePlaces);
    }
  }, [isEventsMap, isList, loadState, normalizedDateParam, showOnlyNew, requestPlacesFit, visiblePlaces]);

  useEffect(() => {
    if (isList || loadState !== "ready" || !currentMap || (!activeCategory && !isEventsMap)) {
      handledAutomaticFitKeyRef.current = null;
      return;
    }

    const categoriesKey = isEventsMap ? activeEventCategories.join(",") : activeCategory ?? "";
    const automaticFitKey = `${currentMap.slug}:${categoriesKey}:${activeInterests.join(",")}`;

    if (handledAutomaticFitKeyRef.current === automaticFitKey) {
      return;
    }

    handledAutomaticFitKeyRef.current = automaticFitKey;

    if (!selectedDateRange && mapZoom === undefined && !selectedPlaceId) {
      requestPlacesFit(categoryPlaces);
    }
  }, [activeCategory, activeEventCategories, activeInterests, categoryPlaces, currentMap, isEventsMap, isList, loadState, mapZoom, requestPlacesFit, selectedDateRange, selectedPlaceId]);

  useEffect(() => {
    if (loadState !== "ready" || !currentMap) return;
    const category = isEventsMap ? formatEventCategoriesParam(activeEventCategories) : activeCategory;
    const interests = isEventsMap ? formatEventInterestsParam(activeInterests) : null;

    const normalized = new URLSearchParams(searchParamsRef.current);
    writeFacet(normalized, PLACE_CATEGORY_SEARCH_PARAM, category);
    if (isEventsMap) writeFacet(normalized, EVENT_INTERESTS_SEARCH_PARAM, interests);

    const target = isList && listMapSlug
      ? catalogTarget(listMapSlug, "list", normalized)
      : { pathname: location.pathname, search: normalized.size ? `?${normalized}` : "" };
    if (target.pathname !== location.pathname || target.search !== location.search) {
      updateSearchParams((params) => {
        writeFacet(params, PLACE_CATEGORY_SEARCH_PARAM, category);
        if (isEventsMap) writeFacet(params, EVENT_INTERESTS_SEARCH_PARAM, interests);
      }, { replace: true });
    }
  }, [activeCategory, activeEventCategories, activeInterests, currentMap, isEventsMap,
    isList, listMapSlug, loadState, location.pathname, location.search, updateSearchParams]);

  useEffect(() => {
    if (loadState !== "ready" || !currentMap) {
      return;
    }

    if (!searchParams.has("place")) {
      setActivePlace(null);
      return;
    }

    const selectedPlace = placeById.get(selectedPlaceId);

    if (selectedPlace && placeMatchesEventSelection(selectedPlace, eventSelection)) {
      setActivePlace(selectedPlace);
      return;
    }

    setActivePlace(null);
    const clearSelection = () => updateSearchParams((params) => params.delete("place"), { replace: true });
    if (!isEventsMap || !isEventId(selectedPlaceId) || basePlaces.some((place) => getPlaceId(place) === selectedPlaceId)) {
      clearSelection();
      return;
    }

    const openEventPage = () => window.location.replace(resolvePublicPath(eventPagePath(selectedPlaceId)));
    if (places.some((place) => getPlaceId(place) === selectedPlaceId)) {
      openEventPage();
      return;
    }

    const controller = new AbortController();
    void fetch(resolvePublicPath(EVENT_ARCHIVE_DATA_PATH), { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const ids: unknown = await response.json();
        if (controller.signal.aborted || searchParamsRef.current.get("place")?.trim() !== selectedPlaceId ||
            !Array.isArray(ids)) return;
        if (ids.includes(selectedPlaceId)) openEventPage();
        else clearSelection();
      })
      .catch(() => {
        // Keep the deep link available for a retry if archive data is temporarily unavailable.
      });
    return () => controller.abort();
  }, [basePlaces, currentMap, eventSelection, isEventsMap, loadState, placeById, places, searchParams, selectedPlaceId, updateSearchParams]);

  useEffect(() => {
    if (analyticsEnabled) {
      loadYandexMetrika(import.meta.env.VITE_YANDEX_METRIKA_ID);
    }
  }, [analyticsEnabled]);

  useEffect(() => {
    analytics.hit(location.pathname);
    analytics.track({ name: "app_open", params: { route: location.pathname, mapSlug: slug ?? "" } });
  }, [analytics, location.pathname, slug]);

  useEffect(() => {
    if (loadState === "ready" && currentMap && currentMap.slug !== "main" && !isEventsMap) {
      analytics.track({
        name: "community_map_opened",
        params: { slug: currentMap.slug, placeCount: places.length, linkOnlyCount: 0 }
      });
    }
  }, [analytics, currentMap, isEventsMap, loadState, places.length]);

  useEffect(() => {
    if (isEventsMap && loadState === "ready" && analyticsEnabled && trackedEventsLoad.current !== currentLoad) {
      trackedEventsLoad.current = currentLoad;
      analytics.track({ name: "events_map_opened", params: { eventCount: basePlaces.length } });
    }
  }, [analytics, analyticsEnabled, basePlaces.length, currentLoad, isEventsMap, loadState]);

  const handleConsentChange = useCallback(
    (consent: AnalyticsConsentRecord) => {
      storeAnalyticsConsent(consent);
      setAnalyticsConsent(consent);
      analytics.track({ name: "analytics_consent_changed", params: { status: consent.status } });
    },
    [analytics]
  );

  const handleMapNavigate = useCallback((to: string) => {
    const opensEventsMap = to === catalogPath(EVENTS_MAP_SLUG, isList ? "list" : "map");
    if (opensEventsMap === isEventsMap) {
      return;
    }

    analytics.track({
      name: opensEventsMap ? "map_mode_events_selected" : "map_mode_places_selected"
    });
  }, [analytics, isEventsMap, isList]);

  const handlePlaceSelect = useCallback(
    (place: PlaceFeature, source: "map" | "list") => {
      setActiveEventGroupKey(null);
      updateSearchParams((nextSearchParams) => {
        nextSearchParams.set("place", getPlaceId(place));
      });
      setActivePlace(place);
      if (place.properties.event) {
        analytics.track({ name: "event_selected", params: { eventId: getPlaceId(place), source } });
      } else {
        analytics.track({ name: "marker_selected", params: { placeId: place.id, source } });
      }
    },
    [analytics, updateSearchParams]
  );

  const handleMapMarkerSelect = useCallback((place: PlaceFeature) => {
    if (place.properties.event) {
      analytics.track({ name: "event_marker_selected" });
    }

    const group = eventGroups.find((items) => items[0]?.id === place.id);
    if (group && group.length > 1) {
      setActivePlace(null);
      updateSearchParams((params) => params.delete("place"));
      setActiveEventGroupKey(eventMarkerKey(place));
      analytics.track({ name: "event_location_opened", params: { eventCount: group.length } });
      return;
    }
    handlePlaceSelect(place, "map");
  }, [analytics, eventGroups, handlePlaceSelect, updateSearchParams]);

  const handleMapZoomChange = useCallback(
    (zoom: number) => {
      const nextZoom = formatMapZoom(zoom);

      if (searchParamsRef.current.get(MAP_ZOOM_SEARCH_PARAM) === nextZoom) {
        return;
      }

      updateSearchParams((nextSearchParams) => {
        nextSearchParams.set(MAP_ZOOM_SEARCH_PARAM, nextZoom);
      }, { replace: true });
    },
    [updateSearchParams]
  );

  const handleFitPlaces = useCallback(
    (placeCount: number) => {
      if (!currentMap) {
        return;
      }

      analytics.track({
        name: "map_fit_places_clicked",
        params: { mapSlug: currentMap.slug, placeCount, isFiltered }
      });
    },
    [analytics, currentMap, isFiltered]
  );

  const handlePlaceDetailsClose = useCallback(() => {
    updateSearchParams((nextSearchParams) => {
      nextSearchParams.delete("place");
    });
    setActivePlace(null);
  }, [updateSearchParams]);

  const applySelection = useCallback((next: EventSelection, shouldFit: boolean) => {
    if (!isList && shouldFit) {
      handledAutomaticFitKeyRef.current = currentMap
        ? `${currentMap.slug}:${next.categories.join(",")}:${next.interests.join(",")}`
        : null;
      requestPlacesFit(filterPlacesByEventSelection(datePlaces, next));
    }
    const clearPlace = activePlace && !placeMatchesEventSelection(activePlace, next);
    if (clearPlace) setActivePlace(null);
    updateSearchParams((params) => {
      writeFacet(params, PLACE_CATEGORY_SEARCH_PARAM, next.categories.join(",") || null);
      if (isEventsMap) writeFacet(params, EVENT_INTERESTS_SEARCH_PARAM, next.interests.join(",") || null);
      if (clearPlace) params.delete("place");
    });
  }, [activePlace, currentMap, datePlaces, isEventsMap, isList, requestPlacesFit, updateSearchParams]);

  const handleCategorySelect = useCallback((slug: string) => {
    if (isEventsMap) {
      if (isEventCategorySlug(slug)) {
        const removal = activeEventCategories.includes(slug);
        analytics.track({ name: "events_category_selected", params: { category: slug, action: removal ? "cleared" : "selected" } });
        const categories = removal ? activeEventCategories.filter((item) => item !== slug) : [...activeEventCategories, slug];
        applySelection({ ...eventSelection, categories: parseEventCategoriesParam(categories.join(",")) }, !removal);
      } else if (isEventInterestSlug(slug)) {
        const removal = activeInterests.includes(slug);
        analytics.track({ name: "events_interests_filter_changed", params: { interest: slug, action: removal ? "cleared" : "selected" } });
        const interests = removal ? activeInterests.filter((item) => item !== slug) : [...activeInterests, slug];
        applySelection({ ...eventSelection, interests: parseEventInterestsParam(interests.join(",")) }, !removal);
      }
      return;
    }

    const category = parsePlaceCategory(slug);
    if (!category) return;
    const selected = activeCategory !== category;
    applySelection({ categories: selected ? [category] : [], interests: [] }, selected);
  }, [activeCategory, activeEventCategories, activeInterests, analytics, applySelection, eventSelection, isEventsMap]);

  const handleFiltersReset = useCallback(() => {
    if (isEventsMap && activeEventCategories.length) {
      analytics.track({ name: "events_category_selected", params: { category: "all", action: "cleared" } });
    }
    if (activeInterests.length) {
      analytics.track({ name: "events_interests_filter_changed", params: { interest: "all", action: "cleared" } });
    }
    applySelection({ categories: [], interests: [] }, false);
  }, [activeEventCategories, activeInterests, analytics, applySelection, isEventsMap]);

  const handleDateChange = useCallback((range: EventDateRange | null) => {
    const nextDateParam = formatEventDateRangeParam(range);
    if (nextDateParam === normalizedDateParam) return;
    analytics.track({
      name: "events_date_filter_changed",
      params: range ? { action: "selected", mode: range.start === range.end ? "day" : "range" } : { action: "cleared" }
    });
    setActiveEventGroupKey(null);
    updateSearchParams((params) => {
      writeFacet(params, EVENT_DATE_SEARCH_PARAM, nextDateParam);
      if (activePlace?.properties.event && range && !occursInEventDateRange(activePlace.properties.event.dates, range)) params.delete("place");
    });
  }, [activePlace, analytics, normalizedDateParam, updateSearchParams]);

  const handleNewFilterChange = useCallback(() => {
    const next = !showOnlyNew;
    analytics.track({ name: "events_new_filter_changed", params: { action: next ? "selected" : "cleared" } });
    setActiveEventGroupKey(null);
    updateSearchParams((params) => {
      writeFacet(params, EVENT_NEW_SEARCH_PARAM, next ? "1" : null);
      if (next && activePlace && !isNewEvent(activePlace.properties.event?.addedDate, today)) params.delete("place");
    });
  }, [activePlace, analytics, showOnlyNew, today, updateSearchParams]);

  const handleAboutOpen = useCallback(() => {
    updateSearchParams((nextSearchParams) => {
      nextSearchParams.set("about", "1");
    });
  }, [updateSearchParams]);

  const handleAboutClose = useCallback(() => {
    updateSearchParams((nextSearchParams) => {
      nextSearchParams.delete("about");
    }, { replace: true });
  }, [updateSearchParams]);

  const handleOpenMap = useCallback(
    (targetSlug: string) => {
      if (activePlace) {
        analytics.track({ name: "submap_opened", params: { fromPlaceId: activePlace.id, toSlug: targetSlug } });
      }
      navigate(`/maps/${targetSlug}`);
    },
    [activePlace, analytics, navigate]
  );

  const handleBackToMain = useCallback(() => {
    navigate("/maps/main");
  }, [navigate]);

  const handleQueryChange = useCallback(
    (value: string) => {
      setQuery(value);
      const resultCount = searchPlaces(categoryPlaces, value).length;
      analytics.track({
        name: "search_used",
        params: { queryLength: value.trim().length, hasResults: resultCount > 0, resultCount }
      });
    },
    [analytics, categoryPlaces]
  );

  const handlePwaInstallClick = useCallback(
    (source: PwaInstallAnalyticsSource) => {
      if (pwaInstall.installMode === "unavailable") {
        return;
      }

      analytics.track({
        name: "pwa_install_prompt_clicked",
        params: { platform: pwaInstall.platform, source }
      });

      if (pwaInstall.installMode === "manual-ios") {
        return;
      }

      void pwaInstall.promptInstall().then((outcome) => {
        if (!outcome) {
          return;
        }

        analytics.track({
          name: "pwa_install_prompt_result",
          params: { outcome, platform: pwaInstall.platform, source }
        });
      });
    },
    [analytics, pwaInstall]
  );

  const handlePwaInstallDismiss = useCallback(() => {
    pwaInstall.dismissFloatingNotice();
    analytics.track({
      name: "pwa_install_dismissed",
      params: { platform: pwaInstall.platform, source: "floating_notice" }
    });
  }, [analytics, pwaInstall]);

  const isEmptyCategory = Boolean(pageCategory && !basePlaces.some((place) => placeMatchesEventSelection(place, eventSelection)));
  const resultsSummary = (
    <ResultsSummary
      isList={isList}
      emptyCategory={isEmptyCategory}
      count={visiblePlaces.length}
      total={basePlaces.length}
      isFiltered={isFiltered}
      isEventsMap={isEventsMap}
      dateFilter={selectedDateRange ? selectedDateRange.start === selectedDateRange.end ? "day" : "range" : undefined}
      newFilter={showOnlyNew}
      onNewReset={handleNewFilterChange}
      hasOtherFilters={showOnlyNew || hasActiveSearch || eventSelection.categories.length > 0 || activeInterests.length > 0}
      onDateReset={() => handleDateChange(null)}
    />
  );
  const nextView = isList ? "map" : "list";
  const viewTarget = listMapSlug ? catalogTarget(listMapSlug, nextView, searchParams) : undefined;

  function handleViewNavigate() {
    setActiveEventGroupKey(null);
    analytics.track({ name: "map_view_changed", params: { section: isEventsMap ? "events" : "places", view: nextView } });
  }

  const loadError = loadState === "error" ? (
    <div
      className="max-w-[320px] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm text-[var(--color-muted)] shadow-[var(--shadow-panel)]"
      role="alert"
    >
      {isEventsMap ? "Не удалось загрузить мероприятия" : "Не удалось загрузить места"}
    </div>
  ) : null;
  const notice = (
    <>
      {showPwaInstallNotice ? (
        <PwaInstallNotice
          installMode={pwaInstall.installMode}
          isStacked={showMapNavigation}
          platform={pwaInstall.platform}
          onDismiss={handlePwaInstallDismiss}
          onInstallClick={() => handlePwaInstallClick("floating_notice")}
        />
      ) : null}
      {ANALYTICS_CONSENT_UI_ENABLED ? (
        <AnalyticsConsent
          consent={analyticsConsent}
          isStacked={showMapNavigation}
          isSuppressed={hasActivePlace || isAboutOpen}
          onChange={handleConsentChange}
        />
      ) : null}
    </>
  );

  return (
    <main
      className={`relative h-dvh min-h-dvh w-full overflow-hidden bg-[var(--color-page)] ${isList ? "flex flex-col" : ""}`}
      data-details-open={hasActivePlace ? "true" : "false"}
      data-notice-open={hasFloatingNotice ? "true" : "false"}
    >
      {!currentMap ? <PublicMapFallback slug={slug ?? ""} /> : null}
      {loadError && !viewTarget ? (
        <div className="absolute right-[max(16px,env(safe-area-inset-right))] bottom-[max(16px,env(safe-area-inset-bottom))] z-2 max-w-[calc(100vw-32px)]">
          {loadError}
        </div>
      ) : null}
      {currentMap && !isList ? (
        <Suspense fallback={<MapFallback state="loading" />}>
          <KurskMap
            key={isEventsMap ? EVENTS_MAP_SLUG : "places"}
            activePlace={activePlace}
            fitBoundsRequest={fitBoundsRequest}
            isEventsMap={isEventsMap}
            places={mapPlaces}
            reserveNoticeSpace={isEventsMap && hasFloatingNotice}
            zoom={mapZoom}
            onFitPlaces={handleFitPlaces}
            onZoomChange={handleMapZoomChange}
            onPlaceSelect={handleMapMarkerSelect}
          />
        </Suspense>
      ) : null}
      {currentMap ? (
        <>
          <MapTopControls
            activeCategories={isEventsMap ? activeEventCategories : activeCategory ? [activeCategory] : []}
            selectedDateRange={selectedDateRange}
            today={today}
            onDateChange={handleDateChange}
            showOnlyNew={showOnlyNew}
            onNewFilterChange={handleNewFilterChange}
            categories={availableCategories}
            title={showMapNavigation ? mainMap.title : currentMap.title}
            subtitle={currentMap.description}
            logo={currentMap.logo}
            isAboutOpen={isAboutOpen}
            isEventsMap={isEventsMap}
            query={query}
            onAboutOpen={handleAboutOpen}
            onQueryChange={handleQueryChange}
            onQueryReset={() => handleQueryChange("")}
            onBackToMain={showMapNavigation ? undefined : handleBackToMain}
            showMapNavigation={showMapNavigation}
            onMapNavigate={handleMapNavigate}
            isList={isList}
            onCategorySelect={handleCategorySelect}
            availableInterests={isEventsMap ? eventInterests : []}
            activeInterests={activeInterests}
            onInterestToggle={handleCategorySelect}
            onFiltersReset={handleFiltersReset}
          />
          {loadState === "ready" && !viewTarget ? (
            <div className="map-results-ui fixed bottom-[max(16px,env(safe-area-inset-bottom))] left-[max(16px,env(safe-area-inset-left))] z-3 max-w-[min(420px,calc(100vw-32px))] max-[700px]:bottom-[max(12px,env(safe-area-inset-bottom))] max-[700px]:left-[max(12px,env(safe-area-inset-left))]">
              {resultsSummary}
            </div>
          ) : null}
        </>
      ) : null}
      {isList && listMapSlug ? (
        <CatalogList
          key={listMapSlug}
          title={catalogListHeading(listMapSlug, pageCategory)}
          entries={listEntries}
          today={today}
          state={loadState}
          summary={resultsSummary}
          emptyCategoryHref={isEmptyCategory ? resolvePublicPath(catalogPath(listMapSlug, "list")) : undefined}
          emptyCategoryLabel={isEventsMap ? "Вся афиша" : "Все места"}
          detailsOpen={hasActivePlace}
          onSelect={(place) => handlePlaceSelect(place, "list")}
          getHref={(place) => resolvePublicPath(place.properties.event
            ? eventPagePath(getPlaceId(place))
            : `${location.pathname}?${new URLSearchParams({ place: getPlaceId(place) })}`)}
        />
      ) : null}
      {!isList && activeEventGroup ? <EventGroupPanel today={today} places={activeEventGroup} onClose={() => setActiveEventGroupKey(null)} onSelect={(place) => handlePlaceSelect(place, "map")} /> : null}
      {activePlace ? (
        <Suspense fallback={null}>
          <PlaceDetailsPanel
            place={activePlace}
            onClose={handlePlaceDetailsClose}
            focusOnOpen={isList}
            onRouteOpen={(provider: RouteProvider) => {
              analytics.track({ name: "route_opened", params: { placeId: activePlace.id, provider } });
            }}
            onExternalLinkOpen={(kind) => {
              if (activePlace.properties.event && kind === "details") {
                analytics.track({ name: "event_announcement_opened", params: { eventId: getPlaceId(activePlace) } });
              } else {
                analytics.track({ name: "external_link_clicked", params: { placeId: activePlace.id, kind } });
              }
            }}
            onBookingOpen={() => analytics.track({
              name: "event_booking_opened",
              params: { eventId: getPlaceId(activePlace) }
            })}
            onOpenMap={handleOpenMap}
          />
        </Suspense>
      ) : null}
      <AboutProjectDialog
        analyticsConsent={analyticsConsent}
        isOpen={isAboutOpen}
        onAnalyticsConsentChange={handleConsentChange}
        onPwaInstallClick={() => handlePwaInstallClick("about_dialog")}
        pwaInstall={{
          installMode: pwaInstall.installMode,
          isStandalone: pwaInstall.isStandalone,
          platform: pwaInstall.platform
        }}
        showAnalyticsSettings={ANALYTICS_CONSENT_UI_ENABLED}
        onClose={handleAboutClose}
      />
      {viewTarget ? (
        <CatalogBottomControls
          view={isList ? "list" : "map"}
          viewLink={<CatalogViewLink to={{ ...viewTarget, hash: location.hash }} view={nextView} onNavigate={handleViewNavigate} />}
          isViewLinkHidden={hasActivePlace || isAboutOpen}
          status={loadError ?? (loadState === "ready" && !isList && !hasActivePlace ? resultsSummary : null)}
          notice={notice}
        />
      ) : notice}
    </main>
  );
}
