import { isEventInterestSlug, type EventInterestSlug } from "../../domain/events";

const eventInterestEmoji = {
  kids: "🧒",
  masterclass: "🎨"
} satisfies Record<EventInterestSlug, string>;

export function EventInterestEmoji({ slug }: { slug: string | null | undefined }) {
  if (!slug || !isEventInterestSlug(slug)) return null;

  return <span aria-hidden="true">{eventInterestEmoji[slug]}</span>;
}
