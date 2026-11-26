import { unlink } from "node:fs/promises";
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
  for (const { path, feature, assets } of expired) {
    if (apply) {
      await unlink(path);
      await Promise.all(assets.map((asset) => unlink(asset)));
    }

    console.log(`${apply ? "Удалено" : "Будет удалено"}: ${feature.id}`);
  }

  console.log(`Прошедших событий на ${today} (Москва): ${expired.length}`);
}
