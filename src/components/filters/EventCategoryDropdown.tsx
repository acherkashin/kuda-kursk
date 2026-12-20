import { useEffect, useId, useRef, useState } from "react";
import { ChevronDownIcon } from "lucide-react";
import { Button } from "../ui/Button";
import { EventCategoryEmoji } from "../ui/EventCategoryEmoji";
import { EventInterestEmoji } from "../ui/EventInterestEmoji";
import { FilterChip } from "../ui/FilterChip";
import type { CategoryFilterItem } from "./CategoryFilter";

type Props = {
  activeCategories: readonly string[];
  categories: readonly CategoryFilterItem[];
  onCategorySelect: (slug: string) => void;
  interests?: readonly CategoryFilterItem[] | undefined;
  activeInterests?: readonly string[] | undefined;
  onInterestToggle?: ((slug: string) => void) | undefined;
  onFiltersReset?: (() => void) | undefined;
};

export function EventCategoryDropdown({
  activeCategories,
  categories,
  onCategorySelect,
  interests = [],
  activeInterests = [],
  onInterestToggle,
  onFiltersReset
}: Props) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const selectedCategories = categories.filter(({ slug }) => activeCategories.includes(slug));
  const selectedInterests = interests.filter(({ slug }) => activeInterests.includes(slug));
  const selectedItems = [...selectedCategories, ...selectedInterests];
  const selectedLabels = selectedItems.map(({ label }) => label);
  const singleItem = selectedItems.length === 1 ? selectedItems[0] : null;

  useEffect(() => {
    if (!open) return;

    function dismissOutside(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }

    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [open]);

  if (!categories.length && !interests.length) return null;

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <div
      className="relative"
      ref={containerRef}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.stopPropagation();
          close();
        }
      }}
    >
      <FilterChip
        ref={triggerRef}
        aria-label={selectedLabels.length
          ? `Категории мероприятий, выбрано: ${selectedLabels.join(", ")}`
          : "Категории мероприятий"}
        aria-expanded={open}
        aria-controls={panelId}
        compact={selectedItems.length > 0}
        isSelected={selectedItems.length > 0}
        onClick={() => setOpen(!open)}
      >
        {singleItem ? (
          categories.some(({ slug }) => slug === singleItem.slug)
            ? <EventCategoryEmoji slug={singleItem.slug} />
            : <EventInterestEmoji slug={singleItem.slug} />
        ) : null}
        {singleItem ? singleItem.label : selectedLabels.length ? `Категории · ${selectedLabels.length}` : "Категории"}
        <ChevronDownIcon size={13} aria-hidden="true" />
      </FilterChip>
      <nav
        id={panelId}
        aria-label="Категории мероприятий"
        data-testid="category-filter"
        className="absolute top-full left-0 z-10 max-h-[45dvh] space-y-0.5 overflow-y-auto overscroll-contain rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-1 shadow-[var(--shadow-panel)]"
        hidden={!open}
      >
        {selectedLabels.length ? (
          <Button
            type="button"
            fullWidth
            className="whitespace-nowrap"
            variant="secondary"
            onClick={() => {
              onFiltersReset?.();
              close();
            }}
          >
            Сбросить фильтры
          </Button>
        ) : null}
        {categories.map(({ slug, label }) => {
          const isSelected = activeCategories.includes(slug);
          return (
            <Button
              key={slug}
              type="button"
              fullWidth
              className="whitespace-nowrap"
              aria-pressed={isSelected}
              variant={isSelected ? "accent-soft" : "secondary"}
              onClick={() => onCategorySelect(slug)}
            >
              <span className="flex w-full items-center gap-2 text-left">
                <EventCategoryEmoji slug={slug} />
                {label}
              </span>
            </Button>
          );
        })}
        {interests.map(({ slug, label }) => {
          const isSelected = activeInterests.includes(slug);
          return (
            <Button
              key={slug}
              type="button"
              fullWidth
              className="whitespace-nowrap"
              aria-pressed={isSelected}
              variant={isSelected ? "accent-soft" : "secondary"}
              onClick={() => onInterestToggle?.(slug)}
            >
              <span className="flex w-full items-center gap-2 text-left">
                <EventInterestEmoji slug={slug} />
                {label}
              </span>
            </Button>
          );
        })}
      </nav>
    </div>
  );
}
