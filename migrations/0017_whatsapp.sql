-- WhatsApp reminders and notifications: one row per message the app sends,
-- updated by Meta's status webhooks (sent → delivered → read, or failed).
CREATE TABLE IF NOT EXISTS `wa_messages` (
  `id` text PRIMARY KEY NOT NULL,
  `session_id` text,
  `player_id` text,
  `user_id` text,
  `kind` text NOT NULL,
  `phone` text NOT NULL,
  `status` text NOT NULL DEFAULT 'queued',
  `wa_id` text,
  `error` text,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
CREATE INDEX IF NOT EXISTS `ix_wa_session` ON `wa_messages` (`session_id`, `kind`);
CREATE INDEX IF NOT EXISTS `ix_wa_wa_id` ON `wa_messages` (`wa_id`);
