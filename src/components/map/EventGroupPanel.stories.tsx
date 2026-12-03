import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import type { PlaceFeature } from "../../domain/places";
import { EventGroupPanel } from "./EventGroupPanel";

const event = (id: string, name: string, date: string, time: string, description: string, mapThumbnail = ""): PlaceFeature => ({
  type: "Feature", id, geometry: { type: "Point", coordinates: [36.19, 51.73] },
  properties: { id, balloonContent: { image: "", mapThumbnail, name, description, address: "Курск, улица Ленина, 1" },
    event: { dates: [{ date, time }], price: null, booking: null } }
});

const meta = {
  title: "Map/Event Group Panel",
  component: EventGroupPanel,
  parameters: { layout: "fullscreen" },
  args: {
    places: [
      event("one", "Органный концерт", "2099-12-05", "19:00",
        "В костёле прозвучат произведения Баха и Букстехуде.",
        "/place-map-thumbnails/112-5da9b0ab9a.webp"),
      event("two", "Концерт в воскресенье", "2099-12-06", "18:00",
        "В воскресенье на площадке выступит местная группа с новой программой.")
    ],
    onClose: fn(),
    onSelect: fn()
  }
} satisfies Meta<typeof EventGroupPanel>;
export default meta;
type Story = StoryObj<typeof meta>;
export const MultipleEvents: Story = {};
export const NamedVenue: Story = {
  args: {
    places: meta.args.places.map((place) => ({
      ...place,
      properties: { ...place.properties, event: { ...place.properties.event!, venue: "Концертный зал" } }
    }))
  }
};
export const WithoutDescription: Story = {
  args: { places: [event("one", "Вечер джаза", "2099-12-05", "19:00", "")] }
};
