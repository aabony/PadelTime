-- Reminders an organizer sends or schedules for a night, and which automatic ones they switched off.
CREATE TABLE IF NOT EXISTS `night_reminders` (`id` text PRIMARY KEY NOT NULL, `session_id` text NOT NULL REFERENCES `game_sessions`(`id`) ON DELETE CASCADE, `kind` text NOT NULL, `send_at` integer NOT NULL, `status` text NOT NULL DEFAULT 'planned', `sent` integer NOT NULL DEFAULT 0, `failed` integer NOT NULL DEFAULT 0, `created_by` text, `created_at` integer NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `ix_night_reminders_due` ON `night_reminders` (`status`, `send_at`);
--> statement-breakpoint
ALTER TABLE `game_sessions` ADD COLUMN `reminders_off` text;
