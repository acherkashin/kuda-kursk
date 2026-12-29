import type { PlaceFeature } from "../domain/places";
import { resolvePublicPath } from "../services/publicPath";
import { parseMapPlaces } from "./validateGeoJsonPlace";

export async function loadPlaces(path = "/data/main-map.json", options: { revalidate?: boolean } = {}): Promise<PlaceFeature[]> {
  const url = resolvePublicPath(path);
  const response = await (options.revalidate ? fetch(url, { cache: "no-cache" }) : fetch(url));

  if (!response.ok) {
    throw new Error(`Failed to load places: ${response.status}`);
  }

  return parseMapPlaces(await response.json());
}
