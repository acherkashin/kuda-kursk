import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Plugin, ResolvedConfig } from "vite";
import { EVENT_PAGES_PREFIX, eventPagePath, isEventId } from "../src/domain/eventPage";
import { EVENTS_MAP_SLUG, getMapPageTitle, publicMaps, type PublicMapConfig } from "../src/domain/mapCatalog";
import { readEventRecords, type EventFeature } from "./eventContent";
import { createEventPage } from "./renderEventPage";

const SITE_ORIGIN = "https://kudakursk.ru";
const EVENT_PAGE_TEMPLATE = "event-page.html";
const EVENT_CONTENT_MARKER = "<!-- EVENT:CONTENT -->";
const SEO_BLOCK_PATTERN = /<!-- SEO:START -->[\s\S]*?<!-- SEO:END -->/;
const VALID_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

type SeoMetadata = {
  title: string;
  description: string;
  canonicalUrl: string;
  imageUrl: string;
  largeImage?: boolean;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function escapeXml(value: string): string {
  return escapeHtml(value).replaceAll("'", "&apos;");
}

function appendSentence(text: string, sentence: string): string {
  const normalizedText = text.trim();
  const separator = /[.!?…]$/u.test(normalizedText) ? " " : ". ";

  return `${normalizedText}${separator}${sentence}`;
}

function createSeoMetadata(map: PublicMapConfig): SeoMetadata {
  const isMainMap = map.slug === "main";
  const isEventsMap = map.slug === EVENTS_MAP_SLUG;

  return {
    title: getMapPageTitle(map),
    description: isMainMap
      ? "Интерактивная карта интересных мест Курска для жителей и туристов: идеи для прогулок, отдыха, еды и новых впечатлений."
      : isEventsMap
        ? "Предстоящие мероприятия Курска и области на карте. Даты, площадки и ссылки на анонсы организаторов."
        : appendSentence(map.description, `Авторская подборка мест Курска на интерактивной карте «${map.title}».`),
    canonicalUrl: new URL(`/maps/${map.slug}/`, SITE_ORIGIN).href,
    imageUrl: new URL(map.logo, SITE_ORIGIN).href
  };
}

function renderSeoBlock(metadata: SeoMetadata): string {
  const title = escapeHtml(metadata.title);
  const description = escapeHtml(metadata.description);
  const canonicalUrl = escapeHtml(metadata.canonicalUrl);
  const imageUrl = escapeHtml(metadata.imageUrl);

  return `<!-- SEO:START -->
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${canonicalUrl}" />
    <meta property="og:site_name" content="Куда в Курске" />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="ru_RU" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${canonicalUrl}" />
    <meta property="og:image" content="${imageUrl}" />
    <meta property="og:image:alt" content="${title}" />
    <meta name="twitter:card" content="${metadata.largeImage ? "summary_large_image" : "summary"}" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${imageUrl}" />
    <!-- SEO:END -->`;
}

function replaceSeoBlock(html: string, metadata: SeoMetadata, additionalMarkup = ""): string {
  if (!SEO_BLOCK_PATTERN.test(html)) {
    throw new Error("Built index.html does not contain the expected SEO block markers");
  }

  return html.replace(SEO_BLOCK_PATTERN, () => renderSeoBlock(metadata) + additionalMarkup);
}

function renderSitemap(canonicalUrls: string[]): string {
  const urls = canonicalUrls
    .map((url) => `  <url>\n    <loc>${escapeXml(url)}</loc>\n  </url>`)
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

function renderEventDocument(template: string, feature: EventFeature) {
  if (!template.includes(EVENT_CONTENT_MARKER)) {
    throw new Error("Event template does not contain its content marker");
  }
  const { metadata, structuredData, markup } = createEventPage(feature, SITE_ORIGIN);
  const html = replaceSeoBlock(template, metadata, `\n    <script type="application/ld+json">${structuredData}</script>`)
    .replace(EVENT_CONTENT_MARKER, () => markup);
  return { html, canonicalUrl: metadata.canonicalUrl };
}

export function generateSeoArtifacts(): Plugin {
  let resolvedConfig: ResolvedConfig;

  return {
    name: "generate-seo-artifacts",
    config() {
      return { build: { rolldownOptions: { input: ["index.html", EVENT_PAGE_TEMPLATE] } } };
    },
    configResolved(config) {
      resolvedConfig = config;
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = request.url?.split("?")[0];
        if (!pathname?.startsWith(EVENT_PAGES_PREFIX)) {
          next();
          return;
        }

        const id = pathname.slice(EVENT_PAGES_PREFIX.length).replace(/\/$/, "");
        const serveEventPage = async () => {
          const records = isEventId(id) ? await readEventRecords(resolvedConfig.root) : [];
          const record = records.find(({ feature }) => feature.id === id);
          response.setHeader("Content-Type", "text/html; charset=utf-8");
          response.setHeader("Cache-Control", "no-cache");
          if (!record) {
            response.statusCode = 404;
            response.end('<!doctype html><html lang="ru"><meta charset="utf-8"><title>Мероприятие не найдено</title><h1>Мероприятие не найдено</h1><a href="/maps/events/">К афише</a></html>');
            return;
          }

          const template = await readFile(path.join(resolvedConfig.root, EVENT_PAGE_TEMPLATE), "utf8");
          const document = renderEventDocument(template, record.feature);
          response.end(await server.transformIndexHtml(pathname, document.html));
        };
        void serveEventPage().catch(next);
      });
    },
    async closeBundle() {
      if (resolvedConfig.command !== "build") return;
      const outputDirectory = path.resolve(resolvedConfig.root, resolvedConfig.build.outDir);
      const eventTemplatePath = path.join(outputDirectory, EVENT_PAGE_TEMPLATE);
      const [indexHtml, eventTemplate, eventRecords] = await Promise.all([
        readFile(path.join(outputDirectory, "index.html"), "utf8"),
        readFile(eventTemplatePath, "utf8"),
        readEventRecords(resolvedConfig.root)
      ]);
      const canonicalUrls: string[] = [];

      for (const map of publicMaps) {
        if (!VALID_SLUG_PATTERN.test(map.slug)) {
          throw new Error(`Map slug is not safe for a static route: ${map.slug}`);
        }

        const routeDirectory = path.join(outputDirectory, "maps", map.slug);
        await mkdir(routeDirectory, { recursive: true });
        const metadata = createSeoMetadata(map);
        await writeFile(path.join(routeDirectory, "index.html"), replaceSeoBlock(indexHtml, metadata));
        canonicalUrls.push(metadata.canonicalUrl);
      }

      for (const { feature } of eventRecords) {
        const document = renderEventDocument(eventTemplate, feature);
        const routeDirectory = path.join(outputDirectory, eventPagePath(feature.id));
        await mkdir(routeDirectory, { recursive: true });
        await writeFile(path.join(routeDirectory, "index.html"), document.html);
        canonicalUrls.push(document.canonicalUrl);
      }

      const robots = `User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`;
      await Promise.all([
        unlink(eventTemplatePath),
        writeFile(path.join(outputDirectory, "robots.txt"), robots),
        writeFile(path.join(outputDirectory, "sitemap.xml"), renderSitemap(canonicalUrls))
      ]);
    }
  };
}
