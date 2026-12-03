import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { ExportError, communityName, fetchPublic, fetchVkWallApi, loadPublicWall, readPublicWall, writeAtomically } from "./vkPublicWall.mjs";

const postUrl = /^https:\/\/(?:www\.|m\.)?vk\.(?:ru|com)\/wall(-?[1-9]\d*)_([1-9]\d*)\/?(?:[?#].*)?$/i;
const photoReference = /^photo-?[1-9]\d*_[1-9]\d*$/;
const photoHost = /(?:^|\.)(?:userapi\.com|vkuserphoto\.ru)$/i;
const imageExtensions = new Map([
  ["image/jpeg", ".jpg"], ["image/png", ".png"], ["image/webp", ".webp"],
  ["image/gif", ".gif"], ["image/avif", ".avif"],
]);
const retryWithSmaller = new Set(["TIMEOUT", "REQUEST_FAILED", "HTTP_403", "HTTP_404"]);

function getPhotoReference(photo) {
  if (!Number.isSafeInteger(photo?.owner_id) || !Number.isSafeInteger(photo?.id)) return null;
  const reference = `photo${photo.owner_id}_${photo.id}`;
  return photoReference.test(reference) ? reference : null;
}

function findPost(wall, ownerId, postOwner, postId) {
  for (const post of wall.items) {
    if (post?.owner_id !== ownerId) continue;
    const copies = Array.isArray(post.copy_history) ? post.copy_history : [];
    const match = [post, ...copies].find((item) => String(item?.owner_id) === postOwner && String(item?.id) === postId);
    if (match) return match;
  }
  throw new ExportError("POST_OUTSIDE_PUBLIC_WALL_WINDOW");
}

async function loadPost(source, postOwner, postId) {
  const { ownerId, wall } = readPublicWall(await loadPublicWall(source));
  try {
    return findPost(wall, ownerId, postOwner, postId);
  } catch (error) {
    const token = process.env.VK_API_TOKEN?.trim();
    if (error.message !== "POST_OUTSIDE_PUBLIC_WALL_WINDOW" || !token || String(ownerId) !== postOwner) throw error;
    const { items } = await fetchVkWallApi("wall.getById", { posts: `${postOwner}_${postId}` }, token);
    if (!Array.isArray(items)) throw new ExportError("VK_API_INVALID_WALL");
    return findPost({ items }, ownerId, postOwner, postId);
  }
}

function selectPhoto(post, requested) {
  const photos = new Map();
  for (const attachment of post.attachments ?? []) {
    if (attachment?.type !== "photo") continue;
    const reference = getPhotoReference(attachment.photo);
    if (reference) photos.set(reference, attachment.photo);
  }
  if (!requested && photos.size > 1) throw new ExportError("PHOTO_SELECTION_REQUIRED");
  const reference = requested ?? photos.keys().next().value;
  const photo = photos.get(reference);
  if (!photo) throw new ExportError("PHOTO_NOT_FOUND");
  return { reference, photo };
}

function photoVariants(photo) {
  const sizes = Array.isArray(photo.sizes) ? photo.sizes : [];
  const variants = [];
  for (const size of [...sizes, photo.orig_photo]) {
    if (typeof size?.url !== "string" || !URL.canParse(size.url)) continue;
    const url = new URL(size.url);
    if (url.protocol !== "https:" || url.port || url.username || url.password || !photoHost.test(url.hostname)) continue;
    const hasDimensions = size.width > 0 && size.height > 0;
    variants.push({
      url: url.href,
      pixels: hasDimensions ? size.width * size.height : 0,
      edge: hasDimensions ? Math.max(size.width, size.height) : Infinity,
    });
  }
  return variants.sort((a, b) => b.pixels - a.pixels);
}

async function readPhoto(response) {
  const extension = imageExtensions.get(response.headers.get("content-type")?.split(";")[0].trim().toLowerCase());
  if (!extension) {
    await response.body?.cancel();
    throw new ExportError("UNSUPPORTED_IMAGE_TYPE");
  }
  const data = Buffer.from(await response.arrayBuffer());
  if (!data.length) throw new ExportError("EMPTY_IMAGE");
  return { extension, data };
}

async function downloadPhoto(photo) {
  const variants = photoVariants(photo);
  const preferred = variants.find((variant) => variant.edge <= 1280) ?? variants.at(-1);
  if (!preferred) throw new ExportError("PHOTO_URL_UNAVAILABLE");
  const candidates = [{ ...preferred, timeoutMs: 24_000 }];
  for (const [edge, timeoutMs] of [[640, 16_000], [420, 10_000]]) {
    const previous = candidates.at(-1);
    const smaller = variants.find((variant) => variant.edge <= edge && variant.edge < previous.edge && variant.url !== previous.url);
    if (smaller) candidates.push({ ...smaller, timeoutMs });
  }
  for (const [index, { url, timeoutMs }] of candidates.entries()) {
    try {
      return await fetchPublic(url, readPhoto, { attempts: 1, timeoutMs });
    } catch (error) {
      if (index === candidates.length - 1 || !retryWithSmaller.has(error.message)) {
        if (error instanceof ExportError) error.imageUrl = preferred.url;
        throw error;
      }
    }
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    source: { type: "string" },
    post: { type: "string" },
    photo: { type: "string" },
    "output-dir": { type: "string" },
    help: { type: "boolean", short: "h" },
  } });
  if (values.help) {
    console.log("Использование: pnpm events:vk:photo --source <ссылка на сообщество> --post <ссылка на пост> [--photo <photo{owner_id}_{id}>] --output-dir <папка>");
    return;
  }

  const source = communityName(values.source);
  const match = postUrl.exec(values.post ?? "");
  if (!source || !match || !values["output-dir"] || (values.photo !== undefined && !photoReference.test(values.photo))) {
    throw new ExportError("INVALID_PHOTO_ARGUMENTS");
  }
  const post = await loadPost(source, match[1], match[2]);
  const { reference, photo } = selectPhoto(post, values.photo);
  const { extension, data } = await downloadPhoto(photo);
  const output = join(resolve(values["output-dir"]), `${reference}${extension}`);
  await writeAtomically(output, data);
  console.log(JSON.stringify({ output, photo: reference }));
}

try {
  await main();
} catch (error) {
  console.error(JSON.stringify({ stage: "photo", code: error instanceof ExportError ? error.message : "PHOTO_EXPORT_FAILED", imageUrl: error?.imageUrl }));
  process.exitCode = 1;
}
