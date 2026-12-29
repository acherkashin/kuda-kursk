import { NewEventBadge } from "./NewEventBadge";
import type { MouseEventHandler, PointerEventHandler } from "react";

type Props = {
  id: string | number;
  name: string;
  label: string;
  date: string;
  thumbnail: string;
  selected: boolean;
  isNew?: boolean;
  onPointerDown?: PointerEventHandler<HTMLButtonElement>;
  onClick?: MouseEventHandler<HTMLButtonElement>;
};

export function EventMarkerButton({ id, name, label, date, thumbnail, selected, isNew = false, onPointerDown, onClick }: Props) {
  return (
    <button type="button" data-event-marker={id} data-testid="map-place-control"
      aria-label={label} aria-pressed={selected}
      className="group pointer-events-auto absolute -top-7 -left-7 size-14 cursor-pointer rounded-xl border-2 border-white bg-zinc-200 [translate:var(--marker-offset)] transition-[translate] duration-200 ease-out select-none hover:border-[var(--color-accent)] focus-visible:outline-2 aria-pressed:border-[var(--color-accent)] motion-reduce:transition-none"
      onPointerDown={onPointerDown}
      onClick={onClick}>
      {thumbnail && <img alt="" draggable={false} src={thumbnail} onError={event => { event.currentTarget.hidden = true; }} decoding="async" className="pointer-events-none size-full rounded-[9px] object-cover" />}
      {isNew && <NewEventBadge marker />}
      {date && <span className="absolute bottom-full left-1/2 -translate-x-1/2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-1.5 text-[9px] leading-3 font-bold whitespace-nowrap">{date}</span>}
      <span className="pointer-events-none absolute top-full left-1/2 hidden w-32 -translate-x-1/2 text-center text-xs leading-tight font-bold text-black [text-shadow:0_1px_2px_white,0_-1px_2px_white] group-focus-visible:block group-aria-pressed:block [@media(hover:hover)]:group-hover:block">{name}</span>
    </button>
  );
}
