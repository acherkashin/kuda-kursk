import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { EVENT_PAGES_PREFIX } from "./src/domain/eventPage";
import { generateSeoArtifacts } from "./tools/generateSeoArtifacts";
import { serveEventsMap } from "./tools/serveEventsMap";

const githubPagesBase = "/";

export default defineConfig({
  base: githubPagesBase,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      injectRegister: false,
      includeAssets: [
        "pwa/icon-192.png",
        "pwa/icon-512.png",
        "pwa/apple-touch-icon.png",
        "pwa/favicon-32.png"
      ],
      manifest: {
        name: "Куда в Курске",
        short_name: "Куда в Курске",
        description: "Карта мест Курска для жителей и туристов",
        start_url: githubPagesBase,
        scope: githubPagesBase,
        display: "standalone",
        theme_color: "#f5f6f7",
        background_color: "#f5f6f7",
        icons: [
          { src: "pwa/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa/icon-512.png", sizes: "512x512", type: "image/png" }
        ]
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        globPatterns: ["**/*.{js,css,html,ico}"],
        globIgnores: ["event-page.html", `${EVENT_PAGES_PREFIX.slice(1)}**`],
        // Параметры списка обрабатывает React, а Workbox берёт тот же HTML из precache.
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^(category|interests|date|new|place|about|zoom)$/],
        navigateFallback: `${githubPagesBase}index.html`,
        navigateFallbackAllowlist: [/^\/(?:\?.*)?$/, /^\/maps\/[a-z0-9-]+\/?(?:\?.*)?$/],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/data/"),
            handler: "NetworkFirst",
            options: { cacheName: "kursk-map-data" }
          }
        ]
      },
      devOptions: { enabled: true }
    }),
    generateSeoArtifacts(),
    serveEventsMap()
  ],
  server: {
    host: "127.0.0.1",
    port: 5173
  },
  test: {
    globals: true,
    environment: "jsdom"
  }
});
