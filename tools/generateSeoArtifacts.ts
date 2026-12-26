import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Plugin, ResolvedConfig } from "vite";
import { EVENT_PAGES_PREFIX, eventPagePath, isEventId } from "../src/domain/eventPage";
import { findMapBySlug, mainMap, publicMaps } from "../src/domain/mapCatalog";
import { createMapSeoMetadata, getSeoMetaTags, SITE_ORIGIN, type SeoMetadata } from "../src/domain/seoMetadata";
import { readEventRecords, type EventFeature } from "./eventContent";
import { createEventPage } from "./renderEventPage";

const EVENT_PAGE_TEMPLATE = "event-page.html";
const EVENT_CONTENT_MARKER = "<!-- EVENT:CONTENT -->";
const SEO_BLOCK_PATTERN = /<!-- SEO:START -->[\s\S]*?<!-- SEO:END -->/;
const VALID_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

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

function renderSeoBlock(metadata: SeoMetadata): string {
  const tags = getSeoMetaTags(metadata)
    .map(({ attribute, key, content }) => `    <meta ${attribute}="${key}" content="${escapeHtml(content)}" />`)
    .join("\n");

  return `<!-- SEO:START -->
    <title>${escapeHtml(metadata.title)}</title>
    <link rel="canonical" href="${escapeHtml(metadata.canonicalUrl)}" />
${tags}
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

function renderRobots(): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`;
}

function createSitemap(eventIds: string[]): string {
  return renderSitemap([
    ...publicMaps.map((map) => createMapSeoMetadata(map).canonicalUrl),
    ...eventIds.map((id) => new URL(eventPagePath(id), SITE_ORIGIN).href)
  ]);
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
    transformIndexHtml(html, context) {
      const pathname = (context.originalUrl ?? context.path).split("?")[0];
      const map = pathname === "/" || pathname === "/index.html"
        ? mainMap
        : findMapBySlug(/^\/maps\/([^/]+)\/?$/.exec(pathname)?.[1]);
      return map ? replaceSeoBlock(html, createMapSeoMetadata(map)) : html;
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        const url = new URL(request.url ?? "/", "http://localhost");
        const slug = /^\/maps\/([^/]+)$/.exec(url.pathname)?.[1];
        if (!findMapBySlug(slug)) {
          next();
          return;
        }
        response.writeHead(301, { Location: `${url.pathname}/${url.search}` });
        response.end();
      });
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = request.url?.split("?")[0];
        if (pathname === "/robots.txt") {
          response.setHeader("Content-Type", "text/plain; charset=utf-8");
          response.setHeader("Cache-Control", "no-cache");
          response.end(renderRobots());
          return;
        }
        if (pathname === "/sitemap.xml") {
          const serveSitemap = async () => {
            const records = await readEventRecords(resolvedConfig.root);
            response.setHeader("Content-Type", "application/xml; charset=utf-8");
            response.setHeader("Cache-Control", "no-cache");
            response.end(createSitemap(records.map(({ feature }) => feature.id)));
          };
          void serveSitemap().catch(next);
          return;
        }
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
    async writeBundle() {
      if (resolvedConfig.command !== "build") return;
      const outputDirectory = path.resolve(resolvedConfig.root, resolvedConfig.build.outDir);
      const eventTemplatePath = path.join(outputDirectory, EVENT_PAGE_TEMPLATE);
      const [indexHtml, eventTemplate, eventRecords] = await Promise.all([
        readFile(path.join(outputDirectory, "index.html"), "utf8"),
        readFile(eventTemplatePath, "utf8"),
        readEventRecords(resolvedConfig.root)
      ]);
      for (const map of publicMaps) {
        if (!VALID_SLUG_PATTERN.test(map.slug)) {
          throw new Error(`Map slug is not safe for a static route: ${map.slug}`);
        }

        const routeDirectory = path.join(outputDirectory, "maps", map.slug);
        await mkdir(routeDirectory, { recursive: true });
        const metadata = createMapSeoMetadata(map);
        await writeFile(path.join(routeDirectory, "index.html"), replaceSeoBlock(indexHtml, metadata));
      }

      for (const { feature } of eventRecords) {
        const document = renderEventDocument(eventTemplate, feature);
        const routeDirectory = path.join(outputDirectory, eventPagePath(feature.id));
        await mkdir(routeDirectory, { recursive: true });
        await writeFile(path.join(routeDirectory, "index.html"), document.html);
      }

      await Promise.all([
        unlink(eventTemplatePath),
        writeFile(path.join(outputDirectory, "robots.txt"), renderRobots()),
        writeFile(path.join(outputDirectory, "sitemap.xml"), createSitemap(eventRecords.map(({ feature }) => feature.id)))
      ]);
    }
  };
}
