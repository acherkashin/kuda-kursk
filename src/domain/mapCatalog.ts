export const EVENTS_MAP_SLUG = "events";
export const EVENTS_MAP_DATA_PATH = "/data/events-map.json";

export type PublicMapConfig = {
  slug: string;
  title: string;
  description: string;
  logo: string;
  dataPath: string;
};

export const mainMap = {
  slug: "main",
  title: "Куда в Курске",
  description: "Путеводитель для местных",
  logo: "/brand/kuda-v-kurske-logo-128.webp",
  dataPath: "/data/main-map.json"
} as const satisfies PublicMapConfig;

// Карты, исходные геоданные которых хранятся в public/data.
export const mapCatalog = [
  mainMap,
  {
    slug: "dozapravka",
    title: "Дозаправка",
    description: "Не шефы и не гурманы. Наш вкус, наше мнение.",
    logo: "/brand/dozapravka-logo.jpg",
    dataPath: "/data/dozapravka-objects.json"
  },
  {
    slug: "illustrator-liza-silakova",
    title: "Иллюстратор Лиза Силакова",
    description: "Места для вдохновения",
    logo: "/brand/illustrator-liza-silakova-logo.webp",
    dataPath: "/data/illustrator-liza-silakova-objects.json"
  },
  {
    slug: "elena-koltysheva",
    title: "Елена Колтышева",
    description: "Подборка мест для впечатлений",
    logo: "/brand/elena-koltysheva-logo.webp",
    dataPath: "/data/elena-koltysheva-objects.json"
  }
] as const satisfies readonly PublicMapConfig[];

const eventsMap = {
  slug: EVENTS_MAP_SLUG,
  title: "Мероприятия",
  description: "Афиша Курской области",
  logo: "/brand/kuda-v-kurske-logo-128.webp",
  dataPath: EVENTS_MAP_DATA_PATH
} as const satisfies PublicMapConfig;

export const publicMaps = [...mapCatalog, eventsMap];

export function getMapPageTitle(map: PublicMapConfig): string {
  if (map.slug === EVENTS_MAP_SLUG) {
    return "Мероприятия Курской области — Куда в Курске";
  }

  return map.slug === "main" ? "Куда в Курске — карта интересных мест" : `${map.title} — карта мест в Курске`;
}

export function findMapBySlug(slug: string | undefined): PublicMapConfig | undefined {
  const normalizedSlug = slug?.trim();

  if (!normalizedSlug) {
    return undefined;
  }

  return publicMaps.find((map) => map.slug === normalizedSlug);
}
