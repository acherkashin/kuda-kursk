export function NewEventBadge({ marker = false }: { marker?: boolean }) {
  return (
    <span className={`inline-flex w-fit flex-none items-center rounded-full font-semibold whitespace-nowrap ${marker
      ? "absolute -right-1 bottom-0 border border-white bg-[var(--color-accent)] px-1 text-[9px] leading-3 text-white shadow-sm"
      : "bg-[var(--color-accent-soft)] px-1.5 py-0.5 text-[10px] leading-tight text-[var(--color-accent-strong)]"}`}>
      Новое
    </span>
  );
}
