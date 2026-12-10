"use client";
/**
 * Offline queue for log entries. 3am logging must never be lost: if the
 * network is down we keep the tap on the phone and send it when we are back.
 *
 * Two kinds of operation wait in the queue: a new entry ("log"), and the end of
 * a timer ("end"). Each new entry carries a client_id so re-sending never creates
 * a duplicate, and an end can name the start by that client_id when the start
 * has no server id yet. The queue is shared per phone but every operation is
 * stamped with the signed-in user who made it, so a later sign-in by someone
 * else on the same phone does not send it in their name, and with the home it
 * was made in, so it is replayed into that home whatever the phone shows later.
 */
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { buzz } from "./moment.ts";

/** The request header naming the home (HOME_HEADER in lib/home-cookie.ts; repeated here so the node test runner can load this file). */
const HOME_HEADER = "x-home";
const KEY = "family.queue.v1";
const FAILED_KEY = "family.queue.failed.v1";
const EVENT = "family-queue";

export interface QueuedEntry {
  op?: "log";
  client_id: string;
  subject_id: string;
  type_id: string;
  occurred_at: string;
  ended_at: string | null;
  payload: Record<string, unknown>;
  note: string | null;
  queued_at: string;
  /** auth user id of whoever tapped; null for entries queued before this field existed */
  owner?: string | null;
  /** the home the screen showed when it was tapped; null for entries queued before this field existed */
  home?: string | null;
  /**
   * The child's name, written only in a home with two or more children, so a waiting or failed
   * line can say whose it was. Never sent: the replay goes by subject_id alone. Absent from
   * entries queued before it existed and from one-child homes; those lines read as they always did.
   */
  subject_name?: string | null;
}

export interface QueuedEnd {
  op: "end";
  /** key of this operation in the queue */
  client_id: string;
  /** the entry's server id, when it has one */
  entry_id: string | null;
  /** else the client_id the entry was started with */
  start_client_id: string | null;
  ended_at: string;
  queued_at: string;
  owner?: string | null;
  home?: string | null;
}

export type QueuedOp = QueuedEntry | QueuedEnd;

/** The home the page shows, set by the app layout (BindHome); stamped on every new operation. */
let queueHome: string | null = null;
export function setQueueHome(id: string | null) {
  queueHome = id;
}
/** The home the page shows (lib/photo-queue.ts stamps it on a waiting photo). */
export function getQueueHome(): string | null {
  return queueHome;
}

export interface FailedOp {
  op: QueuedOp;
  message: string;
  failed_at: string;
}

export type SendResult =
  | { status: "saved"; id: string; open?: boolean }
  | { status: "queued" }
  | { status: "error"; message: string };

/** Prefix of the id a queued start is given on screen, before the server has named it. */
export const QUEUED_ID_PREFIX = "queued:";

function readJson<T>(key: string): T[] {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(key);
    const v = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
}

/** False when the phone could not keep it (storage missing, full, or blocked): never say "saved" then. */
function writeJson(key: string, v: unknown[]): boolean {
  let kept = false;
  try {
    localStorage.setItem(key, JSON.stringify(v));
    kept = localStorage.getItem(key) === JSON.stringify(v);
  } catch {
    kept = false;
  }
  try {
    window.dispatchEvent(new Event(EVENT));
  } catch {
    /* not in a browser */
  }
  return kept;
}

const NOT_KEPT = "No signal, and this phone could not keep the entry. Try again when you are back online.";

/** Every waiting operation, or only one user's (`owner`), oldest first. */
export function readQueue(owner?: string | null): QueuedOp[] {
  const q = readJson<QueuedOp>(KEY);
  return owner === undefined ? q : q.filter((x) => (x.owner ?? null) === null || x.owner === owner);
}

function writeQueue(q: QueuedOp[]): boolean {
  return writeJson(KEY, q);
}

/** Keep an operation on this phone; false when it could not be kept. */
export function enqueue(e: QueuedOp): boolean {
  return writeQueue([...readQueue().filter((x) => x.client_id !== e.client_id), e]);
}

// ---- In flight (DESIGN.md, rule 9): the screen changes the instant a tap is made, while
// the request is out, and keeps the change until the refreshed page carries it. Memory
// only: a reload asks the server anyway. A refused request leaves the screen as it was.
/** An operation in flight; `server_id` once the server has it, so a refreshed screen that already shows it does not show it twice. */
export type PendingOp = QueuedOp & { server_id?: string | null };
/** How an operation in flight ended: the server took it, this phone kept it for later, or it was refused. */
type Outcome = { serverId: string | null } | { kept: true } | null;
type Pending = { op: QueuedOp; confirmed: boolean; serverId: string | null; done: Promise<Outcome>; settle: (o: Outcome) => void };
let pending: Pending[] = [];
function announce() {
  try {
    window.dispatchEvent(new Event(EVENT));
  } catch {
    /* not in a browser */
  }
}
function hold(op: QueuedOp) {
  if (pending.some((p) => p.op.client_id === op.client_id)) return;
  let settle!: (o: Outcome) => void;
  const done = new Promise<Outcome>((r) => (settle = r));
  pending = [...pending, { op, confirmed: false, serverId: null, done, settle }];
  announce();
}
function confirm(op: QueuedOp, serverId: string | null) {
  pending = pending.map((p) => (p.op.client_id === op.client_id ? { ...p, confirmed: true, serverId } : p));
  pending.find((p) => p.op.client_id === op.client_id)?.settle({ serverId });
}
/** The operation leaves the screen: refused (`null`), or kept on this phone for later (`{ kept }`, the queue shows it now). */
function drop(op: QueuedOp, outcome: Outcome = null) {
  pending.find((p) => p.op.client_id === op.client_id)?.settle(outcome);
  pending = pending.filter((p) => p.op.client_id !== op.client_id);
  announce();
}
/** An operation in flight learns something while out (an end finds its start's server id). */
function amend(clientId: string, op: QueuedOp) {
  pending = pending.map((p) => (p.op.client_id === clientId ? { ...p, op } : p));
  announce();
}
/**
 * Confirmed starts the refreshed screen now carries under their server ids leave the
 * moment any screen sees them, so no screen needs to know when its refresh landed and a
 * timer never reads as running twice, or as running after its end. Only starts: a
 * confirmed end names the entry it ended, which the screen still lists as open until its
 * refresh lands, so the end must keep hiding it (the post-refresh release takes ends).
 */
function releaseSeen(queue: QueuedOp[], serverIds: Set<string>) {
  const seen = queue.filter((x) => (x.op ?? "log") === "log" && onServer(x, serverIds)).map((x) => x.client_id);
  if (!seen.length) return;
  queueMicrotask(() => {
    const before = pending.length;
    pending = pending.filter((p) => !(p.confirmed && seen.includes(p.op.client_id)));
    if (pending.length !== before) announce();
  });
}
/** Operations in flight, or confirmed but not yet on the refreshed screen. */
export function readPending(): PendingOp[] {
  return pending.map((p) => ({ ...p.op, server_id: p.serverId }));
}
/** The screen has caught up with the server: confirmed operations leave it. */
export function releaseConfirmed() {
  if (!pending.some((p) => p.confirmed)) return;
  pending = pending.filter((p) => !p.confirmed);
  announce();
}

export function readFailed(owner?: string | null): FailedOp[] {
  const f = readJson<FailedOp>(FAILED_KEY);
  return owner === undefined ? f : f.filter((x) => (x.op.owner ?? null) === null || x.op.owner === owner);
}

export function dismissFailed(owner?: string | null) {
  writeJson(FAILED_KEY, owner === undefined ? [] : readFailed().filter((x) => !((x.op.owner ?? null) === null || x.op.owner === owner)));
}

/** Subscribe to queue changes made in this tab or another; returns the unsubscribe. */
export function onQueueChange(fn: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", fn);
  };
}

export function newClientId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  // Not a secure context (plain http on the LAN): a v4-shaped id from Math.random, still a valid uuid.
  const hex = () => Math.floor(Math.random() * 16).toString(16);
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) =>
    c === "x" ? hex() : (8 + Math.floor(Math.random() * 4)).toString(16),
  );
}

/**
 * Is this error the network's fault rather than the request's? Those are kept for
 * later; a refusal (permission, bad type, bad time) is shown and not retried.
 * No Postgres/PostgREST code means the request never reached the database (a
 * fetch failure, a gateway page); PGRST301/303 are an expired or missing token,
 * which a later retry with a fresh session fixes; classes 08, 53 and 57 are
 * connection, resource and operator-intervention errors on the server.
 */
export function isTransient(error: Pick<PostgrestError, "code" | "message"> | { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const msg = error.message ?? "";
  if (/fetch|network|Load failed|timed? ?out|gateway|unavailable|<html/i.test(msg)) return true;
  if (!code) return true;
  if (code === "PGRST301" || code === "PGRST303") return true;
  if (/^(08|53|57)/.test(code)) return true;
  return false;
}

/** The signed-in user's waiting operations (plus any queued before owners existed), and the ones in flight. */
export async function readQueueFor(supabase: SupabaseClient): Promise<PendingOp[]> {
  return [...readQueue(await currentOwner(supabase)), ...readPending()];
}

export async function currentOwner(supabase: SupabaseClient): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user.id ?? null;
  } catch {
    return null;
  }
}

/**
 * The request names the home the operation was made in (lib/home-cookie.ts), so a
 * replay lands there whatever the phone shows now. An operation from before homes
 * were stamped goes without, as the home on screen.
 */
function inHome<T extends { setHeader(name: string, value: string): T }>(req: T, home: string | null | undefined): T {
  return home ? req.setHeader(HOME_HEADER, home) : req;
}

function rpcLog(supabase: SupabaseClient, e: QueuedEntry) {
  return inHome(
    supabase.rpc("care_entry_log", {
      p_subject_id: e.subject_id,
      p_type_id: e.type_id,
      p_occurred_at: e.occurred_at,
      p_ended_at: e.ended_at,
      p_payload: e.payload,
      p_note: e.note ?? null,
      p_client_id: e.client_id,
    }),
    e.home,
  );
}

function rpcEnd(supabase: SupabaseClient, e: QueuedEnd) {
  return inHome(
    e.entry_id
      ? supabase.rpc("care_entry_end", { p_id: e.entry_id, p_ended_at: e.ended_at })
      : supabase.rpc("care_entry_end_client", { p_client_id: e.start_client_id, p_ended_at: e.ended_at }),
    e.home,
  );
}

type RpcRes = { ok: boolean; id?: string; open?: boolean; error?: string; message?: string } | null;

/** A save that worked, sent or kept on the phone, earns its small moment (lib/moment.ts). */
function felt(r: SendResult): SendResult {
  if (r.status !== "error") buzz();
  return r;
}

/**
 * The longest note an entry keeps (migration 7150 holds the database to it). The inputs stop
 * typing there; dictation and the helper can go past, so a longer note is cut here, before it is
 * sent or kept, rather than refused by the database.
 */
export const NOTE_MAX = 1000;
export function clampNote(note: string | null): string | null {
  if (!note || note.length <= NOTE_MAX) return note;
  const cut = note.slice(0, NOTE_MAX);
  // Never leave half of an emoji (a lone high surrogate): the database refuses that text.
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}

/** Try to send a log entry now; when the network is the problem keep it for later. */
export async function sendOrQueue(supabase: SupabaseClient, e: Omit<QueuedEntry, "queued_at" | "owner" | "op">): Promise<SendResult> {
  return felt(await sendEntry(supabase, e));
}

async function sendEntry(supabase: SupabaseClient, e: Omit<QueuedEntry, "queued_at" | "owner" | "op">): Promise<SendResult> {
  const owner = await currentOwner(supabase);
  const queued: QueuedEntry = { ...e, note: clampNote(e.note), op: "log", queued_at: new Date().toISOString(), owner, home: queueHome };
  if (typeof navigator !== "undefined" && !navigator.onLine) return keep(queued);
  hold(queued);
  let data: unknown, error: PostgrestError | null;
  try {
    ({ data, error } = await rpcLog(supabase, queued));
  } catch (e) {
    drop(queued); // a request that threw never reached the server: the screen goes back
    throw e;
  }
  if (error) {
    if (isTransient(error)) {
      const kept = keep(queued);
      drop(queued, kept.status === "queued" ? { kept: true } : null);
      return kept;
    }
    drop(queued);
    return { status: "error", message: error.message };
  }
  const res = data as RpcRes;
  if (!res?.ok) {
    drop(queued);
    return { status: "error", message: res?.message ?? "Could not save." };
  }
  confirm(queued, res.id ?? null);
  return { status: "saved", id: res.id!, open: res.open === true };
}

/**
 * End a timer now, or keep the end for later. `entryId` is the server id, or a
 * queued id (`queued:<client_id>`) for a start that is still on this phone: then
 * the start itself is given its end time and nothing extra is sent.
 */
export async function endOrQueue(supabase: SupabaseClient, entryId: string, endedAt: string): Promise<SendResult> {
  return felt(await endEntry(supabase, entryId, endedAt));
}

async function endEntry(supabase: SupabaseClient, entryId: string, endedAt: string): Promise<SendResult> {
  const owner = await currentOwner(supabase);
  if (entryId.startsWith(QUEUED_ID_PREFIX)) {
    const startId = entryId.slice(QUEUED_ID_PREFIX.length);
    // Only this user's queued starts: another user's timer on a shared phone is not ours to end.
    const kept = endKeptStart(owner, startId, endedAt);
    if (kept) return kept;
    // A start still on its way to the server, or there and not yet on the refreshed screen:
    // the end shows at once and waits for the start's outcome. Taken: the end learns the
    // server id (so the refreshed screen, which carries the start, keeps it hidden) and goes
    // by it. Kept on this phone for later: the end rides with it. Refused: the end goes too.
    const held = pending.find((p) => p.op.client_id === startId);
    if (held) {
      const e: QueuedEnd = { op: "end", client_id: newClientId(), entry_id: null, start_client_id: startId, ended_at: endedAt, queued_at: new Date().toISOString(), owner, home: queueHome };
      hold(e);
      const outcome = await held.done;
      if (outcome && "kept" in outcome) {
        drop(e);
        return endKeptStart(owner, startId, endedAt) ?? { status: "error", message: NOT_KEPT };
      }
      if (!outcome?.serverId) {
        drop(e);
        return { status: "error", message: "The start was not saved, so there is nothing to end." };
      }
      const byId: QueuedEnd = { ...e, entry_id: outcome.serverId };
      amend(e.client_id, byId);
      return endOp(supabase, byId);
    }
    // The start went out between the screen loading and this tap: end it by its client_id.
    return endOp(supabase, { op: "end", client_id: newClientId(), entry_id: null, start_client_id: startId, ended_at: endedAt, queued_at: new Date().toISOString(), owner, home: queueHome });
  }
  return endOp(supabase, { op: "end", client_id: newClientId(), entry_id: entryId, start_client_id: null, ended_at: endedAt, queued_at: new Date().toISOString(), owner, home: queueHome });
}

function keep(e: QueuedOp): SendResult {
  return enqueue(e) ? { status: "queued" } : { status: "error", message: NOT_KEPT };
}

/** End a start waiting on this phone: its end rides with it (flushQueue sends both). Nothing when it is not here. */
function endKeptStart(owner: string | null, startId: string, endedAt: string): SendResult | null {
  const start = readQueue(owner).find((x) => (x.op ?? "log") === "log" && x.client_id === startId) as QueuedEntry | undefined;
  if (!start) return null;
  if (Date.parse(endedAt) < Date.parse(start.occurred_at)) return { status: "error", message: "The end time is before the start time." };
  if (!writeQueue(readQueue().map((x) => (x.client_id === startId ? { ...start, ended_at: endedAt } : x)))) return { status: "error", message: NOT_KEPT };
  return { status: "queued" };
}

async function endOp(supabase: SupabaseClient, e: QueuedEnd): Promise<SendResult> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return keep(e);
  hold(e);
  let data: unknown, error: PostgrestError | null;
  try {
    ({ data, error } = await rpcEnd(supabase, e));
  } catch (err) {
    drop(e);
    throw err;
  }
  if (error) {
    if (isTransient(error)) {
      const kept = keep(e);
      drop(e, kept.status === "queued" ? { kept: true } : null);
      return kept;
    }
    drop(e);
    return { status: "error", message: error.message };
  }
  const res = data as RpcRes;
  if (!res?.ok) {
    drop(e);
    return { status: "error", message: res?.message ?? "Could not save." };
  }
  confirm(e, res.id ?? null);
  return { status: "saved", id: res.id! };
}

/**
 * Send everything the signed-in user has waiting, oldest first, so a start always
 * goes before its end. Stops at the first network failure. An operation the server
 * refuses is moved to the failed list (shown on screen, never silently dropped),
 * except an end whose start has not arrived yet, which waits for the next round.
 *
 * The queue is read again before every send: a tap can change it while a send is
 * in flight. In particular, "woke up" during the upload of a queued "fell asleep"
 * writes the end onto that queued start; once the start is on the server, the end
 * it picked up meanwhile becomes its own end operation and goes next.
 *
 * Each operation goes to the home it was made in (its request names it), so a phone
 * that has since switched homes still writes the entry where it belongs.
 */
let flushing: Promise<{ sent: number; failed: number }> | null = null;

export function flushQueue(supabase: SupabaseClient): Promise<{ sent: number; failed: number }> {
  // One flush at a time: the sign-in check, the "online" event and the 30 s timer can all
  // fire while a slow send is still out, and a second pass would send the same end again
  // and report the server's "already ended" as a failure.
  if (!flushing) flushing = flushOnce(supabase).finally(() => { flushing = null; });
  return flushing;
}

async function flushOnce(supabase: SupabaseClient): Promise<{ sent: number; failed: number }> {
  const owner = await currentOwner(supabase);
  if (!owner) return { sent: 0, failed: 0 };
  let sent = 0;
  let failed = 0;
  const seen = new Set<string>();
  for (;;) {
    const e = readQueue(owner).find((x) => !seen.has(x.client_id));
    if (!e) break;
    seen.add(e.client_id);
    const isLog = (e.op ?? "log") === "log";
    const { data, error } = isLog ? await rpcLog(supabase, e as QueuedEntry) : await rpcEnd(supabase, e as QueuedEnd);
    if (error) {
      if (isTransient(error)) break;
      fail(e, error.message);
      failed += 1;
      continue;
    }
    const res = data as RpcRes;
    if (res?.ok) {
      const now = readQueue().find((x) => x.client_id === e.client_id);
      const endedMeanwhile = isLog && now && (now.op ?? "log") === "log" && (now as QueuedEntry).ended_at && (now as QueuedEntry).ended_at !== (e as QueuedEntry).ended_at;
      const rest = readQueue().filter((x) => x.client_id !== e.client_id);
      if (endedMeanwhile && res.id) {
        const end: QueuedEnd = { op: "end", client_id: newClientId(), entry_id: res.id, start_client_id: null, ended_at: (now as QueuedEntry).ended_at!, queued_at: new Date().toISOString(), owner, home: e.home ?? null };
        writeQueue([...rest, end]);
      } else {
        writeQueue(rest);
      }
      sent += 1;
    } else if (e.op === "end" && e.start_client_id && res?.error === "not_found") {
      continue; // the start is still ahead of us or on another phone; try again next time
    } else {
      fail(e, res?.message ?? "Could not save.");
      failed += 1;
    }
  }
  return { sent, failed };
}

/** The child an operation names, when it names one (two or more children only). */
function nameOfOp(op: QueuedOp): string | null {
  return ((op.op ?? "log") === "log" && (op as QueuedEntry).subject_name) || null;
}

/** A refused entry's line: "Adam: <why>" when it carries its child's name, else the reason alone, as always. */
export function failedLine(f: FailedOp): string {
  const name = nameOfOp(f.op);
  return name ? `${name}: ${f.message}` : f.message;
}

/** The children the waiting entries name, in the order first queued; empty when none carries a name. */
export function waitingNames(ops: QueuedOp[]): string[] {
  return [...new Set(ops.map(nameOfOp).filter((n): n is string => !!n))];
}

function fail(e: QueuedOp, message: string) {
  writeQueue(readQueue().filter((x) => x.client_id !== e.client_id));
  writeJson(FAILED_KEY, [...readFailed(), { op: e, message, failed_at: new Date().toISOString() }]);
}

export interface LocalOngoing {
  id: string;
  type_id: string;
  occurred_at: string;
  payload: Record<string, unknown>;
  by: string | null;
}

/** The part of an entry type that decides whether an open entry is a timer. */
export interface TimerType {
  id: string;
  has_end: boolean;
  settings?: { end_if?: Record<string, string> };
}

/** Same rule as the database: the type times entries, and the payload matches its end_if. */
export function isTimer(types: TimerType[] | undefined, typeId: string, payload: Record<string, unknown>): boolean {
  if (!types) return true;
  const t = types.find((x) => x.id === typeId);
  if (!t || !t.has_end) return false;
  const rule = t.settings?.end_if;
  return !rule || Object.entries(rule).every(([k, v]) => String(payload[k] ?? "") === v);
}

/**
 * What the screen should treat as running for a subject: the server's open timers,
 * minus any that have an end waiting on this phone, plus starts waiting on this
 * phone that have no end yet (ids `queued:<client_id>`). With `types`, only starts
 * the type actually times count (a bottle with no end time is not "feeding").
 */
export function mergeOngoing<T extends LocalOngoing>(server: T[], subjectId: string, queue: QueuedOp[] = readQueue(), byName: string | null = null, types?: TimerType[]): (T | LocalOngoing)[] {
  const endedIds = new Set(queue.filter((x): x is QueuedEnd => x.op === "end" && !!x.entry_id).map((x) => x.entry_id!));
  const endedStarts = new Set(queue.filter((x): x is QueuedEnd => x.op === "end" && !!x.start_client_id).map((x) => x.start_client_id!));
  const kept = server.filter((e) => !endedIds.has(e.id));
  const serverIds = new Set(server.map((e) => e.id));
  releaseSeen(queue, serverIds);
  const local: LocalOngoing[] = queue
    .filter((x): x is QueuedEntry => (x.op ?? "log") === "log" && !onServer(x, serverIds))
    .filter((x) => x.subject_id === subjectId && x.ended_at === null && !endedStarts.has(x.client_id) && isTimer(types, x.type_id, x.payload))
    .map((x) => ({ id: QUEUED_ID_PREFIX + x.client_id, type_id: x.type_id, occurred_at: x.occurred_at, payload: x.payload, by: byName }));
  return [...kept, ...local].sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at));
}

/** An in-flight operation the refreshed screen already shows under its server id. */
function onServer(x: QueuedOp, serverIds: Set<string>): boolean {
  const id = (x as PendingOp).server_id;
  return !!id && serverIds.has(id);
}

/** The fields of an entry the rows' "40 min ago · 90 ml" lines read. */
export interface RecentEntry {
  id: string;
  type_id: string;
  occurred_at: string;
  ended_at: string | null;
  payload: Record<string, unknown>;
}

/**
 * Recent entries with this phone's waiting and in-flight operations applied, newest
 * first: an entry just logged is at the front, a timer just ended carries its end. The
 * rows' "40 min ago" and "Last sleep 45 min" lines read this, so a tap shows at once.
 */
export function mergeRecent<T extends RecentEntry>(recent: T[], subjectId: string, queue: QueuedOp[]): (T | RecentEntry)[] {
  const ends = new Map(queue.filter((x): x is QueuedEnd => x.op === "end" && !!x.entry_id).map((x) => [x.entry_id!, x.ended_at]));
  const endsByStart = new Map(queue.filter((x): x is QueuedEnd => x.op === "end" && !!x.start_client_id).map((x) => [x.start_client_id!, x.ended_at]));
  const kept = recent.map((e) => (ends.has(e.id) && !e.ended_at ? { ...e, ended_at: ends.get(e.id)! } : e));
  const serverIds = new Set(recent.map((e) => e.id));
  releaseSeen(queue, serverIds);
  const local: RecentEntry[] = queue
    .filter((x): x is QueuedEntry => (x.op ?? "log") === "log")
    .filter((x) => x.subject_id === subjectId && !onServer(x, serverIds))
    .map((x) => ({ id: QUEUED_ID_PREFIX + x.client_id, type_id: x.type_id, occurred_at: x.occurred_at, ended_at: x.ended_at ?? endsByStart.get(x.client_id) ?? null, payload: x.payload }));
  return [...local, ...kept].sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));
}
