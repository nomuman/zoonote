import { getChatGPTUser } from "../../../chatgpt-auth";
import { getDatabase, isModerator } from "../../../../lib/social";

export async function GET() {
  const user = await getChatGPTUser();
  if (!user) return Response.json({ error: "サインインが必要です" }, { status: 401 });
  if (!(await isModerator(user.userId))) return Response.json({ error: "管理者権限が必要です" }, { status: 403 });

  try {
    const database = await getDatabase();
    const reports = await database.prepare(
      `SELECT r.id, r.post_id, r.reason, r.status, r.created_at, r.updated_at,
        p.title, p.body, p.zoo_name, u.display_name AS reporter_name
       FROM reports r
       JOIN posts p ON p.id = r.post_id
       JOIN users u ON u.id = r.reporter_user_id
       WHERE r.status = 'open'
       ORDER BY r.created_at ASC
       LIMIT 100`,
    ).all();
    return Response.json({ reports: reports.results ?? [] }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    console.error("moderation report list failed", error);
    return Response.json({ error: "通報一覧を読み込めませんでした" }, { status: 503 });
  }
}
