import { useEffect, useRef, useState } from "react";
import "../../styles/place-editorial-font.css";
import { CalendarDaysIcon, CheckIcon, CopyIcon, MapIcon, MessageCircleWarningIcon, XIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { formatEventDate } from "../../domain/events";
import { buildFeedbackUrl } from "../../domain/feedbackLinks";
import { buildPlaceDetails } from "../../domain/placeDetails";
import type { PlaceFeature } from "../../domain/places";
import { buildRouteLinks, type RouteLink } from "../../domain/routeLinks";
import { ButtonLink } from "../ui/ButtonLink";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { EventParticipationDetails } from "./EventParticipationDetails";
import { ExternalLinks, hasRenderableExternalLinks } from "./ExternalLinks";
import { PlacePhotoGallery } from "./PlacePhotoGallery";
import { PlaceTip } from "./PlaceTip";
import { RouteActions } from "./RouteActions";

type PlaceDetailsPanelProps = {
  place: PlaceFeature | null;
  onClose: () => void;
  eventPageHref?: string | undefined;
  focusOnOpen?: boolean;
  onRouteOpen: (provider: RouteLink["provider"]) => void;
  onExternalLinkOpen: (kind: string) => void;
  onBookingOpen?: (() => void) | undefined;
  onOpenMap: (slug: string) => void;
};

type CoordinatesCopyStatus = "idle" | "copied" | "fallback";

function splitDescriptionParagraphs(description: string): string[] {
  return description
    .trim()
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/g)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

function usePanelLayout() {
  if (typeof window === "undefined") {
    return "side-panel";
  }

  return window.matchMedia("(max-width: 700px)").matches ? "drawer" : "side-panel";
}

function PlaceFeedbackLink({ placeId, placeName }: { placeId: string | number; placeName: string }) {
  return (
    <footer className="mt-1 flex justify-end border-t border-[var(--color-line)] pt-3">
      <a
        className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium text-[var(--color-muted)] no-underline transition-[background-color,color,transform] duration-150 hover:bg-[var(--color-surface-lower)] hover:text-[var(--color-text-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] active:scale-[0.98]"
        href={buildFeedbackUrl({ source: "place_card", place: { id: placeId, name: placeName } })}
        target="_blank"
        rel="noreferrer"
        aria-label={`Сообщить о проблеме с местом «${placeName}»`}
      >
        <MessageCircleWarningIcon aria-hidden="true" size={15} strokeWidth={1.9} />
        <span>Нашли ошибку?</span>
      </a>
    </footer>
  );
}

export function PlaceDetailsPanel({ place, onClose, eventPageHref, focusOnOpen = false, onRouteOpen, onExternalLinkOpen, onBookingOpen, onOpenMap }: PlaceDetailsPanelProps) {
  const reduceMotion = useReducedMotion();
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (focusOnOpen && place?.id !== undefined) panelRef.current?.focus({ preventScroll: true });
  }, [focusOnOpen, place?.id]);
  const layout = usePanelLayout();
  const [coordinatesCopyStatus, setCoordinatesCopyStatus] = useState<CoordinatesCopyStatus>("idle");
  const copyStatusResetTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyStatusResetTimer.current !== null) {
        window.clearTimeout(copyStatusResetTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    if (copyStatusResetTimer.current !== null) {
      window.clearTimeout(copyStatusResetTimer.current);
      copyStatusResetTimer.current = null;
    }

    setCoordinatesCopyStatus("idle");
  }, [place?.id]);

  if (!place) {
    return null;
  }

  const viewModel = buildPlaceDetails(place);
  const descriptionParagraphs = splitDescriptionParagraphs(viewModel.description);
  const [longitude, latitude] = place.geometry.coordinates;
  const routeLinks = buildRouteLinks({ longitude, latitude });
  const hasPhotos = viewModel.photos.length > 0;
  const showLocationRow = viewModel.routable && viewModel.address.trim().length > 0;
  const hasContentAfterLocationRow =
    Boolean(viewModel.tip) || Boolean(viewModel.mapLink) || hasRenderableExternalLinks(viewModel.links);
  const locationRowDividerClass = hasContentAfterLocationRow ? "border-y" : "border-t";
  const isCoordinatesCopied = coordinatesCopyStatus === "copied";
  const isCoordinatesFallbackVisible = coordinatesCopyStatus === "fallback";
  const coordinatesButtonLabel = isCoordinatesCopied
    ? "Координаты скопированы"
    : isCoordinatesFallbackVisible
      ? "Координаты показаны ниже"
      : "Скопировать координаты";

  function showCoordinatesFallback() {
    if (copyStatusResetTimer.current !== null) {
      window.clearTimeout(copyStatusResetTimer.current);
      copyStatusResetTimer.current = null;
    }

    setCoordinatesCopyStatus("fallback");
  }

  function copyCoordinates() {
    if (!navigator.clipboard) {
      showCoordinatesFallback();
      return;
    }

    let isCopyRequestSettled = false;
    const fallbackTimer = window.setTimeout(() => {
      if (!isCopyRequestSettled) {
        isCopyRequestSettled = true;
        showCoordinatesFallback();
      }
    }, 800);

    void navigator.clipboard.writeText(viewModel.coordinates).then(() => {
      if (isCopyRequestSettled) {
        return;
      }

      isCopyRequestSettled = true;
      window.clearTimeout(fallbackTimer);

      if (copyStatusResetTimer.current !== null) {
        window.clearTimeout(copyStatusResetTimer.current);
      }

      setCoordinatesCopyStatus("copied");
      copyStatusResetTimer.current = window.setTimeout(() => {
        setCoordinatesCopyStatus("idle");
        copyStatusResetTimer.current = null;
      }, 1400);
    }).catch(() => {
      if (isCopyRequestSettled) {
        return;
      }

      isCopyRequestSettled = true;
      window.clearTimeout(fallbackTimer);
      showCoordinatesFallback();
    });
  }

  return (
    <motion.aside
      ref={panelRef}
      tabIndex={focusOnOpen ? -1 : undefined}
      onKeyDown={focusOnOpen ? (event) => {
        if (event.key === "Escape" && !event.defaultPrevented) onClose();
      } : undefined}
      className="fixed top-4 right-4 bottom-4 z-4 w-[min(410px,calc(100vw-32px))] overflow-x-hidden overflow-y-auto rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-[var(--shadow-panel)] max-[700px]:inset-0 max-[700px]:h-dvh max-[700px]:w-full max-[700px]:rounded-none max-[700px]:border-0"
      data-testid="place-details-panel"
      data-layout={layout}
      aria-label={`Подробности: ${viewModel.name}`}
      initial={reduceMotion ? false : { opacity: 0, x: layout === "drawer" ? 0 : 24, y: layout === "drawer" ? 24 : 0 }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.32, ease: [0.22, 1, 0.36, 1] }}
    >
      {hasPhotos ? (
        <PlacePhotoGallery photos={viewModel.photos} placeId={viewModel.id} title={viewModel.name} onClose={onClose} />
      ) : (
        <div className="relative min-h-16 px-5 pb-4 pt-5 max-[700px]:pt-[max(20px,env(safe-area-inset-top))]">
          <IconButton
            type="button"
            aria-label="Закрыть карточку"
            className="absolute top-4 right-4 z-2 max-[700px]:top-[max(16px,env(safe-area-inset-top))]"
            onClick={onClose}
          >
            <XIcon aria-hidden="true" size={20} strokeWidth={2.2} />
          </IconButton>
          <h1
            className="m-0 pr-12 text-[28px] font-bold leading-[1.05] tracking-[-0.02em] [font-family:var(--font-editorial)] [text-wrap:balance]"
          >
            {viewModel.name}
          </h1>
        </div>
      )}

      <div className="grid gap-4 p-5 max-[700px]:px-5 max-[700px]:pb-[calc(24px+env(safe-area-inset-bottom))]">
        {place.properties.event ? (
          <ul aria-label="Даты мероприятия по Москве" className="m-0 grid list-none gap-1.5 p-0 text-sm font-semibold text-[var(--color-text)]">
            {place.properties.event.dates.map(({ date, time, endDate }) => (
              <li className="flex items-center gap-2" key={`${date}-${time ?? endDate ?? ""}`}>
                <CalendarDaysIcon aria-hidden="true" className="shrink-0 text-[var(--color-accent-strong)]" size={17} />
                <span>
                  <time dateTime={time ? `${date}T${time}:00+03:00` : date}>
                    {formatEventDate(date)}{time ? ` · ${time}` : ""}
                  </time>
                  {endDate ? <> – <time dateTime={endDate}>{formatEventDate(endDate)}</time></> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {place.properties.event ? (
          <EventParticipationDetails
            price={place.properties.event.price}
            booking={place.properties.event.booking}
            onBookingOpen={onBookingOpen}
          />
        ) : null}
        <div className="grid gap-3 text-[14px] leading-[1.55] text-[var(--color-text-secondary)]">
          {descriptionParagraphs.map((paragraph, index) => (
            <p className="m-0" key={`${viewModel.id}-description-${index}`}>
              {paragraph}
            </p>
          ))}
        </div>
        {showLocationRow ? (
          <div
            className={`grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 ${locationRowDividerClass} border-[var(--color-line)] py-3`}
            data-testid="place-location-row"
          >
            <div className="grid gap-1">
              <span className="text-[10.5px] font-semibold text-[var(--color-muted)] uppercase tracking-[0.08em]">Адрес</span>
              <p className="m-0 break-words text-[14px] leading-[1.45] text-[var(--color-text)]">{viewModel.address}</p>
              <p
                className={isCoordinatesFallbackVisible ? "m-0 text-[12px] leading-[1.35] text-[var(--color-muted)]" : "sr-only"}
                aria-live="polite"
              >
                {isCoordinatesFallbackVisible ? (
                  <>
                    Координаты: <span className="tabular-nums">{viewModel.coordinates}</span>
                  </>
                ) : isCoordinatesCopied ? (
                  "Координаты скопированы"
                ) : (
                  ""
                )}
              </p>
            </div>
            <div className="flex shrink-0 items-start gap-1">
              <IconButton
                size="md"
                type="button"
                aria-label={coordinatesButtonLabel}
                title={coordinatesButtonLabel}
                className="rounded-lg"
                onClick={copyCoordinates}
              >
                {isCoordinatesCopied ? (
                  <CheckIcon aria-hidden="true" size={16} strokeWidth={2.2} />
                ) : (
                  <CopyIcon aria-hidden="true" size={16} strokeWidth={2.1} />
                )}
              </IconButton>
              <RouteActions links={routeLinks} onOpen={onRouteOpen} variant="compact" />
            </div>
          </div>
        ) : null}
        {viewModel.tip ? <PlaceTip tip={viewModel.tip} /> : null}
        {viewModel.mapLink ? (
          <Button
            variant="accent-soft"
            type="button"
            data-testid="open-submap"
            onClick={() => onOpenMap(viewModel.mapLink!.slug)}
          >
            <MapIcon aria-hidden="true" size={18} />
            <span>{`Открыть карту «${viewModel.mapLink.title}»`}</span>
          </Button>
        ) : null}
        {eventPageHref ? <ButtonLink href={eventPageHref}>Страница мероприятия</ButtonLink> : null}
        <ExternalLinks links={viewModel.links} onOpen={onExternalLinkOpen} />
        <PlaceFeedbackLink placeId={viewModel.id} placeName={viewModel.name} />
      </div>
    </motion.aside>
  );
}
