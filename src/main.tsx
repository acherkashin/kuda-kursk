import React from "react";
import { createRoot } from "react-dom/client";
import "maplibre-gl/dist/maplibre-gl.css";
import { AppRouter } from "./app/router";
import { registerServiceWorker } from "./services/pwa/registerServiceWorker";
import { initializeAnalyticsSessionOptOut } from "./config/analytics";

initializeAnalyticsSessionOptOut();
registerServiceWorker();

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Root element #root was not found");
}

createRoot(rootElement).render(
  <React.StrictMode>
    <AppRouter />
  </React.StrictMode>
);
