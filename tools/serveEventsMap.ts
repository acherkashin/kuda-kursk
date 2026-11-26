import type { Plugin, ResolvedConfig } from "vite";
import { EVENTS_MAP_DATA_PATH } from "../src/domain/mapCatalog";
import { renderEventsGeoJson } from "./eventContent";

export function serveEventsMap(): Plugin {
  let config: ResolvedConfig;

  return {
    name: "events-map-content",
    configResolved(resolved) {
      config = resolved;
    },
    async buildStart() {
      if (config.command === "build") {
        this.emitFile({
          type: "asset",
          fileName: EVENTS_MAP_DATA_PATH.slice(1),
          source: await renderEventsGeoJson(config.root)
        });
      }
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split("?")[0] !== EVENTS_MAP_DATA_PATH) {
          next();
          return;
        }

        void renderEventsGeoJson(config.root).then((content) => {
          response.setHeader("Content-Type", "application/geo+json; charset=utf-8");
          response.setHeader("Cache-Control", "no-cache");
          response.end(content);
        }, next);
      });
    }
  };
}
