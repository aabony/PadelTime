-- Photos players add to a night once it's over. The pictures themselves are in
-- the R2 bucket (binding PHOTOS), two per row: src/shared/nightPhotos.ts. An
-- account that goes leaves the night's photos behind, without its name on them.
CREATE TABLE IF NOT EXISTS session_photos (id text PRIMARY KEY NOT NULL, session_id text NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE, user_id text REFERENCES user(id) ON DELETE SET NULL, created_at integer NOT NULL);
CREATE INDEX IF NOT EXISTS ix_session_photos ON session_photos (session_id, created_at);
