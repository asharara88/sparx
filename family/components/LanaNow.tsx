"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { milkSource, shortLine } from "@/lib/milk-take";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { EntryRow, EntryType, OngoingEntry, Subject } from "@/lib/types";
import { useMe } from "@/lib/me-context";
import { can } from "@/lib/types";
import { fmtDuration, fmtTime, minutesBetween, ymdInZone } from "@/lib/time";
import { supabaseBrowser } from "@/lib/supabase/client";
import { endOrQueue, mergeOngoing, mergeRecent, newClientId, onQueueChange, QUEUED_ID_PREFIX, readQueueFor, releaseConfirmed, sendOrQueue, type QueuedOp, type RecentEntry } from "@/lib/offline";
import { EntrySheet } from "./EntrySheet";
import { Boobs } from "./Boobs";
import { Sheet as BaseSheet } from "./Sheet";
import { Icon, type IconName } from "@/components/Icon";
import { SavedTick } from "@/components/SavedTick";
import { WhenChips } from "@/components/WhenChips";
import { TimeBox } from "@/components/TimeBox";
import { NOW, type When, whenToIso, isEarlier, recallWhen } from "@/lib/when";
import { fromLocalInput, toLocalInput } from "@/lib/time";
import { bottleChoices, napLengths, overlappingSleep, runningTimers } from "@/lib/backlog";
import { cap, forChild, kids, namedChild, possessive, pronouns, queuedName, saveFor, savedFor } from "@/lib/names";
import { isNightAt } from "@/lib/night";
import { ageInDays } from "@/lib/stage";
import { homeRows, readDay } from "@/lib/day";
import { foodKey, foodMatches, foodOf } from "@/lib/food/log";
import type { MealRow } from "@/lib/food-day";
import type { Prefill } from "@/lib/food/plan";
import { queuePhoto } from "@/lib/photo-queue";
import { PhotoButton } from "./PhotoButton";

/**
 * What "This week's plan" is handed to draw its rows inside this log (`section="plan"`): the
 * tap that logs a planned meal, and what the screen does not show yet.
 */
export type PlanLog = {
  /** Log a planned meal (lib/food/plan.ts `prefill`): saved in one tap where `oneTap`, else the meal sheet opens filled in. */
  log: (meal: Prefill) => void;
  /** No tap may save now: a save is out, the screen is catching up with one, or this member may not add. */
  off: boolean;
  /** The meals this phone holds that the screen does not show yet (a tap in flight, or kept for when the signal is back). */
  held: MealRow[];
};

/**
 * Home's log (DESIGN.md, "Home"): one row per activity, Huckleberry-style. Each row says
 * when it last happened; the round button on the right is the one-tap action (start a
 * sleep, stop a feed or a sleep, open the amounts), and tapping the row opens its sheet
 * with a big button for now and the times for something that already happened. Timers
 * are open entries (no end time yet). Which rows, and in what order, is lib/day.ts
 * homeRows: a baby's four, or the four of a family that has saved "{Name}'s day".
 */
type State =
  | { kind: "asleep"; entry: OngoingEntry }
  | { kind: "feeding"; entry: OngoingEntry; side: string }
  | { kind: "night_awake"; entry: OngoingEntry }
  | { kind: "awake"; since: string | null };

export function LanaNow({
  subject,
  types,
  ongoing: serverOngoing,
  recent,
  timezone,
  clockIso,
  defaultMilk,
  lastFeedMethod,
  lastPumpAt = null,
  tell = null,
  section = null,
  planned,
  plan,
}: {
  subject: Subject;
  types: EntryType[];
  ongoing: OngoingEntry[];
  recent: EntryRow[];
  timezone: string;
  /** The server's clock when the page was made: the first paint counts from it, this phone's clock after. */
  clockIso: string;
  /** The milk a bottle starts on (lib/milk-take defaultMilk, X10); null picks none, and the bottle is saved with no milk. */
  defaultMilk: string | null;
  /** How the last feed went ("Bottle", "Breast"), however long ago: the Feed sheet opens on it. */
  lastFeedMethod: string | null;
  /** When the last pump was logged, however long ago: the Pump row fades two weeks after it. */
  lastPumpAt?: string | null;
  /** Home's "Tell me" bar, at the bottom of the log card. */
  tell?: React.ReactNode;
  /** On a section (24 November), in place of Home's rows. "feed", "sleep" and "meal" are a bar
   *  held above the tab bar (`.bottom-action`, 6 December, "Log at the thumb"): "feed" the two
   *  buttons, or the running feed and Done; "sleep" Asleep now (Woke up now) and Earlier, which
   *  opens the Sleep sheet without its big button; "meal" (30 November, the Meals screen) Log a
   *  meal, or Log it and Something else. "plan" (2 December, "This week's plan"): the screen's
   *  own rows (`plan`). The sheet, the taps, Undo and Recent are Home's own, so logging there
   *  works as it does on Home and nobody leaves the section to log. */
  section?: "feed" | "sleep" | "meal" | "plan" | null;
  /** On Meals (`section="meal"`), the planned meal that waits (lib/food/plan.ts `prefill`): **Log it**
   *  stands in place of **Log a meal**, and **Something else** beside it when `other`. Log it saves
   *  the meal in one tap where `oneTap`; else it opens the meal sheet with these filled in, and the
   *  person saves what they see. The words over the buttons ("Planned today", the food) are the page's. */
  planned?: Prefill & { other: boolean };
  /** On "This week's plan" (`section="plan"`): the week's rows, drawn by the screen inside this log,
   *  under its "saved" line. Today's waiting row carries the round ＋ of a log row, and its tap is
   *  `log`: the same one tap or filled-in sheet as Log it, with the same Undo and no-signal queue.
   *  The meal sheet it opens is Home's own (no chips: this screen holds today's meals, not the week's). */
  plan?: (log: PlanLog) => React.ReactNode;
}) {
  const me = useMe();
  const router = useRouter();
  // Requests out right now. The sheets' Save waits for them; the rows never do (rule 9).
  const [inFlight, setInFlight] = useState(0);
  const busy = inFlight > 0;
  const [msg, setMsg] = useState<string | null>(null);
  // The save that just worked, by its number: the tick beside its words plays once for each (SavedTick). Null beside an error.
  const [tick, setTick] = useState<number | null>(null);
  // Undo for the last tap (Mido, 7 November: a bottle logged twice): what that tap logged,
  // for half a minute, once the server has it. A tap kept on the phone (no signal) has no
  // undo: it could be sent while Undo is pressed, so it is fixed from the Recent list once
  // it lands. A tap that also ended something (a side switch) has none either.
  const [undo, setUndo] = useState<{ ids: string[]; until: number } | null>(null);
  // Two or more children (DESIGN.md, "More than one child"): the child this row set logs for, by
  // the id the page drew it with, names every sheet and save; "It was …" moves a slip to another.
  const kidName = namedChild(me, subject.id);
  const others = kidName ? kids(me).filter((k) => k.id !== subject.id) : [];
  const T = (title: string) => forChild(title, kidName);
  const [slip, setSlip] = useState<{ ids: string[]; until: number } | null>(null);
  const [slipOpen, setSlipOpen] = useState(false);
  const logged = useRef<(string | null)[]>([]);
  const ended = useRef(false);
  // A tap that also moved milk in or out of the stash cannot be undone by deleting its
  // entry; and two taps in flight together would share these notes, so neither gets Undo.
  const stash = useRef(false);
  const flight = useRef(0);
  const runSeq = useRef(0);
  // An entry opened from a sheet's Recent list, edited or deleted in place.
  const [editing, setEditing] = useState<EntryRow | null>(null);
  // A sleep from earlier: when she woke, typed ("Woke up at 21:30"), as well as the length chips.
  const [wokeTyped, setWokeTyped] = useState<{ start: string; at: string } | null>(null);
  const [milk, setMilk] = useState<string | null>(defaultMilk);
  // "When": now by default; a clock time when the tap comes late. Every tap in a sheet honours it.
  const [when, setWhen] = useState<When>(NOW);
  // A photo chosen in the open sheet: it goes with the next entry logged there, in the
  // background (lib/photo-queue.ts), and is dropped when the sheet closes without a save.
  const [photo, setPhoto] = useState<File | null>(null);
  const photoRef = useRef<File | null>(null);
  photoRef.current = photo;
  // The sheet a tile opened (feed, diaper, pump, or a sleep from earlier); closes when the tap saves.
  const [sheet, setSheet] = useState<"feed" | "diaper" | "pump" | "sleep" | "meal" | null>(null);
  // The sheet a refused tap was made in: the sheet covers the notice above the buttons (on Feeds,
  // Sleep and Meals, the bar), so the refusal says why inside it, under what was tapped.
  const [refusedIn, setRefusedIn] = useState<typeof sheet>(null);
  // The sheet open right now, for a refusal that arrives after a sheet was opened or closed while its
  // tap was out (the rows and Earlier never wait): it is said in whatever covers the notice then.
  const openNow = useRef<typeof sheet>(null);
  useEffect(() => {
    openNow.current = sheet;
  }, [sheet]);
  // The Meal sheet: what was eaten, how much, and whether it was new or held an allergen.
  const [meal, setMeal] = useState<MealValue>({ food: "", amount: null, went: null, isNew: false, allergen: "None", reaction: "None", tummy: "None" });
  // The time last used for an entry from earlier: the next sheet opened within a minute
  // starts on it (a bottle and a nappy from the same moment). One-tap tiles never use it.
  const lastEarlier = useRef<{ when: When; at: number } | null>(null);
  // A sleep from earlier that lands on one already logged, waiting for "Log anyway".
  const [clash, setClash] = useState<{ entry: EntryRow | RecentEntry; lastedMin: number | null } | null>(null);
  // The rows' "40 min ago": the server's time on the first paint (so the server-rendered
  // screen and the first client render agree), this phone's from then on.
  const [clock, setClock] = useState(() => Date.parse(clockIso));
  useEffect(() => {
    setClock(Date.now());
    const t = setInterval(() => setClock(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  // A tap shows at once (the operation in flight, lib/offline.ts) and the page refreshes
  // behind it; once the refresh has landed, the in-flight copy leaves.
  const [refreshing, startRefresh] = useTransition();
  useEffect(() => {
    if (!refreshing) releaseConfirmed();
  }, [refreshing]);
  // Timers waiting on this phone count as running too (read after mount, so the
  // server-rendered screen and the first client render agree).
  const [queue, setQueue] = useState<QueuedOp[]>([]);
  useEffect(() => {
    const sb = supabaseBrowser();
    const load = () => void readQueueFor(sb).then(setQueue);
    load();
    return onQueueChange(load);
  }, []);
  // A timer past its limit (a feed an hour, a sleep a day) is not running, whatever the server last said.
  const ongoing = runningTimers(mergeOngoing(serverOngoing, subject.id, queue, me.member.display_name, types), Date.now());
  // What the rows say happened last, with this phone's taps counted before the server answers.
  const seen = mergeRecent(recent, subject.id, queue);
  const queuedRef = useRef(false);
  // A line a tap adds after its label ("In the fridge."), said before the offline note.
  const afterRef = useRef<string | null>(null);

  const canAdd = can(me, "lana", "add");
  const canEdit = can(me, "lana", "edit");
  const canDelete = can(me, "lana", "delete");
  const canPhoto = canAdd && can(me, "photos", "add") && !me.preview;
  const flags = me.member as unknown as Record<string, boolean>;
  const feedType = types.find((t) => t.key === "feed");
  const sleepType = types.find((t) => t.key === "sleep");
  const wakeType = types.find((t) => t.key === "wake");
  const diaperType = types.find((t) => t.key === "diaper");
  const pumpType = types.find((t) => t.key === "pump");
  const mealType = types.find((t) => t.key === "meal");
  const pottyType = types.find((t) => t.key === "potty");
  const breastfeeds = !!feedType?.settings?.timer_flag && !!flags[feedType.settings.timer_flag!];
  // "She", "he" or "they", as the child's card says (X3).
  const p = pronouns(typeof subject.profile?.sex === "string" ? subject.profile.sex : null);
  // The last bottle's amount is the usual one: marked on the sheet, and always a chip.
  const bottle = bottleChoices((feedType?.fields.find((f) => f.key === "amount_ml")?.quick ?? [60, 90, 120, 150]) as number[], Number(seen.find((e) => e.type_id === feedType?.id && e.payload.method === "Bottle")?.payload.amount_ml) || null);
  const milkOptions = (feedType?.fields.find((f) => f.key === "milk")?.options ?? []) as string[];
  const now = new Date();
  const whenIso = whenToIso(when, now.getTime(), (l) => fromLocalInput(l, timezone));
  const nowIso = whenIso;

  // ---- what is the child doing right now?
  const openSleep = ongoing.find((e) => e.type_id === sleepType?.id);
  const openFeed = ongoing.find((e) => e.type_id === feedType?.id);
  const openWake = ongoing.find((e) => e.type_id === wakeType?.id);
  const lastSleep = seen.find((e) => e.type_id === sleepType?.id && e.ended_at);
  const breastFeeds = seen.filter((e) => e.type_id === feedType?.id && e.payload.method === "Breast");
  const lastSide = (breastFeeds[0]?.payload.side as "Left" | "Right" | undefined) ?? null;
  const suggestedSide: "Left" | "Right" | null = lastSide === "Left" ? "Right" : lastSide === "Right" ? "Left" : null;
  const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(now);
  const sideCounts = { Left: 0, Right: 0 };
  for (const f of breastFeeds) {
    if (new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date(f.occurred_at)) !== todayKey) continue;
    if (f.payload.side === "Left") sideCounts.Left += 1;
    if (f.payload.side === "Right") sideCounts.Right += 1;
  }
  const state: State = openFeed
    ? { kind: "feeding", entry: openFeed, side: String(openFeed.payload.side ?? "") }
    : openSleep
      ? { kind: "asleep", entry: openSleep }
      : openWake
        ? { kind: "night_awake", entry: openWake }
        : { kind: "awake", since: lastSleep?.ended_at ?? null };
  // The Sleep row's own state: a feed can run while she sleeps (or during a night wake), and
  // the row must still end the sleep, so it does not go through the combined state above.
  const sleepEntry = openSleep ?? null;
  const nightWake = openSleep ? null : (openWake ?? null);

  const isNight = isNightAt(now, timezone, subject.settings);

  // ---- actions
  async function rpc(name: string, args: Record<string, unknown>) {
    if (name.startsWith("milk_")) stash.current = true;
    const { data, error } = await supabaseBrowser().rpc(name, args);
    const res = data as { ok: boolean; message?: string; id?: string } | null;
    if (error || !res?.ok) throw new Error(res?.message ?? error?.message ?? "Could not save.");
    return res;
  }
  // Starts and ends go through the offline queue: with no signal the tap is kept on the
  // phone and sent later, and the screen shows the timer as running meanwhile.
  async function start(type: EntryType | undefined, payload: Record<string, unknown> = {}, endedAt: string | null = null) {
    if (!type) throw new Error("That kind of entry is switched off.");
    const clientId = newClientId();
    const r = await sendOrQueue(supabaseBrowser(), {
      client_id: clientId,
      subject_id: subject.id,
      type_id: type.id,
      occurred_at: nowIso,
      ended_at: endedAt,
      payload,
      note: null,
      ...queuedName(kidName),
    });
    if (r.status === "error") throw new Error(r.message);
    if (r.status === "queued") queuedRef.current = true;
    logged.current.push(r.status === "saved" ? r.id : null);
    sendPhoto(r.status === "saved" ? r.id : null, clientId);
    return r;
  }
  /** The sheet's photo goes with the first entry the sheet logs or ends; the save never waits for the upload. */
  function sendPhoto(entryId: string | null, clientId: string | null) {
    const shot = photoRef.current;
    if (!shot) return;
    photoRef.current = null;
    setPhoto(null);
    void queuePhoto(supabaseBrowser(), { file: shot, entryId, clientId }).catch((e: unknown) => {
      afterRef.current = e instanceof Error ? e.message : "The photo could not be added.";
      setMsg((m) => (m ? `${m} ${afterRef.current}` : afterRef.current));
    });
  }
  async function end(entry: OngoingEntry) {
    if (Date.parse(whenIso) < Date.parse(entry.occurred_at)) {
      throw new Error(`That is before it started at ${fmtTime(entry.occurred_at, timezone)}. Pick a later time.`);
    }
    ended.current = true;
    const r = await endOrQueue(supabaseBrowser(), entry.id, whenIso);
    if (r.status === "error") throw new Error(r.message);
    if (r.status === "queued") queuedRef.current = true;
    // A photo chosen in the running feed's sheet belongs to that feed. A feed started
    // offline still has a queued id: the photo then follows its start's client id.
    if (entry.id.startsWith(QUEUED_ID_PREFIX)) sendPhoto(null, entry.id.slice(QUEUED_ID_PREFIX.length));
    else sendPhoto(entry.id, null);
    return r;
  }
  async function run(label: string, fn: () => Promise<unknown>, sayTime = true, undoable = true) {
    setInFlight((n) => n + 1);
    setMsg(null);
    setTick(null);
    setUndo(null);
    setRefusedIn(null);
    setSlip(null);
    setSlipOpen(false);
    queuedRef.current = false;
    afterRef.current = null;
    // Alone: no other tap in flight when this one started or while it ran.
    const alone = flight.current === 0;
    flight.current += 1;
    const seq = ++runSeq.current;
    logged.current = [];
    ended.current = false;
    stash.current = false;
    try {
      await fn();
      if (undoable && alone && runSeq.current === seq && !ended.current && !stash.current && logged.current.length && logged.current.every((id) => id) && canDelete)
        setUndo({ ids: logged.current as string[], until: Date.now() + 30_000 });
      if (kidName && others.length && undoable && alone && runSeq.current === seq && !ended.current && !stash.current && logged.current.length && logged.current.every((id) => id))
        setSlip({ ids: logged.current as string[], until: Date.now() + 30_000 });
      const base = isEarlier(when) && sayTime ? `${label.replace(/\.$/, "")}, as of ${fmtTime(whenIso, timezone)}.` : label;
      const said = savedFor(afterRef.current ? `${base} ${afterRef.current}` : base, kidName);
      setMsg(queuedRef.current ? `${said} Saved on this phone; it will send when back online.` : said);
      setTick(seq);
      if (isEarlier(when)) lastEarlier.current = { when: { kind: "at", local: toLocalInput(whenIso, timezone) }, at: Date.now() };
      setWhen(NOW);
      setSheet(null);
      setClash(null);
      startRefresh(() => router.refresh());
    } catch (e) {
      // Two taps can overlap (the rows stay live while one saves): the one that worked may have set
      // the tick after this one cleared it, and a refusal must never stand beside a tick.
      setTick(null);
      setMsg(e instanceof Error ? e.message : "Could not save.");
      setRefusedIn(openNow.current);
      // One alert at a time: a refused "Log anyway" takes the overlap card with it, and the times come back.
      setClash(null);
    } finally {
      flight.current -= 1;
      setInFlight((n) => n - 1);
    }
  }

  // Undo: delete what the last tap logged (all of it reached the server, or Undo is not shown).
  const undoLast = (u: NonNullable<typeof undo>) =>
    run("Undone.", async () => {
      for (const id of u.ids) await rpc("care_entry_delete", { p_id: id });
    }, false, false);
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), Math.max(0, undo.until - Date.now()));
    return () => clearTimeout(t);
  }, [undo]);
  // "It was Adam": what the last tap logged moves to the other child (care_entry_move, audited).
  // The message holds no switch: the screen stays on the child it shows.
  const moveSlip = (s: NonNullable<typeof slip>, to: { id: string; name: string }) =>
    run(`Moved to ${to.name}.`, async () => {
      for (const id of s.ids) await rpc("care_entry_move", { p_entry_id: id, p_subject_id: to.id });
    }, false, false);
  useEffect(() => {
    if (!slip) return;
    const t = setTimeout(() => setSlip(null), Math.max(0, slip.until - Date.now()));
    return () => clearTimeout(t);
  }, [slip]);

  const realNowIso = new Date(clock).toISOString();

  const elapsed = (iso: string) => fmtDuration(Math.max(0, minutesBetween(iso, realNowIso)));
  // Each tile says when it last happened ("1 h 50 min ago"); a day or more is the tile's
  // plain hint instead, and a log gap of 12 hours never reads as "awake 20 h".
  const ago = (typeId: string | undefined, fallback: string) => {
    const last = typeId ? seen.find((e) => e.type_id === typeId) : undefined;
    if (!last) return fallback;
    const m = minutesBetween(last.ended_at ?? last.occurred_at, realNowIso);
    // From six hours on, whole hours: "15 h ago" leaves room for the detail after it at 320 px.
    return m >= 0 && m < 24 * 60 ? `${m >= 360 ? `${Math.round(m / 60)} h` : fmtDuration(m)} ago` : fallback;
  };
  // Which half of the Feed sheet shows: the way the last feed went, bottle or breast.
  const [feedTab, setFeedTab] = useState<"breast" | "bottle">(() => (breastfeeds && lastFeedMethod !== "Bottle" ? "breast" : "bottle"));

  // A sheet opens on now, or on the time from earlier used under a minute ago.
  const openSheet = (k: NonNullable<typeof sheet>) => {
    setWhen(recallWhen(lastEarlier.current, Date.now()));
    setClash(null);
    setWhenBad(false);
    setRefusedIn(null);
    setPhoto(null);
    setSheet(k);
  };
  // Closing a sheet without saving drops a "when" picked inside it, so the next one-tap
  // tile (Asleep) is never quietly backdated.
  const closeSheet = () => {
    setPhoto(null);
    setWhen(NOW);
    setSheet(null);
    setClash(null);
    setWokeTyped(null);
    setWhenBad(false);
    // A refusal said in the sheet goes with it; one from a tap outside stays where it was said.
    if (sheet && refusedIn === sheet) setMsg(null);
    setRefusedIn(null);
  };
  // A time typed in When that is incomplete or refused holds every button that would save.
  const [whenBad, setWhenBad] = useState(false);
  const off = busy || !canAdd || whenBad;
  const startSleep = () =>
    run("Sleep started.", async () => {
      if (nightWake) await end(nightWake);
      await start(sleepType, {});
    });
  // A night wake or the morning by the time she woke (a wake from earlier can fall either side).
  const wake = (entry: OngoingEntry) => {
    const nightWake = isNightAt(new Date(whenIso), timezone, subject.settings);
    return run(nightWake ? "Night wake-up started." : `Good morning, ${subject.name}.`, async () => {
      await end(entry);
      if (nightWake && wakeType) await start(wakeType, {});
    });
  };
  // A sleep from earlier: from the picked time, either still going or for `lastedMin`.
  // One already logged in that span is shown first, with the way to change it.
  const logSleep = (lastedMin: number | null, anyway = false) => {
    const from = Date.parse(whenIso);
    const to = lastedMin == null ? now.getTime() : from + lastedMin * 60_000;
    // Checked against what this phone has seen, taps still on their way to the server included.
    const other = anyway ? null : overlappingSleep(seen, from, to, now.getTime(), sleepType?.id);
    if (other) {
      // A fresh overlap card replaces a refusal standing in the sheet: one alert at a time.
      if (refusedIn) {
        setMsg(null);
        setRefusedIn(null);
      }
      return setClash({ entry: other, lastedMin });
    }
    const endIso = lastedMin == null ? null : new Date(to).toISOString();
    return run(
      endIso ? `Sleep ${fmtTime(whenIso, timezone)} to ${fmtTime(endIso, timezone)} saved.` : `Asleep since ${fmtTime(whenIso, timezone)}.`,
      async () => {
        // Back to sleep after a night wake ends the wake; a nap that ended before the wake
        // began leaves it alone. Still asleep since before the wake makes no sense.
        if (nightWake) {
          const wokeAt = Date.parse(nightWake.occurred_at);
          if (from >= wokeAt) await end(nightWake);
          else if (endIso == null || to > wokeAt) throw new Error(`${cap(p.they)} ${p.was} awake from ${fmtTime(nightWake.occurred_at, timezone)}. Pick a time after that.`);
        }
        await start(sleepType, {}, endIso);
      },
      false,
    );
  };
  const finishFeed = (entry: OngoingEntry) => run("Feed saved.", () => end(entry));
  const switchSide = (entry: OngoingEntry, side: "Left" | "Right") =>
    run(`Switched to ${side.toLowerCase()} boob.`, async () => {
      await end(entry);
      await start(feedType, { method: "Breast", side });
    });

  // What each row says: when it last happened and one detail, or what is running now.
  const lastOf = (typeId: string | undefined) => (typeId ? seen.find((e) => e.type_id === typeId) : undefined);
  const lastFeed = lastOf(feedType?.id);
  const feedSub =
    state.kind === "feeding"
      ? // The card above has the running time (Home A, 6 December): the row keeps the word and the side.
        `Feeding${state.side ? `, ${state.side.toLowerCase()}` : ""}`
      : lastFeed && ago(feedType?.id, "") !== ""
        ? `${ago(feedType?.id, "")} · ${lastFeed.payload.method === "Bottle" ? (lastFeed.payload.amount_ml ? `${lastFeed.payload.amount_ml} ml` : "bottle") : lastFeed.payload.side ? String(lastFeed.payload.side).toLowerCase() : "breast"}`
        : breastfeeds ? "Breast or bottle" : "Bottle";
  const napLen = lastSleep?.ended_at ? Math.round((Date.parse(lastSleep.ended_at) - Date.parse(lastSleep.occurred_at)) / 60_000) : 0;
  // The Sleep row is the one timer on Home, so its line says what the button does (24 November:
  // the same round button started sleep at once and opened a sheet for a feed). The card above
  // already says "Asleep 26 min, since 14:04". Someone who cannot log reads what happened instead.
  const sleepSub =
    sleepEntry ? (canAdd ? "Awake? Tap to stop" : `since ${fmtTime(sleepEntry.occurred_at, timezone)}`)
    : nightWake ? `Awake since ${fmtTime(nightWake.occurred_at, timezone)}`
    : canAdd ? "Asleep? Tap to start"
    : lastSleep?.ended_at && minutesBetween(lastSleep.ended_at, realNowIso) <= 12 * 60 && napLen > 0 ? `Last sleep ${fmtDuration(napLen)}`
    : "None yet today";
  const lastNappy = lastOf(diaperType?.id);
  const nappySub = lastNappy && ago(diaperType?.id, "") !== "" ? `${ago(diaperType?.id, "")}${lastNappy.payload.kind ? ` · ${String(lastNappy.payload.kind).toLowerCase()}` : ""}` : "Wet or dirty";
  // The rows (lib/day.ts homeRows). With no saved day: Feed, Sleep, Diaper and a fourth that
  // grows with the child (DESIGN.md, "Home"): Meal once she eats (lib/stage), before that Pump
  // for the parent who pumps while pumping goes on, else Medicine. With one, the family's own
  // four. Asked on this phone's clock, so a screen left open follows the day as it always did.
  const age = ageInDays(subject.birth_date, clock, timezone);
  const rows = homeRows(readDay(subject.settings, age, subject.birth_date), age, { now: clock, has: { meal: !!mealType, pump: !!pumpType, potty: !!pottyType, note: types.some((t) => t.key === "note") }, breastfeeds, lastPumpAt });
  // Where milk is a drink with meals, the Feed row and its sheet go by the name "Milk".
  const feedName = rows.includes("milk") ? "Milk" : "Feed";
  const lastMeal = lastOf(mealType?.id);
  const mealSub = lastMeal && ago(mealType?.id, "") !== "" ? `${ago(mealType?.id, "")}${lastMeal.payload.food ? ` · ${String(lastMeal.payload.food).toLowerCase()}` : ""}` : "What was eaten";
  // Meals only (`section="meal"`, where the screen holds the week): the foods logged this week as
  // chips in the meal sheet, newest first, each with the allergen last logged with it. Home's Meal
  // sheet is the same form and has none: it holds entries only since yesterday noon.
  const foodChips: FoodChip[] = [];
  for (const e of section === "meal" ? seen : []) {
    const food = e.type_id === mealType?.id ? foodOf(e) : "";
    if (food && foodChips.length < 6 && !foodChips.some((c) => foodKey(c.food) === foodKey(food))) foodChips.push({ food, allergen: String(e.payload.allergen ?? "None") });
  }
  // The meal sheet, opened filled in. An allergen its menu cannot show is not filled in: nothing is saved unseen.
  const openMeal = (v: { food: string; isNew: boolean; allergen: string }) => {
    setMeal({ food: v.food, amount: null, isNew: v.isNew, allergen: mealType?.fields.find((f) => f.key === "allergen")?.options?.includes(v.allergen) ? v.allergen : "None", reaction: "None", went: null, tummy: "None" });
    openSheet("meal");
  };
  // Log it (`planned`): one tap writes the food as planned, the allergen as it was last logged with
  // it, not a first time, no reaction and no amount (a tap on the new row adds how much). The meal
  // word goes with it only where the home's Meal entry asks which meal. Anything else opens the sheet.
  const logPlanned = (meal: Prefill) =>
    meal.oneTap
      ? run(`${meal.food} saved.`, () => start(mealType, { food: meal.food, new_food: "No", allergen: meal.allergen, reaction: "None", ...(meal.which && mealType?.fields.some((f) => f.key === "which") ? { which: meal.which } : {}) }, nowIso))
      : openMeal(meal);
  // A meal of the planned food that this phone holds and the screen does not show yet (the tap in
  // flight, or kept for when the signal is back): Log it waits, so a second tap is not a second meal.
  const heldMeals = seen.filter((e) => e.id.startsWith(QUEUED_ID_PREFIX) && e.type_id === mealType?.id);
  const plannedHeld = !!planned && heldMeals.some((e) => foodKey(foodOf(e)) === foodKey(planned.food));
  const lastPump = lastOf(pumpType?.id);
  const pumpSub = lastPump && ago(pumpType?.id, "") !== "" ? `${ago(pumpType?.id, "")}${lastPump.payload.amount_ml ? ` · ${lastPump.payload.amount_ml} ml` : ""}` : "To the fridge";
  // A sheet's Recent list: the last few of its kind the server has (one still on this phone
  // cannot be edited yet), newest first. Tapping one opens it to change or delete.
  const recentOf = (typeId: string | undefined): EntryRow[] =>
    !typeId || !(canEdit || canDelete) ? [] : (seen.filter((e) => e.type_id === typeId && !e.id.startsWith(QUEUED_ID_PREFIX) && "note" in e) as EntryRow[]).slice(0, 4);
  const feedWords = (e: EntryRow) =>
    e.payload.method === "Bottle" ? `Bottle${e.payload.amount_ml ? ` ${e.payload.amount_ml} ml` : ""}` : `Breast${e.payload.side ? `, ${String(e.payload.side).toLowerCase()}` : ""}${e.ended_at ? ` · ${fmtDuration(minutesBetween(e.occurred_at, e.ended_at))}` : " · running"}`;
  const sleepWords = (e: EntryRow) => (e.ended_at ? `to ${fmtTime(e.ended_at, timezone)} · ${fmtDuration(minutesBetween(e.occurred_at, e.ended_at))}` : "still asleep");
  const feedEntry = state.kind === "feeding" ? state.entry : null;
  const feedSide = state.kind === "feeding" && (state.side === "Left" || state.side === "Right") ? state.side : null;

  // The Sleep timer's whole body: the big now button, then "or it already happened" with the
  // clock times. Home draws it in the Sleep sheet. The Sleep section holds Now in the bar above
  // the tab bar (6 December), so its "Earlier" opens the same sheet without the big button
  // (`big` false): "Up for the day" at night, then the times.
  const upForDay = !!sleepEntry && isNight && !isEarlier(when);
  const sleepBody = (onScreen: boolean, big = true) => (
    <>
      {!big && upForDay && sleepEntry && (
        <button type="button" className="btn" disabled={off} onClick={() => run("Up for the day.", () => end(sleepEntry))}>
          <Icon name="sun" size={18} /> Up for the day
        </button>
      )}
      {/* Now: one big button. Earlier: the time she fell asleep (or woke), then when she woke. */}
      {big && !isEarlier(when) && (
        <div className="flex flex-col items-center gap-2 py-1">
          <button type="button" className="big-timer tint-sleep" disabled={off} onClick={() => (sleepEntry ? wake(sleepEntry) : startSleep())}>
            <Icon name={sleepEntry ? "sun" : "zzz"} size={30} />
            <span>{sleepEntry ? "Woke up now" : nightWake ? "Back to sleep" : "Asleep now"}</span>
            {sleepEntry && <span className="big-timer-sub">asleep {elapsed(sleepEntry.occurred_at)}</span>}
          </button>
          {sleepEntry && isNight && (
            <button type="button" className="btn" disabled={off} onClick={() => run("Up for the day.", () => end(sleepEntry))}>
              <Icon name="sun" size={18} /> Up for the day
            </button>
          )}
        </div>
      )}
      <p className="divider-label">{isEarlier(when) || !(big || upForDay) ? "It already happened" : "or it already happened"}</p>
      <WhenChips label={sleepEntry ? "Woke up" : "Fell asleep"} value={when} onChange={(w) => { setWhen(w); setClash(null); }} onValid={(ok) => setWhenBad(!ok)} timezone={timezone} disabled={busy} defaultOpen nowChip="whenEarlier" short={onScreen} />
      {isEarlier(when) &&
        (sleepEntry ? (
          <button type="button" className="btn btn-primary btn-lg" disabled={off} onClick={() => wake(sleepEntry)}>
            Woke up at {fmtTime(whenIso, timezone)}
          </button>
        ) : clash ? (
          <div className="notice notice-warn flex flex-col gap-2" role="alert">
            <p className="font-semibold">
              On top of a sleep from {fmtTime(clash.entry.occurred_at, timezone)}
              {clash.entry.ended_at ? ` to ${fmtTime(clash.entry.ended_at, timezone)}` : ", still going"}.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Link prefetch={false} href={clash.entry.id.startsWith(QUEUED_ID_PREFIX) ? "/baby?tab=today" : `/baby/entry/${clash.entry.id}`} className="btn">
                Change it
              </Link>
              <button type="button" className="btn" disabled={busy} onClick={() => logSleep(clash.lastedMin, true)}>
                Log anyway
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="font-semibold">Woke up</p>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Woke up">
              <button type="button" className="chip col-span-3 min-h-[52px]" disabled={off} onClick={() => logSleep(null)}>
                Still asleep
              </button>
              {napLengths(Date.parse(whenIso), now.getTime()).map((m) => {
                const at = fmtTime(new Date(Date.parse(whenIso) + m * 60_000).toISOString(), timezone);
                return (
                  <button key={m} type="button" className="chip min-h-[56px] flex-col gap-0 leading-tight" disabled={off} onClick={() => logSleep(m)} aria-label={`Woke at ${at}, ${fmtDuration(m)}`}>
                    <span className="font-semibold tabular-nums">{at}</span>
                    <span className="text-sm opacity-80">{fmtDuration(m)}</span>
                  </button>
                );
              })}
            </div>
            <TimeBox key={whenIso} label="or woke at" value={null} timezone={timezone} min={toLocalInput(whenIso, timezone)} minWord={`${p.they} fell asleep`} yesterday={false} day={null} disabled={off} onChange={(at) => setWokeTyped(at ? { start: whenIso, at } : null)} />
            {/* Only against the start it was typed for, and only after it: a changed start empties it. */}
            {wokeTyped && wokeTyped.start === whenIso && wokeTyped.at > toLocalInput(whenIso, timezone) && (
              <button type="button" className="btn btn-primary btn-lg" disabled={off} onClick={() => logSleep(Math.round((Date.parse(fromLocalInput(wokeTyped.at, timezone)) - Date.parse(whenIso)) / 60_000))}>
                Slept {fmtTime(whenIso, timezone)} to {wokeTyped.at.slice(11, 16)}
              </button>
            )}
          </>
        ))}
    </>
  );

  // Feeds, Sleep and Meals hold their logging in a bar above the tab bar (6 December, "Log at the
  // thumb"): the screen reads the day from the top, and the action sits where the thumb is.
  // "Saved" and Undo show just above the buttons. The sheets open over the screen as on Home.
  const held = section === "feed" || section === "sleep" || section === "meal";
  // A refusal from a tap in the open sheet, said there and not under it.
  const refusal = sheet && refusedIn === sheet ? msg : null;
  // A running feed the day's list does not show (begun before midnight, or still on this phone)
  // says when it began on the bar; otherwise the list's row says it, and the bar the running time.
  const feedListed = !!feedEntry && !feedEntry.id.startsWith(QUEUED_ID_PREFIX) && ymdInZone(new Date(feedEntry.occurred_at), timezone) === ymdInZone(now, timezone);
  return (
    <section className={held ? "bottom-action flex flex-col gap-2" : "flex flex-col gap-3"} aria-live="polite">
      {msg && !refusal && (
        // A refusal is amber, as in a sheet: green is only for a save (rule 7). run() sets the tick on every save.
        <div role={tick == null ? "alert" : "status"} className={`notice ${tick == null ? "notice-warn" : "notice-ok"} flex items-center gap-3 text-sm`}>
          {tick != null && <SavedTick key={tick} />}
          <span className="flex-1">{msg}</span>
          {undo && (
            <button type="button" className="btn" disabled={busy} onClick={() => undoLast(undo)}>
              Undo
            </button>
          )}
          {slip && others.length === 1 && (
            <button type="button" className="btn" disabled={busy} onClick={() => moveSlip(slip, others[0])}>
              It was {others[0].name}
            </button>
          )}
          {slip && others.length > 1 && (
            <button type="button" className="btn" disabled={busy} aria-expanded={slipOpen} onClick={() => setSlipOpen((o) => !o)}>
              It was…
            </button>
          )}
        </div>
      )}
      {slip && slipOpen && others.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Whose was it?">
          {others.map((k) => (
            <button key={k.id} type="button" className="chip" disabled={busy} onClick={() => moveSlip(slip, k)}>
              {k.name}
            </button>
          ))}
        </div>
      )}

      {/* One row per activity (DESIGN.md, "Log row"; the agreed mockup): the row opens its
          sheet, the round button is the one tap. A solid button acts at once (▶ starts the
          sleep timer, the dark ■ stops a timer); a soft ＋ opens the row's sheet. Full-width
          rows, so the line under each name fits instead of being cut to "2 h 41 min ago · 13…". */}
      {section === "feed" && feedEntry && (
        // While a feed runs: the side and the running time (or since when, when the list does not
        // show it), which opens the sheet to switch sides, and Done ("Done feeding" broke in two at
        // 320 px in large text). Side by side where both fit on one line, one over the other where
        // they do not ("Right · since 23:50" at 320 px in large text), as Meals' pair: never a label
        // under its neighbour.
        <div className="flex flex-wrap gap-2" role="group" aria-label="Feeding now">
          <button type="button" className="btn btn-lg tint-feed flex-[2_1_auto] whitespace-nowrap" onClick={() => openSheet("feed")} disabled={!canAdd} aria-label={`${feedSub} · ${feedListed ? elapsed(feedEntry.occurred_at) : `since ${fmtTime(feedEntry.occurred_at, timezone)}`}. Open the feed sheet`}>
            {/* The button's own gap spaces the dot: its margin would double it. */}
            <span className="live-dot" style={{ marginInlineEnd: 0 }} aria-hidden="true" />
            <span className="tabular-nums">
              {feedSide ?? "Feeding"} · {feedListed ? elapsed(feedEntry.occurred_at) : `since ${fmtTime(feedEntry.occurred_at, timezone)}`}
            </span>
          </button>
          <button type="button" className="btn btn-lg btn-stop flex-[1_1_auto] whitespace-nowrap" onClick={() => finishFeed(feedEntry)} disabled={!canAdd}>
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" />
            </svg>
            Done
          </button>
        </div>
      )}
      {section === "sleep" && (
        // Now in one tap, as Home's Sleep row; Earlier opens Home's Sleep sheet without its big
        // button (a sleep from earlier, "Up for the day" at night). The card above runs the clock.
        // Side by side where both fit, one over the other where they do not ("Woke up now" at
        // 320 px in large text), as Meals' pair: the screen never scrolls sideways.
        <div className="flex flex-wrap gap-2" role="group" aria-label="Log a sleep">
          {sleepEntry ? (
            <button type="button" className="btn btn-lg btn-stop flex-[2_1_auto] whitespace-nowrap" disabled={busy || !canAdd} onClick={() => wake(sleepEntry)}>
              <Icon name="sun" size={20} /> Woke up now
            </button>
          ) : (
            <button type="button" className="btn btn-lg tint-sleep flex-[2_1_auto] whitespace-nowrap" disabled={busy || !canAdd} onClick={() => startSleep()}>
              <Icon name="zzz" size={20} /> {nightWake ? "Back to sleep" : "Asleep now"}
            </button>
          )}
          <button type="button" className="btn btn-lg flex-[1_1_auto] whitespace-nowrap" disabled={!canAdd} onClick={() => openSheet("sleep")}>
            Earlier
          </button>
        </div>
      )}
      {section === "meal" && mealType && !planned && (
        <button type="button" className="btn btn-primary btn-lg" disabled={!canAdd} onClick={() => openSheet("meal")}>
          Log a meal
        </button>
      )}
      {section === "meal" && mealType && planned && (
        // Side by side where both fit on one line; one over the other where they do not (320 px in large text), never a label in two.
        <div className="flex flex-wrap gap-2" role="group" aria-label="Log the planned meal">
          {/* While the save is out, and until the screen has caught up with it, a second tap must not be a second meal. */}
          <button type="button" className="btn btn-primary btn-lg flex-1 whitespace-nowrap" disabled={off || refreshing || plannedHeld} onClick={() => logPlanned(planned)}>
            Log it
          </button>
          {planned.other && (
            <button type="button" className="btn btn-lg flex-1 whitespace-nowrap" disabled={!canAdd} onClick={() => openMeal({ food: "", isNew: false, allergen: "None" })}>
              Something else
            </button>
          )}
        </div>
      )}
      {section === "plan" && mealType && plan?.({ log: logPlanned, off: off || refreshing, held: heldMeals })}
      {section === "feed" && !feedEntry && (
        <div className={`grid ${breastfeeds ? "grid-cols-2" : "grid-cols-1"} gap-2`} role="group" aria-label="Log a feed">
          {breastfeeds && (
            <button type="button" className="btn btn-primary btn-lg" disabled={!canAdd} onClick={() => { setFeedTab("breast"); openSheet("feed"); }}>
              Breast
            </button>
          )}
          {/* Side by side the two say one word each: "Log a bottle" broke in two at 320 px. Alone, the button says it in full. */}
          <button type="button" className={`btn btn-lg ${breastfeeds ? "" : "btn-primary"}`} disabled={!canAdd} onClick={() => { setFeedTab("bottle"); openSheet("feed"); }}>
            {breastfeeds ? "Bottle" : "Log a bottle"}
          </button>
        </div>
      )}
      {!section && (
      <div className="card log-card">
        <ul aria-label="Log">
          {rows.map((k) =>
            k === "feed" || k === "milk" ? (
              <Row key={k} tint="feed" icon="bottle" label={feedName} sub={feedSub} live={!!feedEntry} disabled={!canAdd} onOpen={() => openSheet("feed")}
                action={feedEntry ? { kind: "stop", label: "Done feeding", onClick: () => finishFeed(feedEntry) } : { kind: "plus", label: "Log a feed", onClick: () => openSheet("feed") }} />
            ) : k === "sleep" ? (
              <Row key={k} tint="sleep" icon="zzz" label="Sleep" sub={sleepSub} live={!!sleepEntry} disabled={!canAdd} onOpen={() => openSheet("sleep")}
                action={sleepEntry ? { kind: "stop", label: "Woke up", onClick: () => wake(sleepEntry) } : { kind: "play", label: nightWake ? "Back to sleep" : "Asleep now", onClick: startSleep }} />
            ) : k === "diaper" || k === "diaper_potty" ? (
              // Diapers and potty in one row come with the Potty sheet; until then this is the diaper's row.
              <Row key={k} tint="diaper" icon="diaper" label="Diaper" sub={nappySub} disabled={!canAdd} onOpen={() => openSheet("diaper")} action={{ kind: "plus", label: "Log a diaper", onClick: () => openSheet("diaper") }} />
            ) : k === "potty" ? (
              // No sheet of its own yet: the row opens the Potty form.
              <Row key={k} tint="diaper" icon="diaper" label="Potty" sub="Wee or poo" disabled={!canAdd} href="/baby/log/potty" action={{ kind: "plus", label: "Log the potty", href: "/baby/log/potty" }} />
            ) : k === "meal" ? (
              <Row key={k} tint="food" icon="bowl" label="Meal" sub={mealSub} disabled={!canAdd} onOpen={() => openSheet("meal")} action={{ kind: "plus", label: "Log a meal", onClick: () => openSheet("meal") }} />
            ) : k === "pump" ? (
              <Row key={k} tint="pump" icon="droplet" label="Pump" sub={pumpSub} disabled={!canAdd} onOpen={() => openSheet("pump")} action={{ kind: "plus", label: "Log a pump", onClick: () => openSheet("pump") }} />
            ) : k === "meds" ? (
              <Row key={k} tint="meds" icon="clock" label="Medicine" sub="Log a dose" disabled={!canAdd} href="/baby/medicine" action={{ kind: "plus", label: "Log a dose", href: "/baby/medicine" }} />
            ) : (
              <Row key={k} tint="notes" icon="note" label="Note" sub="Write a note" disabled={!canAdd} href="/baby/log/note" action={{ kind: "plus", label: "Write a note", href: "/baby/log/note" }} />
            ),
          )}
        </ul>
        {tell && <div className="log-card-tell">{tell}</div>}
      </div>
      )}

      {sheet === "feed" && (
        <Sheet title={T(feedName)} onClose={closeSheet} when={when} onWhen={setWhen} onWhenValid={(ok) => setWhenBad(!ok)} timezone={timezone} busy={busy} photo={canPhoto ? { file: photo, onFile: setPhoto } : null}>
          {breastfeeds && (
            <div className="segmented" role="group" aria-label="Breast or bottle">
              {(["breast", "bottle"] as const).map((t) => (
                <button key={t} type="button" aria-pressed={feedTab === t} onClick={() => setFeedTab(t)}>
                  {t === "breast" ? "Breast" : "Bottle"}
                </button>
              ))}
            </div>
          )}
          {breastfeeds && feedTab === "breast" && (
            <>
              <Boobs
                active={feedSide}
                elapsed={feedEntry ? elapsed(feedEntry.occurred_at) : null}
                suggested={feedEntry ? null : suggestedSide}
                counts={sideCounts}
                disabled={off}
                onTap={(s) => (feedEntry ? (s === feedSide ? finishFeed(feedEntry) : switchSide(feedEntry, s)) : run(`${s} boob started.`, () => start(feedType, { method: "Breast", side: s })))}
              />
              {feedEntry && minutesBetween(feedEntry.occurred_at, realNowIso) >= 30 && (
                <p className="notice notice-warn text-center text-sm font-semibold" role="status">
                  Over 30 min on one side. Timer left on? Tap the boob to stop it.
                </p>
              )}
              {feedEntry && (
                <button type="button" className="btn btn-primary btn-lg" onClick={() => finishFeed(feedEntry)} disabled={off}>
                  <Icon name="check" size={20} /> Done feeding
                </button>
              )}
            </>
          )}
          {/* A feed running and this member not on the breast tab (or not breastfeeding at all): the tile lost its
              stop button, so the sheet must offer it. */}
          {feedEntry && !(breastfeeds && feedTab === "breast") && (
            <button type="button" className="btn btn-primary btn-lg" onClick={() => finishFeed(feedEntry)} disabled={off}>
              <Icon name="check" size={20} /> Done feeding · {elapsed(feedEntry.occurred_at)}
            </button>
          )}
          {(!breastfeeds || feedTab === "bottle") && (
            <div className="flex flex-col gap-2">
              {milkOptions.length > 0 && (
                <div className="flex flex-wrap gap-2" role="group" aria-label="Which milk">
                  {milkOptions.map((m) => (
                    <button key={m} type="button" className="chip" aria-pressed={milk === m} onClick={() => setMilk(m)} disabled={busy}>
                      {m}
                    </button>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-3 gap-2">
                {bottle.amounts.map((ml) => (
                  <button
                    key={ml}
                    type="button"
                    className="chip min-h-[60px] px-0 text-xl"
                    aria-pressed={ml === bottle.usual}
                    disabled={off}
                    onClick={() =>
                      run(`Bottle ${ml} ml saved.`, async () => {
                        const saved = await start(feedType, { method: "Bottle", ...(milk ? { milk } : {}), amount_ml: ml }, nowIso);
                        // The stash is best effort: it is skipped while the feed waits on the phone. Freezer
                        // milk comes out of the freezer, pumped milk out of the fridge (lib/milk-take.ts).
                        const from = milkSource({ method: "Bottle", ...(milk ? { milk } : {}), amount_ml: ml });
                        if (saved.status === "saved" && from) {
                          const r = await rpc("milk_consume", { p_ml: ml, p_note: null, p_location: from });
                          const short = shortLine(from, Number((r as { short_ml?: number }).short_ml ?? 0));
                          // Said after "saved" by run(), as the pump's fridge line (a message set here was overwritten).
                          if (short) afterRef.current = short;
                        }
                      })
                    }
                  >
                    {ml} ml
                  </button>
                ))}
              </div>
            </div>
          )}
          {refusal && <Refused msg={refusal} />}
          <RecentList title="Recent feeds" items={recentOf(feedType?.id)} timezone={timezone} describe={feedWords} onOpen={(e) => { closeSheet(); setEditing(e); }} />
        </Sheet>
      )}
      {sheet === "diaper" && (
        <Sheet title={T("Diaper")} onClose={closeSheet} when={when} onWhen={setWhen} onWhenValid={(ok) => setWhenBad(!ok)} timezone={timezone} busy={busy} photo={canPhoto ? { file: photo, onFile: setPhoto } : null}>
          <div className="grid grid-cols-3 gap-2">
            {(diaperType?.fields.find((f) => f.key === "kind")?.options ?? ["Wet", "Dirty", "Both"]).map((k) => (
              <button key={k} type="button" className="action action-col tint-diaper items-center text-center" disabled={off} onClick={() => run(`Diaper (${k.toLowerCase()}) saved.`, () => start(diaperType, { kind: k }, nowIso))}>
                <span className="icon-disc">
                  <Icon name="diaper" size={22} />
                </span>
                <span className="action-label">{k}</span>
              </button>
            ))}
          </div>
          {refusal && <Refused msg={refusal} />}
        </Sheet>
      )}
      {sheet === "meal" && mealType && (
        <Sheet title={T("Meal")} onClose={closeSheet} when={when} onWhen={setWhen} onWhenValid={(ok) => setWhenBad(!ok)} timezone={timezone} busy={busy} photo={canPhoto ? { file: photo, onFile: setPhoto } : null}>
          <MealForm types={mealType} value={meal} onChange={setMeal} disabled={off} chips={foodChips} childName={kidName} subjectId={subject.id}
            onSave={() =>
              run(`${meal.food.trim()} saved.`, async () => {
                await start(mealType, { food: meal.food.trim(), ...(meal.amount ? { amount: meal.amount } : {}), new_food: meal.isNew ? "Yes" : "No", allergen: meal.allergen, reaction: meal.reaction, ...(meal.went ? { went: meal.went } : {}), ...(mealType.fields.some((f) => f.key === "tummy") ? { tummy: meal.tummy } : {}) }, nowIso);
                setMeal({ food: "", amount: null, went: null, isNew: false, allergen: "None", reaction: "None", tummy: "None" });
              })
            } />
          {refusal && <Refused msg={refusal} />}
        </Sheet>
      )}
      {sheet === "pump" && pumpType && (
        <Sheet title={T("Pump, to the fridge")} onClose={closeSheet} when={when} onWhen={setWhen} onWhenValid={(ok) => setWhenBad(!ok)} timezone={timezone} busy={busy} photo={canPhoto ? { file: photo, onFile: setPhoto } : null}>
          <div className="grid grid-cols-4 gap-2">
            {[90, 120, 150, 180].map((ml) => (
              <button
                key={ml}
                type="button"
                className="chip min-h-[60px] px-0"
                disabled={off}
                onClick={() =>
                  run(`Pumped ${ml} ml.`, async () => {
                    const saved = await start(pumpType, { amount_ml: ml }, nowIso);
                    // The bottle goes in the fridge only with the server; a pump kept on this
                    // phone, or a failed add, says so rather than leave the count short unseen.
                    if (saved.status !== "saved") {
                      afterRef.current = "The fridge count was not updated: add the bottle on Milk once back online.";
                      return;
                    }
                    try {
                      await rpc("milk_add", { p_amount_ml: ml, p_location: "fridge", p_pumped_at: nowIso, p_note: null });
                      afterRef.current = "In the fridge.";
                    } catch {
                      afterRef.current = "The fridge count was not updated: add the bottle on Milk.";
                    }
                  }, true, false)
                }
              >
                {ml} ml
              </button>
            ))}
          </div>
          {refusal && <Refused msg={refusal} />}
        </Sheet>
      )}
      {sheet === "sleep" && (
        <BaseSheet title={T("Sleep")} onClose={closeSheet}>
          {sleepBody(false, section !== "sleep")}
          {refusal && <Refused msg={refusal} />}
          <RecentList title="Recent sleeps" items={recentOf(sleepType?.id)} timezone={timezone} describe={sleepWords} onOpen={(e) => { closeSheet(); setEditing(e); }} />
        </BaseSheet>
      )}
      {editing && (
        <EntrySheet key={editing.id} entry={editing} type={types.find((t) => t.id === editing.type_id)} timezone={timezone} canEdit={canEdit} canDelete={canDelete} onClose={() => { setEditing(null); startRefresh(() => router.refresh()); }} />
      )}

      {!canAdd && <p className="muted text-sm">You can see {possessive(subject.name)} day but not log it.</p>}
    </section>
  );
}


/**
 * One activity on Home: the feature's icon, what and when it last happened, and a round
 * button on the right for the one-tap action. The row itself opens the activity's sheet.
 * The two are siblings, never one inside the other.
 */
/**
 * One of the four log tiles (Mido, 9 November: the helper is the main way to log, so the four
 * rows became one row of tiles under it, Home does not grow). The tinted icon, the name, how
 * long ago in two short lines; tapping opens the sheet (start, stop, or log one).
 */
type RowAction = { kind: "play" | "stop" | "plus"; label: string; onClick?: () => void; href?: string };

/** A log row: icon, name, one line under it, the round one-tap button on the right
 *  (solid ▶ or dark ■ acts at once; a soft ＋ opens the row's sheet). */
function Row({ tint, icon, label, sub, live = false, disabled, onOpen, href, action }: { tint: string; icon: IconName; label: string; sub: string; live?: boolean; disabled: boolean; onOpen?: () => void; href?: string; action: RowAction }) {
  const body = (
    <>
      <span className={`icon-disc tint-${tint}`}>
        <Icon name={icon} size={21} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="log-row-name">{label}</span>
        <span className={`log-row-sub ${live ? "log-row-live" : "muted"}`}>
          {live && <span className="live-dot" aria-hidden="true" />}
          {sub}
        </span>
      </span>
    </>
  );
  const glyph =
    action.kind === "play" ? <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" fill="currentColor" />
    : action.kind === "stop" ? <rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" />
    : <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" fill="none" />;
  const btnCls = `round-go ${action.kind === "stop" ? "round-go-stop" : action.kind === "plus" ? "round-go-open" : ""}`;
  const svg = (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      {glyph}
    </svg>
  );
  return (
    <li className={`log-row ${live ? `tint-${tint}` : ""}`}>
      {href ? (
        <Link prefetch={false} href={href} className="log-row-body">
          {body}
        </Link>
      ) : (
        <button type="button" className="log-row-body" onClick={onOpen} disabled={disabled} aria-label={`${label}: ${sub}`}>
          {body}
        </button>
      )}
      {action.href ? (
        <Link prefetch={false} href={action.href} className={btnCls} aria-label={action.label}>
          {svg}
        </Link>
      ) : (
        <button type="button" className={btnCls} aria-label={action.label} onClick={action.onClick} disabled={disabled}>
          {svg}
        </button>
      )}
    </li>
  );
}

/** A tap refused inside a sheet: why, under what was tapped, brought into view wherever the
 *  sheet was scrolled to (DESIGN.md, rule 9, and "A refusal is brought into view"). */
function Refused({ msg }: { msg: string }) {
  const at = useRef<HTMLParagraphElement>(null);
  useEffect(() => at.current?.scrollIntoView({ block: "nearest" }), [msg]);
  return (
    <p ref={at} role="alert" className="notice notice-warn text-sm">
      {msg}
    </p>
  );
}

/** The bottom sheet a row opens: the shared sheet with the "when" chips on top. Defined
 *  at module level so the clock tick does not remount it (and lose a half-picked time). */
function Sheet({ title, onClose, when, onWhen, onWhenValid, timezone, busy, whenOpen = false, photo = null, children }: { title: string; onClose: () => void; when: When; onWhen: (w: When) => void; onWhenValid?: (ok: boolean) => void; timezone: string; busy: boolean; whenOpen?: boolean; /** The sheet's optional photo (null: this member may not add photos). */ photo?: { file: File | null; onFile: (f: File | null) => void } | null; children: React.ReactNode }) {
  return (
    <BaseSheet title={title} onClose={onClose}>
      <WhenChips value={when} onChange={onWhen} onValid={onWhenValid} timezone={timezone} disabled={busy} defaultOpen={whenOpen} />
      {/* Optional: one small icon, chosen before the tap that logs. Never a step. */}
      {photo && <PhotoButton file={photo.file} onFile={photo.onFile} timezone={timezone} disabled={busy} onOwnTime={(iso) => onWhen({ kind: "at", local: toLocalInput(iso, timezone) })} />}
      {children}
    </BaseSheet>
  );
}

/** The Meal sheet's form: food first (the keyboard opens on it), then one tap per detail. */
/** `went` and `tummy` are migration 7140's "How it went" and "Tummy after"; the form shows each only where the Meal type has it. */
type MealValue = { food: string; amount: string | null; went: string | null; isNew: boolean; allergen: string; reaction: string; tummy: string };
/** A food logged this week, offered in the Meal sheet on Meals: a tap fills it in. */
type FoodChip = { food: string; allergen: string };
function MealForm({ types, value, onChange, onSave, disabled, chips, childName = null, subjectId }: { types: EntryType; value: MealValue; onChange: (v: MealValue) => void; onSave: () => void; disabled: boolean; chips: FoodChip[]; /** Two or more children only. */ childName?: string | null; subjectId: string }) {
  // Her foods (migration 7130 `meal_foods`), read once, on the first letter typed: never when the
  // sheet opens, so no screen gains a call. Unread, or unreadable offline, the box offers nothing.
  const [known, setKnown] = useState<string[] | null>(null);
  const asked = useRef(false);
  const readKnown = () => {
    if (asked.current) return;
    asked.current = true;
    void supabaseBrowser().rpc("meal_foods", { p_subject_id: subjectId }).then(({ data }: { data: unknown }) => {
      setKnown(Array.isArray(data) ? data.map((f: { food?: unknown }) => String(f.food ?? "")).filter(Boolean) : []);
    }, () => setKnown([]));
  };
  const matches = known ? foodMatches(value.food, known) : [];
  const opts = (k: string, dflt: string[]) => (types.fields.find((f) => f.key === k)?.options as string[] | undefined) ?? dflt;
  const set = (p: Partial<MealValue>) => onChange({ ...value, ...p });
  const has = (k: string) => types.fields.some((f) => f.key === k);
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (value.food.trim()) onSave(); }}>
      {/* Meals only. A chip fills the food and, since the allergen is on this form, the allergen last logged with it. With chips the box does not take focus by itself: a repeat needs no keyboard. */}
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Logged this week">
          {chips.map((c) => (
            <button key={c.food} type="button" className="chip" aria-pressed={foodKey(value.food) === foodKey(c.food)} disabled={disabled} onClick={() => set({ food: c.food, allergen: opts("allergen", ["None"]).includes(c.allergen) ? c.allergen : "None" })}>
              <span className="min-w-0 truncate">{c.food}</span>
            </button>
          ))}
        </div>
      )}
      <input className="input" value={value.food} onChange={(e) => { readKnown(); set({ food: e.target.value }); }} placeholder="What was eaten (avocado, porridge…)" aria-label="What was eaten" maxLength={80} autoFocus={chips.length === 0} enterKeyHint="done" />
      {/* A food logged before, for what is being typed: one tap, and "zucc" is saved as her Zucchini rather than a new name. */}
      {matches.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Logged before">
          {matches.map((f) => (
            <button key={f} type="button" className="chip" disabled={disabled} onClick={() => set({ food: f })}>
              <span className="min-w-0 truncate">{f}</span>
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="How much">
        {opts("amount", ["A taste", "A few spoons", "Half a bowl", "A full bowl"]).map((a) => (
          <button key={a} type="button" className="chip" aria-pressed={value.amount === a} disabled={disabled} onClick={() => set({ amount: value.amount === a ? null : a })}>
            {a}
          </button>
        ))}
      </div>
      {/* How it went (7140). A refusal is a fact on her foods, never a hold: nothing is kept from her for it. */}
      {has("went") && (
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="How it went">
          {opts("went", []).map((w) => (
            <button key={w} type="button" className="chip" aria-pressed={value.went === w} disabled={disabled} onClick={() => set({ went: value.went === w ? null : w })}>
              {w}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="chip" aria-pressed={value.isNew} disabled={disabled} onClick={() => set({ isNew: !value.isNew })}>
          First time
        </button>
        <select className="input input-half" value={value.allergen} aria-label="Allergen in it" disabled={disabled} onChange={(e) => set({ allergen: e.target.value })}>
          {opts("allergen", ["None"]).map((a) => (
            <option key={a} value={a}>{a === "None" ? "No allergen" : a}</option>
          ))}
        </select>
      </div>
      {/* Always shown: a reaction to a familiar food matters as much as to a new one. With "Tummy after" (7140) the two share a row,
          each answer as it is ("Rash", "Gas"), the first saying what the menu is; the tummy is not a reaction and holds nothing back. */}
      {has("tummy") ? (
        <div className="grid grid-cols-2 gap-2">
          <select className="input input-half" value={value.reaction} aria-label="Any reaction" disabled={disabled} onChange={(e) => set({ reaction: e.target.value })}>
            {opts("reaction", ["None"]).map((r) => (
              <option key={r} value={r}>{r === "None" ? "No reaction" : r}</option>
            ))}
          </select>
          <select className="input input-half" value={value.tummy} aria-label="Tummy after" disabled={disabled} onChange={(e) => set({ tummy: e.target.value })}>
            {opts("tummy", ["None"]).map((t) => (
              <option key={t} value={t}>{t === "None" ? "Tummy fine" : t}</option>
            ))}
          </select>
        </div>
      ) : (
        <select className="input" value={value.reaction} aria-label="Any reaction" disabled={disabled} onChange={(e) => set({ reaction: e.target.value })}>
          {opts("reaction", ["None"]).map((r) => (
            <option key={r} value={r}>{r === "None" ? "No reaction" : `Reaction: ${r.toLowerCase()}`}</option>
          ))}
        </select>
      )}
      <button type="submit" className="btn btn-primary btn-lg" disabled={disabled || !value.food.trim()}>
        {saveFor("Save the meal", childName)}
      </button>
    </form>
  );
}

/** The last few entries of a sheet's kind, each one tap from being changed or deleted. */
function RecentList({ title, items, timezone, describe, onOpen }: { title: string; items: EntryRow[]; timezone: string; describe: (e: EntryRow) => string; onOpen: (e: EntryRow) => void }) {
  if (!items.length) return null;
  return (
    <section className="flex flex-col gap-1" aria-label={title}>
      <p className="divider-label">{title}: tap one to fix or delete it</p>
      <ul className="flex flex-col">
        {items.map((e) => (
          <li key={e.id}>
            <button type="button" className="row-link flex w-full items-center gap-3 text-left" onClick={() => onOpen(e)}>
              <span className="w-14 font-semibold tabular-nums">{fmtTime(e.occurred_at, timezone)}</span>
              <span className="muted flex-1">{describe(e)}</span>
              <Icon name="forward" size={18} className="muted" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
