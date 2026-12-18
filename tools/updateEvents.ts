import { getMoscowDate, hasUpcomingEventDate } from "../src/domain/events.ts";
import { readEventRecords, validateEventSources } from "./eventContent.ts";

const [action, ...args] = process.argv.slice(2);
const apply = args[0] === "--apply";
if ((action !== "check" && action !== "prune") || args.length > 1 || (args.length > 0 && (!apply || action !== "prune"))) {
  throw new Error("Usage: node tools/updateEvents.ts check | prune [--apply]");
}

const records = await readEventRecords(process.cwd());
if (action === "check") {
  const sourceCount = await validateEventSources(process.cwd());
  console.log(`Проверено Markdown-афиш: ${records.length}, источников: ${sourceCount}`);
} else {
  const today = getMoscowDate();
  const expired = records.filter(({ feature }) => !hasUpcomingEventDate(feature.properties.event.dates, today));
  for (const { feature } of expired) {
    console.log(`Сохранено в архиве: ${feature.id}`);
  }

  console.log(`Прошедших событий на ${today} (Москва): ${expired.length}`);
}
