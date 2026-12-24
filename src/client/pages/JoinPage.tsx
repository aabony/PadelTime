import { useEffect, useRef, useState } from "react";
import { isNewbie } from "../../shared/levels";
import { Link, useNavigate, useParams } from "react-router-dom";
import { authClient } from "../lib/auth";
import { Api, useLoad } from "../lib/api";
import { fmtTimeRange } from "../lib/format";
import { Badge, Button, Card, ErrorNote, InfoRow, PageSpinner, ProgressBar, StatCell } from "../components/ui";
import { Logo } from "../App";
import { statusTone } from "./Home";
import { blurbFor, formatMeta } from "../../shared/formatMeta";
import { NIGHT_TYPES, nightTypeOf } from "../../shared/nightTypes";
import { GenderToggle } from "../components/GenderSelect";
import { LevelToggle } from "../components/LevelSelect";
import { money } from "../../shared/payments";
import { StandingsTable } from "../components/StandingsTable";
import type { Gender } from "../../shared/genders";

/** The night is over: the podium and the final table, for anyone with the link. */
function FinalResults({ code }: { code: string }) {
  const { data } = useLoad(() => Api.results(code), [code]);
  if (!data) return null;
  const table = (data.teamStandings ?? data.standings).filter((r) => r.played > 0);
  const podium = table.filter((r) => r.ranked).slice(0, 3);
  return (
    <Card className="mt-4">
      <h3 className="text-lg font-black text-navy">🏆 Final results</h3>
      {podium.length > 0 && (
        <p className="mb-2 mt-1 text-sm font-semibold text-ink">
          {podium.map((r, i) => `${["🥇", "🥈", "🥉"][i]} ${r.name} ${r.points}`).join("  ·  ")}
        </p>
      )}
      <StandingsTable standings={table} compact />
      {data.beginnerStandings && data.beginnerStandings.some((r) => r.played > 0) && (
        <>
          <h4 className="mt-4 mb-1 text-sm font-black text-navy">🌱 Beginner court</h4>
          <StandingsTable standings={data.beginnerStandings.filter((r) => r.played > 0)} compact />
        </>
      )}
    </Card>
  );
}

/**
 * "I tapped Register to join on this night": kept in this browser tab while they sign up, and
 * used once. Not in the address, so a link someone shares can never join anybody by itself.
 */
const joinIntent = {
  key: (code: string) => `join-after-signup:${code}`,
  set(code: string) {
    try {
      sessionStorage.setItem(this.key(code), String(Date.now()));
    } catch {
      // No storage: they tap Join themselves when they come back.
    }
  },
  take(code: string): boolean {
    try {
      const at = Number(sessionStorage.getItem(this.key(code)));
      sessionStorage.removeItem(this.key(code));
      return at > 0 && Date.now() - at < 60 * 60 * 1000;
    } catch {
      return false;
    }
  },
};

export function JoinPage() {
  const { code = "" } = useParams();
  const { data: session, isPending } = authClient.useSession();
  const [joinErr, setJoinErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // undefined = untouched → fall back to what the server remembers
  const [genderPick, setGenderPick] = useState<Gender | null | undefined>(undefined);
  const [levelPick, setLevelPick] = useState<number | null | undefined>(undefined);
  // The price can depend on both, so it's asked for again when either changes.
  const { data, error, loading, reload } = useLoad(() => Api.joinInfo(code, { gender: genderPick, level: levelPick }), [code, genderPick, levelPick]);
  const navigate = useNavigate();
  /** With something to pay, straight on to the session's page, where they pay. Otherwise the invite shows they're in. */
  const afterJoin = (status: string) => {
    if (data?.charging && data.myPriceCents !== 0 && status !== "waitlist") navigate(`/app/sessions/${data.sessionId}`);
    else reload();
  };
  // Back from signing up: they already asked to join by tapping the button here, so finish the
  // job. Without this a new player fills in the whole form and still isn't on the list.
  const autoJoined = useRef(false);
  const autoJoin =
    !!session &&
    !!data &&
    data.myProfileComplete === true &&
    (!data.myStatus || data.myStatus === "dropped") &&
    data.status === "open"; // on a night being played, joining deals you in: that stays their own tap
  useEffect(() => {
    if (!autoJoin || autoJoined.current || !joinIntent.take(code)) return;
    autoJoined.current = true;
    setBusy("join");
    Api.join(code, { here: false, gender: data?.myGender ?? null, level: data?.myLevel ?? null })
      .then(({ status }) => afterJoin(status))
      .catch((e) => setJoinErr((e as Error).message))
      .finally(() => setBusy(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoJoin]);

  if (loading || isPending) return <PageSpinner />;

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setJoinErr(null);
    try {
      await fn();
      reload();
    } catch (e) {
      setJoinErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (error || !data) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
        <Card className="text-center">
          <p className="text-ink">{error ?? "Invite not found"}</p>
        </Card>
      </div>
    );
  }

  const spotsLeft = Math.max(0, data.maxPlayers - data.confirmedCount);
  const joined = !!data.myStatus && data.myStatus !== "dropped";
  const over = ["complete", "cancelled"].includes(data.status);
  const live = data.status === "active";
  const paused = data.status === "checkin" && data.roundsPlayed > 0;
  // While the game is on (check-in or live) joining can check you in on the spot.
  const playing = data.status === "checkin" || live;
  const nextRound = data.roundsPlayed + 1;

  const stageLabel = live
    ? `Live · round ${data.roundsPlayed}`
    : paused
      ? `Paused after ${data.roundsPlayed} round${data.roundsPlayed === 1 ? "" : "s"}`
      : data.status === "checkin"
        ? "Checking in now"
        : data.status === "open"
          ? "Open for signup"
          : data.status === "draft"
            ? "Not open yet"
            : data.status === "complete"
              ? "Finished"
              : "Cancelled";

  const gender = genderPick === undefined ? data.myGender : genderPick;
  const level = levelPick === undefined ? data.myLevel : levelPick;
  // The newbie cap: a Newbie signing up once those places are gone goes on the waitlist, like anyone on a full night.
  const newbiesFull = data.newbieSpotsLeft === 0 && isNewbie(level);
  const canGetIn = spotsLeft > 0 && !newbiesFull;
  const join = (here: boolean) =>
    act(here ? "here" : "join", async () => afterJoin((await Api.join(code, { here, gender, level })).status));
  const owes = data.myPaymentStatus === "unpaid";
  const pickLevel = (l: number | null) => {
    setLevelPick(l);
    if (joined) act("level", () => Api.setMyLevel(data.sessionId, l));
  };
  const pickGender = (g: Gender | null) => {
    setGenderPick(g);
    if (joined) act("gender", () => Api.setMyGender(data.sessionId, g));
  };
  const checkIn = () => act("here", () => Api.selfCheckin(data.sessionId));
  const openSession = () => navigate(`/app/sessions/${data.sessionId}`);

  return (
    <div className="min-h-dvh bg-canvas pb-32">
      <div className="mx-auto max-w-lg">
        <div className="court-banner relative h-40 sm:rounded-b-3xl">
          <div className="absolute left-4 top-4 inline-flex rounded-full bg-white px-3 py-1.5 shadow-md">
            <Logo to="/" />
          </div>
        </div>
        <div className="px-3">
          <Card className="relative -mt-14 shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-widest text-muted">
                {over ? "Padel night" : "You're invited"}
              </p>
              <Badge tone={statusTone(data.status)}>{stageLabel}</Badge>
            </div>
            <h1 className="mt-1 text-2xl font-black leading-tight text-navy">{data.name}</h1>
            {data.startsAt != null && (
              <p className="mt-1 text-sm text-muted">{fmtTimeRange(data.startsAt, data.durationMin)}</p>
            )}
            {data.venue && <p className="text-sm text-muted">📍 {data.venue}</p>}
            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-4">
              <StatCell label="Format" value={formatMeta(data.format).name} />
              <StatCell label="Points" value={data.pointsPerMatch} />
              <StatCell label="Courts" value={data.courts} />
            </div>
          </Card>

          {data.charging && !over && (
            <Card className="mt-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-black text-navy">Your price</h3>
                <p className="text-sm text-muted">
                  {data.myPriceCents == null
                    ? "You'll see it once you sign in"
                    : data.myPriceCents === 0
                      ? "Nothing to pay for this one"
                      : data.myPaymentStatus === "confirmed"
                        ? "Paid"
                        : data.myPaymentStatus === "sent"
                          ? "Payment sent"
                          : joined
                            ? "Not paid yet"
                            : "You pay the organizer after you join"}
                </p>
              </div>
              {data.myPriceCents != null && (
                <span className="tabular text-3xl font-black text-navy">{data.myPriceCents === 0 ? "Free" : money(data.myPriceCents)}</span>
              )}
            </Card>
          )}

          {data.status === "complete" && <FinalResults code={code} />}

          {playing && !joined && !over && (
            <Card className="mt-4 border-royal/30 bg-royal-soft/40">
              <p className="font-black text-navy">
                {live
                  ? "The game is already on — jump in."
                  : paused
                    ? "The game is paused between rounds."
                    : "Check-in is happening now."}
              </p>
              <p className="mt-1 text-sm text-ink">
                {live
                  ? `Round ${data.roundsPlayed} is on court. Join now and you're in the rotation from round ${nextRound} — the organizer sees you straight away.`
                  : `Join now and you're in the rotation from round ${nextRound}.`}
              </p>
            </Card>
          )}

          {!over && (
            <Card className="mt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-black text-navy">Players</h3>
                <span className="tabular text-sm font-bold text-navy">
                  {data.confirmedCount} <span className="font-medium text-muted">/ {data.maxPlayers}</span>
                </span>
              </div>
              <ProgressBar value={data.confirmedCount} max={data.maxPlayers} className="mt-3" />
              <p className="mt-2 text-xs text-muted">
                {spotsLeft > 0
                  ? `${spotsLeft} spot${spotsLeft === 1 ? "" : "s"} left`
                  : "Full — new joins go on the waitlist"}
                {data.waitlistCount > 0 && ` · ${data.waitlistCount} waitlisted`}
              </p>
              {data.newbieSpotsLeft != null && (
                <p className="mt-1 text-xs text-muted" data-testid="newbie-spots-left">
                  🌱{" "}
                  {data.newbieSpotsLeft > 0
                    ? `${data.newbieSpotsLeft} newbie spot${data.newbieSpotsLeft === 1 ? "" : "s"} left`
                    : "Newbie spots are full — a Newbie joining now goes on the waitlist"}
                </p>
              )}
            </Card>
          )}

          {!over && joined && data.fixedTeams && (
            <Card className="mt-4">
              <h3 className="text-lg font-black text-navy">🤝 Your partner</h3>
              <p className="text-sm text-muted">
                {data.myPartner ? (
                  <>
                    You play with <b className="text-navy">{data.myPartner}</b> all night.
                  </>
                ) : (
                  `Teams stay together all night. The organizer pairs you, or you're paired when the ${data.roundsPlayed > 0 ? "next" : "first"} round is dealt.`
                )}
              </p>
            </Card>
          )}

          {!over && session && data.mixedPairs && (
            <Card className="mt-4">
              <h3 className="text-lg font-black text-navy">You are…</h3>
              <p className="mb-3 text-xs text-muted">
                Mixed pairs night: every team is one woman + one man, so the draw needs to know.
              </p>
              <GenderToggle value={gender} busy={busy === "gender"} onChange={pickGender} />
            </Card>
          )}

          {/* Signed out, the sign-up form asks for the level: asking here too would lose the answer. */}
          {!over && session && (
            <Card className="mt-4">
              <h3 className="text-lg font-black text-navy">Your level</h3>
              <p className="mb-3 text-xs text-muted">Only you and the organizer see it.</p>
              <LevelToggle value={level} busy={busy === "level"} onChange={pickLevel} />
            </Card>
          )}

          {!over && (
            <Card className="mt-4">
              <h3 className="mb-1 text-lg font-black text-navy">How it works</h3>
              <div className="divide-y divide-line">
                {(() => {
                  const t = nightTypeOf(data);
                  return t ? (
                    <InfoRow icon={NIGHT_TYPES[t].emoji}>
                      <b>{NIGHT_TYPES[t].name}</b> — {NIGHT_TYPES[t].flyer}
                    </InfoRow>
                  ) : null;
                })()}
                <InfoRow icon={formatMeta(data.format).emoji}>
                  <b>
                    {data.fixedTeams && "Team "}
                    {formatMeta(data.format).name}
                  </b>{" "}
                  — {blurbFor(data.format, { fixedTeams: data.fixedTeams })}
                </InfoRow>
                <InfoRow icon="🎯">
                  Games to {data.pointsPerMatch} points; every point you win counts for{" "}
                  {data.fixedTeams ? "your team" : "you"}.
                </InfoRow>
              </div>
            </Card>
          )}

          <div className="mt-4">
            <ErrorNote message={joinErr} />
          </div>
        </div>
      </div>

      {/* Sticky action, Playtomic-style (nothing to do on a finished night unless you played) */}
      {!(data.status === "complete" && !joined) && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 p-4 backdrop-blur">
          <div className="mx-auto max-w-lg">
            {joined ? (
              data.myStatus === "waitlist" ? (
                <div className="flex items-center gap-3">
                  <p className="min-w-0 flex-1 text-sm font-semibold text-amber-dark">
                    You're on the waitlist — hang tight.
                  </p>
                  <Button size="lg" onClick={openSession}>
                    Open session
                  </Button>
                </div>
              ) : playing && data.myStatus === "confirmed" ? (
                <div>
                  <p className="mb-2 text-sm font-semibold text-navy">
                    You're in ✓ — check in when you're at the courts.
                  </p>
                  <div className="flex gap-2">
                    <Button className="flex-1" size="lg" busy={busy === "here"} onClick={checkIn}>
                      ✓ I'm here
                    </Button>
                    <Button variant="secondary" size="lg" onClick={openSession}>
                      Open session
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <p className="min-w-0 flex-1 text-sm font-semibold text-navy">
                    {data.myStatus === "checked_in" && live
                      ? "You're in ✓ — in the rotation from the next round."
                      : "You're in ✓"}
                  </p>
                  <Button size="lg" onClick={openSession}>
                    {owes && data.myPriceCents != null ? `Pay ${money(data.myPriceCents)}` : "Open session"}
                  </Button>
                </div>
              )
            ) : over ? (
              <Button className="w-full" size="lg" disabled>
                Session cancelled
              </Button>
            ) : data.status === "draft" ? (
              <Button className="w-full" size="lg" disabled>
                Signup hasn't opened yet
              </Button>
            ) : !session ? (
              <Link to={`/register?next=${encodeURIComponent(`/join/${code}`)}`} className="block" onClick={() => joinIntent.set(code)}>
                <Button className="w-full" size="lg">
                  Register to join →
                </Button>
              </Link>
            ) : data.myProfileComplete === false ? (
              <Link to={`/profile?next=${encodeURIComponent(`/join/${code}`)}`} className="block" onClick={() => joinIntent.set(code)}>
                <Button className="w-full" size="lg">
                  Finish signing up to join →
                </Button>
              </Link>
            ) : playing && canGetIn ? (
              <Button className="w-full" size="lg" busy={busy === "here"} onClick={() => join(true)}>
                ✓ Join — deal me in
              </Button>
            ) : (
              <Button className="w-full" size="lg" busy={busy === "join"} onClick={() => join(false)}>
                {canGetIn ? "Join session" : "Join waitlist"}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
