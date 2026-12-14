import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useRef } from "react";
import { EventPage } from "./EventPage";

const meta = {
  title: "Events/Event page",
  component: EventPage,
  parameters: { layout: "fullscreen" },
  decorators: [
    function WithVenueMap(Story) {
      const wrapper = useRef<HTMLDivElement>(null);
      useEffect(() => {
        const map = wrapper.current?.querySelector<HTMLElement>("[data-event-map]");
        if (!map) return;
        let disposed = false;
        let remove: (() => void) | undefined;
        void import("../../event-page/venueMap").then(({ mountVenueMap }) => {
          if (!disposed) remove = mountVenueMap(map);
        });
        return () => {
          disposed = true;
          remove?.();
        };
      }, []);
      return <div ref={wrapper}><Story /></div>;
    }
  ],
  args: {
    id: "event-knizhnyy-klub-kometa-rozhdestvenskie-kanikuly-2026-12-27",
    name: "Книжный клуб «Кометы»: «Рождественские каникулы»",
    category: "culture",
    description: "На декабрьской встрече книжного клуба обсудят «Рождественские каникулы» Сомерсета Моэма. Книгу можно прочитать заранее и принести свои вопросы к обсуждению.",
    image: "/place-images/event-knizhnyy-klub-kometa-rozhdestvenskie-kanikuly-2026-12-27-image-knizhnyy-klub-komety-rozhdestvenskie-kanikuly-420f336777.webp",
    address: "Курск, улица Ленина, 24/1",
    coordinates: [36.191675, 51.736146],
    announcement: "https://t.me/kometa_coffe/706",
    details: {
      dates: [{ date: "2026-12-27" }],
      venue: "Тренинг-центр «Кометы»",
      price: null,
      booking: null
    },
    endDate: "2026-12-27",
    ended: false
  }
} satisfies Meta<typeof EventPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Upcoming: Story = {};
export const Past: Story = { args: { ended: true } };
export const WithoutCover: Story = { args: { image: "" } };
