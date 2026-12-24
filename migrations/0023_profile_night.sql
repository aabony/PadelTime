-- A sign-up night: not a game, a link that asks people to sign up or check their profile.
ALTER TABLE `game_sessions` ADD COLUMN `profile_night` integer NOT NULL DEFAULT 0;
