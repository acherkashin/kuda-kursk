import { mkdir, readFile, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";
import { ExportError, fetchPublic, writeAtomically } from "./vkPublicWall.mjs";

const catalogPath = join(process.cwd(), "content", "events", "addresses.json");
const maxDistanceMeters = 40;
const areaTypes = new Set(["city", "state", "county", "country", "district", "suburb", "street", "postcode", "region"]);
const localityPrefix = /^(?:город|г|село|с|пос[её]лок|пос|пгт|п|деревня|д|хутор|х|слобода|сл)(?:\.\s*|\s+)/iu;
const housePrefix = /^(?:дом|д)(?:\.\s*|\s+)/iu;
const streetTypes = new Map([
  ["ул", "улица"], ["улица", "улица"],
  ["пер", "переулок"], ["переулок", "переулок"],
  ["пр", "проспект"], ["пр-кт", "проспект"], ["проспект", "проспект"],
  ["пл", "площадь"], ["площадь", "площадь"],
  ["бул", "бульвар"], ["б-р", "бульвар"], ["бульвар", "бульвар"],
  ["наб", "набережная"], ["набережная", "набережная"],
  ["ш", "шоссе"], ["шоссе", "шоссе"], ["проезд", "проезд"], ["тупик", "тупик"],
]);

function normalizeWords(value) {
  return value.normalize("NFC").toLocaleLowerCase("ru-RU").replaceAll("ё", "е")
    .replace(/[.\s]+/gu, " ").trim();
}

function normalizeLocality(city) {
  const locality = normalizeWords(city.replace(localityPrefix, ""));
  return locality === "kursk" ? "курск" : locality;
}

function normalizePlace(name) {
  return normalizeWords(name).replace(/[^\p{Letter}\p{Number}]+/gu, " ").trim();
}

function isAddressPart(value) {
  return typeof value === "string" && Boolean(value.trim()) && !/[,\r\n]/u.test(value);
}

function addressKey(city, street, house) {
  const words = normalizeWords(street).split(" ");
  let streetType = "улица";
  if (streetTypes.has(words[0])) {
    streetType = streetTypes.get(words.shift());
  } else if (streetTypes.has(words.at(-1))) {
    streetType = streetTypes.get(words.pop());
  }
  const houseNumber = normalizeWords(house.replace(housePrefix, ""))
    .replace(/\s*(?:корпус|корп|к)\s*(?=\d)/gu, "к")
    .replace(/\s*(?:строение|стр)\s*(?=\d)/gu, "стр").replaceAll(" ", "");
  return [normalizeLocality(city), streetType, words.join(" "), houseNumber].join(",");
}

function catalogKey(parts) {
  if (parts.length === 2) return `place:${normalizeLocality(parts[0])},${normalizePlace(parts[1])}`;
  return addressKey(...parts);
}

function isCoordinates(value) {
  if (!Array.isArray(value) || value.length !== 2) return false;
  const [longitude, latitude] = value;
  return Number.isFinite(longitude) && longitude >= 34 && longitude <= 39 &&
    Number.isFinite(latitude) && latitude >= 50 && latitude <= 53;
}

async function readCatalog() {
  const contents = await readFile(catalogPath, "utf8");
  let catalog;
  try {
    catalog = JSON.parse(contents);
  } catch {
    throw new ExportError("INVALID_ADDRESS_CATALOG");
  }
  if (!catalog || typeof catalog !== "object" || Array.isArray(catalog)) {
    throw new ExportError("INVALID_ADDRESS_CATALOG");
  }

  const addresses = new Map();
  for (const [address, entry] of Object.entries(catalog)) {
    const parts = address.split(",").map((part) => part.trim());
    const coordinates = Array.isArray(entry) ? entry : entry?.coordinates;
    const names = Array.isArray(entry) ? [] : entry?.names ?? [];
    if (![2, 3].includes(parts.length) || !parts.every(isAddressPart) || !isCoordinates(coordinates) ||
        !Array.isArray(names) || names.some((name) => typeof name !== "string" || !normalizePlace(name))) {
      throw Object.assign(new ExportError("INVALID_ADDRESS_CATALOG"), { address });
    }
    const key = catalogKey(parts);
    if (addresses.has(key)) throw Object.assign(new ExportError("DUPLICATE_CATALOG_ADDRESS"), { address });
    addresses.set(key, { address, coordinates, names, city: normalizeLocality(parts[0]) });
  }
  return { catalog, addresses };
}

function additionalNames(existingNames, names) {
  const known = new Set(existingNames.map(normalizePlace));
  return names.filter((name) => {
    const normalized = normalizePlace(name);
    if (known.has(normalized)) return false;
    known.add(normalized);
    return true;
  });
}

async function saveAddress(address, key, coordinates, names) {
  const lockPath = `${catalogPath}.lock.tmp`;
  const deadline = Date.now() + 5_000;
  while (true) {
    try {
      await mkdir(lockPath);
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (Date.now() >= deadline) throw new ExportError("ADDRESS_CATALOG_BUSY");
      await delay(50);
    }
  }
  try {
    // Merge names and keep the first point if another invocation saved this address.
    const { catalog, addresses } = await readCatalog();
    const existing = addresses.get(key);
    const saved = existing ?? { address, coordinates, names: [] };
    const additions = additionalNames(saved.names, names);
    const source = existing ? "catalog" : "photon";
    if (existing && additions.length === 0) return { ...saved, source };

    catalog[saved.address] = { coordinates: saved.coordinates, names: [...saved.names, ...additions] };
    const sortedCatalog = Object.fromEntries(Object.entries(catalog)
      .sort(([first], [second]) => first.localeCompare(second, "ru-RU")));
    await writeAtomically(catalogPath, JSON.stringify(sortedCatalog, null, 2) + "\n");
    return { ...saved, source };
  } finally {
    await rmdir(lockPath);
  }
}

function distanceMeters([longitude, latitude], [otherLongitude, otherLatitude]) {
  const radians = Math.PI / 180;
  const haversine = Math.sin((otherLatitude - latitude) * radians / 2) ** 2 +
    Math.cos(latitude * radians) * Math.cos(otherLatitude * radians) *
    Math.sin((otherLongitude - longitude) * radians / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(haversine));
}

function diameterMeters(points) {
  return Math.max(...points.flatMap((first, index) =>
    points.slice(index).map((second) => distanceMeters(first, second))));
}

async function searchPhoton(path, parameters) {
  const url = new URL(path, "https://photon.komoot.io");
  url.search = new URLSearchParams({ countrycode: "RU", lang: "default", limit: "10", ...parameters });
  const result = await fetchPublic(url, (response) => response.json(), { attempts: 1 });
  if (result?.type !== "FeatureCollection" || !Array.isArray(result.features)) {
    throw new ExportError("INVALID_PHOTON_RESPONSE");
  }

  return result.features.filter((feature) => {
    const { city, state, countrycode } = feature?.properties ?? {};
    return countrycode === "RU" && isAddressPart(city) && typeof state === "string" &&
      ["курская область", "kursk oblast"].includes(normalizeWords(state)) &&
      feature.geometry?.type === "Point" && isCoordinates(feature.geometry.coordinates);
  });
}

async function lookupPhoton(city, street, house, key) {
  const features = await searchPhoton("/structured", {
    city, street, housenumber: house, state: "Курская область", layer: "house",
  });
  return features.filter(({ properties }) => {
    const { city, street, housenumber, type } = properties;
    return type === "house" && isAddressPart(street) && isAddressPart(housenumber) &&
      addressKey(city, street, housenumber) === key;
  }).map(({ geometry }) => geometry.coordinates);
}

function nameWords(name) {
  return normalizePlace(name).split(" ").map((word) => word === "им" ? "имени" : word);
}

async function lookupPhotonPlace(place, city) {
  const locality = city ? normalizeLocality(city) : undefined;
  const features = await searchPhoton("/api/", {
    q: city ? `${place}, ${city}` : place, bbox: "34,50,39,53",
  });
  const named = features.filter(({ properties }) =>
    typeof properties.name === "string" && normalizePlace(properties.name) &&
    !areaTypes.has(properties.type) && (properties.osm_key !== "place" || properties.osm_value === "square") &&
    (!locality || normalizeLocality(properties.city) === locality));
  const name = normalizePlace(place);
  const exact = named.filter(({ properties }) => normalizePlace(properties.name) === name);
  if (exact.length > 0) return exact;

  // A shortened venue name must occur in order within the full name.
  const query = nameWords(place);
  if (query.length < 2) return [];
  return named.filter(({ properties }) => {
    let matched = 0;
    for (const word of nameWords(properties.name)) {
      if (word === query[matched]) matched += 1;
    }
    return matched === query.length;
  });
}

function placeAddress({ city, street, housenumber, name }) {
  if (isAddressPart(street) && isAddressPart(housenumber)) return [city.trim(), street.trim(), housenumber.trim()];
  const label = name.replace(/[,\s]+/gu, " ").trim();
  return [city.trim(), label];
}

function printResolved({ address, coordinates, source }) {
  const [longitude, latitude] = coordinates;
  const mapUrl = new URL("https://www.openstreetmap.org/");
  mapUrl.search = new URLSearchParams({ mlat: latitude, mlon: longitude });
  mapUrl.hash = `map=19/${latitude}/${longitude}`;
  console.log(JSON.stringify({ status: "resolved", address, coordinates, source, locationSource: mapUrl.href }));
}

async function resolvePlace(addresses, place, city) {
  const name = normalizePlace(place);
  const locality = city ? normalizeLocality(city) : undefined;
  const matches = [...addresses.values()].filter((entry) =>
    (!locality || entry.city === locality) && entry.names.some((alias) => normalizePlace(alias) === name));
  if (matches.length === 1) return printResolved({ ...matches[0], source: "catalog" });

  if (matches.length > 1) {
    console.log(JSON.stringify({ status: "ambiguous", place, addresses: matches.map((entry) => entry.address) }));
    return;
  }

  const found = await lookupPhotonPlace(place, city);
  if (found.length === 0) {
    console.log(JSON.stringify({ status: "not_found", place }));
    return;
  }
  const points = found.map(({ geometry }) => geometry.coordinates);
  const localities = new Set(found.map(({ properties }) => normalizeLocality(properties.city)));
  if (localities.size > 1 || diameterMeters(points) > maxDistanceMeters) {
    const labels = found.map(({ properties }) => placeAddress(properties).join(", "));
    console.log(JSON.stringify({ status: "ambiguous", place, addresses: [...new Set(labels)], candidates: points }));
    return;
  }

  const [{ properties, geometry }] = found;
  const parts = placeAddress(properties);
  const foundName = properties.name.replace(/\s+/gu, " ").trim();
  printResolved(await saveAddress(parts.join(", "), catalogKey(parts), geometry.coordinates, [foundName, place]));
}

async function main() {
  const { values } = parseArgs({ options: {
    city: { type: "string" }, street: { type: "string" }, house: { type: "string" },
    place: { type: "string" }, alias: { type: "string", multiple: true },
    "check-catalog": { type: "boolean" },
    help: { type: "boolean", short: "h" },
  } });
  if (values.help) {
    console.log([
      "Использование:",
      "  pnpm --silent events:geocode --check-catalog",
      "  pnpm --silent events:geocode --place <название площадки> [--city <населённый пункт>]",
      "  pnpm --silent events:geocode --city <населённый пункт> --street <улица> --house <номер дома> [--place <название>] [--alias <алиас>]…",
    ].join("\n"));
    return;
  }
  if (values["check-catalog"]) {
    if (Object.keys(values).length !== 1) throw new ExportError("INVALID_ADDRESS_ARGUMENTS");
    const { addresses } = await readCatalog();
    console.log(`Проверено записей картотеки афиши: ${addresses.size}`);
    return;
  }

  const city = values.city?.trim().replace(localityPrefix, "");
  const place = values.place?.trim();
  const aliases = (values.alias ?? []).map((alias) => alias.trim());
  const names = place === undefined ? aliases : [place, ...aliases];
  if (names.some((name) => !normalizePlace(name) || /[\r\n]/u.test(name)) ||
      (city !== undefined && !isAddressPart(city))) {
    throw new ExportError("INVALID_ADDRESS_ARGUMENTS");
  }
  if (values.street === undefined && values.house === undefined && place && aliases.length === 0) {
    const { addresses } = await readCatalog();
    return resolvePlace(addresses, place, city);
  }

  const street = values.street?.trim();
  const house = values.house?.trim().replace(housePrefix, "");
  if (!city || ![street, house].every(isAddressPart)) {
    throw new ExportError("INVALID_ADDRESS_ARGUMENTS");
  }
  const address = [city, street, house].join(", ");
  const key = addressKey(city, street, house);
  const { addresses } = await readCatalog();
  const cached = addresses.get(key);
  if (cached) {
    if (additionalNames(cached.names, names).length === 0) return printResolved({ ...cached, source: "catalog" });
    return printResolved(await saveAddress(address, key, cached.coordinates, names));
  }

  const matches = await lookupPhoton(city, street, house, key);
  if (matches.length === 0) {
    console.log(JSON.stringify({ status: "not_found", address }));
    return;
  }
  const diameter = diameterMeters(matches);
  if (diameter > maxDistanceMeters) {
    console.log(JSON.stringify({ status: "ambiguous", address, candidates: matches, distanceMeters: Math.round(diameter) }));
    return;
  }
  printResolved(await saveAddress(address, key, matches[0], names));
}

try {
  await main();
} catch (error) {
  console.log(JSON.stringify({ status: "error", code: error instanceof ExportError ? error.message : error.code ?? "GEOCODING_FAILED", address: error.address }));
  process.exitCode = 1;
}
