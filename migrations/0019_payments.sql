-- Paying for a night: its prices, one payment per player, and where each organizer is paid.
-- Amounts are whole cents. No foreign keys on payments: a record of money outlives the roster entry.
ALTER TABLE `game_sessions` ADD COLUMN `price_cents` integer;
ALTER TABLE `game_sessions` ADD COLUMN `price_women_cents` integer;
ALTER TABLE `game_sessions` ADD COLUMN `price_newbie_cents` integer;
CREATE TABLE IF NOT EXISTS `payments` (
  `id` text PRIMARY KEY NOT NULL,
  `session_id` text NOT NULL,
  `player_id` text NOT NULL,
  `user_id` text,
  `name` text NOT NULL,
  `code` text NOT NULL,
  `status` text NOT NULL DEFAULT 'unpaid',
  `custom_cents` integer,
  `paid_cents` integer,
  `method` text,
  `sent_at` integer,
  `confirmed_at` integer,
  `confirmed_by` text,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS `uq_payment_player` ON `payments` (`session_id`, `player_id`);
CREATE UNIQUE INDEX IF NOT EXISTS `uq_payment_code` ON `payments` (`code`);
CREATE TABLE IF NOT EXISTS `payout_details` (
  `user_id` text PRIMARY KEY NOT NULL,
  `venmo` text,
  `cashapp` text,
  `zelle` text,
  `zelle_name` text,
  `updated_at` integer NOT NULL
);
