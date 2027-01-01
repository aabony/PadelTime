-- "Text me about new games": null = never asked, and when they last said yes or no (the record of consent).
ALTER TABLE `user` ADD COLUMN `game_texts` integer;
--> statement-breakpoint
ALTER TABLE `user` ADD COLUMN `game_texts_at` integer;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `text_messages` (`id` text PRIMARY KEY NOT NULL, `session_id` text NOT NULL, `user_id` text NOT NULL, `phone` text NOT NULL, `status` text NOT NULL DEFAULT 'queued', `sid` text, `error` text, `created_at` integer NOT NULL, `updated_at` integer NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `ix_text_session` ON `text_messages` (`session_id`);
