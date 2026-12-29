/** Safari/PWA can restore an existing document rather than navigating again. */
export function subscribeToForegroundResume(onResume: () => void): () => void {
  let lastResume = 0;
  const resume = () => {
    if (document.visibilityState === "hidden") return;
    const now = Date.now();
    // iOS can emit visibilitychange, pageshow and focus for the same resume.
    if (now - lastResume < 1000) return;
    lastResume = now;
    onResume();
  };
  const pageShow = (event: PageTransitionEvent) => {
    if (event.persisted) resume();
  };

  document.addEventListener("visibilitychange", resume);
  window.addEventListener("focus", resume);
  window.addEventListener("pageshow", pageShow);
  window.addEventListener("online", resume);
  return () => {
    document.removeEventListener("visibilitychange", resume);
    window.removeEventListener("focus", resume);
    window.removeEventListener("pageshow", pageShow);
    window.removeEventListener("online", resume);
  };
}
