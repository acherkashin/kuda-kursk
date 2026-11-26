# Контракт аналитики

## Consent

До явного согласия пользователя:
- script Яндекс.Метрики не загружается;
- `window.ym` не создаётся приложением;
- события не отправляются;
- analytics cookies/localStorage Метрики не появляются из-за приложения.

Техническая запись согласия:

```ts
type AnalyticsConsent = {
  status: "accepted" | "rejected";
  policyVersion: string;
  updatedAt: string;
};
```

Ключ хранения: `kursk-map:analytics-consent:v1`.

Повторное управление согласием доступно через диалог «О проекте». После выбора `accepted` или `rejected` приложение не показывает отдельную плавающую кнопку настроек аналитики.

## Adapter

```ts
type AnalyticsEvent =
  | { name: "app_open"; params: { route: string; communitySlug?: string } }
  | { name: "search_used"; params: { queryLength: number; hasResults: boolean; resultCount: number } }
  | { name: "marker_selected"; params: { placeId: string | number; source: "map" | "list" } }
  | { name: "map_fit_places_clicked"; params: { mapSlug: string; placeCount: number; isFiltered: boolean } }
  | { name: "route_opened"; params: { placeId: string | number; provider: "yandex" | "2gis" | "google" } }
  | { name: "external_link_clicked"; params: { placeId: string | number; kind: string } }
  | { name: "community_map_opened"; params: { slug: string; placeCount: number; linkOnlyCount: number } }
  | { name: "events_map_opened"; params: { eventCount: number } }
  | { name: "events_category_selected"; params: { category: "sport" | "restaurant" | "culture" | "excursion" | "all" } }
  | { name: "event_selected"; params: { eventId: string; source: "map" } }
  | { name: "event_announcement_opened"; params: { eventId: string } }
  | { name: "event_booking_opened"; params: { eventId: string } }
  | { name: "submap_opened"; params: { fromPlaceId: string | number; toSlug: string } }
  | { name: "analytics_consent_changed"; params: { status: "accepted" | "rejected" } }
  | {
      name: "pwa_install_prompt_clicked";
      params: { platform: "android" | "ios" | "other"; source: "floating_notice" | "about_dialog" };
    }
  | {
      name: "pwa_install_prompt_result";
      params: {
        outcome: "accepted" | "dismissed";
        platform: "android" | "ios" | "other";
        source: "floating_notice" | "about_dialog";
      };
    }
  | {
      name: "pwa_install_dismissed";
      params: { platform: "android" | "ios" | "other"; source: "floating_notice" | "about_dialog" };
    }
  | { name: "pwa_app_installed"; params: { platform: "android" | "ios" | "other" } };
```

## Запрещённые данные

- Сырые поисковые запросы.
- Имена, телефоны, email и другие персональные данные.
- Произвольные URL внешних ссылок, если они могут содержать пользовательские параметры.
- User agent, raw platform strings и другие нестабильные browser fingerprints.
- Идентификаторы аккаунтов, потому что аккаунтов нет в v1.

## Mapping в Яндекс.Метрику

После consent adapter вызывает `ym(counterId, "reachGoal", event.name, event.params)` для событий взаимодействия и `ym(counterId, "hit", route)` для значимых route changes SPA.

Если `VITE_YANDEX_METRIKA_ID` отсутствует, adapter работает как no-op и не создаёт ошибок UI.

Событие `map_fit_places_clicked` отправляется только после явного нажатия кнопки вписывания мест. Оно содержит slug текущей публичной карты, число видимых мест и булев признак активного поиска или категории; текст запроса и другие пользовательские данные не передаются.

События афиши регистрируют загрузку карты, выбор фотобейджа и открытие оригинального анонса. В параметрах только число предстоящих событий, стабильный идентификатор карточки и источник выбора `map`. URL анонса не передаётся.

`events_category_selected` фиксирует выбор фильтра афиши по его slug. При сбросе выбранного фильтра передаётся `all`.

`event_booking_opened` фиксирует переход к записи после согласия на аналитику. В Метрику передаётся идентификатор события. Ссылки записи исключены из автоматического отслеживания переходов.
