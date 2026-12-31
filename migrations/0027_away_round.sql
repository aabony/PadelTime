-- Sitting one out: the round a player is taking off (a break). They're back in for the round after.
ALTER TABLE `session_players` ADD COLUMN `away_round` integer;
