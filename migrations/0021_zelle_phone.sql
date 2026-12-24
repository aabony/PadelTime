-- Zelle by email and by phone, each with its own field. `zelle` keeps the email.
ALTER TABLE `payout_details` ADD COLUMN `zelle_phone` text;
