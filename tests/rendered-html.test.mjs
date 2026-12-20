import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import { unstable_dev } from "wrangler";

test("server-renders the zoo notebook", async (t) => {
  const worker = await unstable_dev("dist/server/index.js", {
    config: "dist/server/wrangler.json",
    ip: "127.0.0.1",
    local: true,
    logLevel: "error",
    persist: false,
    port: 0,
    inspectorPort: 0,
    experimental: { watch: false, disableDevRegistry: true, forceLocal: true },
  });
  t.after(() => worker.stop());
  const response = await worker.fetch("/", { headers: { accept: "text/html" } });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const shared = await worker.fetch("/share/unknown", { headers: { accept: "text/html" } });
  assert.match(shared.headers.get("cache-control") ?? "", /\bprivate\b.*\bno-store\b/);
  assert.equal(shared.headers.get("referrer-policy"), "no-referrer");

  const html = await response.text();
  assert.match(html, /<title>どうぶつ園ノート \| ZOONOTE<\/title>/i);
  assert.match(html, /今日の来園ノート/);
  assert.match(html, /動物の記録/);
  assert.match(html, /レッサーパンダ/);
  assert.match(html, /観察メモ/);
  assert.match(html, /role="status"/);
  assert.doesNotMatch(html, /AUGUST 2, 2026|今月の来園/);
  assert.doesNotMatch(html, /Your site is taking shape|codex-preview|react-loading-skeleton/i);
});

test("removes the temporary starter preview", async () => {
  const [page, layout, packageJson] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
  ]);

  assert.match(page, /^"use client";/);
  assert.doesNotMatch(page, /SkeletonPreview|_sites-preview|export const metadata/);
  assert.match(layout, /title: "どうぶつ園ノート \| ZOONOTE"/);
  assert.doesNotMatch(layout, /codex-preview|_sites-preview/);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
  await assert.rejects(access(new URL("../app/_sites-preview/SkeletonPreview.tsx", import.meta.url)));
});
