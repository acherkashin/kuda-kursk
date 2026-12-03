import { type KeyboardEvent, useEffect, useRef } from "react";
import { SearchIcon, XIcon } from "lucide-react";
import { IconButton } from "../ui/IconButton";

type SearchBoxProps = {
  autoFocus?: boolean;
  className?: string;
  emptyActionLabel?: string;
  isEventsMap?: boolean | undefined;
  onEscape?: (() => void) | undefined;
  onEmptyAction?: (() => void) | undefined;
  value: string;
  variant?: "standalone" | "inset";
  onChange: (value: string) => void;
  onReset: () => void;
};

export function SearchBox({
  autoFocus = false,
  className = "",
  emptyActionLabel = "Закрыть поиск",
  isEventsMap = false,
  onEmptyAction,
  onEscape,
  variant = "standalone",
  value,
  onChange,
  onReset
}: SearchBoxProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const hasValue = value.trim().length > 0;
  const showAction = hasValue || Boolean(onEmptyAction);
  const actionLabel = hasValue ? "Сбросить поиск" : emptyActionLabel;
  const handleAction = hasValue ? onReset : onEmptyAction;
  const surfaceClass = variant === "inset"
    ? "h-11 border-transparent bg-[var(--color-surface-lower)]"
    : "h-12 border-[var(--color-line)] bg-[var(--color-surface)] shadow-[var(--shadow-rest)]";
  const placePlaceholder = variant === "inset" ? "Поиск по местам" : "Найти место, улицу или район...";
  const eventPlaceholder = variant === "inset" ? "Поиск по мероприятиям" : "Найти мероприятие или площадку...";

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onEscape?.();
    }
  };

  return (
    <div
      className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border px-3 text-[15px] text-[var(--color-muted)] transition-[box-shadow,border-color] duration-150 focus-within:border-[var(--color-accent)] focus-within:shadow-[var(--shadow-focus)] max-[520px]:gap-2 max-[520px]:px-2.5 ${surfaceClass} ${className}`}
    >
      <SearchIcon aria-hidden="true" size={18} />
      <input
        ref={inputRef}
        className="min-w-0 border-0 bg-transparent text-[16px] text-[var(--color-text)] outline-0 placeholder:text-[var(--color-muted)]"
        aria-label={isEventsMap ? "Поиск мероприятий" : "Поиск мест"}
        role="searchbox"
        type="text"
        value={value}
        placeholder={isEventsMap ? eventPlaceholder : placePlaceholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
      />
      {showAction ? (
        <IconButton type="button" aria-label={actionLabel} onClick={handleAction}>
          <XIcon aria-hidden="true" size={17} strokeWidth={2.2} />
        </IconButton>
      ) : null}
    </div>
  );
}
