import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { basename, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { finishEventInbox } from "../../tools/eventPostInbox.mjs";

const projectRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const inboxRoot = join(projectRoot, "output/events-inbox");

async function createRun() {
  await mkdir(inboxRoot, { recursive: true });
  return mkdtemp(join(inboxRoot, "run-"));
}

test("finish refuses to clean a run without its source archive", async () => {
  const run = await createRun();
  const archive = `${run}.posts.zip`;
  try {
    await writeFile(`${run}.summary.md`, "progress\n");
    await assert.rejects(finishEventInbox(run), /сохраните ZIP всех исходных выгрузок/);
    assert.equal(basename(run).startsWith("run-"), true);
    await readFile(`${run}.summary.md`, "utf8");
  } finally {
    await rm(run, { recursive: true, force: true });
    await rm(archive, { force: true });
    await rm(`${run}.summary.md`, { force: true });
    await rm(`${run}.workflow.json`, { force: true });
  }
});

test("finish refuses an archive that omits an exported post", async () => {
  const run = await createRun();
  const archive = `${run}.posts.zip`;
  try {
    await mkdir(join(run, "telegram/posts"), { recursive: true });
    await writeFile(join(run, "telegram/summary.md"), "# Сводка выгрузки Telegram\n");
    await writeFile(join(run, "telegram/posts/channel_11.md"), "- Пост — <https://t.me/channel/11>\n");
    await writeFile(`${run}.summary.md`, "progress\n");
    const zip = spawnSync("zip", ["-q", archive, relative(projectRoot, join(run, "telegram/summary.md"))], {
      cwd: projectRoot, encoding: "utf8",
    });
    assert.equal(zip.status, 0, zip.stderr);

    await assert.rejects(finishEventInbox(run), /В ZIP отсутствуют 1 исходных файлов/);
    await readFile(join(run, "telegram/posts/channel_11.md"), "utf8");
  } finally {
    await rm(run, { recursive: true, force: true });
    await rm(archive, { force: true });
    await rm(`${run}.summary.md`, { force: true });
    await rm(`${run}.workflow.json`, { force: true });
  }
});

test("finish preserves a fully archived run when audit still has an unreviewed post", async () => {
  const run = await createRun();
  const archive = `${run}.posts.zip`;
  const postUrl = "https://t.me/channel/10";
  const relativeRun = relative(projectRoot, run);
  try {
    await mkdir(join(run, "telegram/posts"), { recursive: true });
    await writeFile(join(run, "telegram/summary.md"), "# Сводка выгрузки Telegram\n");
    await writeFile(join(run, "telegram/posts/channel_10.md"), [
      "# Пост Telegram",
      "",
      "- Источник — <https://t.me/channel>",
      "- Пост — <https://t.me/channel/10>",
      "- Дата публикации — 2026-12-27T12:00:00.000Z (UTC)",
      "",
      "```text",
      "Публикация без текста.",
      "```",
      "",
    ].join("\n"));
    await writeFile(`${run}.workflow.json`, JSON.stringify({
      version: 1,
      run: { date: "2026-12-27", platformNotes: {}, notes: {} },
      sources: [{
        id: "S1", platform: "telegram", title: "channel", url: "https://t.me/channel", status: "ok",
        count: 1, digest: false, instruction: null, categories: [], posts: [{
          id: "P1", number: "10", path: "telegram/posts/channel_10.md", source: "S1", url: postUrl,
          date: "27.12.2026, 15:00", album: null, media: [], links: [], reposts: [], excerpt: "",
          hasText: false, evidence: "run", kind: "unknown", title: "Пост без текста",
          line: "Ожидает проверки", steps: [], cards: [],
        }],
      }],
      cards: {}, other: [],
    }, null, 2));
    await writeFile(`${run}.summary.md`, [
      "## Сохранено в афише", "", "## Требует ручного решения", "", "## Пропуски", "", "## Сбои", "",
    ].join("\n"));
    const zip = spawnSync("zip", ["-qr", archive, relativeRun], { cwd: projectRoot, encoding: "utf8" });
    assert.equal(zip.status, 0, zip.stderr);

    const render = spawnSync(process.execPath, ["tools/eventWorkflowReport.mjs", "render", run], {
      cwd: projectRoot, encoding: "utf8",
    });
    assert.notEqual(render.status, 0);
    assert.match(render.stderr, /Рендер заблокирован/);
    await assert.rejects(readFile(`${run}.workflow.html`, "utf8"), { code: "ENOENT" });
    await assert.rejects(finishEventInbox(run), /Разбор постов не завершён/);
    await readFile(join(run, "telegram/posts/channel_10.md"), "utf8");
    await readFile(`${run}.workflow.json`, "utf8");
  } finally {
    await rm(run, { recursive: true, force: true });
    await rm(archive, { force: true });
    await rm(`${run}.summary.md`, { force: true });
    await rm(`${run}.workflow.json`, { force: true });
  }
});

test("finish deletes a run only after an archived, reviewed workflow passes verify and events:check", async () => {
  const run = await createRun();
  const archive = `${run}.posts.zip`;
  const runDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow", dateStyle: "short" }).format(new Date());
  try {
    for (const platform of ["telegram", "vk"]) {
      await mkdir(join(run, platform, "posts"), { recursive: true });
      await writeFile(join(run, platform, "summary.md"), `# Сводка выгрузки ${platform}\n`);
    }
    await writeFile(`${run}.workflow.json`, JSON.stringify({
      version: 1,
      run: { date: runDate, platformNotes: {}, notes: {} },
      sources: [], cards: {}, other: [],
    }, null, 2));
    await writeFile(`${run}.summary.md`, [
      "## Сохранено в афише", "", "## Требует ручного решения", "", "## Пропуски", "", "## Сбои", "",
    ].join("\n"));
    const zip = spawnSync("zip", ["-qr", archive, relative(projectRoot, run)], { cwd: projectRoot, encoding: "utf8" });
    assert.equal(zip.status, 0, zip.stderr);

    await finishEventInbox(run);
    await assert.rejects(readFile(join(run, "telegram/summary.md"), "utf8"), { code: "ENOENT" });
  } finally {
    await rm(run, { recursive: true, force: true });
    await rm(archive, { force: true });
    await rm(`${run}.summary.md`, { force: true });
    await rm(`${run}.workflow.json`, { force: true });
  }
});

test("audit, render and finish distinguish fully reviewed posts from incomplete source windows", async () => {
  const run = await createRun();
  const archive = `${run}.posts.zip`;
  const runDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow", dateStyle: "short" }).format(new Date());
  try {
    for (const platform of ["telegram", "vk"]) {
      await mkdir(join(run, platform, "posts"), { recursive: true });
      await writeFile(join(run, platform, "summary.md"), `# Сводка выгрузки ${platform}\n`);
    }
    await writeFile(`${run}.summary.md`, [
      "## Сохранено в афише", "", "## Требует ручного решения", "", "## Пропуски", "", "## Сбои", "",
    ].join("\n"));
    const zip = spawnSync("zip", ["-qr", archive, relative(projectRoot, run)], { cwd: projectRoot, encoding: "utf8" });
    assert.equal(zip.status, 0, zip.stderr);
    for (const status of ["partial", "error", "unknown", "missing"]) {
      const source = { id: "S1", platform: "vk", title: "wall", url: "https://vk.ru/wall", status, error: "Incomplete window", count: 0, digest: false, instruction: null, categories: [], posts: [] };
      await writeFile(`${run}.workflow.json`, JSON.stringify({
        version: 1, run: { date: runDate, platformNotes: {}, notes: {} },
        sources: status === "missing" ? [] : [source], cards: {},
        other: status === "missing" ? [{ platform: "vk", url: source.url, title: "wall", disabled: false }] : [],
      }));
      const audit = spawnSync(process.execPath, ["tools/eventWorkflowReport.mjs", "audit", run], { cwd: projectRoot, encoding: "utf8" });
      assert.notEqual(audit.status, 0, status);
      const result = JSON.parse(audit.stdout);
      assert.equal(result.coverage.ok, true, status);
      assert.equal(result.postsForSchedule, null, status);
      assert.equal(result.verifiedPostsForSchedule, 0, status);
      assert.equal(result.sourceErrors.length, 1, status);
      const render = spawnSync(process.execPath, ["tools/eventWorkflowReport.mjs", "render", run], { cwd: projectRoot, encoding: "utf8" });
      assert.notEqual(render.status, 0, status);
      assert.match(render.stderr, /Рендер заблокирован/, status);
      await assert.rejects(finishEventInbox(run), /Разбор постов не завершён/);
      await readFile(join(run, "vk/summary.md"), "utf8");
    }
  } finally {
    await rm(run, { recursive: true, force: true });
    for (const suffix of [".posts.zip", ".summary.md", ".workflow.json", ".workflow.html"]) await rm(`${run}${suffix}`, { force: true });
  }
});
