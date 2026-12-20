import { chatGPTSignInPath, getChatGPTUser } from "../../../chatgpt-auth";
import { getDatabase, getMediaBucket } from "../../../../lib/social";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getChatGPTUser();
  if (!user) {
    return Response.json(
      { error: "投稿の削除にはサインインが必要です", signInPath: chatGPTSignInPath("/") },
      { status: 401 },
    );
  }

  try {
    const { id } = await params;
    const database = await getDatabase();
    const post = await database
      .prepare(
        "SELECT p.user_id, pm.r2_key FROM posts p LEFT JOIN post_media pm ON pm.post_id = p.id WHERE p.id = ?",
      )
      .bind(id)
      .first<{ user_id: string; r2_key: string | null }>();
    if (!post) return Response.json({ error: "投稿が見つかりません" }, { status: 404 });
    if (post.user_id !== user.userId)
      return Response.json({ error: "自分の投稿だけ削除できます" }, { status: 403 });

    if (post.r2_key) {
      await database
        .prepare("UPDATE posts SET visibility = 'deleting' WHERE id = ? AND user_id = ?")
        .bind(id, user.userId)
        .run();
      await (await getMediaBucket()).delete(post.r2_key);
    }
    await database.batch([
      database.prepare("DELETE FROM likes WHERE post_id = ?").bind(id),
      database.prepare("DELETE FROM reports WHERE post_id = ?").bind(id),
      database.prepare("DELETE FROM post_media WHERE post_id = ?").bind(id),
      database.prepare("DELETE FROM posts WHERE id = ? AND user_id = ?").bind(id, user.userId),
    ]);
    return Response.json({ deleted: true });
  } catch (error) {
    console.error("post deletion failed", error);
    return Response.json({ error: "削除を完了できませんでした。もう一度削除してください" }, { status: 503 });
  }
}
