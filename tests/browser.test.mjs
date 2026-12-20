import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { chromium } from "playwright";
import { unstable_dev } from "wrangler";

let browser;
let server;
let origin;

before(async () => {
  server = await unstable_dev("dist/server/index.js", {
    config: "dist/server/wrangler.json",
    ip: "127.0.0.1",
    local: true,
    logLevel: "error",
    persist: false,
    port: 0,
    inspectorPort: 0,
    experimental: { watch: false, forceLocal: true, disableDevRegistry: true },
  });
  origin = "http://127.0.0.1:" + server.port;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
});

after(async () => {
  await browser?.close();
  await server?.stop();
});

async function notebook(t) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Tokyo" });
  page.setDefaultTimeout(10000);
  const errors = [];
  const calls = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin && !url.pathname.startsWith("/api/")) return route.continue();
    calls.push(url.pathname);
    return route.abort();
  });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
    assert.deepEqual(calls, []);
  });
  const click = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).click();
  const date = page.locator("#visit-date");
  const open = async () => {
    await page.goto(origin);
    await page.waitForFunction(() => document.getElementById("visit-date")?.value);
  };
  return { page, click, date, open };
}

test("the date of a draft stays fixed at midnight and both visits survive a reload", async (t) => {
  const { page, click, date, open } = await notebook(t);
  await page.clock.install({ time: new Date("2025-02-28T23:59:10+09:00") });
  await open();
  assert.equal(await date.inputValue(), "2025-02-28");
  await click("レッサーパンダを見た");
  await click("レッサーパンダのメモを書く");
  await page.fill("#memo-text", "木の上で眠る");
  await page.clock.fastForward(68000);
  await page.waitForFunction(() => document.getElementById("visit-date").max === "2025-03-01");
  assert.equal(await date.inputValue(), "2025-02-28");
  await click("メモを残す");
  await click("今日に戻る");
  await page.getByRole("button", { name: "レッサーパンダを見た", pressed: false }).waitFor();
  await click("アミメキリンを見た");
  await open();
  await page.getByRole("button", { name: "アミメキリンを見た", pressed: true }).waitFor();
  await click("履歴");
  await page.getByRole("button", { name: /木の上で眠る/ }).click();
  assert.equal(await date.inputValue(), "2025-02-28");
  await page.getByRole("button", { name: "レッサーパンダを見た", pressed: true }).waitFor();
});

test("retrying a failed session lookup restores the share form without losing a local note", async (t) => {
  const { page, click, open } = await notebook(t);
  let attempts = 0;
  await page.route("**/api/me", (route) =>
    ++attempts === 1
      ? route.fulfill({ status: 503 })
      : route.fulfill({ json: { user: { displayName: "来園者" } } }),
  );
  await page.route("**/api/posts*", (route) => route.fulfill({ json: { posts: [], nextCursor: null } }));
  await open();
  await page.fill("#memo-text", "自分のメモ");
  await click("メモを残す");
  assert.equal(attempts, 0);
  await click("みんなのノート");
  await click("読み直す");
  await page.getByRole("button", { name: "自分の投稿を見る" }).waitFor();
  assert.equal(await page.inputValue("#share-body"), "");
  await click("観察する");
  await page.locator(".timeline-item").filter({ hasText: "自分のメモ" }).waitFor();
});

test("only a confirmed post sends the reviewed photo and share form fields", async (t) => {
  const { page, click, open } = await notebook(t);
  const posts = [];
  const requests = [];
  await page.route("**/api/me", (route) => route.fulfill({ json: { user: { displayName: "来園者" } } }));
  await page.route("**/api/posts*", async (route) => {
    const req = route.request();
    if (req.method() === "GET") return route.fulfill({ json: { posts, nextCursor: null } });
    const fields = await new Request(req.url(), {
      method: "POST",
      headers: { "content-type": req.headers()["content-type"] },
      body: req.postDataBuffer(),
    }).formData();
    requests.push(fields);
    const post = {
      id: "1",
      title: fields.get("title"),
      body: fields.get("body"),
      zooName: fields.get("zooName"),
      visitedAt: fields.get("visitedAt"),
      visibility: fields.get("visibility"),
      likeCount: 0,
      isOwner: true,
      authorName: "来園者",
      shareUrl: "/share/1",
    };
    posts.push(post);
    await route.fulfill({ status: 201, json: { post } });
  });
  await open();
  await page.fill("#memo-text", "自分用の観察");
  await click("メモを残す");
  await click("みんなのノート");
  await page.fill("#share-zoo", "動物園");
  await page.fill("#share-title", "午前の様子");
  await page.fill("#share-body", "日陰で眠っている。");
  assert.equal(await page.inputValue("#share-visibility"), "unlisted");
  const upload = (buffer) =>
    page.setInputFiles("#share-image", { buffer, name: "camera-original.jpg", mimeType: "image/jpeg" });
  await upload(Buffer.from("invalid"));
  await page.getByRole("alert").filter({ hasText: "写真を開けません" }).waitFor();
  assert.equal(await page.locator(".share-submit-button").isDisabled(), true);

  const original = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 40;
    canvas.height = 20;
    return canvas.toDataURL("image/jpeg").split(",")[1];
  });
  const jpeg = Buffer.from(original, "base64");
  const exif = Buffer.from("ffe1002245786966000049492a0008000000010012010300010000000600000000000000", "hex");
  await upload(Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]));
  await page.waitForFunction(() => document.querySelector(".photo-review img")?.naturalWidth === 20);
  await page.selectOption("#share-visibility", "public");
  await click("共有内容を確認");
  await page.getByRole("dialog").filter({ hasText: "全体に公開しますか" }).waitFor();
  await click("入力に戻る");
  await page.selectOption("#share-visibility", "unlisted");
  await click("共有内容を確認");
  const dialog = page.getByRole("dialog");
  await dialog.filter({ hasText: "リンク限定で共有しますか" }).waitFor();
  const preview = await dialog.locator("img").evaluate(async (img) => {
    const bytes = new Uint8Array(await (await fetch(img.src)).arrayBuffer());
    return Array.from(bytes);
  });
  assert.equal(requests.length, 0);
  await click("リンク限定で共有する");
  await page.locator(".community-post-card").filter({ hasText: "リンク限定" }).waitFor();
  assert.equal(requests.length, 1);
  const [fields] = requests;
  assert.deepEqual(Array.from(fields.keys()).sort(), [
    "body",
    "file",
    "title",
    "visibility",
    "visitedAt",
    "zooName",
  ]);
  assert.equal(fields.get("visibility"), "unlisted");
  assert.equal(fields.get("body"), "日陰で眠っている。");
  const file = fields.get("file");
  assert.equal(file.name, "photo.jpg");
  const bytes = Buffer.from(await file.arrayBuffer());
  assert.equal(bytes.includes("Exif"), false);
  assert.deepEqual(bytes, Buffer.from(preview));
  assert.equal(await page.inputValue("#share-image"), "");
});

test("if storage is unavailable visitors can take a text copy before leaving", async (t) => {
  const { page, open, click } = await notebook(t);
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("denied", "SecurityError");
      },
    });
  });
  await open();
  await page.getByRole("alert").filter({ hasText: "自動保存を停止" }).waitFor();
  await page.fill("#memo-text", "木陰で休む");
  await click("メモを残す");
  const file = page.waitForEvent("download");
  await click("記録を書き出す");
  const stream = await (await file).createReadStream();
  const text = await new Response(stream).text();
  assert.match(text, /木陰で休む/);
});
