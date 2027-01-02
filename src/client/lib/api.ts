import type { RequestAction } from "../../shared/joinRequests";
import type { AccountCheck } from "../../shared/contact";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ResultsData,
  GroupDetail,
  JoinInfo,
  MeResponse,
  PlayerStatus,
  SessionDetail,
  UserInfo,
} from "../../shared/types";
import type { TeamFinals } from "../../shared/teamNight";
import type { PlayerPage, PublicPage } from "../../shared/playerPage";
import type { ClaimInfo } from "../../shared/claim";
import type { MembersResponse } from "../../shared/members";
import type { NotifyTopic, NotifyWay } from "../../shared/notify";
import type { AnnounceResult, AnnounceSummary } from "../../shared/gameTexts";
import type { AutoReminderKind, NumberName } from "../../shared/whatsapp";
import type { ReminderKind, RemindersSummary } from "../../shared/reminders";
import type { NightPhotos } from "../../shared/nightPhotos";
import type { NightPrices, PayMethod, PaymentsSummary, PayoutDetails } from "../../shared/payments";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** No request should leave a spinner turning forever: give up after this long and say so. */
export const REQUEST_TIMEOUT_MS = 20000;
/** A photo from the courts on a weak signal needs longer. */
const UPLOAD_TIMEOUT_MS = 90000;
export const TIMED_OUT = "That took too long — check your connection and try again";

/** Reject with a plain message if `work` hasn't settled in time (the request itself may still finish). */
export function withTimeout<T>(work: Promise<T>, ms = REQUEST_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ApiError(TIMED_OUT, 408)), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

async function req<T>(path: string, init?: RequestInit, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  // AbortSignal.timeout cancels the request itself where the browser has it.
  const signal = typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(timeoutMs) : undefined;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      credentials: "same-origin",
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
      signal,
      ...init,
    });
  } catch (e) {
    const name = (e as Error)?.name;
    if (name === "TimeoutError" || name === "AbortError") throw new ApiError(TIMED_OUT, 408);
    throw new ApiError("Couldn't reach BH Padel — check your connection and try again", 0);
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError((data.error as string) ?? `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

const post = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });
const patch = (body: unknown): RequestInit => ({ method: "PATCH", body: JSON.stringify(body) });

export const Api = {
  me: () => req<MeResponse>("/me"),
  /** Does this number or email have an account? Short wait: signing in goes on without an answer. */
  checkAccount: (contact: string) => req<{ account: AccountCheck }>("/sign-in/check", post({ contact }), 5000),
  members: () => req<MembersResponse>("/admin/members"),
  updateMember: (id: string, body: Record<string, unknown>) =>
    req<{ ok: true; name: string; profileComplete: boolean }>(`/admin/members/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteMember: (id: string) => req<{ ok: true; name: string }>(`/admin/members/${id}`, { method: "DELETE" }),
  /** Just my profile, without my tournaments. */
  profile: () => req<{ user: UserInfo; smsReady: boolean }>("/me/profile"),
  /** Someone's own page, by the last part of its address. */
  playerPage: (slug: string) => req<PlayerPage | PublicPage>(`/players/${encodeURIComponent(slug)}`),
  myPage: () => req<{ path: string }>("/me/page"),
  uploadPhoto: (jpeg: Blob) => req<{ photo: string }>("/me/photo", { method: "PUT", body: jpeg, headers: { "Content-Type": "image/jpeg" } }),
  removePhoto: () => req<{ ok: true }>("/me/photo", { method: "DELETE" }),
  removeMemberPhoto: (id: string) => req<{ ok: true }>(`/admin/members/${id}/photo`, { method: "DELETE" }),
  saveProfile: (body: Record<string, unknown>) =>
    req<{ user: UserInfo }>("/me/profile", { method: "PUT", body: JSON.stringify(body) }),
  /** Only these answers, leaving the rest of my profile alone. */
  saveAnswers: (body: Record<string, unknown>) => req<{ user: UserInfo }>("/me/profile", patch(body)),
  /** One switch on the Notifications page. */
  setNotification: (topic: NotifyTopic, way: NotifyWay, on: boolean) => req<{ ok: true }>("/me/notifications", { method: "PUT", body: JSON.stringify({ topic, way, on }) }),
  /** Email me the confirmation link again. */
  resendGameEmail: () => req<{ ok: true }>("/me/game-email", post({})),
  /** The link in that email. */
  confirmGameEmail: (token: string) => req<{ ok: true }>("/game-email/confirm", post({ token })),
  createGroup: (name: string) => req<{ id: string }>("/groups", post({ name })),
  group: (id: string) => req<GroupDetail>(`/groups/${id}`),
  setMemberRole: (groupId: string, userId: string, role: string) =>
    req(`/groups/${groupId}/members/${userId}`, patch({ role })),
  removeMember: (groupId: string, userId: string) =>
    req(`/groups/${groupId}/members/${userId}`, { method: "DELETE" }),

  createSession: (
    groupId: string | null,
    body: {
      name: string;
      venue?: string | null;
      startsAt?: number | null;
      durationMin?: number | null;
      courts: number;
      courtLabels?: string[];
      maxPlayers: number;
      pointsPerMatch: number;
      format: string;
      mixedPairs?: boolean;
      groupByLevel?: boolean;
      fixedTeams?: boolean;
      teamFinals?: TeamFinals;
      beginnerCourt?: boolean;
      beginnerCourtNo?: number;
      beginnerCourtCoached?: boolean;
      maxNewbies?: number | null;
      competitiveSitouts?: boolean;
      competitiveAfterRound?: number;
      approval?: boolean;
      paymentRemindDays?: number;
    } & Partial<NightPrices>,
  ) => req<{ id: string }>(groupId ? `/groups/${groupId}/sessions` : "/sessions", post(body)),
  session: (id: string) => req<SessionDetail>(`/sessions/${id}`),
  updateSession: (id: string, body: Record<string, unknown>) => req(`/sessions/${id}`, patch(body)),
  deleteSession: (id: string) => req(`/sessions/${id}`, { method: "DELETE" }),
  sessionAction: (id: string, action: string) => req(`/sessions/${id}/status`, post({ action })),
  nightPhotos: (id: string) => req<NightPhotos>(`/sessions/${id}/photos`),
  addNightPhoto: (id: string, photo: Blob, thumb: Blob) => {
    const body = new FormData();
    body.append("photo", photo, "photo.jpg");
    body.append("thumb", thumb, "thumb.jpg");
    // No content type of our own: the browser writes it, with the form's boundary.
    return req<{ id: string }>(`/sessions/${id}/photos`, { method: "POST", body, headers: undefined }, UPLOAD_TIMEOUT_MS);
  },
  deleteNightPhoto: (id: string, photoId: string) => req<{ ok: true }>(`/sessions/${id}/photos/${photoId}`, { method: "DELETE" }),
  /** Admins: the name WhatsApp shows for the business number, and the one it should show. */
  whatsAppName: () => req<NumberName & { wanted: string }>("/whatsapp/name"),
  registerWhatsApp: (pin: string) => req<{ ok: true }>("/whatsapp/register", post({ pin })),
  /** The nights this person runs that can still get a reminder. */
  reminderNights: () => req<{ nights: { id: string; name: string; startsAt: number | null }[] }>("/reminders"),
  reminders: (id: string) => req<RemindersSummary>(`/sessions/${id}/reminders`),
  /** With `at` it's planned for then; with `count` it goes out now, to the people the organizer was shown. */
  addReminder: (id: string, body: { kind: ReminderKind; at: number } | { kind: ReminderKind; count: number }) =>
    req<{ planned?: true; sent?: number; failed?: number }>(`/sessions/${id}/reminders`, post(body)),
  deleteReminder: (id: string, reminderId: string) => req<{ ok: true }>(`/sessions/${id}/reminders/${reminderId}`, { method: "DELETE" }),
  setAutoReminder: (id: string, kind: AutoReminderKind, on: boolean) =>
    req<{ ok: true }>(`/sessions/${id}/reminders/auto`, { method: "PUT", body: JSON.stringify({ kind, on }) }),

  announcement: (id: string) => req<AnnounceSummary>(`/sessions/${id}/announce`),
  /** To the admin's own phone, or to the `count` people they were shown; `more` carries on after a batch. */
  announce: (id: string, body: { test: true } | { count: number; more?: boolean }) => req<AnnounceResult>(`/sessions/${id}/announce`, post(body), 60000),

  payout: () => req<PayoutDetails>("/me/payout"),
  savePayout: (body: Record<string, unknown>) => req<PayoutDetails>("/me/payout", { method: "PUT", body: JSON.stringify(body) }),
  payments: (id: string) => req<PaymentsSummary>(`/sessions/${id}/payments`),
  paymentAction: (id: string, paymentId: string, action: "confirm" | "undo" | "refund") =>
    req(`/sessions/${id}/payments/${paymentId}`, patch({ action })),
  remindPayments: (id: string, again = false) => req<{ sent: number; failed: { name: string; error: string }[] }>(`/sessions/${id}/payments/remind`, post({ again })),
  markPayment: (id: string, sent: boolean, method: PayMethod | null = null) => req(`/sessions/${id}/payment`, post({ sent, method })),

  /** Put a registered member on the roster (their own account, with their profile's level and gender). */
  addMember: (id: string, userId: string, newbie = false) => req(`/sessions/${id}/players`, post({ userId, newbie })),
  addGuest: (id: string, guestName: string, newbie = false) => req(`/sessions/${id}/players`, post({ guestName, newbie })),
  playerAction: (id: string, playerId: string, action: string, extra: Record<string, unknown> = {}) =>
    req(`/sessions/${id}/players/${playerId}`, patch({ action, ...extra })),
  selfCheckin: (id: string) => req(`/sessions/${id}/checkin`, post({})),
  setMyGender: (id: string, gender: "woman" | "man" | null) => req(`/sessions/${id}/gender`, post({ gender })),
  setMyLevel: (id: string, level: number | null) => req(`/sessions/${id}/level`, post({ level })),
  leave: (id: string) => req(`/sessions/${id}/leave`, post({})),

  nextRound: (id: string, opts: { force?: boolean; regenerate?: boolean } = {}) =>
    req<{ roundNumber?: number }>(`/sessions/${id}/rounds`, post(opts)),
  /** The beginner court's own game: reshuffle the one waiting for a score, or deal one if the court is idle. */
  beginnerGame: (id: string) => req(`/sessions/${id}/rounds`, post({ beginner: true })),
  /** The beginner court's game is over and nobody kept score: count it as played and deal the next four. */
  beginnerNext: (id: string) => req(`/sessions/${id}/rounds`, post({ beginner: true, next: true })),
  undoRound: (id: string, roundId: string) =>
    req(`/sessions/${id}/rounds/${roundId}`, { method: "DELETE" }),
  /** Someone who was sitting a round out is back; `returned` says they got their place in the next game back. */
  playerBack: (id: string, playerId: string) => req<{ returned: boolean }>(`/sessions/${id}/players/${playerId}/back`, post({})),
  swapPlayer: (id: string, roundId: string, out: string, inn: string) =>
    req(`/sessions/${id}/rounds/${roundId}/swap`, post({ out, in: inn })),

  /** Team nights: ask someone to be my partner, answer them, or let the app match me. */
  partner: (
    id: string,
    action: "ask" | "take_back" | "yes" | "no" | "match_me" | "solo_ok" | "leave_partner" | "accept_link",
    extra: { playerId?: string; on?: boolean; code?: string } = {},
  ) => req<{ ok: true }>(`/sessions/${id}/partner`, post({ action, ...extra })),
  /** Everyone who's still alone gets a partner now. */
  matchTeams: (id: string) => req<{ teams: number }>(`/sessions/${id}/teams/match`, post({})),
  /** Someone plays in a missing player's place: this game only, or for the rest of the night. */
  subPlayer: (id: string, roundId: string, out: string, inn: string, rest: boolean) => req<{ ok: true }>(`/sessions/${id}/sub`, post({ roundId, out, in: inn, rest })),
  /** The next game for fun on a court the finals don't use. */
  nextFunGame: (id: string, court: number) => req<{ ok: true }>(`/sessions/${id}/finals/next`, post({ court })),

  score: (matchId: string, scoreA: number, scoreB: number) =>
    req<{ status: string }>(`/matches/${matchId}/score`, post({ scoreA, scoreB })),
  confirmScore: (matchId: string) => req(`/matches/${matchId}/confirm`, post({})),
  disputeScore: (matchId: string) => req(`/matches/${matchId}/dispute`, post({})),

  /** `gender`: the one picked on the page, which can decide the price. */
  joinInfo: (code: string, gender?: string | null, partnerCode?: string | null) => {
    const query = new URLSearchParams({ ...(gender ? { gender } : {}), ...(partnerCode ? { with: partnerCode } : {}) }).toString();
    return req<JoinInfo>(`/join/${code}${query ? `?${query}` : ""}`);
  },
  /** `with`: a friend's partner code, which makes the two of them a team. */
  join: (code: string, opts: { here?: boolean; gender?: "woman" | "man" | null; level?: number | null; with?: string } = {}) =>
    req<{ status: PlayerStatus | "requested" }>(`/join/${code}`, post(opts)),
  takeBackRequest: (code: string) => req<{ ok: true }>(`/join/${code}/request`, { method: "DELETE" }),
  /** They opened the link we sent on WhatsApp. */
  confirmWhatsapp: (code: string, id: string) => req<{ ok: true }>(`/join/${code}/whatsapp`, post({ id })),
  sendWhatsappCheck: (code: string) => req<{ ok: true }>(`/join/${code}/whatsapp/send`, post({})),
  /** The organizer answers people who asked to join. */
  answerRequests: (id: string, ids: string[], action: RequestAction) => req<{ ok: true; approved?: number; waitlisted?: number }>(`/sessions/${id}/requests`, post({ ids, action })),
  claims: (code: string) => req<ClaimInfo>(`/join/${code}/claims`),
  saveClaimCard: (code: string, hash: string, png: Blob) =>
    req<{ ok: true }>(`/join/${code}/card?hash=${hash}`, { method: "PUT", body: png, headers: { "Content-Type": "image/png" } }),
  results: (code: string) => req<ResultsData>(`/results/${code}`),
};

export interface Loaded<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): Loaded<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    let live = true;
    fnRef
      .current()
      .then((d) => {
        if (live) {
          setData(d);
          setError(null);
        }
      })
      .catch((e: Error) => live && setError(e.message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, reload };
}

/** Poll while the tab is visible — court-side "real-time" without websockets. */
export function usePoll<T>(fn: () => Promise<T>, ms: number, deps: unknown[], enabled = true): Loaded<T> {
  const loaded = useLoad(fn, deps);
  const { reload } = loaded;
  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") reload();
    }, ms);
    return () => clearInterval(id);
  }, [ms, reload, enabled]);
  return loaded;
}
