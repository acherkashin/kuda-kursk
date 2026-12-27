import { useEffect, useId, useRef, useState } from "react";
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { formatEventDate, type EventDateRange } from "../../domain/events";
import { Button } from "../ui/Button";
import { FilterChip } from "../ui/FilterChip";
import { IconButton } from "../ui/IconButton";

type Props = { value: EventDateRange | null; today: string; isMobile: boolean; onChange: (range: EventDateRange | null) => void };

const weekDays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const monthFormatter = new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric", timeZone: "UTC" });
const rangeFormatter = new Intl.DateTimeFormat("ru-RU", { month: "short", day: "numeric", timeZone: "UTC" });
const rangeWithYearFormatter = new Intl.DateTimeFormat("ru-RU", { month: "short", day: "numeric", year: "2-digit", timeZone: "UTC" });

function rangeLabel({ start, end }: EventDateRange) {
  const formatter = start.slice(0, 4) === end.slice(0, 4) ? rangeFormatter : rangeWithYearFormatter;
  return formatter.formatRange(new Date(`${start}T00:00:00Z`), new Date(`${end}T00:00:00Z`));
}

function monthStart(date: string) {
  return `${date.slice(0, 7)}-01`;
}

function shiftMonth(date: string, offset: number) {
  const [year, month] = date.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1 + offset, 1)).toISOString().slice(0, 10);
}

export function EventDateFilter({ value, today, isMobile, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => monthStart(value?.start ?? today));
  const [draft, setDraft] = useState(value);
  const [anchor, setAnchor] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const calendarRef = useRef<HTMLDivElement>(null);
  const calendarId = useId();

  useEffect(() => {
    if (!open) return;

    calendarRef.current?.focus({ preventScroll: true });
    function dismissOutside(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }

    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [open]);

  function closeCalendar() {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  }

  function applyRange(range: EventDateRange | null) {
    onChange(range);
    closeCalendar();
  }

  function selectDay(date: string) {
    if (anchor && anchor >= today) {
      setDraft(anchor <= date ? { start: anchor, end: date } : { start: date, end: anchor });
      setAnchor(null);
    } else {
      setDraft({ start: date, end: date });
      setAnchor(date);
    }
  }

  const isRange = value !== null && value.start !== value.end;
  const label = isRange ? rangeLabel(value) : value ? formatEventDate(value.start, isMobile ? "short" : "long") : "Дата";
  const hint = anchor
    ? "Выберите второй день для диапазона"
    : draft && draft.start !== draft.end ? rangeLabel(draft) : "Выберите день или две даты";
  const first = new Date(`${month}T00:00:00Z`);
  const offset = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const monthControlSize = isMobile ? "lg" : "sm";
  const panelLayout = isMobile
    ? "right-0 w-[min(21rem,calc(100vw-max(12px,env(safe-area-inset-left))-max(12px,env(safe-area-inset-right))))] max-h-[calc(100dvh-152px-max(12px,env(safe-area-inset-top))-max(12px,env(safe-area-inset-bottom)))] p-2"
    : "left-0 w-72 max-h-[calc(100dvh-9rem)] p-3 max-[960px]:right-0 max-[960px]:left-auto";

  return (
    <div
      className={`relative flex shrink-0 items-center ${isMobile ? "ml-auto" : ""}`}
      ref={containerRef}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.stopPropagation();
          closeCalendar();
        }
      }}
    >
      <FilterChip
        ref={triggerRef}
        isSelected={!!value}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? calendarId : undefined}
        aria-label={isRange ? `Диапазон дат: с ${formatEventDate(value.start)} по ${formatEventDate(value.end)}` : undefined}
        onClick={() => {
          if (!open) {
            setMonth(monthStart(value?.start ?? today));
            setDraft(value);
            setAnchor(null);
          }
          setOpen(!open);
        }}
      >
        <CalendarDaysIcon size={13} aria-hidden="true" />
        {label}
      </FilterChip>
      {open ? (
        <div
          id={calendarId}
          ref={calendarRef}
          role="dialog"
          aria-label="Выбор даты мероприятия"
          aria-describedby={`${calendarId}-hint`}
          tabIndex={-1}
          className={`absolute top-full z-10 flex flex-col rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-[var(--shadow-panel)] focus:outline-none ${panelLayout}`}
        >
          <div className="flex shrink-0 items-center justify-between">
            <IconButton size={monthControlSize} aria-label="Предыдущий месяц" disabled={month <= monthStart(today)} onClick={() => setMonth(shiftMonth(month, -1))}>
              <ChevronLeftIcon size={16} aria-hidden="true" />
            </IconButton>
            <span className="text-sm font-semibold capitalize" aria-live="polite">{monthFormatter.format(first)}</span>
            <IconButton size={monthControlSize} aria-label="Следующий месяц" onClick={() => setMonth(shiftMonth(month, 1))}>
              <ChevronRightIcon size={16} aria-hidden="true" />
            </IconButton>
          </div>
          <p id={`${calendarId}-hint`} className="mt-1 shrink-0 text-center text-xs text-[var(--color-muted)]" aria-live="polite">
            {hint}
          </p>
          <div className="mt-2 min-h-0 overflow-y-auto overscroll-contain">
            <div className="sticky top-0 grid grid-cols-7 bg-[var(--color-surface)] pb-1 text-center text-xs text-[var(--color-muted)]">
              {weekDays.map((day) => <span key={day}>{day}</span>)}
            </div>
            <div className="grid grid-cols-7">
              {Array.from({ length: offset }, (_, i) => <span key={`blank-${i}`} />)}
              {Array.from({ length: days }, (_, i) => {
                const date = `${month.slice(0, 8)}${String(i + 1).padStart(2, "0")}`;
                const isSelected = draft !== null && date >= draft.start && date <= draft.end;
                const isBoundary = date === draft?.start || date === draft?.end;
                const selectionClass = isBoundary
                  ? "bg-[var(--color-accent)] text-white"
                  : isSelected
                    ? "bg-[var(--color-accent-soft)] text-[var(--color-accent-strong)]"
                    : "hover:bg-[var(--color-accent-soft)]";
                return (
                  <button
                    key={date}
                    type="button"
                    disabled={date < today}
                    aria-label={formatEventDate(date)}
                    aria-pressed={isSelected}
                    onClick={() => selectDay(date)}
                    className={`rounded-full text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-accent)] disabled:opacity-30 ${isMobile ? "h-11" : "h-9"} ${selectionClass}`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="mt-2 flex shrink-0 gap-2 border-t border-[var(--color-line)] pt-2">
            {value ? (
              <Button type="button" size={isMobile ? "md" : "sm"} className="flex-1" onClick={() => applyRange(null)}>
                Сбросить дату
              </Button>
            ) : null}
            <Button
              type="button"
              size={isMobile ? "md" : "sm"}
              variant="accent"
              className="flex-1 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!draft || draft.start < today}
              onClick={() => applyRange(draft)}
            >
              Применить
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
