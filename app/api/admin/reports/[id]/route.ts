import { getChatGPTUser } from "../../../../chatgpt-auth";
import { getDatabase, isModerator } from "../../../../../lib/social";
import { readJsonBody, RequestBodyTooLargeError } from "../../../../../lib/request";

const statuses = new Set(["resolved", "dismissed", "removed"]);

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getChatGPTUser();
  if (!user) return Response.json({ error: "サインインが必要です" }, { status: 401 });
  if (!(await isModerator(user.userId)))
    return Response.json({ error: "管理者権限が必要です" }, { status: 403 });

  try {
    const { id } = await params;
    const payload = await readJsonBody<{ status?: string }>(request, 4096);
    if (typeof payload.status !== "string" || !statuses.has(payload.status))
      return Response.json({ error: "処理状態が不正です" }, { status: 400 });
    const database = await getDatabase();
    const updatedAt = new Date().toISOString();
    if (payload.status === "removed") {
      const [postResult, reportResult] = await database.batch([
        database
          .prepare(
            "UPDATE posts SET visibility = 'removed' WHERE visibility IN ('unlisted', 'public') AND id = (SELECT post_id FROM reports WHERE id = ? AND status = 'open')",
          )
          .bind(id),
        database
          .prepare("UPDATE reports SET status = 'resolved', updated_at = ? WHERE id = ? AND status = 'open'")
          .bind(updatedAt, id),
      ]);
      if (postResult.meta.changes === 0 || reportResult.meta.changes === 0)
        return Response.json({ error: "通報が見つからないか、処理済みです" }, { status: 404 });
    } else {
      const result = await database
        .prepare("UPDATE reports SET status = ?, updated_at = ? WHERE id = ? AND status = 'open'")
        .bind(payload.status, updatedAt, id)
        .run();
      if (result.meta.changes === 0)
        return Response.json({ error: "通報が見つからないか、処理済みです" }, { status: 404 });
    }
    return Response.json({ updated: true });
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError || error instanceof SyntaxError)
      return Response.json({ error: "処理データの形式が不正です" }, { status: 400 });
    console.error("moderation report update failed", error);
    return Response.json({ error: "通報を処理できませんでした" }, { status: 503 });
  }
}
