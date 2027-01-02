import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// ---------------------------------------------------------------------------
// Better Auth core tables
// ---------------------------------------------------------------------------

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  /** Address of the profile photo ("/api/photos/<id>", table user_photos). Read it through ownPhoto (src/shared/photo.ts). */
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  // Player profile (src/shared/profile.ts) — null until registration is finished.
  firstName: text("first_name"),
  lastName: text("last_name"),
  /** International form, "+15129923681". Also the phone sign-in identity (Better Auth phone number plugin). */
  phone: text("phone"),
  /** Set once the player has signed in with a code texted to `phone`; cleared when the number changes. */
  phoneVerified: integer("phone_verified", { mode: "boolean" }).notNull().default(false),
  /** The number (digits only) where they tapped our WhatsApp link. Counts only while it's still their number. */
  whatsappOkFor: text("whatsapp_ok_for"),
  /** ISO date "YYYY-MM-DD". */
  dob: text("dob"),
  /** "woman" | "man". */
  gender: text("gender"),
  /** 1 newbie, 2 beginner, 3 intermediate, 4 advanced. */
  level: integer("level"),
  /** Optional Playtomic level, 0.5–7.0. */
  playtomicLevel: real("playtomic_level"),
  // Optional questions (src/shared/profileExtras.ts).
  playsTennis: integer("plays_tennis", { mode: "boolean" }),
  /** NTRP tennis rating, 2.0–5.0 in half steps. */
  ntrp: real("ntrp"),
  /** Handle without the @. */
  instagram: text("instagram"),
  heardFrom: text("heard_from"),
  /** Other players see it on their profile. Null: never touched, so they do; only false hides it. */
  showBirthday: integer("show_birthday", { mode: "boolean" }),
  showInstagram: integer("show_instagram", { mode: "boolean" }),
  /** They asked for texts about new games (src/shared/gameTexts.ts). Null: never answered, so no texts. */
  gameTexts: integer("game_texts", { mode: "boolean" }),
  /** When they last said yes or no to them (epoch ms): the record of consent. */
  gameTextsAt: integer("game_texts_at"),
  /** The same by WhatsApp and by email: what they'd like, not sent by the app yet. */
  gameWhatsapp: integer("game_whatsapp", { mode: "boolean" }),
  gameWhatsappAt: integer("game_whatsapp_at"),
  gameEmail: integer("game_email", { mode: "boolean" }),
  gameEmailAt: integer("game_email_at"),
  /** The address they confirmed for those emails by tapping the link (lib/emailOptIn.ts), and when. */
  gameEmailFor: text("game_email_for"),
  gameEmailConfirmedAt: integer("game_email_confirmed_at"),
  /** When the last confirmation link went out. */
  gameEmailSentAt: integer("game_email_sent_at"),
  /** What they let us send them and how, as JSON of what they changed (src/shared/notify.ts). */
  notify: text("notify"),
  /** When they last said yes or no to texts about their spot or payments: the record of consent. */
  notifySmsAt: integer("notify_sms_at"),
  /** Their photo is on the public version of their profile too. Null: never said so, so it isn't. */
  publicPhoto: integer("public_photo", { mode: "boolean" }),
  /** Comma-separated profile questions already shown (src/shared/activate.ts). */
  profileAsked: text("profile_asked"),
  /** The end of the address of their own page (src/shared/playerPage.ts). Unique; null until first asked for. */
  pageCode: text("page_code"),
  /** May create nights and run their own (src/shared/roles.ts). Admins may too, whatever this says. */
  isOrganizer: integer("is_organizer", { mode: "boolean" }).notNull().default(false),
  /** Runs every night and manages members. Accounts in ADMIN_EMAILS are admins without it. */
  isAdmin: integer("is_admin", { mode: "boolean" }).notNull().default(false),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("ix_session_user").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    issuer: text("issuer").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("ix_account_user").on(t.userId)],
);

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
});

// ---------------------------------------------------------------------------
// App tables — timestamps are plain epoch-ms integers
// ---------------------------------------------------------------------------

export const groups = sqliteTable("groups", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => user.id),
  isPersonal: integer("is_personal", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at").notNull(),
});

export const groupMembers = sqliteTable(
  "group_members",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [uniqueIndex("uq_group_member").on(t.groupId, t.userId), index("ix_gm_user").on(t.userId)],
);

export const gameSessions = sqliteTable(
  "game_sessions",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    venue: text("venue"),
    startsAt: integer("starts_at"),
    durationMin: integer("duration_min"),
    courts: integer("courts").notNull().default(2),
    /** The courts actually rented, comma-separated ("3,4"); null = numbered 1..n. */
    courtLabels: text("court_labels"),
    maxPlayers: integer("max_players").notNull().default(12),
    pointsPerMatch: integer("points_per_match").notNull().default(24),
    format: text("format").notNull().default("americano"),
    /** Every team is one woman + one man whenever the numbers allow. */
    mixedPairs: integer("mixed_pairs", { mode: "boolean" }).notNull().default(false),
    /** Group players by organizer-set playing level (beginners together, intermediate/advanced together). */
    groupByLevel: integer("group_by_level", { mode: "boolean" }).notNull().default(false),
    /** Keep teams together: partners play the whole night as a pair. */
    fixedTeams: integer("fixed_teams", { mode: "boolean" }).notNull().default(false),
    /** Beginner court: one court is reserved for organizer-tagged newbies, who rotate among themselves. */
    beginnerCourt: integer("beginner_court", { mode: "boolean" }).notNull().default(false),
    /** Which court that is (1-based internal number; players see its rented name). */
    beginnerCourtNo: integer("beginner_court_no").notNull().default(1),
    /** That court is coached instead of played: newbies train there and are left out of the draw. */
    beginnerCourtCoached: integer("beginner_court_coached", { mode: "boolean" }).notNull().default(false),
    /** Competitive sit-outs: after the drop round, the bottom of the table sits. */
    competitiveSitouts: integer("competitive_sitouts", { mode: "boolean" }).notNull().default(false),
    /** The newbie cap (null = no limit): a Newbie signing up past it goes on the waitlist. */
    maxNewbies: integer("max_newbies"),
    /** The drop: sit-outs rotate fairly up to this round; from the next one the table decides. */
    competitiveAfterRound: integer("competitive_after_round").notNull().default(3),
    /** Finals: called by the organizer mid-session — each round goes to the top of the table, the rest sit. */
    finals: integer("finals", { mode: "boolean" }).notNull().default(false),
    /** Team nights: how many teams play the finals after the ladder rounds (0 = none, 2 or 4). `finals` says they've started. */
    teamFinals: integer("team_finals").notNull().default(0),
    /** What the night costs, in cents (src/shared/payments.ts); null = free, or no separate price. */
    priceCents: integer("price_cents"),
    priceWomenCents: integer("price_women_cents"),
    /** The automatic payment reminder goes out this many days before the game; 0 = not sent (src/shared/reminders.ts). */
    paymentRemindDays: integer("payment_remind_days").notNull().default(2),
    // price_newbie_cents is in the table too, no longer used: there are two prices, men and women.
    /** A sign-up night: not a game, its link asks people to sign up or check their profile. */
    profileNight: integer("profile_night", { mode: "boolean" }).notNull().default(false),
    /** Automatic reminders switched off for this night, comma-separated (src/shared/reminders.ts). */
    remindersOff: text("reminders_off"),
    /** Players ask to join and the organizer approves them (src/shared/joinRequests.ts). */
    approval: integer("approval", { mode: "boolean" }).notNull().default(false),
    /** With approval: they also tap a link we send on WhatsApp (lib/whatsappCheck.ts). Off until Meta has approved that message. */
    whatsappCheck: integer("whatsapp_check", { mode: "boolean" }).notNull().default(false),
    status: text("status").notNull().default("draft"),
    inviteCode: text("invite_code").notNull().unique(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("ix_gs_group").on(t.groupId)],
);

export const sessionPlayers = sqliteTable(
  "session_players",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => gameSessions.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    guestName: text("guest_name"),
    status: text("status").notNull().default("confirmed"),
    joinedAt: integer("joined_at").notNull(),
    checkedInAt: integer("checked_in_at"),
    /** Organizer-set level: 1 newbie, 2 beginner, 3 intermediate, 4 advanced; null = not set. Organizer-only. */
    level: integer("level"),
    /** "woman" | "man" | null — drives the mixed-pairs option. */
    gender: text("gender"),
    /** Fixed partner (a session_players id) when the session keeps teams together; both rows point at each other. */
    partnerId: text("partner_id"),
    // Finding a partner on a team night (src/shared/teamNight.ts, lib/teams.ts).
    /** Who they've asked to be their partner (a session_players id): one request at a time. */
    askedId: text("asked_id"),
    /** What happened to their last partner or request: "left|Dana" or "declined|Dana". */
    partnerNews: text("partner_news"),
    /** The secret in their own partner link; whoever signs up with it becomes their partner. */
    partnerCode: text("partner_code"),
    /** They asked to be matched with someone. */
    matchMe: integer("match_me", { mode: "boolean" }).notNull().default(false),
    /** On the waitlist with a partner, but would take a single spot too. */
    soloOk: integer("solo_ok", { mode: "boolean" }).notNull().default(false),
    /** The odd one out: first in when someone is missing, and pays only if they play. */
    sub: integer("sub", { mode: "boolean" }).notNull().default(false),
    /** The team whose points they carry on, when a player in it was replaced (pairKey of the original two). */
    teamKey: text("team_key"),
    /** Organizer-tagged newbie: plays on the beginner court when the session has one. Organizer-only. */
    newbie: integer("newbie", { mode: "boolean" }).notNull().default(false),
    /** The round they're sitting out by choice (a break); they're back in for the one after. */
    awayRound: integer("away_round"),
  },
  (t) => [
    index("ix_sp_session").on(t.sessionId),
    uniqueIndex("uq_sp_user").on(t.sessionId, t.userId),
  ],
);

/** Someone asking to join a night that needs approval. Not on the roster until approved. */
export const joinRequests = sqliteTable(
  "join_requests",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => gameSessions.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** pending | approved | declined | cant_go (they took it back). */
    status: text("status").notNull().default("pending"),
    // What they picked on the invite page, used when they're approved.
    gender: text("gender"),
    level: integer("level"),
    partnerCode: text("partner_code"),
    createdAt: integer("created_at").notNull(),
    decidedAt: integer("decided_at"),
    decidedBy: text("decided_by"),
  },
  (t) => [uniqueIndex("uq_join_request").on(t.sessionId, t.userId)],
);

export const rounds = sqliteTable(
  "rounds",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => gameSessions.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    byesJson: text("byes_json").notNull().default("[]"),
    /** 'main' | 'beginner' (the beginner court's own games, numbered from BEGINNER_TRACK_BASE) | 'finals' | 'fun' (team nights: lib/finals.ts); null = dealt before the tracks existed. */
    track: text("track"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    index("ix_rounds_session").on(t.sessionId),
    uniqueIndex("uq_round_number").on(t.sessionId, t.number),
  ],
);

export const matches = sqliteTable(
  "matches",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => gameSessions.id, { onDelete: "cascade" }),
    roundId: text("round_id")
      .notNull()
      .references(() => rounds.id, { onDelete: "cascade" }),
    court: integer("court").notNull(),
    a1: text("a1").notNull(),
    a2: text("a2").notNull(),
    b1: text("b1").notNull(),
    b2: text("b2").notNull(),
    /** Team nights: the team a side plays for, when it isn't simply its two players (someone was replaced). */
    teamA: text("team_a"),
    teamB: text("team_b"),
    /** Players filling in for this game only, comma-separated: the result counts for the team, not for them. */
    fillIn: text("fill_in"),
    scoreA: integer("score_a"),
    scoreB: integer("score_b"),
    status: text("status").notNull().default("pending"),
    submittedBy: text("submitted_by"),
    submittedAt: integer("submitted_at"),
    confirmedBy: text("confirmed_by"),
    confirmedAt: integer("confirmed_at"),
  },
  (t) => [index("ix_matches_session").on(t.sessionId), index("ix_matches_round").on(t.roundId)],
);

// Denormalised per-player per-match results (plan §6) — the analytics backbone.
export const playerResults = sqliteTable(
  "player_results",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => gameSessions.id, { onDelete: "cascade" }),
    roundId: text("round_id").notNull(),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    playerId: text("player_id").notNull(),
    partnerId: text("partner_id").notNull(),
    pointsFor: integer("points_for").notNull(),
    pointsAgainst: integer("points_against").notNull(),
    result: text("result").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    index("ix_pr_session").on(t.sessionId),
    index("ix_pr_match").on(t.matchId),
    index("ix_pr_player").on(t.playerId),
  ],
);

export const scoreAudit = sqliteTable(
  "score_audit",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => gameSessions.id, { onDelete: "cascade" }),
    matchId: text("match_id").notNull(),
    actorUserId: text("actor_user_id"),
    action: text("action").notNull(),
    scoreA: integer("score_a"),
    scoreB: integer("score_b"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("ix_audit_session").on(t.sessionId)],
);

// WhatsApp messages the app sent (src/shared/whatsapp.ts), kept up to date by Meta's status webhooks.
// A payment reminder is one row per player even when it went by email or text instead: `phone` is then where it went.
export const waMessages = sqliteTable(
  "wa_messages",
  {
    id: text("id").primaryKey(),
    /** The night it's about; null for a message not tied to one. No FK: the log outlives a deleted night. */
    sessionId: text("session_id"),
    playerId: text("player_id"),
    userId: text("user_id"),
    /** The template: game_reminder | waitlist_spot_open | payment_reminder | finish_profile, or an automatic reminder. */
    kind: text("kind").notNull(),
    /** Digits with the country code, as sent to Meta. */
    phone: text("phone").notNull(),
    /** queued | sent | delivered | read | failed */
    status: text("status").notNull().default("queued"),
    /** Meta's message id (wamid…), to match the status webhooks. */
    waId: text("wa_id"),
    error: text("error"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("ix_wa_session").on(t.sessionId, t.kind), index("ix_wa_wa_id").on(t.waId)],
);

// Texts about new games (src/shared/gameTexts.ts), one row per player per night, kept up to date by Twilio.
// No FKs: the log outlives a deleted night or account.
export const textMessages = sqliteTable(
  "text_messages",
  {
    /** "new_game:<night>:<account>", so nobody is texted twice about a night. */
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    userId: text("user_id").notNull(),
    phone: text("phone").notNull(),
    /** queued | sent | delivered | failed */
    status: text("status").notNull().default("queued"),
    /** Twilio's id for it (SM…). */
    sid: text("sid"),
    error: text("error"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("ix_text_session").on(t.sessionId)],
);

// Reminders an organizer sent or scheduled for a night (src/shared/reminders.ts). Who got each is in wa_messages.
export const nightReminders = sqliteTable(
  "night_reminders",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => gameSessions.id, { onDelete: "cascade" }),
    /** game_reminder | payment_reminder | finish_profile */
    kind: text("kind").notNull(),
    sendAt: integer("send_at").notNull(),
    /** planned | sending | sent | missed */
    status: text("status").notNull().default("planned"),
    sent: integer("sent").notNull().default(0),
    failed: integer("failed").notNull().default(0),
    createdBy: text("created_by"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("ix_night_reminders_due").on(t.status, t.sendAt)],
);

// One payment per player per night (src/shared/payments.ts). Players pay the organizer directly; this only
// records what was marked. No FKs: a record of money outlives the roster entry and the account.
export const payments = sqliteTable(
  "payments",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    playerId: text("player_id").notNull(),
    userId: text("user_id"),
    /** The player's name, kept for when they're no longer on the roster. */
    name: text("name").notNull(),
    /** "BH-7K2Q": one per player and night. Not shown: the memo carries the player's name instead (see paymentNote). */
    code: text("code").notNull(),
    /** unpaid | sent | confirmed | refunded */
    status: text("status").notNull().default("unpaid"),
    /** The organizer's own price for this player; 0 = plays free, null = the night's price. */
    customCents: integer("custom_cents"),
    /** The amount when it was marked sent or confirmed; later price changes don't touch it. */
    paidCents: integer("paid_cents"),
    /** venmo | zelle */
    method: text("method"),
    sentAt: integer("sent_at"),
    confirmedAt: integer("confirmed_at"),
    confirmedBy: text("confirmed_by"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [uniqueIndex("uq_payment_player").on(t.sessionId, t.playerId), uniqueIndex("uq_payment_code").on(t.code)],
);

/** Where an organizer is paid: their Venmo and Zelle, used for every night they create. */
export const payoutDetails = sqliteTable("payout_details", {
  userId: text("user_id").primaryKey(),
  venmo: text("venmo"),
  /** Not used any more: Cash App was dropped as a way to pay. */
  cashapp: text("cashapp"),
  zelleEmail: text("zelle"),
  zellePhone: text("zelle_phone"),
  zelleName: text("zelle_name"),
  updatedAt: integer("updated_at").notNull(),
});

/** A night's own link picture, drawn in the organizer's browser. */
export const shareCards = sqliteTable("share_cards", {
  sessionId: text("session_id")
    .primaryKey()
    .references(() => gameSessions.id, { onDelete: "cascade" }),
  // `data` (the PNG) is in the table too, read and written with plain SQL like the profile photos.
  hash: text("hash").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

/** Photos of a night, added once it's over (src/shared/nightPhotos.ts). The pictures are in the PHOTOS bucket. */
export const sessionPhotos = sqliteTable(
  "session_photos",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => gameSessions.id, { onDelete: "cascade" }),
    /** Who added it; null once their account is gone. */
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("ix_session_photos").on(t.sessionId, t.createdAt)],
);
