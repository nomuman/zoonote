import assert from "node:assert/strict";
import { createServer } from "node:http";
import { buffer as readBody } from "node:stream/consumers";
import { setup, env } from "./platform.mjs";
import test, { after, before } from "node:test";
import { chromium, webkit } from "playwright";
import { isShareablePhoto } from "../lib/photo-content.ts";
import { unstable_dev } from "wrangler";

const { GET, POST } = await import("../app/api/posts/route.ts");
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
  browser =
    process.env.PLAYWRIGHT_BROWSER === "webkit"
      ? await webkit.launch()
      : await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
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

test("the visit date and animal search fit on a narrow screen with large text", async (t) => {
  const { page, open, date, click } = await notebook(t);
  await page.setViewportSize({ width: 320, height: 568 });
  await open();
  const fonts = await page.evaluate(async () => {
    const loaded = await Promise.all(
      [400, 700].map((weight) => document.fonts.load(weight + ' 16px "LINE Seed JP"', "日本語 ABC 123")),
    );
    const nodes = document.querySelectorAll("body, button, input, textarea, select, pre, code");
    return {
      weights: loaded.map((faces) => faces.some((face) => face.status === "loaded")),
      families: [...new Set(Array.from(nodes, (node) => getComputedStyle(node).fontFamily.replace(/["']/g, "")))],
    };
  });
  assert.deepEqual(fonts, { weights: [true, true], families: ["LINE Seed JP"] });
  const label = page.locator(".date-field");
  assert.ok((await label.boundingBox()).height <= (await date.boundingBox()).height + 1);
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  const visit = await date.boundingBox();
  assert.ok(visit && visit.width >= 160 && visit.x >= 0 && visit.x + visit.width <= 321);
  const search = page.locator(".find-animals input");
  assert.ok((await search.boundingBox()).width >= 150);
  await date.fill("2025-03-05");
  await search.fill("れっさー");
  await click("レッサーパンダを見た");
  await click("履歴");
  assert.match(await page.locator(".history-row").innerText(), /2025年3月5日/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
});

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

test("visit search finds older notes and animal names without sending the query anywhere", async (t) => {
  const { page, click, open, date } = await notebook(t);
  await open();
  await date.fill("2025-01-12");
  await click("レッサーパンダを見た");
  for (const note of ["丸太で眠る", "食事の時間"]) {
    await page.fill("#memo-text", note);
    await click("メモを残す");
  }
  await date.fill("2025-01-18");
  await click("アミメキリンを見た");
  await click("履歴");
  const field = page.getByRole("searchbox", { name: "来園の履歴を検索" });
  const exportAll = page.getByRole("button", { name: "全日分をテキストで保存" });
  await exportAll.waitFor();
  await field.fill("れっさー　丸太");
  assert.equal(await exportAll.count(), 0);
  const rows = page.locator(".history-row");
  assert.equal(await rows.count(), 1);
  assert.match(await rows.innerText(), /丸太で眠る/);
  assert.equal(new URL(page.url()).search, "");
  await rows.press("Enter");
  await page.waitForFunction(
    () =>
      document.activeElement?.textContent?.includes("丸太で眠る") &&
      document.activeElement.matches(".timeline-item"),
  );
  assert.equal(
    await page.locator(".timeline-item:focus").evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.top >= 0 && bounds.bottom <= innerHeight;
    }),
    true,
  );
  await click("履歴");
  assert.equal(await field.inputValue(), "れっさー　丸太");
  await field.fill("食事　丸太");
  assert.equal(await rows.count(), 1);
  await field.fill("ライオン");
  await page.getByText("一致する記録がありません。").waitFor();
  assert.equal(await exportAll.count(), 0);
  await click("検索を解除");
  assert.equal(await exportAll.isVisible(), true);
  assert.equal(await rows.count(), 2);
  assert.equal(await field.evaluate((node) => document.activeElement === node), true);
  await field.fill("ｷﾘﾝ");
  await rows.press("Enter");
  assert.equal(await date.inputValue(), "2025-01-18");
  await click("履歴");
  assert.equal(await field.inputValue(), "ｷﾘﾝ");
  assert.equal(await rows.count(), 1);
  await page.reload();
  await field.waitFor();
  assert.equal(await field.inputValue(), "");
  assert.equal(await rows.count(), 2);
});

test("a history result focuses the matching animal's note even if a newer note shares the phrase", async (t) => {
  const { page, click, open } = await notebook(t);
  await open();
  await click("レッサーパンダを見た");
  for (const [animal, text] of [
    ["レッサーパンダ", "丸太で眠る"],
    ["ライオン", "レッサーパンダのように丸太であくび"],
  ]) {
    await click(animal + "のメモを書く");
    await page.fill("#memo-text", text);
    await click("メモを残す");
  }
  await click("履歴");
  const search = page.getByRole("searchbox", { name: "来園の履歴を検索" });
  const row = page.locator(".history-row");
  for (const query of ["れっさー　丸太", "Red panda 丸太", "アジアの森 丸太"]) {
    await search.fill(query);
    assert.equal(await row.locator(".excerpt").innerText(), "丸太で眠る");
  }
  await row.press("Enter");
  await page.locator(".timeline-item:focus").filter({ hasText: "丸太で眠る" }).waitFor();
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
  assert.equal(await page.locator("#share-body").isVisible(), false);
  await page.getByText("投稿を書く", { exact: true }).click();
  assert.equal(await page.inputValue("#share-body"), "");
  await click("観察する");
  await page.locator(".timeline-item").filter({ hasText: "自分のメモ" }).waitFor();
});

async function acceptPhotos(t, page) {
  setup(t);
  const requests = [];
  const save = t.mock.fn();
  env.MEDIA = { put: save };
  const api = createServer(async (request, response) => {
    response.setHeader("access-control-allow-origin", origin);
    if (request.method !== "POST" || request.url !== "/api/posts") {
      response.writeHead(404).end();
      return;
    }
    try {
      const input = new Request(origin + request.url, {
        method: "POST",
        headers: request.headers,
        body: await readBody(request),
      });
      requests.push(await input.clone().formData());
      const result = await POST(input);
      response.writeHead(result.status, { "content-type": "application/json" }).end(await result.text());
    } catch {
      response.writeHead(500).end();
    }
  });
  await new Promise((resolve, reject) => api.once("error", reject).listen(0, "127.0.0.1", resolve));
  api.unref();
  t.after(() => api.close());
  const endpoint = "http://127.0.0.1:" + api.address().port + "/api/posts";
  await page.route("**/api/me", (route) => route.fulfill({ json: { user: { displayName: "来園者" } } }));
  await page.route("**/api/media/**", (route) => {
    const [key, bytes, options] = save.mock.calls[0].arguments;
    if (!route.request().url().endsWith(key)) return route.abort();
    return route.fulfill({ contentType: options.httpMetadata.contentType, body: Buffer.from(bytes) });
  });
  await page.route("**/api/posts*", async (route) => {
    if (route.request().method() === "GET") {
      const result = await GET(new Request(route.request().url()));
      return route.fulfill({ status: result.status, json: await result.json() });
    }
    return route.continue({ url: endpoint });
  });
  return { requests, save };
}

async function samplePhoto(page, type) {
  if (type === "image/webp") return Buffer.from("UklGRhoAAABXRUJQVlA4TA4AAAAvJ8AEAAcQEf0PRET/Aw==", "base64");
  const original = await page.evaluate((type) => {
    const canvas = document.createElement("canvas");
    canvas.width = 40;
    canvas.height = 20;
    return canvas.toDataURL(type).split(",")[1];
  }, type);
  const bytes = Buffer.from(original, "base64");
  if (type !== "image/jpeg") return bytes;
  const exif = Buffer.from("ffe1002245786966000049492a0008000000010012010300010000000600000000000000", "hex");
  return Buffer.concat([bytes.subarray(0, 2), exif, bytes.subarray(2)]);
}

for (const mimeType of ["image/jpeg", "image/png", "image/webp"]) {
  test(`only a confirmed post sends the reviewed ${mimeType} photo and share form fields`, async (t) => {
    const { page, click, open } = await notebook(t);
    const { requests, save } = await acceptPhotos(t, page);

    await open();
    await page.fill("#memo-text", "自分用の観察");
    await click("メモを残す");
    await click("みんなのノート");
    await page.getByText("投稿を書く", { exact: true }).click();
    await page.fill("#share-zoo", "動物園");
    await page.fill("#share-title", "午前の様子");
    await page.fill("#share-body", "日陰で眠っている。");
    assert.equal(await page.inputValue("#share-visibility"), "unlisted");
    assert.equal(await page.locator("#share-visibility option:checked").textContent(), "リンク限定");
    const upload = (buffer) =>
      page.setInputFiles("#share-image", {
        buffer,
        name: "camera-original." + mimeType.split("/")[1],
        mimeType,
      });
    await upload(Buffer.from("invalid"));
    await page.getByRole("alert").filter({ hasText: "写真を開けません" }).waitFor();
    assert.equal(await page.locator(".share-submit-button").isDisabled(), true);

    assert.equal(await page.inputValue("#share-image"), "");
    await upload(await samplePhoto(page, mimeType));
    const review = page.locator(".photo-review");
    await review.locator("img, [role=alert]").waitFor();
    assert.equal(await review.getByRole("alert").count(), 0, await review.innerText());
    const width = await review.locator("img").evaluate(async (image) => {
      await image.decode();
      return image.naturalWidth;
    });
    assert.equal(width, mimeType === "image/jpeg" ? 20 : 40);
    assert.equal(await page.inputValue("#share-image"), "");
    const choose = page.getByRole("button", { name: "写真を変更" });
    const [picker] = await Promise.all([page.waitForEvent("filechooser"), choose.click()]);
    await picker.setFiles({
      buffer: await samplePhoto(page, mimeType),
      name: "replacement." + mimeType.split("/")[1],
      mimeType,
    });
    await review.locator("img").waitFor();
    assert.equal(await page.inputValue("#share-image"), "");

    await page.selectOption("#share-visibility", "public");
    assert.equal(await page.locator("#share-visibility option:checked").textContent(), "全体公開");
    await click("共有内容を確認");
    const confirm = page.getByRole("dialog").filter({ hasText: "全体に公開しますか" });
    await confirm.waitFor();
    const photo = confirm.locator("img");
    const original = await photo.getAttribute("src");
    const before = await photo.boundingBox();
    await click("写真を拡大");
    const area = confirm.getByRole("region", { name: "写真の拡大表示" });
    assert.ok((await photo.boundingBox()).width > before.width);
    assert.equal(await photo.getAttribute("src"), original);
    assert.ok(await area.evaluate((el) => el.scrollWidth > el.clientWidth));
    assert.ok(await confirm.evaluate((el) => el.scrollWidth === el.clientWidth));
    const center = await area.evaluate((el) => el.scrollLeft);
    assert.ok(center > 0);
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction((start) => document.activeElement.scrollLeft > start, center);
    await page.keyboard.press("ArrowLeft");
    await page.waitForFunction((start) => document.activeElement.scrollLeft <= start, center);
    await click("写真全体を表示");
    assert.equal((await photo.boundingBox()).width, before.width);
    assert.equal(requests.length, 0);
    await click("写真を拡大");
    await click("入力に戻る");
    await page.waitForFunction(() => document.activeElement?.classList.contains("share-submit-button"));
    assert.equal(await page.inputValue("#share-title"), "午前の様子");
    await page.selectOption("#share-visibility", "unlisted");
    await click("共有内容を確認");
    const dialog = page.getByRole("dialog");
    await dialog.filter({ hasText: "リンク限定で共有しますか" }).waitFor();
    assert.equal(await dialog.getByRole("button", { name: "写真を拡大" }).count(), 1);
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
    assert.equal(file.name, "photo." + (file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1]));
    const bytes = Buffer.from(await file.arrayBuffer());
    assert.equal(save.mock.callCount(), 1);
    assert.deepEqual(Buffer.from(save.mock.calls[0].arguments[1]), bytes);
    assert.equal((await (await GET(new Request(origin + "/api/posts"))).json()).posts.length, 0);
    assert.equal(isShareablePhoto(bytes, file.type), true);
    assert.equal(bytes.includes("Exif"), false);
    assert.deepEqual(bytes, Buffer.from(preview));
    assert.equal(await page.inputValue("#share-image"), "");
  });
}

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

test("visit tools stay closed while searching and protect a draft from deletion", async (t) => {
  const { page, open, click } = await notebook(t);
  await open();
  await click("アミメキリンを見た");
  await click("履歴");
  const saved = () => page.evaluate(() => localStorage.getItem("zoonote-journal-v2"));
  const before = await saved();
  const tools = page.getByRole("button", { name: "バックアップと削除" });
  const clear = page.getByRole("button", { name: "このブラウザの記録を削除" });
  const filter = page.getByRole("searchbox", { name: "来園の履歴を検索" });
  await filter.fill("キリン");
  assert.equal(await clear.count(), 0);
  assert.equal(await page.locator("#backup-file").count(), 0);
  assert.equal(await tools.getAttribute("aria-expanded"), "false");
  await tools.press("Enter");
  await clear.press("Enter");
  await page.getByRole("button", { name: "キャンセル" }).press("Enter");
  assert.equal(await saved(), before);
  await page.locator("#clear-records:focus").waitFor();
  await clear.press("Enter");
  await tools.press("Space");
  await tools.press("Enter");
  assert.equal(await page.getByRole("button", { name: "すべて削除する" }).count(), 0);
  await click("バックアップを保存");
  const field = page.getByLabel("保存用パスワード", { exact: true });
  await field.fill("未確定");
  await tools.click();
  assert.equal(await field.count(), 0);
  assert.equal(await filter.inputValue(), "キリン");
  await click("観察する");
  await page.fill("#memo-text", "歩き出す前");
  await click("履歴");
  assert.equal(await tools.getAttribute("aria-expanded"), "false");
  await tools.press("Enter");
  assert.equal(await clear.isDisabled(), true);
  await click("書きかけに戻る");
  assert.equal(await page.inputValue("#memo-text"), "歩き出す前");
  assert.equal(await saved(), before);
});

test("a backup transfers visits between browsers only after confirmation and only once", async (t) => {
  const source = await notebook(t);
  await source.open();
  await source.click("レッサーパンダを見た");
  await source.click("レッサーパンダのメモを書く");
  await source.page.fill("#memo-text", "木の上で眠る");
  await source.click("メモを残す");
  await source.click("履歴");
  await source.click("バックアップと削除");
  await source.click("バックアップを保存");
  await source.page.getByText("旧版のJSON形式を使う").click();
  const [file] = await Promise.all([
    source.page.waitForEvent("download"),
    source.click("パスワードなしで保存"),
  ]);
  assert.equal(file.suggestedFilename(), "zoonote-backup.json");
  const buffer = await readBody(await file.createReadStream());

  const { page, open, click } = await notebook(t);
  await open();
  await click("アミメキリンを見た");
  await click("履歴");
  await click("バックアップと削除");
  const saved = () => page.evaluate(() => localStorage.getItem("zoonote-journal-v2"));
  const before = await saved();
  const input = page.locator("#backup-file");
  const load = () => input.setInputFiles({ name: "visits.json", mimeType: "application/json", buffer });
  const confirm = page.getByRole("button", { name: "記録を追加する" });
  await load();
  await confirm.waitFor();
  assert.equal(await saved(), before);
  await click("読み込みをやめる");
  await confirm.waitFor({ state: "hidden" });
  assert.equal(await saved(), before);
  await input.setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await page.getByText("ZooNoteのバックアップ用ファイルを選んでください。").waitFor();
  assert.equal(await saved(), before);
  await load();
  await confirm.click();
  await page.getByText("記録を追加しました。", { exact: true }).waitFor();
  const after = await saved();
  assert.equal(JSON.parse(after).notes.length, 1);
  assert.equal(JSON.parse(after).sightings.length, 2);
  await load();
  await page.getByText("すべて登録済みです。追加する記録はありません。").waitFor();
  assert.equal(await confirm.count(), 0);
  assert.equal(await saved(), after);
  await open();
  await page.locator(".timeline-item").filter({ hasText: "木の上で眠る" }).waitFor();
  for (const name of ["レッサーパンダ", "アミメキリン"])
    await page.getByRole("button", { name: name + "を見た", pressed: true }).waitFor();
});

test("a long backup keeps the result in view and older visits reachable", async (t) => {
  const { page, open, click } = await notebook(t);
  await open();
  await click("履歴");
  await click("バックアップ");
  const notes = Array.from({ length: 44 }, (_, index) => ({
    id: index + 1,
    area: "山",
    time: "",
    date: new Date(Date.UTC(2024, 0, index + 1)).toISOString().slice(0, 10),
    text: "来園記録 " + (index + 1),
  }));
  const data = { notes, species: [], sightings: [], favorite: [], nextVisit: [] };
  await page.setInputFiles("#backup-file", {
    name: "visits.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ format: "ZooNote", version: 1, data })),
  });
  await click("記録を追加する");
  const result = page.getByText("記録を追加しました。", { exact: true });
  await result.waitFor();
  await page.waitForFunction(
    () => {
      const rect = document.querySelector(".backup [role=status]").getBoundingClientRect();
      return rect.top > 0 && rect.bottom <= innerHeight;
    },
    undefined,
    { timeout: 1500 },
  );
  const rows = page.locator(".history-row");
  assert.equal(await rows.count(), 30);
  await click("以前の記録を表示");
  assert.equal(await rows.count(), 44);
  await rows.last().click();
  await page.getByText("来園記録 1", { exact: true }).waitFor();
});

test("protected notes stay private during transfer and are only added after review", async (t) => {
  const source = await notebook(t);
  await source.open();
  const passphrase = "窓のそばで雨を待つカワウソ";
  const observation = "石を運んで巣に戻った";
  await source.page.fill("#memo-text", observation);
  await source.click("メモを残す");
  await source.click("履歴");
  await source.click("バックアップと削除");
  const downloads = [];
  source.page.on("download", (file) => downloads.push(file.suggestedFilename()));
  await source.click("バックアップを保存");
  assert.equal(await source.page.getByLabel("保存用パスワード", { exact: true }).count(), 1);
  await source.page.getByLabel("保存用パスワード", { exact: true }).fill(passphrase);
  await source.page.getByLabel("確認のため再入力").fill(passphrase + "違い");
  await source.click("保護して保存");
  await source.page.getByText("パスワードが一致しません。").waitFor();
  assert.deepEqual(downloads, []);
  await source.page.getByLabel("確認のため再入力").fill(passphrase);
  const [file] = await Promise.all([source.page.waitForEvent("download"), source.click("保護して保存")]);
  assert.deepEqual(downloads, ["zoonote-backup.zoonote"]);
  const buffer = await readBody(await file.createReadStream());
  assert.equal(buffer.includes(Buffer.from(observation)), false);
  assert.equal(await source.page.locator('input[type="password"]').count(), 0);
  const { page, open, click } = await notebook(t);
  await open();
  await click("履歴");
  await click("バックアップ");
  const load = () =>
    page.setInputFiles("#backup-file", {
      name: "notes.zoonote",
      mimeType: "application/octet-stream",
      buffer,
    });
  const saved = () => page.evaluate(() => localStorage.getItem("zoonote-journal-v2"));
  const before = await saved();
  await load();
  const password = page.getByLabel("保存時のパスワード");
  await password.fill(passphrase + "違い");
  await click("開いて確認");
  await page.getByText("ファイルを開けません。パスワードとファイルをご確認ください。").waitFor();
  assert.equal(await saved(), before);
  assert.equal(await page.getByRole("button", { name: "記録を追加する" }).count(), 0);
  await click("キャンセル");
  assert.equal(await password.count(), 0);
  await load();
  await password.fill(passphrase);
  await password.press("Enter");
  await page.getByText("追加する記録", { exact: true }).waitFor();
  assert.equal(await saved(), before);
  await click("記録を追加する");
  await page.getByText("記録を追加しました。").waitFor();
  assert.equal(JSON.parse(await saved()).notes[0].text, observation);
  for (const tab of [page, source.page]) {
    const text = await tab.evaluate(() => JSON.stringify([localStorage, sessionStorage, location.href]));
    assert.equal(text.includes(passphrase), false);
  }
});

test("a browser without password protection never falls back to an unprotected download", async (t) => {
  const { page, open, click } = await notebook(t);
  await page.addInitScript(() => Object.defineProperty(crypto, "subtle", { value: undefined }));
  await open();
  await click("レッサーパンダを見た");
  await click("履歴");
  await click("バックアップと削除");
  const downloads = [];
  page.on("download", (file) => downloads.push(file.suggestedFilename()));
  await click("バックアップを保存");
  assert.equal(await page.locator('input[type="password"]').count(), 0);
  await page
    .getByText("このブラウザではパスワード保護を使えません。HTTPSで開くか、別のブラウザをお試しください。")
    .waitFor();
  await click("キャンセル");
  assert.deepEqual(downloads, []);
});

test("opening a visit respects focus in a new draft and keeps import disabled", async (t) => {
  const { page, open, click } = await notebook(t);
  await open();
  const memo = page.locator("#memo-text");
  await memo.fill("アシカが日陰に集まった");
  await click("メモを残す");
  await click("履歴");
  const row = page.locator(".history-row");
  await row.press("Enter");
  await page.locator(".timeline-item:focus").waitFor();
  await click("履歴");
  await row.waitFor();
  const kept = await page.evaluate(async () => {
    document.querySelector(".history-row").click();
    await Promise.resolve();
    const editor = document.querySelector("#memo-text");
    editor.focus();
    await new Promise(requestAnimationFrame);
    return document.activeElement === editor;
  });
  assert.equal(kept, true);
  await page.keyboard.insertText("もう一度泳ぎ始めた");
  await click("履歴");
  await click("バックアップと削除");
  assert.equal(await page.getByRole("button", { name: "バックアップを読み込む" }).isDisabled(), true);
  await click("書きかけに戻る");
  assert.equal(await memo.inputValue(), "もう一度泳ぎ始めた");
});

test("an animal note keeps its prompt, search and return focus while remaining private", async (t) => {
  const { page, open, click } = await notebook(t);
  await open();
  const search = page.locator("#animal-search");
  const memo = page.getByRole("button", { name: "レッサーパンダのメモを書く" });
  const text = page.locator("#memo-text");
  assert.equal(await page.getByRole("group", { name: "動物を絞り込む" }).count(), 0);
  assert.doesNotMatch(await page.locator("#animals").innerText(), /しっぽ/);
  await search.fill("森　れっさー");
  await memo.click();
  await page.waitForFunction(() => document.activeElement?.id === "memo-text");
  const area = page.locator("#memo-area");
  assert.ok((await area.boundingBox()).height >= 44, "memo area selector");
  assert.equal(await area.inputValue(), "レッサーパンダ");
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  const longName = "ボルネオオランウータン";
  await area.selectOption({ label: longName });
  const field = page.locator(".area-picker > span");
  assert.equal((await field.innerText()).trim(), longName);
  const picker = await area.boundingBox();
  assert.ok(picker.x >= 0 && picker.x + picker.width <= 321);
  await area.selectOption({ label: "レッサーパンダ" });
  await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await search.isVisible(), false);
  assert.match(await text.getAttribute("aria-describedby"), /memo-prompt/);
  assert.match(await page.locator("#memo-prompt").innerText(), /しっぽ/);
  await text.fill("枝に沿ってのびていた");
  await click("一覧に戻る");
  assert.equal(await search.isVisible(), true);
  await click("書きかけに戻る");
  await click("履歴");
  await click("書きかけに戻る");
  assert.equal(await text.inputValue(), "枝に沿ってのびていた");
  await click("メモを残す");
  await page.waitForFunction(
    () => document.activeElement?.getAttribute("aria-label") === "レッサーパンダのメモを書く",
  );
  assert.equal(await search.inputValue(), "森　れっさー");
  assert.equal(await page.locator(".animal-row").count(), 1);
  await click("履歴");
  await page.getByRole("button", { name: /枝に沿ってのびていた/ }).waitFor();
});

test("animal filters count only search results and preserve a way back when a mark is removed", async (t) => {
  const { page, open, click } = await notebook(t);
  await open();
  await click("アミメキリンのその他の操作");
  await click("アミメキリンをお気に入り");
  await click("レッサーパンダのその他の操作");
  await click("レッサーパンダをお気に入り");
  const search = page.locator("#animal-search");
  await search.fill("森");
  await click("絞り込み");
  const filters = page.getByRole("group", { name: "動物を絞り込む" });
  await filters.getByRole("button", { name: /お気に入り\s*1/ }).click();
  assert.equal(await page.locator(".animal-row").count(), 1);
  await click("レッサーパンダのその他の操作");
  await page.getByRole("button", { name: "レッサーパンダをお気に入り" }).press("Space");
  const reset = page.getByRole("button", { name: "すべての動物を見る" });
  await reset.and(page.locator(":focus")).waitFor();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement?.id === "animal-search");
  assert.equal(await search.inputValue(), "");
  assert.equal(await page.locator(".animal-row").count(), 6);
  await click("レッサーパンダのその他の操作");
  await click("レッサーパンダをお気に入り");
  await filters.getByRole("button", { name: /お気に入り\s*2/ }).click();
  await click("レッサーパンダのその他の操作");
  await page.getByRole("button", { name: "レッサーパンダをお気に入り" }).press("Space");
  await page
    .getByRole("button", { name: "アミメキリンのその他の操作" })
    .and(page.locator(":focus"))
    .waitFor();
});

test("a row keeps its note and sighting visible while secondary actions collapse", async (t) => {
  const { page, open, click } = await notebook(t);
  await open();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const more = button("レッサーパンダのその他の操作");
  const plan = button("レッサーパンダを次回見たい");
  assert.equal(await more.getAttribute("aria-expanded"), "false");
  assert.equal(await plan.isVisible(), false);
  assert.equal(await button("レッサーパンダを見た").isVisible(), true);
  assert.equal(await button("レッサーパンダのメモを書く").isVisible(), true);

  await more.press("Enter");
  await plan.press("Space");
  assert.equal(await plan.getAttribute("aria-pressed"), "true");
  await plan.press("Escape");
  await more.and(page.locator(":focus")).waitFor();
  assert.equal(await more.getAttribute("aria-expanded"), "false");
  await page.getByRole("img", { name: "次回見たい" }).waitFor();

  await click("絞り込み");
  await page.getByRole("combobox", { name: "エリアで絞り込む" }).selectOption({ label: "森" });
  await click("絞り込み");
  assert.equal(await page.locator(".animal-row").count(), 2);
  await click("絞り込みを解除");
  assert.equal(await page.locator(".animal-row").count(), 6);
  await more.click();
  assert.equal(await plan.getAttribute("aria-pressed"), "true");
});

test("guess the earlier visit, reveal dates and return to the exact note without writing data", async (t) => {
  const { page, click, open, date } = await notebook(t);
  await open();
  for (const [day, note] of [["2024-03-01", "しっぽで顔を隠す"], ["2024-10-06", "毛づくろい"], ["2025-05-14", "丸太にしっぽ"]]) {
    await date.fill(day);
    await click("レッサーパンダのメモを書く");
    await page.fill("#memo-text", note);
    await click("メモを残す");
  }
  const saved = () => page.evaluate(() => localStorage.getItem("zoonote-journal-v2"));
  const before = await saved();
  await click("履歴");
  const pair = page.locator(".memory-pair");
  await pair.locator("summary").click();
  await pair.getByRole("button", { name: "English" }).click();
  assert.match(await pair.innerText(), /Which did you write first/);
  await pair.getByRole("button", { name: "日本語" }).click();
  assert.doesNotMatch(await pair.innerText(), /2024|2025|毛づくろい/);
  assert.equal(await page.locator(".history-row .excerpt:visible").count(), 0);
  await pair.getByRole("button", { name: "丸太にしっぽ" }).press("Enter");
  assert.match(await pair.innerText(), /2024年3月1日/);
  assert.match(await pair.innerText(), /2025年5月14日/);
  assert.match(await pair.innerText(), /そのあいだに.*2024年10月6日/);
  await pair.getByRole("button", { name: "もう一度日付を隠す" }).click();
  assert.doesNotMatch(await pair.innerText(), /2024|2025|毛づくろい/);
  await pair.getByRole("button", { name: "しっぽで顔を隠す" }).click();
  assert.equal(await saved(), before);
  await pair.getByRole("button", { name: /2024年3月1日/ }).click();
  await page.locator(".timeline-item:focus").filter({ hasText: "しっぽで顔を隠す" }).waitFor();
});

test("the first memory invites a return without requiring another visit", async (t) => {
  const { page, click, open } = await notebook(t);
  await open();
  await click("レッサーパンダのメモを書く");
  await page.fill("#memo-text", "丸太で眠った");
  await click("メモを残す");
  await click("履歴");
  await page.locator(".memory-pair summary").click();
  assert.match(await page.locator(".memory-pair").innerText(), /same animal on another day/);
  assert.equal(await page.locator(".memory-note").count(), 0);
});
