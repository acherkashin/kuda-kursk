type ResultsSummaryProps = {
  count: number;
  total: number;
  isFiltered: boolean;
  isEventsMap?: boolean;
  isList?: boolean;
  emptyCategory?: boolean;
  dateFilter?: "day" | "range" | undefined;
  hasOtherFilters?: boolean;
  newFilter?: boolean;
  onNewReset?: () => void;
  onDateReset?: () => void;
};

function pluralizeCount(count: number, labels: readonly [string, string, string]): string {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) {
    return `${count} ${labels[0]}`;
  }

  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} ${labels[1]}`;
  }

  return `${count} ${labels[2]}`;
}

export function ResultsSummary({ count, total, isFiltered, isEventsMap = false, isList = false, emptyCategory = false, dateFilter, hasOtherFilters = false, newFilter = false, onNewReset, onDateReset }: ResultsSummaryProps) {
  const label = pluralizeCount(count, isEventsMap ? ["мероприятие", "мероприятия", "мероприятий"] : ["место", "места", "мест"]);
  const noUpcomingEvents = isEventsMap && total === 0;
  const emptyLabel = isEventsMap ? "В категории пока нет предстоящих мероприятий" : "В категории пока нет мест";
  const countText = isFiltered ? `${label} из ${total}` : isList ? label : `${label} на карте`;
  const dateContext = dateFilter === "range" ? "В этот период" : "На эту дату";
  const noEventsMessage = `${dateContext}${hasOtherFilters ? " с выбранными фильтрами" : ""} событий не найдено`;

  const appearance = isList
    ? "space-y-1 text-xs"
    : "flex flex-wrap items-center gap-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-[13px] shadow-[var(--shadow-rest)]";

  return (
    <div
      className={`font-semibold text-[var(--color-text-secondary)] tabular-nums ${appearance}`}
      data-testid="results-summary"
    >
      {isList ? null : <span className={`h-2 w-2 rounded-full ${isFiltered ? "bg-[var(--color-accent)]" : "bg-[var(--color-text)]"}`} aria-hidden="true" />}
      <span className={isList ? undefined : "whitespace-nowrap"}>{emptyCategory ? emptyLabel : noUpcomingEvents && !dateFilter ? "Предстоящих мероприятий пока нет" : countText}</span>
      {count === 0 && !emptyCategory && (!noUpcomingEvents || dateFilter) ? (
        <div className={`font-bold text-[var(--color-text)] ${isList ? "" : "basis-full px-4"}`} data-testid="empty-results">
          {newFilter ? "Новых событий за три дня не найдено" : dateFilter ? noEventsMessage : "Ничего не нашлось"}
          {newFilter && onNewReset ? <button type="button" className="ml-2 underline focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]" onClick={onNewReset}>Сбросить «Новое»</button> : null}
          {dateFilter && onDateReset ? <button type="button" className="ml-2 underline focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]" onClick={onDateReset}>Сбросить дату</button> : null}
        </div>
      ) : null}
    </div>
  );
}
