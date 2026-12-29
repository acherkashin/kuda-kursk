import { type Ref, useCallback, useEffect, useId, useRef, useState } from "react";
import { CalendarDaysIcon, SparklesIcon, InfoIcon, MapPinIcon, SearchIcon } from "lucide-react";
import { catalogPath } from "../../domain/catalogList";
import type { EventDateRange } from "../../domain/events";
import { EVENTS_MAP_SLUG } from "../../domain/mapCatalog";
import { FilterChip } from "../ui/FilterChip";
import { IconButton } from "../ui/IconButton";
import { SegmentedNav } from "../ui/SegmentedNav";
import { CategoryFilter, type CategoryFilterItem } from "../filters/CategoryFilter";
import { EventCategoryDropdown } from "../filters/EventCategoryDropdown";
import { EventDateFilter } from "../filters/EventDateFilter";
import { SearchBox } from "../filters/SearchBox";
import { MapLogo } from "./MapLogo";

type SearchMode = "brand" | "search";

const mapNavigationItems = [
  { label: "Места", to: "/maps/main", icon: MapPinIcon },
  { label: "Мероприятия", to: `/maps/${EVENTS_MAP_SLUG}`, icon: CalendarDaysIcon }
];

type MapTopControlsProps = {
  query: string;
  logo: string;
  subtitle: string;
  title: string;
  onQueryChange: (value: string) => void;
  onQueryReset: () => void;
  onBackToMain?: (() => void) | undefined;
  isEventsMap?: boolean | undefined;
  showMapNavigation?: boolean;
  onMapNavigate?: (to: string) => void;
  isList?: boolean;
  onAboutOpen: () => void;
  isAboutOpen?: boolean;
  categories: readonly CategoryFilterItem[];
  activeCategories: readonly string[];
  onCategorySelect: (slug: string) => void;
  availableInterests?: readonly CategoryFilterItem[] | undefined;
  activeInterests?: readonly string[] | undefined;
  onInterestToggle?: ((slug: string) => void) | undefined;
  onFiltersReset?: (() => void) | undefined;
  showOnlyNew?: boolean;
  onNewFilterChange?: () => void;
  selectedDateRange?: EventDateRange | null;
  today?: string;
  onDateChange?: (range: EventDateRange | null) => void;
};

function getIsMobileViewport() {
  if (typeof window === "undefined") {
    return false;
  }

  return window.matchMedia("(width < 701px)").matches;
}

function useIsMobileViewport() {
  const [isMobile, setIsMobile] = useState(getIsMobileViewport);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(width < 701px)");
    const handleChange = () => setIsMobile(mediaQuery.matches);

    handleChange();
    mediaQuery.addEventListener("change", handleChange);

    return () => {
      mediaQuery.removeEventListener("change", handleChange);
    };
  }, []);

  return isMobile;
}

type BrandActionsProps = {
  isAboutOpen: boolean;
  onAboutOpen: () => void;
  onSearchOpen?: (() => void) | undefined;
  searchTriggerRef?: Ref<HTMLButtonElement>;
  searchPanelId?: string;
  isSearchOpen?: boolean;
  touchSize?: boolean;
};

function BrandActions({
  isAboutOpen, onAboutOpen, onSearchOpen, searchTriggerRef, searchPanelId, isSearchOpen, touchSize = false
}: BrandActionsProps) {
  const size = touchSize ? "lg" : "sm";

  return (
    <span className={`flex flex-none items-center ${touchSize ? "gap-0.5" : "gap-2"}`}>
      <IconButton size={size} type="button" aria-label="О проекте" aria-pressed={isAboutOpen} isActive={isAboutOpen} onClick={onAboutOpen}>
        <InfoIcon aria-hidden="true" size={18} />
      </IconButton>
      {onSearchOpen ? (
        <IconButton
          ref={searchTriggerRef}
          size={size}
          type="button"
          aria-label={isSearchOpen ? "Свернуть поиск" : "Открыть поиск"}
          aria-expanded={isSearchOpen}
          aria-controls={searchPanelId}
          onClick={onSearchOpen}
        >
          <SearchIcon aria-hidden="true" size={18} />
        </IconButton>
      ) : null}
    </span>
  );
}

function BrandBar({
  isAboutOpen,
  logo,
  onAboutOpen,
  onBack,
  onSearchOpen,
  subtitle,
  title
}: Pick<MapTopControlsProps, "logo" | "onAboutOpen" | "subtitle" | "title"> & {
  isAboutOpen: boolean;
  onBack?: (() => void) | undefined;
  onSearchOpen: () => void;
}) {
  return (
    <MapLogo
      actionSlot={<BrandActions isAboutOpen={isAboutOpen} onAboutOpen={onAboutOpen} onSearchOpen={onSearchOpen} />}
      logoSrc={logo}
      onBack={onBack}
      subtitle={subtitle}
      title={title}
    />
  );
}

function SearchPanel({
  isEventsMap,
  onClose,
  onEscape,
  onQueryChange,
  onQueryReset,
  query
}: Pick<MapTopControlsProps, "isEventsMap" | "onQueryChange" | "onQueryReset" | "query"> & {
  onClose: () => void;
  onEscape: () => void;
}) {
  return (
    <section aria-label="Поиск">
      <SearchBox
        autoFocus
        className="w-full"
        isEventsMap={isEventsMap}
        value={query}
        onChange={onQueryChange}
        onEmptyAction={onClose}
        onEscape={onEscape}
        onReset={onQueryReset}
      />
    </section>
  );
}

export function MapTopControls({
  activeCategories,
  activeInterests = [],
  availableInterests = [],
  categories,
  isAboutOpen = false,
  isEventsMap = false,
  isList = false,
  logo,
  onAboutOpen,
  onBackToMain,
  onCategorySelect,
  onDateChange,
  onFiltersReset,
  onInterestToggle,
  showOnlyNew = false,
  onNewFilterChange,
  selectedDateRange = null,
  today,
  onMapNavigate,
  onQueryChange,
  onQueryReset,
  query,
  showMapNavigation = false,
  subtitle,
  title
}: MapTopControlsProps) {
  const [mobileMode, setMobileMode] = useState<SearchMode>("brand");
  const isMobile = useIsMobileViewport();
  const isMobileSearchOpen = isMobile && mobileMode === "search";
  const searchTriggerRef = useRef<HTMLButtonElement>(null);
  const searchPanelId = useId();

  const openSearch = useCallback(() => {
    setMobileMode("search");
  }, []);

  const closeSearch = useCallback(() => {
    setMobileMode("brand");
    searchTriggerRef.current?.focus();
  }, []);

  const handleEscape = useCallback(() => {
    if (query.trim()) {
      onQueryReset();
      return;
    }

    closeSearch();
  }, [closeSearch, onQueryReset, query]);

  const toggleSearch = () => {
    if (isMobileSearchOpen) {
      if (query.trim()) onQueryReset();
      closeSearch();
      return;
    }

    openSearch();
  };

  const containerClass = showMapNavigation ? "@container w-[900px]" : "w-fit";
  const controlsLayout = isList
    ? "@container relative mx-auto w-full max-w-[932px] shrink-0 px-4 pt-[max(12px,env(safe-area-inset-top))]"
    : `map-top-ui fixed top-[max(16px,env(safe-area-inset-top))] left-[max(16px,env(safe-area-inset-left))] max-w-[min(980px,calc(100vw-476px))] max-[1120px]:max-w-[calc(100vw-32px)] max-[701px]:top-[max(12px,env(safe-area-inset-top))] max-[701px]:right-[max(12px,env(safe-area-inset-right))] max-[701px]:left-[max(12px,env(safe-area-inset-left))] max-[701px]:w-auto max-[701px]:max-w-none ${containerClass}`;
  const navigationItems = isList ? mapNavigationItems.map((item, index) => ({
    ...item,
    to: catalogPath(index === 0 ? "main" : EVENTS_MAP_SLUG, "list"),
    active: index === Number(isEventsMap)
  })) : mapNavigationItems;

  return (
    <div className={`${controlsLayout} z-3 has-[[aria-haspopup=dialog][aria-expanded=true]]:z-6`}>
      <div className="min-w-0 max-w-full">
        {showMapNavigation ? (
          <header className="grid grid-cols-[auto_auto_auto_minmax(0,1fr)] items-center gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-1.5 shadow-[var(--shadow-rest)] @max-[480px]:grid-cols-[auto_minmax(0,1fr)_auto] max-[701px]:grid-cols-[auto_minmax(0,1fr)_auto] max-[701px]:gap-1 max-[701px]:p-1">
            <MapLogo logoSrc={logo} title={title} subtitle={subtitle} variant="header" />
            <SegmentedNav label="Разделы карты" items={navigationItems} onNavigate={onMapNavigate} />
            <BrandActions
              isAboutOpen={isAboutOpen}
              onAboutOpen={onAboutOpen}
              onSearchOpen={isMobile ? toggleSearch : undefined}
              searchTriggerRef={searchTriggerRef}
              searchPanelId={searchPanelId}
              isSearchOpen={isMobileSearchOpen}
              touchSize={isMobile}
            />
            <div
              aria-label="Поиск"
              className="min-w-0 @max-[480px]:col-span-full max-[701px]:col-span-full"
              hidden={isMobile && !isMobileSearchOpen}
              id={searchPanelId}
              role="search"
            >
              <SearchBox
                autoFocus={isMobileSearchOpen}
                isEventsMap={isEventsMap}
                onChange={onQueryChange}
                onEmptyAction={isMobile ? closeSearch : undefined}
                onEscape={isMobile ? handleEscape : undefined}
                onReset={onQueryReset}
                value={query}
                variant="inset"
              />
            </div>
          </header>
        ) : isMobile ? (
          mobileMode === "brand" ? (
            <BrandBar
              isAboutOpen={isAboutOpen}
              logo={logo}
              title={title}
              subtitle={subtitle}
              onAboutOpen={onAboutOpen}
              onBack={onBackToMain}
              onSearchOpen={openSearch}
            />
          ) : (
            <SearchPanel
              isEventsMap={isEventsMap}
              query={query}
              onClose={closeSearch}
              onEscape={handleEscape}
              onQueryChange={onQueryChange}
              onQueryReset={onQueryReset}
            />
          )
        ) : (
          <div className="flex w-full max-w-full items-start gap-3">
            <MapLogo
              actionSlot={<BrandActions isAboutOpen={isAboutOpen} onAboutOpen={onAboutOpen} />}
              className="w-fit min-w-[340px] max-w-[min(470px,calc(100vw-32px))] flex-[0_1_auto] max-[1120px]:max-w-[min(470px,48vw)]"
              logoSrc={logo}
              title={title}
              subtitle={subtitle}
              onBack={onBackToMain}
            />
            <section className="w-[482px] max-w-[482px] min-w-0 flex-[1_1_482px]" aria-label="Поиск">
              <SearchBox isEventsMap={isEventsMap} value={query} onChange={onQueryChange} onReset={onQueryReset} />
            </section>
          </div>
        )}
        <div className={`flex items-center gap-1 ${showMapNavigation ? "mt-0.5" : ""}`}>
          {isEventsMap && isMobile ? (
            <EventCategoryDropdown
              activeCategories={activeCategories}
              activeInterests={activeInterests}
              categories={categories}
              interests={availableInterests}
              onCategorySelect={onCategorySelect}
              onFiltersReset={onFiltersReset}
              onInterestToggle={onInterestToggle}
            />
          ) : (
            <CategoryFilter
              activeCategories={activeCategories}
              activeInterests={activeInterests}
              categories={categories}
              interests={availableInterests}
              isEventsMap={isEventsMap}
              onCategorySelect={onCategorySelect}
              onInterestToggle={onInterestToggle}
            />
          )}
          {isEventsMap && onNewFilterChange ? (
            <FilterChip compact isSelected={showOnlyNew} onClick={onNewFilterChange} aria-label="Новое за последние три дня" title="Добавлено сегодня или за два предыдущих дня">
              <SparklesIcon size={12} aria-hidden="true" /> Новое
            </FilterChip>
          ) : null}
          {isEventsMap && today && onDateChange ? (
            <EventDateFilter value={selectedDateRange} today={today} isMobile={isMobile} onChange={onDateChange} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
