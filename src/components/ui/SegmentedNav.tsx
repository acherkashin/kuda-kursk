import type { LucideIcon } from "lucide-react";
import { Link, matchPath, useLocation } from "react-router";

type SegmentedNavItem = { label: string; to: string; icon: LucideIcon; active?: boolean };

type SegmentedNavProps = {
  label: string;
  items: readonly SegmentedNavItem[];
  onNavigate?: ((to: string) => void) | undefined;
};

export function SegmentedNav({ items, label, onNavigate }: SegmentedNavProps) {
  const { pathname, search, hash } = useLocation();

  return (
    <nav
      aria-label={label}
      className="flex min-w-0 gap-0.5 rounded-xl bg-[var(--color-surface-lower)] p-0.5 @max-[480px]:justify-center max-[701px]:justify-center"
    >
      {items.map(({ icon: Icon, label: itemLabel, to, active = Boolean(matchPath(to, pathname)) }) => (
        <Link
          key={to}
          to={active ? { pathname, search, hash } : to}
          aria-current={active ? "page" : undefined}
          onClick={(event) => {
            if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
              return;
            }

            onNavigate?.(to);
          }}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-transparent px-2.5 text-[13px] font-semibold tracking-[-0.01em] text-[var(--color-text-secondary)] no-underline transition-[background-color,border-color,color] duration-150 hover:text-[var(--color-text)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-accent)] aria-[current=page]:border-[var(--color-line)] aria-[current=page]:bg-[var(--color-surface)] aria-[current=page]:text-[var(--color-accent-strong)] aria-[current=page]:shadow-[var(--shadow-rest)] @max-[480px]:grow @max-[480px]:px-1 @max-[480px]:text-xs max-[701px]:grow max-[701px]:px-1 max-[701px]:text-xs"
        >
          <Icon aria-hidden="true" size={16} className="@max-[600px]:hidden max-[701px]:hidden" />
          {itemLabel}
        </Link>
      ))}
    </nav>
  );
}
