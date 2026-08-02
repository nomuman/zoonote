import { chatGPTSignInPath, getChatGPTUser } from "../../chatgpt-auth";
import { getMediaBucket } from "../../../lib/social";

const maxFileSize = 3 * 1024 * 1024;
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
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) return Response.json({ error: "画像ファイルを選択してください" }, { status: 400 });
    const extension = allowedTypes.get(file.type);
    if (!extension) return Response.json({ error: "JPEG、PNG、WebPのみ対応しています" }, { status: 400 });
    if (file.size <= 0 || file.size > maxFileSize) return Response.json({ error: "画像は3MB以下にしてください" }, { status: 400 });

    const key = `posts/${crypto.randomUUID()}.${extension}`;
    await (await getMediaBucket()).put(key, file.stream(), {
      httpMetadata: { contentType: file.type, cacheControl: "public, max-age=31536000, immutable" },
      customMetadata: { ownerId: user.userId },
    });
    return Response.json({ key, url: `/api/media/${key}` }, { status: 201 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "画像を保存できませんでした" }, { status: 503 });
  }
}
