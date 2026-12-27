import { expect, test } from "@playwright/test";
import type { EventCategorySlug, EventInterestSlug } from "../../src/domain/events";
import type { PlaceFeature } from "../../src/domain/places";
import { appPath } from "./support/appPath";
import { fillSearchBox } from "./support/searchControls";

const eventDate = "2031-03-11";
const nextDate = "2031-03-12";
const announcementUrl = "https://example.org/event-announcement";

function eventFixture(
  id: string,
  name: string,
  category: EventCategorySlug,
  date: string,
  interests?: EventInterestSlug[]
): PlaceFeature {
  return {
    type: "Feature",
    id,
    geometry: { type: "Point", coordinates: [36.19, 51.74] },
    properties: {
      id,
      categories: [category],
      links: [{ kind: "details", label: "Открыть анонс", url: announcementUrl }],
      balloonContent: {
        name,
        description: "Программа мероприятия",
        address: "Курск, ул. Ленина, 1",
        image: "",
        mapThumbnail: ""
      },
      event: { dates: [{ date }], price: null, booking: null, ...(interests ? { interests } : {}) }
    }
  };
}

test("карта мест и список сохраняют категорию и поиск, начатый в списке", async ({ page }) => {
  await page.goto(appPath("/maps/main"));

  const chalet = page.getByRole("button", { name: "🏡 Шале" });
  await chalet.click();
  await expect(chalet).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: "Показать список" }).click();
  await expect(page).toHaveURL((url) => url.pathname === appPath("/maps/main/list/chalet/"));

  const list = page.getByRole("region", { name: /Интересные места Курска/ });
  await fillSearchBox(page, "Песчаный");
  await expect(page.getByTestId("empty-results")).toBeVisible();
  await expect(list.getByRole("listitem")).toHaveCount(0);

  await fillSearchBox(page, "Шале у реки");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list.getByRole("link", { name: /Шале у реки/ })).toBeVisible();

  await page.getByRole("link", { name: "Показать карту" }).click();
  await expect(page).toHaveURL((url) =>
    url.pathname === appPath("/maps/main") && url.searchParams.get("category") === "chalet"
  );
  await expect(chalet).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("searchbox", { name: "Поиск мест" })).toHaveValue("Шале у реки");
  await expect(page.getByTestId("map-shell")).toHaveAttribute("data-place-count", "1");
});

test("карта афиши и список сохраняют дату и поиск, а категории списка дополняют друг друга", async ({ page, isMobile }) => {
  await page.clock.setFixedTime(new Date("2031-03-10T09:00:00+03:00"));
  await page.route((url) => url.pathname === appPath("/data/events-map.json"), (route) =>
    route.fulfill({
      json: {
        type: "FeatureCollection",
        features: [
          eventFixture("event-akvarel", "Выставка акварели", "culture", eventDate),
          eventFixture("event-origami", "Выставка оригами", "excursion", eventDate, ["kids"]),
          eventFixture("event-plakat", "Выставка плакатов", "culture", nextDate),
          eventFixture("event-medali", "Выставка медалей", "sport", eventDate),
          eventFixture("event-concert", "Весенний концерт", "culture", eventDate)
        ]
      }
    })
  );
  await page.goto(appPath("/maps/events"));

  const categoryMenu = page.getByRole("button", { name: /^Категории мероприятий/ });
  const filters = page.getByTestId("category-filter");
  if (isMobile) await categoryMenu.click();
  await filters.getByRole("button", { name: "Культура", exact: true }).click();

  await page.getByRole("button", { name: "Дата", exact: true }).click();
  const dateDialog = page.getByRole("dialog", { name: "Выбор даты мероприятия" });
  await dateDialog.getByRole("button", { name: /^11 марта 2031/ }).click();
  await expect(page).toHaveURL((url) => !url.searchParams.has("date"));
  await dateDialog.getByRole("button", { name: "Применить" }).click();
  await expect(page).toHaveURL((url) => url.searchParams.get("date") === eventDate);
  await fillSearchBox(page, "выставка");
  await expect(page.getByTestId("results-summary")).toContainText("1 мероприятие");

  await page.getByRole("link", { name: "Показать список" }).click();
  await expect(page).toHaveURL((url) =>
    url.pathname === appPath("/maps/events/list/culture/") && url.searchParams.get("date") === eventDate
  );
  const search = page.getByRole("searchbox", { name: "Поиск мероприятий" });
  const list = page.getByRole("region", { name: /^Афиша Курска/ });
  await expect(search).toHaveValue("выставка");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  const eventLink = list.getByRole("link", { name: /Выставка акварели/ });
  await expect(eventLink).toBeVisible();

  if (isMobile) await categoryMenu.click();
  await filters.getByRole("button", { name: "Для детей", exact: true }).click();
  await expect(page).toHaveURL((url) =>
    url.pathname === appPath("/maps/events/list/") &&
    url.searchParams.get("category") === "culture" &&
    url.searchParams.get("interests") === "kids" &&
    url.searchParams.get("date") === eventDate
  );
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(eventLink).toBeVisible();
  await expect(list.getByRole("link", { name: /Выставка оригами/ })).toBeVisible();

  await expect(eventLink).toHaveAttribute("href", appPath("/events/event-akvarel/"));
  await eventLink.click();
  const panel = page.getByTestId("place-details-panel");
  await expect(panel.getByRole("heading", { name: "Выставка акварели" })).toBeVisible();
  await expect(panel.getByRole("link", { name: "Страница мероприятия" })).toHaveCount(0);
  await expect(panel.getByRole("link", { name: "Открыть анонс" })).toHaveAttribute("href", announcementUrl);
  await panel.getByRole("button", { name: "Закрыть карточку" }).click();
  await expect(eventLink).toBeFocused();

  await page.getByRole("link", { name: "Показать карту" }).click();
  await expect(page).toHaveURL((url) =>
    url.pathname === appPath("/maps/events") &&
    url.searchParams.get("category") === "culture" &&
    url.searchParams.get("interests") === "kids" &&
    url.searchParams.get("date") === eventDate
  );
  await expect(search).toHaveValue("выставка");
  await expect(page.getByTestId("map-shell")).toBeVisible();
  await expect(page.getByTestId("results-summary")).toContainText("2 мероприятия");
});

test("список показывает полный период пересекающегося мероприятия и даты отдельных сеансов в фильтре", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2031-03-10T09:00:00+03:00"));
  const exhibition = eventFixture("exhibition", "Выставка", "culture", "2031-03-09");
  exhibition.properties.event!.dates = [{ date: "2031-03-09", endDate: "2031-03-15" }];
  const sessions = eventFixture("sessions", "Сеансы", "culture", "2031-03-11");
  sessions.properties.event!.dates = [{ date: "2031-03-11" }, { date: "2031-03-13" }, { date: "2031-03-16" }];
  const single = eventFixture("single", "Концерт", "culture", "2031-03-12");
  await page.route((url) => url.pathname === appPath("/data/events-map.json"), (route) => route.fulfill({ json: {
    type: "FeatureCollection", features: [exhibition, sessions, single]
  } }));
  await page.goto(appPath("/maps/events/list/?date=2031-03-11..2031-03-14"));
  const list = page.getByRole("region", { name: "Афиша Курска" });
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await expect(list.getByRole("link", { name: "Выставка" })).toHaveAccessibleDescription(/9–15 мар\. 2031/);
  await expect(list.getByRole("link", { name: "Сеансы" })).toHaveAccessibleDescription(/11 мар\. 2031.*13 мар\. 2031/);
  await expect(list.getByRole("link", { name: "Сеансы" })).not.toHaveAccessibleDescription(/16 мар/);
  await expect(list.getByRole("link", { name: "Концерт" })).toHaveAccessibleDescription(/^12 мар\. 2031/);
  await page.goto(appPath("/maps/events/list/"));
  await expect(list.getByRole("link", { name: "Выставка" })).toHaveAccessibleDescription(/9–15 мар\. 2031/);
});

test.describe("страницы списков без JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("списки и категории доступны по прямым ссылкам и перечислены в sitemap", async ({ page, request }) => {
    await page.goto(appPath("/maps/main/list/"));
    await expect(page.getByRole("heading", { name: "Интересные места Курска" })).toBeVisible();
    await page.getByRole("link", { name: "🏡 Шале" }).click();
    await expect(page.getByRole("heading", { name: "Интересные места Курска — Шале" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Шале у реки", exact: true }))
      .toHaveAttribute("href", /\/maps\/main\/list\/chalet\/\?place=.+/);

    await page.goto(appPath("/maps/events/list/"));
    await page.getByRole("link", { name: "Для детей", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Афиша Курска — Для детей" })).toBeVisible();
    await expect(page.locator('link[rel="canonical"]'))
      .toHaveAttribute("href", "https://kudakursk.ru/maps/events/list/kids/");

    const sitemap = await request.get(appPath("/sitemap.xml"));
    await expect(sitemap).toBeOK();
    const xml = await sitemap.text();
    for (const path of ["/maps/main/list/", "/maps/main/list/chalet/", "/maps/events/list/", "/maps/events/list/kids/"]) {
      expect(xml).toContain(`<loc>https://kudakursk.ru${path}</loc>`);
    }
  });
});
