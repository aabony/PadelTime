import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import * as schema from "../db/schema";
import { makeAuth } from "../auth";
import { normalizeLevel } from "../../shared/levels";
import { parseGender } from "../../shared/genders";
import { adminRoutes } from "./admin";
import { isAdminEmail } from "./admins";
import type { ApiCtx, AuthedUser } from "./context";
import { emailConfirmed } from "../lib/emailOptIn";
import { ownPhoto } from "../../shared/photo";
import { parseAsked } from "../../shared/activate";
import { photoRoutes } from "./photos";
import { claimRoutes } from "./claims";
import { parseNotify } from "../../shared/notify";
import { gameTextRoutes } from "./gameTexts";
import { groupRoutes } from "./groups";
import { nightPhotoRoutes } from "./nightPhotos";
import { partnerRoutes } from "./partners";
import { joinRequestRoutes } from "./joinRequests";
import { matchRoutes } from "./matches";
import { paymentRoutes } from "./payments";
import { playerRoutes } from "./players";
import { publicRoutes } from "./publicRoutes";
import { reminderRoutes } from "./reminders";
import { sessionRoutes } from "./sessions";
import { whatsappRoutes } from "./whatsapp";

export const api = new Hono<ApiCtx>();

export { isAdminEmail };

api.use("*", async (c, next) => {
  const db = drizzle(c.env.DB, { schema });
  c.set("db", db);
  const auth = makeAuth(c.env, new URL(c.req.url).origin);
  const s = await auth.api.getSession({ headers: c.req.raw.headers });
  let user: AuthedUser | null = null;
  if (s?.user) {
    // The cookie caches the auth user for a few minutes; the profile and admin
    // flag are read from D1 so a just-saved profile is seen straight away.
    const [row] = await db.select().from(schema.user).where(eq(schema.user.id, s.user.id)).limit(1);
    if (row) {
      const isAdmin = row.isAdmin || isAdminEmail(c.env.ADMIN_EMAILS, row.email);
      user = {
        id: row.id,
        name: row.name,
        email: row.email,
        emailVerified: row.emailVerified,
        phoneVerified: row.phoneVerified,
        gameEmailConfirmed: emailConfirmed(row),
        photo: ownPhoto(row.image),
        isOrganizer: isAdmin || row.isOrganizer,
        isAdmin,
        firstName: row.firstName,
        lastName: row.lastName,
        phone: row.phone,
        dob: row.dob,
        gender: parseGender(row.gender),
        level: normalizeLevel(row.level),
        playtomicLevel: row.playtomicLevel,
        playsTennis: row.playsTennis,
        ntrp: row.ntrp,
        instagram: row.instagram,
        heardFrom: row.heardFrom,
        showBirthday: row.showBirthday,
        showInstagram: row.showInstagram,
        gameWhatsapp: row.gameWhatsapp,
        gameTexts: row.gameTexts,
        gameEmail: row.gameEmail,
        publicPhoto: row.publicPhoto,
        notify: parseNotify(row.notify),
        asked: parseAsked(row.profileAsked),
      };
    }
  }
  c.set("user", user);
  await next();
});

api.get("/health", (c) => c.json({ ok: true }));
api.route("/", groupRoutes);
api.route("/", adminRoutes);
api.route("/", photoRoutes);
api.route("/", nightPhotoRoutes);
api.route("/", sessionRoutes);
api.route("/", partnerRoutes);
api.route("/", matchRoutes);
api.route("/", publicRoutes);
api.route("/", joinRequestRoutes);
api.route("/", claimRoutes);
api.route("/", playerRoutes);
api.route("/", whatsappRoutes);
api.route("/", reminderRoutes);
api.route("/", paymentRoutes);
api.route("/", gameTextRoutes);
