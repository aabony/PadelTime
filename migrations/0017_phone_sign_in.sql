-- Phone sign-in: a code texted to the number on the profile signs the player
-- in (Better Auth phone number plugin, codes sent by Twilio Verify). The phone
-- column already exists (0010); this records that the number was confirmed by
-- a code.
ALTER TABLE `user` ADD COLUMN `phone_verified` integer NOT NULL DEFAULT 0;

-- Phone sign-in looks a player up by the exact stored number, so US numbers
-- saved before the form normalized them get their +1.
UPDATE `user` SET `phone` = '+1' || `phone` WHERE `phone` GLOB '[2-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]';
UPDATE `user` SET `phone` = '+' || `phone` WHERE `phone` GLOB '1[2-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]';
