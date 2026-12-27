import { firstEventDateFrom, getMoscowDate, type EventDate, type EventDateRange } from "./events";
import type { PlaceFeature } from "./places";
import { normalizeSearchText } from "./search";

const shortDate = new Intl.DateTimeFormat("ru-RU", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Moscow" });
const badgeDate = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", timeZone: "Europe/Moscow" });

export function formatBadgeDate(date: string): string {
  return badgeDate.format(new Date(`${date}T12:00:00+03:00`)).replace(/\.$/u, "");
}

export function formatMarkerDate(date: string): string {
  return shortDate.format(new Date(`${date}T12:00:00+03:00`)).replace(/\.$/u, "");
}

export function upcomingSessions(place: PlaceFeature, today = getMoscowDate()): EventDate[] {
  return (place.properties.event?.dates ?? []).filter(({ date, endDate }) => (endDate ?? date) >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""));
}

export function sessionLabel(session: EventDate, today = getMoscowDate()): string {
  if (session.endDate) {
    return session.date <= today ? `До ${formatMarkerDate(session.endDate)}` : `${formatMarkerDate(session.date)} – ${formatMarkerDate(session.endDate)}`;
  }
  return `${formatMarkerDate(session.date)}${session.time ? ` · ${session.time}` : ""}`;
}

export function eventMarkerKey(place: PlaceFeature): string {
  const coordinates = place.geometry.coordinates.join(",");
  const venue = place.properties.event?.venue;
  return venue ? `${coordinates}|${normalizeSearchText(venue)}` : coordinates;
}

export function groupEventMarkers(places: PlaceFeature[], today = getMoscowDate()): PlaceFeature[][] {
  const groups = new Map<string, PlaceFeature[]>();
  for (const place of places) {
    const key = eventMarkerKey(place);
    const group = groups.get(key) ?? [];
    group.push(place);
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => group.sort((a, b) => {
    const first = upcomingSessions(a, today)[0];
    const second = upcomingSessions(b, today)[0];
    return (first?.date ?? "").localeCompare(second?.date ?? "") || (first?.time ?? "").localeCompare(second?.time ?? "");
  }));
}

export function eventMarkerLabel(group: PlaceFeature[], today = getMoscowDate(), range?: EventDateRange): string {
  if (range) {
    const date = firstEventDateFrom(group.flatMap((place) => place.properties.event?.dates ?? []), range.start);
    return date && date <= range.end ? formatBadgeDate(date) : "";
  }

  const sessions = group.flatMap((place) => upcomingSessions(place, today));
  const next = sessions.sort((a, b) => (a.date < today ? today : a.date).localeCompare(b.date < today ? today : b.date) || (a.time ?? "").localeCompare(b.time ?? ""))[0];
  if (!next) return "";
  const date = next.date <= today && next.endDate ? `До ${formatBadgeDate(next.endDate)}` : formatBadgeDate(next.date);
  return date;
}
