import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { EventDateFilter } from "./EventDateFilter";

const meta = {
  title: "Filters/Event Date Filter",
  component: EventDateFilter,
  parameters: { layout: "centered" },
  args: { today: "2026-12-03", value: null, isMobile: false, onChange: () => {} },
  render: (args) => {
    function Preview() {
      const [value, setValue] = useState(args.value);
      return <EventDateFilter {...args} value={value} onChange={setValue} />;
    }
    return <Preview />;
  }
} satisfies Meta<typeof EventDateFilter>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Selected: Story = { args: { value: { start: "2026-12-19", end: "2026-12-19" } } };
export const Mobile: Story = {
  args: { isMobile: true, value: { start: "2026-12-19", end: "2026-12-22" } },
  globals: { viewport: { value: "mobile1", isRotated: false } },
  parameters: { layout: "padded" }
};
export const CalendarOpen: Story = { play: async ({ canvas, userEvent }) => { await userEvent.click(canvas.getByRole("button", { name: /дата/i })); } };
export const MobileCalendarWithSelection: Story = {
  ...Mobile,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /диапазон дат/i }));
  }
};
export const CalendarWithRangeDraft: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Дата$/ }));
    await userEvent.click(canvas.getByRole("button", { name: /^19 декабря/ }));
    await userEvent.click(canvas.getByRole("button", { name: /^22 декабря/ }));
  }
};
