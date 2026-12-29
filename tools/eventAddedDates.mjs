import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getMoscowDate, validateEventAddedDate } from "../src/domain/events.ts";

const snapshotName = "event-added-dates.json";
const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/u;
const dateLine = /^addedDate:[^\r\n]*(?:\r?\n|$)/mu;

async function readCards(root) {
  const directory = join(root, "content", "events");
  const files = (await readdir(directory)).filter(name => /^event-[a-z\d-]+\.md$/u.test(name));
  return Promise.all(files.map(async name => {
    const path = join(directory, name);
    const text = await readFile(path, "utf8");
    const metadata = frontMatter.exec(text);
    if (!metadata) throw new Error(`Нет метаданных: ${name}`);
    const match = /^addedDate:\s*(.+)$/mu.exec(metadata[1]);
    return { id: name.slice(0, -3), path, text, metadata, date: match ? validateEventAddedDate(JSON.parse(match[1])) : undefined };
  }));
}

export async function snapshotEventAddedDates(root, run) {
  const cards = await readCards(root);
  await writeFile(join(run, snapshotName), JSON.stringify({
    date: getMoscowDate(),
    cards: Object.fromEntries(cards.map(({ id, date }) => [id, date ?? null])),
  }, null, 2) + "\n", { flag: "wx" });
}

export async function readEventAddedDateSnapshot(run) {
  const text = await readFile(join(run, snapshotName), "utf8").catch(error => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (text === null) return null;
  const snapshot = JSON.parse(text);
  if (!validateEventAddedDate(snapshot.date) || !snapshot.cards || typeof snapshot.cards !== "object" || Array.isArray(snapshot.cards)) {
    throw new Error("Неверный снимок дат добавления");
  }
  return snapshot;
}

export function expectedEventAddedDate(snapshot, id, outcome) {
  if (!snapshot) return null;
  if (Object.hasOwn(snapshot.cards, id)) {
    return { date: validateEventAddedDate(snapshot.cards[id] ?? undefined), existed: true };
  }
  return outcome === "added" ? { date: snapshot.date, existed: false } : null;
}

export async function stampEventAddedDates(root, run) {
  const snapshot = await readEventAddedDateSnapshot(run);
  if (!snapshot) throw new Error("Нет исходного снимка дат добавления, дата не может быть восстановлена");
  const workflow = JSON.parse(await readFile(run + ".workflow.json", "utf8"));
  const cards = await readCards(root);
  let stamped = 0;
  let preserved = 0;
  for (const card of cards) {
    // Only a genuinely new, reviewed card can get the date of this export.
    // Previously known cards (including those without date) keep their original state.
    const expected = expectedEventAddedDate(snapshot, card.id, workflow.cards?.[card.id]?.outcome);
    if (!expected) continue;
    const { date, existed } = expected;
    if (card.date === date) continue;
    const newline = card.text.includes("\r\n") ? "\r\n" : "\n";
    const metadata = card.metadata[1].replace(dateLine, "");
    const fields = metadata.replace(/(?:\r?\n)+$/u, "");
    const next = "---" + newline + fields + (date ? newline + `addedDate: ${JSON.stringify(date)}` : "") + newline + "---" + newline;
    await writeFile(card.path, next + card.text.slice(card.metadata[0].length));
    if (existed) preserved++;
    else stamped++;
  }
  return { stamped, preserved };
}
