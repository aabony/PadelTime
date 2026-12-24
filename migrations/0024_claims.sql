-- Claiming a profile from a sign-up night's link: requests for the organizer to approve,
-- wrong numbers tried per player and day, and the night's own share card (a PNG).
CREATE TABLE IF NOT EXISTS claim_requests (id text PRIMARY KEY NOT NULL, user_id text NOT NULL REFERENCES user(id) ON DELETE CASCADE, name text NOT NULL, phone text NOT NULL, status text NOT NULL DEFAULT 'open', created_at integer NOT NULL, decided_at integer);
CREATE INDEX IF NOT EXISTS ix_claim_status ON claim_requests (status, user_id);
CREATE TABLE IF NOT EXISTS claim_misses (user_id text NOT NULL, day text NOT NULL, misses integer NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day));
CREATE TABLE IF NOT EXISTS share_cards (session_id text PRIMARY KEY NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE, data blob NOT NULL, hash text NOT NULL, updated_at integer NOT NULL);
