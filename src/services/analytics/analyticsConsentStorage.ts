import { ANALYTICS_CONSENT_STORAGE_KEY, type AnalyticsConsent } from "../../domain/analyticsEvents";

export function readStoredAnalyticsConsent(): AnalyticsConsent | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(ANALYTICS_CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AnalyticsConsent | null;
    return parsed?.status === "accepted" || parsed?.status === "rejected" ? parsed : null;
  } catch {
    return null;
  }
}

export function storeAnalyticsConsent(consent: AnalyticsConsent) {
  window.localStorage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, JSON.stringify(consent));
}
