import { useEffect, useMemo, useState } from "react";
import { getMoscowDate, getNextMoscowMidnight, hasUpcomingEventDate } from "../domain/events";
import type { PlaceFeature } from "../domain/places";

export function useUpcomingEvents(places: PlaceFeature[], enabled: boolean) {
  const [today, setToday] = useState(() => getMoscowDate());

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let timer: number;
    function syncDate() {
      window.clearTimeout(timer);
      const now = Date.now();
      const date = getMoscowDate(now);
      setToday(date);
      timer = window.setTimeout(syncDate, getNextMoscowMidnight(date) - now);
    }

    syncDate();
    window.addEventListener("focus", syncDate);
    document.addEventListener("visibilitychange", syncDate);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", syncDate);
      document.removeEventListener("visibilitychange", syncDate);
    };
  }, [enabled]);

  const upcoming = useMemo(
    () => enabled ? places.filter(({ properties }) =>
      properties.event && hasUpcomingEventDate(properties.event.dates, today)
    ) : places,
    [enabled, places, today]
  );
  return { upcoming, today };
}
