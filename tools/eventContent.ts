import { access, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { isEventCategorySlug, validateEventDates, validateEventParticipation, validateEventVenue, type EventDate, type EventDetails } from "../src/domain/events.ts";
import type { Coordinates, ExternalLink, PlaceFeature } from "../src/domain/places";
import { normalizeSearchText } from "../src/domain/search.ts";

type EventFeature = PlaceFeature & { properties: { event: EventDetails; links: [ExternalLink] } };

type EventRecord = {
  path: string;
  feature: EventFeature;
  assets: string[];
};

const eventSourcePlatforms = ["vk", "instagram", "telegram", "max", "website"];

function requireText(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${field} is required`);
  }

  return value.trim();
}

function requireHttpsUrl(value: unknown, field: string): string {
  const url = new URL(requireText(value, field));
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error(`${field} must be a public HTTPS URL`);
  }

  return url.href;
}

export async function validateEventSources(root: string): Promise<number> {
  const path = join(root, "content", "events", "sources.json");
  const sources: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!Array.isArray(sources)) {
    throw new Error("sources.json must contain an array of event sources");
  }

  const urls = new Set<string>();
  for (const [index, source] of sources.entries()) {
    const entry = `sources.json entry ${index + 1}`;
    if (!source || !eventSourcePlatforms.includes(source.platform)) {
      throw new Error(`${entry}: unknown platform`);
    }
    if (source.downloadPosts !== undefined && typeof source.downloadPosts !== "boolean") {
      throw new Error(`${entry}: downloadPosts must be a boolean`);
    }
    if (source.isEventDigest !== undefined && typeof source.isEventDigest !== "boolean") {
      throw new Error(`${entry}: isEventDigest must be a boolean`);
    }
    if (source.instruction !== undefined) {
      requireText(source.instruction, `${entry}: instruction`);
    }

    const url = requireHttpsUrl(source.url, `${entry} URL`).replace(/\/$/, "");
    const categories: unknown = source.categories;
    if (!Array.isArray(categories) || categories.length === 0 ||
        categories.some((value) => typeof value !== "string" || !isEventCategorySlug(value)) ||
        new Set(categories).size !== categories.length) {
      throw new Error(`${entry}: expected distinct event categories`);
    }

    if (urls.has(url)) {
      throw new Error(`${entry}: duplicate URL ${url}`);
    }

    urls.add(url);
  }

  return urls.size;
}

function parseMetadata(block: string): Record<string, unknown> {
  const metadata: Record<string, unknown> = Object.create(null);
  for (const line of block.split("\n").filter((line) => line.trim())) {
    const entry = /^([a-zA-Z]+):\s*(.+)$/.exec(line);
    if (!entry || metadata[entry[1]!] !== undefined) {
      throw new Error(`Invalid or duplicated metadata: ${line}`);
    }

    metadata[entry[1]!] = JSON.parse(entry[2]!);
  }

  return metadata;
}

function requireEventAsset(value: unknown, directory: string, id: string, role: string): string {
  const path = requireText(value, role);
  const prefix = `/${directory}/${id}-${role}-`;
  if (!path.startsWith(prefix) || !/^[a-z0-9-]+\.webp$/.test(path.slice(prefix.length))) {
    throw new Error(`Invalid event asset path: ${path}`);
  }

  return path;
}

function requireCoordinates(value: unknown): Coordinates {
  if (!Array.isArray(value) || value.length !== 2) {
    throw new Error("Provide verified coordinates as [longitude, latitude]");
  }

  const [longitude, latitude] = value;
  if (typeof longitude !== "number" || longitude < 34 || longitude > 39 ||
      typeof latitude !== "number" || latitude < 50 || latitude > 53) {
    throw new Error("Coordinates must be in [longitude, latitude] order for Kursk Oblast");
  }

  return [longitude, latitude];
}

async function readEvent(root: string, directory: string, fileName: string): Promise<EventRecord> {
  const path = join(directory, fileName);
  try {
    const id = fileName.slice(0, -3);
    if (!/^event-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
      throw new Error("Use an event-prefixed stable slug as the file name");
    }

    const markdown = (await readFile(path, "utf8")).replaceAll("\r\n", "\n");
    const parts = /^---\n([\s\S]*?)\n---\n([\s\S]+)$/.exec(markdown);
    if (!parts) {
      throw new Error("Expected front matter between --- lines and an editorial description");
    }

    const metadata = parseMetadata(parts[1]!);
    const title = requireText(metadata.title, "title");
    const category = requireText(metadata.category, "category");
    if (!isEventCategorySlug(category)) {
      throw new Error(`Unknown event category: ${category}`);
    }

    const announcement = requireHttpsUrl(metadata.announcement, "announcement");
    const hasCover = metadata.image !== undefined || metadata.mapThumbnail !== undefined;
    if (hasCover || metadata.coverSource !== undefined) requireHttpsUrl(metadata.coverSource, "coverSource");
    if (metadata.coverReference !== undefined) {
      const reference = requireText(metadata.coverReference, "coverReference");
      if (reference.startsWith("/place-images/")) {
        if (!/^\/place-images\/[a-zA-Z0-9._-]+$/.test(reference)) throw new Error("Invalid coverReference path");
        await access(join(root, "public", reference.slice(1)));
      } else {
        requireHttpsUrl(reference, "coverReference");
      }
    }
    requireHttpsUrl(metadata.locationSource, "locationSource");
    const dates = validateEventDates(metadata.dates);
    const participation = validateEventParticipation(metadata.price, metadata.booking);
    const venue = validateEventVenue(metadata.venue);
    const image = hasCover ? requireEventAsset(metadata.image, "place-images", id, "image") : "";
    const mapThumbnail = hasCover ? requireEventAsset(metadata.mapThumbnail, "place-map-thumbnails", id, "map-thumbnail") : "";
    const assets = hasCover ? [image, mapThumbnail].map((asset) => join(root, "public", asset.slice(1))) : [];
    await Promise.all(assets.map((asset) => access(asset)));

    return {
      path,
      assets,
      feature: {
        type: "Feature",
        id,
        geometry: { type: "Point", coordinates: requireCoordinates(metadata.coordinates) },
        properties: {
          id,
          categories: [category],
          event: { dates, ...participation, ...(venue === undefined ? {} : { venue }) },
          balloonContent: {
            name: title,
            address: requireText(metadata.address, "address"),
            description: requireText(parts[2], "description"),
            image,
            mapThumbnail
          },
          links: [{ kind: "details", label: "Открыть анонс", url: announcement }]
        }
      }
    };
  } catch (error) {
    throw new Error(`${fileName}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export async function readEventRecords(root: string): Promise<EventRecord[]> {
  const directory = join(root, "content", "events");
  const entries = await readdir(directory, { withFileTypes: true });
  const records = await Promise.all(entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .sort((first, second) => first.name.localeCompare(second.name))
    .map((entry) => readEvent(root, directory, entry.name)));
  const datesByEventKey = new Map<string, EventDate[]>();

  for (const { feature } of records) {
    const { balloonContent, event, links } = feature.properties;
    const announcement = new URL(links[0].url);
    announcement.search = "";
    announcement.hash = "";
    const title = normalizeSearchText(balloonContent.name);
    const address = normalizeSearchText(balloonContent.address);
    const venue = normalizeSearchText(event.venue ?? "");
    const keys = [`${title}|${venue}|address|${address}`, `${title}|${venue}|announcement|${announcement.href}`];

    for (const key of keys) {
      const previousDates = datesByEventKey.get(key) ?? [];
      const overlap = event.dates.find(({ date, endDate }) =>
        previousDates.some((previous) =>
          date <= (previous.endDate ?? previous.date) && previous.date <= (endDate ?? date)
        )
      );
      if (overlap) {
        throw new Error(`Duplicate event for ${overlap.date}: ${feature.id}`);
      }

      datesByEventKey.set(key, [...previousDates, ...event.dates]);
    }
  }

  return records;
}

export async function renderEventsGeoJson(root: string): Promise<string> {
  const records = await readEventRecords(root);
  return JSON.stringify({ type: "FeatureCollection", features: records.map(({ feature }) => feature) });
}
