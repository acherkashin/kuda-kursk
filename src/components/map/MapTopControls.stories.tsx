import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { eventCategories } from "../../domain/events";
import { MapTopControls } from "./MapTopControls";

const meta = {
  title: "Map/Map Top Controls",
  component: MapTopControls,
  parameters: { layout: "fullscreen" },
  args: {
    logo: "/brand/kuda-v-kurske-logo-128.webp",
    title: "Куда в Курске",
    subtitle: "Путеводитель для местных",
    categories: [{ slug: "chalet", label: "🏡 Шале" }],
    activeCategory: null,
    query: "",
    onAboutOpen: fn(),
    onCategorySelect: fn(),
    onQueryChange: fn(),
    onQueryReset: fn()
  }
} satisfies Meta<typeof MapTopControls>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EventsEntry: Story = {
  args: { onEventsOpen: fn() }
};

export const EventsMap: Story = {
  args: {
    title: "Мероприятия",
    subtitle: "Афиша Курской области",
    categories: eventCategories,
    activeCategory: "restaurant",
    isEventsMap: true,
    onBackToMain: fn()
  }
};
