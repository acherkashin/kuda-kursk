import type { EventParticipation } from "../../domain/events";
import { ButtonLink } from "../ui/ButtonLink";

type EventParticipationDetailsProps = EventParticipation & {
  onBookingOpen?: (() => void) | undefined;
};

export function EventParticipationDetails({ price, booking, onBookingOpen }: EventParticipationDetailsProps) {
  if (price === null && booking === null) {
    return null;
  }

  return (
    <dl className="m-0 grid gap-3 border-t border-[var(--color-line)] pt-3 text-sm text-[var(--color-text-secondary)]">
      {price !== null ? (
        <div className="grid gap-1">
          <dt className="font-semibold text-[var(--color-text)]">Стоимость</dt>
          <dd className="m-0 break-words">{price}</dd>
        </div>
      ) : null}
      {booking !== null ? (
        <div className="grid gap-1" data-event-booking="">
          <dt className="font-semibold text-[var(--color-text)]">Запись и бронирование</dt>
          <dd className="m-0 min-w-0 break-words">
            {booking.url ? (
              <ButtonLink
                className="ym-disable-tracklink max-w-full justify-start text-left"
                href={booking.url}
                target={booking.url.startsWith("https:") ? "_blank" : undefined}
                rel="noreferrer"
                onClick={onBookingOpen}
              >
                <span className="min-w-0 break-words">{booking.label}</span>
              </ButtonLink>
            ) : booking.label}
          </dd>
        </div>
      ) : null}
    </dl>
  );
}
