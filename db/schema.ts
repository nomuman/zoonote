import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  displayName: text("display_name").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const posts = sqliteTable(
  "posts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id),
    zooName: text("zoo_name").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    visitedAt: text("visited_at").notNull(),
    visibility: text("visibility").notNull().default("public"),
    likeCount: integer("like_count").notNull().default(0),
    commentCount: integer("comment_count").notNull().default(0),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => ({
    publicFeedIndex: index("idx_posts_public_feed").on(table.visibility, table.createdAt, table.id),
  }),
);

export const postMedia = sqliteTable(
  "post_media",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    postId: text("post_id").notNull().references(() => posts.id),
    r2Key: text("r2_key").notNull(),
    contentType: text("content_type").notNull(),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => ({
    postIndex: index("idx_post_media_post_id").on(table.postId),
  }),
);

export const likes = sqliteTable(
  "likes",
  {
    postId: text("post_id").notNull().references(() => posts.id),
    userId: text("user_id").notNull().references(() => users.id),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => ({
    postUserUnique: unique("likes_post_user_unique").on(table.postId, table.userId),
  }),
);

export const rateLimits = sqliteTable("rate_limits", {
  scope: text("scope").primaryKey(),
  windowStart: integer("window_start").notNull(),
  requestCount: integer("request_count").notNull().default(0),
});

export const reports = sqliteTable(
  "reports",
  {
    id: text("id").primaryKey(),
    postId: text("post_id").notNull().references(() => posts.id),
    reporterUserId: text("reporter_user_id").notNull().references(() => users.id),
    reason: text("reason").notNull(),
    status: text("status").notNull().default("open"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => ({
    postReporterUnique: unique("reports_post_reporter_unique").on(table.postId, table.reporterUserId),
    statusIndex: index("idx_reports_status_created_at").on(table.status, table.createdAt),
  }),
);
