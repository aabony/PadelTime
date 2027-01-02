import type { Env } from "../env";

// Production D1 can't be migrated from this environment (the deploy token has
// no D1 permission), so additive migrations are also applied lazily here, on
// the first API requests of each isolate. Idempotent and cheap: one round trip
// reads the columns of the tables; nothing else happens once they're all
// there. Records the migration so wrangler's bookkeeping stays in sync.
//
// IMPORTANT: no promise is shared between requests. On Workers a request is
// cancelled when its client disconnects (a reload, a closed tab), and a promise
// created in that request then never settles — anything else awaiting it hangs
// until its own client gives up. Sharing the in-flight check did exactly that:
// one cancelled first request left every later request on the isolate spinning.
// So each request runs its own check until one of them has seen the schema
// complete; only that boolean is shared.
let upToDate = false;

const TABLES = ["session_players", "game_sessions", "user", "rounds", "matches"] as const;

interface Column {
  migration: string;
  table: (typeof TABLES)[number] | "payout_details";
  column: string;
  type: string;
  /** Data fixes that go with the column, run once right after it is added (same as in the migration file). */
  after?: string[];
}

/**
 * Phone sign-in looks a player up by the exact stored number, so numbers saved
 * before every form normalized them ("5129923681", "15129923681") get their +1.
 */
export const NORMALIZE_US_PHONES = [
  "UPDATE user SET phone = '+1' || phone WHERE phone GLOB '[2-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'",
  "UPDATE user SET phone = '+' || phone WHERE phone GLOB '1[2-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'",
];

/** Every player's own page gets its link (same statements as 0026_player_pages.sql). */
export const PAGE_CODES = [
  "UPDATE user SET page_code = lower(hex(randomblob(6))) WHERE page_code IS NULL",
  "CREATE UNIQUE INDEX IF NOT EXISTS uq_user_page_code ON user (page_code)",
];

const NN0 = "integer NOT NULL DEFAULT 0";

/** Every column added since 0001, in migration order. Add new ones at the end. */
export const COLUMNS: Column[] = [
  { migration: "0004_player_levels.sql", table: "session_players", column: "level", type: "integer" },
  { migration: "0005_gender_mixed_pairs.sql", table: "session_players", column: "gender", type: "text" },
  { migration: "0005_gender_mixed_pairs.sql", table: "game_sessions", column: "mixed_pairs", type: NN0 },
  { migration: "0006_group_by_level.sql", table: "game_sessions", column: "group_by_level", type: NN0 },
  { migration: "0007_fixed_teams.sql", table: "game_sessions", column: "fixed_teams", type: NN0 },
  { migration: "0007_fixed_teams.sql", table: "session_players", column: "partner_id", type: "text" },
  { migration: "0008_court_labels.sql", table: "game_sessions", column: "court_labels", type: "text" },
  { migration: "0009_beginner_court.sql", table: "game_sessions", column: "beginner_court", type: NN0 },
  { migration: "0009_beginner_court.sql", table: "game_sessions", column: "competitive_sitouts", type: NN0 },
  { migration: "0009_beginner_court.sql", table: "session_players", column: "newbie", type: NN0 },
  { migration: "0010_player_profiles.sql", table: "user", column: "first_name", type: "text" },
  { migration: "0010_player_profiles.sql", table: "user", column: "last_name", type: "text" },
  { migration: "0010_player_profiles.sql", table: "user", column: "phone", type: "text" },
  { migration: "0010_player_profiles.sql", table: "user", column: "dob", type: "text" },
  { migration: "0010_player_profiles.sql", table: "user", column: "gender", type: "text" },
  { migration: "0010_player_profiles.sql", table: "user", column: "level", type: "integer" },
  { migration: "0010_player_profiles.sql", table: "user", column: "playtomic_level", type: "real" },
  { migration: "0010_player_profiles.sql", table: "user", column: "is_admin", type: NN0 },
  { migration: "0011_beginner_court_no.sql", table: "game_sessions", column: "beginner_court_no", type: "integer NOT NULL DEFAULT 1" },
  { migration: "0012_coached_court.sql", table: "game_sessions", column: "beginner_court_coached", type: NN0 },
  { migration: "0013_beginner_track.sql", table: "rounds", column: "track", type: "text" },
  { migration: "0014_finals.sql", table: "game_sessions", column: "finals", type: NN0 },
  { migration: "0015_drop_round.sql", table: "game_sessions", column: "competitive_after_round", type: "integer NOT NULL DEFAULT 3" },
  { migration: "0016_max_newbies.sql", table: "game_sessions", column: "max_newbies", type: "integer" },
  { migration: "0018_phone_sign_in.sql", table: "user", column: "phone_verified", type: NN0, after: NORMALIZE_US_PHONES },
  { migration: "0019_payments.sql", table: "game_sessions", column: "price_cents", type: "integer" },
  { migration: "0019_payments.sql", table: "game_sessions", column: "price_women_cents", type: "integer" },
  { migration: "0019_payments.sql", table: "game_sessions", column: "price_newbie_cents", type: "integer" },
  { migration: "0021_zelle_phone.sql", table: "payout_details", column: "zelle_phone", type: "text" },
  { migration: "0023_profile_night.sql", table: "game_sessions", column: "profile_night", type: NN0 },
  { migration: "0025_profile_extras.sql", table: "user", column: "plays_tennis", type: "integer" },
  { migration: "0025_profile_extras.sql", table: "user", column: "ntrp", type: "real" },
  { migration: "0025_profile_extras.sql", table: "user", column: "instagram", type: "text" },
  { migration: "0025_profile_extras.sql", table: "user", column: "heard_from", type: "text" },
  { migration: "0025_profile_extras.sql", table: "user", column: "profile_asked", type: "text" },
  { migration: "0026_player_pages.sql", table: "user", column: "page_code", type: "text", after: PAGE_CODES },
  { migration: "0027_away_round.sql", table: "session_players", column: "away_round", type: "integer" },
  { migration: "0028_team_nights.sql", table: "game_sessions", column: "team_finals", type: NN0 },
  { migration: "0028_team_nights.sql", table: "session_players", column: "asked_id", type: "text" },
  { migration: "0028_team_nights.sql", table: "session_players", column: "partner_news", type: "text" },
  { migration: "0028_team_nights.sql", table: "session_players", column: "partner_code", type: "text" },
  { migration: "0028_team_nights.sql", table: "session_players", column: "match_me", type: NN0 },
  { migration: "0028_team_nights.sql", table: "session_players", column: "solo_ok", type: NN0 },
  { migration: "0028_team_nights.sql", table: "session_players", column: "sub", type: NN0 },
  { migration: "0028_team_nights.sql", table: "session_players", column: "team_key", type: "text" },
  { migration: "0028_team_nights.sql", table: "matches", column: "team_a", type: "text" },
  { migration: "0028_team_nights.sql", table: "matches", column: "team_b", type: "text" },
  { migration: "0028_team_nights.sql", table: "matches", column: "fill_in", type: "text" },
  { migration: "0029_organizers.sql", table: "user", column: "is_organizer", type: NN0 },
  { migration: "0031_profile_sharing.sql", table: "user", column: "show_birthday", type: "integer", after: PAGE_CODES.slice(0, 1) },
  { migration: "0031_profile_sharing.sql", table: "user", column: "show_instagram", type: "integer" },
  { migration: "0032_night_reminders.sql", table: "game_sessions", column: "reminders_off", type: "text" },
  { migration: "0033_game_texts.sql", table: "user", column: "game_texts", type: "integer" },
  { migration: "0033_game_texts.sql", table: "user", column: "game_texts_at", type: "integer" },
  { migration: "0034_public_photo.sql", table: "user", column: "public_photo", type: "integer" },
  { migration: "0035_game_notify.sql", table: "user", column: "game_whatsapp", type: "integer" },
  { migration: "0035_game_notify.sql", table: "user", column: "game_whatsapp_at", type: "integer" },
  { migration: "0035_game_notify.sql", table: "user", column: "game_email", type: "integer" },
  { migration: "0035_game_notify.sql", table: "user", column: "game_email_at", type: "integer" },
  { migration: "0035_game_notify.sql", table: "user", column: "game_email_for", type: "text" },
  { migration: "0035_game_notify.sql", table: "user", column: "game_email_confirmed_at", type: "integer" },
  { migration: "0035_game_notify.sql", table: "user", column: "game_email_sent_at", type: "integer" },
  { migration: "0036_join_requests.sql", table: "game_sessions", column: "approval", type: NN0 },
  { migration: "0036_join_requests.sql", table: "game_sessions", column: "whatsapp_check", type: NN0 },
  { migration: "0036_join_requests.sql", table: "user", column: "whatsapp_ok_for", type: "text" },
  { migration: "0037_notifications.sql", table: "user", column: "notify", type: "text" },
  { migration: "0037_notifications.sql", table: "user", column: "notify_sms_at", type: "integer" },
  { migration: "0037_notifications.sql", table: "game_sessions", column: "payment_remind_days", type: "integer NOT NULL DEFAULT 2" },
];

/** Tables added since 0001, created whole when missing (statements from the migration, all IF NOT EXISTS). */
export const NEW_TABLES: { migration: string; table: string; statements: string[] }[] = [
  {
    migration: "0017_whatsapp.sql",
    table: "wa_messages",
    statements: [
      "CREATE TABLE IF NOT EXISTS wa_messages (id text PRIMARY KEY NOT NULL, session_id text, player_id text, user_id text, kind text NOT NULL, phone text NOT NULL, status text NOT NULL DEFAULT 'queued', wa_id text, error text, created_at integer NOT NULL, updated_at integer NOT NULL)",
      "CREATE INDEX IF NOT EXISTS ix_wa_session ON wa_messages (session_id, kind)",
      "CREATE INDEX IF NOT EXISTS ix_wa_wa_id ON wa_messages (wa_id)",
    ],
  },
  {
    migration: "0019_payments.sql",
    table: "payments",
    statements: [
      "CREATE TABLE IF NOT EXISTS payments (id text PRIMARY KEY NOT NULL, session_id text NOT NULL, player_id text NOT NULL, user_id text, name text NOT NULL, code text NOT NULL, status text NOT NULL DEFAULT 'unpaid', custom_cents integer, paid_cents integer, method text, sent_at integer, confirmed_at integer, confirmed_by text, created_at integer NOT NULL, updated_at integer NOT NULL)",
      "CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_player ON payments (session_id, player_id)",
      "CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_code ON payments (code)",
    ],
  },
  {
    migration: "0019_payments.sql",
    table: "payout_details",
    statements: [
      "CREATE TABLE IF NOT EXISTS payout_details (user_id text PRIMARY KEY NOT NULL, venmo text, cashapp text, zelle text, zelle_phone text, zelle_name text, updated_at integer NOT NULL)",
    ],
  },
  {
    migration: "0020_user_photos.sql",
    table: "user_photos",
    statements: [
      "CREATE TABLE IF NOT EXISTS user_photos (id text PRIMARY KEY NOT NULL, user_id text NOT NULL UNIQUE REFERENCES user(id) ON DELETE CASCADE, data blob NOT NULL, created_at integer NOT NULL)",
    ],
  },
  {
    migration: "0024_claims.sql",
    table: "share_cards",
    statements: [
      "CREATE TABLE IF NOT EXISTS share_cards (session_id text PRIMARY KEY NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE, data blob NOT NULL, hash text NOT NULL, updated_at integer NOT NULL)",
    ],
  },
  {
    migration: "0022_session_photos.sql",
    table: "session_photos",
    statements: [
      "CREATE TABLE IF NOT EXISTS session_photos (id text PRIMARY KEY NOT NULL, session_id text NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE, user_id text REFERENCES user(id) ON DELETE SET NULL, created_at integer NOT NULL)",
      "CREATE INDEX IF NOT EXISTS ix_session_photos ON session_photos (session_id, created_at)",
    ],
  },
  {
    migration: "0030_sign_in_checks.sql",
    table: "sign_in_checks",
    statements: ["CREATE TABLE IF NOT EXISTS sign_in_checks (id text PRIMARY KEY NOT NULL, since integer NOT NULL, checks integer NOT NULL)"],
  },
  {
    migration: "0033_game_texts.sql",
    table: "text_messages",
    statements: [
      "CREATE TABLE IF NOT EXISTS text_messages (id text PRIMARY KEY NOT NULL, session_id text NOT NULL, user_id text NOT NULL, phone text NOT NULL, status text NOT NULL DEFAULT 'queued', sid text, error text, created_at integer NOT NULL, updated_at integer NOT NULL)",
      "CREATE INDEX IF NOT EXISTS ix_text_session ON text_messages (session_id)",
    ],
  },
  {
    migration: "0032_night_reminders.sql",
    table: "night_reminders",
    statements: [
      "CREATE TABLE IF NOT EXISTS night_reminders (id text PRIMARY KEY NOT NULL, session_id text NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE, kind text NOT NULL, send_at integer NOT NULL, status text NOT NULL DEFAULT 'planned', sent integer NOT NULL DEFAULT 0, failed integer NOT NULL DEFAULT 0, created_by text, created_at integer NOT NULL)",
      "CREATE INDEX IF NOT EXISTS ix_night_reminders_due ON night_reminders (status, send_at)",
    ],
  },
  {
    migration: "0036_join_requests.sql",
    table: "join_requests",
    statements: [
      "CREATE TABLE IF NOT EXISTS join_requests (id text PRIMARY KEY NOT NULL, session_id text NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE, user_id text NOT NULL REFERENCES user(id) ON DELETE CASCADE, status text NOT NULL DEFAULT 'pending', gender text, level integer, partner_code text, created_at integer NOT NULL, decided_at integer, decided_by text)",
      "CREATE UNIQUE INDEX IF NOT EXISTS uq_join_request ON join_requests (session_id, user_id)",
    ],
  },
];

export async function ensureSchema(db: Env["DB"]): Promise<void> {
  if (upToDate) return;
  await apply(db);
  upToDate = true;
}

/** The columns each table has now — one round trip, falling back to one per table. */
async function existingColumns(db: Env["DB"]): Promise<Map<string, Set<string>>> {
  const names = [...TABLES, ...NEW_TABLES.map((t) => t.table)];
  const statements = names.map((t) => db.prepare(`PRAGMA table_info(${t})`));
  let rows: { name: string }[][];
  try {
    rows = (await db.batch<{ name: string }>(statements)).map((r) => r.results);
  } catch {
    rows = [];
    for (const s of statements) rows.push((await s.all<{ name: string }>()).results);
  }
  return new Map(names.map((t, i) => [t, new Set(rows[i].map((c) => c.name))]));
}

async function apply(db: Env["DB"]): Promise<void> {
  const have = await existingColumns(db);
  const applied = new Set<string>();
  // A whole new table: only once the original tables exist (a database before 0001 is left to the real migrations).
  if ((have.get("game_sessions")?.size ?? 0) > 0) {
    for (const t of NEW_TABLES) {
      if ((have.get(t.table)?.size ?? 0) > 0) continue;
      for (const sql of t.statements) await db.prepare(sql).run();
      applied.add(t.migration);
    }
  }
  // A table with no columns doesn't exist yet (a database before 0001): leave it to the real migrations.
  const missing = COLUMNS.filter((c) => {
    const columns = have.get(c.table);
    return columns && columns.size > 0 && !columns.has(c.column);
  });

  for (const c of missing) {
    try {
      await db.prepare(`ALTER TABLE ${c.table} ADD COLUMN ${c.column} ${c.type}`).run();
    } catch (e) {
      // Another request (or isolate) added it between our read and our write.
      if (!/duplicate column/i.test(String((e as Error)?.message ?? e))) throw e;
    }
    // Idempotent by design, so a second request racing the first does no harm.
    for (const statement of c.after ?? []) await db.prepare(statement).run();
    applied.add(c.migration);
  }
  if (applied.size === 0) return;
  for (const name of applied) {
    try {
      await db.prepare("INSERT OR IGNORE INTO d1_migrations (name) VALUES (?)").bind(name).run();
    } catch {
      // bookkeeping only
    }
  }
}
