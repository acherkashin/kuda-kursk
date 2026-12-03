import { useEffect, useId, useRef, useState } from "react";
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { formatEventDate } from "../../domain/events";
import { Button } from "../ui/Button";
import { FilterChip } from "../ui/FilterChip";
import { IconButton } from "../ui/IconButton";

type Props = { value: string | null; today: string; isMobile: boolean; onChange: (date: string | null) => void };

const weekDays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const monthFormatter = new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric", timeZone: "UTC" });

function monthStart(date: string) {
  return `${date.slice(0, 7)}-01`;
}

function shiftMonth(date: string, offset: number) {
  const [year, month] = date.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1 + offset, 1)).toISOString().slice(0, 10);
}

export function EventDateFilter({ value, today, isMobile, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => monthStart(value ?? today));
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

  function selectDate(date: string | null) {
    onChange(date);
    closeCalendar();
  }

  const first = new Date(`${month}T00:00:00Z`);
  const offset = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const monthControlSize = isMobile ? "lg" : "sm";
  const panelLayout = isMobile
    ? "right-0 w-[min(21rem,calc(100vw-max(12px,env(safe-area-inset-left))-max(12px,env(safe-area-inset-right))))] max-h-[calc(100dvh-152px-max(12px,env(safe-area-inset-top))-max(12px,env(safe-area-inset-bottom)))] p-2"
    : "left-0 w-72 max-h-[calc(100dvh-9rem)] p-3";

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
        onClick={() => {
          if (!open) setMonth(monthStart(value ?? today));
          setOpen(!open);
        }}
      >
        <CalendarDaysIcon size={13} aria-hidden="true" />
        {value ? formatEventDate(value, isMobile ? "short" : "long") : "Дата"}
      </FilterChip>
      {open ? (
        <div
          id={calendarId}
          ref={calendarRef}
          role="dialog"
          aria-label="Выбор даты мероприятия"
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
          <div className="mt-2 min-h-0 overflow-y-auto overscroll-contain">
            <div className="sticky top-0 grid grid-cols-7 bg-[var(--color-surface)] pb-1 text-center text-xs text-[var(--color-muted)]">
              {weekDays.map((day) => <span key={day}>{day}</span>)}
            </div>
            <div className="grid grid-cols-7">
              {Array.from({ length: offset }, (_, i) => <span key={`blank-${i}`} />)}
              {Array.from({ length: days }, (_, i) => {
                const date = `${month.slice(0, 8)}${String(i + 1).padStart(2, "0")}`;
                return (
                  <button
                    key={date}
                    type="button"
                    disabled={date < today}
                    aria-label={formatEventDate(date)}
                    aria-pressed={date === value}
                    onClick={() => selectDate(date)}
                    className={`rounded-full text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-accent)] disabled:opacity-30 ${isMobile ? "h-11" : "h-9"} ${date === value ? "bg-[var(--color-accent)] text-white" : "hover:bg-[var(--color-accent-soft)]"}`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </div>
          {value ? (
            <div className="mt-2 shrink-0 border-t border-[var(--color-line)] pt-2">
              <Button type="button" size={isMobile ? "md" : "sm"} fullWidth onClick={() => selectDate(null)}>
                Сбросить дату
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
