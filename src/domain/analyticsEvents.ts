import type { EventCategorySlug, EventInterestSlug } from "./events";

export type AnalyticsConsentStatus = "accepted" | "rejected";
export type PwaInstallAnalyticsPlatform = "android" | "ios" | "other";
export type PwaInstallAnalyticsSource = "floating_notice" | "about_dialog";

export type AnalyticsConsent = {
  status: AnalyticsConsentStatus;
  policyVersion: string;
  updatedAt: string;
};

export type AnalyticsEvent =
  | { name: "app_open"; params: { route: string; mapSlug?: string } }
  | { name: "search_used"; params: { queryLength: number; hasResults: boolean; resultCount: number } }
  | { name: "marker_selected"; params: { placeId: string | number; source: "map" | "list" } }
  | { name: "map_fit_places_clicked"; params: { mapSlug: string; placeCount: number; isFiltered: boolean } }
  | { name: "route_opened"; params: { placeId: string | number; provider: "yandex" | "2gis" | "google" } }
  | { name: "external_link_clicked"; params: { placeId: string | number; kind: string } }
  | { name: "community_map_opened"; params: { slug: string; placeCount: number; linkOnlyCount: number } }
  | { name: "map_mode_places_selected" | "map_mode_events_selected" | "event_marker_selected"; params?: never }
  | { name: "events_map_opened"; params: { eventCount: number } }
  | { name: "events_new_filter_changed"; params: { action: "selected" | "cleared" } }
  | { name: "events_date_filter_changed"; params: { action: "selected"; mode: "day" | "range" } | { action: "cleared" } }
  | { name: "events_category_selected"; params: { category: EventCategorySlug | "all"; action: "selected" | "cleared" } }
  | { name: "events_interests_filter_changed"; params: { interest: EventInterestSlug | "all"; action: "selected" | "cleared" } }
  | { name: "event_location_opened"; params: { eventCount: number } }
  | { name: "map_view_changed"; params: { section: "places" | "events"; view: "map" | "list" } }
  | { name: "event_selected"; params: { eventId: string; source: "map" | "list" } }
  | { name: "event_page_opened"; params: { eventId: string; status: "upcoming" | "past" } }
  | { name: "event_announcement_opened"; params: { eventId: string } }
  | { name: "event_booking_opened"; params: { eventId: string } }
  | { name: "submap_opened"; params: { fromPlaceId: string | number; toSlug: string } }
  | { name: "analytics_consent_changed"; params: { status: AnalyticsConsentStatus } }
  | { name: "pwa_install_prompt_clicked"; params: { platform: PwaInstallAnalyticsPlatform; source: PwaInstallAnalyticsSource } }
  | {
      name: "pwa_install_prompt_result";
      params: {
        outcome: "accepted" | "dismissed";
        platform: PwaInstallAnalyticsPlatform;
        source: PwaInstallAnalyticsSource;
      };
    }
  | { name: "pwa_install_dismissed"; params: { platform: PwaInstallAnalyticsPlatform; source: PwaInstallAnalyticsSource } }
  | { name: "pwa_app_installed"; params: { platform: PwaInstallAnalyticsPlatform } };

export const ANALYTICS_CONSENT_STORAGE_KEY = "kursk-map:analytics-consent:v1";
export const ANALYTICS_POLICY_VERSION = "2026-05-31";
