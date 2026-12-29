import { expectedEventAddedDate, readEventAddedDateSnapshot, stampEventAddedDates } from "./eventAddedDates.mjs";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { access, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { getMoscowDate, hasUpcomingEventDate, isEventDate, validateEventDates } from "../src/domain/events.ts";
import { readEventRecords } from "./eventContent.ts";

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
const monthNames = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const writtenDates = new RegExp(`(?<![\\d./])(?:([1-9]|[12]\\d|3[01])\\s+(${monthNames.join("|")})(?:\\s+(20\\d{2}))?(?![\\p{Letter}\\p{Number}])|([0-3]?\\d)([./])((?:0?[1-9]|1[0-2]))(?:[./](20\\d{2}))?(?!\\d|[./]\\d))`, "giu");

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

export function canonicalPostUrl(value, platform) {
  if (typeof value !== "string" || !URL.canParse(value) || !platforms.includes(platform)) return null;
  const url = new URL(value);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase().replace(/^(?:www|m)\./, "");
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname).replace(/\/+$/, "");
  } catch {
    return null;
  }
  if (platform === "telegram" && ["t.me", "telegram.me"].includes(host)) {
    return `telegram:${pathname.toLowerCase()}`;
  }
  if (platform === "vk" && ["vk.com", "vk.ru"].includes(host)) {
    const wall = /\/(wall|clip|video)(-?\d+_\d+)$/.exec(pathname);
    return wall ? `vk:${wall[1]}:${wall[2]}` : `vk:${pathname.toLowerCase()}`;
  }
  return `${platform}:${host}${pathname}`;
}

async function exportedPostFiles(run) {
  const files = [];
  async function visit(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    if (basename(directory) === "posts") {
      for (const entry of entries.filter((item) => item.isFile() && item.name.endsWith(".md"))) {
        const path = join(directory, entry.name);
        const relative = path.slice(run.length + 1);
        const parts = relative.split(sep);
        const index = parts.lastIndexOf("posts");
        const platform = parts[index - 1];
        const markdown = await readFile(path, "utf8");
        const url = readFields(markdown, "Пост")[0];
        files.push({ path: relative, platform, url, key: canonicalPostUrl(url, platform) });
      }
      return;
    }
    for (const entry of entries.filter((item) => item.isDirectory() && !item.isSymbolicLink())) {
      await visit(join(directory, entry.name));
    }
  }
  await visit(run);
  return files;
}

async function externalExportDirectories(run) {
  const inboxEntries = await readdir(inboxRoot, { withFileTypes: true });
  async function hasPosts(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    if (entries.some((entry) => entry.isDirectory() && entry.name === "posts")) return true;
    for (const entry of entries.filter((item) => item.isDirectory() && !item.isSymbolicLink())) {
      if (await hasPosts(join(directory, entry.name))) return true;
    }
    return false;
  }
  const activeRunName = basename(run);
  const outside = [];
  for (const entry of inboxEntries.filter((item) => item.isDirectory() && !item.isSymbolicLink())) {
    if (entry.name === activeRunName || /^run-[a-z\d]{6}$/i.test(entry.name) || entry.name === "diagnostics") continue;
    const directory = join(inboxRoot, entry.name);
    if (await hasPosts(directory)) outside.push(relative(inboxRoot, directory).split(sep).join("/"));
  }
  return outside;
}

export function compareWorkflowCoverage(data, exported, externalExports = []) {
  const workflowPosts = data.sources.flatMap((source) => source.posts.map((post) => ({
    id: post.id,
    url: post.url,
    platform: source.platform,
    key: canonicalPostUrl(post.url, source.platform),
  })));
  const workflowCounts = new Map();
  for (const post of workflowPosts) workflowCounts.set(post.key, (workflowCounts.get(post.key) ?? 0) + 1);
  const workflowKeys = new Set(workflowCounts.keys());
  const exportKeys = new Set(exported.map((post) => post.key).filter(Boolean));
  const missingFromWorkflow = exported.filter((post) => post.key && !workflowKeys.has(post.key))
    .map(({ platform, url, path }) => ({ platform, url, path }));
  const missingFromExports = workflowPosts.filter((post) => post.key && !exportKeys.has(post.key));
  const invalidWorkflowPosts = workflowPosts.filter((post) => !post.key)
    .map(({ id, platform, url }) => ({ id, platform, url }));
  const invalidExports = exported.filter((post) => !post.key)
    .map(({ platform, url, path }) => ({ platform, url, path }));
  const duplicateWorkflowUrls = [...workflowCounts].filter(([, count]) => count > 1)
    .map(([url, count]) => ({ url, count }));
  return {
    exportFiles: exported.length,
    exportUnique: exportKeys.size,
    workflowPosts: workflowPosts.length,
    workflowUnique: workflowKeys.size,
    missingFromWorkflow,
    missingFromExports,
    invalidWorkflowPosts,
    invalidExports,
    duplicateWorkflowUrls,
    externalExports,
    ok: missingFromWorkflow.length === 0 && missingFromExports.length === 0 && invalidWorkflowPosts.length === 0 &&
      invalidExports.length === 0 && duplicateWorkflowUrls.length === 0 && externalExports.length === 0,
  };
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
  const links = [...new Set(readFields(metadata, "Ссылка из публикации"))]
    .filter((link) => normalizeUrl(link) !== normalizeUrl(source.url));
  return {
    id, number, path: platform + "/posts/" + filename, source: source.id,
    url: urls[0], date: localDateTime.format(new Date(stamp)),
    album: readFields(metadata, "Альбом")[0] ?? null,
    media: [...readFields(metadata, "Тип вложения"), ...readFields(metadata, "Вложение")]
      .map((entry) => entry.split(" ")[0]).map((entry) => mediaLabels[entry] ?? entry),
    links, reposts: urls.slice(1), excerpt: preview.length > 145 ? preview.slice(0, 144) + "…" : preview,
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
  for (const source of sources) {
    const albums = new Map();
    for (const post of source.posts) {
      if (!post.album) continue;
      if (!albums.has(post.album)) albums.set(post.album, []);
      albums.get(post.album).push(post);
    }
    for (const posts of albums.values()) {
      const captions = posts.filter((post) => post.hasText).map((post) => post.id);
      for (const post of posts) {
        if (!post.hasText && captions.length > 0) post.albumCaptions = captions;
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

const origins = new Set(["map-place", "event-card", "announcement", "brief"]);
const treatments = new Set(["reused", "converted", "redesigned", "generated"]);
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
        !outcomes.has(card.outcome) || !Array.isArray(card.dates)) {
      throw new Error("У карточки должны быть связь с постом, даты и результат: " + id);
    }
    try {
      validateEventDates(card.dates);
    } catch (error) {
      throw new Error(`Некорректные даты карточки ${id} — ${error.message}`);
    }
    const { origin, treatment, reference, note } = card.cover ?? {};
    const hasReference = typeof reference === "string" && reference.trim() !== "";
    const validCover = treatment === "missing"
      ? origin === undefined && (reference === undefined || hasReference)
      : origins.has(origin) && treatments.has(treatment) && hasReference;
    if (!validCover || typeof note !== "string" || !note.trim()) {
      throw new Error("Укажите происхождение обложки или причину её отсутствия: " + id);
    }
  }
}

function incompleteSources(data) {
  const errors = data.sources.filter((source) => !["ok", "empty"].includes(source.status))
    .map(({ url, status, error }) => ({ url, status, error }));
  for (const source of data.other) {
    if (platforms.includes(source.platform) && source.disabled !== true) {
      errors.push({ url: source.url, status: "missing", error: "Включённый источник отсутствует в выгрузке." });
    }
  }
  return errors;
}

async function renderWorkflow(run) {
  const path = run + ".workflow.html";
  const data = JSON.parse(await readFile(run + ".workflow.json", "utf8"));
  validateWorkflow(data);
  const posts = data.sources.flatMap((source) => source.posts);
  const unreviewed = posts.filter((post) => post.evidence === "export" || !post.steps.length ||
    post.kind === "unknown" || (post.kind === "mixed" && post.outcomes.includes("unknown")));
  const repeatedSkips = repeatedSkipReasons(posts);
  const coverage = compareWorkflowCoverage(data, await exportedPostFiles(run), await externalExportDirectories(run));
  if (unreviewed.length || repeatedSkips.length || !coverage.ok || incompleteSources(data).length) {
    throw new Error("Рендер заблокирован: audit должен иметь пустые unreviewed/repeatedSkips/sourceErrors и полное совпадение coverage.");
  }
  const summary = await readFile(run + ".summary.md", "utf8").catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (summary === null) throw new Error("Рендер заблокирован: сначала сохраните итоговую сводку после успешного audit.");
  validateSummary(summary, posts.filter((post) => post.kind === "needs" ||
    (post.kind === "mixed" && post.outcomes.includes("needs"))).length);
  const verifyForDate = await verifyMapCards(run, projectRoot, data.run.date, { report: false, setExitCode: false });
  const today = getMoscowDate();
  const verifyCurrent = today === data.run.date ? verifyForDate :
    await verifyMapCards(run, projectRoot, today, { report: false, setExitCode: false });
  if (!verifyForDate.ok || !verifyCurrent.ok) {
    throw new Error("Рендер заблокирован: итоговая verify-проверка карточек не прошла.");
  }
  const check = spawnSync("pnpm", ["events:check"], { cwd: projectRoot, encoding: "utf8" });
  if (check.status !== 0) {
    if (check.stdout?.trim()) console.error(check.stdout.trim());
    if (check.stderr?.trim()) console.error(check.stderr.trim());
    throw new Error("Рендер заблокирован: pnpm events:check не прошёл.");
  }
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

function repeatedSkipReasons(posts) {
  const grouped = new Map();
  for (const post of posts) {
    if (post.kind !== "skip" || !post.steps.length) continue;
    const reason = post.steps.map((step) => typeof step === "string" ? step : step.note ?? step.action ?? "")
      .join(" ").replace(/\s+/gu, " ").trim();
    const matching = grouped.get(reason) ?? [];
    matching.push(post);
    grouped.set(reason, matching);
  }
  return [...grouped].filter(([, matching]) => matching.length >= 5 && new Set(matching.map((post) => post.source)).size > 1)
    .map(([reason, matching]) => ({ reason, count: matching.length, posts: matching.map(({ id }) => id) }));
}

function validateSummary(summary, unresolvedCount) {
  const headings = [...summary.matchAll(/^## (.+)$/gm)];
  const current = ["Сохранено в афише", "Требует ручного решения", "Пропуски", "Сбои"];
  const legacy = ["Сохранено в афише", "Требует ручного решения", "Пропуски и сбои"];
  if (![current, legacy].some((expected) => headings.length === expected.length && expected.every((heading, index) => headings[index][1] === heading))) {
    throw new Error("Сводка должна содержать секции в порядке: " + current.join(", ") + ".");
  }
  const manualSection = summary.slice(headings[1].index + headings[1][0].length, headings[2].index).trim();
  if (Boolean(manualSection) !== Boolean(unresolvedCount)) {
    throw new Error("Содержимое секции «Требует ручного решения» должно соответствовать массиву needs.");
  }
}

async function auditWorkflow(run) {
  const data = JSON.parse(await readFile(run + ".workflow.json", "utf8"));
  validateWorkflow(data);
  const posts = data.sources.flatMap((source) => source.posts);
  const hasResult = (post, kind) => post.kind === kind || (post.kind === "mixed" && post.outcomes.includes(kind));
  const unresolved = posts.filter((post) => hasResult(post, "needs"));
  const unreviewed = posts.filter((post) => post.evidence === "export" || !post.steps.length || hasResult(post, "unknown"));
  const repeatedSkips = repeatedSkipReasons(posts);
  const coverage = compareWorkflowCoverage(data, await exportedPostFiles(run), await externalExportDirectories(run));
  const sourceErrors = incompleteSources(data);
  const verifiedPostsForSchedule = posts.filter((post) => !unreviewed.includes(post) && ["added", "updated", "restored"].some((kind) => hasResult(post, kind)) && post.cards.length).length;
  const incomplete = unreviewed.length || repeatedSkips.length || !coverage.ok || sourceErrors.length;
  console.log(JSON.stringify({
    posts: posts.length,
    reviewedPosts: posts.length - unreviewed.length,
    postsForSchedule: incomplete ? null : verifiedPostsForSchedule,
    verifiedPostsForSchedule,
    cards: Object.keys(data.cards).length,
    platforms: Object.fromEntries(platforms.map((platform) => {
      const sources = data.sources.filter((source) => source.platform === platform);
      const statuses = {};
      for (const { status } of sources) statuses[status] = (statuses[status] ?? 0) + 1;
      return [platform, { posts: sources.reduce((sum, source) => sum + source.posts.length, 0), statuses }];
    })),
    needs: unresolved.map(({ id, url, title }) => ({ id, url, title })),
    unreviewed: unreviewed.map(({ id, url }) => ({ id, url })),
    repeatedSkips,
    coverage,
    sourceErrors,
    platformNotes: data.run.platformNotes,
  }, null, 2));
  if (incomplete) process.exitCode = 1;

  const summary = await readFile(run + ".summary.md", "utf8").catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (summary === null) return;
  validateSummary(summary, unresolved.length);
}

async function verifyMapCards(run, targetRoot, today = getMoscowDate(), { report = true, setExitCode = true } = {}) {
  const data = JSON.parse(await readFile(run + ".workflow.json", "utf8"));
  validateWorkflow(data);
  const records = await readEventRecords(targetRoot);
  const snapshot = await readEventAddedDateSnapshot(run);
  const features = new Map(records.map(({ feature }) => [feature.id, feature]));
  const missing = [];
  const mismatched = [];
  const mismatchFields = {};
  const expired = [];
  const withoutCover = [];
  const cards = Object.entries(data.cards);
  for (const [id, card] of cards) {
    const feature = features.get(id);
    if (!feature) {
      missing.push(id);
      continue;
    }

    const { balloonContent, event, links } = feature.properties;
    const hasCover = Boolean(balloonContent.image && balloonContent.mapThumbnail);
    if (!hasCover) withoutCover.push(id);
    const expectedAdded = expectedEventAddedDate(snapshot, id, card.outcome);
    const checks = {
      addedDate: !expectedAdded || event.addedDate === expectedAdded.date,
      title: balloonContent.name === card.title,
      address: balloonContent.address === card.address,
      announcement: links[0].url === card.announcement,
      cover: hasCover === (card.cover.treatment !== "missing"),
      dates: JSON.stringify(event.dates) === JSON.stringify(validateEventDates(card.dates)),
    };
    const different = Object.keys(checks).filter((field) => !checks[field]);
    if (different.length) {
      mismatched.push(id);
      mismatchFields[id] = different;
    }
    if (!hasUpcomingEventDate(event.dates, today)) expired.push(id);
  }
  const visible = cards.length - missing.length - expired.length;
  const result = { targetRoot, today, expected: cards.length, visible, missing, mismatched, mismatchFields, expired, withoutCover };
  if (report) console.log(JSON.stringify(result, null, 2));
  result.ok = missing.length === 0 && mismatched.length === 0 && expired.length === 0;
  if (setExitCode && !result.ok) process.exitCode = 1;
  return result;
}

function announcementKey(value) {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  if (/(?:^|\.)vk\.(?:com|ru)$/.test(url.hostname)) {
    const post = /(?:^|\/)wall(-?\d+_\d+)(?:\/|$)/.exec(url.pathname)?.[1];
    if (post) return `vk:${post}`;
  }
  return normalizeUrl(url.origin + url.pathname);
}

async function compareMapCards(run, baselinePath, targetRoot) {
  const [data, baseline, records] = await Promise.all([
    readFile(run + ".workflow.json", "utf8").then(JSON.parse),
    readFile(baselinePath, "utf8").then(JSON.parse),
    readEventRecords(targetRoot),
  ]);
  validateWorkflow(data);
  validateWorkflow(baseline);
  const today = getMoscowDate();
  const onMap = new Set(records.filter(({ feature }) => hasUpcomingEventDate(feature.properties.event.dates, today))
    .map(({ feature }) => feature.id));
  const currentPosts = new Map(data.sources.flatMap((source) => source.posts).map((post) => [announcementKey(post.url), post]));
  const baselinePosts = new Map();
  for (const post of baseline.sources.flatMap((source) => source.posts)) {
    for (const cardId of post.cards) {
      if (!baselinePosts.has(cardId)) baselinePosts.set(cardId, []);
      baselinePosts.get(cardId).push(post.url);
    }
  }
  const missing = [];
  const explained = [];
  let candidates = 0;
  for (const [id, card] of Object.entries(baseline.cards)) {
    if (!hasUpcomingEventDate(validateEventDates(card.dates), today)) continue;
    const matching = [...new Set([card.announcement, ...(baselinePosts.get(id) ?? [])].map(announcementKey))]
      .filter(Boolean).map((key) => currentPosts.get(key)).filter(Boolean);
    if (!matching.length) continue;
    candidates++;
    if (onMap.has(id)) continue;
    const item = { id, title: card.title, dates: card.dates, posts: matching.map(({ id, url, kind }) => ({ id, url, kind })) };
    const decision = data.run.previousCards?.[id];
    const hasSource = typeof decision?.source === "string" && /^https?:\/\//i.test(decision.source) && URL.canParse(decision.source);
    if (hasSource && typeof decision.note === "string" && decision.note.trim() &&
        (["cancelled", "disproved"].includes(decision.outcome) ||
          (decision.outcome === "replaced" && onMap.has(decision.replacement)))) {
      explained.push({ ...item, decision });
    } else missing.push(item);
  }
  console.log(JSON.stringify({ today, candidates, missing, explained }, null, 2));
  if (missing.length) process.exitCode = 1;
}

function datesInLine(line, published, today) {
  const [publishedYear, publishedMonth] = published.split("-").map(Number);
  const dates = [];
  for (const [, namedDay, name, namedYear, numericDay, separator, numericMonth, numericYear] of line.toLocaleLowerCase("ru").matchAll(writtenDates)) {
    if (separator === "/" && (numericDay.length !== 2 || numericMonth.length !== 2)) continue;
    const month = name ? monthNames.indexOf(name) + 1 : Number(numericMonth);
    const explicitYear = namedYear ?? numericYear;
    const year = explicitYear ?? publishedYear + (publishedMonth - month > 6 ? 1 : month - publishedMonth > 6 ? -1 : 0);
    const date = `${year}-${String(month).padStart(2, "0")}-${(namedDay ?? numericDay).padStart(2, "0")}`;
    if (date >= today && isEventDate(date)) dates.push(date);
  }
  return [...new Set(dates)];
}

async function findDateLeads(run) {
  const data = JSON.parse(await readFile(run + ".workflow.json", "utf8"));
  validateWorkflow(data);
  const today = getMoscowDate();
  const leads = [];
  for (const post of data.sources.flatMap((source) => source.posts)) {
    if ((post.kind !== "unknown" && post.kind !== "skip") ||
        !/^(?:(?:[\w.-]+)\/)*(?:telegram|vk)\/posts\/[\w.-]+_\d+\.md$/.test(post.path)) continue;
    const path = resolve(run, post.path);
    if (!path.startsWith(run + sep)) throw new Error("Путь исходника поста выходит за папку запуска: " + post.id);
    const markdown = await readFile(path, "utf8");
    const stamp = readFields(markdown.replace(publicationFence, ""), "Дата публикации")[0]?.split(" ")[0];
    if (!stamp || !Number.isFinite(Date.parse(stamp))) continue;
    const published = getMoscowDate(Date.parse(stamp));
    const matching = [...markdown.matchAll(publicationFence)].flatMap(([, , body]) =>
      body.split("\n").map((line) => ({ dates: datesInLine(line, published, today), line: line.trim() }))
        .filter(({ dates }) => dates.length));
    if (matching.length) leads.push({ id: post.id, url: post.url, kind: post.kind, matching });
  }
  console.log(JSON.stringify({ today, leads }, null, 2));
}

const entryPath = process.argv[1] && await import("node:fs/promises").then(({ realpath }) => realpath(process.argv[1])).catch(() => null);
if (entryPath && import.meta.url === pathToFileURL(entryPath).href) try {
  const [command, arg, ...extra] = process.argv.slice(2);
  const run = arg && resolve(arg);
  const argumentCounts = { init: 0, render: 0, audit: 0, leads: 0, stamp: 1, verify: 1, compare: 2 };
  const dateOverride = command === "verify" && extra[1] === "--as-of" && isEventDate(extra[2]) ? extra[2] : undefined;
  if (!run || extra.length !== (dateOverride ? 3 : argumentCounts[command]) ||
      join(inboxRoot, basename(run)) !== run || !/^run-[a-z\d]{6}$/i.test(basename(run)) ||
      !Object.hasOwn(argumentCounts, command)) {
    throw new Error("Использование — pnpm events:report init|render|audit|leads <папка-запуска>; stamp|verify <папка-запуска> <корень-карты> [--as-of YYYY-MM-DD]; compare <папка-запуска> <прежний.workflow.json> <корень-карты>");
  }
  if (command === "audit") await auditWorkflow(run);
  else if (command === "leads") await findDateLeads(run);
  else if (command === "stamp") {
    validateWorkflow(JSON.parse(await readFile(run + ".workflow.json", "utf8")));
    console.log(JSON.stringify(await stampEventAddedDates(resolve(extra[0]), run)));
  }
  else if (command === "verify") await verifyMapCards(run, resolve(extra[0]), dateOverride);
  else if (command === "compare") await compareMapCards(run, resolve(extra[0]), resolve(extra[1]));
  else console.log(await (command === "init" ? initWorkflow(run) : renderWorkflow(run)));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
