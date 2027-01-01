-- Nights where the organizer approves each player first, and the requests to join them.
ALTER TABLE `game_sessions` ADD COLUMN `approval` integer NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `join_requests` (`id` text PRIMARY KEY NOT NULL, `session_id` text NOT NULL REFERENCES `game_sessions`(`id`) ON DELETE CASCADE, `user_id` text NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE, `status` text NOT NULL DEFAULT 'pending', `gender` text, `level` integer, `partner_code` text, `created_at` integer NOT NULL, `decided_at` integer, `decided_by` text);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `uq_join_request` ON `join_requests` (`session_id`, `user_id`);
--> statement-breakpoint
-- Nights where players also confirm that our WhatsApp messages reach them.
ALTER TABLE `game_sessions` ADD COLUMN `whatsapp_check` integer NOT NULL DEFAULT 0;
--> statement-breakpoint
-- The number where they tapped the link we sent on WhatsApp, so we know messages arrive.
ALTER TABLE `user` ADD COLUMN `whatsapp_ok_for` text;
