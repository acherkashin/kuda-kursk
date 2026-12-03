import type { ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { matchPath, MemoryRouter, useLocation } from "react-router";
import { eventCategories } from "../../domain/events";
import { EVENTS_MAP_SLUG, mainMap } from "../../domain/mapCatalog";
import { MapTopControls } from "./MapTopControls";

const mainCategories = [{ slug: "chalet", label: "🏡 Шале" }];
const mobileViewport = { viewport: { value: "mobile1", isRotated: false } };

function MapNavigationPreview(args: ComponentProps<typeof MapTopControls>) {
  const { pathname } = useLocation();
  const isEventsMap = Boolean(matchPath(`/maps/${EVENTS_MAP_SLUG}`, pathname));

  return (
    <MapTopControls
      {...args}
      activeCategory={isEventsMap ? args.activeCategory : null}
      categories={isEventsMap ? eventCategories : mainCategories}
      isEventsMap={isEventsMap}
      subtitle={isEventsMap ? "Афиша Курской области" : mainMap.description}
    />
  );
}

const meta = {
  title: "Map/Map Top Controls",
  component: MapTopControls,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story, { args, parameters }) => {
      const defaultPath = args.isEventsMap ? `/maps/${EVENTS_MAP_SLUG}` : "/maps/main";

      return (
        <MemoryRouter initialEntries={[parameters.mapPath ?? defaultPath]}>
          <Story />
        </MemoryRouter>
      );
    }
  ],
  render: (args) => <MapNavigationPreview {...args} />,
  args: {
    logo: mainMap.logo,
    title: mainMap.title,
    subtitle: mainMap.description,
    categories: mainCategories,
    showMapNavigation: true,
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

export const PlacesMap: Story = {};

export const EventsMap = {
  args: {
    subtitle: "Афиша Курской области",
    categories: eventCategories,
    activeCategory: "restaurant",
    isEventsMap: true,
    today: "2026-12-03",
    onDateChange: fn()
  }
} satisfies Story;

export const EventsMapFromDirectLink: Story = {
  args: EventsMap.args,
  parameters: { mapPath: `/maps/${EVENTS_MAP_SLUG}/?zoom=9.02` }
};

export const MobileEventsMap: Story = {
  args: EventsMap.args,
  globals: mobileViewport
};

export const MobileEventCategoriesOpen: Story = {
  ...MobileEventsMap,
  args: { ...EventsMap.args, selectedDate: "2026-12-19" },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Категории мероприятий/ }));
  }
};

export const MobileSearch: Story = {
  ...MobileEventsMap,
  play: async ({ canvas, userEvent }) => {
    const trigger = canvas.queryByRole("button", { name: "Открыть поиск" });
    if (trigger) await userEvent.click(trigger);
  }
};
