import { getDatabase, getMediaBucket } from "../../../../lib/social";

export async function GET(_request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key: segments } = await params;
  const key = segments.join("/");
  if (!/^posts\/[a-f0-9-]+\.(jpg|jpeg|png|webp)$/.test(key))
    return new Response("Not found", { status: 404 });

  const database = await getDatabase();
  const media = await database
    .prepare(
      "SELECT 1 FROM post_media pm JOIN posts p ON p.id = pm.post_id WHERE pm.r2_key = ? AND p.visibility IN ('public', 'unlisted')",
    )
    .bind(key)
    .first();
  if (!media) return new Response("Not found", { status: 404 });

  const object = await (await getMediaBucket()).get(key);
  if (!object) return new Response("Not found", { status: 404 });
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", "private, no-store");
  headers.set("x-robots-tag", "noindex");
  return new Response(object.body, { headers });
}
