-- A claim request now comes from someone who has confirmed a number or email and signed in with it.
ALTER TABLE `claim_requests` ADD COLUMN `requester_id` text;
