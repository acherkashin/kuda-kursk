import type { Meta, StoryObj } from "@storybook/react-vite";
import type { PlaceFeature } from "../../domain/places";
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
    entries: [{ place, date: undefined }],
    state: "ready",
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
    summary: "Предстоящих мероприятий пока нет",
    emptyCategoryHref: "/maps/events/list/",
    emptyCategoryLabel: "Вся афиша"
  }
};
