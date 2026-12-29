import type { Meta, StoryObj } from "@storybook/react-vite";
import type { PlaceFeature } from "../../domain/places";
import { ResultsSummary } from "../filters/ResultsSummary";
import { CatalogList } from "./CatalogList";

const place: PlaceFeature = {
  type: "Feature",
  id: "park",
  geometry: { type: "Point", coordinates: [36.18, 51.74] },
  properties: {
    id: "park",
    balloonContent: {
      name: "Парк Боева дача",
      address: "Курск, улица Боева Дача",
      description: "Парк для прогулок",
      image: "",
      mapThumbnail: ""
    }
  }
};

const meta = {
  title: "Catalog/Catalog List",
  component: CatalogList,
  parameters: { layout: "fullscreen" },
  args: {
    title: "Интересные места Курска",
    entries: [{ place, date: undefined, dateLabel: undefined }],
    state: "ready",
    summary: <ResultsSummary count={1} total={1} isFiltered={false} isList />,
    detailsOpen: false,
    onSelect: () => undefined,
    getHref: () => "/maps/main/list/?place=park"
  }
} satisfies Meta<typeof CatalogList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Places: Story = {};

export const EmptyCategory: Story = {
  args: {
    title: "Афиша Курска — Экскурсии",
    entries: [],
    summary: <ResultsSummary count={0} total={0} isFiltered isList isEventsMap emptyCategory />,
    emptyCategoryHref: "/maps/events/list/",
    emptyCategoryLabel: "Вся афиша"
  }
};

export const NewEvent: Story = {
  args: {
    title: "Афиша Курска",
    today: "2026-12-29",
    entries: [{
      place: { ...place, properties: { ...place.properties, categories: ["culture"], event: {
        dates: [{ date: "2027-01-02" }], price: "Бесплатно", booking: null, addedDate: "2026-12-29", interests: ["masterclass", "kids"]
      } } },
      date: "2027-01-02", dateLabel: "2 янв. 2027 г."
    }]
  }
};
