import type { EventDetails } from "./events";
import type { PlaceCategorySlug } from "./placeCategories";

export type Coordinates = [longitude: number, latitude: number];

export type Photo = {
  src: string;
  caption?: string;
  order?: number;
};

export type ExternalLink = {
  id?: string;
  label: string;
  url: string;
  kind?: "site" | "details" | "vk" | "telegram" | "instagram" | "phone" | "other" | string;
};

export type BalloonContent = {
  image: string;
  mapThumbnail: string;
  images?: Photo[];
  name: string;
  description: string;
  address: string;
  tip?: string;
  socials?: ExternalLink[];
  externalUrl?: string;
  url?: string;
  button?: string;
  [key: string]: unknown;
};

export type PlaceVisibility = {
  public?: boolean;
  communitySlugs?: string[];
  linkOnly?: boolean;
};

export type PlaceMapLink = {
  slug: string;
};

export type PlaceFeature = {
  type: "Feature";
  id: string | number;
  geometry: {
    type: "Point";
    coordinates: Coordinates;
  };
  properties: {
    id: string | number;
    balloonContent: BalloonContent;
    links?: ExternalLink[];
    categories?: PlaceCategorySlug[];
    event?: EventDetails;
    visibility?: PlaceVisibility;
    /** Место является входом в под-карту с указанным slug. */
    mapLink?: PlaceMapLink;
    /** Можно ли строить маршрут до места. По умолчанию true; false для представительных точек-порталов. */
    routable?: boolean;
    [key: string]: unknown;
  };
};

export function getPlaceId(place: PlaceFeature): string {
  return String(place.id);
}

export function getPlaceName(place: PlaceFeature): string {
  return place.properties.balloonContent.name;
}

export function isVisiblePlace(place: PlaceFeature): boolean {
  return place.properties.visibility?.public !== false && place.properties.visibility?.linkOnly !== true;
}

export function filterVisiblePlaces(places: PlaceFeature[]): PlaceFeature[] {
  return places.filter(isVisiblePlace);
}
