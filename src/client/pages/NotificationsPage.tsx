import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { Card, cls, ErrorNote, PageSpinner } from "../components/ui";
import { NOTIFY_WAYS, TEXTS_CONSENT } from "../../shared/gameTexts";
import { ACCOUNT_TEXTS_CONSENT, NOTIFY_TOPICS, WAY_LABEL, prefKey, wants } from "../../shared/notify";
import { realEmail } from "../../shared/phone";
import type { UserInfo } from "../../shared/types";
import { Api, useLoad } from "../lib/api";

/** What the app sends this person, and how: one switch each, saved as it's tapped. */
export function NotificationsPage() {
  const { data, error, loading } = useLoad(() => Api.profile(), []);
  if (loading && !data) return <PageSpinner />;
  if (error || !data) return <ErrorNote message={error ?? "Couldn't load your settings"} />;
  return <Switches user={data.user} smsReady={data.smsReady} />;
}

function Switches({ user, smsReady }: { user: UserInfo; smsReady: boolean }) {
  const [news, setNews] = useState({ gameWhatsapp: user.gameWhatsapp === true, gameTexts: user.gameTexts === true, gameEmail: user.gameEmail === true });
  const [prefs, setPrefs] = useState(user.notify);
  const [problem, setProblem] = useState<string | null>(null);
  const [resent, setResent] = useState<string | null>(null);
  const email = realEmail(user.email);

  /** Shown at once, put back if it couldn't be saved. */
  const save = async (show: (on: boolean) => void, on: boolean, send: () => Promise<unknown>) => {
    setProblem(null);
    show(on);
    try {
      await send();
    } catch (e) {
      show(!on);
      setProblem((e as Error).message);
    }
  };
  const texts = news.gameTexts || NOTIFY_TOPICS.some((t) => (t.ways as readonly string[]).includes("sms") && wants(prefs, t.key, "sms"));
  const emails = NOTIFY_TOPICS.some((t) => (t.ways as readonly string[]).includes("email") && wants(prefs, t.key, "email"));
  const silent = NOTIFY_TOPICS[0].ways.every((w) => !wants(prefs, "status", w));

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div>
        <Link to="/profile" className="text-xs font-bold uppercase tracking-wider text-muted hover:text-royal">
          <Icon name="back" /> My details
        </Link>
        <h1 className="text-2xl font-black tracking-tight text-navy">Notifications</h1>
        <p className="text-[15px] text-help">We use WhatsApp first. Email is a backup, for when WhatsApp is off or can't reach you, and for a few confirmations. Changes save as you tap.</p>
      </div>
      <ErrorNote message={problem} />

      <Topic label="Game invites" detail="When a new game opens for sign-up, usually 1 or 2 a week.">
        {NOTIFY_WAYS.map((w) => (
          <Toggle
            key={w.key}
            topic="Game invites"
            label={w.label}
            on={news[w.key]}
            onChange={(on) => void save((v) => setNews((n) => ({ ...n, [w.key]: v })), on, () => Api.saveAnswers({ [w.key]: on, asked: ["texts"] }))}
          />
        ))}
      </Topic>
      {news.gameEmail && !user.gameEmailConfirmed && (
        <p className="px-1 text-sm text-help">
          {email ? (
            <>
              To get new games by email, tap the link we sent to <b className="break-all text-navy">{email}</b>.{" "}
              {resent ?? (
                <button
                  type="button"
                  className="font-bold text-royal"
                  onClick={() => void Api.resendGameEmail().then(() => setResent("Sent again."), (e: Error) => setResent(e.message))}
                >
                  Send it again
                </button>
              )}
            </>
          ) : (
            <NoEmail />
          )}
        </p>
      )}

      {NOTIFY_TOPICS.map((t) => (
        <Topic key={t.key} label={t.label} detail={t.detail}>
          {t.ways.map((way) => (
            <Toggle
              key={way}
              topic={t.label}
              label={WAY_LABEL[way]}
              on={wants(prefs, t.key, way)}
              onChange={(on) => void save((v) => setPrefs((p) => ({ ...p, [prefKey(t.key, way)]: v })), on, () => Api.setNotification(t.key, way, on))}
            />
          ))}
        </Topic>
      ))}

      <div className="space-y-2 px-1 text-sm text-help">
        {silent && <p className="font-semibold text-amber-dark">With "Your spot" off, check the app to see if you got in.</p>}
        {emails && !(email && user.emailVerified) && (
          <p>
            <NoEmail />
          </p>
        )}
        {texts && !user.phoneVerified && (
          <p>
            <Link to="/activate?required=1&next=%2Fapp%2Fnotifications" className="font-bold text-royal">
              Confirm your phone number
            </Link>{" "}
            so we can text it.
          </p>
        )}
        {texts && !smsReady && <p className="font-semibold text-navy">SMS isn't running yet. Yours will start by itself once it is.</p>}
        {texts && <p>If you ever replied STOP to us, text START to that number too.</p>}
        <p>Sign-in codes, and links you ask for, always reach you.</p>
        <p>
          <b className="text-navy">If you turn on SMS for game invites:</b> {TEXTS_CONSENT}
        </p>
        <p>
          <b className="text-navy">If you turn on SMS for your spot or payments:</b> {ACCOUNT_TEXTS_CONSENT}{" "}
          <Link to="/terms" target="_blank" className="font-semibold text-navy underline">
            Terms
          </Link>{" "}
          and{" "}
          <Link to="/privacy" target="_blank" className="font-semibold text-navy underline">
            Privacy Policy
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

const NoEmail = () => (
  <>
    <Link to="/activate?required=1&next=%2Fapp%2Fnotifications" className="font-bold text-royal">
      Add and confirm your email
    </Link>{" "}
    so we can write to you.
  </>
);

function Topic({ label, detail, children }: { label: string; detail: string; children: React.ReactNode }) {
  return (
    <Card className="p-4">
      <h2 className="font-bold text-navy">{label}</h2>
      <p className="mb-3 text-sm text-help">{detail}</p>
      <div role="group" aria-label={label} className="grid grid-cols-3 gap-2">
        {children}
      </div>
    </Card>
  );
}

function Toggle({ topic, label, on, onChange }: { topic: string; label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${topic}: ${label}`}
      onClick={() => onChange(!on)}
      className={cls("flex min-h-[4.5rem] flex-col items-center justify-center gap-2 rounded-2xl border-2 text-sm font-bold text-navy", on ? "border-royal bg-sky-soft" : "border-line bg-white")}
    >
      {label}
      <span aria-hidden="true" className={cls("flex h-6 w-11 items-center rounded-full p-0.5 transition-colors", on ? "justify-end bg-royal" : "justify-start bg-line-strong")}>
        <span className="size-5 rounded-full bg-white shadow-sm" />
      </span>
    </button>
  );
}
