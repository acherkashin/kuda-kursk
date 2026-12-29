import { resolvePublicPath } from "../publicPath";
import { subscribeToForegroundResume } from "./foregroundResume";

type WorkboxLike = {
  addEventListener: (type: "controlling", listener: (event: { isUpdate?: boolean }) => void) => void;
  register: (options?: { immediate?: boolean }) => Promise<unknown>;
  update?: () => Promise<void>;
};

export type RegisterServiceWorkerOptions = {
  createWorkbox?: () => Promise<WorkboxLike>;
  reloadPage?: () => void;
};

let registered = false;

export function registerServiceWorker(options: RegisterServiceWorkerOptions = {}): void {
  if (
    (import.meta.env.DEV && !options.createWorkbox) ||
    typeof navigator === "undefined" ||
    (!("serviceWorker" in navigator) && !options.createWorkbox) ||
    (!options.createWorkbox && registered)
  ) {
    return;
  }

  if (!options.createWorkbox) registered = true;

  let hasReloadedForUpdate = false;
  const reloadPage = options.reloadPage ?? (() => window.location.reload());
  const reloadOnce = () => {
    if (hasReloadedForUpdate) return;
    hasReloadedForUpdate = true;
    reloadPage();
  };

  // Workbox captures isUpdate at registration time. Track the real
  // controller as well, including subsequent updates after the first claim.
  const container = navigator.serviceWorker;
  let controller = container?.controller ?? null;
  container?.addEventListener("controllerchange", () => {
    const next = container.controller;
    const isUpdate = Boolean(controller && next && controller !== next);
    controller = next;
    if (isUpdate) reloadOnce();
  });

  const createWorkbox =
    options.createWorkbox ??
    (async () => {
      const { Workbox } = await import("workbox-window");
      return new Workbox(resolvePublicPath("/sw.js"), { updateViaCache: "none" }) as WorkboxLike;
    });

  let workbox: WorkboxLike | undefined;
  let checking = false;
  const checkForUpdate = async () => {
    if (checking || hasReloadedForUpdate || navigator.onLine === false) return;
    checking = true;
    try {
      if (!workbox) {
        const candidate = await createWorkbox();
        candidate.addEventListener("controlling", (event) => {
          if (event.isUpdate) reloadOnce();
        });
        await candidate.register({ immediate: true });
        workbox = candidate;
      }
      if (!hasReloadedForUpdate) await workbox.update?.();
    } catch {
      // If the app starts offline or an update fails, retry on the next resume.
    } finally {
      checking = false;
    }
  };

  subscribeToForegroundResume(() => { void checkForUpdate(); });
  void checkForUpdate();
}
