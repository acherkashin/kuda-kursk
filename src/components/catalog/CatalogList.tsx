import { ChevronRightIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { catalogListSubtitle, type catalogListEntries } from "../../domain/catalogList";
import { getPlaceId, getPlaceName, type PlaceFeature } from "../../domain/places";
import { resolvePublicPath } from "../../services/publicPath";
import { ButtonLink } from "../ui/ButtonLink";

type CatalogListProps = {
  title: string;
  entries: ReturnType<typeof catalogListEntries>;
  state: "loading" | "ready" | "error";
  summary?: ReactNode;
  emptyCategoryHref?: string | undefined;
  emptyCategoryLabel?: string;
  detailsOpen: boolean;
  onSelect: (place: PlaceFeature) => void;
  getHref: (place: PlaceFeature) => string;
};

export function CatalogList({ title, entries, state, summary, emptyCategoryHref, emptyCategoryLabel = "Все места", detailsOpen, onSelect, getHref }: CatalogListProps) {
  const scrollContainer = useRef<HTMLElement>(null);
  const selection = useRef<{ link: HTMLAnchorElement; scrollTop: number } | null>(null);

  useEffect(() => {
    if (!detailsOpen && selection.current) {
      const { link, scrollTop } = selection.current;
      if (scrollContainer.current) scrollContainer.current.scrollTop = scrollTop;
      link.focus({ preventScroll: true });
      selection.current = null;
    }
  }, [detailsOpen]);

  return (
    <section ref={scrollContainer} aria-labelledby="catalog-heading" aria-busy={state === "loading"} inert={detailsOpen} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="mx-auto w-full max-w-[932px] px-4 pt-1 pb-3 sm:pt-2">
        <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1">
          <h1 id="catalog-heading" className="text-2xl leading-tight font-bold tracking-tight text-[var(--color-text)] sm:text-3xl">{title}</h1>
          {state === "ready" && summary ? (
            <div aria-live="polite" className={entries.length ? "max-w-36 text-right sm:max-w-none" : "col-span-full"}>
              {summary}
            </div>
          ) : null}
        </div>
        {state === "loading" ? <p role="status" className="text-sm text-[var(--color-text-secondary)]">Загрузка…</p> : null}
        {state === "ready" ? (
          <>
            {entries.length ? (
              <ul className="divide-y divide-[var(--color-line)] overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]">
                {entries.map(({ place, date }) => {
                  const name = getPlaceName(place);
                  const { image, mapThumbnail } = place.properties.balloonContent;
                  const subtitle = catalogListSubtitle(place, date);
                  return (
                    <li key={getPlaceId(place)}>
                      <a
                        className="flex min-h-16 items-center gap-3 px-3 py-2 text-[var(--color-text)] no-underline transition-colors hover:bg-[var(--color-surface-lower)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-accent)] sm:gap-4 sm:px-4"
                        href={getHref(place)}
                        onClick={(event) => {
                          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                          event.preventDefault();
                          selection.current = { link: event.currentTarget, scrollTop: scrollContainer.current?.scrollTop ?? 0 };
                          onSelect(place);
                        }}
                      >
                        {mapThumbnail || image ? <img src={resolvePublicPath(mapThumbnail || image)} alt="" width={56} height={56} loading="lazy" decoding="async" className="size-12 flex-none rounded-lg object-cover sm:size-14" /> : null}
                        <span className="min-w-0 flex-1">
                          <span className="block leading-snug font-semibold">{name}</span>
                          {subtitle ? <span className="mt-0.5 block text-sm text-[var(--color-muted)]">{subtitle}</span> : null}
                        </span>
                        <ChevronRightIcon size={18} aria-hidden="true" className="flex-none text-[var(--color-muted)]" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {emptyCategoryHref ? (
              <ButtonLink href={emptyCategoryHref}>{emptyCategoryLabel}</ButtonLink>
            ) : null}
          </>
        ) : null}
      </div>
    </section>
  );
}
