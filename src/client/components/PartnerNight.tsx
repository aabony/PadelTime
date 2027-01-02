import { useState } from "react";
import type { ReactNode } from "react";
import { money } from "../../shared/payments";
import type { JoinInfo, TeamFace, TeamInfo } from "../../shared/types";
import { Api } from "../lib/api";
import { fmtTimeRange, matchByText } from "../lib/format";
import { ask } from "./Ask";
import { Icon } from "./Icon";
import type { IconName } from "../../shared/icons";
import { Duo, Face } from "./TeamFaces";
import type { FaceOf } from "./TeamFaces";
import { StandbyList, WhosPlaying } from "./WhosPlaying";
import { Badge, Button, Card, ErrorNote, cls } from "./ui";

// A team night on the invite page: how it plays, then everything about finding
// a partner, one screen for each place a player can be in.

type Act = (key: string, fn: () => Promise<unknown>) => Promise<unknown>;
type Me = NonNullable<TeamInfo["me"]>;

const first = (name: string) => name.split(" ")[0] || name;
const outlined = "flex w-full items-center justify-center rounded-full border-2 border-royal bg-white px-6 py-3.5 text-base font-bold text-royal transition-colors hover:bg-royal-soft";

const H = ({ children }: { children: ReactNode }) => <h2 className="text-xl font-black leading-tight tracking-tight text-navy">{children}</h2>;

export const TeamNightBadge = () => (
  <Badge tone="lime">
    <Icon name="teams" /> Team night
  </Badge>
);

/** "One partner, all night": the three things to know before signing up. */
export function HowTeamsPlay({ team }: { team: TeamInfo }) {
  const steps: [string, string][] = [
    ["Bring a partner or find one here", "Sign up alone if you like. We'll match you."],
    [`Play ${team.gamesEach ? `about ${team.gamesEach} games` : "every game"} together`, "Win more and you meet stronger teams."],
    ...(team.finals === 4
      ? ([["Top 4 teams play the finals", "Semifinals, then one final to end the night."]] as [string, string][])
      : team.finals === 2
        ? ([["Top 2 teams play the final", "One last game to end the night."]] as [string, string][])
        : []),
  ];
  return (
    <Card className="mt-4">
      <H>One partner, all night</H>
      <ol className="mt-3 space-y-3.5">
        {steps.map(([what, more], i) => (
          <li key={what} className="flex gap-3">
            <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-royal-soft font-black text-royal">
              {i + 1}
            </span>
            <span>
              <b className="block text-navy">{what}</b>
              <span className="text-help">{more}</span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** Opened from a friend's partner link, before signing up. */
export function PartnerInvite({ night, invite }: { night: JoinInfo; invite: NonNullable<TeamInfo["invite"]> }) {
  return (
    <div className="bg-royal px-6 pb-8 pt-9 text-center text-white">
      <div className="flex justify-center">
        <Duo a={invite} size="lg" />
      </div>
      <h1 className="mt-5 break-words text-[34px] font-black leading-tight tracking-tight">{invite.name} wants you as a partner</h1>
      <p className="mt-2 text-[17px]">
        {night.name}
        {night.venue && ` at ${night.venue}`}
      </p>
    </div>
  );
}

function Hero({ title, sub, children, below }: { title: string; sub: ReactNode; children?: ReactNode; below?: ReactNode }) {
  return (
    <div className="bg-royal px-6 pb-8 pt-9 text-center text-white">
      <div className="flex justify-center">{children}</div>
      <h1 className="mt-5 break-words text-[34px] font-black leading-tight tracking-tight">{title}</h1>
      <p className="mt-2 text-[17px]">{sub}</p>
      {below}
    </div>
  );
}

/** A big row that does one thing. */
function Choice({ icon, tone, title, sub, ...rest }: { icon: IconName; tone: string; title: string; sub: string; href?: string; onClick?: () => void; busy?: boolean }) {
  const inside = (
    <>
      <span className={cls("flex size-12 shrink-0 items-center justify-center rounded-full text-xl", tone)}>
        <Icon name={icon} />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-[17px] text-navy">{title}</b>
        <span className="text-sm text-help">{sub}</span>
      </span>
      <Icon name="down" className="-rotate-90 text-royal" />
    </>
  );
  const look = "flex w-full items-center gap-4 rounded-3xl border border-line bg-white p-4 text-left transition-colors hover:border-line-strong disabled:opacity-50";
  return rest.href ? (
    <a href={rest.href} target="_blank" rel="noreferrer" className={look}>
      {inside}
    </a>
  ) : (
    <button type="button" className={look} disabled={rest.busy} onClick={rest.onClick}>
      {inside}
    </button>
  );
}

function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="mx-auto block min-h-11 px-3 font-bold text-royal"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          window.prompt("Copy this link:", url);
        }
      }}
    >
      {copied ? "Copied" : "Copy your partner link"}
    </button>
  );
}

export function PartnerNight({
  code,
  night,
  team,
  me,
  inviteCode,
  onDecline,
  busy,
  error,
  act,
  onOpen,
  onLeave,
}: {
  code: string;
  night: JoinInfo;
  team: TeamInfo;
  me: Me;
  /** The partner link this page was opened with. */
  inviteCode: string | null;
  /** "Not this time" to that link. */
  onDecline: () => void;
  busy: string | null;
  error: string | null;
  act: Act;
  onOpen: () => void;
  onLeave: () => void;
}) {
  /** Choosing on purpose (asking another one), or put off for now. */
  const [mode, setMode] = useState<"pick" | "later" | null>(null);
  const mine: FaceOf = me;
  const name = first(me.name);
  const waiting = night.myStatus === "waitlist";
  const price = night.charging ? night.myPriceCents : null;
  const owes = !waiting && night.myPaymentStatus === "unpaid" && !!price;
  const paid = night.myPaymentStatus === "sent" || night.myPaymentStatus === "confirmed";
  const when = fmtTimeRange(night.startsAt, night.durationMin);
  const partner = (key: string, ...args: Parameters<typeof Api.partner> extends [string, ...infer R] ? R : never) =>
    act(key, async () => {
      await Api.partner(night.sessionId, ...args);
      setMode(null);
    });
  const matchBy = matchByText(team.matchBy);

  const link = `${window.location.origin}/join/${code}?with=${me.code}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`Be my padel partner? ${night.name}, ${when}. Same team all night. Sign up here: ${link}`)}`;
  const inviteFriend = <Choice icon="phone" tone="bg-lime text-navy" title="Invite a friend" sub="Send your partner link on WhatsApp" href={whatsapp} />;

  const askList = (title: string, empty?: string) =>
    (me.looking.length > 0 || empty) && (
      <Card>
        <H>{title}</H>
        {me.looking.length > 0 ? (
          <ul className="mt-1.5 divide-y divide-line">
            {me.looking.map((p) => (
              <PersonRow key={p.id} p={p}>
                {me.asked?.id === p.id ? (
                  <span className="text-sm font-bold text-help">Asked</span>
                ) : (
                  <Button variant="secondary" aria-label={`Ask ${p.name}`} busy={busy === `ask-${p.id}`} onClick={() => partner(`ask-${p.id}`, "ask", { playerId: p.id })}>
                    Ask
                  </Button>
                )}
              </PersonRow>
            ))}
          </ul>
        ) : (
          <p className="mt-1.5 text-help">{empty}</p>
        )}
        {me.looking.length > 0 && <p className="mt-2 text-sm text-help">Only people already signed up show here.</p>}
      </Card>
    );
  const matchMe = (
    <Choice
      icon="shuffle"
      tone="bg-royal-soft text-royal"
      title="Match me with someone"
      sub="We make even teams before the night"
      busy={busy === "match"}
      onClick={() => partner("match", "match_me")}
    />
  );
  const nightCard = (more?: ReactNode) => (
    <Card>
      <H>{night.name}</H>
      <p className="mt-1.5 text-muted">{when}</p>
      {night.venue && <p className="text-muted">{night.venue}</p>}
      {more && <p className="mt-3 border-t border-line pt-3 text-help">{more}</p>}
    </Card>
  );
  const payCard = price != null && !me.sub && (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <H>Your price</H>
        <span className="tabular text-3xl font-black text-navy">{price === 0 ? "Free" : money(price)}</span>
      </div>
      <p className="text-help">
        {price === 0
          ? "Nothing to pay for this one."
          : waiting
            ? "You pay only if you get in."
            : paid
              ? night.myPaymentStatus === "confirmed"
                ? "Paid."
                : "Payment sent."
              : me.partner
                ? `${first(me.partner.name)} pays separately.`
                : "Each player pays their own."}
      </p>
      {owes && (
        <Button className="mt-4 w-full" size="lg" onClick={onOpen}>
          Pay {money(price)}
        </Button>
      )}
    </Card>
  );
  const calendar = night.startsAt != null && !waiting && (
    <a href={`/api/join/${code}/calendar.ics`} className={outlined}>
      Add to my calendar
    </a>
  );
  const giveUp = async () => {
    const yes = await ask({
      title: waiting ? "Leave the waitlist?" : "Give up your spot?",
      body: `${waiting ? "You lose your place in line." : "Someone else can take it. You can sign up again if there's still room."}${me.partner ? ` We tell ${first(me.partner.name)}.` : ""}${paid && price ? " Ask the organizer about a refund first." : ""}`,
      yes: waiting ? "Leave the waitlist" : "Give up my spot",
      no: "Keep it",
      danger: true,
    });
    if (yes) onLeave();
  };
  const leaveLink = (
    <button type="button" className="mx-auto block min-h-11 px-3 font-bold text-royal disabled:opacity-50" disabled={busy === "leave"} onClick={giveUp}>
      {waiting ? "Leave the waitlist" : "Give up my spot"}
    </button>
  );
  const screen = (hero: ReactNode, ...body: ReactNode[]) => (
    <div className="min-h-dvh bg-canvas pb-10">
      {hero}
      <div className="mx-auto max-w-lg space-y-3.5 px-5 pt-5">
        <ErrorNote message={error} />
        {body.map((b, i) => (
          <div key={i} className="empty:hidden">
            {b}
          </div>
        ))}
      </div>
    </div>
  );

  // A friend's link, opened by someone already on the night.
  const invite = team.invite;
  if (invite?.open && !invite.mine && !me.partner && inviteCode && mode == null) {
    return screen(
      <Hero title={`${invite.name} wants to play with you`} sub="Partners for the whole night.">
        <Duo a={mine} b={invite} size="lg" />
      </Hero>,
      <Button className="w-full" size="lg" busy={busy === "link"} onClick={() => partner("link", "accept_link", { code: inviteCode })}>
        <Icon name="check" /> Yes, play with {invite.name}
      </Button>,
      <Button className="w-full" size="lg" variant="secondary" onClick={onDecline}>
        Not this time
      </Button>,
      nightCard(),
    );
  }

  if (me.partner) {
    const them = first(me.partner.name);
    if (waiting) {
      return screen(
        <Hero
          title={me.partner.waiting ? "You're both on the waitlist" : "You're on the waitlist"}
          sub={me.partner.waiting ? "You go in together when two spots open." : `${them} has a spot. You're in when one more opens.`}
          below={
            me.place ? (
              <p className="mx-auto mt-4 inline-flex items-baseline gap-2 rounded-full bg-lime px-5 py-1.5 font-black text-navy">
                <span className="tabular text-3xl leading-tight">#{me.place}</span> {me.partner.waiting ? "team in line" : "in line"}
              </p>
            ) : null
          }
        >
          <Duo a={mine} b={me.partner} size="lg" />
        </Hero>,
        me.partner.waiting && (
          <Card>
            <H>If one spot opens</H>
            <p className="mt-1.5 text-help">
              {me.soloOk ? "It can be yours, with someone else as your partner." : "It goes to the next person who signed up alone. You two keep your place in line."}
            </p>
            <Button variant="secondary" className="mt-4 w-full" busy={busy === "solo"} onClick={() => partner("solo", "solo_ok", { on: !me.soloOk })}>
              {me.soloOk ? `Only with ${them}` : "I'd play with someone else too"}
            </Button>
          </Card>
        ),
        price ? <p className="text-center text-help">You pay only if you get in.</p> : null,
        nightCard(),
        leaveLink,
      );
    }
    return screen(
      <Hero title={`You and ${them} are a team`} sub={night.name}>
        <Duo a={mine} b={me.partner} size="lg" />
      </Hero>,
      me.partner.waiting && (
        <Card>
          <H>{them} is on the waitlist</H>
          <p className="mt-1.5 text-help">You have a spot. If none opens for {them}, we find you someone else for the night.</p>
        </Card>
      ),
      payCard,
      nightCard(`${team.teams} ${team.teams === 1 ? "team" : "teams"} so far. First games go by level, then winners play winners.`),
      calendar,
      !owes && night.crowd && <WhosPlaying crowd={night.crowd} onOpen={onOpen} />,
      <button
        type="button"
        className="mx-auto block min-h-11 px-3 font-bold text-royal disabled:opacity-50"
        disabled={busy === "split"}
        onClick={async () => {
          if (await ask({ title: "Change partner?", body: `You keep your spot. We tell ${them} to find someone else.`, yes: "Change partner", no: `Stay with ${them}`, danger: true })) partner("split", "leave_partner");
        }}
      >
        Change partner
      </button>,
      leaveLink,
    );
  }

  if (me.askedMe.length > 0 && mode == null) {
    const [who, ...others] = me.askedMe;
    const them = first(who.name);
    return screen(
      <Hero title={`${them} wants to play with you`} sub="Partners for the whole night.">
        <Duo a={mine} b={who} size="lg" />
      </Hero>,
      <Button className="w-full" size="lg" busy={busy === `yes-${who.id}`} onClick={() => partner(`yes-${who.id}`, "yes", { playerId: who.id })}>
        <Icon name="check" /> Yes, play with {them}
      </Button>,
      <Button className="w-full" size="lg" variant="secondary" busy={busy === "no"} onClick={() => partner("no", "no", { playerId: who.id })}>
        Not this time
      </Button>,
      <p className="text-center text-sm text-help">{them} just sees that you can't team up this time.</p>,
      others.length > 0 && (
        <Card>
          <H>Also asked you</H>
          <ul className="mt-1 divide-y divide-line">
            {others.map((p) => (
              <PersonRow key={p.id} p={p}>
                <Button variant="secondary" aria-label={`Say yes to ${p.name}`} busy={busy === `yes-${p.id}`} onClick={() => partner(`yes-${p.id}`, "yes", { playerId: p.id })}>
                  Say yes
                </Button>
              </PersonRow>
            ))}
          </ul>
          <p className="text-sm text-help">Say yes to one and we tell the others.</p>
        </Card>
      ),
      nightCard(),
      leaveLink,
    );
  }

  if (waiting) {
    return screen(
      <Hero
        title="You're on the waitlist"
        sub="If a spot opens up, it's yours automatically."
        below={
          me.place ? (
            <p className="mx-auto mt-4 inline-flex items-baseline gap-2 rounded-full bg-lime px-5 py-1.5 font-black text-navy">
              <span className="tabular text-3xl leading-tight">#{me.place}</span> in line
            </p>
          ) : null
        }
      >
        <Face who={mine} size="lg" />
      </Hero>,
      <p className="text-center text-help">You don't need a partner to get in. You {price ? "pay only if you play" : "keep your place either way"}.</p>,
      inviteFriend,
      <CopyLink url={link} />,
      nightCard(),
      night.standby && <StandbyList rows={night.standby} note="Places go in this order. Two partners go in together." />,
      leaveLink,
    );
  }

  if (me.asked && mode !== "pick") {
    const them = first(me.asked.name);
    return screen(
      <Hero title={`You asked ${them}`} sub={`We'll message you when ${them} answers.`}>
        <Duo a={mine} size="lg" />
      </Hero>,
      <Card>
        <H>Your spot is safe</H>
        <p className="mt-1.5 text-help">
          You're playing whatever {them} says. With no answer {matchBy ? `by ${matchBy}` : "before the night"}, we'll match you with someone.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => setMode("pick")}>
            Ask another
          </Button>
          <Button variant="ghost" busy={busy === "back"} onClick={() => partner("back", "take_back")}>
            Take it back
          </Button>
        </div>
      </Card>,
      nightCard(),
      payCard,
      calendar,
      leaveLink,
    );
  }

  if (me.sub && mode !== "pick") {
    return screen(
      <Hero title="You're first sub" sub="An odd number signed up, and you joined last.">
        <Face who={mine} size="lg" />
      </Hero>,
      <Card>
        <H>You play if anyone is missing</H>
        <p className="mt-1.5 text-help">
          Come at {night.startsAt != null ? new Date(night.startsAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "the start"}, ready to play. You step in for the missing player and play
          with their partner.
        </p>
      </Card>,
      <Card>
        <H>Bring a friend and you're a team</H>
        <p className="mt-1.5 text-help">One more player makes the numbers even.</p>
        <a href={whatsapp} target="_blank" rel="noreferrer" className="mt-4 flex w-full items-center justify-center rounded-full bg-royal px-6 py-3.5 text-base font-bold text-white hover:bg-royal-dark">
          Invite a friend
        </a>
      </Card>,
      price ? <p className="text-center text-help">You pay only if you play.</p> : null,
      nightCard(),
      leaveLink,
    );
  }

  if (me.news && mode == null) {
    const gone = me.news.kind === "left";
    return screen(
      <Hero
        title={gone ? `${me.news.name} can't make it` : `${me.news.name} can't team up this time`}
        sub={paid ? "You still have your spot, and your payment stands." : "You still have your spot."}
      >
        <Duo a={mine} size="lg" />
      </Hero>,
      askList(gone ? "Find a new partner" : "Ask someone else"),
      <Button className="w-full" size="lg" busy={busy === "match"} onClick={() => partner("match", "match_me")}>
        Match me with someone
      </Button>,
      <a href={whatsapp} target="_blank" rel="noreferrer" className={outlined}>
        Invite a friend
      </a>,
      payCard,
      leaveLink,
    );
  }

  if ((me.matchMe || mode === "later") && mode !== "pick") {
    return screen(
      <Hero title={me.matchMe ? "We'll find you a partner" : `You're in, ${name}`} sub={me.matchMe ? `You'll know ${matchBy ? `by ${matchBy}` : "before the first game"}.` : night.name}>
        <Duo a={mine} size="lg" />
      </Hero>,
      <Card>
        <H>Your spot is safe</H>
        <p className="mt-1.5 text-help">
          {me.matchMe ? "We make even teams, so stronger players go with newer ones. " : `With no partner ${matchBy ? `by ${matchBy}` : "before the night"}, we'll match you with someone. `}
          You can still pick someone yourself until then.
        </p>
        <Button variant="secondary" className="mt-4 w-full" onClick={() => setMode("pick")}>
          Pick a partner
        </Button>
      </Card>,
      payCard,
      nightCard(),
      calendar,
      !owes && night.crowd && <WhosPlaying crowd={night.crowd} onOpen={onOpen} />,
      leaveLink,
    );
  }

  return (
    <div className="min-h-dvh bg-canvas pb-28">
      <div className="bg-royal text-white">
        <div className="mx-auto max-w-lg px-6 pb-6 pt-8">
          <p className="font-bold text-lime">
            <Icon name="check" /> You're in, {name}
          </p>
          <h1 className="mt-1 text-[32px] font-black leading-tight tracking-tight">Who's your partner?</h1>
        </div>
      </div>
      <div className="mx-auto max-w-lg space-y-3.5 px-5 pt-5">
        <ErrorNote message={error} />
        {inviteFriend}
        <CopyLink url={link} />
        {askList("Looking for a partner", "Nobody else is alone right now. Invite a friend, or we'll match you with the next to sign up.")}
        {matchMe}
      </div>
      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-white/95 p-4 backdrop-blur">
        <button type="button" className="mx-auto block min-h-11 px-3 font-bold text-royal" onClick={() => setMode(mode === "pick" ? null : "later")}>
          {mode === "pick" ? "Back" : "Decide later"}
        </button>
      </div>
    </div>
  );
}

function PersonRow({ p, children }: { p: TeamFace; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Face who={p} />
      <span className="min-w-0 flex-1 truncate text-[17px] font-bold text-navy">{p.name}</span>
      {children}
    </li>
  );
}
