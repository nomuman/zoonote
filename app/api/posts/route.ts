import { chatGPTSignInPath, getChatGPTUser } from "../../chatgpt-auth";
import { consumeRateLimit, ensureUser, getDatabase, getFeed, getMediaBucket, getPost, type SocialUser } from "../../../lib/social";
import { readJsonBody, readLimitedBody, RequestBodyTooLargeError } from "../../../lib/request";

const maxJsonBodyBytes = 64 * 1024;
const maxImageBytes = 3 * 1024 * 1024;
const maxMultipartBodyBytes = maxImageBytes + 256 * 1024;
const imageTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export async function GET(request: Request) {
  try {
    const user = await getChatGPTUser();
    const url = new URL(request.url);
    const cursor = url.searchParams.get("cursor");
    if (cursor && cursor.length > 512) return Response.json({ error: "カーソルが不正です" }, { status: 400 });
    const response = Response.json(await getFeed(user?.userId ?? null, cursor));
    response.headers.set("cache-control", user ? "private, no-store" : "public, max-age=10, stale-while-revalidate=30");
    return response;
  } catch (error) {
    console.error("feed request failed", error);
    return Response.json({ error: "共有フィードを読み込めませんでした" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) {
    return Response.json(
      { error: "投稿にはサインインが必要です", signInPath: chatGPTSignInPath("/") },
      { status: 401 },
    );
  }

  let uploadedKey: string | null = null;
  let postSaved = false;
  try {
    const payload = await readPostPayload(request);
    const title = typeof payload.title === "string" ? payload.title.trim() : "";
    const body = typeof payload.body === "string" ? payload.body.trim() : "";
    const zooName = typeof payload.zooName === "string" ? payload.zooName.trim() : "";
    const visitedAt = typeof payload.visitedAt === "string" ? payload.visitedAt.trim() : "";
    const visibility = payload.visibility === "unlisted" ? "unlisted" : "public";

    if (!title || title.length > 80) return Response.json({ error: "タイトルは1〜80文字で入力してください" }, { status: 400 });
    if (!body || body.length > 1200) return Response.json({ error: "本文は1〜1200文字で入力してください" }, { status: 400 });
    if (!zooName || zooName.length > 80) return Response.json({ error: "動物園名を入力してください" }, { status: 400 });
    if (!isValidDate(visitedAt)) return Response.json({ error: "来園日を入力してください" }, { status: 400 });

    const file = payload.file;
    const extension = file ? imageTypes.get(file.type) : undefined;
    let imageBytes: Uint8Array | null = null;
    if (file) {
      if (!extension) return Response.json({ error: "JPEG、PNG、WebPのみ対応しています" }, { status: 400 });
      if (file.size <= 0 || file.size > maxImageBytes) return Response.json({ error: "画像は3MB以下にしてください" }, { status: 400 });
      imageBytes = new Uint8Array(await file.arrayBuffer());
      if (!isImageContent(imageBytes, file.type)) return Response.json({ error: "画像ファイルの内容を確認できません" }, { status: 400 });
    }

    const database = await getDatabase();
    const socialUser: SocialUser = { userId: user.userId, email: user.email, displayName: user.displayName };
    await ensureUser(database, socialUser);
    if (!(await consumeRateLimit(database, `post:${user.userId}`, 20, 3600))) {
      return Response.json({ error: "投稿回数の上限に達しました。しばらく待ってください" }, { status: 429, headers: { "retry-after": "3600" } });
    }

    let mediaKey: string | null = null;
    if (imageBytes && extension) {
      mediaKey = `posts/${crypto.randomUUID()}.${extension}`;
      await (await getMediaBucket()).put(mediaKey, imageBytes, {
        httpMetadata: { contentType: file?.type, cacheControl: "public, max-age=31536000, immutable" },
        customMetadata: { ownerId: user.userId },
      });
      uploadedKey = mediaKey;
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const statements = [
      database.prepare("INSERT INTO posts (id, user_id, zoo_name, title, body, visited_at, visibility, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(id, user.userId, zooName, title, body, visitedAt, visibility, createdAt),
    ];
    if (mediaKey && file) {
      statements.push(database.prepare("INSERT INTO post_media (post_id, r2_key, content_type) VALUES (?, ?, ?)").bind(id, mediaKey, file.type));
    }
    await database.batch(statements);
    postSaved = true;
    return Response.json({ post: await getPost(id, user.userId) }, { status: 201 });
  } catch (error) {
    if (uploadedKey && !postSaved) {
      try {
        await (await getMediaBucket()).delete(uploadedKey);
      } catch (cleanupError) {
        console.error("orphan media cleanup failed", cleanupError);
      }
    }
    if (error instanceof RequestBodyTooLargeError) return Response.json({ error: "投稿リクエストは3.25MB以下にしてください" }, { status: 413 });
    if (error instanceof SyntaxError) return Response.json({ error: "投稿データの形式が不正です" }, { status: 400 });
    console.error("post request failed", error);
    return Response.json({ error: "投稿を処理できませんでした" }, { status: 503 });
  }
}

async function readPostPayload(request: Request) {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("multipart/form-data")) {
    const payload = await readJsonBody<{
      title?: string;
      body?: string;
      zooName?: string;
      visitedAt?: string;
      visibility?: string;
    }>(request, maxJsonBodyBytes);
    return { ...payload, file: null as File | null };
  }

  const body = await readLimitedBody(request, maxMultipartBodyBytes);
  const formData = await new Request(request.url, { method: "POST", headers: request.headers, body }).formData();
  const file = formData.get("file");
  return {
    title: textField(formData.get("title")),
    body: textField(formData.get("body")),
    zooName: textField(formData.get("zooName")),
    visitedAt: textField(formData.get("visitedAt")),
    visibility: textField(formData.get("visibility")),
    file: file instanceof File ? file : null,
  };
}

function textField(value: FormDataEntryValue | null) {
  return typeof value === "string" ? value : undefined;
}

function isImageContent(bytes: Uint8Array, contentType: string) {
  if (contentType === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (contentType === "image/png") return bytes.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10";
  return bytes.slice(0, 4).join(",") === "82,73,70,70" && bytes.slice(8, 12).join(",") === "87,69,66,80";
}

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
