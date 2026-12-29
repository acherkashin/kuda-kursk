import assert from "node:assert/strict";
import test from "node:test";
import { canonicalPostUrl, compareWorkflowCoverage } from "../../tools/eventWorkflowReport.mjs";

test("canonicalizes Telegram and VK host aliases and ignores tracking query strings", () => {
  assert.equal(canonicalPostUrl("https://t.me/NewsFeed/123?embed=1", "telegram"), "telegram:/newsfeed/123");
  assert.equal(canonicalPostUrl("https://telegram.me/newsfeed/123#post", "telegram"), "telegram:/newsfeed/123");
  assert.equal(canonicalPostUrl("https://vk.com/wall-10_42?w=wall-10_42", "vk"), "vk:wall:-10_42");
  assert.equal(canonicalPostUrl("https://vk.ru/wall-10_42", "vk"), "vk:wall:-10_42");
  assert.equal(canonicalPostUrl("https://vk.com/clip-10_77", "vk"), "vk:clip:-10_77");
});

test("coverage detects fresh exports missing from workflow and duplicate workflow URLs", () => {
  const data = {
    sources: [
      { platform: "telegram", posts: [{ id: "P1", url: "https://t.me/channel/1" }] },
      { platform: "telegram", posts: [{ id: "P2", url: "https://telegram.me/channel/1?embed=1" }] },
    ],
  };
  const coverage = compareWorkflowCoverage(data, [
    { platform: "telegram", url: "https://t.me/channel/1", path: "telegram/posts/channel_1.md", key: "telegram:/channel/1" },
    { platform: "vk", url: "https://vk.ru/wall-10_42", path: "vk/posts/community_42.md", key: "vk:wall:-10_42" },
  ]);

  assert.equal(coverage.ok, false);
  assert.equal(coverage.exportFiles, 2);
  assert.equal(coverage.exportUnique, 2);
  assert.equal(coverage.workflowPosts, 2);
  assert.equal(coverage.workflowUnique, 1);
  assert.deepEqual(coverage.missingFromWorkflow, [
    { platform: "vk", url: "https://vk.ru/wall-10_42", path: "vk/posts/community_42.md" },
  ]);
  assert.deepEqual(coverage.duplicateWorkflowUrls, [{ url: "telegram:/channel/1", count: 2 }]);
});

test("coverage accepts the union of overlapping source windows", () => {
  const data = {
    sources: [{ platform: "telegram", posts: [{ id: "P1", url: "https://t.me/channel/2" }] }],
  };
  const coverage = compareWorkflowCoverage(data, [
    { platform: "telegram", url: "https://telegram.me/channel/2", key: "telegram:/channel/2" },
    { platform: "telegram", url: "https://t.me/channel/2?embed=1", key: "telegram:/channel/2" },
  ]);

  assert.equal(coverage.ok, true);
  assert.equal(coverage.exportFiles, 2);
  assert.equal(coverage.exportUnique, 1);
  assert.deepEqual(coverage.missingFromWorkflow, []);
  assert.deepEqual(coverage.missingFromExports, []);
});

test("coverage rejects exports or workflow records without a canonical public URL", () => {
  const data = {
    sources: [{ platform: "telegram", posts: [{ id: "P1", url: "https://t.me/%broken" }] }],
  };
  const coverage = compareWorkflowCoverage(data, [
    { platform: "telegram", url: "not a URL", path: "telegram/posts/channel_1.md", key: null },
  ]);

  assert.equal(coverage.ok, false);
  assert.equal(coverage.invalidWorkflowPosts.length, 1);
  assert.equal(coverage.invalidExports.length, 1);
});

test("coverage rejects a source snapshot stored outside the active run", () => {
  const data = { sources: [] };
  const coverage = compareWorkflowCoverage(data, [], ["fresh-window"]);

  assert.equal(coverage.ok, false);
  assert.deepEqual(coverage.externalExports, ["fresh-window"]);
});

test("VK falls back to the official API only for a verified open community when public HTML omits the wall", async () => {
  const { loadPublicWallOrApi } = await import("../../tools/vkPublicWall.mjs");
  const calls = [];
  const response = { count: 1, items: [{ owner_id: -42, id: 1 }] };
  const deps = {
    load: async () => "<html>public community without wall prefetch</html>",
    api: async (method, params, token) => {
      calls.push({ method, params, token });
      if (method === "groups.getById") return { groups: [{ id: 42, is_closed: 0 }] };
      if (method === "wall.get") return response;
      throw Error("unexpected API method");
    },
  };
  assert.deepEqual(await loadPublicWallOrApi("channel", "test-token", deps), { ownerId: -42, wall: response });
  assert.deepEqual(calls.map(x => x.method), ["groups.getById", "wall.get"]);
  assert.equal(calls[1].params.owner_id, -42);
  calls.length = 0;
  await assert.rejects(loadPublicWallOrApi("channel", undefined, deps), /PUBLIC_WALL_UNAVAILABLE/);
  assert.deepEqual(calls, []);
  calls.length = 0;
  await assert.rejects(loadPublicWallOrApi("channel", "test-token", {
    ...deps,
    api: async method => { calls.push(method); return { groups: [{ id: 42, is_closed: 1 }] }; },
  }), /VK_API_GROUP_NOT_PUBLIC/);
  assert.deepEqual(calls, ["groups.getById"]);
});
