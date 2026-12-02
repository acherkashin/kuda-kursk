import { ExportError, fetchPublic } from "./vkPublicWall.mjs";

const eventPath = /^\/events\/(\d+)\/[a-z\d-]+\/?$/i;
const pageData = /<script\b(?=[^>]*\sid=["']__NEXT_DATA__["'])[^>]*>([\s\S]*?)<\/script>/i;
const dateFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow", dateStyle: "short" });
const timeFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Moscow", timeStyle: "short" });

function text(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function httpsUrl(value) {
  if (typeof value !== "string" || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password ? url : null;
}

function readEvent(html, id) {
  const embedded = pageData.exec(html)?.[1];
  if (!embedded) throw new ExportError("EVENT_DATA_UNAVAILABLE");
  let data;
  try {
    data = JSON.parse(embedded);
  } catch {
    throw new ExportError("INVALID_EVENT_DATA");
  }
  const event = data?.props?.pageProps?.initialState?.eventSlice?.event;
  if (String(event?._id) !== id || !text(event.name) || event.isPublished === false) {
    throw new ExportError("EVENT_DATA_UNAVAILABLE");
  }
  return event;
}

function addressPart(part) {
  const name = text(part?.name);
  const type = text(part?.type);
  if (!name || !type) return name;
  return part.isPostfix ? `${name} ${type}` : `${type} ${name}`;
}

function venueFields(venue) {
  const place = venue?.type === "place" ? venue.place : venue?.location;
  const { city, settlement, street, house } = place?.address ?? {};
  const locality = text(settlement?.name) ?? text(city?.name);
  const address = [locality, addressPart(street), text(house?.name)].filter(Boolean).join(", ");
  const point = place?.mapPosition;
  const [latitude, longitude] = Array.isArray(point?.coordinates) ? point.coordinates : [];
  const coordinates = point?.type === "Point" && Number.isFinite(latitude) &&
    latitude >= 50 && latitude <= 53 && Number.isFinite(longitude) && longitude >= 34 && longitude <= 39
    ? [longitude, latitude] : null;
  return {
    venue: text(place?.name),
    address: address || null,
    coordinates,
  };
}

function scheduleDates({ start, end }) {
  if (!Number.isSafeInteger(start) || !Number.isFinite(new Date(start).valueOf())) {
    return { date: null, time: null, endDate: null, endTime: null };
  }
  const date = dateFormat.format(start);
  const hasEnd = Number.isSafeInteger(end) && end >= start && Number.isFinite(new Date(end).valueOf());
  const endDate = hasEnd ? dateFormat.format(end) : null;
  if (endDate && endDate !== date) return { date, time: null, endDate, endTime: null };
  return { date, time: timeFormat.format(start), endDate: null, endTime: hasEnd ? timeFormat.format(end) : null };
}

function priceFor(event, schedule) {
  if (event.isFree === true) return "Бесплатно";
  const { minPrice, maxPrice } = schedule.ticketsInfo ?? {};
  // The detailed ticket prices are in kopecks, the event-level EIPSK prices are in rubles.
  if (Number.isFinite(minPrice) && minPrice > 0) {
    return priceLabel(minPrice / 100, maxPrice / 100);
  }
  return priceLabel(event.eipskPrices?.min, event.eipskPrices?.max);
}

function priceLabel(min, max) {
  if (!Number.isFinite(min) || min <= 0) return null;
  return Number.isFinite(max) && max > min ? `${min}–${max} ₽` : `${min} ₽`;
}

function summarize(event, source) {
  const schedules = Array.isArray(event.schedules) ? event.schedules : [];
  const saleLinks = Array.isArray(event.placesSaleLinks) ? event.placesSaleLinks : [];
  return {
    status: "ok",
    source,
    title: text(event.name),
    organizer: text(event.organization?.name),
    schedules: schedules.filter((schedule) => schedule && typeof schedule === "object").map((schedule) => {
      const placeId = schedule.venue?.place?._id;
      const venueSaleLink = placeId === undefined ? null
        : saleLinks.find((link) => link?.placeId === placeId)?.externalSaleLink;
      const booking = [schedule.externalSaleLink, venueSaleLink, event.actualExternalSaleLink]
        .map(httpsUrl).find(Boolean)?.href ?? null;
      return {
        ...scheduleDates(schedule),
        ...venueFields(schedule.venue),
        price: priceFor(event, schedule),
        booking: schedule.showBuyButton === false ? null : booking,
      };
    }).sort((first, second) =>
      (first.date ?? "").localeCompare(second.date ?? "") || (first.time ?? "").localeCompare(second.time ?? "")),
  };
}

try {
  const [argument, ...rest] = process.argv.slice(2);
  const url = httpsUrl(argument);
  const path = url && eventPath.exec(url.pathname);
  if (!path || url.host !== "welcomekursk.ru" || rest.length) {
    throw new ExportError("Использование — pnpm --silent events:welcome https://welcomekursk.ru/events/<id>/<slug>");
  }
  url.search = "";
  url.hash = "";
  const html = await fetchPublic(url, (response) => response.text());
  console.log(JSON.stringify(summarize(readEvent(html, path[1]), url.href), null, 2));
} catch (error) {
  console.log(JSON.stringify({ status: "error", code: error instanceof ExportError ? error.message : "EVENT_READ_FAILED" }));
  process.exitCode = 1;
}
