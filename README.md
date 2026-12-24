# 🎾 BH Padel

Run padel nights that run themselves — signups, check-in, Americano pairings, byes, live scoring and standings. Built entirely on Cloudflare.

## Architecture

Everything runs in a **single Cloudflare Worker**:

| Layer | Tech |
| --- | --- |
| Runtime | Cloudflare Workers (TypeScript) |
| API | [Hono](https://hono.dev) under `/api/*` |
| Database | Cloudflare **D1** (SQLite at the edge) via Drizzle ORM |
| Photos | Cloudflare **R2** bucket `bhpadel-photos` for the pictures of each night, served only through the Worker |
| Auth | [Better Auth](https://better-auth.com) — passwordless email OTP (6-digit sign-in codes via [Nightmail](https://nightmail.dev), [Resend](https://resend.com) as backup; 90-day sessions in D1). Players register a profile (name, phone, DOB, gender, level, optional Playtomic level); admins listed in `ADMIN_EMAILS` run tournaments — see `docs/registration-and-sign-in.md` |
| Frontend | React 19 + Vite + Tailwind v4, served as [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) with SPA fallback |
| "Real-time" | 4-second visibility-aware polling (upgrade path: Durable Objects + WebSockets) |

> **Why D1 and not Postgres?** Cloudflare doesn't offer managed Postgres — D1 is its native database and is effectively zero-latency from a Worker. If real Postgres is ever needed, Cloudflare **Hyperdrive** connects Workers to external Postgres (Neon/Supabase/RDS), and the Drizzle data layer makes that a contained swap.

### Domain model (see `docs/` plan)

```
GROUP ──< GAME_SESSION ──< ROUND ──< MATCH ──< PLAYER_RESULTS
             │
             └──< SESSION_PLAYERS (users or guests; confirmed / waitlist / checked-in)
```

- **Format engine** (`src/shared/formats/`): one session engine, pluggable format strategies. Americano ships first; Mexicano / King of the Court drop in by implementing `FormatStrategy.planRound()`.
- **Americano scheduler**: scored stochastic search — repeat partners cost quadratically more than repeat opponents; byes rotate to whoever has sat least (then longest-ago).
- **Session lifecycle**: `draft → open → checkin → active → complete` (plus `cancelled`), enforced server-side.
- **Score integrity**: player submits → opposing team confirms → locked. Organizers have direct authority; every change lands in `score_audit`.
- **Player results** are denormalised per player per match (`player_results`) for future stats/ratings.

### Views

- **Player** (`/app/sessions/:id`): join → check in → "You're on Court 2 with George" → enter/confirm score → standings.
- **Organizer** (same page, more controls): roster & check-in, start round, force/redo/undo rounds, edit any score, warnings (repeat partners, bye imbalance, missing scores).
- **Beginner court** (session toggle): court 1 is reserved for the players the organizer tags as newbies. They rotate among themselves Americano-style with their own table; everyone else plays the session's format on the remaining courts and never shares a court with them. "Move up" / "move down" is the organizer's tap (the app only nudges: 3 straight wins on the beginner court, 0 wins after 3 ladder games). Short of four newbies, the bottom of the ladder plays down. **Competitive sit-outs** (second toggle): once everyone in a pool has 3 games, the lowest averages sit instead of the fair rotation.
- **Public join page** (`/join/:code`): the link you drop in WhatsApp.
- **Board / TV mode** (`/board/:code`): read-only auto-refreshing display for a courtside iPad/TV.

## Development

```bash
npm install
cp .dev.vars.example .dev.vars       # set BETTER_AUTH_SECRET
npm run db:migrate:local             # apply migrations to local D1
npm run dev                          # build web + wrangler dev on :8787
npm test                             # engine unit tests
npm run check                        # typecheck client + worker
```

## Deployment

The Worker is `padeltime`; the D1 database `padeltime-db` already exists (id in `wrangler.jsonc`).

```bash
npm run db:migrate:remote                          # apply schema to production D1
npx wrangler secret put BETTER_AUTH_SECRET         # openssl rand -base64 32
npx wrangler secret put NIGHTMAIL_API_KEY          # sends the emailed sign-in codes
npx wrangler secret put RESEND_API_KEY             # backup sender
npm run deploy                                     # vite build && wrangler deploy
```

Emailed sign-in codes go through the service named in `EMAIL_FIRST` (wrangler.jsonc), and the other one takes over if it refuses: Nightmail sends from `MAIL_FROM`, Resend from `RESEND_MAIL_FROM`. Each address's domain must be verified with its service.

Lives at https://bhpadel.app, set in `routes` in `wrangler.jsonc`. Pages on the old address, padeltime.andrewabony.com, forward there (`src/shared/oldHost.ts`); its `/api` keeps answering for Meta's WhatsApp webhook. The Worker and database keep the name `padeltime`: renaming the Worker would drop its secrets.

## Roadmap (from the architecture plan)

- **V2**: Mexicano & King of the Court strategies, player ratings/seeding, recurring sessions, notifications (waitlist promotions, round ready), richer TV mode, historical group stats.
- **V3**: clubs, payments, leagues, public games, court booking integrations.
