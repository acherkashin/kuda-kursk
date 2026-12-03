import { isEventCategorySlug, type EventCategorySlug } from "../../domain/events";

const eventCategoryEmoji = {
  sport: "🏅",
  restaurant: "🍽️",
  culture: "🎭",
  excursion: "🧭"
} satisfies Record<EventCategorySlug, string>;

export function EventCategoryEmoji({ slug }: { slug: string | null | undefined }) {
  if (!slug || !isEventCategorySlug(slug)) return null;

  return <span aria-hidden="true">{eventCategoryEmoji[slug]}</span>;
}
