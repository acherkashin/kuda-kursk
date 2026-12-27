import type { Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter } from "react-router";
import { ResultsSummary } from "../filters/ResultsSummary";
import { PwaInstallNotice } from "../pwa/PwaInstallNotice";
import { CatalogBottomControls } from "./CatalogBottomControls";
import { CatalogViewLink } from "./CatalogViewLink";

const meta = {
  title: "Catalog/Bottom Controls",
  component: CatalogBottomControls,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <MemoryRouter>
        <main className="flex min-h-dvh flex-col justify-end bg-[var(--color-page)]">
          <Story />
        </main>
      </MemoryRouter>
    )
  ],
} satisfies Meta<typeof CatalogBottomControls>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MapView: Story = {
  args: {
    view: "map",
    viewLink: <CatalogViewLink view="list" to="/maps/events/list/" />,
    status: <ResultsSummary count={77} total={93} isFiltered isEventsMap />
  }
};

export const ListView: Story = {
  args: {
    view: "list",
    viewLink: <CatalogViewLink view="map" to="/maps/events" />
  }
};

export const MobileInstallNotice: Story = {
  args: {
    ...MapView.args,
    notice: (
      <PwaInstallNotice
        isStacked
        installMode="manual-ios"
        platform="ios"
        onDismiss={() => undefined}
        onInstallClick={() => undefined}
      />
    )
  },
  globals: { viewport: { value: "mobile1", isRotated: false } }
};
