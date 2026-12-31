import { useState } from "react";
import { activateSteps, contactToConfirm, isRequired } from "../../shared/activate";
import type { ActivateQuestion, ActivateStep, ActivateStepId } from "../../shared/activate";
import type { Gender } from "../../shared/genders";
import { namesFromLegacy, profileStage } from "../../shared/profile";
import type { UserInfo } from "../../shared/types";
import { Api } from "../lib/api";
import { authClient } from "../lib/auth";
import { ContactStep } from "./ContactStep";
import { BigField, BigFieldGroup, BigInput } from "./bigForm";
import { HeardFromQuestion, InstagramQuestion, ShowSwitch, TennisQuestion, birthdayDetail } from "./ExtraQuestions";
import { GenderToggle } from "./GenderSelect";
import { Icon } from "./Icon";
import { LevelToggle } from "./LevelSelect";
import { PhotoPicker } from "./PhotoPicker";
import { Button, ErrorNote, Modal, ProgressBar } from "./ui";

const LATER = "bhpadel.activateLater";

/** The heading of a step, worded for what's actually being asked. */
function heading(step: ActivateStep, organizerSetUp: boolean): { title: string; intro?: string } {
  const has = (q: ActivateQuestion) => step.questions.includes(q);
  const titles: Record<ActivateStepId, string> = {
    contact: "", // ContactStep has its own
    photo: has("photo") ? "Add your photo" : "Stay in touch",
    about: step.questions.some(isRequired) ? "About you" : "How you found us",
    game: "Your game",
    sharing: "What other players see",
  };
  return {
    title: titles[step.id],
    intro: step.id === "sharing" ? "Players can now open each other's profile. It's only for people signed in to the app. Turn off anything you'd rather keep to yourself." : step.id === "about" && has("name") && organizerSetUp ? "The organizer set up your account. Make sure your name is right." : undefined,
  };
}

/**
 * "Activate your profile": a few short steps with only what this
 * player's profile lacks. Each step is saved as they leave it. It can be put
 * off only while nothing required is missing.
 */
export function ActivateDialog({
  user,
  steps,
  onDone,
  onLater,
}: {
  user: UserInfo;
  /** From activateSteps; fixed while the dialog is open. */
  steps: ActivateStep[];
  onDone: () => void;
  onLater: () => void;
}) {
  const known = namesFromLegacy(user.name, user.email);
  const [at, setAt] = useState(0);
  const [photo, setPhoto] = useState(user.photo);
  const [form, setForm] = useState({
    firstName: user.firstName ?? known.firstName,
    lastName: user.lastName ?? known.lastName,
    gender: user.gender as Gender | null,
    dob: user.dob ?? "",
    level: user.level,
    playsTennis: user.playsTennis,
    ntrp: user.ntrp,
    instagram: user.instagram ?? "",
    heardFrom: user.heardFrom ?? "",
    // On to start with, and nothing is shown until this step is saved.
    showBirthday: user.showBirthday ?? true,
    showInstagram: user.showInstagram ?? true,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const step = steps[at];
  const last = at === steps.length - 1;
  const has = (q: ActivateQuestion) => step.questions.includes(q);
  const { title, intro } = heading(step, profileStage(user) === "check");
  const required = step.questions.some(isRequired);
  const mustFinish = steps.some((s) => s.questions.some(isRequired));

  const set = (change: Partial<typeof form>) => {
    setError(null); // the message was about the previous attempt
    setForm((f) => ({ ...f, ...change }));
  };

  /** What this step sends: the answers to its own questions. The photo saves itself. */
  const answers = (): Record<string, unknown> => ({
    ...(has("name") && { firstName: form.firstName, lastName: form.lastName }),
    ...(has("gender") && { gender: form.gender }),
    ...(has("dob") && { dob: form.dob }),
    ...(has("level") && { level: form.level }),
    ...(has("tennis") && { playsTennis: form.playsTennis, ntrp: form.ntrp }),
    ...(has("instagram") && { instagram: form.instagram }),
    ...(has("heardFrom") && { heardFrom: form.heardFrom }),
    ...(has("sharing") && { showBirthday: form.showBirthday, ...(form.instagram.trim() && { showInstagram: form.showInstagram }) }),
  });
  const answered =
    required ||
    has("sharing") ||
    (has("photo") && !!photo) ||
    (has("instagram") && !!form.instagram.trim()) ||
    (has("heardFrom") && !!form.heardFrom.trim()) ||
    (has("tennis") && form.playsTennis != null);

  const forward = () => (last ? onDone() : setAt(at + 1));
  const next = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { user: saved } = await Api.saveAnswers({ ...answers(), asked: step.questions });
      // The sign-in cookie holds a copy of the name for a few minutes: refresh it so the header follows. It's saved either way.
      if (has("name")) await authClient.updateUser({ name: saved.name }).catch(() => {});
      forward();
    } catch (e2) {
      setError((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const progress = steps.length > 1 && (
    <div className="mb-5 flex items-center gap-3 text-sm font-semibold text-help">
      <ProgressBar value={at + 1} max={steps.length} className="flex-1" />
      {at + 1} of {steps.length}
    </div>
  );
  if (step.id === "contact") {
    return (
      <Modal key="contact" open sheet stay title="Activate your profile">
        {progress}
        <ContactStep
          user={user}
          contact={contactToConfirm(user) ?? "email"}
          onDone={forward}
          onLater={() => {
            putOffForNow(user.id);
            forward();
          }}
        />
      </Modal>
    );
  }
  return (
    <Modal key={step.id} open sheet stay title="Activate your profile" onClose={mustFinish ? undefined : onLater}>
      <form onSubmit={next} noValidate data-testid={`activate-${step.id}`}>
        {progress}
        <h4 className="text-2xl font-black tracking-tight text-navy">{title}</h4>
        {intro && <p className="mt-1 text-[15px] text-help">{intro}</p>}
        <div className="mt-5 space-y-5">
          {has("photo") && <PhotoPicker big name={`${form.firstName} ${form.lastName}`} photo={photo} onChange={setPhoto} />}
          {has("instagram") && <InstagramQuestion value={form.instagram} onChange={(instagram) => set({ instagram })} />}
          {has("name") && (
            <div className="grid grid-cols-2 gap-3">
              <BigField label="First name">
                <BigInput value={form.firstName} onChange={(e) => set({ firstName: e.target.value })} autoComplete="given-name" required />
              </BigField>
              <BigField label="Last name">
                <BigInput value={form.lastName} onChange={(e) => set({ lastName: e.target.value })} autoComplete="family-name" required />
              </BigField>
            </div>
          )}
          {has("gender") && (
            <BigFieldGroup label="I am a">
              <GenderToggle big value={form.gender} onChange={(gender) => set({ gender })} />
            </BigFieldGroup>
          )}
          {has("dob") && (
            <BigField label="Date of birth">
              <BigInput type="date" value={form.dob} onChange={(e) => set({ dob: e.target.value })} autoComplete="bday" required max={new Date().toISOString().slice(0, 10)} />
            </BigField>
          )}
          {has("heardFrom") && <HeardFromQuestion value={form.heardFrom} onChange={(heardFrom) => set({ heardFrom })} />}
          {has("level") && (
            <BigFieldGroup label="My level" hint="The organizer uses it for the draw. Signed-in players also see it on your profile.">
              <LevelToggle layout="big" value={form.level} onChange={(level) => set({ level })} />
            </BigFieldGroup>
          )}
          {has("sharing") && (
            <div className="space-y-3">
              <ShowSwitch label="Birthday and zodiac sign" detail={birthdayDetail(form.dob)} on={form.showBirthday} onChange={(showBirthday) => set({ showBirthday })} />
              {form.instagram.trim() && (
                <ShowSwitch label="Instagram" detail={`@${form.instagram.trim().replace(/^@/, "")}`} on={form.showInstagram} onChange={(showInstagram) => set({ showInstagram })} />
              )}
              <p className="text-sm text-help">Your profile also has your first name, last initial, level, scores and nights. Your phone, email and birth year are never on it. You can change this any time in the menu, under Edit my details.</p>
            </div>
          )}
          {has("tennis") && <TennisQuestion value={form} onChange={set} />}
        </div>
        {/* Always in reach, however long the step is. */}
        <div className="sticky -bottom-[max(1.25rem,env(safe-area-inset-bottom))] -mx-4 -mb-[max(1.25rem,env(safe-area-inset-bottom))] mt-6 space-y-2 bg-white px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 sm:-bottom-5 sm:-mx-5 sm:-mb-5 sm:px-5 sm:pb-5">
          <ErrorNote message={error} />
          <div className="flex items-center gap-2">
            {at > 0 && steps[at - 1].id !== "contact" && (
              <Button type="button" variant="subtle" size="lg" aria-label="Back" disabled={busy} onClick={() => setAt(at - 1)}>
                <Icon name="back" />
              </Button>
            )}
            {/* One button: with nothing filled in on an optional step, it says what pressing it does. */}
            <Button className="flex-1" size="lg" type="submit" busy={busy} variant={answered ? "primary" : "outline"}>
              {!answered ? "Skip this" : last ? "Finish" : "Next"}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

/** Opens by itself on the home screen for a player with something left to answer. */
export function ActivateOnHome({ user, onDone }: { user: UserInfo; onDone: () => void }) {
  const [steps] = useState(() => activateSteps(user));
  const [open, setOpen] = useState(() => steps.length > 0 && (!user.profileComplete || !putOff(user.id)));
  if (!open) return null;
  return (
    <ActivateDialog
      user={user}
      steps={steps}
      onDone={() => {
        setOpen(false);
        onDone();
      }}
      onLater={() => {
        setOpen(false);
        putOffForNow(user.id);
      }}
    />
  );
}

function putOffForNow(userId: string) {
  try {
    sessionStorage.setItem(LATER, userId);
  } catch {
    // storage is blocked: it opens again the next time they come home
  }
}

/** Closed earlier in this visit; it comes back on the next one. */
function putOff(userId: string): boolean {
  try {
    return sessionStorage.getItem(LATER) === userId;
  } catch {
    return false;
  }
}
