import { Icon } from "../components/Icon";
import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Api, useLoad } from "../lib/api";
import { dateParts, firstName, fmtTimeRange, fromLocalInputValue } from "../lib/format";
import { SESSION_STATUS_LABEL } from "../../shared/types";
import type { FormatKey, SessionStatus, SessionSummary } from "../../shared/types";
import { homeNights, isIn } from "../../shared/homeNights";
import { ActivateOnHome } from "../components/ActivateDialog";
import { isNewcomer } from "../../shared/activate";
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
import { STANDARD_PRICES, money } from "../../shared/payments";
import type { NightPrices } from "../../shared/payments";
import { TeamsToggle } from "../components/TeamsToggle";
import { Badge, Button, Card, EmptyState, ErrorNote, Field, Input, Modal, PageSpinner, ProgressBar, StepperField, cls } from "../components/ui";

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

function SessionCard({ s, invite = false }: { s: SessionSummary; invite?: boolean }) {
  const done = s.status === "complete";
  const joined = !done && isIn(s);
  const full = s.confirmedCount >= s.maxPlayers;
  // `invite`: a night they aren't in yet opens its sign-up page, with the price and the join button.
  return (
    <Link to={invite && s.status === "open" ? `/join/${s.inviteCode}` : `/app/sessions/${s.id}`} className="block">
      <Card className="flex items-center gap-4 transition-shadow hover:shadow-md">
        <DateBlock ms={s.startsAt} muted={done} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="min-w-0 break-words font-black leading-snug text-navy">{s.name}</p>
            {joined && (
              <Badge tone={s.myStatus === "waitlist" ? "amber" : "emerald"}>{s.myStatus === "waitlist" ? "On the waitlist" : "You're in"}</Badge>
            )}
            {invite && s.status === "open" && full ? (
              <Badge tone="amber">Full, join the waitlist</Badge>
            ) : (
              // Once they're in, "open for signup" is news for other people.
              !(joined && s.status === "open") && <Badge tone={statusTone(s.status)}>{SESSION_STATUS_LABEL[s.status]}</Badge>
            )}
          </div>
          <p className="mt-0.5 text-sm text-help">{fmtTimeRange(s.startsAt, s.durationMin)}</p>
          {s.venue && <p className="text-sm text-help">{s.venue}</p>}
          {done ? (
            <p className="mt-1 text-sm font-semibold text-navy">
              <Icon name="trophy" /> {s.winnerName ?? "No scores recorded"}
            </p>
          ) : (
            <div className="mt-2 flex items-center gap-3">
              <ProgressBar value={s.confirmedCount} max={s.maxPlayers} className="max-w-40" />
              <span className="tabular whitespace-nowrap text-xs font-semibold text-help">
                {s.confirmedCount} / {s.maxPlayers}
              </span>
            </div>
          )}
        </div>
        <span className="text-faint">›</span>
      </Card>
    </Link>
  );
}

export function Home() {
  const { data, error, loading, reload } = useLoad(() => Api.me(), []);
  const { data: page } = useLoad(() => Api.myPage(), []);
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
  const { upNext, canJoin, past } = homeNights(data.sessions, (s) => isAdmin || (isOrganizer && myGroups.has(s.groupId)), Date.now());

  return (
    <div className="space-y-8">
      {/* On a phone the buttons drop to their own row when the name leaves no room for them. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-black tracking-tight text-navy">Hey {firstName(data.user.name)}</h1>
          {page && (
            <Link to={page.path} className="inline-flex min-h-11 items-center gap-1.5 font-bold text-royal hover:text-royal-dark">
              <Icon name="trophy" /> See and share my player page
            </Link>
          )}
          {isOrganizer && (
            <Link to="/app/payout?next=%2Fapp" className="flex min-h-11 items-center gap-1.5 font-bold text-royal hover:text-royal-dark">
              <Icon name="pay" /> How you get paid
            </Link>
          )}
        </div>
        {isOrganizer && (
          <div className="flex grow items-center gap-2 sm:grow-0">
            {isAdmin && (
              <Link to="/app/members">
                <Button variant="outline" className="whitespace-nowrap" aria-label="Members">
                  <Icon name="members" /><span className="hidden sm:inline">&nbsp;Members</span>
                </Button>
              </Link>
            )}
            <Button className="grow whitespace-nowrap sm:grow-0" aria-label="New session" onClick={() => setShowCreate(true)}>
              + New session
            </Button>
          </div>
        )}
      </div>

      {(upNext.length > 0 || canJoin.length === 0) && (
        <section>
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted">Up next</h2>
          {upNext.length === 0 ? (
            isOrganizer ? (
              <EmptyState title="No sessions yet" hint="Set one up in 20 seconds — add names, share a link, or just start.">
                <Button onClick={() => setShowCreate(true)}>Create your first session</Button>
              </EmptyState>
            ) : (
              <EmptyState
                title="No nights open right now"
                hint="You're signed up. The next night shows up here as soon as it opens."
              />
            )
          ) : (
            <div className="space-y-3">
              {upNext.map((s) => (
                <SessionCard key={s.id} s={s} />
              ))}
            </div>
          )}
        </section>
      )}

      {canJoin.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted">Nights you can join</h2>
          <div className="space-y-3">
            {canJoin.map((s) => (
              <SessionCard key={s.id} s={s} invite />
            ))}
          </div>
        </section>
      )}

      {past.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted">Past sessions</h2>
          <div className="space-y-3">
            {past.map((s) => (
              <SessionCard key={s.id} s={s} />
            ))}
          </div>
        </section>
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
        <FineTune custom={false} title="More options" what={`${form.prices.priceCents ? `Price (men ${money(form.prices.priceCents)}, women ${money(form.prices.priceWomenCents ?? form.prices.priceCents)})` : "Free game"}, points, court numbers, mixed pairs, levels, beginner court, teams`}>
          <PriceFields value={form.prices} onChange={(prices) => setForm({ ...form, prices })} />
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
