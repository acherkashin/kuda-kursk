import assert from "node:assert/strict";
import test from "node:test";
import { collectTelegramPosts } from "../../tools/fetchTelegramPosts.mjs";

const NOW = new Date("2026-11-28T18:00:00.000Z");
const FROM = Date.parse("2026-11-21T18:00:00.000Z") / 1000;

function source(username) {
  return { url: `https://t.me/${username}`, categories: ["culture"] };
}

function post(id, date, fields = {}) {
  return { className: "Message", post: true, id, date, message: "", ...fields };
}

function fakeTelegram(histories) {
  const resolved = [];
  let destroyed = false;
  return {
    resolved,
    get destroyed() {
      return destroyed;
    },
    async connect() {
      return true;
    },
    async getMe() {
      return { className: "User", bot: false };
    },
    async getEntity(handle) {
      resolved.push(handle);
      if (!Object.hasOwn(histories, handle)) {
        throw Object.assign(new Error("Raw Telegram details"), { errorMessage: "USERNAME_INVALID" });
      }
      return { className: "Channel", broadcast: true, handle };
    },
    async *iterMessages(entity, options) {
      assert.equal(options.reverse, false);
      for (const item of histories[entity.handle]) {
        if (item instanceof Error) throw item;
        yield item;
      }
    },
    async destroy() {
      destroyed = true;
    },
  };
}

test("exports public posts in the seven-day window and distinguishes empty and failed channels", async () => {
  const client = fakeTelegram({
    "@success": [
      post(105, NOW.getTime() / 1000 + 1),
      post(104, NOW.getTime() / 1000),
      post(103, FROM + 1, { className: "MessageService" }),
      post(102, FROM, {
        message: "Афиша",
        entities: [{ className: "MessageEntityTextUrl", url: "https://example.org/event" }],
        media: { className: "MessageMediaPhoto" },
        groupedId: 123456789123456789n,
        fwdFrom: {},
      }),
      post(101, FROM - 1),
      new Error("The iterator should stop at the cutoff"),
    ],
    "@nothing_recent": [post(4, FROM - 60)],
    "@after_error": [post(1, FROM + 100)],
  });
  const report = await collectTelegramPosts(
    ["Success", "nothing_recent", "unavailable", "after_error"].map(source),
    () => client,
    NOW,
  );

  assert.deepEqual(report.window, { from: "2026-11-21T18:00:00.000Z", to: NOW.toISOString() });
  assert.deepEqual(report.summary, { channels: 4, ok: 2, empty: 1, error: 1, posts: 3 });
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.channels.map((channel) => channel.status), ["ok", "empty", "error", "ok"]);
  assert.deepEqual(report.channels[0].posts.map((item) => item.id), [104, 102]);
  assert.deepEqual(report.channels[0].posts[1], {
    id: 102,
    url: "https://t.me/success/102",
    published_at: "2026-11-21T18:00:00.000Z",
    text: "Афиша",
    links: ["https://example.org/event"],
    media_type: "MessageMediaPhoto",
    grouped_id: "123456789123456789",
  });
  assert.deepEqual(report.channels[1].posts, []);
  assert.deepEqual(report.channels[1].errors, []);
  assert.deepEqual(report.channels[2].errors, [{ stage: "resolve", code: "USERNAME_INVALID" }]);
  assert.equal(report.channels[3].posts.length, 1);
  assert.deepEqual(client.resolved, ["@success", "@nothing_recent", "@unavailable", "@after_error"]);
  assert.equal(client.destroyed, true);
});

test("retains posts received before a history error and continues after an invalid source URL", async () => {
  const throttled = Object.assign(new Error("Internal request details"), { seconds: 90 });
  const client = fakeTelegram({
    "@partial": [post(4, FROM + 1), throttled],
    "@after_error": [],
  });
  const report = await collectTelegramPosts(
    [{ url: "https://t.me/+invite", categories: ["sport"] }, source("partial"), source("after_error")],
    () => client,
    NOW,
  );

  assert.deepEqual(report.summary, { channels: 3, ok: 0, empty: 1, error: 2, posts: 1 });
  assert.deepEqual(report.channels[0].errors, [{ stage: "source", code: "INVALID_CHANNEL_URL" }]);
  assert.deepEqual(report.channels[1].errors, [
    { stage: "history", code: "FLOOD_WAIT", retry_after_seconds: 90 },
  ]);
  assert.equal(report.channels[1].posts[0].id, 4);
  assert.deepEqual(client.resolved, ["@partial", "@after_error"]);
  assert.equal(JSON.stringify(report).includes("Internal request details"), false);
});

test("marks a session failure for each affected channel and closes the client", async () => {
  const client = fakeTelegram({});
  client.getMe = async () => {
    throw Object.assign(new Error("Confidential diagnostic"), { errorMessage: "SESSION_REVOKED" });
  };

  const report = await collectTelegramPosts([source("channel")], () => client, NOW);
  assert.deepEqual(report.errors, [{ stage: "authorization", code: "SESSION_REVOKED" }]);
  assert.deepEqual(report.channels[0].errors, report.errors);
  assert.equal(report.channels[0].status, "error");
  assert.deepEqual(client.resolved, []);
  assert.equal(client.destroyed, true);
  assert.equal(JSON.stringify(report).includes("Confidential diagnostic"), false);
});
