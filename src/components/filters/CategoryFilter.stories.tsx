import type { Meta, StoryObj } from "@storybook/react-vite";
import { CategoryFilter } from "./CategoryFilter";

const futureCategories = [
  { slug: "coffee", label: "Кофейни" },
  { slug: "restaurants", label: "Рестораны" },
  { slug: "nature", label: "Природа" },
  { slug: "chalet", label: "🏡 Шале" },
  { slug: "culture", label: "Культура" },
  { slug: "kids", label: "С детьми" }
] as const;

const meta = {
  title: "Filters/CategoryFilter",
  component: CategoryFilter,
  decorators: [
    (Story) => (
      <div className="w-[min(760px,calc(100vw-32px))] bg-[var(--color-page)] p-4">
        <Story />
      </div>
    )
  ],
  parameters: {
    layout: "centered"
  },
  args: {
    onCategorySelect: () => undefined
  }
} satisfies Meta<typeof CategoryFilter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    activeCategories: [],
    categories: [{ slug: "chalet", label: "🏡 Шале" }]
  }
};

export const Selected: Story = {
  args: {
    activeCategories: ["chalet"],
    categories: [{ slug: "chalet", label: "🏡 Шале" }]
  }
};

export const MobileOverflow: Story = {
  args: {
    activeCategories: ["chalet"],
    categories: futureCategories
  },
  decorators: [
    (Story) => (
      <div className="w-[280px] overflow-hidden bg-[var(--color-page)]">
        <Story />
      </div>
    )
  ]
};

const eventsMapCategories = [
  { slug: "sport", label: "Спорт" },
  { slug: "restaurant", label: "Рестораны" },
  { slug: "culture", label: "Культура" },
  { slug: "excursion", label: "Экскурсии" }
];

const eventsMapInterests = [
  { slug: "kids", label: "Для детей" },
  { slug: "masterclass", label: "Мастер-классы" }
];

export const EventsMapWithInterests: Story = {
  args: {
    isEventsMap: true,
    activeCategories: ["restaurant"],
    categories: eventsMapCategories,
    interests: eventsMapInterests,
    activeInterests: ["masterclass"],
    onInterestToggle: () => undefined
  }
};

export const EventsMapMultipleFiltersSelected: Story = {
  args: {
    ...EventsMapWithInterests.args,
    activeCategories: ["restaurant", "culture"],
    activeInterests: ["kids", "masterclass"]
  }
};
