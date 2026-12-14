export const EVENT_PAGES_PREFIX = "/events/";
export const EVENT_ARCHIVE_DATA_PATH = "/data/events-archive.json";

export function isEventId(id: string): boolean {
  return /^event-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);
}

export function eventPagePath(id: string): string {
  return `${EVENT_PAGES_PREFIX}${id}/`;
}
