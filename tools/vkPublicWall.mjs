import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const communityUrl = /^https:\/\/(?:www\.|m\.)?vk\.(?:ru|com)\/([a-z\d_][a-z\d_.-]*)\/?$/i;
const wallCache = /<script\b[^>]*>\s*window\.cur\.apiPrefetchCache\s*=\s*(\[[\s\S]*?\]);\s*(?:window\.apiPrefetch|<\/script>)/;
const requestTimeoutMs = 12_000;
export class ExportError extends Error {}

export function communityName(url) {
  return typeof url === "string" ? communityUrl.exec(url)?.[1].toLowerCase() : undefined;
}

export async function fetchPublic(url, readResponse, { attempts = 2, timeoutMs = requestTimeoutMs } = {}) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      const response = await fetch(url, {
        redirect: "manual",
        signal,
      });
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status >= 500 && attempt < attempts) continue;
        throw new ExportError(`HTTP_${response.status}`);
      }
      return await readResponse(response);
    } catch (error) {
      if (error instanceof ExportError) throw error;
      if (attempt === attempts) {
        throw new ExportError(signal.aborted || error?.name === "TimeoutError" ? "TIMEOUT" : "REQUEST_FAILED");
      }
    }
  }
}

export async function fetchVkWallApi(method, params, token) {
  const body = new URLSearchParams({ ...params, v: "5.199", access_token: token });
  for (let attempt = 1; attempt <= 2; attempt++) {
    let response, data;
    try {
      response = await fetch(`https://api.vk.com/method/${method}`, {
        method: "POST",
        body,
        redirect: "error",
        signal: AbortSignal.timeout(requestTimeoutMs),
      });
      data = await response.json();
    } catch {
      if (attempt === 1) continue;
      throw new ExportError("VK_API_REQUEST_FAILED");
    }
    if (response.ok && data?.response) return data.response;
    const code = data?.error?.error_code;
    if (attempt === 1 && (code === 6 || response.status === 429 || response.status >= 500)) {
      await delay(1000);
      continue;
    }
    if (Number.isInteger(code)) throw new ExportError(`VK_API_${code}`);
    if (!response.ok) throw new ExportError(`VK_API_HTTP_${response.status}`);
    throw new ExportError("VK_API_INVALID_RESPONSE");
  }
}

export function readPublicWall(html) {
  // VK includes the initial wall response in the public HTML. Parse it as data.
  const json = wallCache.exec(html)?.[1];
  if (!json) throw new ExportError("PUBLIC_WALL_UNAVAILABLE");
  const entries = JSON.parse(json);
  const entry = entries.find((item) => item?.method === "wall.get");
  const ownerId = Number(entry?.request?.domain);
  const wall = entry?.response;
  const group = wall?.groups?.find((item) => item?.id === -ownerId);
  if (!Number.isSafeInteger(ownerId) || ownerId >= 0 || group?.is_closed !== 0 || !Array.isArray(wall?.items) ||
      !Number.isSafeInteger(wall.count) || wall.count < 0 || (wall.items.length === 0 && wall.count !== 0)) {
    throw new ExportError("PUBLIC_WALL_UNAVAILABLE");
  }
  return { ownerId, wall };
}

export async function writeAtomically(output, data) {
  const temporary = `${output}.${randomUUID()}.tmp`;
  await mkdir(dirname(output), { recursive: true });
  try {
    await writeFile(temporary, data, { flag: "wx" });
    await rename(temporary, output);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function loadPublicWall(name) {
  const url = `https://vk.ru/${encodeURIComponent(name)}`;
  return fetchPublic(url, (response) => response.text());
}

// Some public group pages no longer embed wall.get. Use the existing official
// API token only after confirming the group is open; never retrieve closed walls.
export async function loadPublicWallOrApi(name, token, { load = loadPublicWall, api = fetchVkWallApi } = {}) {
  try {
    return readPublicWall(await load(name));
  } catch (error) {
    if (!token) throw error;
  }
  const { groups } = await api("groups.getById", { group_ids: name }, token);
  const group = Array.isArray(groups) && groups.length === 1 ? groups[0] : null;
  if (!Number.isSafeInteger(group?.id) || group.id <= 0 || group.is_closed !== 0 || group.deactivated) {
    throw new ExportError("VK_API_GROUP_NOT_PUBLIC");
  }
  const ownerId = -group.id;
  const wall = await api("wall.get", { owner_id: ownerId, count: 100, offset: 0 }, token);
  if (!Array.isArray(wall?.items) || !Number.isSafeInteger(wall.count) || wall.count < 0 ||
      (wall.items.length === 0 && wall.count !== 0)) {
    throw new ExportError("VK_API_INVALID_WALL");
  }
  return { ownerId, wall };
}
