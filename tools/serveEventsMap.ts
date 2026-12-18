import type { Plugin, ResolvedConfig } from "vite";
import { EVENT_ARCHIVE_DATA_PATH } from "../src/domain/eventPage";
import { getMoscowDate, hasUpcomingEventDate } from "../src/domain/events";
import { EVENTS_MAP_DATA_PATH } from "../src/domain/mapCatalog";
import { readEventRecords, type EventFeature } from "./eventContent";

async function renderEventsData(root: string) {
  const records = await readEventRecords(root);
  const today = getMoscowDate();
  const features: EventFeature[] = [];
  const archivedIds: EventFeature["id"][] = [];

  for (const { feature } of records) {
    if (hasUpcomingEventDate(feature.properties.event.dates, today)) {
      features.push(feature);
    } else {
      archivedIds.push(feature.id);
    }
  }

  return {
    [EVENTS_MAP_DATA_PATH]: JSON.stringify({ type: "FeatureCollection", features }),
    [EVENT_ARCHIVE_DATA_PATH]: JSON.stringify(archivedIds)
  };
}

export function serveEventsMap(): Plugin {
  let config: ResolvedConfig;

  return {
    name: "events-map-content",
    configResolved(resolved) {
      config = resolved;
    },
    async buildStart() {
      if (config.command === "build") {
        const artifacts = await renderEventsData(config.root);
        for (const [pathname, source] of Object.entries(artifacts)) {
          this.emitFile({ type: "asset", fileName: pathname.slice(1), source });
        }
      }
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = request.url?.split("?")[0];
        if (pathname !== EVENTS_MAP_DATA_PATH && pathname !== EVENT_ARCHIVE_DATA_PATH) {
          next();
          return;
        }

        void renderEventsData(config.root).then((artifacts) => {
          const type = pathname === EVENTS_MAP_DATA_PATH ? "application/geo+json" : "application/json";
          response.setHeader("Content-Type", `${type}; charset=utf-8`);
          response.setHeader("Cache-Control", "no-cache");
          response.end(artifacts[pathname]);
        }, next);
      });
    }
  };
}
