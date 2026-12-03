import { useCallback, useEffect, useRef, useState } from "react";
import { isEventCategorySlug, type EventCategorySlug } from "../../domain/events";
import { FilterChip } from "../ui/FilterChip";

const eventCategoryEmoji = {
  sport: "🏅",
  restaurant: "🍽️",
  culture: "🎭",
  excursion: "🧭"
} satisfies Record<EventCategorySlug, string>;

export type CategoryFilterItem = {
  slug: string;
  label: string;
};

type CategoryFilterProps = {
  activeCategory: string | null;
  categories: readonly CategoryFilterItem[];
  isEventsMap?: boolean;
  onCategorySelect: (slug: string) => void;
};

export function CategoryFilter({ activeCategory, categories, isEventsMap = false, onCategorySelect }: CategoryFilterProps) {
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
          const emoji = isEventsMap && isEventCategorySlug(slug) ? eventCategoryEmoji[slug] : undefined;

          return (
            <FilterChip
              compact={Boolean(emoji)}
              key={slug}
              isSelected={activeCategory === slug}
              onClick={() => onCategorySelect(slug)}
              onFocus={(event) => {
                if (event.currentTarget.matches(":focus-visible")) {
                  event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                }
              }}
            >
              {emoji ? <span aria-hidden="true">{emoji}</span> : null}
              {label}
            </FilterChip>
          );
        })}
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
