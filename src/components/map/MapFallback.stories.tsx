import type { Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter } from "react-router";
import { CatalogBottomControls } from "../catalog/CatalogBottomControls";
import { CatalogViewLink } from "../catalog/CatalogViewLink";
import { MapFallback } from "./MapFallback";

const meta = {
  title: "Map/Fallback",
  component: MapFallback,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <MemoryRouter>
        <main className="relative h-dvh bg-[var(--color-page)]">
          <Story />
          <CatalogBottomControls view="map" viewLink={<CatalogViewLink view="list" to="/maps/events/list/" />} />
        </main>
      </MemoryRouter>
    )
  ]
} satisfies Meta<typeof MapFallback>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = { args: { state: "loading" } };
export const Error: Story = { args: { state: "error" } };
