-- Profile photos: one small square JPEG per account, shrunk on the phone before
-- it's uploaded (src/shared/photo.ts), so they fit comfortably in D1. The id is
-- in the photo's address and changes with every upload; `user.image` holds that
-- address. Deleted with the account.
CREATE TABLE IF NOT EXISTS user_photos (id text PRIMARY KEY NOT NULL, user_id text NOT NULL UNIQUE REFERENCES user(id) ON DELETE CASCADE, data blob NOT NULL, created_at integer NOT NULL);
