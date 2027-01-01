export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** The bucket with the photos of each night (src/shared/nightPhotos.ts). */
  PHOTOS?: R2Bucket;
  BETTER_AUTH_SECRET?: string;
  /** Nightmail API key: sends the emailed sign-in codes. Neither this nor Resend's set (local dev) → codes are logged. */
  NIGHTMAIL_API_KEY?: string;
  /** Resend API key: the backup when Nightmail can't take an email. */
  RESEND_API_KEY?: string;
  /** From address for sign-in codes, e.g. "BH Padel <login@example.com>". */
  MAIL_FROM?: string;
  /** The backup's From address: a domain verified in Resend. */
  RESEND_MAIL_FROM?: string;
  /** Twilio Verify, for sign-in codes by text. All three set → codes go by SMS; any missing → codes are logged (dev). */
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_VERIFY_SERVICE_SID?: string;
  /** The Messaging Service (MG…) carriers approved for texts about new games. Unset → those texts are off; codes don't need it. */
  TWILIO_MESSAGING_SERVICE_SID?: string;
  /** "1" only in local dev (.dev.vars): enables GET /api/dev/otp for tests. */
  DEV_MODE?: string;
  /**
   * Who may run tournaments: comma-separated emails, or "*@domain" for a whole
   * domain. Matched case-insensitively on sign-in; anyone else is a player.
   */
  ADMIN_EMAILS?: string;
  /** Local dev only (ignored without DEV_MODE): send WhatsApp messages to a stand-in for Meta. */
  WHATSAPP_TEST_API?: string;
  // WhatsApp reminders (Meta WhatsApp Cloud API). All four are Cloudflare secrets;
  // without the token and phone number id nothing is sent and the organizer sees "not connected".
  /** Permanent system-user access token (whatsapp_business_messaging). */
  WHATSAPP_TOKEN?: string;
  /** The business number's Phone number ID from the app's API Setup page. */
  WHATSAPP_PHONE_NUMBER_ID?: string;
  /** App secret (App settings > Basic): checks that webhooks really come from Meta. */
  WHATSAPP_APP_SECRET?: string;
  /** Any string the organizer picks, typed into Meta's webhook setup too. */
  WHATSAPP_VERIFY_TOKEN?: string;
  /** Send each player a game reminder this many hours before the night starts ("0" or unset = off). */
  WHATSAPP_AUTO_REMIND_HOURS?: string;
  /** Local time ("18:00") for the reminder the day before each night ("off" or unset = not sent). */
  WHATSAPP_REMIND_DAY_BEFORE?: string;
  /** Local time ("09:00") for the reminder on the morning of each night ("off" or unset = not sent). */
  WHATSAPP_REMIND_MORNING?: string;
  /** The organizer's time zone, for the time in messages, e.g. "America/New_York". */
  TIME_ZONE?: string;
  /** The app's public address, for links in messages sent outside a request (the hourly reminder check). */
  APP_URL?: string;
}
