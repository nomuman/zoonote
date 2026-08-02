import { chatGPTSignInPath, getChatGPTUser } from "../../chatgpt-auth";
import { ensureUser, consumeRateLimit, getFeed, getPost, getDatabase, type SocialUser } from "../../../lib/social";
import { readJsonBody, RequestBodyTooLargeError } from "../../../lib/request";

const maxPostBodyBytes = 64 * 1024;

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

  try {
    const payload = await readJsonBody<{
      title?: string;
      body?: string;
      zooName?: string;
      visitedAt?: string;
      visibility?: string;
      mediaKey?: string | null;
    }>(request, maxPostBodyBytes);
    const title = typeof payload.title === "string" ? payload.title.trim() : "";
    const body = typeof payload.body === "string" ? payload.body.trim() : "";
    const zooName = typeof payload.zooName === "string" ? payload.zooName.trim() : "";
    const visitedAt = typeof payload.visitedAt === "string" ? payload.visitedAt.trim() : "";
    const visibility = payload.visibility === "unlisted" ? "unlisted" : "public";
    const mediaKey = typeof payload.mediaKey === "string" ? payload.mediaKey : null;

    if (!title || title.length > 80) return Response.json({ error: "タイトルは1〜80文字で入力してください" }, { status: 400 });
    if (!body || body.length > 1200) return Response.json({ error: "本文は1〜1200文字で入力してください" }, { status: 400 });
    if (!zooName || zooName.length > 80) return Response.json({ error: "動物園名を入力してください" }, { status: 400 });
    if (!isValidDate(visitedAt)) return Response.json({ error: "来園日を入力してください" }, { status: 400 });
    if (mediaKey && !/^posts\/[a-f0-9-]+\.(jpg|jpeg|png|webp)$/.test(mediaKey)) {
      return Response.json({ error: "画像キーが不正です" }, { status: 400 });
    }

    const database = await getDatabase();
    const socialUser: SocialUser = { userId: user.userId, email: user.email, displayName: user.displayName };
    await ensureUser(database, socialUser);
    if (!(await consumeRateLimit(database, `post:${user.userId}`, 20, 3600))) {
      return Response.json({ error: "投稿回数の上限に達しました。しばらく待ってください" }, { status: 429, headers: { "retry-after": "3600" } });
    }

    if (mediaKey) {
      const media = await databaseMediaOwner(mediaKey, user.userId);
      if (!media) return Response.json({ error: "画像の所有権を確認できません" }, { status: 400 });
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const statements = [
      database.prepare("INSERT INTO posts (id, user_id, zoo_name, title, body, visited_at, visibility, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(id, user.userId, zooName, title, body, visitedAt, visibility, createdAt),
    ];
    if (mediaKey) {
      statements.push(database.prepare("INSERT INTO post_media (post_id, r2_key, content_type) VALUES (?, ?, ?)").bind(id, mediaKey, contentTypeForKey(mediaKey)));
    }
    await database.batch(statements);
    return Response.json({ post: await getPost(id, user.userId) }, { status: 201 });
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) return Response.json({ error: error.message }, { status: 413 });
    if (error instanceof SyntaxError) return Response.json({ error: "投稿データの形式が不正です" }, { status: 400 });
    console.error("post request failed", error);
    return Response.json({ error: "投稿を処理できませんでした" }, { status: 503 });
  }
}

async function databaseMediaOwner(key: string, userId: string) {
  const { getMediaBucket } = await import("../../../lib/social");
  const object = await (await getMediaBucket()).head(key);
  return object?.customMetadata?.ownerId === userId;
}

function contentTypeForKey(key: string) {
  if (key.endsWith(".png")) return "image/png";
  if (key.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
