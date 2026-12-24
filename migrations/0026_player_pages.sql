-- Each player's own page has a link that can't be guessed: /p/<first name>-<page_code>.
ALTER TABLE `user` ADD COLUMN `page_code` text;
UPDATE `user` SET `page_code` = lower(hex(randomblob(6))) WHERE `page_code` IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS `uq_user_page_code` ON `user` (`page_code`);
