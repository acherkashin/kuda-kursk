type ResultsSummaryProps = {
  count: number;
  total: number;
  isFiltered: boolean;
  isEventsMap?: boolean;
  hasDateFilter?: boolean;
  hasOtherFilters?: boolean;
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

export function ResultsSummary({ count, total, isFiltered, isEventsMap = false, hasDateFilter = false, hasOtherFilters = false, onDateReset }: ResultsSummaryProps) {
  const label = pluralizeCount(count, isEventsMap ? ["мероприятие", "мероприятия", "мероприятий"] : ["место", "места", "мест"]);
  const noUpcomingEvents = isEventsMap && total === 0;
  const countText = isFiltered ? `${label} из ${total}` : `${label} на карте`;

  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-[13px] font-semibold text-[var(--color-text-secondary)] shadow-[var(--shadow-rest)] tabular-nums"
      data-testid="results-summary"
    >
      <span className={`h-2 w-2 rounded-full ${isFiltered ? "bg-[var(--color-accent)]" : "bg-[var(--color-text)]"}`} aria-hidden="true" />
      <span className="whitespace-nowrap">{noUpcomingEvents && !hasDateFilter ? "Предстоящих мероприятий пока нет" : countText}</span>
      {count === 0 && (!noUpcomingEvents || hasDateFilter) ? (
        <div className="basis-full px-4 font-bold text-[var(--color-text)]" data-testid="empty-results">
          {hasDateFilter ? (hasOtherFilters ? "На эту дату с выбранными фильтрами событий не найдено" : "На эту дату событий не найдено") : "Ничего не нашлось"}
          {hasDateFilter && onDateReset ? <button type="button" className="ml-2 underline focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]" onClick={onDateReset}>Сбросить дату</button> : null}
        </div>
      ) : null}
    </div>
  );
}
