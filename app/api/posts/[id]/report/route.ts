import { chatGPTSignInPath, getChatGPTUser } from "../../../../chatgpt-auth";
import { consumeRateLimit, ensureUser, getDatabase, type SocialUser } from "../../../../../lib/social";
import { readJsonBody, RequestBodyTooLargeError } from "../../../../../lib/request";

const reasons = new Set(["spam", "inappropriate", "privacy"]);

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getChatGPTUser();
  if (!user) {
    return Response.json(
      { error: "通報にはサインインが必要です", signInPath: chatGPTSignInPath("/") },
      { status: 401 },
    );
  }

  try {
    const { id } = await params;
    const payload = await readJsonBody<{ reason?: string }>(request, 4096);
    const reason = typeof payload.reason === "string" && reasons.has(payload.reason) ? payload.reason : "inappropriate";
    const database = await getDatabase();
    const socialUser: SocialUser = { userId: user.userId, email: user.email, displayName: user.displayName };
    await ensureUser(database, socialUser);
    if (!(await consumeRateLimit(database, `report:${user.userId}`, 10, 86400))) {
      return Response.json({ error: "通報回数の上限に達しました。しばらく待ってください" }, { status: 429, headers: { "retry-after": "86400" } });
    }
    const post = await database.prepare("SELECT id FROM posts WHERE id = ? AND visibility IN ('public', 'unlisted')").bind(id).first();
    if (!post) return Response.json({ error: "投稿が見つかりません" }, { status: 404 });
    const result = await database.prepare("INSERT OR IGNORE INTO reports (id, post_id, reporter_user_id, reason) VALUES (?, ?, ?, ?)").bind(crypto.randomUUID(), id, user.userId, reason).run();
    return Response.json({ reported: result.meta.changes > 0 });
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError || error instanceof SyntaxError) return Response.json({ error: "通報データの形式が不正です" }, { status: 400 });
    console.error("post report failed", error);
    return Response.json({ error: "通報を受け付けられませんでした" }, { status: 503 });
  }
}
