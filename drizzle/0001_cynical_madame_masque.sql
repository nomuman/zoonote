CREATE INDEX `idx_post_media_post_id` ON `post_media` (`post_id`);--> statement-breakpoint
CREATE INDEX `idx_posts_public_feed` ON `posts` (`visibility`,`created_at`,`id`);