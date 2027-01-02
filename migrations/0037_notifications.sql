-- What each player lets the app send them and how (src/shared/notify.ts): only what they changed, as JSON.
ALTER TABLE `user` ADD COLUMN `notify` text;
--> statement-breakpoint
-- When they last said yes or no to texts about their spot or payments.
ALTER TABLE `user` ADD COLUMN `notify_sms_at` integer;
--> statement-breakpoint
-- The automatic payment reminder: this many days before the game, 0 = not sent.
ALTER TABLE `game_sessions` ADD COLUMN `payment_remind_days` integer NOT NULL DEFAULT 2;
