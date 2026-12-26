import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnalyticsConsent } from "../components/analytics-consent/AnalyticsConsent";
import { AboutProjectDialog } from "../components/about-project/AboutProjectDialog";
import { ResultsSummary } from "../components/filters/ResultsSummary";
import { MapFallback } from "../components/map/MapFallback";
import type { MapFitBoundsRequest } from "../components/map/KurskMap";
import { MapTopControls } from "../components/map/MapTopControls";
import { EventGroupPanel } from "../components/map/EventGroupPanel";
import { eventMarkerKey, eventMarkerLabel, formatBadgeDate, groupEventMarkers } from "../domain/eventMarkers";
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
  getAvailableEventInterests,
  parseEventCategoriesParam,
  parseEventInterestsParam,
  placeMatchesEventSelection,
  type EventSelection
} from "../domain/eventFilters";
import { isEventCategorySlug, isEventDate, isEventInterestSlug, occursOnEventDate } from "../domain/events";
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
import { createMapSeoMetadata } from "../domain/seoMetadata";
import { createAnalyticsAdapter } from "../services/analytics/analyticsAdapter";
import { readStoredAnalyticsConsent, storeAnalyticsConsent } from "../services/analytics/analyticsConsentStorage";
import { loadYandexMetrika } from "../services/analytics/yandexMetrika";
import { registerServiceWorker } from "../services/pwa/registerServiceWorker";
import { usePwaInstallPrompt } from "../services/pwa/usePwaInstallPrompt";
import { resolvePublicPath } from "../services/publicPath";
import { updatePageMetadata } from "../services/updatePageMetadata";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { useUpcomingEvents } from "./useUpcomingEvents";

const KurskMap = lazy(async () => ({ default: (await import("../components/map/KurskMap")).KurskMap }));
const PlaceDetailsPanel = lazy(async () => ({ default: (await import("../components/place-details/PlaceDetailsPanel")).PlaceDetailsPanel }));
const EMPTY_PLACES: PlaceFeature[] = [];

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
  const { slug } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchParamsRef = useRef(new URLSearchParams(location.search));
  const isAboutOpen = searchParams.has("about");
  const currentMap = useMemo(() => findMapBySlug(slug), [slug]);
  const isEventsMap = currentMap?.slug === EVENTS_MAP_SLUG;
  const showMapNavigation = currentMap?.slug === mainMap.slug || isEventsMap;
  const currentLoad = mapLoad && mapLoad.slug === currentMap?.slug ? mapLoad : null;
  const loadState = currentLoad ? "error" in currentLoad ? "error" : "ready" : "loading";
  const places = currentLoad && "places" in currentLoad ? currentLoad.places : EMPTY_PLACES;
  const { upcoming: basePlaces, today } = useUpcomingEvents(places, isEventsMap);
  const dateParam = searchParams.get("date");
  const selectedDate = isEventsMap && isEventDate(dateParam) && dateParam >= today ? dateParam : null;
  const datePlaces = useMemo(() => selectedDate ? basePlaces.filter((place) => place.properties.event && occursOnEventDate(place.properties.event.dates, selectedDate)) : basePlaces, [basePlaces, selectedDate]);
  const availableCategories = useMemo(() => getAvailablePlaceCategories(basePlaces), [basePlaces]);
  const availableInterests = useMemo(() => getAvailableEventInterests(basePlaces), [basePlaces]);
  const interestsParam = searchParams.get(EVENT_INTERESTS_SEARCH_PARAM);
  const activeInterests = useMemo(
    () => parseEventInterestsParam(interestsParam).filter((interest) =>
      availableInterests.some((category) => category.slug === interest)
    ),
    [availableInterests, interestsParam]
  );
  const categoriesParam = searchParams.get(PLACE_CATEGORY_SEARCH_PARAM);
  const parsedCategory = parsePlaceCategory(categoriesParam);
  const activeCategory =
    parsedCategory && availableCategories.some((category) => category.slug === parsedCategory)
      ? parsedCategory
      : null;
  const activeEventCategories = useMemo(
    () => parseEventCategoriesParam(categoriesParam).filter((category) =>
      availableCategories.some((candidate) => candidate.slug === category)
    ),
    [availableCategories, categoriesParam]
  );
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
  const eventGroups = useMemo(() => isEventsMap ? groupEventMarkers(visiblePlaces) : [], [isEventsMap, visiblePlaces]);
  const mapPlaces = useMemo(() => isEventsMap ? eventGroups.map((group) => ({
    ...group[0]!, properties: { ...group[0]!.properties, eventMarkerLabel: selectedDate ? formatBadgeDate(selectedDate) : eventMarkerLabel(group), eventGroupCount: group.length }
  })) : visiblePlaces, [eventGroups, isEventsMap, selectedDate, visiblePlaces]);
  const activeEventGroup = eventGroups.find((group) => group[0] && eventMarkerKey(group[0]) === activeEventGroupKey);
  const hasActiveSearch = query.trim().length > 0;
  const isFiltered = hasActiveSearch || eventSelection.categories.length > 0 || activeInterests.length > 0 || selectedDate !== null;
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
    searchParamsRef.current = new URLSearchParams(location.search);
  }, [location.search]);

  useEffect(() => {
    if (currentMap) {
      updatePageMetadata(createMapSeoMetadata(currentMap));
    }
  }, [currentMap]);

  const updateSearchParams = useCallback(
    (update: (nextSearchParams: URLSearchParams) => void, options?: { replace?: boolean }) => {
      const nextSearchParams = new URLSearchParams(searchParamsRef.current);

      update(nextSearchParams);
      searchParamsRef.current = nextSearchParams;
      setSearchParams(nextSearchParams, options);
    },
    [setSearchParams]
  );

  useEffect(() => {
    if (isEventsMap && dateParam !== null && !selectedDate) {
      updateSearchParams((params) => params.delete("date"), { replace: true });
    }
  }, [dateParam, isEventsMap, selectedDate, updateSearchParams]);

  const resetSearch = useCallback(() => {
    setQuery("");
  }, []);

  const requestPlacesFit = useCallback((placesToFit: PlaceFeature[]) => {
    fitBoundsRequestIdRef.current += 1;
    setFitBoundsRequest({ id: fitBoundsRequestIdRef.current, places: placesToFit });
  }, []);

  useEffect(() => {
    if (!currentMap) {
      return;
    }

    let cancelled = false;
    setMapLoad(null);
    void loadPlaces(currentMap.dataPath)
      .then((loadedPlaces) => {
        if (!cancelled) {
          setMapLoad({ slug: currentMap.slug, places: loadedPlaces });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMapLoad({ slug: currentMap.slug, error: true });
        }
      });

    return () => {
      cancelled = true;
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
    if (!isEventsMap || loadState !== "ready") { dateFitKeyRef.current = null; return; }
    const key = selectedDate ?? "all";
    if (dateFitKeyRef.current === key) return;
    const initial = dateFitKeyRef.current === null;
    dateFitKeyRef.current = key;
    if (!initial || selectedDate) {
      setActiveEventGroupKey(null);
      requestPlacesFit(visiblePlaces);
    }
  }, [isEventsMap, loadState, requestPlacesFit, selectedDate, visiblePlaces]);

  useEffect(() => {
    if (loadState !== "ready" || !currentMap || (!activeCategory && !isEventsMap)) {
      return;
    }

    const categoriesKey = isEventsMap ? activeEventCategories.join(",") : activeCategory ?? "";
    const automaticFitKey = `${currentMap.slug}:${categoriesKey}:${activeInterests.join(",")}`;

    if (handledAutomaticFitKeyRef.current === automaticFitKey) {
      return;
    }

    handledAutomaticFitKeyRef.current = automaticFitKey;

    if (!selectedDate && mapZoom === undefined && !selectedPlaceId) {
      requestPlacesFit(categoryPlaces);
    }
  }, [activeCategory, activeEventCategories, activeInterests, categoryPlaces, currentMap, isEventsMap, loadState, mapZoom, requestPlacesFit, selectedDate, selectedPlaceId]);

  useEffect(() => {
    if (loadState !== "ready" || !currentMap) {
      return;
    }

    if (!isEventsMap && searchParams.has(PLACE_CATEGORY_SEARCH_PARAM) && !activeCategory) {
      updateSearchParams((nextSearchParams) => {
        nextSearchParams.delete(PLACE_CATEGORY_SEARCH_PARAM);
      }, { replace: true });
    }
  }, [activeCategory, currentMap, isEventsMap, loadState, searchParams, updateSearchParams]);

  useEffect(() => {
    if (loadState !== "ready" || !currentMap || !isEventsMap || !searchParams.has(PLACE_CATEGORY_SEARCH_PARAM)) {
      return;
    }

    const normalizedCategories = formatEventCategoriesParam(activeEventCategories);
    if (normalizedCategories === categoriesParam) {
      return;
    }

    updateSearchParams((nextSearchParams) => {
      if (normalizedCategories) {
        nextSearchParams.set(PLACE_CATEGORY_SEARCH_PARAM, normalizedCategories);
      } else {
        nextSearchParams.delete(PLACE_CATEGORY_SEARCH_PARAM);
      }
    }, { replace: true });
  }, [activeEventCategories, categoriesParam, currentMap, isEventsMap, loadState, searchParams, updateSearchParams]);

  useEffect(() => {
    if (loadState !== "ready" || !currentMap || !isEventsMap || !searchParams.has(EVENT_INTERESTS_SEARCH_PARAM)) {
      return;
    }

    const normalizedInterests = formatEventInterestsParam(activeInterests);
    if (normalizedInterests === interestsParam) {
      return;
    }

    updateSearchParams((nextSearchParams) => {
      if (normalizedInterests) {
        nextSearchParams.set(EVENT_INTERESTS_SEARCH_PARAM, normalizedInterests);
      } else {
        nextSearchParams.delete(EVENT_INTERESTS_SEARCH_PARAM);
      }
    }, { replace: true });
  }, [activeInterests, currentMap, interestsParam, isEventsMap, loadState, searchParams, updateSearchParams]);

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
    registerServiceWorker();
  }, []);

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
    const opensEventsMap = to === `/maps/${EVENTS_MAP_SLUG}`;
    if (opensEventsMap === isEventsMap) {
      return;
    }

    analytics.track({
      name: opensEventsMap ? "map_mode_events_selected" : "map_mode_places_selected"
    });
  }, [analytics, isEventsMap]);

  const handlePlaceSelect = useCallback(
    (place: PlaceFeature, source: "map") => {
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

  const handleCategorySelect = useCallback(
    (slug: string) => {
      const selectedCategory = parsePlaceCategory(slug);

      if (!selectedCategory) {
        return;
      }

      if (isEventsMap && isEventCategorySlug(selectedCategory)) {
        const isSelected = activeEventCategories.includes(selectedCategory);
        const nextCategories = parseEventCategoriesParam(
          (isSelected
            ? activeEventCategories.filter((category) => category !== selectedCategory)
            : [...activeEventCategories, selectedCategory]).join(",")
        );
        analytics.track({
          name: "events_category_selected",
          params: { category: selectedCategory, action: isSelected ? "cleared" : "selected" }
        });

        const nextSelection: EventSelection = { categories: nextCategories, interests: activeInterests };

        if (!isSelected) {
          handledAutomaticFitKeyRef.current = currentMap
            ? `${currentMap.slug}:${nextCategories.join(",")}:${activeInterests.join(",")}`
            : null;
          requestPlacesFit(filterPlacesByEventSelection(datePlaces, nextSelection));
        }

        if (activePlace && !placeMatchesEventSelection(activePlace, nextSelection)) {
          setActivePlace(null);
        }

        updateSearchParams((nextSearchParams) => {
          const categoriesValue = formatEventCategoriesParam(nextCategories);
          if (categoriesValue) {
            nextSearchParams.set(PLACE_CATEGORY_SEARCH_PARAM, categoriesValue);
          } else {
            nextSearchParams.delete(PLACE_CATEGORY_SEARCH_PARAM);
          }

          if (activePlace && !placeMatchesEventSelection(activePlace, nextSelection)) {
            nextSearchParams.delete("place");
          }
        });
        return;
      }

      const nextCategory = activeCategory === selectedCategory ? null : selectedCategory;
      const nextSelection: EventSelection = { categories: nextCategory ? [nextCategory] : [], interests: [] };

      if (nextCategory) {
        handledAutomaticFitKeyRef.current = currentMap ? `${currentMap.slug}:${nextCategory}:` : null;
        requestPlacesFit(filterPlacesByEventSelection(datePlaces, nextSelection));
      }

      if (activePlace && !placeMatchesEventSelection(activePlace, nextSelection)) {
        setActivePlace(null);
      }

      updateSearchParams((nextSearchParams) => {
        if (nextCategory) {
          nextSearchParams.set(PLACE_CATEGORY_SEARCH_PARAM, nextCategory);
        } else {
          nextSearchParams.delete(PLACE_CATEGORY_SEARCH_PARAM);
        }

        if (activePlace && !placeMatchesEventSelection(activePlace, nextSelection)) {
          nextSearchParams.delete("place");
        }
      });
    },
    [activeCategory, activeEventCategories, activeInterests, activePlace, analytics, currentMap, datePlaces, isEventsMap, requestPlacesFit, updateSearchParams]
  );

  const handleInterestToggle = useCallback(
    (slug: string) => {
      if (!isEventInterestSlug(slug)) {
        return;
      }

      const isRemoving = activeInterests.includes(slug);
      const nextInterests = parseEventInterestsParam(
        (isRemoving ? activeInterests.filter((interest) => interest !== slug) : [...activeInterests, slug]).join(",")
      );
      analytics.track({
        name: "events_interests_filter_changed",
        params: { interest: slug, action: isRemoving ? "cleared" : "selected" }
      });

      const nextSelection: EventSelection = { categories: activeEventCategories, interests: nextInterests };

      if (!isRemoving) {
        handledAutomaticFitKeyRef.current = currentMap
          ? `${currentMap.slug}:${activeEventCategories.join(",")}:${nextInterests.join(",")}`
          : null;
        requestPlacesFit(filterPlacesByEventSelection(datePlaces, nextSelection));
      }

      if (activePlace && !placeMatchesEventSelection(activePlace, nextSelection)) {
        setActivePlace(null);
      }

      updateSearchParams((nextSearchParams) => {
        const interestsValue = formatEventInterestsParam(nextInterests);
        if (interestsValue) {
          nextSearchParams.set(EVENT_INTERESTS_SEARCH_PARAM, interestsValue);
        } else {
          nextSearchParams.delete(EVENT_INTERESTS_SEARCH_PARAM);
        }

        if (activePlace && !placeMatchesEventSelection(activePlace, nextSelection)) {
          nextSearchParams.delete("place");
        }
      });
    },
    [activeEventCategories, activeInterests, activePlace, analytics, currentMap, datePlaces, requestPlacesFit, updateSearchParams]
  );

  const handleFiltersReset = useCallback(() => {
    if (isEventsMap && activeEventCategories.length) {
      analytics.track({ name: "events_category_selected", params: { category: "all", action: "cleared" } });
    }

    if (activeInterests.length) {
      analytics.track({ name: "events_interests_filter_changed", params: { interest: "all", action: "cleared" } });
    }

    updateSearchParams((nextSearchParams) => {
      nextSearchParams.delete(PLACE_CATEGORY_SEARCH_PARAM);
      nextSearchParams.delete(EVENT_INTERESTS_SEARCH_PARAM);
    });
  }, [activeEventCategories, activeInterests, analytics, isEventsMap, updateSearchParams]);

  const handleDateChange = useCallback((date: string | null) => {
    if (date && (!isEventDate(date) || date < today)) return;
    analytics.track({ name: "events_date_filter_changed", params: { action: date ? "selected" : "cleared" } });
    setActiveEventGroupKey(null);
    updateSearchParams((params) => {
      if (date) params.set("date", date); else params.delete("date");
      if (activePlace?.properties.event && date && !occursOnEventDate(activePlace.properties.event.dates, date)) params.delete("place");
    });
  }, [activePlace, analytics, today, updateSearchParams]);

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

  return (
    <main
      className="relative h-dvh min-h-dvh w-full overflow-hidden bg-[var(--color-page)]"
      data-details-open={hasActivePlace ? "true" : "false"}
      data-notice-open={hasFloatingNotice ? "true" : "false"}
    >
      {!currentMap ? <PublicMapFallback slug={slug ?? ""} /> : null}
      {loadState === "error" ? (
        <div
          className="absolute right-[max(16px,env(safe-area-inset-right))] bottom-[max(16px,env(safe-area-inset-bottom))] z-2 max-w-[min(320px,calc(100vw-32px))] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm text-[var(--color-muted)] shadow-[var(--shadow-panel)]"
          role="alert"
        >
          {isEventsMap ? "Не удалось загрузить мероприятия" : "Не удалось загрузить места"}
        </div>
      ) : null}
      {currentMap ? (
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
            selectedDate={selectedDate}
            today={today}
            onDateChange={handleDateChange}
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
            onCategorySelect={handleCategorySelect}
            availableInterests={isEventsMap ? availableInterests : []}
            activeInterests={activeInterests}
            onInterestToggle={handleInterestToggle}
            onFiltersReset={handleFiltersReset}
          />
          {loadState === "ready" ? (
            <div className="map-results-ui fixed bottom-[max(16px,env(safe-area-inset-bottom))] left-[max(16px,env(safe-area-inset-left))] z-3 max-w-[min(420px,calc(100vw-32px))] max-[700px]:bottom-[max(12px,env(safe-area-inset-bottom))] max-[700px]:left-[max(12px,env(safe-area-inset-left))]">
              <ResultsSummary
                count={visiblePlaces.length}
                total={basePlaces.length}
                isFiltered={isFiltered}
                isEventsMap={isEventsMap}
                hasDateFilter={!!selectedDate}
                hasOtherFilters={hasActiveSearch || eventSelection.categories.length > 0 || activeInterests.length > 0}
                onDateReset={() => handleDateChange(null)}
              />
            </div>
          ) : null}
          {showPwaInstallNotice ? (
            <PwaInstallNotice
              installMode={pwaInstall.installMode}
              platform={pwaInstall.platform}
              onDismiss={handlePwaInstallDismiss}
              onInstallClick={() => handlePwaInstallClick("floating_notice")}
            />
          ) : null}
        </>
      ) : null}
      {activeEventGroup ? <EventGroupPanel places={activeEventGroup} onClose={() => setActiveEventGroupKey(null)} onSelect={(place) => handlePlaceSelect(place, "map")} /> : null}
      {activePlace ? (
        <Suspense fallback={null}>
          <PlaceDetailsPanel
            place={activePlace}
            onClose={handlePlaceDetailsClose}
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
      {ANALYTICS_CONSENT_UI_ENABLED ? (
        <AnalyticsConsent consent={analyticsConsent} isSuppressed={hasActivePlace || isAboutOpen} onChange={handleConsentChange} />
      ) : null}
    </main>
  );
}
