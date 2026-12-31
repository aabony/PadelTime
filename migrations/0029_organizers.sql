-- Organizers create and run their own nights; an admin upgrades a player to one. Admins (is_admin) are organizers too.
ALTER TABLE `user` ADD COLUMN `is_organizer` integer NOT NULL DEFAULT 0;
