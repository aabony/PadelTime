-- The optional questions on the profile, and which questions the player has already been shown.
ALTER TABLE `user` ADD COLUMN `plays_tennis` integer;
--> statement-breakpoint
ALTER TABLE `user` ADD COLUMN `ntrp` real;
--> statement-breakpoint
ALTER TABLE `user` ADD COLUMN `instagram` text;
--> statement-breakpoint
ALTER TABLE `user` ADD COLUMN `heard_from` text;
--> statement-breakpoint
ALTER TABLE `user` ADD COLUMN `profile_asked` text;
