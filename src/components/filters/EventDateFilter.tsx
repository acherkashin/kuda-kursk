import { useEffect, useRef, useState } from "react";
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, XIcon } from "lucide-react";
import { formatEventDate } from "../../domain/events";
import { FilterChip } from "../ui/FilterChip";
import { IconButton } from "../ui/IconButton";

type Props = { value: string | null; today: string; isMobile: boolean; onChange: (date: string | null) => void };

function monthStart(date: string) { return `${date.slice(0, 7)}-01`; }
function shiftMonth(date: string, offset: number) {
  const [year, month] = date.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1 + offset, 1)).toISOString().slice(0, 10);
}

export function EventDateFilter({ value, today, isMobile, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => monthStart(value ?? today));
  const containerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) { if (!containerRef.current?.contains(event.target as Node)) setOpen(false); }
    function escape(event: KeyboardEvent) { if (event.key === "Escape") { setOpen(false); containerRef.current?.querySelector("button")?.focus(); } }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", dismiss); document.removeEventListener("keydown", escape); };
  }, [open]);
  const first = new Date(`${month}T00:00:00Z`);
  const offset = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const heading = new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric", timeZone: "UTC" }).format(first);
  return (
    <div className="relative flex shrink-0 items-center" ref={containerRef}>
      <div className="relative [&:has(input:focus-visible)_button>span]:outline-2 [&:has(input:focus-visible)_button>span]:outline-offset-2 [&:has(input:focus-visible)_button>span]:outline-[var(--color-accent)]">
        <FilterChip isSelected={!!value} onClick={() => { if (!isMobile) { setMonth(monthStart(value ?? today)); setOpen(!open); } }} aria-expanded={isMobile ? undefined : open} aria-hidden={isMobile || undefined} tabIndex={isMobile ? -1 : undefined}>
          <CalendarDaysIcon size={13} aria-hidden="true" />{value ? formatEventDate(value) : "Дата"}
        </FilterChip>
        {isMobile ? <input aria-label="Выбрать дату мероприятия" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" type="date" min={today} value={value ?? ""} onClick={(event) => { if (typeof event.currentTarget.showPicker === "function") event.currentTarget.showPicker(); }} onChange={(event) => onChange(event.target.value || null)} /> : null}
      </div>
      {value ? <IconButton size="sm" type="button" aria-label="Сбросить дату" onClick={() => { onChange(null); setOpen(false); }}><XIcon size={14} /></IconButton> : null}
      {!isMobile && open ? (
        <div role="dialog" aria-label="Выбор даты мероприятия" className="absolute top-full right-0 z-10 w-72 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3 shadow-[var(--shadow-panel)]">
          <div className="flex items-center justify-between">
            <IconButton size="sm" aria-label="Предыдущий месяц" disabled={month <= monthStart(today)} onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeftIcon size={16} /></IconButton>
            <span className="text-sm font-semibold capitalize" aria-live="polite">{heading}</span>
            <IconButton size="sm" aria-label="Следующий месяц" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRightIcon size={16} /></IconButton>
          </div>
          <div className="mt-2 grid grid-cols-7 text-center text-xs text-[var(--color-muted)]">{["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((day) => <span key={day}>{day}</span>)}</div>
          <div className="mt-1 grid grid-cols-7">{Array.from({ length: offset }, (_, i) => <span key={`blank-${i}`} />)}{Array.from({ length: days }, (_, i) => {
            const date = `${month.slice(0, 8)}${String(i + 1).padStart(2, "0")}`;
            return <button key={date} type="button" disabled={date < today} aria-label={formatEventDate(date)} aria-pressed={date === value} onClick={() => { onChange(date); setOpen(false); }} className={`h-9 rounded-full text-sm focus-visible:outline-2 focus-visible:outline-[var(--color-accent)] disabled:opacity-30 ${date === value ? "bg-[var(--color-accent)] text-white" : "hover:bg-[var(--color-accent-soft)]"}`}>{i + 1}</button>;
          })}</div>
        </div>
      ) : null}
    </div>
  );
}
