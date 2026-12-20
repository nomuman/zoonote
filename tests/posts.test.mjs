import assert from "node:assert/strict";
import test from "node:test";
import { env, setup, signIn } from "./platform.mjs";

const { GET, POST } = await import("../app/api/posts/route.ts");
const { getPost } = await import("../lib/social.ts");
const session = await import("../app/api/me/route.ts");

const url = "https://example.invalid/api/posts";
const note = { zooName: "動物園", title: "観察", body: "岩の上で昼寝", visitedAt: "2026-01-01" };

async function create(visibility) {
  return POST(new Request(url, { method: "POST", body: JSON.stringify({ ...note, visibility }) }));
}

test("only public notes appear in the feed and author details stay private", async (t) => {
  const sql = setup(t);
  assert.equal((await create()).status, 400);
  const listed = (await (await create("public")).json()).post;
  const hidden = (await (await create("unlisted")).json()).post;
  assert.equal(listed.isOwner, true);
  assert.equal(sql.prepare("SELECT email FROM users").get().email, "");
  assert.deepEqual((await (await session.GET()).json()).user, { displayName: "来園者" });
  sql.exec("UPDATE users SET display_name = 'old@example.invalid'");
  signIn(null);
  const response = await GET(new Request(url));
  const { posts } = await response.json();
  assert.deepEqual(
    posts.map((p) => p.id),
    [listed.id],
  );
  assert.equal(posts[0].authorName, "来園者");
  assert.equal(posts[0].isOwner, false);
  assert.equal((await getPost(hidden.id, null)).authorName, "来園者");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

test("a moderator can hide a reported post with the shipped schema", async (t) => {
  const sql = setup(t);
  const { PATCH } = await import("../app/api/admin/reports/[id]/route.ts");
  const { id } = (await (await create("public")).json()).post;
  sql
    .prepare(
      "INSERT INTO reports (id, post_id, reporter_user_id, reason) VALUES ('report', ?, 'visitor', 'privacy')",
    )
    .run(id);
  const remove = () =>
    PATCH(new Request(url, { method: "PATCH", body: JSON.stringify({ status: "removed" }) }), {
      params: Promise.resolve({ id: "report" }),
    });
  assert.equal((await remove()).status, 403);
  signIn(env.MODERATOR_USER_IDS);
  assert.equal((await remove()).status, 200);
  assert.equal(await getPost(id, null), null);
  assert.equal((await remove()).status, 404);
});

test("deleting hides the photo first and keeps its storage key until deletion succeeds", async (t) => {
  const sql = setup(t);
  const media = await import("../app/api/media/[...key]/route.ts");
  const { DELETE } = await import("../app/api/posts/[id]/route.ts");
  const { id } = (await (await create("unlisted")).json()).post;
  const key = "posts/1234.png";
  const calls = [];
  env.MEDIA = {
    get: () => ({ body: "image", httpEtag: "1", writeHttpMetadata: (h) => h.set("cache-control", "public") }),
    delete(name) {
      calls.push(name);
      if (calls.length === 1) throw new Error("Temporary storage error");
    },
  };
  sql
    .prepare("INSERT INTO post_media (post_id, r2_key, content_type) VALUES (?, ?, 'image/png')")
    .run(id, key);
  const load = () => media.GET(new Request(url), { params: Promise.resolve({ key: key.split("/") }) });
  const remove = () => DELETE(new Request(url, { method: "DELETE" }), { params: Promise.resolve({ id }) });
  signIn("other");
  assert.equal((await remove()).status, 403);
  assert.equal((await load()).headers.get("cache-control"), "private, no-store");
  signIn("visitor");
  t.mock.method(console, "error", () => {});
  assert.equal((await remove()).status, 503);
  assert.equal((await load()).status, 404);
  assert.equal(await getPost(id, null), null);
  assert.equal(sql.prepare("SELECT r2_key FROM post_media").get()?.r2_key, key);
  const retry = await GET(new Request(url + "?mine=1"));
  const { posts } = await retry.json();
  assert.equal(posts[0].visibility, "deleting");
  assert.equal(posts[0].mediaUrl, null);
  assert.equal((await remove()).status, 200);
  assert.deepEqual(calls, [key, key]);
  assert.equal(sql.prepare("SELECT id FROM posts").get(), undefined);
});

async function upload(type, bytes) {
  const data = new FormData();
  for (const [name, value] of Object.entries(note)) data.append(name, value);
  data.append("visibility", "unlisted");
  data.append("file", new Blob([bytes], { type }), "camera-photo");
  return POST(new Request(url, { method: "POST", body: data }));
}

test("the upload API refuses original metadata and truncated photos before storage", async (t) => {
  setup(t);
  const save = t.mock.fn();
  env.MEDIA = { put: save };
  const hex = (data) => Buffer.from(data, "hex");
  const jpeg = hex("ffd8ffe10008457869660000ffd9");
  const png = hex("89504e470d0a1a0a000000006558496600000000");
  const webp = hex("524946460c000000574542504558494600000000");
  for (const [type, bytes] of [
    ["image/jpeg", jpeg],
    ["image/png", png],
    ["image/webp", webp],
  ]) {
    assert.equal((await upload(type, bytes)).status, 400);
    assert.equal((await upload(type, bytes.subarray(0, 10))).status, 400);
  }
  assert.equal(save.mock.callCount(), 0);
});

test("a photo sent with a link-only post stays outside the public feed", async (t) => {
  setup(t);
  const save = t.mock.fn();
  env.MEDIA = { put: save };
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const response = await upload("image/png", png);
  assert.equal(response.status, 201);
  const { post } = await response.json();
  const [key, , options] = save.mock.calls[0].arguments;
  assert.equal(post.mediaUrl, "/api/media/" + key);
  assert.equal(post.visibility, "unlisted");
  assert.deepEqual(options, {
    httpMetadata: { contentType: "image/png", cacheControl: "private, no-store" },
  });
  signIn(null);
  assert.deepEqual((await (await GET(new Request(url))).json()).posts, []);
});

test("owners can find and remove their link-only posts again after a reload", async (t) => {
  setup(t);
  const mine = () => GET(new Request(url + "?mine=1"));
  const first = (await (await create("unlisted")).json()).post;
  signIn("another");
  const second = (await (await create("unlisted")).json()).post;
  assert.deepEqual(
    (await (await mine()).json()).posts.map((p) => p.id),
    [second.id],
  );
  signIn("visitor");
  assert.deepEqual(
    (await (await mine()).json()).posts.map((p) => p.id),
    [first.id],
  );
  signIn(null);
  assert.equal((await mine()).status, 401);
});
