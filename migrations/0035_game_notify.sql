-- "Notify me about new games" by WhatsApp or email, next to SMS (game_texts): null = never answered, and when they last said yes or no.
ALTER TABLE `user` ADD COLUMN `game_whatsapp` integer;
--> statement-breakpoint
ALTER TABLE `user` ADD COLUMN `game_whatsapp_at` integer;
--> statement-breakpoint
ALTER TABLE `user` ADD COLUMN `game_email` integer;
--> statement-breakpoint
ALTER TABLE `user` ADD COLUMN `game_email_at` integer;
--> statement-breakpoint
-- Double opt-in for the emails: the address they confirmed, when, and when the last link went out.
ALTER TABLE `user` ADD COLUMN `game_email_for` text;
--> statement-breakpoint
ALTER TABLE `user` ADD COLUMN `game_email_confirmed_at` integer;
--> statement-breakpoint
ALTER TABLE `user` ADD COLUMN `game_email_sent_at` integer;
