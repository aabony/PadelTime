import { NightStrip, inviteCode } from "../components/NightStrip";
import { Icon } from "../components/Icon";
import { useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { authClient } from "../lib/auth";
import { Api, useLoad } from "../lib/api";
import { Button, ErrorNote, PageSpinner } from "../components/ui";
import { BigField, BigFieldGroup, BigInput } from "../components/bigForm";
import { GenderToggle } from "../components/GenderSelect";
import { PhoneField } from "../components/PhoneField";
import { EmailAdder } from "../components/EmailAdder";
import { PhotoPicker } from "../components/PhotoPicker";
import { GameNotify, HeardFromQuestion, InstagramQuestion, DOB_HINT, ShowSwitch, TennisQuestion, birthdayDetail } from "../components/ExtraQuestions";
import { LevelToggle } from "../components/LevelSelect";
import { Logo } from "../App";
import { contactToConfirm } from "../../shared/activate";
import { formatPhone, isPhoneAccountEmail, realEmail } from "../../shared/phone";
import { PLAYTOMIC_MAX, PLAYTOMIC_MIN, listWords, missingProfileFields, namesFromLegacy, profileStage, validateProfile } from "../../shared/profile";
import type { ProfileStage } from "../../shared/profile";
import type { Gender } from "../../shared/genders";
import type { UserInfo } from "../../shared/types";

// The player profile — asked once, right after the first sign-in code, and
// editable any time from the header. `?next=` says where to go once it's saved
// (the join page that sent us here, or the home screen).

/** Only ever land on our own paths. */
export function safeNext(raw: string | null, fallback: string): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : fallback;
}

export function ProfilePage() {
  const { data: session, isPending } = authClient.useSession();
  const [params] = useSearchParams();
  // The bare /profile link (organizers send it out) comes back from sign-in as its own `next`: that means home.
  const asked = params.get("next");
  const next = asked && /^\/profile(\?|$)/.test(asked) ? null : asked;
  if (isPending) return <PageSpinner />;
  if (!session) {
    const here = `/profile${next ? `?next=${encodeURIComponent(next)}` : ""}`;
    return <Navigate to={`/login?next=${encodeURIComponent(here)}`} replace />;
  }
  return <ProfileScreen next={next} />;
}

function ProfileScreen({ next }: { next: string | null }) {
  const { data, error, loading } = useLoad(() => Api.profile(), []);
  const { data: page } = useLoad(() => Api.myPage(), []);
  if (loading) return <PageSpinner />;
  if (error || !data) return <ErrorNote message={error ?? "Couldn't load your profile"} />;
  return (
    <div className="min-h-dvh bg-canvas pb-44">
      {/* Signing up from a night's link: which night this is for, as on the screens before. */}
      <NightStrip next={next} />
      <div className="mx-auto w-full max-w-sm px-4 pt-6">
        {!inviteCode(next) && (
          <div className="mb-6 flex justify-center">
            <Logo to={data.user.profileComplete ? "/app" : "/"} />
          </div>
        )}
        <ProfileForm user={data.user} next={next} />
        {data.user.profileComplete && page && (
          <Link to={page.path} className="mt-4 flex min-h-11 items-center justify-center gap-1.5 font-bold text-royal hover:text-royal-dark">
            <Icon name="trophy" /> See and share my profile
          </Link>
        )}
      </div>
    </div>
  );
}

const HEADING: Record<ProfileStage, string> = { new: "Finish signing up", check: "Check your details", done: "Your profile" };
const INTRO: Record<ProfileStage, string> = {
  new: "A few details so the organizer can put you on the right court. You only do this once.",
  check: "The organizer set up your account. Make sure your name is spelled right, then add what's missing. You only do this once.",
  done: "What the organizer needs for the draw, and what other players see on your profile.",
};

export function ProfileForm({ user, next }: { user: UserInfo; next: string | null }) {
  const stage = profileStage(user);
  const firstTime = stage !== "done";
  const [photo, setPhoto] = useState(user.photo);
  const [email, setEmail] = useState(user.email);
  // An account from before this form has a display name only: start from it rather than a blank.
  const known = namesFromLegacy(user.name, user.email);
  const [form, setForm] = useState({
    firstName: user.firstName ?? known.firstName,
    lastName: user.lastName ?? known.lastName,
    phone: user.phone ?? "",
    dob: user.dob ?? "",
    gender: user.gender as Gender | null,
    level: user.level,
    playtomicLevel: user.playtomicLevel == null ? "" : String(user.playtomicLevel),
  });
  const [extras, setExtras] = useState({
    playsTennis: user.playsTennis,
    ntrp: user.ntrp,
    instagram: user.instagram ?? "",
    heardFrom: user.heardFrom ?? "",
    // Shown unless they turned it off.
    showBirthday: user.showBirthday ?? true,
    showInstagram: user.showInstagram ?? true,
    // Off until they turn it on.
    gameWhatsapp: user.gameWhatsapp ?? false,
    gameTexts: user.gameTexts ?? false,
    gameEmail: user.gameEmail ?? false,
    // The other way around: private unless they turn it on.
    publicPhoto: user.publicPhoto ?? false,
  });
  const setExtra = (change: Partial<typeof extras>) => {
    setError(null);
    setExtras((x) => ({ ...x, ...change }));
  };
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 2500);
    return () => clearTimeout(t);
  }, [saved]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    // Same rules as the server, so the message arrives without a round trip.
    const check = validateProfile(form);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setBusy(true);
    try {
      const res = await Api.saveProfile(firstTime ? form : { ...form, ...extras });
      // Better Auth caches the user in the cookie for a few minutes; refresh
      // it so the header shows the new name straight away.
      await authClient.updateUser({ name: res.user.name });
      if (firstTime || next) {
        // A full page load so the app boots with the fresh session + profile.
        const to = safeNext(next, "/app");
        // Signing up ends with the way in they didn't use: a code to their email, or to their number.
        window.location.replace(firstTime && contactToConfirm(res.user) ? `/activate?required=1&next=${encodeURIComponent(to)}` : to);
        return;
      }
      setSaved(true);
    } catch (e2) {
      setError((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  /** Required details still empty in the form as it is now. */
  const missing = missingProfileFields({ ...form, firstName: form.firstName.trim(), lastName: form.lastName.trim(), playtomicLevel: null });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setError(null); // the message was about the previous attempt
    setForm((f) => ({ ...f, [key]: value }));
  };

  return (
    <div>
      <h1 className="mb-1 text-2xl font-black tracking-tight text-navy">{HEADING[stage]}</h1>
      <p className="mb-6 text-[15px] text-help">{INTRO[stage]}</p>
      <PhotoPicker name={`${form.firstName} ${form.lastName}`} photo={photo} onChange={setPhoto} isPublic={!firstTime && extras.publicPhoto} />
      <form className="space-y-5" onSubmit={submit} noValidate>
        {!firstTime && photo && (
          <ShowSwitch label="Show my photo to everyone" detail="On the page people see when you share your profile link, without signing in." on={extras.publicPhoto} onChange={(publicPhoto) => setExtra({ publicPhoto })} />
        )}
        <div className="grid grid-cols-2 gap-3">
          <BigField label="First name">
            <BigInput value={form.firstName} onChange={(e) => set("firstName", e.target.value)} placeholder="Paula" autoComplete="given-name" required autoFocus={stage === "new"} />
          </BigField>
          <BigField label="Last name">
            <BigInput value={form.lastName} onChange={(e) => set("lastName", e.target.value)} placeholder="Rivera" autoComplete="family-name" required />
          </BigField>
        </div>
        {isPhoneAccountEmail(email) ? (
          <>
            <BigField label="Phone" hint="How you sign in. Your codes are texted here.">
              <BigInput value={formatPhone(form.phone)} readOnly />
            </BigField>
            {/* Signing up, it's the next step instead. */}
            {!firstTime && <EmailAdder onAdded={setEmail} />}
          </>
        ) : (
          <>
            <BigField label="Email">
              <BigInput value={email} readOnly />
            </BigField>
            <BigFieldGroup label="Phone" hint="So the organizer can reach you on the night. You can also sign in with it.">
              <PhoneField big value={form.phone} onChange={(phone) => set("phone", phone)} autoComplete="tel-national" required />
            </BigFieldGroup>
          </>
        )}
        <BigFieldGroup label="I am a">
          <GenderToggle big value={form.gender} onChange={(gender) => set("gender", gender)} />
        </BigFieldGroup>
        <BigField label="Date of birth" hint={firstTime ? DOB_HINT : undefined}>
          <BigInput type="date" value={form.dob} onChange={(e) => set("dob", e.target.value)} autoComplete="bday" required max={new Date().toISOString().slice(0, 10)} />
        </BigField>
        {!firstTime && (
          <ShowSwitch label="Show my birthday on my profile" detail={birthdayDetail(form.dob)} on={extras.showBirthday} onChange={(showBirthday) => setExtra({ showBirthday })} />
        )}
        <BigFieldGroup
          label="My level"
          hint="The organizer uses it for the draw. Signed-in players also see it on your profile."
        >
          <LevelToggle layout="big" value={form.level} onChange={(level) => set("level", level)} />
        </BigFieldGroup>
        <BigField label="Playtomic level (optional)" hint={`The number on your Playtomic profile, ${PLAYTOMIC_MIN} to ${PLAYTOMIC_MAX}.`}>
          <BigInput
            type="number"
            inputMode="decimal"
            step="0.1"
            min={PLAYTOMIC_MIN}
            max={PLAYTOMIC_MAX}
            value={form.playtomicLevel}
            onChange={(e) => set("playtomicLevel", e.target.value)}
            placeholder="e.g. 3.5"
          />
        </BigField>
        {/* Not while signing up: that form stays short, and the home screen asks these afterwards. */}
        {!firstTime && (
          <>
            <TennisQuestion value={extras} onChange={setExtra} />
            <InstagramQuestion value={extras.instagram} onChange={(instagram) => setExtra({ instagram })} />
            {extras.instagram.trim() && (
              <ShowSwitch label="Show my Instagram on my profile" detail="For signed-in players only." on={extras.showInstagram} onChange={(showInstagram) => setExtra({ showInstagram })} />
            )}
            <HeardFromQuestion value={extras.heardFrom} onChange={(heardFrom) => setExtra({ heardFrom })} />
            <GameNotify value={extras} email={{ address: realEmail(user.email), confirmed: user.gameEmailConfirmed }} onChange={({ gameWhatsapp, gameTexts, gameEmail }) => setExtra({ gameWhatsapp: gameWhatsapp === true, gameTexts: gameTexts === true, gameEmail: gameEmail === true })} />
          </>
        )}
        {!firstTime && (
          <p className="text-center text-sm">
            <Link to={safeNext(next, "/app")} className="font-semibold text-muted hover:text-royal">
              <Icon name="back" /> Back
            </Link>
          </p>
        )}
        {/* Always in reach, with what's left to fill in. */}
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <div className="mx-auto max-w-sm space-y-2">
            {firstTime && missing.length > 0 && (
              <p className="text-center text-sm text-help" data-testid="still-missing">
                Still needed: <b className="text-navy">{listWords(missing)}</b>
              </p>
            )}
            <ErrorNote message={error} />
            <Button className="w-full" size="lg" busy={busy} type="submit">
              {stage === "check" ? "That's me, save" : firstTime ? "Let's play" : saved ? "Saved" : "Save changes"}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
