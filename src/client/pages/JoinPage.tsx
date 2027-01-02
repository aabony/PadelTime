import { HiddenBoard, PlayersBoard, StandbyList, WhosPlaying } from "../components/WhosPlaying";
import { ClaimAdmin } from "../components/ClaimAdmin";
import { ClaimList } from "../components/ClaimList";
import { HowTeamsPlay, PartnerInvite, PartnerNight, TeamNightBadge } from "../components/PartnerNight";
import { FinalPlaces } from "../components/TeamFinals";
import { Requested } from "../components/Requested";
import { ProfileNight } from "../components/ProfileNight";
import { Icon, Medal } from "../components/Icon";
import { useEffect, useRef, useState } from "react";
import { isNewbie } from "../../shared/levels";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { authClient } from "../lib/auth";
import { Api, useLoad } from "../lib/api";
import { firstName, fmtTimeRange } from "../lib/format";
import { Badge, Button, Card, ErrorNote, PageSpinner, ProgressBar, cls } from "../components/ui";
import { Logo } from "../App";
import { statusTone } from "./Home";
import { GenderToggle } from "../components/GenderSelect";
import { LevelToggle } from "../components/LevelSelect";
import { money } from "../../shared/payments";
import { NightPhotos } from "../components/NightPhotos";
import { RowName, StandingsTable } from "../components/StandingsTable";
import type { Gender } from "../../shared/genders";
import type { JoinInfo } from "../../shared/types";

/** The night is over: the podium and the final table, for anyone with the link. */
function FinalResults({ code }: { code: string }) {
  const { data } = useLoad(() => Api.results(code), [code]);
  if (!data) return null;
  const table = (data.teamStandings ?? data.standings).filter((r) => r.played > 0);
  const podium = table.filter((r) => r.ranked).slice(0, 3);
  return (
    <Card className="mt-4">
      <h3 className="text-lg font-black text-navy"><Icon name="trophy" /> Final results</h3>
      {data.finalPlaces && <FinalPlaces places={data.finalPlaces} table={table} players={data.players} />}
      {podium.length > 0 && !data.finalPlaces && (
        <p className="mb-2 mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-sm font-semibold text-ink">
          {podium.map((r, i) => (
            <span key={r.name + i} className="inline-flex items-center gap-1.5">
              <Medal place={(i + 1) as 1 | 2 | 3} /> <span><RowName row={r} players={data.players} /></span> {r.points}
            </span>
          ))}
        </p>
      )}
      <StandingsTable players={data.players} standings={table} compact perGameFirst={data.teamFinals > 0} />
      {data.beginnerStandings && data.beginnerStandings.some((r) => r.played > 0) && (
        <>
          <h4 className="mt-4 mb-1 text-sm font-black text-navy"><Icon name="beginner" /> Beginner court</h4>
          <StandingsTable players={data.players} standings={data.beginnerStandings.filter((r) => r.played > 0)} compact />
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

/** How the night plays, in a few plain sentences. */
function howItWorks(n: JoinInfo): string[] {
  const partner = n.fixedTeams ? "the same partner all night" : "a new partner each time";
  const courts =
    n.format === "mexicano" ? "The better you score, the higher the court you play on." : `Every point you win counts for ${n.fixedTeams ? "your team" : "you"}.`;
  return [
    `You play short games to ${n.pointsPerMatch} points with ${partner}. ${courts}`,
    ...(n.mixedPairs ? ["Every team is one woman and one man."] : []),
    ...(n.competitiveSitouts && !n.fixedTeams ? ["If there are more players than spots on court, the top players stay on for the later rounds."] : []),
    ...(n.beginnerCourt ? [n.newbieSpotsLeft === 0 ? "New to padel? The beginner places are full, so you'd go on the waitlist." : "New to padel? There is a beginner court."] : []),
  ];
}

/** Signed up for a night that hasn't started: say so loudly, then the few things left to do. */
function YoureIn({
  code,
  night,
  name,
  busy,
  error,
  onOpen,
  onLeave,
}: {
  code: string;
  night: JoinInfo;
  name: string;
  busy: boolean;
  error: string | null;
  onOpen: () => void;
  onLeave: () => void;
}) {
  const [leaving, setLeaving] = useState(false);
  const waiting = night.myStatus === "waitlist";
  const place = (night.standby?.findIndex((r) => r.me) ?? -1) + 1;
  const price = night.charging ? night.myPriceCents : null;
  const owes = !waiting && night.myPaymentStatus === "unpaid" && !!price;
  // Approved, and the spot isn't theirs for good until they've paid.
  const approved = night.approval && !night.runsIt && !waiting && night.myPaymentStatus !== "sent" && night.myPaymentStatus !== "confirmed";
  const paid = night.myPaymentStatus === "sent" || night.myPaymentStatus === "confirmed";
  const linkButton = "flex w-full items-center justify-center rounded-full px-6 py-3.5 text-base font-bold transition-colors";
  return (
    <div className="min-h-dvh bg-canvas pb-10">
      <div className="bg-royal px-6 pb-9 pt-11 text-center text-white">
        <img src="/icon.svg" alt="BH Padel" className="mx-auto size-20 rounded-[18px] ring-4 ring-white" />
        <h1 className="mt-5 break-words text-4xl font-black leading-tight tracking-tight">
          {waiting ? "You're on the waitlist" : approved ? "You're Approved" : "You're in"}
          {name && !approved && `, ${name}`}
        </h1>
        {place > 0 && (
          <p className="mx-auto mt-4 inline-flex items-baseline gap-2 rounded-full bg-lime px-5 py-1.5 font-black text-navy">
            <span className="tabular text-3xl leading-tight">#{place}</span> in line
          </p>
        )}
        {!approved && (
          <p className={place > 0 ? "mt-3 text-[17px]" : "mt-2 text-[17px]"}>
            {waiting ? "If a spot opens up, it's yours automatically." : `${night.confirmedCount} of ${night.maxPlayers} spots are taken.`}
          </p>
        )}
      </div>
      <div className="mx-auto max-w-lg space-y-3.5 px-5 pt-5">
        {approved && owes && (
          <Card className="border-2 border-go-dark/40">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-black leading-tight tracking-tight text-navy">{night.myGender === "woman" ? "Ladies' Entry Fee" : night.myGender === "man" ? "Men's Entry Fee" : "Entry Fee"}</h2>
                <p className="mt-1 text-muted">Pay to confirm your spot</p>
              </div>
              <span className="tabular text-3xl font-black text-navy">{money(price)}</span>
            </div>
            <button type="button" onClick={onOpen} className="mt-4 flex h-14 w-full items-center justify-center rounded-full bg-go-dark text-lg font-black text-white transition-[filter] hover:brightness-95">
              Pay {money(price)}
            </button>
          </Card>
        )}
        <Card>
          <h2 className="text-xl font-black leading-tight tracking-tight text-navy">{night.name}</h2>
          <p className="mt-1.5 text-muted">{fmtTimeRange(night.startsAt, night.durationMin)}</p>
          {night.venue && <p className="text-muted">{night.venue}</p>}
          {approved && (
            <p className="text-muted">
              {night.courts} court{night.courts === 1 ? "" : "s"} · Games to {night.pointsPerMatch} points
            </p>
          )}
          {night.fixedTeams && (
            <p className="mt-3 border-t border-line pt-3 text-muted">
              {night.myPartner ? (
                <>
                  You play with <b className="text-navy">{night.myPartner}</b> all night.
                </>
              ) : (
                "Teams stay together all night. The organizer pairs you, or you're paired when the first round is dealt."
              )}
            </p>
          )}
        </Card>
        {price != null && !(approved && owes) && (
          <Card className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-navy">Your price</h2>
              <p className="text-muted">
                {price === 0
                  ? "Nothing to pay for this one"
                  : night.myPaymentStatus === "confirmed"
                    ? "Paid"
                    : night.myPaymentStatus === "sent"
                      ? "Payment sent"
                      : waiting
                        ? "You pay only if you get a spot"
                        : "Not paid yet"}
              </p>
            </div>
            <span className="tabular text-3xl font-black text-navy">{price === 0 ? "Free" : money(price)}</span>
          </Card>
        )}
        {approved && (owes ? <HiddenBoard /> : night.crowd && <PlayersBoard crowd={night.crowd} max={night.maxPlayers} />)}
        <ErrorNote message={error} />
        {/* The night's own page is where they pay. */}
        {owes && !approved && (
          <Button className="w-full" size="lg" onClick={onOpen}>
            Pay {money(price)}
          </Button>
        )}
        {/* Once they've paid: until then the spot isn't sure. */}
        {night.startsAt != null && !waiting && !owes && (
          <a
            href={`/api/join/${code}/calendar.ics`}
            className={`${linkButton} bg-royal text-white hover:bg-royal-dark`}
          >
            Add to my calendar
          </a>
        )}
        {night.standby && (
          <StandbyList
            rows={night.standby}
            note={
              night.newbieSpotsLeft === 0 && isNewbie(night.myLevel)
                ? "Places go in this order. The newbie places are full, so yours comes when one of those opens."
                : "Places go in this order."
            }
          />
        )}
        {/* The player list opens once they've paid, blurred above for approved players. */}
        {!owes && !approved && night.crowd && <WhosPlaying crowd={night.crowd} onOpen={onOpen} />}
        {leaving ? (
          <Card>
            <p className="font-bold text-navy">{waiting ? "Leave the waitlist?" : "Give up your spot?"}</p>
            <p className="mt-1 text-muted">{waiting ? "You lose your place in line." : "Someone else can take it. You can sign up again if there's still room."}
              {paid && !!price && " Ask the organizer about a refund first."}</p>
            <div className="mt-4 flex gap-2">
              <Button className="flex-1" variant="danger" busy={busy} onClick={onLeave}>
                {waiting ? "Leave the waitlist" : "Give up my spot"}
              </Button>
              <Button className="flex-1" variant="secondary" onClick={() => setLeaving(false)}>
                Keep it
              </Button>
            </div>
          </Card>
        ) : (
          <p className="pt-1 text-center text-muted">
            Can't make it anymore?
            <button type="button" className="mx-auto block px-3 py-1.5 font-bold text-royal hover:text-royal-dark" onClick={() => setLeaving(true)}>
              {waiting ? "Leave the waitlist" : "Give up my spot"}
            </button>
          </p>
        )}
      </div>
    </div>
  );
}

/** A sign-up night's link: the players to claim, or just "sign up or check your profile" when there are none. */
function SignUpNight(props: Parameters<typeof ProfileNight>[0]) {
  const { data, loading } = useLoad(() => Api.claims(props.code), [props.code]);
  if (loading && !data) return <PageSpinner />;
  if (!data || data.players.length === 0 || (props.done && !data.admin)) return <ProfileNight {...props} />;
  return (
    <ClaimList code={props.code} info={data} signedIn={props.signedIn} error={props.error} onStart={props.onStart}>
      {data.admin && <ClaimAdmin code={props.code} info={data} />}
    </ClaimList>
  );
}

export function JoinPage() {
  const { code = "" } = useParams();
  const { data: session, isPending } = authClient.useSession();
  const [joinErr, setJoinErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // undefined = untouched → fall back to what the server remembers
  const [genderPick, setGenderPick] = useState<Gender | null | undefined>(undefined);
  const [levelPick, setLevelPick] = useState<number | null | undefined>(undefined);
  // A friend's partner link: signing up from it makes the two of them a team, unless they'd rather not.
  const [params, setParams] = useSearchParams();
  const [alone, setAlone] = useState(false);
  const partnerCode = alone ? null : params.get("with");
  // The price can depend on gender, so it's asked for again when that changes.
  const { data, error, loading, reload } = useLoad(() => Api.joinInfo(code, genderPick, partnerCode), [code, genderPick, partnerCode]);
  const navigate = useNavigate();
  // On a team night they pick a partner first; paying is a tap from there.
  const picksPartner = !!data?.team && data.status === "open";
  /** With something to pay, straight on to the session's page, where they pay. Otherwise the invite shows they're in. */
  const afterJoin = (status: string) => {
    if (!picksPartner && data?.charging && data.myPriceCents !== 0 && status !== "waitlist" && status !== "requested") navigate(`/app/sessions/${data.sessionId}`);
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
    !data.myRequest &&
    data.status === "open"; // on a night being played, joining deals you in: that stays their own tap
  useEffect(() => {
    if (!autoJoin || autoJoined.current || !joinIntent.take(code)) return;
    autoJoined.current = true;
    setBusy("join");
    Api.join(code, { here: false, gender: data?.myGender ?? null, level: data?.myLevel ?? null, with: partnerCode ?? undefined })
      .then(({ status }) => afterJoin(status))
      .catch((e) => setJoinErr((e as Error).message))
      .finally(() => setBusy(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoJoin]);

  // Waiting for the organizer: the moment they say yes, this page says so.
  const waiting = data?.myRequest === "pending";
  useEffect(() => {
    if (!waiting) return;
    // The WhatsApp link goes out just after they ask: look once soon, then keep up with the organizer.
    const soon = setTimeout(reload, 2500);
    const timer = setInterval(() => document.visibilityState === "visible" && reload(), 8000);
    return () => {
      clearTimeout(soon);
      clearInterval(timer);
    };
  }, [waiting, reload]);

  // Opened from our WhatsApp message: that's the proof it arrived.
  const linkId = params.get("wa");
  const [reached, setReached] = useState(false);
  useEffect(() => {
    if (!linkId) return;
    Api.confirmWhatsapp(code, linkId)
      .then(() => {
        setReached(true);
        reload();
      })
      .catch(() => {})
      .finally(() => setParams({}, { replace: true }));
  }, [linkId, code, reload, setParams]);

  // The partner link has done its job once they're a team: a later change of partner shouldn't bring it back.
  const linkUsed = !!partnerCode && !!data?.team?.me?.partner;
  useEffect(() => {
    if (linkUsed) setParams({}, { replace: true });
  }, [linkUsed, setParams]);
  // Finding a partner is a conversation: keep up with it while the page is open.
  const finding = picksPartner && !!data?.myStatus && data.myStatus !== "dropped";
  useEffect(() => {
    if (!finding) return;
    const timer = setInterval(() => document.visibilityState === "visible" && reload(), 8000);
    return () => clearInterval(timer);
  }, [finding, reload]);

  if (loading || isPending) return <PageSpinner />;

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setJoinErr(null);
    try {
      await fn();
      reload();
      return true;
    } catch (e) {
      setJoinErr((e as Error).message);
      return false;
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
    act(here ? "here" : "join", async () => afterJoin((await Api.join(code, { here, gender, level, with: partnerCode ?? undefined })).status));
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
  const here = `/join/${code}${partnerCode ? `?with=${encodeURIComponent(partnerCode)}` : ""}`;
  const invite = !joined && data.status === "open" && partnerCode ? data.team?.invite : null;
  const asks = data.approval && !data.runsIt;
  const signUpLabel = (room: boolean) => (asks ? (invite?.open ? `Ask to play with ${invite.name}` : "Ask to join") : !room ? "Join the waitlist" : invite?.open ? `Sign up and play with ${invite.name}` : "Sign up for this night");
  const openSession = () => navigate(`/app/sessions/${data.sessionId}`);

  if (data.profileNight && data.status === "open") {
    return (
      <SignUpNight
        code={code}
        signedIn={!!session}
        name={firstName(session?.user.name ?? "")}
        done={joined}
        busy={busy === "join"}
        error={joinErr}
        onStart={() => joinIntent.set(code)}
      />
    );
  }

  if (data.myRequest && !joined && !over) {
    return (
      <Requested
        night={data}
        name={firstName(session?.user.name ?? "")}
        busy={busy}
        error={joinErr}
        onSendLink={() => act("link", () => Api.sendWhatsappCheck(code))}
        onTakeBack={() => act("takeback", () => Api.takeBackRequest(code))}
      />
    );
  }

  if (joined && data.status === "open" && data.team?.me) {
    return (
      <PartnerNight
        code={code}
        night={data}
        team={data.team}
        me={data.team.me}
        inviteCode={partnerCode}
        onDecline={() => setAlone(true)}
        busy={busy}
        error={joinErr}
        act={act}
        onOpen={openSession}
        onLeave={() => act("leave", () => Api.leave(data.sessionId))}
      />
    );
  }

  if (joined && data.status === "open") {
    return (
      <YoureIn
        code={code}
        night={data}
        name={firstName(session?.user.name ?? "")}
        busy={busy === "leave"}
        error={joinErr}
        onOpen={openSession}
        onLeave={() => act("leave", () => Api.leave(data.sessionId))}
      />
    );
  }

  return (
    <div className="min-h-dvh bg-canvas pb-32">
      <div className="mx-auto max-w-lg">
        {invite?.open ? (
          <PartnerInvite night={data} invite={invite} />
        ) : (
          <div className="court-banner relative h-40 sm:rounded-b-3xl">
            <div className="absolute left-4 top-4 inline-flex rounded-full bg-white px-3 py-1.5 shadow-md">
              <Logo to="/" />
            </div>
          </div>
        )}
        <div className="px-3">
          {/* Not signed in on this device: say it worked, since the page can't show their request. */}
          {reached && !session && (
            <p className="relative z-10 mb-16 mt-3 flex items-center gap-2.5 rounded-2xl bg-mint-soft px-4 py-3 font-bold text-mint-dark">
              <Icon name="check" /> WhatsApp confirmed. We'll message you there.
            </p>
          )}
          <Card className={cls("relative shadow-lg", invite?.open ? "mt-4" : "-mt-14")}>
            {data.status !== "open" ? <Badge tone={statusTone(data.status)}>{stageLabel}</Badge> : data.team && <TeamNightBadge />}
            <h1 className="mt-1 break-words text-[27px] font-black leading-tight tracking-tight text-navy">{data.name}</h1>
            {data.startsAt != null && (
              <p className="mt-2 text-muted">{fmtTimeRange(data.startsAt, data.durationMin)}</p>
            )}
            {data.venue && <p className="text-muted">{data.venue}</p>}
            {!over && (
              <>
                <div className="mb-2 mt-5 flex justify-between gap-3 font-bold">
                  <span className="tabular text-navy">
                    {data.confirmedCount} of {data.maxPlayers} in
                  </span>
                  <span className="tabular text-royal">{spotsLeft > 0 ? `${spotsLeft} spot${spotsLeft === 1 ? "" : "s"} left` : "Full"}</span>
                </div>
                <ProgressBar value={data.confirmedCount} max={data.maxPlayers} />
                {(spotsLeft === 0 || data.waitlistCount > 0) && (
                  <p className="mt-2 text-sm text-muted">
                    {spotsLeft === 0 && (asks ? "You can still ask, and go on the waitlist. " : "New sign-ups go on the waitlist. ")}
                    {data.waitlistCount > 0 && `${data.waitlistCount} on the waitlist.`}
                  </p>
                )}
                {spotsLeft > 0 && data.newbieSpotsLeft != null && data.newbieSpotsLeft > 0 && (
                  <p className="mt-2 text-sm text-muted" data-testid="newbie-spots-left">
                    {data.newbieSpotsLeft} beginner-court place{data.newbieSpotsLeft === 1 ? "" : "s"} left
                  </p>
                )}
              </>
            )}
          </Card>

          {invite?.open && (
            <Card className="mt-4">
              <p className="text-help">
                Padel nights for young professionals in Miami. You and {invite.name} play every game together.
              </p>
              <p className="mt-3 border-t border-line pt-3 text-help">
                {spotsLeft > 0 ? "Your spot isn't held until you sign up." : `The night is full. You go on the waitlist, and in when a spot opens.`}
              </p>
            </Card>
          )}
          {invite && !invite.open && (
            <Card className="mt-4">
              <p className="font-black text-navy">{invite.name} already has a partner</p>
              <p className="mt-1 text-help">You can still sign up. Pick someone else to play with, or we'll match you.</p>
            </Card>
          )}
          {!over && data.team && <HowTeamsPlay team={data.team} />}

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
                            : asks
                              ? "You pay only once you're approved"
                              : "You pay the organizer after you join"}
                </p>
              </div>
              {data.myPriceCents != null && (
                <span className="tabular text-3xl font-black text-navy">{data.myPriceCents === 0 ? "Free" : money(data.myPriceCents)}</span>
              )}
            </Card>
          )}

          {data.status === "complete" && <FinalResults code={code} />}
          {data.status === "complete" &&
            (session ? (
              <NightPhotos sessionId={data.sessionId} className="mt-4" />
            ) : (
              <p className="mt-4 text-center text-sm text-muted">
                Played this night?{" "}
                <Link to={`/login?next=${encodeURIComponent(`/join/${code}`)}`} className="font-bold text-royal hover:text-royal-dark">
                  Sign in
                </Link>{" "}
                to see and add photos.
              </p>
            ))}

          {playing && !joined && !over && (
            <Card className="mt-4 border-royal/30 bg-royal-soft/40">
              <p className="font-black text-navy">
                {live
                  ? "The game is already on."
                  : paused
                    ? "The game is paused between rounds."
                    : "Check-in is happening now."}
              </p>
              <p className="mt-1 text-sm text-ink">
                {live
                  ? asks
                    ? `Round ${data.roundsPlayed} is on court. Ask now, and once the organizer approves you you're in from the next round.`
                    : `Round ${data.roundsPlayed} is on court. Join now and you're in the rotation from round ${nextRound} — the organizer sees you straight away.`
                  : asks
                    ? "Ask now, and once the organizer approves you you're in from the next round."
                    : `Join now and you're in the rotation from round ${nextRound}.`}
              </p>
            </Card>
          )}

          {!over && joined && data.fixedTeams && (
            <Card className="mt-4">
              <h3 className="text-lg font-black text-navy"><Icon name="teams" /> Your partner</h3>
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

          {/* Signed out, the sign-up form asks for the level. On a night that hasn't started, only ask someone whose level we don't know. */}
          {!over && session && (data.status !== "open" || data.myLevel == null) && (
            <Card className="mt-4">
              <h3 className="text-lg font-black text-navy">Your level</h3>
              <p className="mb-3 text-xs text-muted">The organizer uses it for the draw.</p>
              <LevelToggle value={level} busy={busy === "level"} onChange={pickLevel} />
            </Card>
          )}

          {!over && !data.team && (
            <Card className="mt-4">
              <h3 className="text-lg font-black text-navy">How it works</h3>
              {howItWorks(data).map((line) => (
                <p key={line} className="mt-2 text-muted">
                  {line}
                </p>
              ))}
            </Card>
          )}

          {asks && !joined && !over && data.status !== "draft" && (
            <p className="mt-4 rounded-2xl bg-royal-soft px-4 py-3 text-sm font-semibold text-navy" data-testid="asks">
              The organizer approves each player. They see your profile with your request.
            </p>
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
                    You're in. Check in when you're at the courts.
                  </p>
                  <div className="flex gap-2">
                    <Button className="flex-1" size="lg" busy={busy === "here"} onClick={checkIn}>
                      <Icon name="check" /> I'm here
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
                      ? "You're in the rotation from the next round."
                      : over
                        ? data.status === "complete"
                          ? "You were in this one."
                          : "This night was cancelled."
                        : "You're in"}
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
              <Link to={`/register?next=${encodeURIComponent(here)}`} className="block" onClick={() => joinIntent.set(code)}>
                <Button className="w-full" size="lg">
                  {signUpLabel(spotsLeft > 0)}
                </Button>
              </Link>
            ) : data.myProfileComplete === false ? (
              <Link to={`/profile?next=${encodeURIComponent(here)}`} className="block" onClick={() => joinIntent.set(code)}>
                <Button className="w-full" size="lg">
                  {asks ? "Finish your profile to ask" : "Finish signing up"}
                </Button>
              </Link>
            ) : playing && canGetIn && !asks ? (
              <Button className="w-full" size="lg" busy={busy === "here"} onClick={() => join(true)}>
                <Icon name="check" /> Join, deal me in
              </Button>
            ) : (
              <Button className="w-full" size="lg" busy={busy === "join"} onClick={() => join(false)}>
                {signUpLabel(canGetIn)}
              </Button>
            )}
            {invite?.open && (
              <button type="button" className="mx-auto mt-1 block min-h-11 px-3 font-bold text-royal" onClick={() => setAlone(true)}>
                I'll come, but with someone else
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
