export type EventDate = {
  date: string;
  time?: string;
  endDate?: string;
};

export type EventDateRange = { start: string; end: string };
export const EVENT_DATE_SEARCH_PARAM = "date";
export const EVENT_NEW_SEARCH_PARAM = "new";

export type EventBooking = {
  label: string;
  url?: string;
};

export type EventParticipation = {
  price: string | null;
  booking: EventBooking | null;
};

export type EventDetails = EventParticipation & { dates: EventDate[]; venue?: string; interests?: EventInterestSlug[]; addedDate?: string };

export const eventCategories = [
  { slug: "sport", label: "Спорт" },
  { slug: "restaurant", label: "Рестораны" },
  { slug: "culture", label: "Культура" },
  { slug: "excursion", label: "Экскурсии" }
] as const;

export type EventCategorySlug = (typeof eventCategories)[number]["slug"];

export function isEventCategorySlug(value: string): value is EventCategorySlug {
  return eventCategories.some(({ slug }) => slug === value);
}

/** Пересекающиеся фильтры интересов: карточка может относиться к нескольким. */
export const eventInterests = [
  { slug: "kids", label: "Для детей" },
  { slug: "masterclass", label: "Мастер-классы" }
] as const;

export type EventInterestSlug = (typeof eventInterests)[number]["slug"];

export function isEventInterestSlug(value: string): value is EventInterestSlug {
  return eventInterests.some(({ slug }) => slug === value);
}

export function validateEventInterests(value: unknown): EventInterestSlug[] | undefined {
  if (value === undefined) return undefined;

  if (!Array.isArray(value) || value.some((interest) => typeof interest !== "string" || !isEventInterestSlug(interest))) {
    throw new Error("Event interests must contain known interest slugs");
  }

  if (new Set(value).size !== value.length) {
    throw new Error("Event interests must not contain duplicate interest slugs");
  }

  const ordered = eventInterests
    .map(({ slug }) => slug)
    .filter((slug) => (value as string[]).includes(slug));

  return ordered.length ? ordered : undefined;
}

const MOSCOW_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const eventDateFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Moscow"
});
const shortEventDateFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/Moscow"
});

export function getMoscowDate(timestamp = Date.now()): string {
  return new Date(timestamp + MOSCOW_OFFSET_MS).toISOString().slice(0, 10);
}

export function getNextMoscowMidnight(date: string): number {
  return Date.parse(`${date}T00:00:00+03:00`) + DAY_MS;
}

export function isEventDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validateEventAddedDate(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (!isEventDate(value)) throw new Error("Event addedDate must be a valid YYYY-MM-DD date");
  return value;
}

/** Сегодня и два предыдущих календарных дня по Москве. */
export function isNewEvent(addedDate: string | undefined, today = getMoscowDate()): boolean {
  if (!addedDate || !isEventDate(addedDate) || addedDate > today) return false;
  const start = new Date(Date.parse(`${today}T00:00:00Z`) - 2 * DAY_MS).toISOString().slice(0, 10);
  return addedDate >= start;
}

export function validateEventDates(value: unknown): EventDate[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("Event dates must contain at least one confirmed date");
  }

  const dates = value.map((entry): EventDate => {
    if (!entry || typeof entry !== "object" || !isEventDate(entry.date)) {
      throw new Error("Event date must be a valid YYYY-MM-DD date");
    }

    if (entry.endDate !== undefined) {
      if (!isEventDate(entry.endDate) || entry.endDate <= entry.date || entry.time !== undefined) {
        throw new Error("An event date range must end after it starts and omit the time");
      }

      return { date: entry.date, endDate: entry.endDate };
    }

    if (entry.time === undefined) {
      return { date: entry.date };
    }

    if (typeof entry.time !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(entry.time)) {
      throw new Error("Event time must be in HH:mm format");
    }

    return { date: entry.date, time: entry.time };
  });

  if (new Set(dates.map(({ date, time, endDate }) => `${date}|${time ?? endDate ?? ""}`)).size !== dates.length) {
    throw new Error("Event dates must not contain duplicate sessions");
  }

  return dates.sort((first, second) =>
    first.date.localeCompare(second.date) ||
    (first.time ?? first.endDate ?? "").localeCompare(second.time ?? second.endDate ?? "")
  );
}

export function validateEventVenue(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !/[\p{Letter}\p{Number}]/u.test(value)) {
    throw new Error("Event venue must be a non-empty place name");
  }
  return value.trim();
}

function validateBookingUrl(value: unknown): string {
  if (typeof value !== "string") {
    throw new Error("Event booking URL must be a string");
  }

  const url = new URL(value);
  if (url.protocol === "https:" && !url.username && !url.password) {
    return url.href;
  }
  if (/^tel:\+[1-9]\d{9,14}$/u.test(value) || /^mailto:[^@\s?#]+@[^@\s?#]+\.[^@\s?#]+$/iu.test(value)) {
    return value;
  }

  throw new Error("Event booking URL must be HTTPS, tel:+number or mailto:address");
}

export function validateEventParticipation(price: unknown, booking: unknown): EventParticipation {
  if (price !== null && (typeof price !== "string" || !price.trim())) {
    throw new Error("Event price must be a non-empty string or null");
  }

  if (booking === null) {
    return { price: price?.trim() ?? null, booking: null };
  }
  if (!booking || typeof booking !== "object" || !("label" in booking) ||
      typeof booking.label !== "string" || !booking.label.trim()) {
    throw new Error("Event booking must contain a contact label or be null");
  }

  return {
    price: price?.trim() ?? null,
    booking: {
      label: booking.label.trim(),
      ...("url" in booking ? { url: validateBookingUrl(booking.url) } : {})
    }
  };
}

export function hasUpcomingEventDate(dates: readonly EventDate[], today: string): boolean {
  return dates.some(({ date, endDate }) => (endDate ?? date) >= today);
}

export function eventStartDateTime({ date, time }: EventDate): string {
  return time ? `${date}T${time}:00+03:00` : date;
}

export function parseEventDateRange(value: string | null, today: string): EventDateRange | null {
  if (!value) return null;

  const [start, end = start, ...extra] = value.split("..");
  if (extra.length || !isEventDate(start) || !isEventDate(end) || start > end || end < today) return null;
  return { start: start < today ? today : start, end };
}

export function formatEventDateRangeParam(range: EventDateRange | null): string | null {
  if (!range) return null;
  return range.start === range.end ? range.start : `${range.start}..${range.end}`;
}

export function occursInEventDateRange(dates: readonly EventDate[], { start, end }: EventDateRange): boolean {
  return dates.some(({ date, endDate }) => date <= end && (endDate ?? date) >= start);
}

export function firstEventDateFrom(dates: readonly EventDate[], from: string): string | undefined {
  return dates.reduce<string | undefined>((nearest, { date, endDate }) => {
    if ((endDate ?? date) < from) return nearest;
    const candidate = date < from ? from : date;
    return !nearest || candidate < nearest ? candidate : nearest;
  }, undefined);
}

export function formatEventDate(date: string, month: "short" | "long" = "long"): string {
  const formatter = month === "short" ? shortEventDateFormatter : eventDateFormatter;
  return formatter.format(Date.parse(`${date}T00:00:00+03:00`));
}
