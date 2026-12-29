import { snapshotEventAddedDates } from "./eventAddedDates.mjs";
import { spawnSync } from "node:child_process";
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { basename, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const inboxRoot = resolve(projectRoot, "output/events-inbox");
const runName = /^run-[a-z\d]{6}$/i;

async function checkedInboxRoot() {
  const root = await realpath(inboxRoot);
  if (root !== join(await realpath(projectRoot), "output", "events-inbox")) {
    throw new Error("Каталог выгрузки должен находиться внутри проекта.");
  }
  return root;
}

export async function createEventInbox() {
  await mkdir(inboxRoot, { recursive: true });
  const run = await mkdtemp(join(await checkedInboxRoot(), "run-"));
  await snapshotEventAddedDates(projectRoot, run);
  return run;
}

async function sourceArtifacts(run) {
  const files = [];
  async function visit(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    const hasPostsDirectory = entries.some((entry) => entry.isDirectory() && entry.name === "posts");
    if (hasPostsDirectory && entries.some((entry) => entry.isFile() && entry.name === "summary.md")) {
      files.push(join(directory, "summary.md"));
    }
    if (basename(directory) === "posts") {
      for (const entry of entries.filter((item) => item.isFile() && item.name.endsWith(".md"))) {
        files.push(join(directory, entry.name));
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

async function assertSourceArchive(run) {
  const archive = `${run}.posts.zip`;
  const info = await lstat(archive).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!info?.isFile() || info.size === 0) {
    throw new Error("Перед завершением сохраните ZIP всех исходных выгрузок рядом с папкой запуска.");
  }
  const integrity = spawnSync("unzip", ["-t", archive], { cwd: projectRoot, encoding: "utf8" });
  if (integrity.status !== 0) throw new Error("Архив исходников не прошёл unzip -t; папка запуска сохранена.");
  const listing = spawnSync("unzip", ["-Z1", archive], { cwd: projectRoot, encoding: "utf8" });
  if (listing.status !== 0) throw new Error("Не удалось прочитать состав архива исходников.");
  const entries = new Set(listing.stdout.split(/\r?\n/u).filter(Boolean).map((value) => value.replaceAll("\\", "/")));
  const missing = [];
  const different = [];
  for (const file of await sourceArtifacts(run)) {
    const expected = relative(projectRoot, file).split(sep).join("/");
    if (!entries.has(expected)) {
      missing.push(expected);
      continue;
    }
    const current = await readFile(file);
    const archived = spawnSync("unzip", ["-p", archive, expected], {
      cwd: projectRoot, maxBuffer: Math.max(1024 * 1024, current.length + 1024),
    });
    if (archived.status !== 0 || !Buffer.isBuffer(archived.stdout) || !current.equals(archived.stdout)) {
      different.push(expected);
    }
  }
  if (missing.length) {
    throw new Error(`В ZIP отсутствуют ${missing.length} исходных файлов. Сначала обновите архив; папка запуска сохранена.`);
  }
  if (different.length) {
    throw new Error(`В ZIP не совпадает содержимое ${different.length} исходных файлов. Сначала обновите архив; папка запуска сохранена.`);
  }
}

export async function finishEventInbox(path) {
  const run = resolve(path);
  const name = basename(run);
  if (!runName.test(name) || run !== join(await checkedInboxRoot(), name) || !(await lstat(run)).isDirectory()) {
    throw new Error("Укажите точный путь к папке текущего запуска.");
  }
  const summary = await lstat(`${run}.summary.md`).catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (!summary?.isFile() || summary.size === 0) {
    throw new Error("Перед завершением сохраните итоговую сводку рядом с папкой запуска.");
  }

  await assertSourceArchive(run);

  const audit = spawnSync(process.execPath, ["tools/eventWorkflowReport.mjs", "audit", run], {
    cwd: projectRoot, encoding: "utf8",
  });
  if (audit.status !== 0) {
    if (audit.stdout?.trim()) console.error(audit.stdout.trim());
    if (audit.stderr?.trim()) console.error(audit.stderr.trim());
    throw new Error("Разбор постов не завершён. Выполните pnpm events:report audit для списка.");
  }

  const workflow = JSON.parse(await readFile(`${run}.workflow.json`, "utf8"));
  const verifyForDate = spawnSync(process.execPath, ["tools/eventWorkflowReport.mjs", "verify", run, projectRoot, "--as-of", workflow.run.date], {
    cwd: projectRoot, encoding: "utf8",
  });
  if (verifyForDate.status !== 0) {
    if (verifyForDate.stdout?.trim()) console.error(verifyForDate.stdout.trim());
    throw new Error("Итоговая проверка карточек на дату запуска не прошла; папка запуска сохранена.");
  }
  const currentDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow", dateStyle: "short" }).format(new Date());
  if (currentDate !== workflow.run.date) {
    const verifyCurrent = spawnSync(process.execPath, ["tools/eventWorkflowReport.mjs", "verify", run, projectRoot], {
      cwd: projectRoot, encoding: "utf8",
    });
    if (verifyCurrent.status !== 0) {
      if (verifyCurrent.stdout?.trim()) console.error(verifyCurrent.stdout.trim());
      throw new Error("Итоговая проверка карточек на текущую дату не прошла; папка запуска сохранена.");
    }
  }

  const check = spawnSync("pnpm", ["events:check"], { cwd: projectRoot, stdio: "inherit" });
  if (check.status !== 0) throw new Error("Проверка афиши завершилась с ошибкой.");
  await rm(run, { recursive: true });
  console.log(`Удалена папка обработанных постов ${run}`);
}

function plainLine(value) {
  return String(value).replace(/\s+/g, " ").trim();
}

function publicLink(value) {
  if (typeof value !== "string" || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  return `<${url.href}>`;
}

function publishedText(value) {
  const text = value || "Публикация без текста.";
  let fenceLength = 3;
  for (const [ticks] of text.matchAll(/`+/g)) fenceLength = Math.max(fenceLength, ticks.length + 1);
  const fence = "`".repeat(fenceLength);
  return `${fence}text\n${text}\n${fence}`;
}

function formatAttachment({ type, id, owner_id: ownerId, title, description, url }) {
  let label = plainLine(type);
  if (Number.isSafeInteger(id) && Number.isSafeInteger(ownerId)) label += ` ${type}${ownerId}_${id}`;
  if (title) label += ` · ${plainLine(title)}`;
  if (description?.trim()) label += ` · ${plainLine(description)}`;
  const link = publicLink(url);
  return link ? `${label} · ${link}` : label;
}

function formatPublication(post, heading) {
  const fields = [
    `- Пост — ${publicLink(post.url)}`,
    `- Дата публикации — ${post.published_at} (UTC)`,
  ];
  if (post.media_type) fields.push(`- Тип вложения — ${plainLine(post.media_type)}`);
  if (post.media_mime_type) fields.push(`- Формат вложения — ${plainLine(post.media_mime_type)}`);
  if (post.grouped_id) fields.push(`- Альбом — ${plainLine(post.grouped_id)}`);
  for (const attachment of post.attachments ?? []) fields.push(`- Вложение — ${formatAttachment(attachment)}`);
  for (const link of (post.links ?? []).map(publicLink).filter(Boolean)) fields.push(`- Ссылка из публикации — ${link}`);
  return `${heading}\n\n${fields.join("\n")}\n\n${publishedText(post.text)}`;
}

function formatPost(platform, source, post) {
  const sections = [
    `# Пост ${platform}\n\n- Источник — ${publicLink(source.source_url)}\n- Категории — ${source.categories.join(", ")}`,
    formatPublication(post, "## Публикация"),
    ...(post.reposts ?? []).map((original) => formatPublication(original, "## Оригинал репоста")),
  ];
  return `${sections.join("\n\n")}\n`;
}

function formatError({ stage, code, retry_after_seconds: retryAfter }) {
  const message = `\`${stage}\` · \`${code}\``;
  return Number.isSafeInteger(retryAfter) ? `${message} · повтор через ${retryAfter} с` : message;
}

export async function writePostExport({ outputDir, platform, window, sources, errors = [] }) {
  const postsDir = join(outputDir, "posts");
  await mkdir(outputDir, { recursive: true });
  if ((await readdir(outputDir)).length) throw new Error("Папка для выгрузки должна быть пустой.");
  await mkdir(postsDir);

  const savedPosts = new Set();
  const statuses = [];
  for (const source of sources) {
    const sourceName = source.username ?? source.name;
    for (const post of source.posts) {
      if (savedPosts.has(post.url)) continue;
      if (!/^[\da-z_][\w.-]*$/i.test(sourceName ?? "") || !Number.isSafeInteger(post.id) || post.id <= 0) {
        throw new Error("Недопустимый идентификатор поста.");
      }
      const filename = `${sourceName}_${post.id}.md`;
      await writeFile(join(postsDir, filename), formatPost(platform, source, post), { flag: "wx" });
      savedPosts.add(post.url);
    }
    const details = source.errors.map(formatError);
    if (source.oldest_visible_at && source.status === "partial") {
      details.push(`Самый ранний видимый пост — ${source.oldest_visible_at} (UTC)`);
    }
    const label = publicLink(source.source_url) ?? (sourceName || "Некорректная ссылка источника");
    const status = `- ${label} · \`${source.status}\` · постов ${source.posts.length}`;
    statuses.push(details.length ? `${status} · ${details.join(", ")}` : status);
  }

  const summary = [
    `# Сводка выгрузки ${platform}`,
    "",
    `- Окно публикаций (UTC) — ${window.from} — ${window.to}`,
    `- Источников — ${sources.length}`,
    `- Сохранено постов — ${savedPosts.size}`,
    ...errors.map((error) => `- Общая ошибка — ${formatError(error)}`),
    "",
    "## Источники",
    "",
    ...(statuses.length ? statuses : ["Выбранных источников нет."]),
    "",
  ].join("\n");
  const pendingSummary = join(outputDir, "summary.md.tmp");
  await writeFile(pendingSummary, summary, { flag: "wx" });
  await rename(pendingSummary, join(outputDir, "summary.md"));
  return savedPosts.size;
}

const entryPath = process.argv[1] && await realpath(process.argv[1]).catch(() => null);
if (entryPath && import.meta.url === pathToFileURL(entryPath).href) {
  const [command, path, ...extra] = process.argv.slice(2);
  try {
    if (command === "create" && !path) console.log(await createEventInbox());
    else if (command === "finish" && path && extra.length === 0) await finishEventInbox(path);
    else throw new Error("Использование — node tools/eventPostInbox.mjs create | finish <папка-запуска>");
  } catch (error) {
    console.error(error.message);
    if (command === "finish" && path) console.error(`Папка для продолжения ${path}`);
    process.exitCode = 1;
  }
}
