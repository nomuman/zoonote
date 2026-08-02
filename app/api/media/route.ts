import { chatGPTSignInPath, getChatGPTUser } from "../../chatgpt-auth";
import { consumeRateLimit, getDatabase, getMediaBucket } from "../../../lib/social";
import { readLimitedBody, RequestBodyTooLargeError } from "../../../lib/request";

const maxFileSize = 3 * 1024 * 1024;
const maxRequestSize = maxFileSize + 256 * 1024;
const allowedTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) {
    return Response.json(
      { error: "画像アップロードにはサインインが必要です", signInPath: chatGPTSignInPath("/") },
      { status: 401 },
    );
  }

  try {
    const database = await getDatabase();
    if (!(await consumeRateLimit(database, `media:${user.userId}`, 20, 3600))) {
      return Response.json({ error: "画像アップロード回数の上限に達しました。しばらく待ってください" }, { status: 429, headers: { "retry-after": "3600" } });
    }
    const body = await readLimitedBody(request, maxRequestSize);
    const formData = await new Request(request.url, { method: "POST", headers: request.headers, body }).formData();
    const file = formData.get("file");
    if (!(file instanceof File)) return Response.json({ error: "画像ファイルを選択してください" }, { status: 400 });
    const extension = allowedTypes.get(file.type);
    if (!extension) return Response.json({ error: "JPEG、PNG、WebPのみ対応しています" }, { status: 400 });
    if (file.size <= 0 || file.size > maxFileSize) return Response.json({ error: "画像は3MB以下にしてください" }, { status: 400 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!isImageContent(bytes, file.type)) return Response.json({ error: "画像ファイルの内容を確認できません" }, { status: 400 });

    const key = `posts/${crypto.randomUUID()}.${extension}`;
    await (await getMediaBucket()).put(key, bytes, {
      httpMetadata: { contentType: file.type, cacheControl: "public, max-age=31536000, immutable" },
      customMetadata: { ownerId: user.userId },
    });
    return Response.json({ key, url: `/api/media/${key}` }, { status: 201 });
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) return Response.json({ error: "画像リクエストは3.25MB以下にしてください" }, { status: 413 });
    console.error("media upload failed", error);
    return Response.json({ error: "画像を保存できませんでした" }, { status: 503 });
  }
}

function isImageContent(bytes: Uint8Array, contentType: string) {
  if (contentType === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (contentType === "image/png") return bytes.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10";
  return bytes.slice(0, 4).join(",") === "82,73,70,70" && bytes.slice(8, 12).join(",") === "87,69,66,80";
}
