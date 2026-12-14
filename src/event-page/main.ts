import { initializeAnalyticsSessionOptOut, isAnalyticsSessionOptOutActive } from "../config/analytics";
import { eventPagePath, isEventId } from "../domain/eventPage";
import { getMoscowDate, getNextMoscowMidnight, isEventDate } from "../domain/events";
import { createAnalyticsAdapter } from "../services/analytics/analyticsAdapter";
import { readStoredAnalyticsConsent } from "../services/analytics/analyticsConsentStorage";
import { loadYandexMetrika } from "../services/analytics/yandexMetrika";
import { resolvePublicPath } from "../services/publicPath";

function syncEventStatus(page: HTMLElement, endDate: string): boolean {
  const status = page.querySelector<HTMLElement>("[data-event-status]");
  if (status?.hidden === false) return true;

  const today = getMoscowDate();
  if (endDate < today) {
    if (status) status.hidden = false;
    const booking = page.querySelector<HTMLElement>("[data-event-booking]");
    if (booking) {
      booking.hidden = true;
      const participation = booking.closest<HTMLElement>('[data-event-has-price="false"]');
      if (participation) participation.hidden = true;
    }
    return true;
  }

  let timer: number;
  const refresh = () => {
    window.clearTimeout(timer);
    window.removeEventListener("focus", refresh);
    syncEventStatus(page, endDate);
  };
  timer = window.setTimeout(refresh, getNextMoscowMidnight(today) - Date.now());
  window.addEventListener("focus", refresh);
  return false;
}

function loadVenueMap(page: HTMLElement) {
  const location = page.querySelector<HTMLElement>("[data-event-location]");
  const map = location?.querySelector<HTMLElement>("[data-event-map]");
  if (!location || !map) return;

  const mount = () => void import("./venueMap").then(({ mountVenueMap }) => mountVenueMap(map)).catch(() => {
    // The address and route link remain usable if the map module cannot load.
  });
  if (!("IntersectionObserver" in window)) {
    mount();
    return;
  }

  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    mount();
  }, { rootMargin: "200px" });
  observer.observe(location);
}

function trackEventPage(page: HTMLElement, eventId: string, ended: boolean) {
  initializeAnalyticsSessionOptOut();
  const counterId = import.meta.env.VITE_YANDEX_METRIKA_ID;
  if (isAnalyticsSessionOptOutActive() || readStoredAnalyticsConsent()?.status !== "accepted") return;
  const url = new URL(resolvePublicPath(eventPagePath(eventId)), window.location.origin);
  if (!loadYandexMetrika(counterId, url.href)) return;

  const analytics = createAnalyticsAdapter(counterId, true);
  analytics.track({ name: "event_page_opened", params: { eventId, status: ended ? "past" : "upcoming" } });
  page.querySelector("[data-event-announcement]")?.addEventListener("click", () => {
    analytics.track({ name: "event_announcement_opened", params: { eventId } });
  });
  page.querySelector("[data-event-booking] a")?.addEventListener("click", () => {
    analytics.track({ name: "event_booking_opened", params: { eventId } });
  });
  page.querySelector("[data-event-route]")?.addEventListener("click", () => {
    analytics.track({ name: "route_opened", params: { placeId: eventId, provider: "yandex" } });
  });
}

const page = document.querySelector<HTMLElement>("[data-event-id]");
if (page) {
  const { eventId, eventEnd } = page.dataset;
  if (eventId && isEventId(eventId) && isEventDate(eventEnd)) {
    const ended = syncEventStatus(page, eventEnd);
    loadVenueMap(page);
    trackEventPage(page, eventId, ended);
  }
}
