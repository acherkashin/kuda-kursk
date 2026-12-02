import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { Logger, TelegramClient, sessions } from "telegram";
import { createEventInbox, writePostExport } from "./eventPostInbox.mjs";
import { writeAtomically } from "./vkPublicWall.mjs";

const SOURCE_FILE = new URL("../content/events/sources.json", import.meta.url);
const DEFAULT_WINDOW_DAYS = 7;
const REQUEST_TIMEOUT_MS = 30_000;
const PUBLIC_CHANNEL_URL = /^https:\/\/t\.me\/([a-z][a-z0-9_]{3,31})\/?$/i;
const PUBLIC_POST_URL = /^https:\/\/t\.me\/(?:s\/)?([a-z][a-z0-9_]{3,31})\/([1-9]\d*)\/?(?:[?#].*)?$/i;
const DOCUMENT_EXTENSIONS = new Map([
  ["image/jpeg", ".jpg"], ["image/png", ".png"], ["image/webp", ".webp"],
  ["image/gif", ".gif"], ["application/pdf", ".pdf"],
]);
const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;
const TELEGRAM_ERRORS = new Set([
  "API_ID_INVALID", "AUTH_KEY_DUPLICATED", "AUTH_KEY_UNREGISTERED", "CHANNEL_INVALID",
  "CHANNEL_PRIVATE", "CHAT_ADMIN_REQUIRED", "PEER_ID_INVALID", "SESSION_EXPIRED",
  "SESSION_REVOKED", "USER_DEACTIVATED", "USER_DEACTIVATED_BAN", "USERNAME_INVALID",
  "USERNAME_NOT_OCCUPIED",
]);

class ExportError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function describeError(stage, error) {
  if (error instanceof ExportError) return { stage, code: error.code };
  if (TELEGRAM_ERRORS.has(error?.errorMessage)) return { stage, code: error.errorMessage };
  if (Number.isSafeInteger(error?.seconds) && error.seconds > 0) {
    return { stage, code: "FLOOD_WAIT", retry_after_seconds: error.seconds };
  }
  if (stage === "resolve" && error?.message?.startsWith("No user has ")) {
    return { stage, code: "USERNAME_NOT_OCCUPIED" };
  }
  return { stage, code: "TELEGRAM_REQUEST_FAILED" };
}

async function withTimeout(operation) {
  let timer;
  try {
    return await Promise.race([
      operation,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new ExportError("TIMEOUT")), REQUEST_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function makeChannel(source) {
  const username = PUBLIC_CHANNEL_URL.exec(source.url)?.[1].toLowerCase() ?? null;
  return {
    source_url: source.url,
    username,
    categories: source.categories,
    status: "empty",
    posts: [],
    errors: [],
  };
}

function markChannelError(channel, error) {
  channel.status = "error";
  channel.errors.push(error);
}

function mediaMimeType(media) {
  const document = media?.document;
  return document?.className === "Document" ? document.mimeType : undefined;
}

function serializePost(message, username, publishedAt) {
  const text = message.message ?? "";
  const links = (message.entities ?? []).flatMap((entity) => {
    if (entity.className === "MessageEntityTextUrl") return [entity.url];
    if (entity.className === "MessageEntityUrl") {
      return [text.slice(entity.offset, entity.offset + entity.length)];
    }
    return [];
  });
  const mimeType = mediaMimeType(message.media);
  return {
    id: message.id,
    url: `https://t.me/${username}/${message.id}`,
    published_at: new Date(publishedAt).toISOString(),
    text,
    links: [...new Set(links)],
    media_type: message.media?.className ?? null,
    ...(mimeType && { media_mime_type: mimeType }),
    grouped_id: message.groupedId?.toString() ?? null,
  };
}

async function connectUser(client) {
  if (!await withTimeout(client.connect())) throw new ExportError("CONNECTION_FAILED");
}

async function authorizeUser(client) {
  const account = await withTimeout(client.getMe());
  if (account.className !== "User" || account.bot) throw new ExportError("USER_SESSION_REQUIRED");
}

async function resolveChannel(client, username) {
  const entity = await withTimeout(client.getEntity(`@${username}`));
  if (entity.className !== "Channel" || !entity.broadcast) throw new ExportError("NOT_BROADCAST_CHANNEL");
  return entity;
}

async function collectChannel(client, channel, fromMs, toMs) {
  let stage = "resolve";
  try {
    const entity = await resolveChannel(client, channel.username);

    stage = "history";
    const iterator = client.iterMessages(entity, { reverse: false })[Symbol.asyncIterator]();
    while (true) {
      const { value: message, done } = await withTimeout(iterator.next());
      if (done) break;

      const publishedAt = message.date * 1000;
      if (publishedAt < fromMs) break;
      if (message.className !== "Message" || !message.post || !Number.isFinite(publishedAt) || publishedAt > toMs) continue;

      channel.posts.push(serializePost(message, channel.username, publishedAt));
    }

    if (channel.posts.length > 0) channel.status = "ok";
  } catch (error) {
    markChannelError(channel, describeError(stage, error));
  }
}

export async function collectTelegramPosts(sources, createClient, now = new Date(), windowDays = DEFAULT_WINDOW_DAYS) {
  const toMs = now.getTime();
  const fromMs = toMs - windowDays * 24 * 60 * 60 * 1000;
  const channels = sources.map(makeChannel);
  const errors = [];

  for (const channel of channels) {
    if (!channel.username) markChannelError(channel, { stage: "source", code: "INVALID_CHANNEL_URL" });
  }

  const validChannels = channels.filter((channel) => channel.username);
  if (validChannels.length > 0) {
    let client;
    let stage = "configuration";
    try {
      client = createClient();
      stage = "connect";
      await connectUser(client);
      stage = "authorization";
      await authorizeUser(client);

      for (const channel of validChannels) {
        await collectChannel(client, channel, fromMs, toMs);
      }
    } catch (error) {
      const failure = describeError(stage, error);
      errors.push(failure);
      for (const channel of validChannels) markChannelError(channel, failure);
    } finally {
      if (client) {
        try {
          await withTimeout(client.destroy());
        } catch (error) {
          errors.push(describeError("disconnect", error));
        }
      }
    }
  }

  const summary = { channels: channels.length, ok: 0, empty: 0, error: 0, posts: 0 };
  for (const channel of channels) {
    summary[channel.status] += 1;
    summary.posts += channel.posts.length;
  }

  return {
    schema_version: 1,
    platform: "telegram",
    window: { from: new Date(fromMs).toISOString(), to: now.toISOString() },
    summary,
    errors,
    channels,
  };
}

function clientFromEnvironment() {
  const { TG_API_ID, TG_API_HASH, TG_STRING_SESSION } = process.env;
  if (!TG_API_ID || !TG_API_HASH || !TG_STRING_SESSION) throw new ExportError("MISSING_TELEGRAM_ENV");

  const apiId = Number(TG_API_ID);
  if (!/^\d+$/.test(TG_API_ID) || !Number.isSafeInteger(apiId) || apiId <= 0 || apiId > 2 ** 31 - 1) {
    throw new ExportError("INVALID_API_ID");
  }

  let session;
  try {
    session = new sessions.StringSession(TG_STRING_SESSION);
  } catch {
    throw new ExportError("INVALID_STRING_SESSION");
  }

  return new TelegramClient(session, apiId, TG_API_HASH, {
    baseLogger: new Logger("none"),
    connectionRetries: 2,
    requestRetries: 2,
    reconnectRetries: 2,
    floodSleepThreshold: 0,
  });
}

async function selectSources(usernames) {
  const values = JSON.parse(await readFile(SOURCE_FILE, "utf8"));
  if (!Array.isArray(values)) throw new ExportError("INVALID_SOURCES_FILE");

  const sources = values.filter((source) => source?.platform === "telegram" && source.downloadPosts !== false);
  if (usernames.length === 0) return sources;

  const requested = new Set(usernames.map((value) => value.replace(/^@/, "").toLowerCase()));
  const selected = sources.filter((source) => {
    const match = PUBLIC_CHANNEL_URL.exec(source.url);
    return match && requested.delete(match[1].toLowerCase());
  });
  if (requested.size > 0) throw new ExportError("UNKNOWN_TELEGRAM_SOURCE");
  return selected;
}

function mediaOptions(media, downloadVideo) {
  if (media?.className === "MessageMediaPhoto") {
    const sizes = (media.photo?.sizes ?? []).filter((size) => size.w > 0 && size.h > 0);
    if (sizes.length) return { extension: ".jpg", thumb: sizes.at(-1).type, kind: "photo" };
  }
  const mimeType = mediaMimeType(media);
  const extension = downloadVideo && mimeType === "video/mp4" ? ".mp4" : DOCUMENT_EXTENSIONS.get(mimeType);
  if (extension) {
    const size = Number(media.document.size);
    if (!(size > 0 && size <= MAX_DOCUMENT_BYTES)) throw new ExportError("DOCUMENT_TOO_LARGE");
    return { extension, kind: extension === ".mp4" ? "video" : "document", mimeType };
  }
  if (mimeType?.startsWith("video/")) {
    const thumbs = (media.document.thumbs ?? []).filter((size) => size.w > 0 && size.h > 0);
    if (thumbs.length) return { extension: ".jpg", thumb: thumbs.at(-1).type, kind: "video-preview", mimeType };
  }
  throw new ExportError("UNSUPPORTED_MEDIA_TYPE");
}

function mediaPost(url) {
  const match = PUBLIC_POST_URL.exec(url);
  if (!match || !Number.isSafeInteger(Number(match[2])) || Number(match[2]) > 2 ** 31 - 1) {
    throw new ExportError("INVALID_PUBLIC_POST_URL");
  }
  return { username: match[1].toLowerCase(), id: Number(match[2]) };
}

async function fetchPostMedia(urls, outputDir, downloadVideo) {
  const posts = urls.map(mediaPost);
  const client = clientFromEnvironment();
  let stage = "connect";
  let exitCode = 0;
  try {
    await connectUser(client);
    stage = "authorization";
    await authorizeUser(client);
    const channels = new Map();
    for (const { username, id } of posts) {
      const post = `https://t.me/${username}/${id}`;
      try {
        if (!channels.has(username)) channels.set(username, await resolveChannel(client, username));
        const [message] = await withTimeout(client.getMessages(channels.get(username), { ids: [id] }));
        if (message?.className !== "Message" || !message.post) throw new ExportError("POST_NOT_FOUND");
        const { extension, thumb, kind, mimeType } = mediaOptions(message.media, downloadVideo);
        const data = await withTimeout(client.downloadMedia(message, { thumb }));
        if (!Buffer.isBuffer(data) || data.length === 0) throw new ExportError("EMPTY_MEDIA");
        const output = join(outputDir, `${username}_${id}${kind === "video-preview" ? "-preview" : ""}${extension}`);
        await writeAtomically(output, data);
        console.log(JSON.stringify({ post, output, kind, mimeType }));
      } catch (error) {
        console.error(JSON.stringify({ post, ...describeError("media", error) }));
        exitCode = 1;
      }
    }
  } catch (error) {
    console.error(JSON.stringify(describeError(stage, error)));
    exitCode = 2;
  } finally {
    try {
      await withTimeout(client.destroy());
    } catch (error) {
      console.error(JSON.stringify(describeError("disconnect", error)));
      exitCode = 2;
    }
  }
  return exitCode;
}

async function main() {
  const { values } = parseArgs({
    options: {
      channel: { type: "string", multiple: true, default: [] },
      media: { type: "string", multiple: true, default: [] },
      video: { type: "boolean" },
      "output-dir": { type: "string" },
      days: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });

  if (values.help) {
    console.log("Использование — pnpm events:telegram [--channel <имя>]... [--days <1–365>] [--output-dir <папка>]");
    console.log("Вложения — pnpm events:telegram --output-dir <папка> --media <ссылка на пост> [--media <ссылка на пост>]… [--video]");
    return 0;
  }

  if (values.media.length > 0) {
    if (!values["output-dir"] || values.channel.length || values.days !== undefined) {
      throw new ExportError("INVALID_MEDIA_ARGUMENTS");
    }
    return fetchPostMedia(values.media, resolve(values["output-dir"]), values.video);
  }
  if (values.video) throw new ExportError("INVALID_MEDIA_ARGUMENTS");

  const days = values.days === undefined ? DEFAULT_WINDOW_DAYS : Number(values.days);
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new ExportError("INVALID_DAYS");
  const sources = await selectSources(values.channel);
  const report = await collectTelegramPosts(sources, clientFromEnvironment, new Date(), days);
  const outputDir = values["output-dir"] ? resolve(values["output-dir"]) : join(await createEventInbox(), "telegram");
  const count = await writePostExport({
    outputDir, platform: "Telegram", window: report.window, sources: report.channels, errors: report.errors,
  });
  console.log(`Постов Telegram сохранено ${count} · ${outputDir}`);
  if (report.errors.length > 0) return 2;
  return report.summary.error > 0 ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = await main();
  } catch (error) {
    const code = error instanceof ExportError ? error.code : "EXPORT_SETUP_OR_WRITE_FAILED";
    console.error(JSON.stringify({ stage: "cli", code }));
    process.exitCode = 2;
  }
}
