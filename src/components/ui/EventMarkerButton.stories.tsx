import type { Meta, StoryObj } from "@storybook/react-vite";
import { EventMarkerButton } from "./EventMarkerButton";

const meta = {
  title: "Map/Event Marker",
  component: EventMarkerButton,
  parameters: { layout: "centered" },
  decorators: [Story => <div className="relative"><Story /></div>],
  args: {
    id: "organ",
    name: "Орган сквозь время",
    label: "Орган сквозь время, 6 дек",
    date: "6 дек",
    thumbnail: "/place-map-thumbnails/event-organ-skvoz-vremya-2026-12-06-map-thumbnail-organ-skvoz-vremya-a6a3dc0e58.webp",
    selected: false
  }
} satisfies Meta<typeof EventMarkerButton>;

export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Selected: Story = { args: { selected: true } };
export const WithoutPhoto: Story = { args: { thumbnail: "" } };

export const NewEvent: Story = { args: { isNew: true } };
