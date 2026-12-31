-- How often a visitor asked whether a number or email has an account (scrambled address, kept a day).
CREATE TABLE IF NOT EXISTS sign_in_checks (id text PRIMARY KEY NOT NULL, since integer NOT NULL, checks integer NOT NULL);
