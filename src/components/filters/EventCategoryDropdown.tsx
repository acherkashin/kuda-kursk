import { useEffect, useId, useRef, useState } from "react";
import { ChevronDownIcon } from "lucide-react";
import { Button } from "../ui/Button";
import { EventCategoryEmoji } from "../ui/EventCategoryEmoji";
import { FilterChip } from "../ui/FilterChip";
import type { CategoryFilterItem } from "./CategoryFilter";

type Props = {
  activeCategory: string | null;
  categories: readonly CategoryFilterItem[];
  onCategorySelect: (slug: string) => void;
};

export function EventCategoryDropdown({ activeCategory, categories, onCategorySelect }: Props) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const selected = categories.find(({ slug }) => slug === activeCategory);

  useEffect(() => {
    if (!open) return;

    function dismissOutside(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }

    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [open]);

  if (!categories.length) return null;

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
        aria-label={selected ? `Категории мероприятий, выбрано: ${selected.label}` : "Категории мероприятий"}
        aria-expanded={open}
        aria-controls={panelId}
        compact={!!selected}
        isSelected={!!selected}
        onClick={() => setOpen(!open)}
      >
        <EventCategoryEmoji slug={selected?.slug} />
        {selected?.label ?? "Категории"}
        <ChevronDownIcon size={13} aria-hidden="true" />
      </FilterChip>
      <nav
        id={panelId}
        aria-label="Категории мероприятий"
        data-testid="category-filter"
        className="absolute top-full left-0 z-10 max-h-[45dvh] space-y-0.5 overflow-y-auto overscroll-contain rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-1 shadow-[var(--shadow-panel)]"
        hidden={!open}
      >
        {[{ slug: null, label: "Все категории" }, ...categories].map(({ slug, label }) => {
          const isSelected = slug === activeCategory;
          return (
            <Button
              key={slug ?? "all"}
              type="button"
              fullWidth
              className="whitespace-nowrap"
              aria-pressed={isSelected}
              variant={isSelected ? "accent-soft" : "secondary"}
              onClick={() => {
                const categoryToToggle = slug ?? activeCategory;
                if (!isSelected && categoryToToggle) onCategorySelect(categoryToToggle);
                close();
              }}
            >
              <span className="flex w-full items-center gap-2 text-left">
                <EventCategoryEmoji slug={slug} />
                {label}
              </span>
            </Button>
          );
        })}
      </nav>
    </div>
  );
}
