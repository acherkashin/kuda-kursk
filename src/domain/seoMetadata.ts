import { catalogListHeading, catalogPath, type ListMapSlug } from "./catalogList";
import { EVENTS_MAP_SLUG, getMapPageTitle, mainMap, type PublicMapConfig } from "./mapCatalog";

export const SITE_ORIGIN = "https://kudakursk.ru";

export type SeoMetadata = {
  title: string;
  description: string;
  canonicalUrl: string;
  imageUrl: string;
  largeImage?: boolean;
  noIndex?: boolean;
};

type SeoMetaTag = {
  attribute: "name" | "property";
  key: string;
  content: string;
};

export function createMapSeoMetadata(map: PublicMapConfig): SeoMetadata {
  const description = map.description.trim();
  const separator = /[.!?…]$/u.test(description) ? " " : ". ";

  return {
    title: getMapPageTitle(map),
    description: map.slug === mainMap.slug
      ? "Интерактивная карта интересных мест Курска для жителей и туристов: идеи для прогулок, отдыха, еды и новых впечатлений."
      : map.slug === EVENTS_MAP_SLUG
        ? "Предстоящие мероприятия Курска и области на карте. Даты, площадки и ссылки на анонсы организаторов."
        : `${description}${separator}Авторская подборка мест Курска на интерактивной карте «${map.title}».`,
    canonicalUrl: new URL(`/maps/${map.slug}/`, SITE_ORIGIN).href,
    imageUrl: new URL(map.logo, SITE_ORIGIN).href
  };
}

export function createListSeoMetadata(map: PublicMapConfig, slug: ListMapSlug, category?: { slug: string; label: string }): SeoMetadata {
  const events = map.slug === EVENTS_MAP_SLUG;
  const label = category?.label.replace(/^\p{Extended_Pictographic}\s+/u, "");
  const title = catalogListHeading(slug, category);
  return {
    ...createMapSeoMetadata(map),
    title: `${title} — Куда в Курске`,
    description: events
      ? `Предстоящие мероприятия Курска и области${label ? ` в категории «${label}»` : ""}. Даты, площадки и подробности событий.`
      : `Список интересных мест Курска${label ? ` в категории «${label}»` : ""}. Адреса и идеи для прогулок и отдыха.`,
    canonicalUrl: new URL(catalogPath(slug, "list", category?.slug), SITE_ORIGIN).href
  };
}

export function getSeoMetaTags(metadata: SeoMetadata): SeoMetaTag[] {
  return [
    { attribute: "name", key: "description", content: metadata.description },
    { attribute: "name", key: "robots", content: metadata.noIndex ? "noindex, follow" : "index, follow" },
    { attribute: "property", key: "og:site_name", content: mainMap.title },
    { attribute: "property", key: "og:type", content: "website" },
    { attribute: "property", key: "og:locale", content: "ru_RU" },
    { attribute: "property", key: "og:title", content: metadata.title },
    { attribute: "property", key: "og:description", content: metadata.description },
    { attribute: "property", key: "og:url", content: metadata.canonicalUrl },
    { attribute: "property", key: "og:image", content: metadata.imageUrl },
    { attribute: "property", key: "og:image:alt", content: metadata.title },
    { attribute: "name", key: "twitter:card", content: metadata.largeImage ? "summary_large_image" : "summary" },
    { attribute: "name", key: "twitter:title", content: metadata.title },
    { attribute: "name", key: "twitter:description", content: metadata.description },
    { attribute: "name", key: "twitter:image", content: metadata.imageUrl }
  ];
}
