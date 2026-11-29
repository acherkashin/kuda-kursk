import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { ExportError, communityName, loadPublicWall, readPublicWall, writeAtomically } from "./vkPublicWall.mjs";

const sourceFile = new URL("../content/events/sources.json", import.meta.url);
const defaultOutput = "output/vk/events-posts.json";
const windowMs = 7 * 24 * 60 * 60 * 1000;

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
  const links = (text.match(/https?:\/\/[^\s<>"“”«»]+/gi) ?? []).map((link) => link.replace(/[.,;!?)\]]+$/, ""));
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

async function collectCommunity(community, from, to) {
  let stage = "source";
  try {
    if (!community.name) throw new ExportError("INVALID_COMMUNITY_URL");
    stage = "load";
    const html = await loadPublicWall(community.name);
    stage = "parse";
    const { ownerId, wall } = readPublicWall(html);
    let oldest = Infinity;
    const seen = new Set();
    for (const post of wall.items) {
      // The public page can insert recommendations from other walls.
      if (post?.owner_id !== ownerId) continue;
      const publishedAt = postDate(post);
      if (!post.is_pinned) oldest = Math.min(oldest, publishedAt);
      if (publishedAt < from || publishedAt > to || seen.has(post.id)) continue;
      seen.add(post.id);
      const reposts = [];
      for (const repost of post.copy_history ?? []) {
        const repostPublishedAt = postDate(repost);
        if (repostPublishedAt >= from && repostPublishedAt <= to) {
          reposts.push(serializePost(repost, repostPublishedAt));
        }
      }
      community.posts.push({ ...serializePost(post, publishedAt), reposts });
    }
    community.posts.sort((a, b) => b.published_at.localeCompare(a.published_at));
    community.oldest_visible_at = Number.isFinite(oldest) ? new Date(oldest).toISOString() : null;
    if (oldest >= from && (wall.next_from || wall.count > wall.items.length)) {
      community.status = "partial";
    } else {
      community.status = community.posts.length > 0 ? "ok" : "empty";
    }
  } catch (error) {
    community.status = "error";
    community.errors.push({ stage, code: error instanceof ExportError ? error.message : "INVALID_WALL_DATA" });
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    community: { type: "string", multiple: true, default: [] },
    output: { type: "string", default: defaultOutput },
    help: { type: "boolean", short: "h" },
  } });
  if (values.help) {
    console.log("Использование: pnpm events:vk [--community <имя или clubID>]... [--output <файл>]");
    return 0;
  }

  const sources = await readSources(values.community);
  const to = Date.now();
  const from = to - windowMs;
  const communities = [];
  const summary = { communities: sources.length, ok: 0, empty: 0, partial: 0, error: 0, posts: 0 };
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
    await collectCommunity(community, from, to);
    communities.push(community);
    summary[community.status] += 1;
    summary.posts += community.posts.length;
  }

  const output = resolve(values.output);
  const report = {
    schema_version: 1,
    platform: "vk",
    window: { from: new Date(from).toISOString(), to: new Date(to).toISOString() },
    summary,
    communities,
  };
  await writeAtomically(output, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ output, ...report.summary }));
  return summary.partial || summary.error ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  const code = error instanceof ExportError ? error.message : "EXPORT_SETUP_OR_WRITE_FAILED";
  console.error(JSON.stringify({ stage: "cli", code }));
  process.exitCode = 2;
}
