-- What other signed-in players see on someone's profile. Null: never touched, so it shows; only 0 hides it.
ALTER TABLE `user` ADD COLUMN `show_birthday` integer;
ALTER TABLE `user` ADD COLUMN `show_instagram` integer;
-- Accounts made since 0026 that never opened their own page get their link too, so their name can lead somewhere.
UPDATE `user` SET `page_code` = lower(hex(randomblob(6))) WHERE `page_code` IS NULL;
