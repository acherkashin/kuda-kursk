import type { CatalogListEventTag } from "../../domain/catalogList";

const tagColors: Record<CatalogListEventTag["slug"], string> = {
  sport: "bg-[#dcfce7] text-[#166534]",
  masterclass: "bg-[#fef3c7] text-[#854d0e]",
  culture: "bg-[#f3e8ff] text-[#6d28d9]",
  restaurant: "bg-[#e8edf5] text-[#334155]",
  excursion: "bg-[#e8edf5] text-[#334155]",
  kids: "bg-[#f1f5f9] text-[#475569]"
};

export function EventFormatTags({ id, tags }: { id: string; tags: CatalogListEventTag[] }) {
  return (
    <span id={id} className="mt-[3px] mb-0.5 flex flex-wrap items-center gap-1">
      <span className="sr-only">{tags.map(({ label }) => label).join(", ")}</span>
      {tags.map(({ slug, label }) => (
        <span key={slug} aria-hidden="true" className={`max-w-full rounded-[5px] px-[5px] py-px text-[11px] leading-4 font-semibold [overflow-wrap:anywhere] ${tagColors[slug]}`}>
          {label}
        </span>
      ))}
    </span>
  );
}
