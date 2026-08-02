export type SocialUser = {
  userId: string;
  email: string;
  displayName: string;
};

export type FeedPost = {
  id: string;
  zooName: string;
  title: string;
  body: string;
  visitedAt: string;
  createdAt: string;
  authorName: string;
  likeCount: number;
  commentCount: number;
  likedByViewer: boolean;
  isOwner: boolean;
  mediaUrl: string | null;
  shareUrl: string;
};

type SocialBindings = {
  DB?: D1Database;
  MEDIA?: R2Bucket;
  MODERATOR_USER_IDS?: string;
};

type FeedRow = {
  id: string;
  user_id: string;
  zoo_name: string;
  title: string;
  body: string;
  visited_at: string;
  created_at: string;
  author_name: string;
  like_count: number;
  comment_count: number;
  liked_by_viewer: number;
  media_key: string | null;
};

async function bindings() {
  const workerModule = await import("cloudflare:workers") as unknown as { env: SocialBindings };
  return workerModule.env;
}

export async function getDatabase() {
  const database = (await bindings()).DB;
  if (!database) throw new Error("Cloudflare D1 binding DB is unavailable");
  return database;
}

export async function getMediaBucket() {
  const media = (await bindings()).MEDIA;
  if (!media) throw new Error("Cloudflare R2 binding MEDIA is unavailable");
  return media;
}

export async function ensureUser(database: D1Database, user: SocialUser) {
  await database
    .prepare(
      "INSERT INTO users (id, email, display_name) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET email = excluded.email, display_name = excluded.display_name",
    )
    .bind(user.userId, user.email, user.displayName)
    .run();
}

export async function consumeRateLimit(
  database: D1Database,
  scope: string,
  limit: number,
  windowSeconds: number,
) {
  const windowStart = Math.floor(Date.now() / 1000 / windowSeconds) * windowSeconds;
  const result = await database
    .prepare(
      `INSERT INTO rate_limits (scope, window_start, request_count) VALUES (?, ?, 1)
       ON CONFLICT(scope) DO UPDATE SET
         window_start = excluded.window_start,
         request_count = CASE WHEN rate_limits.window_start = excluded.window_start
           THEN rate_limits.request_count + 1 ELSE 1 END
       RETURNING request_count`,
    )
    .bind(scope, windowStart)
    .first<{ request_count: number }>();
  return Number(result?.request_count ?? limit + 1) <= limit;
}

export async function isModerator(userId: string) {
  const configured = (await bindings()).MODERATOR_USER_IDS ?? "";
  return configured.split(",").map((value) => value.trim()).filter(Boolean).includes(userId);
}

export async function getFeed(userId: string | null, cursor: string | null) {
  const database = await getDatabase();
  const limit = 12;
  const decodedCursor = cursor ? decodeCursor(cursor) : null;
  const conditions = ["p.visibility = 'public'"];
  const values: (string | number | null)[] = [];

  if (decodedCursor) {
    conditions.push("(p.created_at < ? OR (p.created_at = ? AND p.id < ?))");
    values.push(decodedCursor.createdAt, decodedCursor.createdAt, decodedCursor.id);
  }

  const viewerJoin = userId ? "LEFT JOIN likes l ON l.post_id = p.id AND l.user_id = ?" : "LEFT JOIN likes l ON 1 = 0";
  const viewerValues = userId ? [userId] : [];
  const result = await database
    .prepare(
      `SELECT p.id, p.user_id, p.zoo_name, p.title, p.body, p.visited_at, p.created_at,
        u.display_name AS author_name, p.like_count, p.comment_count,
        CASE WHEN l.post_id IS NULL THEN 0 ELSE 1 END AS liked_by_viewer,
        pm.r2_key AS media_key
       FROM posts p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN post_media pm ON pm.post_id = p.id
       ${viewerJoin}
       WHERE ${conditions.join(" AND ")}
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT ?`,
    )
    .bind(...viewerValues, ...values, limit + 1)
    .all<FeedRow>();

  const rows = result.results ?? [];
  const page = rows.slice(0, limit);
  const last = page.at(-1);

  return {
    posts: page.map((row) => toFeedPost(row, userId)),
    nextCursor: rows.length > limit && last ? encodeCursor({ createdAt: last.created_at, id: last.id }) : null,
  };
}

export async function getPost(id: string, userId: string | null) {
  const database = await getDatabase();
  const viewerJoin = userId ? "LEFT JOIN likes l ON l.post_id = p.id AND l.user_id = ?" : "LEFT JOIN likes l ON 1 = 0";
  const values = userId ? [userId, id] : [id];
  const row = await database
    .prepare(
      `SELECT p.id, p.user_id, p.zoo_name, p.title, p.body, p.visited_at, p.created_at,
        u.display_name AS author_name, p.like_count, p.comment_count,
        CASE WHEN l.post_id IS NULL THEN 0 ELSE 1 END AS liked_by_viewer,
        pm.r2_key AS media_key
       FROM posts p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN post_media pm ON pm.post_id = p.id
       ${viewerJoin}
       WHERE p.id = ? AND p.visibility IN ('public', 'unlisted')
       LIMIT 1`,
    )
    .bind(...values)
    .first<FeedRow>();

  return row ? toFeedPost(row, userId) : null;
}

export function mediaUrl(key: string | null) {
  if (!key) return null;
  return `/api/media/${key.split("/").map(encodeURIComponent).join("/")}`;
}

function toFeedPost(row: FeedRow, userId: string | null): FeedPost {
  return {
    id: row.id,
    zooName: row.zoo_name,
    title: row.title,
    body: row.body,
    visitedAt: row.visited_at,
    createdAt: row.created_at,
    authorName: row.author_name,
    likeCount: Number(row.like_count ?? 0),
    commentCount: Number(row.comment_count ?? 0),
    likedByViewer: Number(row.liked_by_viewer ?? 0) === 1,
    isOwner: row.user_id === userId,
    mediaUrl: mediaUrl(row.media_key),
    shareUrl: `/share/${encodeURIComponent(row.id)}`,
  };
}

function encodeCursor(value: { createdAt: string; id: string }) {
  return btoa(JSON.stringify(value));
}

function decodeCursor(value: string) {
  try {
    const parsed = JSON.parse(atob(value)) as { createdAt?: unknown; id?: unknown };
    if (typeof parsed.createdAt !== "string" || typeof parsed.id !== "string") return null;
    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch {
    return null;
  }
}
