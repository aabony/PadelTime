import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Logo } from "../App";
import { LegalFooter } from "../components/LegalFooter";
import { TEXTS_LABEL } from "../../shared/gameTexts";
import { LEGAL } from "../../shared/legal";

const { product: P, company: C, contactEmail: EMAIL } = LEGAL;

function H({ children }: { children: ReactNode }) {
  return <h2 className="mt-8 mb-2 text-lg font-black text-navy">{children}</h2>;
}

const Mail = () => (
  <a className="font-semibold text-royal" href={`mailto:${EMAIL}`}>
    {EMAIL}
  </a>
);

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-3xl items-center px-4 py-3">
          <Logo to="/" />
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-8">
        <article className="rounded-3xl bg-white p-6 text-sm leading-relaxed text-ink shadow-sm sm:p-8 [&_li]:mt-1 [&_p]:mt-2 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
          <h1 className="text-2xl font-black text-navy">{title}</h1>
          <p className="text-xs text-muted">
            Last updated {LEGAL.updated}. {P} is operated by {C}.
          </p>
          {children}
        </article>
        <LegalFooter className="mt-6" />
      </main>
    </div>
  );
}

export function TermsPage() {
  return (
    <Shell title="Terms of Service">
      <p>
        These terms cover your use of {P} ({LEGAL.site}), an app for signing up to and running padel game nights. {P} is
        operated by {C} ("we", "us"). By creating an account or joining a game night you agree to these terms.
      </p>

      <H>Your account</H>
      <ul>
        <li>Give your real name and a phone number and email you control. You're responsible for what happens under your account.</li>
        <li>You must be at least 13 to use {P}. Players under 18 need a parent or guardian's permission.</li>
        <li>We ask for your date of birth so we know whether you're an adult. You need to give your real one to finish your profile.</li>
        <li>We may suspend or remove accounts that misuse the app, harass other players or break these terms.</li>
      </ul>

      <H>Game nights</H>
      <ul>
        <li>Organizers set the details of each night: time, place, format, price and rules. {P} helps run the night but doesn't own or operate the courts.</li>
        <li>Spots, waitlists, pairings and standings are worked out by the app and the organizer and can change on the night.</li>
        <li>Padel is a physical sport. You play at your own risk and are responsible for your own health, gear and conduct on court. Follow the venue's rules.</li>
      </ul>

      <H>Payments</H>
      <p>
        Where a night has a fee, you pay the organizer directly through services such as Venmo or Zelle®. Those
        services' own terms apply to the payment. {P} only records whether a payment was marked sent or confirmed. Refunds
        are up to the organizer of that night.
      </p>
      <p>
        All Zelle® trademarks used herein, are the exclusive property of Early Warning Services, LLC and are used with
        permission. {P.toUpperCase()} IS NOT AUTHORIZED, ENDORSED OR SPONSORED BY EARLY WARNING SERVICES, LLC. Venmo is a
        trademark of PayPal, Inc., which isn't affiliated with {P} either.
      </p>

      <H>Text and WhatsApp messages</H>
      <p>
        By adding your phone number you agree that {P} may send you messages about your account and the game nights you sign
        up for: sign-in codes, game reminders, waitlist updates and payment reminders. These go by text message (SMS) or
        WhatsApp. Apart from sign-in codes, texts about your games are off until you turn them on. How many you get depends on how many nights you join, usually a few a week at most. Message and data rates
        may apply. Reply STOP to a text to stop texts, and choose what you get by WhatsApp, SMS and email in the menu under Edit my details, Notifications. Your number isn't shared
        for anyone else's marketing.
      </p>
      <p>
        <b>News about new games.</b> You can turn on "{TEXTS_LABEL}" and pick WhatsApp, SMS or email, in the menu under Edit my details, Notifications or at{" "}
        <Link to="/texts" className="font-semibold text-royal">
          {LEGAL.site.replace("https://", "")}/texts
        </Link>
        . If you pick SMS, {P} texts you when a new game opens, usually 1 or 2 a week. These are marketing texts sent automatically. They
        are off until you turn them on, and you don't need them to play or buy anything. Message and data rates may apply.
        Reply STOP to stop them, or turn them off under Notifications. Reply HELP for help, or email <Mail />. Carriers aren't
        liable for delayed or undelivered messages.
      </p>

      <H>Acceptable use</H>
      <p>
        Don't misuse the app: no fake accounts, entering false scores on purpose, trying to get into other people's accounts,
        or interfering with how the app runs.
      </p>

      <H>The app itself</H>
      <ul>
        <li>{P} is provided "as is". We work to keep it running and accurate but can't promise it will always be available or error-free.</li>
        <li>To the fullest extent the law allows, {C} isn't liable for indirect or consequential losses, or for injuries, disputes or losses at game nights, and our total liability to you is limited to the amount you paid us, if any, in the last 12 months.</li>
        <li>We may change the app or these terms. If we make an important change, we'll update the date above and let you know in the app.</li>
      </ul>

      <H>Contact</H>
      <p>
        Questions about these terms: <Mail />. See also our{" "}
        <Link to="/privacy" className="font-semibold text-royal">
          Privacy Policy
        </Link>
        .
      </p>
    </Shell>
  );
}

export function PrivacyPage() {
  return (
    <Shell title="Privacy Policy">
      <p>
        This policy explains what {P} collects, why, and the choices you have. {P} is operated by {C}. We collect only
        what's needed to run game nights, and we don't sell your information.
      </p>

      <H>What we collect</H>
      <ul>
        <li><b>Profile:</b> your first and last name, email, phone number, date of birth, gender, playing level and (optionally) your Playtomic level, your tennis level, your Instagram name, who invited you and a profile photo. Your tennis level and who invited you are only seen by you and the people who run the app. The photo is cropped and shrunk on your phone, so its location and other hidden details never reach us.</li>
        <li><b>Game nights:</b> which nights you sign up for, check-ins, partners, scores, results and standings.</li>
        <li><b>Photos from a night:</b> pictures you choose to add once a night is over. They are shrunk on your phone, so their location and other hidden details never reach us.</li>
        <li><b>Payments:</b> where a night tracks payments, whether you've marked yours sent and whether it was confirmed, with the amount and payment code. We never see or store bank or card details.</li>
        <li><b>Messages:</b> a log of the reminders we send you and whether they were delivered or read.</li>
        <li><b>Technical:</b> sign-in sessions and basic logs (such as IP address and browser) to keep the app secure and working.</li>
      </ul>

      <H>How we use it</H>
      <ul>
        <li>To sign you in and keep your account secure.</li>
        <li>To know whether you're an adult: that's why we ask you to confirm your date of birth. You need to give it to finish your profile.</li>
        <li>To run game nights: spots, waitlists, balanced pairings by level and gender, scores and standings.</li>
        <li>To send you sign-in codes, game reminders, sign-up confirmations, waitlist updates, and payment reminders and confirmations by text, WhatsApp or email.</li>
        <li>To tell you when a new game opens, by WhatsApp, SMS or email, only in the ways you turned on. We keep your answers and when you gave them.</li>
        <li>To fix problems and improve the app.</li>
      </ul>

      <H>Who can see it</H>
      <ul>
        <li><b>Other players</b> see your name and your games, scores and standings on nights you play, and can open your profile.</li>
        <li><b>Anyone with the link to your profile</b>, signed in or not, sees a small public version: your first name and last initial, your points, games and share of games won, the nights you played with their dates and your results, and your photo only if you turn that on. It never shows the nights you're signed up for.</li>
        <li><b>Your full profile</b> can only be opened by people who are signed in with a finished profile of their own, by tapping your name or with its link. It shows your first name and last initial, your playing level, a drawing of a woman or a man, your points, games and past nights, and the nights you're signed up for. Your birthday (day and month, with your zodiac sign) and your Instagram name are on it too, unless you hide them. You can do that any time in the menu, under Edit my details.</li>
        <li><b>Your photo</b>, if you add one, is only shown to signed-in players on the same nights as you and to organizers. It is not public unless you turn on "Show my photo to everyone" under Edit my details, and you can turn that off again any time.</li>
        <li><b>Photos from a night</b> are only shown to signed-in people who had a place in that night and to organizers, with the first name of whoever added them. They are never public.</li>
        <li><b>Organizers</b> of a night you join also see your level, gender and phone number, to run the night and contact you.</li>
        <li>
          <b>Your mobile number and your agreement to get texts</b> are never sold, or shared with third parties or affiliates
          for their marketing. Only the providers that deliver our messages get your number.
        </li>
        <li>Your birth year, email and phone number are never shown to other players.</li>
      </ul>

      <H>Services we use</H>
      <p>
        We use a few providers that process data on our behalf, only to run {P}: Cloudflare (hosting and database), Twilio
        (sign-in codes and other texts), Meta's WhatsApp Business Platform (WhatsApp reminders) and Nightmail and Resend (emailed
        codes and game emails). Each handles your data under its own privacy terms. We may also share information if the law requires it.
      </p>

      <H>How long we keep it</H>
      <p>
        We keep your account and game history while your account is active, so results and standings stay complete. When you
        ask us to delete your account, we delete your profile and contact details. Scores from nights already played may be
        kept without your contact details, so other players' standings stay correct. Photos you added to a night stay with it,
        without your name, unless you delete them first or ask us to.
      </p>

      <H>Your choices</H>
      <ul>
        <li>Edit your profile, choose whether other players see your birthday and Instagram, or change or remove your photo, any time from your name at the top of the app.</li>
        <li>Delete a photo you added to a night any time by opening it. To take down a photo of you that someone else added, ask the organizer or email us.</li>
        <li>Choose what we send you, and whether it comes by WhatsApp, SMS or email, in the menu under Edit my details, Notifications.</li>
        <li>Stop all texts by replying STOP.</li>
        <li>Ask for a copy of your data, a correction or deletion by emailing <Mail />. We'll respond within 30 days.</li>
      </ul>

      <H>Children</H>
      <p>
        {P} isn't meant for children under 13, and we don't knowingly collect their information. If you think a child under
        13 has signed up, email us and we'll delete the account.
      </p>

      <H>Changes and contact</H>
      <p>
        If we change this policy, we'll update the date above and let you know in the app for important changes. Questions:{" "}
        <Mail />. See also our{" "}
        <Link to="/terms" className="font-semibold text-royal">
          Terms of Service
        </Link>
        .
      </p>
    </Shell>
  );
}
