import { ask } from "../components/Ask";
import type { Question } from "../components/Ask";
import { Icon, Medal } from "../components/Icon";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Api, usePoll } from "../lib/api";
import { fmtTimeRange, fromLocalInputValue, toLocalInputValue } from "../lib/format";
import { SESSION_STATUS_LABEL } from "../../shared/types";
import type { MatchRow, PlayerRow, RoundRow, SessionDetail } from "../../shared/types";
import { estimateRounds } from "../../shared/timing";
import { resultsText } from "../../shared/share";
import {
  Avatar,
  Badge,
  Button,
  Card,
  ErrorNote,
  Field,
  Input,
  InfoRow,
  Modal,
  PageSpinner,
  ProgressBar,
  SectionHeader,
  Spinner,
  StatCell,
  StepperField,
  cls,
} from "../components/ui";
import { ScoreEntry } from "../components/ScoreEntry";
import { StandingsTable, perGame, rankStyle } from "../components/StandingsTable";
import { statusTone } from "./Home";
import { StylePicker } from "../components/StylePicker";
import { GenderBadge, GenderSelect, GenderToggle } from "../components/GenderSelect";
import { LevelSelect, LevelToggle } from "../components/LevelSelect";
import { GroupByLevelToggle } from "../components/GroupByLevelToggle";
import { TeamsToggle } from "../components/TeamsToggle";
import { BeginnerCourtToggle, CompetitiveToggle, NewbieToggle } from "../components/BeginnerCourtToggle";
import { DropCountdown } from "../components/DropCountdown";
import { belowTheCut, dropOn } from "../../shared/drop";
import { FineTune, NightTypePicker } from "../components/NightTypePicker";
import { NIGHT_TYPES, flagsOf, nightTypeOf } from "../../shared/nightTypes";
import { PartnerSelect } from "../components/PartnerSelect";
import { CourtNumbersField } from "../components/CourtNumbersField";
import { courtLabel, fitCourtLabels, parseCourtLabels } from "../../shared/courts";
import { ladderCourts } from "../../shared/formats/pools";
import { formatPhone, normalizePhone, realEmail } from "../../shared/phone";
import { playerSuggestions } from "../../shared/members";
import type { MemberRow } from "../../shared/members";
import { genderMeta } from "../../shared/genders";
import { NEWBIE, isNewbie, levelMeta } from "../../shared/levels";
import { waitingToStart } from "../../shared/swap";
import { courtBoard } from "../../shared/courtBoard";
import type { CourtView } from "../../shared/courtBoard";
import { onCourtNow, swapChoices } from "../../shared/swapChoices";
import type { SwapChoice } from "../../shared/swapChoices";
import { newbiesIn } from "../../shared/newbieCap";
import { NightSummary } from "../components/NightSummary";
import { formatMeta } from "../../shared/formatMeta";
import { WhatsAppCard } from "../components/WhatsAppCard";
import { PaymentsCard } from "../components/PaymentsCard";
import { MyPaymentCard, PayScreen } from "../components/PayScreen";
import { PriceFields, priceProblem } from "../components/PriceFields";

type Run = (key: string, fn: () => Promise<unknown>) => Promise<void>;
type ViewProps = { d: SessionDetail; isOrganizer: boolean; run: Run; busyKey: string | null };

export function SessionPage() {
  const { id = "" } = useParams();
  const { data, error, loading, reload } = usePoll(() => Api.session(id), 4000, [id]);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const navigate = useNavigate();

  const run: Run = async (key, fn) => {
    setBusyKey(key);
    setActionErr(null);
    try {
      await fn();
      reload();
    } catch (e) {
      setActionErr((e as Error).message);
    } finally {
      setBusyKey(null);
    }
  };

  if (loading && !data) return <PageSpinner />;
  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return null;

  const d = data;
  const isOrganizer = d.myRole === "organizer";
  // A player who hasn't paid gets the pay screen instead of the lobby, but only before the game: once it's on,
  // nothing stands between them and their court.
  const pay = isOrganizer ? null : d.myPayment;
  const payFirst = pay?.status === "unpaid" && (d.status === "open" || (d.status === "checkin" && d.rounds.length === 0));

  if (pay && payFirst) {
    return (
      <div className="space-y-4">
        {/* A slim header here, so the ways to pay show without scrolling. */}
        <div className="flex items-center gap-3 rounded-3xl bg-royal p-3 pr-5 text-white">
          <Link to="/app" aria-label="Back to sessions" className="shrink-0">
            <span className="flex size-10 items-center justify-center rounded-full bg-white text-navy shadow-md"><Icon name="back" /></span>
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-xl font-black leading-tight">{d.name}</h1>
            {d.startsAt != null && <p className="text-sm">{fmtTimeRange(d.startsAt, d.durationMin)}</p>}
            {d.venue && <p className="truncate text-sm">{d.venue}</p>}
          </div>
        </div>
        <ErrorNote message={actionErr} />
        <PayScreen d={d} p={pay} run={run} busyKey={busyKey} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Hero d={d} isOrganizer={isOrganizer} onSettings={() => setShowSettings(true)} />
      <LifecycleStepper d={d} isOrganizer={isOrganizer} run={run} busyKey={busyKey} />
      <ErrorNote message={actionErr} />
      {pay && d.status !== "cancelled" && <MyPaymentCard d={d} p={pay} run={run} busyKey={busyKey} />}

      {d.status === "draft" && <DraftView d={d} isOrganizer={isOrganizer} run={run} busyKey={busyKey} />}
      {d.status === "open" && <OpenView d={d} isOrganizer={isOrganizer} run={run} busyKey={busyKey} />}
      {d.status === "checkin" && <CheckinView d={d} isOrganizer={isOrganizer} run={run} busyKey={busyKey} />}
      {d.status === "active" && <ActiveView d={d} isOrganizer={isOrganizer} run={run} busyKey={busyKey} />}
      {d.status === "complete" && <CompleteView d={d} isOrganizer={isOrganizer} run={run} busyKey={busyKey} />}
      {d.status === "cancelled" && (
        <Card>
          <p className="text-muted">This session was cancelled.</p>
        </Card>
      )}

      {isOrganizer && d.priceCents != null && (d.rounds.length > 0 || d.status === "cancelled") && <PaymentsCard d={d} />}

      {!["cancelled", "complete"].includes(d.status) && <RulesCard d={d} />}

      {/* Mounted only while open, so the form starts from the session as it is now. */}
      {isOrganizer && showSettings && (
        <SettingsModal
          d={d}
          open
          onClose={() => setShowSettings(false)}
          run={run}
          busyKey={busyKey}
          onDeleted={() => navigate("/app")}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Hero: court banner + floating card with the essentials

function ShareIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v13" />
      <path d="M8 7l4-4 4 4" />
      <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  );
}

/**
 * Share opens the phone's share sheet (WhatsApp, iMessage…) and falls back to
 * copying on desktop. While the night is on it shares the invite link; once
 * it's finished, the results (podium, table and a link to the results page).
 */
function useShare(d: SessionDetail) {
  const [copied, setCopied] = useState(false);
  const results = d.status === "complete";
  const joinUrl = `${window.location.origin}/join/${d.inviteCode}`;
  const share = async () => {
    // The link goes inside the text (no separate url field): WhatsApp and the
    // macOS share sheet drop one of the two when both are given, so players got
    // the line without the link.
    const text = results
      ? resultsText({ name: d.name, standings: d.teamStandings ?? d.standings, beginnerStandings: d.beginnerStandings }, joinUrl)
      : `Join "${d.name}" on BH Padel: ${joinUrl}`;
    const title = results ? `${d.name} — results` : d.name;
    // Share sheet on phones only; on a computer the button just copies.
    const phone = window.matchMedia?.("(pointer: coarse)").matches;
    if (phone && typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return; // closed the sheet — nothing to do
      }
    }
    // On a computer the invite copies just the link (what the card shows).
    const copy = results ? text : joinUrl;
    try {
      await navigator.clipboard.writeText(copy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt("Copy this:", copy);
    }
  };
  return { share, copied, results };
}

function ShareButton({ d }: { d: SessionDetail }) {
  const { share, copied, results } = useShare(d);
  return (
    <button
      type="button"
      onClick={share}
      title={results ? "Share the results" : "Share the invite link with players"}
      className="flex h-10 items-center gap-1.5 rounded-full bg-navy px-3.5 text-xs font-bold text-white shadow-md hover:bg-royal"
    >
      {copied ? (
        <>
          <Icon name="check" /> {results ? "Results copied" : "Link copied"}
        </>
      ) : (
        <>
          <ShareIcon />
          Share
        </>
      )}
    </button>
  );
}

function Hero({ d, isOrganizer, onSettings }: { d: SessionDetail; isOrganizer: boolean; onSettings: () => void }) {
  // Share is always there: the invite link before the night, the results after.
  const shareable = d.status !== "cancelled";
  return (
    <div>
      {/* The organizer's tools sit in a slim row above the banner, so the banner
          keeps just the way back and Share. */}
      {isOrganizer && (
        <div className="-mt-1 mb-2 flex justify-end gap-1">
          <a
            href={`/print?session=${d.id}`}
            target="_blank"
            rel="noreferrer"
            title="Printable pen & paper sheet"
            className="flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-muted hover:bg-line hover:text-navy"
          >
            <Icon name="print" /> Print
          </a>
          <button
            type="button"
            aria-label="Settings"
            title="Session settings — style, courts, points, time"
            onClick={onSettings}
            className="flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-muted hover:bg-line hover:text-navy"
          >
            <Icon name="settings" /> Settings
          </button>
        </div>
      )}
      <div className="court-banner relative min-h-36 rounded-3xl px-3 pb-16 pt-3">
        <div className="flex items-center justify-between gap-2">
          <Link to="/app" aria-label="Back to sessions" className="shrink-0">
            <span className="flex size-10 items-center justify-center rounded-full bg-white text-navy shadow-md"><Icon name="back" /></span>
          </Link>
          {shareable && <ShareButton d={d} />}
        </div>
      </div>
      <Card className="relative -mt-12 mx-3 shadow-lg">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={statusTone(d.status)}>
            {d.status === "checkin" && d.rounds.length > 0 ? "Paused" : SESSION_STATUS_LABEL[d.status]}
          </Badge>
          {(() => {
            const t = nightTypeOf(d);
            return t ? <Badge tone="zinc"><Icon name={NIGHT_TYPES[t].icon} /> {NIGHT_TYPES[t].name}</Badge> : null;
          })()}
          {d.mixedPairs && <Badge tone="zinc"><Icon name="pairs" /> Mixed pairs</Badge>}
          {d.groupByLevel && <Badge tone="zinc"><Icon name="levels" /> Grouped by level</Badge>}
          {d.fixedTeams && <Badge tone="zinc"><Icon name="teams" /> Fixed teams</Badge>}
          {d.beginnerCourt && !d.fixedTeams && (
            <Badge tone="zinc">
              <Icon name={d.beginnerCourtCoached ? "coach" : "beginner"} /> {d.beginnerCourtCoached ? "Coached court" : "Beginner court"} {courtLabel(d.courtLabels, d.beginnerCourtNo)}
            </Badge>
          )}
          {d.competitiveSitouts && <Badge tone="zinc"><Icon name="drop" /> Drop after round {d.competitiveAfterRound}</Badge>}
          {d.finals && <Badge tone="lime"><Icon name="trophy" /> Finals</Badge>}
        </div>
        <h1 className="mt-2 text-2xl font-black leading-tight tracking-tight text-navy">{d.name}</h1>
        {d.startsAt != null && <p className="mt-1 text-sm text-muted">{fmtTimeRange(d.startsAt, d.durationMin)}</p>}
        {d.venue && <p className="text-sm text-muted"><Icon name="pin" /> {d.venue}</p>}
        <div className="mt-4 grid grid-cols-[1.5fr_1fr_1fr_1fr] gap-2 border-t border-line pt-4">
          <StatCell label="Format" value={formatMeta(d.format).name} />
          <StatCell label="Points" value={d.pointsPerMatch} />
          <StatCell label="Courts" value={d.courtLabels.length ? d.courtLabels.join(",") : d.courts} />
          <StatCell label="Time" value={d.durationMin ? `${d.durationMin}m` : "—"} />
        </div>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The session journey: Players → Play → Results. No check-in step: whoever is
// signed up plays, and anyone who doesn't show gets ✕'d. A paused game
// ("checkin" with rounds played) is still Play; "checkin" before any round only
// exists on sessions from before the step was dropped, and counts as Players.

const FINISH: Question = {
  title: "Finish the night?",
  body: "The standings lock and everyone sees the final results. You can reopen it if you need to.",
  yes: "Finish the night",
  no: "Keep playing",
};

const STEPS = ["Players", "Play", "Results"] as const;

function stepOf(d: SessionDetail): number {
  if (d.status === "complete") return 2;
  if (d.status === "active" || (d.status === "checkin" && d.rounds.length > 0)) return 1;
  return 0;
}

function LifecycleStepper({ d, isOrganizer, run, busyKey }: ViewProps) {
  if (d.status === "cancelled") return null;
  const current = stepOf(d);

  const advance = async (target: number) => {
    if (!isOrganizer || target !== current + 1 || busyKey) return;
    if (target === 2) {
      if (d.status === "active" && (await ask(FINISH))) {
        run("finish", () => Api.sessionAction(d.id, "complete"));
      }
      return;
    }
    run("start", () => Api.sessionAction(d.id, "start"));
  };

  return (
    <div className="flex items-center gap-1 px-1 py-1">
      {STEPS.map((label, i) => {
        const done = i < current;
        const cur = i === current;
        const clickable = isOrganizer && i === current + 1 && (i === 1 || d.status === "active");
        return (
          <Fragment key={label}>
            {i > 0 && <span className={cls("h-px min-w-3 flex-1", done || cur ? "bg-royal" : "bg-line-strong")} />}
            <button
              type="button"
              disabled={!clickable}
              onClick={() => advance(i)}
              title={clickable ? `Go to ${label}` : undefined}
              className={cls(
                "flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold transition-colors",
                cur
                  ? "bg-royal text-white"
                  : done
                    ? "text-royal"
                    : clickable
                      ? "text-muted hover:bg-line hover:text-navy"
                      : "text-help",
              )}
            >
              <span
                className={cls(
                  "flex size-4 items-center justify-center rounded-full text-[10px] font-black",
                  cur ? "bg-white text-royal" : done ? "bg-royal text-white" : "bg-line text-help",
                )}
              >
                {done ? <Icon name="check" className="size-3" /> : i + 1}
              </span>
              <span>{label}</span>
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Rules

function RulesCard({ d }: { d: SessionDetail }) {
  // Open before the session starts (new players read them); folded once play is under way.
  const [open, setOpen] = useState(["draft", "open", "checkin"].includes(d.status));
  const n = d.pointsPerMatch;
  const half = Math.ceil(n / 2);
  const lo = Math.floor(n / 2);
  // Two finishing scores for this points setting, e.g. 9–5 or 7–7 for 14.
  const example = `${n - lo + 2}–${lo - 2} or ${n - lo}–${lo}`;
  return (
    <Card className={cls("transition-colors", !open && "hover:border-line-strong")}>
      <button
        type="button"
        aria-expanded={open}
        className="flex w-full items-center gap-3 text-left"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-canvas text-xl"><Icon name="rules" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-black leading-tight text-navy">The rules of {formatMeta(d.format).name} tournament</span>
          <span className="mt-0.5 block truncate text-xs text-muted">
            {open ? "Scoring · serving · winning" : "Tap to read how to play"}
          </span>
        </span>
        <span className="flex h-8 shrink-0 items-center rounded-full bg-canvas px-3 text-xs font-bold text-navy">
          {open ? "Hide" : "Read"} <Icon name={open ? "up" : "down"} className="ml-1" />
        </span>
      </button>
      {open && (
        <div className="mt-3 divide-y divide-line border-t border-line">
          <InfoRow icon={<Icon name="target" />}>
            <b>Games to {n} points.</b> Every rally scores; the game ends when the scores add up to {n} (e.g. {example}).
          </InfoRow>
          <InfoRow icon={<Icon name="ball" />}>
            <b>Each player serves 4 points in a row</b>, then the serve passes to the other team: top team's first
            server → bottom team's first → top team's second → bottom team's second, and round again. Switch ends at{" "}
            {half}.
          </InfoRow>
          <InfoRow icon={<Icon name="trophy" />}>
            <b>Most points wins{d.fixedTeams ? " — as a team" : ""}.</b> Ties are allowed.
          </InfoRow>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Settings

function SettingsModal({
  d,
  open,
  onClose,
  run,
  busyKey,
  onDeleted,
}: {
  d: SessionDetail;
  open: boolean;
  onClose: () => void;
  run: Run;
  busyKey: string | null;
  onDeleted: () => void;
}) {
  const [form, setForm] = useState({
    name: d.name,
    venue: d.venue ?? "",
    when: toLocalInputValue(d.startsAt),
    durationMin: d.durationMin ?? 0,
    courts: d.courts,
    courtLabels: d.courtLabels.join(", "),
    maxPlayers: d.maxPlayers,
    pointsPerMatch: d.pointsPerMatch,
    format: d.format,
    mixedPairs: d.mixedPairs,
    groupByLevel: d.groupByLevel,
    fixedTeams: d.fixedTeams,
    beginnerCourt: d.beginnerCourt,
    beginnerCourtNo: d.beginnerCourtNo,
    beginnerCourtCoached: d.beginnerCourtCoached,
    maxNewbies: d.maxNewbies,
    competitiveSitouts: d.competitiveSitouts,
    competitiveAfterRound: d.competitiveAfterRound,
    prices: { priceCents: d.priceCents, priceWomenCents: d.priceWomenCents, priceNewbieCents: d.priceNewbieCents },
  });
  const pricesWrong = priceProblem(form.prices);
  // Every score on the board adds up to the points per game, so they can't change once one is in.
  const pointsLocked = d.rounds.some((r) => r.matches.some((m) => m.scoreA != null));
  const live = d.rounds.length > 0;
  return (
    <Modal open={open} onClose={onClose} title="Session settings">
      <div className="space-y-4">
        <Field label="Name">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        {d.status !== "complete" && (
          <NightTypePicker
            flags={form}
            courts={form.courts}
            onChange={(key) => setForm({ ...form, ...flagsOf(key) })}
            hint={d.rounds.length > 0 ? "A change applies from the next round dealt." : undefined}
          />
        )}
        <Field label="When">
          <Input type="datetime-local" value={form.when} onChange={(e) => setForm({ ...form, when: e.target.value })} />
        </Field>
        <Field label="Venue">
          <Input value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} />
        </Field>
        <CourtNumbersField courts={form.courts} value={form.courtLabels} onChange={(courtLabels, courts) => setForm({ ...form, courtLabels, courts })} />
        {/* − / + rows: one tap per change, and the number itself can be typed over. */}
        <div className="divide-y divide-line rounded-2xl border border-line px-3.5 py-1">
          <StepperField label="Max players" value={form.maxPlayers} min={4} max={64} onChange={(maxPlayers) => setForm({ ...form, maxPlayers })} />
          <StepperField
            label="Points per game"
            hint={pointsLocked ? "Locked once a score is in — undo those rounds to change it" : undefined}
            disabled={pointsLocked}
            value={pointsLocked ? d.pointsPerMatch : form.pointsPerMatch}
            min={4}
            max={99}
            onChange={(pointsPerMatch) => setForm({ ...form, pointsPerMatch })}
          />
          <StepperField label="Court time (min)" presets={[60, 90, 120]} step={15} value={form.durationMin} min={0} max={600} onChange={(durationMin) => setForm({ ...form, durationMin })} />
        </div>
        <FineTune custom={nightTypeOf(form) == null}>
          {d.status !== "complete" && <StylePicker value={form.format} onChange={(format) => setForm({ ...form, format })} teams={form.fixedTeams} />}
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line px-3.5 py-3">
            <input
              type="checkbox"
              className="mt-0.5 size-5 accent-royal"
              checked={form.mixedPairs}
              onChange={(e) => setForm({ ...form, mixedPairs: e.target.checked })}
            />
            <span>
              <span className="block text-sm font-bold text-navy"><Icon name="pairs" /> Mixed pairs</span>
              <span className="block text-xs text-muted">
                One woman + one man per team when possible. Applies from the next round.
              </span>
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
              note={live ? "Applies from the next round." : undefined}
              onChange={(beginnerCourt) => setForm({ ...form, beginnerCourt })}
            />
          )}
          <CompetitiveToggle
            checked={form.competitiveSitouts}
            note={live ? "Applies from the next round dealt." : undefined}
            onChange={(competitiveSitouts) => setForm({ ...form, competitiveSitouts })}
            afterRound={form.competitiveAfterRound}
            onAfterRoundChange={(competitiveAfterRound) => setForm({ ...form, competitiveAfterRound })}
          />
          <TeamsToggle
            checked={form.fixedTeams}
            note={live ? "Applies from the next round." : undefined}
            onChange={(fixedTeams) => setForm({ ...form, fixedTeams })}
          />
        </FineTune>
        <PriceFields value={form.prices} onChange={(prices) => setForm({ ...form, prices })} />
        <ErrorNote message={pricesWrong} />
        <Button
          className="w-full"
          busy={busyKey === "settings"}
          disabled={!!pricesWrong}
          onClick={() =>
            run("settings", async () => {
              await Api.updateSession(d.id, {
                name: form.name,
                venue: form.venue || null,
                startsAt: fromLocalInputValue(form.when),
                durationMin: form.durationMin || null,
                courts: form.courts,
                courtLabels: parseCourtLabels(form.courtLabels),
                maxPlayers: form.maxPlayers,
                // Locked once a score is in (one may have come in since the form opened).
                pointsPerMatch: pointsLocked ? d.pointsPerMatch : form.pointsPerMatch,
                format: form.format,
                mixedPairs: form.mixedPairs,
                groupByLevel: form.groupByLevel,
                fixedTeams: form.fixedTeams,
                beginnerCourt: form.beginnerCourt && !form.fixedTeams,
                beginnerCourtNo: form.beginnerCourtNo,
                beginnerCourtCoached: form.beginnerCourtCoached,
                maxNewbies: form.maxNewbies,
                competitiveSitouts: form.competitiveSitouts,
                competitiveAfterRound: form.competitiveAfterRound,
                ...form.prices,
              });
              onClose();
            })
          }
        >
          Save changes
        </Button>
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          {d.status !== "complete" && (
            <Button
              variant="danger"
              size="sm"
              busy={busyKey === "cancel"}
              onClick={async () => {
                if (await ask({ title: "Cancel this night?", body: "It's off for everyone who signed up, and nobody new can join.", yes: "Cancel the night", no: "Keep it", danger: true })) {
                  run("cancel", () => Api.sessionAction(d.id, "cancel"));
                  onClose();
                }
              }}
            >
              Cancel session
            </Button>
          )}
          <Button
            variant="danger"
            size="sm"
            busy={busyKey === "delete"}
            onClick={async () => {
              if (await ask({ title: "Delete this night?", body: "Its players, scores and results go with it. This can't be undone.", yes: "Delete the night", no: "Keep it", danger: true })) {
                run("delete", async () => {
                  await Api.deleteSession(d.id);
                  onDeleted();
                });
              }
            }}
          >
            Delete
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Shared cards

function InviteCard({ d }: { d: SessionDetail }) {
  const joinUrl = `${window.location.origin}/join/${d.inviteCode}`;
  const { share, copied } = useShare(d);
  return (
    <Card>
      <SectionHeader title="Invite players" />
      <p className="mb-3 truncate rounded-2xl bg-canvas px-3 py-2.5 font-mono text-xs text-royal">{joinUrl}</p>
      <Button onClick={share}>
        {copied ? (
          <>
            <Icon name="check" /> Link copied
          </>
        ) : (
          <>
            <ShareIcon />
            Share invite link
          </>
        )}
      </Button>
    </Card>
  );
}

const firstName = (s: string) => s.trim().toLowerCase().split(/\s+/)[0] ?? "";

/**
 * "Daniel Bogatin" joined with an account while the organizer had already added
 * guest "Daniel": offer a one-tap merge (the guest entry keeps its history).
 */
function MergeHint({ d, p, run, busyKey }: { d: SessionDetail; p: PlayerRow; run: Run; busyKey: string | null }) {
  if (p.isGuest) return null;
  const candidates = d.players.filter((g) => g.isGuest && g.status !== "dropped" && firstName(g.name) === firstName(p.name));
  if (candidates.length === 0) return null;
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-muted">
      Same person as
      {candidates.map((g) => (
        <button
          key={g.id}
          type="button"
          disabled={busyKey === `merge-${p.id}`}
          className="rounded-full bg-amber-soft px-2 py-0.5 font-bold text-amber-dark hover:brightness-95 disabled:opacity-50"
          onClick={async () => {
            if (await ask({ title: `Is ${p.name} the same person as ${g.name}?`, body: `The two become one player, and ${g.name}'s results are kept.`, yes: "Yes, merge them", no: "No, keep both" })) {
              run(`merge-${p.id}`, () => Api.playerAction(d.id, p.id, "merge", { into: g.id }));
            }
          }}
        >
          {g.name}?
        </button>
      ))}
    </span>
  );
}

/** Organizer-only: how many levels are set, and what grouping does with them. */
function LevelHint({ players }: { players: PlayerRow[] }) {
  const set = players.filter((p) => p.level != null).length;
  return (
    <p className="rounded-xl bg-canvas px-3 py-2 text-xs text-muted">
      <Icon name="levels" /> Levels set: <b className={set < players.length ? "text-amber-dark" : "text-navy"}>{set}</b> of {players.length}
      {set < players.length && " (unset = intermediate)"} · players only see their own
    </p>
  );
}

/** The partner who plays with this player, if both still link to each other. */
function partnerOf(d: SessionDetail, p: PlayerRow): PlayerRow | undefined {
  const q = p.partnerId ? d.players.find((x) => x.id === p.partnerId) : undefined;
  return q && q.partnerId === p.id && q.status !== "dropped" ? q : undefined;
}

/**
 * What a round can fill from these players. With Keep teams together only whole
 * teams play: pairs who are both here, plus the unpaired paired up (the engine's rule).
 */
/** The newbie cap, where the organizer manages the roster: how many of the newbie places are taken. */
function NewbieSpotsNote({ d }: { d: SessionDetail }) {
  if (d.myRole !== "organizer" || !d.beginnerCourt || d.fixedTeams || d.maxNewbies == null) return null;
  const taken = newbiesIn(d.players);
  const waiting = d.players.filter((p) => p.newbie && p.status === "waitlist").length;
  const over = taken > d.maxNewbies;
  return (
    <p className={cls("mb-2 mt-1 text-xs", over ? "font-semibold text-rose-dark" : "text-muted")} data-testid="newbie-spots">
      <Icon name="beginner" /> Newbies: {taken} of {d.maxNewbies} spots
      {over ? " — over your cap" : taken === d.maxNewbies ? " — full, the next Newbie to sign up is waitlisted" : ""}
      {waiting > 0 && ` · ${waiting} waitlisted`}
    </p>
  );
}

/** Main games without a score that a player is down for and that are on court now — being played, or ready to start. */
function gamesOnCourt(d: SessionDetail, playerId: string): { round: number; court: number }[] {
  const latest = d.rounds[d.rounds.length - 1];
  const prior = d.rounds[d.rounds.length - 2];
  const dealtAhead = !!prior && !prior.complete;
  const playing = dealtAhead ? prior : latest;
  const upNext = dealtAhead ? latest : undefined;
  if (!playing) return [];
  const mine = (m: MatchRow) => m.scoreA == null && m.status === "pending" && [...m.a, ...m.b].includes(playerId);
  const live = playing.matches.map((m) => ({ court: m.court, players: [...m.a, ...m.b], finished: m.status === "confirmed" }));
  return [
    ...playing.matches.filter(mine).map((m) => ({ round: playing.number, court: m.court })),
    ...(upNext?.matches ?? [])
      .filter((m) => mine(m) && !waitingToStart(live, { court: m.court, players: [...m.a, ...m.b] }))
      .map((m) => ({ round: upNext!.number, court: m.court })),
  ];
}

/**
 * Moving someone to the beginner court mid-tournament. Games that haven't
 * started are re-dealt without them on their own; a game that's on court is the
 * organizer's call, because the app can't see whether it has begun. Null: they
 * closed the question, so nobody moves.
 */
async function takeOffNow(d: SessionDetail, p: PlayerRow): Promise<boolean | null> {
  if (d.status !== "active" || !d.beginnerCourt || d.fixedTeams) return false;
  const [game] = gamesOnCourt(d, p.id);
  if (!game) return false;
  return ask({
    title: `Take ${p.name} off now?`,
    body: `They're in round ${game.round} on Court ${courtLabel(d.courtLabels, game.court)}. Take them off and whoever has waited most comes on, or let them finish that game before they move to the beginner court.`,
    yes: "Take them off now",
    no: "Let them finish first",
  });
}

/** The organizer sets a level. "Newbie" can pull someone off a game, so that asks first; closing the question changes nothing. */
async function changeLevel(d: SessionDetail, p: PlayerRow, level: number | null, run: Run) {
  const now = isNewbie(level) && !p.newbie ? await takeOffNow(d, p) : false;
  if (now === null) return;
  await run(`lvl-${p.id}`, () => Api.playerAction(d.id, p.id, "set_level", { level, now }));
}

/** The beginner court is out of the main rounds tonight: a coached court, or one running its own games. */
const setAside = (d: SessionDetail) => d.coachedActive || d.poolsActive;

function roundCapacity(d: SessionDetail, everyone: PlayerRow[]) {
  // Beginner court set aside (coaching, or its own games): the newbies aren't in the rounds and that court isn't dealt in them.
  const here = setAside(d) ? everyone.filter((p) => !p.newbie) : everyone;
  const courtsInPlay = setAside(d) ? d.courts - 1 : d.courts;
  let playable = here.length;
  if (d.fixedTeams) {
    const ids = new Set(here.map((p) => p.id));
    const pairs = here.filter((p) => {
      const q = partnerOf(d, p);
      return q && ids.has(q.id) && p.id < q.id;
    }).length;
    playable = 2 * (pairs + Math.floor(here.filter((p) => !partnerOf(d, p)).length / 2));
  }
  const courts = Math.min(courtsInPlay, Math.floor(playable / 4));
  return { playable, courts, sitting: here.length - courts * 4 };
}
const signedUp = (d: SessionDetail) => d.players.filter((p) => p.status === "confirmed" || p.status === "checked_in");
const checkedIn = (d: SessionDetail) => d.players.filter((p) => p.status === "checked_in");

/** Keep teams together: who's paired, who'll be paired for you, who can't play. */
function PairingHint({ d }: { d: SessionDetail }) {
  // Before check-in everyone who's in counts; from check-in on, only who's here.
  const live = d.status === "checkin" || d.status === "active";
  const here = d.players.filter((p) => (live ? p.status === "checked_in" : p.status === "confirmed" || p.status === "checked_in"));
  const hereIds = new Set(here.map((p) => p.id));
  const teams = here.filter((p) => {
    const q = partnerOf(d, p);
    return q && hereIds.has(q.id) && p.id < q.id;
  }).length;
  const waiting = here.filter((p) => {
    const q = partnerOf(d, p);
    return q && !hereIds.has(q.id);
  });
  const singles = here.filter((p) => !partnerOf(d, p)).length;
  const how = d.mixedPairs
    ? "woman + man where possible"
    : d.groupByLevel
      ? "same level together"
      : here.some((p) => p.level != null)
        ? "stronger with weaker, by level"
        : "at random — set levels to balance them";
  return (
    <p className="-mt-1 mb-3 rounded-xl bg-canvas px-3 py-2 text-xs text-muted">
      <Icon name="teams" /> Teams: <b className="text-navy">{teams}</b> paired
      {singles > 1 && (
        <>
          {" "}
          · <b className="text-navy">{singles - (singles % 2)}</b> player{singles - (singles % 2) === 1 ? "" : "s"} paired for you when the
          round is dealt ({how})
        </>
      )}
      {singles % 2 === 1 && " · 1 without a partner sits out (odd number)"}
      {waiting.length > 0 &&
        ` · ${waiting.map((p) => p.name).join(", ")} wait${waiting.length === 1 ? "s" : ""} for their partner to ${live ? "check in" : "join"}`}
      . Pick a partner below to pair people yourself.
    </p>
  );
}

function playerStatusBadge(p: PlayerRow) {
  switch (p.status) {
    case "checked_in":
      return <Badge tone="lime">here</Badge>;
    case "confirmed":
      return <Badge tone="sky">in</Badge>;
    case "waitlist":
      return <Badge tone="amber">waitlist</Badge>;
    case "dropped":
      return <Badge tone="zinc">out</Badge>;
  }
}

function PlayersCard({ d, isOrganizer, run, busyKey }: ViewProps) {
  const pools = d.beginnerCourt && !d.fixedTeams && d.courts >= 2;
  const visible = d.players.filter((p) => p.status !== "dropped");
  const dropped = d.players.filter((p) => p.status === "dropped");
  const inCount = d.counts.confirmed + d.counts.checkedIn;
  const { courts } = roundCapacity(d, signedUp(d));
  return (
    <Card>
      <SectionHeader
        title="Players"
        action={
          <span className="tabular text-sm font-bold text-navy">
            {inCount} <span className="font-medium text-muted">/ {d.maxPlayers}</span>
          </span>
        }
      />
      <ProgressBar value={inCount} max={d.maxPlayers} className="mb-1" />
      {/* Courts per round is in the start / check-in card; here only what needs attention. */}
      {(courts === 0 || d.counts.waitlist > 0) && (
        <p className="text-xs text-muted">
          {courts === 0 ? (inCount < 4 ? "Needs at least 4 players" : "Needs at least two full teams") : ""}
          {courts === 0 && d.counts.waitlist > 0 && " · "}
          {d.counts.waitlist > 0 && `${d.counts.waitlist} waitlisted`}
        </p>
      )}
      <NewbieSpotsNote d={d} />
      <div className="mb-3" />
      {isOrganizer && d.groupByLevel && visible.length > 0 && <LevelHint players={visible} />}
      {isOrganizer && d.fixedTeams && visible.length > 0 && <PairingHint d={d} />}

      {visible.length === 0 && <p className="py-4 text-center text-sm text-muted">Nobody yet — share the invite link or add names below.</p>}
      <ul className="divide-y divide-line">
        {visible.map((p) => (
          <li key={p.id} className="flex items-center gap-3 py-2.5">
            <Avatar name={p.name} photo={p.photo} size="sm" ring={p.id === d.myPlayerId} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold text-navy">
                {p.name}
                {!isOrganizer && <GenderBadge gender={p.gender} className="ml-1.5" />}
                {p.isGuest && <span className="ml-1.5 text-xs font-medium text-help">guest</span>}
                {p.id === d.myPlayerId && <span className="ml-1.5 text-xs font-bold text-royal">you</span>}
              </span>
              {/* Gender and level on one line, always settable (they carry over to the next night). */}
              {isOrganizer && (
                <span className="mt-1 flex flex-wrap items-center gap-1">
                  <GenderSelect
                    value={p.gender}
                    busy={busyKey === `g-${p.id}`}
                    onChange={(gender) => run(`g-${p.id}`, () => Api.playerAction(d.id, p.id, "set_gender", { gender }))}
                  />
                  <LevelSelect
                    compact
                    value={p.newbie ? NEWBIE : p.level}
                    busy={busyKey === `lvl-${p.id}`}
                    onChange={(level) => changeLevel(d, p, level, run)}
                  />
                  <ProfileBadges p={p} />
                  {d.fixedTeams && (
                    <PartnerSelect
                      player={p}
                      players={d.players}
                      busy={busyKey === `pt-${p.id}`}
                      onChange={(partnerId) => run(`pt-${p.id}`, () => Api.playerAction(d.id, p.id, "set_partner", { partnerId }))}
                    />
                  )}
                </span>
              )}
              {!isOrganizer && d.fixedTeams && partnerOf(d, p) && (
                <span className="block truncate text-xs text-muted"><Icon name="teams" /> with {partnerOf(d, p)!.name}</span>
              )}
              {isOrganizer && <MergeHint d={d} p={p} run={run} busyKey={busyKey} />}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              {/* Everyone listed is "in": only the waitlist gets a badge. */}
              {p.status === "waitlist" && playerStatusBadge(p)}
              {isOrganizer && p.status === "waitlist" && (
                <Button
                  size="sm"
                  variant="subtle"
                  busy={busyKey === `p-${p.id}`}
                  onClick={() => run(`p-${p.id}`, () => Api.playerAction(d.id, p.id, "promote"))}
                >
                  Bring in
                </Button>
              )}
              {isOrganizer && (
                <button
                  type="button"
                  className="flex size-8 items-center justify-center rounded-full text-faint hover:bg-rose-soft hover:text-rose-dark disabled:pointer-events-none"
                  title="Remove from the session"
                  aria-label={`Remove ${p.name}`}
                  disabled={busyKey === `p-${p.id}`}
                  onClick={() => run(`p-${p.id}`, () => Api.playerAction(d.id, p.id, "drop"))}
                >
                  {busyKey === `p-${p.id}` ? <Spinner className="size-4" /> : <Icon name="x" />}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {dropped.length > 0 && isOrganizer && (
        <div className="mt-2 border-t border-line pt-2">
          {dropped.map((p) => (
            <div key={p.id} className="flex items-center justify-between py-1.5 text-sm text-muted">
              <span className="line-through">{p.name}</span>
              <Button size="sm" variant="subtle" onClick={() => run(`p-${p.id}`, () => Api.playerAction(d.id, p.id, "restore"))}>
                Restore
              </Button>
            </div>
          ))}
        </div>
      )}
      {isOrganizer && <AddPlayerForm d={d} run={run} busyKey={busyKey} pools={pools} placeholder="Add player by name" />}
      {isOrganizer && pools && visible.length > 0 && <NewbieHint d={d} players={visible} />}
    </Card>
  );
}

/** Beginner court: how many are tagged, and the reminder that the tag is the organizer's call. */
function NewbieHint({ d, players }: { d: SessionDetail; players: PlayerRow[] }) {
  const n = players.filter((p) => p.newbie).length;
  if (d.beginnerCourtCoached) {
    return (
      <p className="mt-3 rounded-xl bg-canvas px-3 py-2 text-xs text-muted">
        <Icon name="coach" /> With the coach: <b className={n === 0 ? "text-amber-dark" : "text-navy"}>{n}</b> of {players.length} · they train on Court{" "}
        {courtLabel(d.courtLabels, d.beginnerCourtNo)} and aren't in the draw{n === 0 && " — set their level to New above"}. Change someone's level to bring them into the
        tournament.
      </p>
    );
  }
  return (
    <p className="mt-3 rounded-xl bg-canvas px-3 py-2 text-xs text-muted">
      <Icon name="beginner" /> Newbies (level New): <b className={n === 0 ? "text-amber-dark" : "text-navy"}>{n}</b> of {players.length} · they play Court{" "}
      {courtLabel(d.courtLabels, d.beginnerCourtNo)} among themselves{n === 0 && " — set a player's level to New above, or the court runs as a normal court"}
      {n > 0 && n < 4 && " — it takes 4 for a game there; until a fourth arrives they play the main draw"}.
    </p>
  );
}

function MyStatusCard({ d, run, busyKey }: { d: SessionDetail; run: Run; busyKey: string | null }) {
  const me = d.players.find((p) => p.id === d.myPlayerId);
  // The organizer manages their own spot from the roster like anyone else's.
  if (!me || me.status === "dropped" || d.myRole === "organizer") return null;
  return (
    <Card className="border-royal/30 bg-royal-soft/40">
      {me.status === "waitlist" ? (
        <p className="text-sm font-semibold text-amber-dark">You're on the waitlist — you'll move up automatically if a spot opens.</p>
      ) : me.status === "checked_in" ? (
        <p className="text-sm font-semibold text-navy">
          {d.rounds.length > 0
            ? "You're in. The game resumes when the organizer deals the next round."
            : "You're in. Pairings drop when the organizer starts the session."}
        </p>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-navy">You're in <Icon name="check" /></p>
          <Button variant="subtle" size="sm" busy={busyKey === "leave"} onClick={() => run("leave", () => Api.leave(d.id))}>
            Can't make it
          </Button>
        </div>
      )}
      {me.status === "confirmed" && (d.myPayment?.status === "sent" || d.myPayment?.status === "confirmed") && (
        <p className="mt-1 text-xs text-muted">If you can't make it, ask {d.myPayment.organizerName} about a refund.</p>
      )}
      {d.mixedPairs && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line/60 pt-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-navy">You are</p>
            <p className="text-xs text-muted">Mixed pairs night — teams are one woman + one man.</p>
          </div>
          <GenderToggle value={me.gender} busy={busyKey === "mygender"} onChange={(gender) => run("mygender", () => Api.setMyGender(d.id, gender))} />
        </div>
      )}
      <div className="mt-3 border-t border-line/60 pt-3">
        <p className="text-sm font-semibold text-navy">Your level</p>
        <p className="mb-2 text-xs text-muted">Only you and the organizer see it.</p>
        <LevelToggle layout="grid" value={me.level} busy={busyKey === "mylevel"} onChange={(level) => run("mylevel", () => Api.setMyLevel(d.id, level))} />
      </div>
    </Card>
  );
}

function StartPreview({ d, run, busyKey }: { d: SessionDetail; run?: Run; busyKey?: string | null }) {
  const everyone = d.counts.confirmed + d.counts.checkedIn;
  if (everyone === 0) return null;
  // Coached court: the newbies train with the coach, so the numbers are for the tournament on the other courts.
  const coachedCount = d.coachedActive ? signedUp(d).filter((p) => p.newbie).length : 0;
  const ready = everyone - coachedCount;
  const canApply = run && d.myRole === "organizer" && d.rounds.length === 0;
  // Keep teams together: only whole teams play; the rest sit until paired.
  const cap = roundCapacity(d, signedUp(d));
  return (
    <div className="mt-3">
      <NightSummary
        players={d.fixedTeams ? cap.playable : ready}
        idle={d.fixedTeams ? ready - cap.playable : 0}
        teams={d.fixedTeams}
        courts={d.coachedActive ? d.courts - 1 : d.courts}
        durationMin={d.durationMin}
        points={d.pointsPerMatch}
        coachNote={
          d.coachedActive
            ? `Court ${courtLabel(d.courtLabels, d.beginnerCourtNo)} is the coached court${coachedCount ? ` (${coachedCount} with the coach)` : ""}. These numbers are for the tournament on the other ${d.courts - 1} court${d.courts - 1 === 1 ? "" : "s"}.`
            : undefined
        }
        beginnerCourt={d.beginnerCourt && !d.fixedTeams && !d.coachedActive}
        newbies={d.myRole === "organizer" ? signedUp(d).filter((p) => p.newbie).length : undefined}
        courtName={courtLabel(d.courtLabels, d.beginnerCourtNo)}
        onPick={canApply ? (pointsPerMatch) => run("rec", () => Api.updateSession(d.id, { pointsPerMatch })) : undefined}
        applying={busyKey === "rec"}
        folded
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Status views

function DraftView({ d, isOrganizer, run, busyKey }: ViewProps) {
  const ready = roundCapacity(d, signedUp(d)).courts > 0;
  return (
    <div className="space-y-4">
      {isOrganizer ? (
        <Card className="border-royal/30">
          <SectionHeader title="Get the session going" />
          <p className="text-sm text-muted">Add names below and start, or open signup and share the link.</p>
          <StartPreview d={d} run={run} busyKey={busyKey} />
          <div className="mt-4 flex flex-wrap gap-2">
            {/* Starting skips signup and deals round 1 with the names added — only once there's a court's worth. */}
            {ready && (
              <Button busy={busyKey === "start"} onClick={() => run("start", () => Api.sessionAction(d.id, "start"))}>
                Start session
              </Button>
            )}
            <Button variant="secondary" busy={busyKey === "open"} onClick={() => run("open", () => Api.sessionAction(d.id, "open"))}>
              Open signup
            </Button>
          </div>
        </Card>
      ) : (
        <Card>
          <p className="text-muted">Signup hasn't opened yet.</p>
        </Card>
      )}
      {isOrganizer && d.priceCents != null && d.rounds.length === 0 && <PaymentsCard d={d} />}
      <PlayersCard d={d} isOrganizer={isOrganizer} run={run} busyKey={busyKey} />
    </div>
  );
}

function OpenView({ d, isOrganizer, run, busyKey }: ViewProps) {
  return (
    <div className="space-y-4">
      <MyStatusCard d={d} run={run} busyKey={busyKey} />
      <InviteCard d={d} />
      {isOrganizer && (
        <Card className="border-royal/30">
          <SectionHeader title="Game day?" />
          <p className="text-sm text-muted">Everyone signed up plays. Remove anyone who doesn't show, then start.</p>
          <StartPreview d={d} run={run} busyKey={busyKey} />
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              busy={busyKey === "start"}
              disabled={roundCapacity(d, signedUp(d)).courts === 0}
              onClick={() => run("start", () => Api.sessionAction(d.id, "start"))}
            >
              Start session
            </Button>
          </div>
        </Card>
      )}
      {isOrganizer && d.priceCents != null && d.rounds.length === 0 && <PaymentsCard d={d} />}
      <PlayersCard d={d} isOrganizer={isOrganizer} run={run} busyKey={busyKey} />
      {isOrganizer && <WhatsAppCard d={d} />}
    </div>
  );
}

// "checkin" is the paused game now: every round and the standings kept, the
// roster open for ✕ / bring back / late names, and Resume deals the next round.
// (Before any round it's a session from when check-in was a step: same screen.)
function CheckinView({ d, isOrganizer, run, busyKey }: ViewProps) {
  const { courts: courtsUsed } = roundCapacity(d, signedUp(d));
  const paused = d.rounds.length > 0;
  const nextRound = d.rounds.length + 1;
  return (
    <div className="space-y-4">
      <MyStatusCard d={d} run={run} busyKey={busyKey} />
      {isOrganizer ? (
        <Card className="border-royal/30">
          <SectionHeader title={paused ? "Game paused" : "Game day?"} />
          <p className="text-sm text-muted">
            {paused
              ? `${d.rounds.length} round${d.rounds.length === 1 ? "" : "s"} played, standings kept. Change who's playing, then resume.`
              : "Everyone signed up plays. Remove anyone who doesn't show, then start."}
          </p>
          {!paused && <StartPreview d={d} run={run} busyKey={busyKey} />}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button busy={busyKey === "start"} disabled={courtsUsed === 0} onClick={() => run("start", () => Api.sessionAction(d.id, "start"))}>
              <Icon name="play" /> {paused ? `Resume round ${nextRound}` : "Start session"}
            </Button>
          </div>
        </Card>
      ) : (
        paused && (
          <Card>
            <p className="text-sm text-muted">
              The game is paused between rounds — it resumes when the organizer deals round {nextRound}.
            </p>
          </Card>
        )
      )}
      {isOrganizer && d.priceCents != null && d.rounds.length === 0 && <PaymentsCard d={d} />}
      <PlayersCard d={d} isOrganizer={isOrganizer} run={run} busyKey={busyKey} />
      {paused && (
        <Card>
          <SectionHeader
            title="Standings so far"
            action={
              <span className="text-xs font-semibold text-muted">
                after {d.rounds.length} round{d.rounds.length === 1 ? "" : "s"}
              </span>
            }
          />
          <StandingsTable standings={d.teamStandings ?? d.standings} highlightId={d.myPlayerId} compact />
        </Card>
      )}
      <InviteCard d={d} />
      {isOrganizer && !paused && <WhatsAppCard d={d} />}
    </div>
  );
}

function teamNames(ids: [string, string], nameOf: (id: string) => string): string {
  return `${nameOf(ids[0])} + ${nameOf(ids[1])}`;
}

function MatchStatusBadge({ m }: { m: MatchRow }) {
  switch (m.status) {
    case "confirmed":
      return <Badge tone="lime">final</Badge>;
    case "submitted":
      return <Badge tone="sky">awaiting confirm</Badge>;
    case "disputed":
      return <Badge tone="rose">disputed</Badge>;
    default:
      // On court now: green, with a pulse, so it reads at a glance from across the court.
      return (
        <Badge tone="green">
          <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-white" />
          live
        </Badge>
      );
  }
}

function useNameOf(d: SessionDetail) {
  return useMemo(() => {
    const map = new Map(d.players.map((p) => [p.id, p.name]));
    return (pid: string) => map.get(pid) ?? "?";
  }, [d.players]);
}

function ActiveView({ d, isOrganizer, run, busyKey }: ViewProps) {
  const nameOf = useNameOf(d);
  const me = d.players.find((p) => p.id === d.myPlayerId);
  // Finals: how many play (every tournament court, four each) and how many that leaves out.
  const finalsCap = roundCapacity(d, checkedIn(d));
  const finalsSpots = finalsCap.courts * 4;
  // The beginner court's game waiting for a score, if it's running its own games.
  const lastBeginnerGame = d.beginnerRounds[d.beginnerRounds.length - 1];
  const beginnerGame = lastBeginnerGame && !lastBeginnerGame.complete ? lastBeginnerGame : undefined;
  // Training with the coach tonight (not the organizer's own view of the night).
  const coachedMe = !isOrganizer && !!me && me.newbie && me.status === "checked_in";
  const latest = d.rounds[d.rounds.length - 1];
  const prior = d.rounds[d.rounds.length - 2];
  // On deck: while a round is being played the next one is already dealt.
  const playing = prior && !prior.complete ? prior : latest;
  const upNext = prior && !prior.complete ? latest : undefined;
  const previous = d.rounds.filter((r) => r !== playing && r !== upNext);
  const inPlay = playing?.matches.filter((m) => m.status !== "confirmed") ?? [];
  const waitingFor = waitingForCourt(d, inPlay);
  const myPlaying = playing?.matches.find((m) => [...m.a, ...m.b].includes(d.myPlayerId ?? ""));
  const myNext = upNext?.matches.find((m) => [...m.a, ...m.b].includes(d.myPlayerId ?? ""));
  const onCourtNow = !!myPlaying && myPlaying.status !== "confirmed";
  const est = estimateRounds(d.durationMin, d.pointsPerMatch);
  const scrollToPlayers = () => document.getElementById("players")?.scrollIntoView({ behavior: "smooth", block: "start" });
  const last = latest; // what Reshuffle and Undo act on: the round on deck, else the one in play

  return (
    <div className="space-y-4">
      {!latest && (
        <Card className="border-royal/30">
          <SectionHeader title="No rounds on the board" />
          {isOrganizer ? (
            <>
              <p className="text-sm text-muted">
                Every round has been undone. Start a fresh round 1 with the {d.counts.checkedIn} player
                {d.counts.checkedIn === 1 ? "" : "s"} here, or go back to setup (the session isn't live there).
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button busy={busyKey === "next"} disabled={roundCapacity(d, checkedIn(d)).courts === 0} onClick={() => run("next", () => Api.nextRound(d.id))}>
                  <Icon name="play" /> Start round 1
                </Button>
                <Button variant="secondary" busy={busyKey === "pause"} onClick={() => run("pause", () => Api.sessionAction(d.id, "pause"))}>
                  <Icon name="undo" /> Back to setup
                </Button>
                <Button variant="ghost" onClick={scrollToPlayers}>
                  Manage players <Icon name="down" />
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted">Waiting for the organizer to start round 1.</p>
          )}
        </Card>
      )}
      {isOrganizer && d.warnings.length > 0 && (
        <div className="rounded-2xl bg-amber-soft px-4 py-3 text-sm font-medium text-amber-dark">
          {d.warnings.map((w, i) => (
            <p key={i}><Icon name="alert" /> {w}</p>
          ))}
        </div>
      )}

      {d.finals && (
        <div className="rounded-2xl bg-navy px-4 py-3 text-white" data-testid="finals-banner">
          <p className="text-sm font-black uppercase tracking-wider text-lime"><Icon name="trophy" /> Finals</p>
          <p className="mt-0.5 text-sm">
            The top {finalsSpots} on the table play the remaining rounds. If you're not in the next round, that's your night — thanks for playing.
          </p>
        </div>
      )}

      {/* The drop, counted down — while someone sits each round (otherwise there's nobody to drop). */}
      {d.competitiveSitouts && !d.fixedTeams && !d.finals && playing && finalsCap.sitting > 0 && (
        <DropCountdown afterRound={d.competitiveAfterRound} playingRound={playing.number} spots={finalsSpots} sitting={finalsCap.sitting} />
      )}

      {/* A newbie's own game on the beginner court (its own sequence, so it isn't in the rounds below). */}
      {!isOrganizer && me && me.newbie && me.status === "checked_in" && beginnerGame && (
        <>
          {beginnerGame.matches.some((m) => [...m.a, ...m.b].includes(me.id)) ? (
            <MyMatchCard d={d} round={beginnerGame} nameOf={nameOf} run={run} busyKey={busyKey} />
          ) : (
            <Card className="border-amber-soft bg-amber-soft/50">
              <p className="font-black text-amber-dark">You sit game {beginnerGame.number} on Court {courtLabel(d.courtLabels, d.beginnerCourtNo)}</p>
              <p className="mt-0.5 text-sm text-amber-dark/90">You're in the rotation for the next one.</p>
            </Card>
          )}
        </>
      )}

      {/* A newbie's own "you're with the coach" comes first, like any player's own card. */}
      {d.coachedActive && coachedMe && <CoachedCourtCard d={d} me={me} isOrganizer={isOrganizer} />}

      {/* A player's own view: the game they're in now, then where they're headed next. */}
      {!isOrganizer && me && me.status === "checked_in" && playing && (
        <>
          {onCourtNow ? (
            <>
              <MyMatchCard d={d} round={playing} nameOf={nameOf} run={run} busyKey={busyKey} />
              {upNext && (myNext ? <NextUp d={d} round={upNext} nameOf={nameOf} /> : <SitsNext round={upNext} />)}
            </>
          ) : myNext ? (
            <MyMatchCard d={d} round={upNext!} nameOf={nameOf} run={run} busyKey={busyKey} waitingFor={waitingFor} standBy />
          ) : (
            myPlaying && <MyMatchCard d={d} round={playing} nameOf={nameOf} run={run} busyKey={busyKey} />
          )}
        </>
      )}
      {!isOrganizer && me && me.status === "waitlist" && (
        <Card className="border-amber-soft bg-amber-soft/40">
          <p className="text-sm font-semibold text-amber-dark">
            You're on the waitlist — the organizer can bring you in between rounds.
          </p>
        </Card>
      )}

      {/* The court board: one card per court — who's on it, who's next, and the one thing to do about it. */}
      {playing && <CourtBoard d={d} playing={playing} est={est} nameOf={nameOf} isOrganizer={isOrganizer} run={run} busyKey={busyKey} />}

      {/* The beginner court's own games sit under the tournament's rounds and never hold them up. */}
      <BeginnerGamesCard d={d} nameOf={nameOf} isOrganizer={isOrganizer} run={run} busyKey={busyKey} />

      {/* The coach's court sits under the tournament's rounds: now playing, up next, then who's training. */}
      {d.coachedActive && !coachedMe && <CoachedCourtCard d={d} me={me} isOrganizer={isOrganizer} />}

      {isOrganizer && last && (
        <Card>
          {/* No round on deck (every score is in, or it couldn't be dealt): deal the next one. */}
          {!upNext && (
            <Button
              className="mb-2 w-full"
              busy={busyKey === "next"}
              onClick={() => run("next", () => Api.nextRound(d.id, { force: !last.complete }))}
            >
              {last.complete ? "Next round" : `Deal round ${last.number + 1} now`}
            </Button>
          )}
          {/* Start deals round 1 alone: the roster is still moving, so round 2 waits for the first score (or this button). */}
          {!upNext && !last.complete && last.number === 1 && (
            <p className="mb-3 text-center text-xs text-muted" data-testid="round2-waits">
              Round 2 isn't dealt yet, so late arrivals and changes go into it. It's dealt when round 1's first score comes in.
            </p>
          )}
          <div className="flex flex-wrap justify-center gap-1">
            {!last.matches.some((m) => m.status === "confirmed") && (
              <Button
                variant="ghost"
                size="sm"
                busy={busyKey === "regen"}
                title="Deal this round again with new pairings — handy after adding or removing players"
                onClick={async () => {
                  if (
                    await ask({
                      title: `Deal round ${last.number} again?`,
                      body: "Everyone gets new pairings. No scores are in yet, so nothing is lost. Use it after adding or removing players, or when the draw looks wrong.",
                      yes: `Reshuffle round ${last.number}`,
                      no: "Keep these pairings",
                    })
                  )
                    run("regen", () => Api.nextRound(d.id, { regenerate: true }));
                }}
              >
                <Icon name="shuffle" /> Reshuffle round {last.number}
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              busy={busyKey === "undo"}
              onClick={async () => {
                if (await ask({ title: `Undo round ${last.number}?`, body: "The round goes away, along with any scores in it.", yes: `Undo round ${last.number}`, no: "Keep it", danger: true }))
                  run("undo", () => Api.undoRound(d.id, last.id));
              }}
            >
              <Icon name="undo" /> Undo round {last.number}
            </Button>
            {!d.fixedTeams && (d.finals || finalsCap.sitting > 0) && (
              <Button
                variant={d.finals ? "ghost" : "secondary"}
                size="sm"
                busy={busyKey === "finals"}
                title={d.finals ? "Bring everyone back into the rotation" : "For the last part of the night: only the top of the table plays"}
                onClick={async () => {
                  const question = d.finals
                    ? { title: "End the finals?", body: "Everyone goes back into the rotation from the next round.", yes: "End the finals", no: "Keep playing finals" }
                    : {
                        title: "Start the finals?",
                        body: `From the next round only the top ${finalsSpots} on the table play. The other ${finalsCap.sitting} are finished for the night. You can end the finals to bring everyone back.`,
                        yes: "Start the finals",
                      };
                  if (await ask(question)) run("finals", () => Api.sessionAction(d.id, d.finals ? "finals_off" : "finals_on"));
                }}
              >
                {!d.finals && <Icon name="trophy" />} {d.finals ? "End finals" : `Start finals, top ${finalsSpots}`}
              </Button>
            )}
          </div>
          {/* On its own, away from the round's buttons: a slip here ends the night. */}
          <div className="mt-4 border-t border-line pt-4">
            <Button
              className="w-full"
              variant="outline"
              busy={busyKey === "finish"}
              onClick={async () => {
                if (await ask(FINISH)) run("finish", () => Api.sessionAction(d.id, "complete"));
              }}
            >
              Finish the night
            </Button>
          </div>
        </Card>
      )}

      {isOrganizer && d.nudges && d.nudges.length > 0 && <NudgesCard d={d} nameOf={nameOf} run={run} busyKey={busyKey} />}

      {d.teamStandings && d.teamStandings.length > 0 && (
        <Card>
          <SectionHeader title="Team standings" />
          <StandingsTable standings={d.teamStandings} highlightId={d.myPlayerId} compact />
        </Card>
      )}

      <div id="players" className="scroll-mt-20">
        <LiveRosterCard d={d} isOrganizer={isOrganizer} run={run} busyKey={busyKey} />
      </div>

      {previous.length > 0 && <RoundHistory rounds={previous} nameOf={nameOf} />}
    </div>
  );
}

/** The chosen court is the beginner court while the beginner court is running (the pill is the organizer's). */
function isBeginnerCourt(d: SessionDetail, m: MatchRow): boolean {
  return d.poolsActive && m.court === d.beginnerCourtNo;
}

/** Who sits a round out — by pool when the beginner court is on, so each pool's rotation reads on its own. */
/**
 * Move up / move down hints: a newbie on a winning streak on the beginner court,
 * a ladder player without a win. The tap is the organizer's; the app only points.
 */
function NudgesCard({ d, nameOf, run, busyKey }: { d: SessionDetail; nameOf: (id: string) => string; run: Run; busyKey: string | null }) {
  // The beginner court is the wrong size: one suggestion, one tap for the lot.
  const balance = d.nudges!.filter((n) => n.balance);
  const singles = d.nudges!.filter((n) => !n.balance);
  const down = balance[0]?.kind === "down";
  return (
    <Card className="border-mint-dark/30 bg-mint-soft/40" data-testid="nudges">
      <SectionHeader title="Worth a look" />
      {balance.length > 0 && (
        <div className="border-b border-line/60 pb-3" data-testid="balance-nudge">
          <p className="font-bold text-navy">{balance[0].reason.split(". After:")[0]}</p>
          <p className="mt-1 text-sm text-ink">
            {down ? "Move down to the beginner court: " : "Move up to the ladder: "}
            <span className="font-bold">{balance.map((n) => nameOf(n.playerId)).join(", ")}</span>
          </p>
          <p className="mt-1 text-xs text-muted">After:{balance[0].reason.split(". After:")[1]}</p>
          <Button
            className="mt-2"
            size="sm"
            busy={busyKey === "nb-balance"}
            onClick={() =>
              run("nb-balance", async () => {
                // Anyone mid-game finishes it first, then moves.
                for (const n of balance) await Api.playerAction(d.id, n.playerId, "set_newbie", { newbie: n.kind === "down", now: false });
              })
            }
          >
            {down ? `Move ${balance.length} down` : `Move ${balance.length} up`}
          </Button>
        </div>
      )}
      <ul className="divide-y divide-line/60">
        {singles.map((n) => (
          <li key={n.playerId} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0">
              <span className="block truncate font-bold text-navy">
                <Icon name={n.kind === "up" ? "up" : "down"} /> {nameOf(n.playerId)}
              </span>
              <span className="block text-xs text-muted">{n.reason}</span>
            </span>
            <Button
              size="sm"
              variant="secondary"
              busy={busyKey === `nb-${n.playerId}`}
              onClick={async () => {
                const p = d.players.find((x) => x.id === n.playerId);
                const now = n.kind === "down" && !!p && (await takeOffNow(d, p));
                if (now === null) return;
                run(`nb-${n.playerId}`, () => Api.playerAction(d.id, n.playerId, "set_newbie", { newbie: n.kind === "down", now }));
              }}
            >
              {n.kind === "up" ? "Move up to the ladder" : "Move down to the beginner court"}
            </Button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">Moves take effect from the next round dealt.</p>
    </Card>
  );
}

// One list for the live session: the leaderboard IS the roster.
function LiveRosterCard({ d, isOrganizer, run, busyKey }: ViewProps) {
  const byId = new Map(d.players.map((p) => [p.id, p]));
  // Optimistic removal: the row fades the moment ✕ is tapped and stays that way
  // until the server confirms it (or comes back if the request fails).
  const [removing, setRemoving] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    setRemoving((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set([...prev].filter((id) => byId.get(id)?.status !== "dropped"));
      return next.size === prev.size ? prev : next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.players]);
  const remove = (id: string) => {
    setRemoving((prev) => new Set(prev).add(id));
    run(`p-${id}`, async () => {
      try {
        await Api.playerAction(d.id, id, "drop");
      } catch (e) {
        setRemoving((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        throw e;
      }
    });
  };
  const here = (s: { playerId: string }) => {
    const p = byId.get(s.playerId);
    return !!p && (p.status === "checked_in" || p.status === "confirmed");
  };
  const playing = d.standings.filter(here);
  const pools = d.beginnerCourt && !d.fixedTeams && d.courts >= 2;
  // Beginner court on: the newbies' own table sits under the ladder's.
  const sections = [
    { key: "ladder", title: d.beginnerStandings ? "Ladder" : null, rows: playing },
    ...(d.beginnerStandings ? [{ key: "beginner", title: `Beginner court · Court ${courtLabel(d.courtLabels, d.beginnerCourtNo)}`, rows: d.beginnerStandings.filter(here) }] : []),
  ];
  const benched = d.players.filter((p) => p.status === "waitlist" || p.status === "dropped");
  const inCount = d.counts.confirmed + d.counts.checkedIn;
  const { courts: courtsUsed, sitting } = roundCapacity(d, checkedIn(d));
  // The cut as the table stands: who the drop (or the finals) leaves out — lowest points per game, not total points.
  const cutShown = d.status === "active" && !d.fixedTeams && sitting > 0 && (d.competitiveSitouts || d.finals);
  const inDraw = checkedIn(d).filter((p) => !(setAside(d) && p.newbie)).map((p) => p.id);
  const dealt = new Set(d.rounds.flatMap((r) => r.matches.flatMap((m) => [...m.a, ...m.b])));
  const cut = cutShown
    ? belowTheCut(d.standings, inDraw, sitting, { finals: d.finals, owedAGame: inDraw.filter((id) => !dealt.has(id)) })
    : new Set<string>();
  const cutLive = d.finals || dropOn(d.competitiveAfterRound, d.rounds[d.rounds.length - 1]?.number ?? 0);

  return (
    <Card>
      <SectionHeader
        title="Players & standings"
        action={
          <span className="tabular text-sm font-bold text-navy">
            {inCount} <span className="font-medium text-muted">/ {d.maxPlayers}</span>
          </span>
        }
      />
      <ProgressBar value={inCount} max={d.maxPlayers} className="mb-1" />
      <p className="mb-3 text-xs text-muted">
        {courtsUsed} court{courtsUsed === 1 ? "" : "s"} per round
        {sitting > 0 ? ` · ${sitting} sit${sitting === 1 ? "s" : ""} out each round` : " · everyone plays"}
      </p>
      <NewbieSpotsNote d={d} />
      {cut.size > 0 && (
        <p className="mb-3 rounded-xl bg-rose-soft/60 px-3 py-2 text-xs text-rose-dark" data-testid="cut-note">
          <b>Below the cut</b> marks the {cut.size} lowest on points per game right now.{" "}
          {cutLive ? "They sit out." : `They sit out from round ${d.competitiveAfterRound + 1}.`}
        </p>
      )}
      {isOrganizer && d.groupByLevel && <LevelHint players={d.players.filter((p) => p.status !== "dropped" && p.status !== "waitlist")} />}
      {isOrganizer && d.fixedTeams && <PairingHint d={d} />}

      {sections.map((section) => (
      <div key={section.key} className="overflow-x-auto">
        {section.title && <p className="mt-3 mb-1 text-xs font-black uppercase tracking-wider text-muted">{section.title}</p>}
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider text-muted">
              <th className="py-2 pr-2 font-semibold">#</th>
              <th className="py-2 pr-2 font-semibold">Player</th>
              <th className="py-2 pr-2 text-right font-semibold" title="Total points — the ranking">
                Pts
              </th>
              <th className="hidden py-2 pr-2 text-right font-semibold sm:table-cell">W-L</th>
              <th className="hidden py-2 pr-2 text-right font-semibold sm:table-cell">+/-</th>
              {isOrganizer && <th className="py-2" />}
            </tr>
          </thead>
          <tbody>
            {section.rows.map((row, i) => {
              const p = byId.get(row.playerId)!;
              const me = p.id === d.myPlayerId;
              return (
                <tr
                  key={row.playerId}
                  className={cls("border-t border-line transition-opacity", me && "bg-lime-soft", removing.has(p.id) && "opacity-40")}
                >
                  <td className="py-2 pr-2">
                    <span
                      className={cls(
                        "inline-flex size-6 items-center justify-center rounded-full text-xs font-bold",
                        row.ranked ? rankStyle(i) : "bg-canvas text-help",
                      )}
                    >
                      {row.ranked ? i + 1 : "–"}
                    </span>
                  </td>
                  {/* w-full + max-w-0: the player column takes what's left, so points never scroll off. */}
                  <td className="w-full max-w-0 py-2 pr-2">
                    <div className="flex items-center gap-2">
                      <Avatar name={p.name} photo={p.photo} size="sm" ring={me} />
                      <div className="min-w-0">
                        <p className="truncate font-bold text-navy">
                          {p.name}
                          {p.isGuest && <span className="ml-1.5 text-xs font-medium text-help">guest</span>}
                          {me && <span className="ml-1.5 text-xs font-bold text-royal">you</span>}
                          {section.key === "ladder" && cut.has(p.id) && (
                            <span className="ml-1.5 rounded-full bg-rose-soft px-1.5 py-0.5 text-[10px] font-bold text-rose-dark" data-testid="below-cut">
                              below the cut
                            </span>
                          )}
                        </p>
                        {isOrganizer && (
                          <div className="flex flex-wrap items-center gap-1">
                            <GenderSelect
                              value={p.gender}
                              busy={busyKey === `g-${p.id}`}
                              onChange={(gender) => run(`g-${p.id}`, () => Api.playerAction(d.id, p.id, "set_gender", { gender }))}
                            />
                            <LevelSelect
                              compact
                              value={p.newbie ? NEWBIE : p.level}
                              busy={busyKey === `lvl-${p.id}`}
                              onChange={(level) => changeLevel(d, p, level, run)}
                            />
                            <ProfileBadges p={p} />
                            {d.fixedTeams && (
                              <PartnerSelect
                                player={p}
                                players={d.players}
                                busy={busyKey === `pt-${p.id}`}
                                onChange={(partnerId) => run(`pt-${p.id}`, () => Api.playerAction(d.id, p.id, "set_partner", { partnerId }))}
                              />
                            )}
                          </div>
                        )}
                        {/* Each fact stays whole; the line wraps between them. */}
                        {/* Only facts worth reading: nothing before a first game, no "playing" for everyone. */}
                        {(() => {
                          const facts = [
                            !isOrganizer && d.fixedTeams && partnerOf(d, p) && `with ${partnerOf(d, p)!.name}`,
                            row.played > 0 && `${row.wins}-${row.losses}${row.ties > 0 ? `-${row.ties}` : ""}`,
                            row.played > 0 && `${perGame(row)} per game`,
                            row.played > 0 && !row.ranked && "too few games to rank",
                            row.byes > 0 && `sat out ${row.byes}`,
                          ].filter(Boolean) as string[];
                          const badge = !isOrganizer && p.gender ? <GenderBadge gender={p.gender} /> : null;
                          if (facts.length === 0 && !badge) return null;
                          return (
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-1 text-[11px] text-muted">
                              {badge}
                              {facts.map((f, i) => (
                                <span key={f} className="whitespace-nowrap">
                                  {i > 0 && "· "}
                                  {f}
                                </span>
                              ))}
                            </div>
                          );
                        })()}
                        {isOrganizer && <MergeHint d={d} p={p} run={run} busyKey={busyKey} />}
                      </div>
                    </div>
                  </td>
                  <td className={cls("tabular py-2 pr-2 text-right text-base font-black", row.ranked ? "text-navy" : "text-muted")}>
                    {row.points}
                  </td>
                  <td className="tabular hidden py-2 pr-2 text-right text-muted sm:table-cell">
                    {row.wins}-{row.losses}
                    {row.ties > 0 ? `-${row.ties}` : ""}
                  </td>
                  <td className={cls("tabular hidden py-2 pr-2 text-right sm:table-cell", row.diff > 0 ? "text-mint-dark" : row.diff < 0 ? "text-rose-dark" : "text-faint")}>
                    {row.diff > 0 ? `+${row.diff}` : row.diff}
                  </td>
                  {isOrganizer && (
                    <td className="py-2 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          className="flex size-8 items-center justify-center rounded-full text-faint hover:bg-rose-soft hover:text-rose-dark disabled:pointer-events-none"
                          title="Remove from the session (from the next round)"
                          aria-label={`Remove ${p.name}`}
                          disabled={removing.has(p.id)}
                          onClick={() => remove(p.id)}
                        >
                          {removing.has(p.id) ? <Spinner className="size-4" /> : <Icon name="x" />}
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {section.rows.length === 0 && <p className="py-2 text-xs text-muted">Nobody here yet.</p>}
      </div>
      ))}

      {benched.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <p className="mb-1 text-xs font-bold uppercase tracking-wider text-muted">Not playing</p>
          {benched.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <Avatar name={p.name} photo={p.photo} size="sm" className="opacity-60" />
                <span className={cls("truncate font-semibold", p.status === "dropped" ? "text-muted line-through" : "text-navy")}>{p.name}</span>
                {playerStatusBadge(p)}
              </span>
              {isOrganizer && (
                <Button
                  size="sm"
                  variant="subtle"
                  busy={busyKey === `p-${p.id}`}
                  onClick={() => run(`p-${p.id}`, () => Api.playerAction(d.id, p.id, p.status === "dropped" ? "restore" : "checkin"))}
                >
                  {p.status === "dropped" ? "Bring back" : "Bring in"}
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      {isOrganizer && <AddPlayerForm d={d} run={run} busyKey={busyKey} pools={pools} placeholder="Add a late arrival by name" />}
      {isOrganizer && (
        <p className="mt-2 text-xs text-muted">Player changes apply to rounds not dealt yet — Reshuffle the round up next to include them now.</p>
      )}
    </Card>
  );
}

/**
 * Dealt ahead: what a next-round game waits for — the court its players are
 * still finishing on, or its own court while the last game there finishes.
 */
function waitingForCourt(d: SessionDetail, finishing: MatchRow[]) {
  const on = new Map<string, number>();
  for (const m of finishing) for (const p of [...m.a, ...m.b]) on.set(p, m.court);
  const occupied = new Set(finishing.map((m) => m.court));
  return (m: MatchRow) => {
    const court = [...m.a, ...m.b].map((p) => on.get(p)).find((c) => c != null) ?? (occupied.has(m.court) ? m.court : undefined);
    return court == null ? undefined : `Court ${courtLabel(d.courtLabels, court)}`;
  };
}

/** While you finish a game, what's next for you in the round already dealt. */
function NextUp({ d, round, nameOf }: { d: SessionDetail; round: RoundRow; nameOf: (id: string) => string }) {
  const me = d.myPlayerId!;
  const next = round.matches.find((m) => [...m.a, ...m.b].includes(me));
  if (!next) return null;
  return (
    <Card className="border-line bg-canvas/60">
      <p className="text-xs font-bold uppercase tracking-wider text-muted">Up next · round {round.number}</p>
      <p className="mt-1 text-sm text-ink">
        <b className="text-navy">Court {courtLabel(d.courtLabels, next.court)}</b> —{" "}
        {teamNames(next.a.includes(me) ? next.a : next.b, nameOf)} vs {teamNames(next.a.includes(me) ? next.b : next.a, nameOf)}
      </p>
      <p className="mt-0.5 text-xs text-muted">Head over when this game ends.</p>
    </Card>
  );
}

/** On court now, sitting the round on deck: hand the court over promptly. */
function SitsNext({ round }: { round: RoundRow }) {
  return (
    <Card className="border-amber-soft bg-amber-soft/50">
      <p className="font-black text-amber-dark">After this game, you sit round {round.number}</p>
      <p className="mt-0.5 text-sm text-amber-dark/90">Hand the court over when you finish — the next four are standing by.</p>
    </Card>
  );
}

/** Booked courts sitting empty: say why (too few players or teams), and what opens the next one. */
function IdleCourtsNote({ d, inPlay }: { d: SessionDetail; inPlay: number }) {
  // Beginner court set aside: that court and the newbies aren't counted — only the tournament's courts and players.
  const courts = setAside(d) ? d.courts - 1 : d.courts;
  if (inPlay >= courts) return null;
  const { playable } = roundCapacity(d, checkedIn(d));
  const here = setAside(d) ? playable : checkedIn(d).length;
  const nextCourt = setAside(d) ? (ladderCourts(d.courts, d.beginnerCourtNo)[inPlay] ?? inPlay + 1) : inPlay + 1;
  const need = (inPlay + 1) * 4 - playable;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  return (
    <p className="-mt-1 mb-3 rounded-xl bg-canvas px-3 py-2 text-xs text-muted">
      {plural(inPlay, "court")} of {courts} in play: {plural(here, "player")}
      {d.fixedTeams && ` (${plural(Math.floor(playable / 2), "team")})`} fill {inPlay === 1 ? "one" : inPlay}. Each court needs 4
      {d.fixedTeams ? " — two teams" : ""}, so {need > 0 && `${plural(need, "more player")} ${d.fixedTeams ? `(${plural(Math.ceil(need / 2), "team")}) ` : ""}open`}
      {need <= 0 && "the next round opens"} Court {courtLabel(d.courtLabels, nextCourt)}.
    </p>
  );
}

/** Hold amber: dark enough for white text on the band (the theme's amber-dark isn't). */
const HOLD = { band: "bg-[#8a5200]", border: "border-[#8a5200]", title: "text-[#6b3f00]", rule: "border-[#e6c98f]", foot: "text-[#5a3600]" } as const;
const GO = { band: "bg-go-dark", border: "border-go-dark", title: "text-[#0f5c2b]", rule: "border-[#a9dcc3]", foot: "text-[#1c4a36]" } as const;

/**
 * The live screen as signage: one card per court. A court that is simply
 * playing is calm; the only things that shout are "Go now" (these four can
 * walk on) and "Hold" (the court is free but one of its four is still playing).
 */
function CourtBoard({
  d,
  playing,
  est,
  nameOf,
  isOrganizer,
  run,
  busyKey,
}: ViewProps & { playing: RoundRow; est: number | null; nameOf: (id: string) => string }) {
  const [scoring, setScoring] = useState<MatchRow | null>(null);
  const [swapping, setSwapping] = useState<{ m: MatchRow; round: RoundRow } | null>(null);
  const nowMs = Date.now();
  const courts = courtBoard(d.rounds, nowMs);
  const live = onCourtNow(d.rounds, nowMs);
  const scored = playing.matches.filter((m) => m.status === "confirmed").length;
  const label = (court: number) => `Court ${courtLabel(d.courtLabels, court)}`;
  // The dialogs follow the freshest copy of their game (the page re-polls underneath them).
  const fresh = (m: MatchRow) => d.rounds.flatMap((r) => r.matches).find((x) => x.id === m.id) ?? m;
  const swapRound = swapping && d.rounds.find((r) => r.id === swapping.round.id);
  return (
    <div className="space-y-3" data-testid="court-board">
      <div className="flex items-end justify-between gap-3 px-1">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-muted">
            Round {playing.number}
            {est ? (playing.number <= est ? ` of ~${est}` : " · extra time") : ""}
          </p>
          <h2 className="text-3xl font-black leading-tight tracking-tight text-navy">Courts</h2>
        </div>
        <p className="mb-1 text-sm font-bold text-muted">
          {scored} of {playing.matches.length} scored
        </p>
      </div>
      {isOrganizer && <IdleCourtsNote d={d} inPlay={playing.matches.length} />}
      <div className="grid gap-3 sm:grid-cols-2">
        {courts.map((c) => (
          <BoardCourt
            key={c.court}
            d={d}
            c={c}
            name={label(c.court)}
            nameOf={nameOf}
            isOrganizer={isOrganizer}
            onScore={setScoring}
            onSwap={(m, round) => setSwapping({ m, round })}
            live={live}
          />
        ))}
      </div>
      {scoring && (
        <Modal open onClose={() => setScoring(null)} title={`${label(scoring.court)} — score`}>
          <ScoreEntry
            total={d.pointsPerMatch}
            teamA={teamNames(scoring.a, nameOf)}
            teamB={teamNames(scoring.b, nameOf)}
            initialA={fresh(scoring).scoreA}
            busy={busyKey === `score-${scoring.id}`}
            submitLabel="Save score"
            onSubmit={(a, b) =>
              run(`score-${scoring.id}`, async () => {
                await Api.score(scoring.id, a, b);
                setScoring(null);
              })
            }
          />
        </Modal>
      )}
      {swapping && swapRound && (
        <SwapModal open onClose={() => setSwapping(null)} d={d} m={fresh(swapping.m)} round={swapRound} nameOf={nameOf} run={run} busyKey={busyKey} />
      )}
    </div>
  );
}

/** One court on the board. */
function BoardCourt({
  d,
  c,
  name,
  nameOf,
  isOrganizer,
  onScore,
  onSwap,
  live,
}: {
  d: SessionDetail;
  c: CourtView;
  name: string;
  nameOf: (id: string) => string;
  isOrganizer: boolean;
  onScore: (m: MatchRow) => void;
  onSwap: (m: MatchRow, round: RoundRow) => void;
  /** Who is on a court right now, and which. */
  live: Map<string, number>;
}) {
  const { state, game, round, next, nextRound, last } = c;
  const loud = state === "go" || state === "hold";
  const tone = state === "go" ? GO : HOLD;
  const swapWhat = d.fixedTeams ? "team" : "player";
  const waiting = new Set(c.waitingFor.map((w) => w.id));
  const shown = game ?? last;
  const canSwap = (m: MatchRow) => isOrganizer && m.scoreA == null && m.status === "pending";
  const courtName = (n: number) => `Court ${courtLabel(d.courtLabels, n)}`;
  // "Kevin is still playing on Court 2." — or two names, or more than one court.
  const holdLine = () => {
    const names = c.waitingFor.map((w) => nameOf(w.id));
    const where = [...new Set(c.waitingFor.map((w) => w.court))].map(courtName);
    const who = names.length > 2 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names.join(" and ");
    return `${who} ${names.length === 1 ? "is" : "are"} still playing on ${where.join(" and ")}.`;
  };
  // A team's two names; on a held court the ones it's waiting for stand out.
  const team = (ids: [string, string]) =>
    ids.map((id, i) => (
      <Fragment key={id}>
        {i > 0 && " + "}
        {waiting.has(id) ? <span className={cls("rounded-md px-1.5 text-white", HOLD.band)}>{nameOf(id)}</span> : nameOf(id)}
      </Fragment>
    ));
  // Up next: a player still in a game right now comes straight off it — two in a row.
  const nextName = (id: string) => {
    const on = live.get(id);
    return (
      <span key={id} className="inline-flex flex-wrap items-center gap-x-1.5">
        <span>{nameOf(id)}</span>
        {on != null && (
          <span className="rounded-md bg-amber-soft px-1.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-[#6b3f00]" data-testid="back-to-back">
            {on === c.court ? "stays on · 2 in a row" : "2 in a row"}
          </span>
        )}
      </span>
    );
  };
  const nextTeam = (ids: [string, string]) => (
    <p className="flex flex-wrap items-center gap-x-1.5 text-[17px] font-extrabold leading-snug text-white">
      {nextName(ids[0])}
      <span className="font-bold text-white/60">+</span>
      {nextName(ids[1])}
    </p>
  );
  return (
    <section
      className={cls(
        "overflow-hidden rounded-2xl",
        loud ? cls("border-2", tone.border, state === "go" ? "bg-mint-soft" : "bg-amber-soft") : "border border-line bg-white",
      )}
      data-testid="court"
      data-court={courtLabel(d.courtLabels, c.court)}
      data-state={state}
    >
      {loud && (
        <div className={cls("flex items-center gap-3 px-4 py-3.5 text-white", tone.band)} data-testid={state === "go" ? "go-now" : "hold"}>
          <svg aria-hidden="true" className="size-7 shrink-0" viewBox="0 0 24 24" fill="currentColor">
            {state === "go" ? <path d="M6 4l14 8-14 8z" /> : <path d="M6 4h4v16H6zM14 4h4v16h-4z" />}
          </svg>
          <div>
            <p className="text-[28px] font-black uppercase leading-none tracking-tight">{state === "go" ? "Go now" : "Hold"}</p>
            <p className="mt-0.5 text-sm font-bold">{state === "go" ? isOrganizer ? `${name} is free. Send these four on.` : `${name} is free. These four are on.` : holdLine()}</p>
          </div>
        </div>
      )}
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className={cls("text-[28px] font-black uppercase leading-none tracking-tight", loud ? tone.title : "text-royal")}>
            {name}
            {shown && isOrganizer && isBeginnerCourt(d, shown) && (
              <span className="ml-2 rounded-full bg-mint-soft px-2 py-0.5 align-middle text-[11px] font-black normal-case tracking-wide text-mint-dark" data-testid="beginner-court">
                Beginner court
              </span>
            )}
          </h3>
          {!loud && shown && <MatchStatusBadge m={shown} />}
        </div>
        {shown && (
          <div className="space-y-1.5">
            {[shown.a, shown.b].map((side, t) => (
              <div key={t} className={cls("flex items-center justify-between gap-2 border-l-4 pl-2.5", TEAM_BAND[t])}>
                <p className={cls("min-w-0 text-navy", loud ? "text-[22px] font-extrabold leading-tight" : "text-[19px] font-bold leading-snug")}>{team(side)}</p>
                {shown.scoreA != null && shown.scoreB != null && (
                  <span className="tabular text-2xl font-black text-navy">{t === 0 ? shown.scoreA : shown.scoreB}</span>
                )}
              </div>
            ))}
          </div>
        )}
        {/* Two big, separate buttons: only they act — tapping the rest of the card does nothing. */}
        {isOrganizer && shown && (
          <div className="grid grid-cols-2 gap-2.5">
            {/* A held game hasn't started, so there's no score to enter yet. */}
            {state !== "hold" && (
              <button
                type="button"
                className={cls(
                  "flex min-h-14 items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl px-2 text-base font-black transition-colors select-none",
                  game ? "bg-royal text-white shadow-[0_6px_18px_-8px_rgba(47,91,255,0.7)] active:bg-royal-dark" : "border-2 border-line bg-white text-ink active:bg-line",
                  !(game && round && canSwap(game)) && "col-span-2",
                )}
                aria-label={`${game ? "Enter" : "Edit"} score, ${name}`}
                onClick={() => onScore(shown)}
              >
                <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 20h4L19 9l-4-4L4 16z" />
                </svg>
                {game ? "Enter score" : "Edit score"}
              </button>
            )}
            {game && round && canSwap(game) && (
              <button
                type="button"
                className={cls(
                  "flex min-h-14 items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl border-2 border-navy bg-white px-2 text-base font-black text-navy transition-colors select-none active:bg-line",
                  state === "hold" && "col-span-2",
                )}
                aria-label={`Swap a ${swapWhat}, ${name}`}
                onClick={() => onSwap(game, round)}
              >
                <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />
                </svg>
                Swap {swapWhat}
              </button>
            )}
          </div>
        )}
        {/* Up next on this court: the same strong panel on every court, so you can call the next four over. */}
        {game && next && nextRound ? (
          <div className="rounded-2xl bg-navy p-3.5" data-testid="next-on-court">
            <p className="text-[12px] font-black uppercase tracking-[0.14em] text-lime">Up next on {name}</p>
            <div className="mt-1.5 space-y-1">
              {nextTeam(next.a)}
              <p className="text-[11px] font-black uppercase tracking-widest text-white/50">vs</p>
              {nextTeam(next.b)}
            </div>
            {canSwap(next) && (
              <button
                type="button"
                className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-white/15 text-[15px] font-black text-white active:bg-white/25"
                aria-label={`Swap a ${swapWhat}, next game, ${name}`}
                onClick={() => onSwap(next, nextRound)}
              >
                <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />
                </svg>
                Swap someone in the next game
              </button>
            )}
          </div>
        ) : (
          game &&
          state !== "hold" && (
            <div className="rounded-2xl border-2 border-dashed border-line-strong px-3.5 py-3" data-testid="next-pending">
              <p className="text-[12px] font-black uppercase tracking-[0.14em] text-muted">Up next on {name}</p>
              <p className="mt-0.5 text-[15px] font-bold text-ink">
                {c.nextAfter.length
                  ? `Picked when ${c.nextAfter.map(courtName).join(" and ")} finish${c.nextAfter.length === 1 ? "es" : ""}.`
                  : "Picked as soon as a court finishes."}
              </p>
            </div>
          )
        )}
        {/* On a court that has just changed over: the result that went in, in case it needs fixing. */}
        {loud && last && last.scoreA != null && last.scoreB != null && (
          <div className={cls("flex items-center justify-between gap-3 border-t pt-2.5", tone.rule)}>
            <p className={cls("min-w-0 text-[13px] font-semibold", tone.foot)}>
              Last game: {teamNames(last.a, nameOf)} {last.scoreA}, {teamNames(last.b, nameOf)} {last.scoreB}
            </p>
            {isOrganizer && (
              <button type="button" className={cls("shrink-0 rounded-lg px-2 py-2 text-[14px] font-extrabold underline", tone.title)} aria-label={`Edit last score, ${name}`} onClick={() => onScore(last)}>
                Edit
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function CourtCard({
  d,
  m,
  round,
  waitingFor,
  beginner = false,
  nameOf,
  isOrganizer,
  run,
  busyKey,
}: {
  d: SessionDetail;
  m: MatchRow;
  /** The round on court: given, the organizer can swap players (or whole teams) in this game until it has a score. */
  round?: RoundRow;
  /** Dealt ahead: the court this game waits on ("Court 4"), while its players finish there. */
  waitingFor?: string;
  /** The beginner court (the organizer's pill; players just see the court). */
  beginner?: boolean;
  nameOf: (id: string) => string;
  isOrganizer: boolean;
  run: Run;
  busyKey: string | null;
}) {
  const [editing, setEditing] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const scored = m.scoreA != null && m.scoreB != null;
  const canSwap = isOrganizer && !!round && !scored && m.status === "pending";
  const court = `Court ${courtLabel(d.courtLabels, m.court)}`;
  return (
    <>
      {/* For the organizer the whole court is a tap target for the score sheet. */}
      <div
        className={cls(
          "rounded-2xl border border-line bg-canvas/60 p-4",
          isOrganizer && "cursor-pointer transition-colors hover:border-royal hover:bg-royal-soft/40",
        )}
        onClick={isOrganizer ? () => setEditing(true) : undefined}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="flex flex-wrap items-center gap-2 text-2xl font-black uppercase tracking-tight text-royal">
            <span aria-hidden><Icon name="court" /></span>
            <span>{court}</span>
            {beginner && isOrganizer && (
              <span className="rounded-full bg-mint-soft px-2 py-0.5 text-[11px] font-black tracking-wide text-mint-dark" data-testid="beginner-court">
                <Icon name="beginner" /> Beginner court
              </span>
            )}
          </span>
          <MatchStatusBadge m={m} />
        </div>
        {waitingFor && <p className="-mt-1 mb-2 text-xs font-bold text-amber-dark"><Icon name="clock" /> Starts when {waitingFor} finishes</p>}
        <div className="space-y-1.5 text-sm">
          {[m.a, m.b].map((side, t) => (
            <div key={t} className={cls("flex items-center justify-between gap-2 border-l-4 pl-2", TEAM_BAND[t])}>
              <span className="min-w-0 truncate font-bold text-navy">{teamNames(side, nameOf)}</span>
              {/* Only a final score is ever entered, so there's nothing to show until it is. */}
              {scored && <span className="tabular text-2xl font-black text-navy">{t === 0 ? m.scoreA : m.scoreB}</span>}
            </div>
          ))}
        </div>
        {isOrganizer && (
          <div className="mt-3 flex gap-2">
            <Button
              className="flex-1"
              size="sm"
              variant={scored ? "subtle" : "primary"}
              aria-label={`${scored ? "Edit" : "Enter"} score, ${court}`}
              onClick={(e) => {
                e.stopPropagation();
                setEditing(true);
              }}
            >
              <Icon name={scored ? "edit" : "score"} /> {scored ? "Edit score" : "Enter score"}
            </Button>
            {canSwap && (
              <Button
                size="sm"
                variant="secondary"
                aria-label={`Swap ${d.fixedTeams ? "a team" : "a player"}, ${court}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setSwapping(true);
                }}
              >
                <Icon name="swap" /> Swap {d.fixedTeams ? "team" : "player"}
              </Button>
            )}
          </div>
        )}
      </div>
      <Modal open={editing} onClose={() => setEditing(false)} title={`${court} — score`}>
        <ScoreEntry
          total={d.pointsPerMatch}
          teamA={teamNames(m.a, nameOf)}
          teamB={teamNames(m.b, nameOf)}
          initialA={m.scoreA}
          busy={busyKey === `score-${m.id}`}
          submitLabel="Save score"
          onSubmit={(a, b) =>
            run(`score-${m.id}`, async () => {
              await Api.score(m.id, a, b);
              setEditing(false);
            })
          }
        />
      </Modal>
      {canSwap && round && (
        <SwapModal open={swapping} onClose={() => setSwapping(false)} d={d} m={m} round={round} nameOf={nameOf} run={run} busyKey={busyKey} />
      )}
    </>
  );
}

// Each game's two teams get a colour band — on the court card and in the swap
// sheet — so whoever runs the night can tell who's partnered with whom at a glance.
const TEAM_BAND = ["border-royal", "border-amber-dark"] as const;
const TEAM_DOT = ["bg-royal", "bg-amber-dark"] as const;

/** One choice in the swap sheet: a player, or (keeping teams together) a whole team. */
interface SwapUnit {
  ids: string[];
  note: string;
  /** Which side of their game they're on (colour band), when on a court. */
  team: number | null;
}

/**
 * Swap someone in a game, built for one thumb at a busy court: a bottom sheet,
 * step 1 "who's going off" as four big tiles, step 2 "who's coming on" as big
 * rows with the rested players first — games played and minutes resting on
 * each, and anyone still playing a game right now set apart and flagged, since
 * putting them on means a court waits and they play two in a row.
 * On a Keep-teams-together night whole teams swap, so nobody loses their partner.
 */
function SwapModal({
  open,
  onClose,
  d,
  m,
  round,
  nameOf,
  run,
  busyKey,
}: {
  open: boolean;
  onClose: () => void;
  d: SessionDetail;
  m: MatchRow;
  round: RoundRow;
  nameOf: (id: string) => string;
  run: Run;
  busyKey: string | null;
}) {
  const [out, setOut] = useState<string | null>(null);
  const teams = d.fixedTeams;
  const label = (court: number) => `Court ${courtLabel(d.courtLabels, court)}`;
  const inRound = new Set([...round.byes, ...round.matches.flatMap((x) => [...x.a, ...x.b])]);
  // Beginner court: the pools don't mix, so only the same pool can come on (the Newbie tag moves people across).
  const newbie = (id: string) => !!d.players.find((p) => p.id === id)?.newbie;
  const samePool = (id: string) => !(d.poolsActive || d.coachedActive) || newbie(id) === newbie(m.a[0]);
  const late = d.players.filter((p) => p.status === "checked_in" && !inRound.has(p.id) && samePool(p.id)).map((p) => p.id);
  const otherGames = round.matches.filter((x) => x.id !== m.id && x.scoreA == null && x.status === "pending" && samePool(x.a[0]));
  const close = () => {
    setOut(null);
    onClose();
  };
  const doSwap = (inn: string) =>
    run("swap", async () => {
      await Api.swapPlayer(d.id, round.id, out!, inn);
      close();
    });
  const busy = busyKey === "swap";

  // Step 1: who's going off — four big tiles in their teams.
  const offTile = (ids: string[], key: string) => (
    <button
      key={key}
      type="button"
      onClick={() => setOut(ids[0])}
      className="flex min-h-16 items-center rounded-2xl border-2 border-line bg-white px-3.5 py-2 text-left text-[18px] font-extrabold leading-tight text-navy active:border-royal active:bg-royal-soft"
    >
      {ids.map(nameOf).join(" + ")}
    </button>
  );
  const stepOne = (
    <>
      <p className="mb-2 text-[13px] font-black uppercase tracking-wider text-muted">Step 1 · Who's going off?</p>
      <div className="space-y-2">
        {[m.a, m.b].map((side, t) => (
          <div key={t} className={cls("rounded-2xl border-l-[6px] bg-canvas p-2", TEAM_BAND[t])}>
            <div className={cls("grid gap-2", teams ? "grid-cols-1" : "grid-cols-2")}>
              {teams ? offTile(side, side.join()) : side.map((id) => offTile([id], id))}
            </div>
          </div>
        ))}
      </div>
    </>
  );

  // Step 2, keep teams together: the old list of whole teams.
  const offCourtTeams = (ids: string[], note: string): SwapUnit[] => {
    const seen = new Set<string>();
    const res: SwapUnit[] = [];
    for (const id of ids) {
      const partner = d.players.find((p) => p.id === id)?.partnerId;
      if (seen.has(id) || !partner || !(round.byes.includes(partner) || late.includes(partner))) continue;
      seen.add(id).add(partner);
      res.push({ ids: [id, partner], note, team: null });
    }
    return res;
  };
  const teamCandidates: SwapUnit[] = [
    ...offCourtTeams(round.byes, "sitting out"),
    ...otherGames.flatMap((x) => [
      { ids: x.a, note: label(x.court), team: 0 },
      { ids: x.b, note: label(x.court), team: 1 },
    ]),
    ...offCourtTeams(late, "just arrived"),
  ];

  // Step 2, players: rested first.
  const genders = Object.fromEntries(d.players.map((p) => [p.id, p.gender]));
  const choices =
    out && !teams
      ? swapChoices({
          rounds: d.rounds,
          round,
          game: m,
          out,
          here: late,
          allowed: samePool,
          genders,
          mixedPairs: d.mixedPairs,
          now: Date.now(),
        })
      : [];
  const detail = (c: SwapChoice) => {
    const bits: string[] = [];
    if (c.group === "busy") bits.push(`playing on ${label(c.onCourt!)} now`);
    else if (c.group === "trade") bits.push(`trades places · ${label(c.tradeCourt!)}`);
    else if (c.late) bits.push("just arrived");
    bits.push(`${c.games} game${c.games === 1 ? "" : "s"}`);
    if (c.group !== "busy" && c.restMin != null) bits.push(`resting ${c.restMin} min`);
    if (c.upNextOn != null && c.group !== "busy") bits.push(`also up next on ${label(c.upNextOn)}`);
    if (c.sameGender === false) bits.push("other gender");
    return bits.join(" · ");
  };
  const choiceRow = (c: SwapChoice) => (
    <button
      key={`${c.group}-${c.ids.join()}`}
      type="button"
      disabled={busy}
      onClick={() => doSwap(c.ids[0])}
      className={cls(
        "flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 px-3.5 py-2 text-left disabled:opacity-50",
        c.group === "busy" ? "border-amber-soft bg-amber-soft/60 active:border-amber-dark" : "border-line bg-white active:border-royal active:bg-royal-soft",
      )}
    >
      {c.team != null && <span aria-hidden className={cls("h-9 w-1.5 shrink-0 rounded-full", TEAM_DOT[c.team])} />}
      <span className="min-w-0 flex-1">
        <span className="block text-[18px] font-extrabold leading-tight text-navy">{c.ids.map(nameOf).join(" + ")}</span>
        <span className={cls("mt-0.5 block text-[13px] font-semibold", c.group === "busy" ? "text-[#6b3f00]" : "text-muted")}>{detail(c)}</span>
      </span>
      <span aria-hidden className="shrink-0 text-xl font-black text-royal">→</span>
    </button>
  );
  const section = (title: string, list: SwapChoice[], hint?: string) =>
    list.length > 0 && (
      <div className="space-y-2">
        <p className="mt-3 text-[13px] font-black uppercase tracking-wider text-muted">
          {title}
          {hint && <span className="ml-1 font-semibold normal-case tracking-normal text-help">{hint}</span>}
        </p>
        {list.map(choiceRow)}
      </div>
    );
  const outSide = out == null ? null : m.a.includes(out) ? 0 : 1;
  const stepTwo = out && (
    <>
      {/* Who's going off, pinned at the top with a way back. */}
      <div className={cls("flex items-center justify-between gap-2 rounded-2xl border-l-[6px] bg-canvas px-3.5 py-2.5", TEAM_BAND[outSide ?? 0])}>
        <div className="min-w-0">
          <p className="text-[12px] font-black uppercase tracking-wider text-muted">Going off</p>
          <p className="text-[18px] font-extrabold leading-tight text-navy">{(teams ? [out, ...(m.a.includes(out) ? m.a : m.b).filter((x) => x !== out)] : [out]).map(nameOf).join(" + ")}</p>
        </div>
        <button type="button" className="min-h-11 shrink-0 rounded-xl px-3 text-[15px] font-extrabold text-royal active:bg-royal-soft" onClick={() => setOut(null)}>
          Change
        </button>
      </div>
      <p className="mb-1 mt-4 text-[13px] font-black uppercase tracking-wider text-muted">Step 2 · Who's coming on? Tap to swap.</p>
      {teams ? (
        teamCandidates.length === 0 ? (
          <p className="text-sm text-muted">No other team free to swap in.</p>
        ) : (
          <div className="space-y-2">
            {teamCandidates.map((c) => (
              <button
                key={c.ids.join()}
                type="button"
                disabled={busy}
                onClick={() => doSwap(c.ids[0])}
                className="flex min-h-16 w-full items-center justify-between gap-2 rounded-2xl border-2 border-line bg-white px-3.5 py-2 text-left active:border-royal disabled:opacity-50"
              >
                <span className="text-[18px] font-extrabold leading-tight text-navy">{c.ids.map(nameOf).join(" + ")}</span>
                <span className="flex shrink-0 items-center gap-1.5 text-[13px] font-semibold text-muted">
                  {c.team != null && <span aria-hidden className={cls("size-2.5 rounded-full", TEAM_DOT[c.team])} />}
                  {c.note}
                </span>
              </button>
            ))}
          </div>
        )
      ) : choices.length === 0 ? (
        <p className="text-sm text-muted">Nobody free to swap in.</p>
      ) : (
        <>
          {section("Ready now", choices.filter((c) => c.group === "ready"), "most rested first")}
          {section("Still playing a game", choices.filter((c) => c.group === "busy"), "court waits for them")}
          {section("Trade with another court", choices.filter((c) => c.group === "trade"))}
        </>
      )}
    </>
  );
  return (
    <Modal sheet open={open} onClose={close} title={`${label(m.court)} · swap ${teams ? "a team" : "a player"}`}>
      {out ? stepTwo : stepOne}
    </Modal>
  );
}

function MyMatchCard({
  d,
  round,
  nameOf,
  run,
  busyKey,
  waitingFor,
  standBy = false,
}: {
  d: SessionDetail;
  round: RoundRow;
  nameOf: (id: string) => string;
  run: Run;
  busyKey: string | null;
  waitingFor?: (m: MatchRow) => string | undefined;
  /** Up next while you're off court: stand by at this court. */
  standBy?: boolean;
}) {
  const photoOf = (id: string) => d.players.find((p) => p.id === id)?.photo;
  const me = d.myPlayerId!;
  const myMatch = round.matches.find((m) => [...m.a, ...m.b].includes(me));
  const [editing, setEditing] = useState(false);
  const startsAfter = myMatch && waitingFor?.(myMatch);

  // Sitting out (or dealt in from the next round): nothing to show — the round card says who's on.
  if (!myMatch) return null;

  const myTeam: "a" | "b" = myMatch.a.includes(me) ? "a" : "b";
  const partner = (myTeam === "a" ? myMatch.a : myMatch.b).find((x) => x !== me)!;
  const opponents = myTeam === "a" ? myMatch.b : myMatch.a;
  const submittedByMyTeam =
    myMatch.submittedBy != null && (myTeam === "a" ? myMatch.a : myMatch.b).includes(myMatch.submittedBy);
  // Always "your team first": a player on the second team who entered 14–10 must see 14–10, not 10–14.
  const myScore = myTeam === "a" ? myMatch.scoreA : myMatch.scoreB;
  const theirScore = myTeam === "a" ? myMatch.scoreB : myMatch.scoreA;
  const scoreLine = myScore != null && theirScore != null ? `${myScore}–${theirScore}` : null;
  const outcome =
    myScore == null || theirScore == null ? null : myScore > theirScore ? "win" : myScore < theirScore ? "loss" : "tie";

  return (
    <Card className={cls("shadow-md", standBy ? "border-2 border-standby-dark/40" : "border-royal/40")}>
      <div className="mb-3 flex items-center justify-between">
        {standBy ? (
          <span className="rounded-full bg-standby px-2.5 py-0.5 text-xs font-black uppercase tracking-wider text-navy">
            Up next · round {round.number}
          </span>
        ) : (
          <span className="text-xs font-bold uppercase tracking-wider text-muted">
            {round.track === "beginner" ? "Game" : "Round"} {round.number} · your match
          </span>
        )}
        {!(standBy && myMatch.status === "pending") && <MatchStatusBadge m={myMatch} />}
      </div>
      {standBy && myMatch.scoreA == null && <p className="text-center text-sm font-bold text-navy">Stand by at</p>}
      <p className="text-center text-4xl font-black tracking-tight text-royal">
        <span aria-hidden><Icon name="court" /></span> COURT {courtLabel(d.courtLabels, myMatch.court)}
      </p>
      {startsAfter ? (
        <p className="mt-1 text-center text-sm font-bold text-amber-dark"><Icon name="clock" /> Starts when {startsAfter} finishes</p>
      ) : (
        standBy &&
        myMatch.scoreA == null && <p className="mt-1 text-center text-sm font-bold text-mint-dark">Court's free — all four are ready</p>
      )}
      <div className="mt-4 flex items-center justify-center gap-4">
        <div className="flex flex-col items-center gap-1">
          <div className="flex -space-x-2">
            <Avatar name={nameOf(me)} photo={photoOf(me)} ring />
            <Avatar name={nameOf(partner)} photo={photoOf(partner)} />
          </div>
          <p className="text-sm font-bold text-navy">You + {nameOf(partner)}</p>
        </div>
        <span className="text-xs font-black uppercase tracking-widest text-faint">vs</span>
        <div className="flex flex-col items-center gap-1">
          <div className="flex -space-x-2">
            <Avatar name={nameOf(opponents[0])} photo={photoOf(opponents[0])} />
            <Avatar name={nameOf(opponents[1])} photo={photoOf(opponents[1])} />
          </div>
          <p className="text-sm font-bold text-navy">{teamNames(opponents, nameOf)}</p>
        </div>
      </div>

      <div className="mt-5">
        {/* Still waiting for a court or a player: the game hasn't started, so there's no score to enter yet. */}
        {myMatch.status === "pending" && !startsAfter && (
          <>
            {!editing ? (
              <Button className="w-full" size="lg" onClick={() => setEditing(true)}>
                <Icon name="score" /> Enter score
              </Button>
            ) : (
              <ScoreEntry
                total={d.pointsPerMatch}
                teamA={`You + ${nameOf(partner)}`}
                teamB={teamNames(opponents, nameOf)}
                initialA={myTeam === "a" ? myMatch.scoreA : myMatch.scoreB}
                busy={busyKey === `score-${myMatch.id}`}
                onSubmit={(mine, theirs) =>
                  run(`score-${myMatch.id}`, async () => {
                    const [a, b] = myTeam === "a" ? [mine, theirs] : [theirs, mine];
                    await Api.score(myMatch.id, a, b);
                    setEditing(false);
                  })
                }
              />
            )}
          </>
        )}

        {myMatch.status === "submitted" && submittedByMyTeam && (
          <p className="text-center text-sm text-muted">
            {scoreLine} submitted — waiting for {teamNames(opponents, nameOf)} to confirm.
          </p>
        )}

        {myMatch.status === "submitted" && !submittedByMyTeam && (
          <div className="space-y-2">
            <p className="text-center text-sm text-ink">
              They submitted <span className="font-black text-navy">{scoreLine}</span>
              {outcome && ` — a ${outcome} for you`}. Look right?
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button busy={busyKey === `confirm-${myMatch.id}`} onClick={() => run(`confirm-${myMatch.id}`, () => Api.confirmScore(myMatch.id))}>
                <Icon name="check" /> Confirm
              </Button>
              <Button variant="danger" busy={busyKey === `dispute-${myMatch.id}`} onClick={() => run(`dispute-${myMatch.id}`, () => Api.disputeScore(myMatch.id))}>
                Dispute
              </Button>
            </div>
          </div>
        )}

        {myMatch.status === "disputed" && <p className="text-center text-sm font-semibold text-rose-dark">Score disputed — the organizer will settle it.</p>}

        {myMatch.status === "confirmed" && (
          <div className="text-center">
            <p className="text-lg font-black text-navy">Final: {scoreLine} <Icon name="check" /></p>
            {outcome && (
              <p className="text-xs font-semibold text-muted">
                {outcome === "win" ? "You won!" : outcome === "loss" ? "Good game — on to the next one" : "A tie"}
              </p>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

function RoundHistory({ rounds, nameOf }: { rounds: RoundRow[]; nameOf: (id: string) => string }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <button className="flex w-full items-center justify-between" onClick={() => setOpen((o) => !o)}>
        <h3 className="text-lg font-black text-navy">Previous rounds</h3>
        <span className="text-faint"><Icon name={open ? "up" : "down"} /></span>
      </button>
      {open && (
        <div className="mt-3 space-y-4">
          {[...rounds].reverse().map((r) => (
            <div key={r.id}>
              <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-muted">Round {r.number}</p>
              <div className="space-y-1 text-sm">
                {r.matches.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-ink">
                      {teamNames(m.a, nameOf)} <span className="text-faint">vs</span> {teamNames(m.b, nameOf)}
                    </span>
                    <span className="tabular shrink-0 font-black text-navy">{m.scoreA != null ? `${m.scoreA}–${m.scoreB}` : "—"}</span>
                  </div>
                ))}
                {r.byes.length > 0 && <p className="text-xs text-muted">Sat out: {r.byes.map(nameOf).join(", ")}</p>}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function CompleteView({ d, isOrganizer, run, busyKey }: ViewProps) {
  const nameOf = useNameOf(d);
  const photoOf = (id: string) => d.players.find((p) => p.id === id)?.photo;
  const { share, copied } = useShare(d);
  const table = d.teamStandings ?? d.standings;
  const podium = table.filter((r) => r.ranked).slice(0, 3);
  return (
    <div className="space-y-4">
      {podium.length > 0 && (
        <Card className="border-lime bg-lime-soft/60 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-muted">Final result</p>
          <p className="mt-2 text-3xl"><Icon name="trophy" /></p>
          <div className="mt-1 flex justify-center">
            {podium[0].members ? (
              <span className="flex -space-x-3">
                {podium[0].members.map((id) => (
                  <Avatar key={id} name={nameOf(id)} photo={photoOf(id)} size="lg" ring />
                ))}
              </span>
            ) : (
              <Avatar name={podium[0].name} photo={photoOf(podium[0].playerId)} size="lg" ring />
            )}
          </div>
          <p className="mt-2 text-2xl font-black text-navy">{podium[0].name}</p>
          <p className="text-sm text-muted">
            {podium[0].points} points · {perGame(podium[0])} per game
          </p>
          {podium.length > 1 && (
            <div className="mt-4 flex justify-center gap-6 text-sm font-semibold text-ink">
              {podium[1] && (
                <span>
                  <Medal place={2} /> {podium[1].name} · {podium[1].points}
                </span>
              )}
              {podium[2] && (
                <span>
                  <Medal place={3} /> {podium[2].name} · {podium[2].points}
                </span>
              )}
            </div>
          )}
          <Button className="mt-5 w-full" onClick={share}>
            {copied ? (
              <>
                <Icon name="check" /> Copied. Paste them in your group chat.
              </>
            ) : (
              <>
                <ShareIcon />
                Share results
              </>
            )}
          </Button>
        </Card>
      )}
      <Card>
        <SectionHeader title={d.beginnerStandings ? "Ladder" : "Standings"} />
        <StandingsTable standings={table.filter((s) => s.played > 0)} highlightId={d.myPlayerId} />
      </Card>
      {d.beginnerStandings && d.beginnerStandings.some((s) => s.played > 0) && (
        <Card>
          <SectionHeader title={`Beginner court · Court ${courtLabel(d.courtLabels, d.beginnerCourtNo)}`} />
          <StandingsTable standings={d.beginnerStandings.filter((s) => s.played > 0)} highlightId={d.myPlayerId} />
        </Card>
      )}
      <RoundHistory rounds={d.rounds} nameOf={nameOf} />
      {isOrganizer && (
        <Button variant="outline" busy={busyKey === "reopen"} onClick={() => run("reopen", () => Api.sessionAction(d.id, "reopen"))}>
          Reopen session
        </Button>
      )}
    </div>
  );
}

/** Organizer-only: what the player's profile says — Playtomic level and a tap-to-call phone. */
function ProfileBadges({ p }: { p: PlayerRow }) {
  if (p.playtomicLevel == null && !p.phone) return null;
  return (
    <>
      {p.playtomicLevel != null && (
        <span className="h-7 rounded-full border border-line bg-canvas px-2 text-xs font-bold leading-7 text-navy" title="Playtomic level">
          PT {p.playtomicLevel.toFixed(1)}
        </span>
      )}
      {p.phone && (
        <a
          href={`tel:${normalizePhone(p.phone)}`}
          className="h-7 rounded-full border border-line bg-canvas px-2 text-xs font-bold leading-7 text-royal"
          title={formatPhone(p.phone)}
          aria-label={`Call ${p.name}`}
        >
          <Icon name="phone" />
        </a>
      )}
    </>
  );
}

/**
 * Coached court: who's training with the coach. A newbie sees where they are
 * and that the organizer brings them into the tournament; everyone else sees
 * the list (and the organizer, how to move someone in).
 */
function CoachedCourtCard({ d, me, isOrganizer }: { d: SessionDetail; me: PlayerRow | undefined; isOrganizer: boolean }) {
  const court = courtLabel(d.courtLabels, d.beginnerCourtNo);
  const withCoach = d.players.filter((p) => p.newbie && p.status === "checked_in");
  const mine = !!me && withCoach.some((p) => p.id === me.id);
  if (!isOrganizer && !mine && withCoach.length === 0) return null;
  return (
    <div data-testid="coached-court">
    <Card className="border-mint-dark/30 bg-mint-soft/40">
      {mine && !isOrganizer ? (
        <>
          <p className="text-lg font-black text-navy"><Icon name="coach" /> You're on Court {court} with the coach</p>
          <p className="mt-1 text-sm text-muted">No scores to enter. The organizer brings you into the tournament when you're ready.</p>
        </>
      ) : (
        <p className="text-sm font-black uppercase tracking-wider text-mint-dark"><Icon name="coach" /> Court {court} · with the coach</p>
      )}
      {withCoach.length > 0 ? (
        <p className="mt-2 text-sm text-ink">{withCoach.map((p) => p.name).join(" · ")}</p>
      ) : (
        <p className="mt-2 text-sm text-muted">Nobody yet — set a player's level to New in the roster.</p>
      )}
      {isOrganizer && withCoach.length > 0 && (
        <p className="mt-2 text-xs text-muted">To bring someone into the tournament, change their level in the roster — they're dealt into the next round.</p>
      )}
    </Card>
    </div>
  );
}

/**
 * The beginner court in Games mode: its own sequence of games, under the
 * tournament's rounds. One game at a time — the next is dealt when this one's
 * score goes in — so it runs on its own clock and never holds up a round.
 */
function BeginnerGamesCard({ d, nameOf, isOrganizer, run, busyKey }: ViewProps & { nameOf: (id: string) => string }) {
  const games = d.beginnerRounds;
  const last = games[games.length - 1];
  const waiting = last && !last.complete ? last : undefined;
  if (!d.poolsActive && !waiting) return null;
  const court = courtLabel(d.courtLabels, d.beginnerCourtNo);
  const played = games.filter((g) => g.complete).length;
  const here = d.players.filter((p) => p.newbie && p.status === "checked_in").length;
  const untouched = !!waiting && waiting.matches.every((m) => m.scoreA == null && m.status === "pending");
  return (
    <div data-testid="beginner-games">
      <Card className="border-mint-dark/30">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-mint-dark"><Icon name="beginner" /> Beginner court</p>
            <h2 className="text-xl font-black leading-tight text-navy">{waiting ? `Game ${waiting.number}` : `Court ${court}`}</h2>
          </div>
          <span className="text-xs font-semibold text-muted">
            {played} game{played === 1 ? "" : "s"} played
          </span>
        </div>
        {waiting ? (
          <>
            <div className="space-y-3">
              {waiting.matches.map((m) => (
                <CourtCard key={m.id} d={d} m={m} nameOf={nameOf} isOrganizer={isOrganizer} run={run} busyKey={busyKey} beginner />
              ))}
            </div>
            {waiting.byes.length > 0 && (
              <p className="mt-3 text-sm text-muted">
                <span className="text-xs font-black uppercase tracking-wider text-muted">Sitting game {waiting.number}</span>{" "}
                {waiting.byes.map(nameOf).join(" · ")}
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-muted">
            No game on Court {court} right now{here < 4 ? ` — it takes 4 newbies (${here} here)` : ""}.
          </p>
        )}
        <p className="mt-3 text-xs text-muted">
          Separate from the rounds above: enter its score when the game ends and the next four are dealt — or tap Next game to rotate
          without a score. It never holds up the other courts.
        </p>
        {isOrganizer && ((waiting && untouched) || (!waiting && d.poolsActive)) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {waiting && (
              <Button
                size="sm"
                busy={busyKey === "bnext"}
                title="These four are done and nobody kept score: bring on the next four"
                onClick={() => run("bnext", () => Api.beginnerNext(d.id))}
              >
                <Icon name="skip" /> Next game · no score
              </Button>
            )}
            <Button size="sm" variant="secondary" busy={busyKey === "bgame"} onClick={() => run("bgame", () => Api.beginnerGame(d.id))}>
              <Icon name={waiting ? "shuffle" : "play"} /> {waiting ? `Reshuffle game ${waiting.number}` : "Deal a game"}
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}

/**
 * The roster's add-a-player box. As the organizer types, registered members
 * matching the name appear underneath: tapping
 * one puts that person on the roster — a member with their own account and the
 * level and gender from their profile. Pressing Add with a name nobody matches
 * adds a guest, as before.
 */
function AddPlayerForm({ d, run, busyKey, pools, placeholder }: { d: SessionDetail; run: Run; busyKey: string | null; pools: boolean; placeholder: string }) {
  const [name, setName] = useState("");
  const [newbie, setNewbie] = useState(false);
  // The members list is the admin's; anyone else just gets the guest box.
  const [members, setMembers] = useState<MemberRow[]>([]);
  useEffect(() => {
    let live = true;
    Api.members()
      .then((r) => live && setMembers(r.members))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  // The list of registered players opens when the box is tapped and stays open while names are
  // being added one after another; a tap anywhere else (or Escape) puts it away.
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const onRoster = d.players.filter((p) => p.status !== "dropped");
  const suggestions = open
    ? playerSuggestions({ query: name, members, rosterUserIds: onRoster.flatMap((p) => (p.userId ? [p.userId] : [])) })
    : [];
  const done = () => {
    setName("");
    setNewbie(false);
  };
  // The box clears the moment a name is sent, so the next one can be typed while this one saves
  // (clearing afterwards wiped whatever had been typed in the meantime). If saving fails, the name comes back.
  const add = (key: string, work: () => Promise<unknown>) => {
    const typed = name;
    done();
    return run(key, async () => {
      try {
        await work();
      } catch (e) {
        setName((now) => now || typed);
        throw e;
      }
    });
  };
  return (
    <div className="mt-3 border-t border-line pt-3" ref={box}>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          add("guest", () => Api.addGuest(d.id, name.trim(), pools && newbie));
        }}
      >
        <Input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          placeholder={placeholder}
          aria-label={placeholder}
          autoComplete="off"
        />
        {pools && <NewbieToggle checked={newbie} onChange={setNewbie} label="New player is a newbie" />}
        <Button variant="secondary" busy={busyKey === "guest"} type="submit">
          Add
        </Button>
      </form>
      {suggestions.length > 0 && (
        <ul
          className="mt-2 max-h-72 divide-y divide-line overflow-y-auto overscroll-contain rounded-2xl border border-line-strong bg-white"
          data-testid="player-suggestions"
        >
          {suggestions.map((m) => {
            const label = m.name.trim() || realEmail(m.email) || "New player";
            const level = levelMeta(m.level);
            const gender = genderMeta(m.gender);
            const key = `m-${m.id}`;
            return (
              <li key={key}>
                <button
                  type="button"
                  disabled={busyKey === key}
                  aria-label={`Add ${label}`}
                  className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-royal-soft/60 disabled:opacity-50"
                  onClick={() => add(key, () => Api.addMember(d.id, m.id, pools && newbie))}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-navy">{label}</span>
                    <span className="block truncate text-xs text-muted">{realEmail(m.email) || "Signs in by phone"}</span>
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-muted">
                    {gender && <Icon name={gender.icon} label={gender.label} />} {level && <><Icon name={level.icon} /> {level.short}</>}
                  </span>
                  <span className="shrink-0 text-xs font-black text-royal">+ Add</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-1.5 text-xs text-muted">
        {members.length > 0
          ? "Tap the box to see every registered player, and type to narrow the list. A name that matches nobody is added as a guest."
          : "Adds a guest by name — no account needed."}
      </p>
    </div>
  );
}
