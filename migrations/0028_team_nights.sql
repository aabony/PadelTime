-- Team nights: finals for teams, partner requests, the sub, and a team that keeps its points when a player is replaced.
ALTER TABLE `game_sessions` ADD COLUMN `team_finals` integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `session_players` ADD COLUMN `asked_id` text;
--> statement-breakpoint
ALTER TABLE `session_players` ADD COLUMN `partner_news` text;
--> statement-breakpoint
ALTER TABLE `session_players` ADD COLUMN `partner_code` text;
--> statement-breakpoint
ALTER TABLE `session_players` ADD COLUMN `match_me` integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `session_players` ADD COLUMN `solo_ok` integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `session_players` ADD COLUMN `sub` integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `session_players` ADD COLUMN `team_key` text;
--> statement-breakpoint
ALTER TABLE `matches` ADD COLUMN `team_a` text;
--> statement-breakpoint
ALTER TABLE `matches` ADD COLUMN `team_b` text;
--> statement-breakpoint
ALTER TABLE `matches` ADD COLUMN `fill_in` text;
