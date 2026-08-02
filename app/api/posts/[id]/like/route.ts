import { chatGPTSignInPath, getChatGPTUser } from "../../../../chatgpt-auth";
import { ensureUser, getDatabase, type SocialUser } from "../../../../../lib/social";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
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
    const socialUser: SocialUser = { userId: user.userId, email: user.email, displayName: user.displayName };
    await ensureUser(database, socialUser);
    const post = await database.prepare("SELECT like_count FROM posts WHERE id = ? AND visibility IN ('public', 'unlisted')").bind(id).first<{ like_count: number }>();
    if (!post) return Response.json({ error: "投稿が見つかりません" }, { status: 404 });

    const existing = await database.prepare("SELECT 1 AS liked FROM likes WHERE post_id = ? AND user_id = ?").bind(id, user.userId).first();
    if (existing) {
      await database.batch([
        database.prepare("DELETE FROM likes WHERE post_id = ? AND user_id = ?").bind(id, user.userId),
        database.prepare("UPDATE posts SET like_count = MAX(0, like_count - 1) WHERE id = ?").bind(id),
      ]);
      return Response.json({ liked: false, likeCount: Math.max(0, Number(post.like_count) - 1) });
    }

    await database.batch([
      database.prepare("INSERT OR IGNORE INTO likes (post_id, user_id) VALUES (?, ?)").bind(id, user.userId),
      database.prepare("UPDATE posts SET like_count = like_count + 1 WHERE id = ?").bind(id),
    ]);
    return Response.json({ liked: true, likeCount: Number(post.like_count) + 1 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "予期しないエラーが発生しました" }, { status: 503 });
  }
}
