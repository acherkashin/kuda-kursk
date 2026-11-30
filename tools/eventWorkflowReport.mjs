import { randomUUID } from "node:crypto";
import { access, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const inboxRoot = resolve(projectRoot, "output/events-inbox");
const platforms = ["telegram", "vk"];
const categories = { sport: "Спорт", restaurant: "Рестораны", culture: "Культура", excursion: "Экскурсии" };
const mediaLabels = { MessageMediaPhoto: "фото", MessageMediaDocument: "медиафайл", MessageMediaWebPage: "превью ссылки", photo: "фото", video: "видео" };
const publicationFence = /^(`{3,})text\n([\s\S]*?)\n\1$/gm;
const localDateTime = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Moscow",
  dateStyle: "short",
  timeStyle: "short",
});
const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow", dateStyle: "short" });

async function readOptional(path) {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

function normalizeUrl(value) {
  return value.replace(/\/$/, "");
}

function readFields(markdown, label) {
  const pattern = new RegExp("^- " + label + " — (.+)$", "gm");
  return [...markdown.matchAll(pattern)].map(([, value]) => value.replace(/^<|>$/g, ""));
}

function readPost(markdown, filename, platform, id, source) {
  const metadata = markdown.replace(publicationFence, "");
  const urls = readFields(metadata, "Пост");
  const stamp = readFields(metadata, "Дата публикации")[0]?.split(" ")[0];
  const number = /_(\d+)\.md$/.exec(filename)?.[1];
  if (!urls[0] || !stamp || !number) throw new Error("Не удалось прочитать метаданные " + filename);
  const text = [...markdown.matchAll(publicationFence)]
    .map(([, , body]) => body.trim()).find((body) => body && body !== "Публикация без текста.");
  const preview = (text ?? "").replace(/\s+/g, " ");
  return {
    id, number, path: platform + "/posts/" + filename, source: source.id,
    url: urls[0], date: localDateTime.format(new Date(stamp)),
    album: readFields(metadata, "Альбом")[0] ?? null,
    media: [...readFields(metadata, "Тип вложения"), ...readFields(metadata, "Вложение")]
      .map((entry) => entry.split(" ")[0]).map((entry) => mediaLabels[entry] ?? entry),
    reposts: urls.slice(1), excerpt: preview.length > 145 ? preview.slice(0, 144) + "…" : preview,
    hasText: Boolean(text), evidence: "export", kind: "unknown", title: text ? "Пост с текстом" : "Пост без текста",
    line: "Сохранён в выгрузке", steps: [], cards: [],
  };
}

async function initWorkflow(run) {
  const configured = JSON.parse(await readFile(join(projectRoot, "content/events/sources.json"), "utf8"));
  const configuredByUrl = new Map(configured.map((entry) => [normalizeUrl(entry.url), entry]));
  const sources = [];
  const platformNotes = {};
  let postCount = 0;
  for (const platform of platforms) {
    const directory = join(run, platform);
    const summary = await readOptional(join(directory, "summary.md"));
    if (summary === null) platformNotes[platform] = ["Сводка выгрузки отсутствует."];
    else platformNotes[platform] = readFields(summary, "Общая ошибка").map((note) => note.replaceAll("`", ""));
    const statuses = [...(summary ?? "").matchAll(/^- <([^>]+)> · `([^\x60]+)` · постов (\d+)(.*)$/gm)];
    const entries = new Map();
    function addSource(url, status, error) {
      const match = configuredByUrl.get(normalizeUrl(url));
      const source = {
        id: "S" + (sources.length + 1), platform, title: new URL(url).pathname.replace(/^\/|\/$/g, ""),
        url, status, count: 0, digest: match?.isEventDigest ?? false,
        instruction: match?.instruction ?? null, categories: (match?.categories ?? []).map((category) => categories[category]),
        posts: [],
      };
      if (error) source.error = error;
      sources.push(source);
      entries.set(normalizeUrl(url), source);
      return source;
    }
    for (const [, url, status, , note] of statuses) {
      addSource(url, status, note.replace(/^(?: · )/, "").replaceAll("`", "").trim());
    }
    if (!summary) {
      for (const entry of configured.filter((entry) => entry.platform === platform && entry.downloadPosts !== false)) {
        addSource(entry.url, "unknown");
      }
    }
    const postsDir = join(directory, "posts");
    const filenames = await readdir(postsDir).catch((error) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    for (const name of filenames.filter((name) => name.endsWith(".md")).sort((a, b) => a.localeCompare(b, "en", { numeric: true }))) {
      const markdown = await readFile(join(postsDir, name), "utf8");
      const sourceUrl = readFields(markdown.replace(publicationFence, ""), "Источник")[0];
      if (!sourceUrl) throw new Error("В посте отсутствует источник: " + name);
      const source = entries.get(normalizeUrl(sourceUrl)) ?? addSource(sourceUrl, "unknown");
      source.posts.push(readPost(markdown, name, platform, "P" + (++postCount), source));
      source.count++;
    }
    for (const [, url, , count] of statuses) {
      if (entries.get(normalizeUrl(url)).count !== Number(count)) {
        platformNotes[platform].push("Число файлов отличается от сводки: " + url);
      }
    }
  }
  const included = new Set(sources.map((source) => normalizeUrl(source.url)));
  const other = configured.filter((entry) => !included.has(normalizeUrl(entry.url))).map((entry) => {
    const url = new URL(entry.url);
    return { platform: entry.platform, url: entry.url, title: url.pathname.replace(/^\/|\/$/g, "") || url.hostname, disabled: entry.downloadPosts === false };
  });
  const workflow = { version: 1, run: { date: localDate.format(new Date()), platformNotes, notes: {} }, sources, cards: {}, other };
  const path = run + ".workflow.json";
  await writeFile(path, JSON.stringify(workflow, null, 2) + "\n", { flag: "wx" });
  return path;
}

const origins = new Set(["map-place", "event-card", "announcement"]);
const treatments = new Set(["reused", "converted", "redesigned"]);
const outcomes = new Set(["added", "updated", "restored"]);
const results = new Set(["mixed", "added", "updated", "restored", "needs", "related", "skip", "unknown"]);
const evidence = new Set(["run", "archive", "export"]);

function validateWorkflow(data) {
  if (data?.version !== 1 || !Array.isArray(data.sources) || !Array.isArray(data.other) ||
      !data.cards || Array.isArray(data.cards) || !/^\d{4}-\d{2}-\d{2}$/.test(data.run?.date)) {
    throw new Error("Неверный формат отчёта. Используйте events:report init.");
  }
  const sourceIds = new Set();
  const postIds = new Set();
  const posts = [];
  for (const source of data.sources) {
    if (!/^S\d+$/.test(source.id) || sourceIds.has(source.id) || !platforms.includes(source.platform) ||
        !Array.isArray(source.posts) || !Array.isArray(source.categories) || source.count !== source.posts.length) {
      throw new Error("Некорректный источник: " + source.id);
    }
    sourceIds.add(source.id);
    for (const post of source.posts) {
      if (!/^P\d+$/.test(post.id) || postIds.has(post.id) || post.source !== source.id ||
          !results.has(post.kind) || !evidence.has(post.evidence) ||
          ![post.steps, post.cards, post.media, post.reposts].every(Array.isArray) ||
          ![post.number, post.title, post.line, post.path, post.excerpt].every((value) => typeof value === "string")) {
        throw new Error("Некорректный пост: " + post.id);
      }
      if (post.kind === "mixed" && (!Array.isArray(post.outcomes) || new Set(post.outcomes).size < 2 ||
          post.outcomes.some((kind) => !results.has(kind) || kind === "mixed"))) {
        throw new Error("Перечислите отдельные результаты поста " + post.id);
      }
      postIds.add(post.id);
      posts.push(post);
    }
  }
  const linkedCards = new Set();
  for (const post of posts) {
    if (post.relatedTo && !postIds.has(post.relatedTo)) throw new Error("Не найден связанный пост: " + post.relatedTo);
    for (const id of post.cards) {
      if (!Object.hasOwn(data.cards, id)) throw new Error("Не найдена карточка: " + id);
      linkedCards.add(id);
    }
  }
  for (const [id, card] of Object.entries(data.cards)) {
    if (!/^event-[a-z\d]+(?:-[a-z\d]+)*$/.test(id) || !linkedCards.has(id) ||
        !outcomes.has(card.outcome) || !Array.isArray(card.dates) ||
        !origins.has(card.cover?.origin) || !treatments.has(card.cover?.treatment) ||
        typeof card.cover.reference !== "string" || !card.cover.reference.trim() ||
        typeof card.cover.note !== "string" || !card.cover.note.trim()) {
      throw new Error("У карточки должна быть связь с постом, результат и происхождение обложки: " + id);
    }
  }
}

async function renderWorkflow(run) {
  const path = run + ".workflow.html";
  const data = JSON.parse(await readFile(run + ".workflow.json", "utf8"));
  validateWorkflow(data);
  const links = {};
  for (const [key, suffix] of Object.entries({ summary: ".summary.md", archive: ".posts.zip" })) {
    const artifact = run + suffix;
    if (await access(artifact).then(() => true, () => false)) links[key] = basename(artifact);
  }
  const [template, license, bundle] = await Promise.all([
    readFile(new URL("./eventWorkflowTemplate.html", import.meta.url), "utf8"),
    readFile(fileURLToPath(import.meta.resolve("mermaid/LICENSE")), "utf8"),
    readFile(fileURLToPath(import.meta.resolve("mermaid/dist/mermaid.min.js")), "utf8"),
  ]);
  if (/<\/script/i.test(bundle)) throw new Error("Небезопасный для вставки в HTML пакет Mermaid.");
  const replacements = {
    DATA: JSON.stringify({ ...data, links }).replaceAll("<", "\\u003c"),
    MERMAID: "<!-- Mermaid\n" + license + "\n-->\n<script>" + bundle.replace(/^\s*\/\/# sourceMappingURL=.*$/gm, "") + "</script>",
  };
  const html = template.replace(/@@(DATA|MERMAID)@@/g, (_, key) => replacements[key]);
  const temporary = path + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temporary, html, { flag: "wx" });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
  return path;
}

try {
  const [command, arg, ...extra] = process.argv.slice(2);
  const run = arg && resolve(arg);
  if (!run || extra.length || join(inboxRoot, basename(run)) !== run || !/^run-[a-z\d]{6}$/i.test(basename(run)) ||
      !["init", "render"].includes(command)) {
    throw new Error("Использование — pnpm events:report init|render <папка-запуска>");
  }
  console.log(await (command === "init" ? initWorkflow(run) : renderWorkflow(run)));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
