import { getMediaBucket } from "../../../../lib/social";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string[] }> },
) {
  const { key: segments } = await params;
  const key = segments.join("/");
  if (!/^posts\/[a-f0-9-]+\.(jpg|jpeg|png|webp)$/.test(key)) return new Response("Not found", { status: 404 });

  const object = await (await getMediaBucket()).get(key);
  if (!object) return new Response("Not found", { status: 404 });
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", "public, max-age=31536000, immutable");
  return new Response(object.body, { headers });
}
