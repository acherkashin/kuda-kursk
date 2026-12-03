import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { createEventInbox, writePostExport } from "./eventPostInbox.mjs";
import { ExportError, communityName, fetchVkWallApi, loadPublicWall, readPublicWall } from "./vkPublicWall.mjs";

const sourceFile = new URL("../content/events/sources.json", import.meta.url);
const defaultWindowDays = 7;
const apiPageSize = 100;

async function readSources(names) {
  const entries = JSON.parse(await readFile(sourceFile, "utf8"));
  if (!Array.isArray(entries)) throw new ExportError("INVALID_SOURCES_FILE");
  const sources = entries.filter((source) => source?.platform === "vk" && source.downloadPosts !== false);
  if (names.length === 0) return sources;

  const requested = new Set(names.map((name) => name.replace(/^@/, "").toLowerCase()));
  const selected = sources.filter((source) => requested.delete(communityName(source.url)));
  if (requested.size > 0) throw new ExportError("UNKNOWN_VK_SOURCE");
  return selected;
}

function attachmentMetadata({ type, [type]: item }) {
  return {
    type,
    ...(Number.isSafeInteger(item?.id) && { id: item.id }),
    ...(Number.isSafeInteger(item?.owner_id) && { owner_id: item.owner_id }),
    ...(typeof item?.title === "string" && { title: item.title }),
    ...(type === "video" && typeof item?.description === "string" && { description: item.description }),
    ...(type === "link" && /^https?:\/\//i.test(item?.url) && { url: item.url }),
  };
}

function postDate(post) {
  if (!Number.isSafeInteger(post?.id) || !Number.isSafeInteger(post?.owner_id) ||
      !Number.isSafeInteger(post?.date) || post.date <= 0 || post.date > 8.64e12) {
    throw new ExportError("INVALID_POST");
  }
  return post.date * 1000;
}

function serializePost(post, publishedAt) {
  const text = typeof post.text === "string" ? post.text : "";
  const attachments = (post.attachments ?? [])
    .filter((item) => typeof item?.type === "string")
    .map(attachmentMetadata);
  const links = (text.match(/https?:\/\/[^\s<>"“”«»|\]]+/gi) ?? []).map((link) => link.replace(/[.,;!?)]+$/, ""));
  links.push(...attachments.flatMap((item) => item.url ? [item.url] : []));
  return {
    id: post.id,
    url: `https://vk.ru/wall${post.owner_id}_${post.id}`,
    published_at: new Date(publishedAt).toISOString(),
    text,
    links: [...new Set(links)],
    attachments,
  };
}

function collectWallPosts(items, ownerId, community, window, seen) {
  let oldest = Infinity;
  for (const post of items) {
    // The public page can insert recommendations from other walls.
    if (post?.owner_id !== ownerId) continue;
    const publishedAt = postDate(post);
    if (!post.is_pinned) oldest = Math.min(oldest, publishedAt);
    if (publishedAt < window.from || publishedAt > window.to || seen.has(post.id)) continue;
    seen.add(post.id);
    const reposts = [];
    for (const repost of post.copy_history ?? []) {
      const repostPublishedAt = postDate(repost);
      if (repostPublishedAt >= window.from && repostPublishedAt <= window.to) {
        reposts.push(serializePost(repost, repostPublishedAt));
      }
    }
    community.posts.push({ ...serializePost(post, publishedAt), reposts });
  }
  if (Number.isFinite(oldest)) {
    const stamp = new Date(oldest).toISOString();
    if (!community.oldest_visible_at || stamp < community.oldest_visible_at) community.oldest_visible_at = stamp;
  }
  return oldest;
}

async function completePublicWindow(ownerId, community, window, seen, token) {
  if (!token) throw new ExportError("VK_API_TOKEN_NOT_CONFIGURED");
  // Start at zero because the HTML and API can place pinned posts differently.
  let offset = 0;
  while (true) {
    const { items, count } = await fetchVkWallApi("wall.get", { owner_id: ownerId, count: apiPageSize, offset }, token);
    if (!Array.isArray(items) || !Number.isSafeInteger(count) || count < 0) throw new ExportError("VK_API_INVALID_WALL");
    const wallPosts = items.filter((post) => post?.owner_id === ownerId);
    if (wallPosts.length === 0 && offset < count) throw new ExportError("VK_API_INCOMPLETE_WALL");
    const oldest = collectWallPosts(wallPosts, ownerId, community, window, seen);
    // Recommendations can occupy slots in API pages. Overlapping pages is safer than skipping wall posts.
    offset += wallPosts.length;
    if (oldest < window.from || offset >= count) return;
  }
}

async function collectCommunity(community, window, token) {
  let stage = "source";
  try {
    if (!community.name) throw new ExportError("INVALID_COMMUNITY_URL");
    stage = "load";
    const html = await loadPublicWall(community.name);
    stage = "parse";
    const { ownerId, wall } = readPublicWall(html);
    const seen = new Set();
    const oldest = collectWallPosts(wall.items, ownerId, community, window, seen);
    if (oldest >= window.from && (wall.next_from || wall.count > wall.items.length)) {
      stage = "paginate";
      await completePublicWindow(ownerId, community, window, seen, token);
    }
    community.status = community.posts.length > 0 ? "ok" : "empty";
  } catch (error) {
    community.status = stage === "paginate" ? "partial" : "error";
    community.errors.push({ stage, code: error instanceof ExportError ? error.message : "INVALID_WALL_DATA" });
  }
  community.posts.sort((a, b) => b.published_at.localeCompare(a.published_at));
}

async function main() {
  const { values } = parseArgs({ options: {
    community: { type: "string", multiple: true, default: [] },
    "output-dir": { type: "string" },
    days: { type: "string" },
    help: { type: "boolean", short: "h" },
  } });
  if (values.help) {
    console.log("Использование — pnpm events:vk [--community <имя или clubID>]... [--days <1–365>] [--output-dir <папка>]");
    return 0;
  }

  const sources = await readSources(values.community);
  const days = values.days === undefined ? defaultWindowDays : Number(values.days);
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new ExportError("INVALID_DAYS");
  const to = Date.now();
  const from = to - days * 24 * 60 * 60 * 1000;
  const token = process.env.VK_API_TOKEN?.trim();
  const communities = [];
  for (const source of sources) {
    const community = {
      source_url: source.url,
      name: communityName(source.url) ?? null,
      categories: source.categories,
      status: "empty",
      oldest_visible_at: null,
      posts: [],
      errors: [],
    };
    await collectCommunity(community, { from, to }, token);
    communities.push(community);
  }

  const outputDir = values["output-dir"] ? resolve(values["output-dir"]) : join(await createEventInbox(), "vk");
  const count = await writePostExport({
    outputDir,
    platform: "ВКонтакте",
    window: { from: new Date(from).toISOString(), to: new Date(to).toISOString() },
    sources: communities,
  });
  console.log(`Постов ВКонтакте сохранено ${count} · ${outputDir}`);
  return communities.some(({ status }) => status === "partial" || status === "error") ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  const code = error instanceof ExportError ? error.message : "EXPORT_SETUP_OR_WRITE_FAILED";
  console.error(JSON.stringify({ stage: "cli", code }));
  process.exitCode = 2;
}
