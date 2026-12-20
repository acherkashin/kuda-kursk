import { useCallback, useEffect, useRef, useState } from "react";
import { isEventCategorySlug } from "../../domain/events";
import { EventCategoryEmoji } from "../ui/EventCategoryEmoji";
import { EventInterestEmoji } from "../ui/EventInterestEmoji";
import { FilterChip } from "../ui/FilterChip";

export type CategoryFilterItem = {
  slug: string;
  label: string;
};

type CategoryFilterProps = {
  activeCategories: readonly string[];
  categories: readonly CategoryFilterItem[];
  isEventsMap?: boolean;
  onCategorySelect: (slug: string) => void;
  interests?: readonly CategoryFilterItem[] | undefined;
  activeInterests?: readonly string[] | undefined;
  onInterestToggle?: ((slug: string) => void) | undefined;
};

export function CategoryFilter({
  activeCategories,
  categories,
  isEventsMap = false,
  onCategorySelect,
  interests = [],
  activeInterests = [],
  onInterestToggle
}: CategoryFilterProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollForward, setCanScrollForward] = useState(false);

  const updateOverflowState = useCallback(() => {
    const scrollContainer = scrollRef.current;

    if (!scrollContainer) {
      return;
    }

    const remainingScroll = scrollContainer.scrollWidth - scrollContainer.clientWidth - scrollContainer.scrollLeft;
    setCanScrollForward(remainingScroll > 1);
  }, []);

  useEffect(() => {
    updateOverflowState();

    const scrollContainer = scrollRef.current;
    if (!scrollContainer) {
      return;
    }

    const resizeObserver = new ResizeObserver(updateOverflowState);
    resizeObserver.observe(scrollContainer);

    return () => resizeObserver.disconnect();
  }, [categories, updateOverflowState]);

  if (categories.length === 0) {
    return null;
  }

  return (
    <nav className="relative min-w-0 max-w-full" aria-label={isEventsMap ? "Категории мероприятий" : "Категории мест"} data-testid="category-filter">
      <div
        ref={scrollRef}
        className={`flex h-11 max-w-full touch-pan-x items-center overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${isEventsMap ? "gap-1" : "gap-1.5"}`}
        onScroll={updateOverflowState}
      >
        {categories.map(({ slug, label }) => {
          const showEmoji = isEventsMap && isEventCategorySlug(slug);

          return (
            <FilterChip
              compact={showEmoji}
              key={slug}
              isSelected={activeCategories.includes(slug)}
              onClick={() => onCategorySelect(slug)}
              onFocus={(event) => {
                if (event.currentTarget.matches(":focus-visible")) {
                  event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                }
              }}
            >
              {showEmoji ? <EventCategoryEmoji slug={slug} /> : null}
              {label}
            </FilterChip>
          );
        })}
        {interests.map(({ slug, label }) => (
          <FilterChip
            compact
            key={slug}
            isSelected={activeInterests.includes(slug)}
            onClick={() => onInterestToggle?.(slug)}
            onFocus={(event) => {
              if (event.currentTarget.matches(":focus-visible")) {
                event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
              }
            }}
          >
            <EventInterestEmoji slug={slug} />
            {label}
          </FilterChip>
        ))}
      </div>
      {canScrollForward ? (
        <span
          className="pointer-events-none absolute top-0 right-0 h-11 w-7 bg-gradient-to-l from-[var(--color-page)] to-transparent"
          aria-hidden="true"
        />
      ) : null}
    </nav>
  );
}
