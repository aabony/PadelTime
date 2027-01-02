import { Icon } from "../components/Icon";
import { useState } from "react";
import type { ReactNode } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Api, useLoad } from "../lib/api";
import { dateParts, firstName, fmtTimeRange, fromLocalInputValue } from "../lib/format";
import { SESSION_STATUS_LABEL } from "../../shared/types";
import type { FormatKey, SessionStatus, SessionSummary } from "../../shared/types";
import { FORGOTTEN_AFTER_MS, headlineNight, homeNights, howSoon, isIn } from "../../shared/homeNights";
import { ActivateOnHome } from "../components/ActivateDialog";
import { isNewcomer } from "../../shared/activate";
import { GlassCourt } from "../components/GlassCourt";
import { StylePicker } from "../components/StylePicker";
import { NightSummary } from "../components/NightSummary";
import { CourtNumbersField } from "../components/CourtNumbersField";
import { courtLabel, fitCourtLabels, parseCourtLabels } from "../../shared/courts";
import { GroupByLevelToggle } from "../components/GroupByLevelToggle";
import { BeginnerCourtToggle, CompetitiveToggle, DEFAULT_NEWBIE_CAP } from "../components/BeginnerCourtToggle";
import { DEFAULT_DROP_AFTER } from "../../shared/drop";
import { FineTune, NightTypePicker } from "../components/NightTypePicker";
import { pickNightType } from "../../shared/nightTypes";
import type { TeamFinals } from "../../shared/teamNight";
import { FinalsPicker, TeamSummary } from "../components/TeamSetup";
import { PriceFields, priceProblem } from "../components/PriceFields";
import { DEFAULT_PAY_REMIND_DAYS } from "../../shared/reminders";
import { STANDARD_PRICES, money } from "../../shared/payments";
import type { NightPrices } from "../../shared/payments";
import { ApprovalToggle } from "../components/ApprovalToggle";
import { TeamsToggle } from "../components/TeamsToggle";
import { Badge, Button, Card, ErrorNote, Field, Input, Modal, PageSpinner, ProgressBar, StepperField, cls } from "../components/ui";

export const statusTone = (s: SessionStatus) =>
  s === "active" ? "lime" : s === "checkin" ? "amber" : s === "open" ? "sky" : s === "complete" ? "emerald" : "zinc";

function DateBlock({ ms, muted = false }: { ms: number | null; muted?: boolean }) {
  const d = dateParts(ms);
  return (
    <div
      className={cls(
        "flex w-14 shrink-0 flex-col items-center justify-center rounded-2xl py-2",
        muted ? "bg-canvas text-muted" : "bg-royal-soft text-royal",
      )}
    >
      {d ? (
        <>
          <span className="text-[10px] font-bold uppercase tracking-wider">{d.month}</span>
          <span className="text-2xl font-black leading-none">{d.day}</span>
          <span className="text-[10px] font-semibold">{d.weekday}</span>
        </>
      ) : (
        <span className="text-xs font-bold">TBD</span>
      )}
    </div>
  );
}

const requestsText = (n: number) => `${n} request${n === 1 ? "" : "s"} to join`;

/** Where a night opens: one they aren't in yet opens its sign-up page, with the price and the join button. */
const nightPath = (s: SessionSummary, invite: boolean) => (invite && s.status === "open" ? `/join/${s.inviteCode}` : `/app/sessions/${s.id}`);

function SessionCard({ s, invite = false }: { s: SessionSummary; invite?: boolean }) {
  const joined = isIn(s);
  const full = s.confirmedCount >= s.maxPlayers;
  return (
    <Link to={nightPath(s, invite)} className="block">
      <Card className="flex items-center gap-4 transition-shadow hover:shadow-md">
        <DateBlock ms={s.startsAt} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="min-w-0 break-words font-black leading-snug text-navy">{s.name}</p>
            {joined && (
              <Badge tone={s.myStatus === "waitlist" ? "amber" : "emerald"}>{s.myStatus === "waitlist" ? "On the waitlist" : "You're in"}</Badge>
            )}
            {s.pendingRequests > 0 && <Badge tone="lime">{requestsText(s.pendingRequests)}</Badge>}
            {invite && s.myRequest === "pending" ? (
              <Badge tone="amber">Waiting for approval</Badge>
            ) : invite && s.status === "open" && full ? (
              <Badge tone="amber">Full, join the waitlist</Badge>
            ) : (
              // Once they're in, "open for signup" is news for other people.
              !(joined && s.status === "open") && <Badge tone={statusTone(s.status)}>{SESSION_STATUS_LABEL[s.status]}</Badge>
            )}
          </div>
          <p className="mt-0.5 text-sm text-help">{fmtTimeRange(s.startsAt, s.durationMin)}</p>
          {s.venue && <p className="text-sm text-help">{s.venue}</p>}
          <div className="mt-2 flex items-center gap-3">
            <ProgressBar value={s.confirmedCount} max={s.maxPlayers} className="max-w-40" />
            <span className="tabular whitespace-nowrap text-xs font-semibold text-help">
              {s.confirmedCount} / {s.maxPlayers}
            </span>
          </div>
        </div>
        <span className="text-faint">›</span>
      </Card>
    </Link>
  );
}

const PILL = "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold";
const LIME_BUTTON = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-lime px-6 font-black text-navy transition-colors";

/** The night that matters most right now, big and in blue: the whole card opens it. */
function NextNight({ s, invite, now }: { s: SessionSummary; invite: boolean; now: number }) {
  const live = s.status === "active";
  const joined = isIn(s);
  const full = s.confirmedCount >= s.maxPlayers;
  const spots = s.maxPlayers - s.confirmedCount;
  const soon = howSoon(s.startsAt, now);
  return (
    <Link to={nightPath(s, invite)} className="group block rounded-3xl bg-royal p-5 text-white shadow-[0_14px_34px_-18px_rgba(47,91,255,0.9)] sm:p-7">
      <div className="flex flex-wrap gap-2">
        <span className={cls(PILL, "bg-lime text-navy")}>{live ? "Playing now" : (soon ?? (s.startsAt ? "Not finished yet" : "Date to come"))}</span>
        {joined && (
          <span className={cls(PILL, "bg-white text-royal")}>
            {s.myStatus === "waitlist" ? (
              "On the waitlist"
            ) : (
              <>
                <Icon name="check" /> You're in
              </>
            )}
          </span>
        )}
        {s.pendingRequests > 0 && <span className={cls(PILL, "bg-white text-royal")}>{requestsText(s.pendingRequests)}</span>}
        {invite && s.myRequest === "pending" && <span className={cls(PILL, "bg-white text-royal")}>Waiting for approval</span>}
        {s.status === "draft" && <span className={cls(PILL, "bg-white/20")}>{SESSION_STATUS_LABEL.draft}</span>}
      </div>
      <h2 className="mt-4 break-words text-3xl font-black leading-[1.05] tracking-tight sm:text-4xl">{s.name}</h2>
      <p className="mt-2 font-semibold">{fmtTimeRange(s.startsAt, s.durationMin)}</p>
      {s.venue && <p className="font-semibold text-white/90">{s.venue}</p>}
      <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 sm:w-72">
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/25">
            <div className="h-full rounded-full bg-lime" style={{ width: `${Math.min(100, (s.confirmedCount / Math.max(1, s.maxPlayers)) * 100)}%` }} />
          </div>
          <span className="tabular whitespace-nowrap text-sm font-bold">
            {full ? "Full" : live ? `${s.confirmedCount} playing` : `${spots} spot${spots === 1 ? "" : "s"} left`}
          </span>
        </div>
        <span className={cls(LIME_BUTTON, "group-hover:bg-lime-dark")}>
          {live ? "Open the live night" : !invite || s.status !== "open" ? "Open the night" : s.myRequest === "pending" ? "See your request" : s.approval ? "Ask to join" : full ? "Join the waitlist" : "Join this night"}
        </span>
      </div>
    </Link>
  );
}

/** Nothing coming up: say so in one line, with the one thing to do about it. */
function NoNight({ organizer, played, onCreate }: { organizer: boolean; played: boolean; onCreate: () => void }) {
  return (
    <div className="flex items-center gap-4 rounded-3xl bg-royal p-5 text-white sm:gap-8 sm:p-7">
      <div className="min-w-0 flex-1">
        <h2 className="text-2xl font-black leading-tight tracking-tight sm:text-3xl">
          {organizer ? (played ? "Time to plan the next night" : "Plan your first night") : "No nights open right now"}
        </h2>
        <p className="mt-1.5 font-medium text-white/90">
          {organizer
            ? played
              ? "It starts from your last one, so you only pick a name and a time."
              : "Pick a time, share the link, and players sign themselves up."
            : "You're signed up. The next night shows up here as soon as it opens."}
        </p>
        {organizer && (
          <button className={cls(LIME_BUTTON, "mt-5 hover:bg-lime-dark")} onClick={onCreate}>
            + New session
          </button>
        )}
      </div>
      <span className="grid size-20 shrink-0 place-items-center self-start rounded-full bg-white sm:size-32 sm:self-center">
        <GlassCourt className="w-14 sm:w-22" />
      </span>
    </div>
  );
}

const PAST_SHOWN = 4;

/** Nights already played: one line each, the latest few until they ask for the rest. */
function PastNights({ nights }: { nights: SessionSummary[] }) {
  const [all, setAll] = useState(false);
  // Hiding just one more would cost as much room as showing it.
  const shown = all || nights.length <= PAST_SHOWN + 1 ? nights : nights.slice(0, PAST_SHOWN);
  return (
    <div className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white">
      {shown.map((s) => (
        <Link key={s.id} to={`/app/sessions/${s.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-canvas sm:px-5">
          <DateBlock ms={s.startsAt} muted />
          <span className="min-w-0 flex-1">
            <span className="block break-words font-bold leading-snug text-navy">{s.name}</span>
            <span className="mt-0.5 block text-sm text-help">
              {s.winnerName ? (
                <>
                  <Icon name="trophy" /> {s.winnerName}
                </>
              ) : (
                "No scores recorded"
              )}
            </span>
          </span>
          <span className="text-faint">›</span>
        </Link>
      ))}
      {shown.length < nights.length && (
        <button className="min-h-12 w-full font-bold text-royal hover:bg-canvas" onClick={() => setAll(true)}>
          Show all {nights.length} nights
        </button>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 text-lg font-black tracking-tight text-navy">{title}</h2>
      {children}
    </section>
  );
}

export function Home() {
  const { data, error, loading, reload } = useLoad(() => Api.me(), []);
  const [params, setParams] = useSearchParams();
  const num = (k: string) => {
    const n = parseInt(params.get(k) ?? "", 10);
    return Number.isFinite(n) ? n : undefined;
  };
  // Arriving from the night planner: open the form with that setup filled in.
  const prefill = params.get("new")
    ? { maxPlayers: num("players"), courts: num("courts"), pointsPerMatch: num("points"), durationMin: num("duration") }
    : undefined;
  const [showCreate, setShowCreate] = useState(!!params.get("new"));
  const navigate = useNavigate();

  if (loading) return <PageSpinner />;
  if (error || !data) return <ErrorNote message={error ?? "Couldn't load"} />;
  // Registration isn't finished until the profile is: someone new gets the whole form, everyone else just the steps they lack.
  if (isNewcomer(data.user)) return <Navigate to="/profile?next=%2Fapp" replace />;

  // Organizers create nights; players see the ones they've joined, and the ones they still can. The members list is the admins'.
  const { isOrganizer, isAdmin } = data.user;
  const myGroups = new Set(data.groups.filter((g) => g.role === "organizer").map((g) => g.id));
  const now = Date.now();
  const { upNext, canJoin, past } = homeNights(data.sessions.filter((s) => s.myRequest !== "declined" || s.status === "complete"), (s) => isAdmin || (isOrganizer && myGroups.has(s.groupId)), now);
  const top = headlineNight(upNext, canJoin, now);
  const moreComing = upNext.filter((s) => s !== top);
  const moreToJoin = canJoin.filter((s) => s !== top);

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="space-y-4">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <h1 className="min-w-0 break-words text-2xl font-black tracking-tight text-navy sm:text-3xl">Hey {firstName(data.user.name)}</h1>
          {/* With nothing coming up, the blue card has the button instead. */}
          {isOrganizer && top && (
            <Button className="min-h-11 shrink-0 whitespace-nowrap" onClick={() => setShowCreate(true)}>
              + New session
            </Button>
          )}
        </div>
        {top ? <NextNight s={top} invite={!upNext.includes(top)} now={now} /> : <NoNight organizer={isOrganizer} played={past.length > 0} onCreate={() => setShowCreate(true)} />}
      </div>

      {moreComing.length > 0 && (
        <Section title={moreComing.every((s) => s.startsAt != null && s.startsAt + FORGOTTEN_AFTER_MS < now) ? "Never finished" : "Also coming up"}>
          <div className="space-y-3">
            {moreComing.map((s) => (
              <SessionCard key={s.id} s={s} />
            ))}
          </div>
        </Section>
      )}

      {moreToJoin.length > 0 && (
        <Section title={moreToJoin.length < canJoin.length ? "More nights you can join" : "Nights you can join"}>
          <div className="space-y-3">
            {moreToJoin.map((s) => (
              <SessionCard key={s.id} s={s} invite />
            ))}
          </div>
        </Section>
      )}

      {past.length > 0 && (
        <Section title="Past nights">
          <PastNights nights={past} />
        </Section>
      )}

      <NewSessionModal
        open={showCreate && isOrganizer}
        onClose={() => {
          setShowCreate(false);
          if (params.get("new")) setParams({}, { replace: true });
        }}
        initial={prefill}
        previous={data.sessions}
        onCreated={(id) => {
          reload();
          navigate(`/app/sessions/${id}`);
        }}
      />
      {/* Not on top of the new-session form the planner opens, unless something required is missing. */}
      {(!prefill || !data.user.profileComplete) && <ActivateOnHome user={data.user} onDone={reload} />}
    </div>
  );
}

export interface NewSessionPrefill {
  maxPlayers?: number;
  courts?: number;
  pointsPerMatch?: number;
  durationMin?: number;
}

export function NewSessionModal({
  open,
  onClose,
  previous,
  onCreated,
  initial,
}: {
  open: boolean;
  onClose: () => void;
  previous: SessionSummary[];
  onCreated: (id: string) => void;
  initial?: NewSessionPrefill;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Most nights repeat the last one: start from its place and setup. Only a night that was played counts,
  // and a plan brought over from the night planner wins.
  const last = previous.filter((p) => p.status === "complete").sort((a, b) => (b.startsAt ?? 0) - (a.startsAt ?? 0))[0];
  const planned = initial?.courts != null || initial?.maxPlayers != null;
  const [form, setForm] = useState({
    name: "",
    when: "",
    venue: last?.venue ?? "",
    durationMin: initial?.durationMin ?? (planned ? null : last?.durationMin) ?? 90,
    courts: initial?.courts ?? (planned ? null : last?.courts) ?? 2,
    courtLabels: planned ? "" : (last?.courtLabels ?? ""),
    maxPlayers: initial?.maxPlayers ?? (planned ? null : last?.maxPlayers) ?? 12,
    pointsPerMatch: initial?.pointsPerMatch ?? (planned ? null : last?.pointsPerMatch) ?? 24,
    format: ((planned && last?.fixedTeams ? null : last?.format) ?? "americano") as FormatKey,
    mixedPairs: false,
    groupByLevel: !!last?.fixedTeams && !planned && last.groupByLevel,
    fixedTeams: !planned && !!last?.fixedTeams,
    teamFinals: (planned ? 0 : (last?.teamFinals ?? 0)) as TeamFinals,
    beginnerCourt: last?.beginnerCourt ?? false,
    beginnerCourtNo: 1,
    beginnerCourtCoached: false,
    maxNewbies: DEFAULT_NEWBIE_CAP as number | null,
    competitiveSitouts: last?.competitiveSitouts ?? false,
    competitiveAfterRound: DEFAULT_DROP_AFTER,
    prices: STANDARD_PRICES as NightPrices,
    paymentRemindDays: DEFAULT_PAY_REMIND_DAYS,
    approval: true,
  });
  // What a night type other than teams starts from.
  const startPoints = initial?.pointsPerMatch ?? (planned || last?.fixedTeams ? null : last?.pointsPerMatch) ?? 24;
  // Coached court: that court isn't part of the tournament, and its players aren't in the draw.
  const coachedForm = form.beginnerCourt && form.beginnerCourtCoached && !form.fixedTeams && form.courts >= 2;
  const beginnerCourtName = courtLabel(fitCourtLabels(parseCourtLabels(form.courtLabels), form.courts), Math.min(form.beginnerCourtNo, form.courts));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = priceProblem(form.prices);
    if (problem) return setErr(problem);
    setBusy(true);
    setErr(null);
    try {
      const { id } = await Api.createSession(null, {
        name: form.name.trim() || "Padel night",
        venue: form.venue || null,
        startsAt: fromLocalInputValue(form.when),
        durationMin: form.durationMin,
        courts: form.courts,
        courtLabels: parseCourtLabels(form.courtLabels),
        maxPlayers: form.maxPlayers,
        pointsPerMatch: form.pointsPerMatch,
        format: form.format,
        mixedPairs: form.mixedPairs,
        groupByLevel: form.groupByLevel,
        fixedTeams: form.fixedTeams,
        teamFinals: form.fixedTeams ? form.teamFinals : 0,
        beginnerCourt: form.beginnerCourt && !form.fixedTeams,
        beginnerCourtNo: form.beginnerCourtNo,
        beginnerCourtCoached: form.beginnerCourtCoached,
        maxNewbies: form.beginnerCourt && !form.fixedTeams ? form.maxNewbies : null,
        competitiveSitouts: form.competitiveSitouts,
        competitiveAfterRound: form.competitiveAfterRound,
        approval: form.approval,
        paymentRemindDays: form.paymentRemindDays,
        ...form.prices,
      });
      onClose();
      onCreated(id);
    } catch (e2) {
      setErr((e2 as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="New session">
      <form className="space-y-4" onSubmit={submit}>
        {last && !planned && (
          <p className="text-sm text-help">Set up like your last night, {last.name}. Change anything you like.</p>
        )}
        <Field label="Name">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Thursday Padel Jam" autoFocus />
        </Field>
        <Field label="When">
          <Input type="datetime-local" value={form.when} onChange={(e) => setForm({ ...form, when: e.target.value })} />
        </Field>
        <Field label="Venue">
          <Input value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} placeholder="Real Padel" />
        </Field>
        {/* − / + rows: one tap per change, and the number itself can be typed over. */}
        <div className="divide-y divide-line rounded-2xl border border-line px-3.5 py-1">
          <StepperField label="Max players" value={form.maxPlayers} min={4} max={64} onChange={(maxPlayers) => setForm({ ...form, maxPlayers })} />
          <StepperField label="Courts" value={form.courts} min={1} max={12} onChange={(courts) => setForm({ ...form, courts, courtLabels: fitCourtLabels(parseCourtLabels(form.courtLabels), courts).join(", ") })} />
          <StepperField label="Court time (min)" presets={[60, 90, 120]} step={15} value={form.durationMin} min={15} max={600} onChange={(durationMin) => setForm({ ...form, durationMin })} />
        </div>
        <ApprovalToggle checked={form.approval} onChange={(approval) => setForm({ ...form, approval })} />
        <NightTypePicker compact flags={form} courts={form.courts} onChange={(key) => setForm(pickNightType(form, key, startPoints))} />
        {form.fixedTeams && (
          <>
            <FinalsPicker value={form.teamFinals} onChange={(teamFinals) => setForm({ ...form, teamFinals })} />
            <TeamSummary players={form.maxPlayers} courts={form.courts} durationMin={form.durationMin} points={form.pointsPerMatch} finals={form.teamFinals} />
          </>
        )}
        {!form.fixedTeams && (
          <NightSummary
            players={form.maxPlayers}
            courts={coachedForm ? form.courts - 1 : form.courts}
            durationMin={form.durationMin}
            points={form.pointsPerMatch}
            label="players (max)"
            beginnerCourt={form.beginnerCourt && !coachedForm}
            courtName={beginnerCourtName}
            coachNote={
              coachedForm
                ? `Court ${beginnerCourtName} is the coached court: players whose level is New train there and aren't in the draw. These numbers are for the tournament on the other ${form.courts - 1} court${form.courts - 1 === 1 ? "" : "s"}.`
                : undefined
            }
            folded
            onPick={(pointsPerMatch) => setForm({ ...form, pointsPerMatch })}
          />
        )}
        <FineTune custom={false} title="More options" what={`${form.prices.priceCents ? `Price (men ${money(form.prices.priceCents)}, women ${money(form.prices.priceWomenCents ?? form.prices.priceCents)})` : "Free game"}, payment reminder, points, court numbers, mixed pairs, levels, beginner court, teams`}>
          <PriceFields value={form.prices} onChange={(prices) => setForm({ ...form, prices })} remindDays={form.paymentRemindDays} onRemindDays={(paymentRemindDays) => setForm({ ...form, paymentRemindDays })} />
          <div className="space-y-2 rounded-2xl border border-line px-3.5 py-2">
            <StepperField label="Points per game" value={form.pointsPerMatch} min={4} max={99} onChange={(pointsPerMatch) => setForm({ ...form, pointsPerMatch })} />
            <CourtNumbersField numbersOnly courts={form.courts} value={form.courtLabels} onChange={(courtLabels, courts) => setForm({ ...form, courtLabels, courts })} />
          </div>
          <StylePicker value={form.format} onChange={(format) => setForm({ ...form, format })} teams={form.fixedTeams} />
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line px-3.5 py-3">
            <input type="checkbox" className="mt-0.5 size-5 accent-royal" checked={form.mixedPairs} onChange={(e) => setForm({ ...form, mixedPairs: e.target.checked })} />
            <span>
              <span className="block text-sm font-bold text-navy"><Icon name="pairs" /> Mixed pairs</span>
              <span className="block text-xs text-muted">One woman + one man per team when possible.</span>
            </span>
          </label>
          <GroupByLevelToggle checked={form.groupByLevel} onChange={(groupByLevel) => setForm({ ...form, groupByLevel })} />
          {form.courts >= 2 && !form.fixedTeams && (
            <BeginnerCourtToggle
              checked={form.beginnerCourt}
              courts={form.courts}
              courtLabels={fitCourtLabels(parseCourtLabels(form.courtLabels), form.courts)}
              courtNo={form.beginnerCourtNo}
              onCourtChange={(beginnerCourtNo) => setForm({ ...form, beginnerCourtNo })}
              coached={form.beginnerCourtCoached}
              onCoachedChange={(beginnerCourtCoached) => setForm({ ...form, beginnerCourtCoached })}
              maxNewbies={form.maxNewbies}
              onMaxNewbiesChange={(maxNewbies) => setForm({ ...form, maxNewbies })}
              onChange={(beginnerCourt) => setForm({ ...form, beginnerCourt })}
            />
          )}
          {!form.fixedTeams && (
            <CompetitiveToggle
              checked={form.competitiveSitouts}
              onChange={(competitiveSitouts) => setForm({ ...form, competitiveSitouts })}
              afterRound={form.competitiveAfterRound}
              onAfterRoundChange={(competitiveAfterRound) => setForm({ ...form, competitiveAfterRound })}
            />
          )}
          <TeamsToggle checked={form.fixedTeams} onChange={(fixedTeams) => setForm({ ...form, fixedTeams, teamFinals: 0 })} />
        </FineTune>
        {/* Always in reach: the form scrolls behind it. */}
        <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 space-y-2 border-t border-line bg-white px-5 pb-5 pt-3">
          <ErrorNote message={err} />
          <Button className="w-full" size="lg" busy={busy} type="submit">
            Create session
          </Button>
        </div>
      </form>
    </Modal>
  );
}
