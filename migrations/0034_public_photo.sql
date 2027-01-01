-- A profile link opened signed out shows a small public version. The photo is on it only when the player said so (1).
ALTER TABLE `user` ADD COLUMN `public_photo` integer;
