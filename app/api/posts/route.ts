import { chatGPTSignInPath, getChatGPTUser } from "../../chatgpt-auth";
import { ensureUser, getFeed, getPost, getDatabase, type SocialUser } from "../../../lib/social";

export async function GET(request: Request) {
  try {
    const user = await getChatGPTUser();
    const url = new URL(request.url);
    return Response.json(await getFeed(user?.userId ?? null, url.searchParams.get("cursor")));
  } catch (error) {
    return Response.json({ error: errorMessage(error) }, { status: 503 });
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
    const payload = (await request.json()) as {
      title?: string;
      body?: string;
      zooName?: string;
      visitedAt?: string;
      visibility?: string;
      mediaKey?: string | null;
    };
    const title = payload.title?.trim() ?? "";
    const body = payload.body?.trim() ?? "";
    const zooName = payload.zooName?.trim() ?? "";
    const visitedAt = payload.visitedAt?.trim() ?? "";
    const visibility = payload.visibility === "unlisted" ? "unlisted" : "public";

    if (!title || title.length > 80) return Response.json({ error: "タイトルは1〜80文字で入力してください" }, { status: 400 });
    if (!body || body.length > 1200) return Response.json({ error: "本文は1〜1200文字で入力してください" }, { status: 400 });
    if (!zooName || zooName.length > 80) return Response.json({ error: "動物園名を入力してください" }, { status: 400 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(visitedAt)) return Response.json({ error: "来園日を入力してください" }, { status: 400 });
    if (payload.mediaKey && !/^posts\/[a-f0-9-]+\.(jpg|jpeg|png|webp)$/.test(payload.mediaKey)) {
      return Response.json({ error: "画像キーが不正です" }, { status: 400 });
    }

    const database = await getDatabase();
    const socialUser: SocialUser = { userId: user.userId, email: user.email, displayName: user.displayName };
    await ensureUser(database, socialUser);

    if (payload.mediaKey) {
      const media = await databaseMediaOwner(payload.mediaKey, user.userId);
      if (!media) return Response.json({ error: "画像の所有権を確認できません" }, { status: 400 });
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const statements = [
      database.prepare("INSERT INTO posts (id, user_id, zoo_name, title, body, visited_at, visibility, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(id, user.userId, zooName, title, body, visitedAt, visibility, createdAt),
    ];
    if (payload.mediaKey) {
      statements.push(database.prepare("INSERT INTO post_media (post_id, r2_key, content_type) VALUES (?, ?, ?)").bind(id, payload.mediaKey, contentTypeForKey(payload.mediaKey)));
    }
    await database.batch(statements);
    return Response.json({ post: await getPost(id, user.userId) }, { status: 201 });
  } catch (error) {
    return Response.json({ error: errorMessage(error) }, { status: 503 });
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

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "予期しないエラーが発生しました";
}
