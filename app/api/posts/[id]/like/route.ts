import { chatGPTSignInPath, getChatGPTUser } from "../../../../chatgpt-auth";
import { consumeRateLimit, ensureUser, getDatabase } from "../../../../../lib/social";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getChatGPTUser();
  if (!user) {
    return Response.json(
      { error: "いいねにはサインインが必要です", signInPath: chatGPTSignInPath("/") },
      { status: 401 },
    );
  }

  try {
    const { id } = await params;
    const database = await getDatabase();
    await ensureUser(database, user.userId);
    const post = await database
      .prepare("SELECT like_count FROM posts WHERE id = ? AND visibility IN ('public', 'unlisted')")
      .bind(id)
      .first<{ like_count: number }>();
    if (!post) return Response.json({ error: "投稿が見つかりません" }, { status: 404 });
    if (!(await consumeRateLimit(database, `like:${user.userId}`, 120, 60))) {
      return Response.json(
        { error: "いいね操作が多すぎます。しばらく待ってください" },
        { status: 429, headers: { "retry-after": "60" } },
      );
    }

    const inserted = await database
      .prepare("INSERT OR IGNORE INTO likes (post_id, user_id) VALUES (?, ?)")
      .bind(id, user.userId)
      .run();
    if (inserted.meta.changes > 0) {
      await database.prepare("UPDATE posts SET like_count = like_count + 1 WHERE id = ?").bind(id).run();
      const updated = await database
        .prepare("SELECT like_count FROM posts WHERE id = ?")
        .bind(id)
        .first<{ like_count: number }>();
      return Response.json({ liked: true, likeCount: Number(updated?.like_count ?? post.like_count) });
    }

    const deleted = await database
      .prepare("DELETE FROM likes WHERE post_id = ? AND user_id = ?")
      .bind(id, user.userId)
      .run();
    if (deleted.meta.changes > 0) {
      await database
        .prepare("UPDATE posts SET like_count = MAX(0, like_count - 1) WHERE id = ?")
        .bind(id)
        .run();
    }
    const updated = await database
      .prepare("SELECT like_count FROM posts WHERE id = ?")
      .bind(id)
      .first<{ like_count: number }>();
    return Response.json({ liked: false, likeCount: Number(updated?.like_count ?? post.like_count) });
  } catch (error) {
    console.error("like request failed", error);
    return Response.json({ error: "いいねを更新できませんでした" }, { status: 503 });
  }
}
