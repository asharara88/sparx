/**
 * What a family logs, and so what Home may count (R8). From 12 months a family may not log
 * milk feeds or diapers at all (a cup at breakfast, a potty), and a zero for a kind nobody
 * logs reads as a warning: so a toddler's screens show a kind only when it was logged
 * lately. A baby's screens are as they always were. Pure: no "@/" imports, so the unit tests
 * load it on its own.
 */
import { addDays, dateWords, fmtTime, ymdInZone } from "./time.ts";
import { isToddler, range, type Stage } from "./stage.ts";
import { normsForAge } from "./norms.ts";
import type { CellKey } from "./day.ts";
import { feedStarts, type FeedLike } from "./feeds.ts";

/**
 * Logged lately: an entry on the home's `today` or on one of the 6 calendar days before it,
 * on the home's calendar (`tz`). `lastAt` is the newest entry of that kind (ISO), as
 * home_summary's `last` gives it, or null for never.
 */
export function loggedLately(lastAt: string | null | undefined, today: string, tz: string): boolean {
  if (!lastAt) return false;
  const at = Date.parse(lastAt);
  if (!Number.isFinite(at)) return false;
  const day = ymdInZone(new Date(at), tz);
  return day >= addDays(today, -6) && day <= today;
}

/** The kinds (type ids, "lana.feed") with an entry logged lately, from a list of entries. */
export function kindsLoggedLately(entries: readonly { type_id: string; occurred_at: string }[], today: string, tz: string): Set<string> {
  const out = new Set<string>();
  for (const e of entries) if (!out.has(e.type_id) && loggedLately(e.occurred_at, today, tz)) out.add(e.type_id);
  return out;
}

/** One cell of Home's strip: which sum it is, the number, and the word under it. */
export interface StripCell {
  kind: CellKey;
  value: string;
  label: string;
}

/**
 * Home's strip (components/TodayStrip.tsx): when the child woke, naps, feeds and diapers so
 * far today. A baby always gets the four cells. A toddler gets "woke"; the naps while a nap is
 * expected (napPattern) or one was had today; feeds and diapers only when that kind was
 * logged lately. With fewer than two cells there is no strip: null.
 * Since 24 November the strip draws three of them at most (naps, feeds, diapers, as plain
 * counts); "woke" still counts towards the two, and is said on the Sleep today card below.
 *
 * Naps read "1 of 1–2" while the usual range starts at 1 or more, and a plain count when it
 * starts at 0 ("1" over "nap", "2" over "naps").
 *
 * `plan` is for a home with a saved day (lib/day.ts dayPlan): the day names the cells, the
 * usual naps are the family's answer, and meals and potty may take a place. Without it, or
 * with its `cells` null, and for a baby always, the strip is as described above.
 */
export function stripCells(c: {
  stage: Pick<Stage, "toddler" | "naps">;
  /** When the child woke this morning ("06:45"), or "—". */
  woke: string;
  /** Naps so far today (lib/sleep-day). */
  naps: number;
  /** napPattern(...).expected; not read for a baby. */
  napExpected: boolean;
  /** Today's counts (home_summary's today_counts). */
  feeds: number;
  diapers: number;
  /** The newest feed and diaper, any day (home_summary's last), ISO or null. */
  lastFeedAt: string | null;
  lastDiaperAt: string | null;
  today: string;
  tz: string;
  /** dayPlan's cells and usualNaps, with today's meals and today's potty entries that count (lib/day.ts pottyCount). */
  plan?: { cells: readonly CellKey[] | null; usualNaps: [number, number] | null; meals: number; potty: number };
}): StripCell[] | null {
  const said = !c.stage.toddler ? null : (c.plan?.cells ?? null);
  const usual = (said && c.plan?.usualNaps) || c.stage.naps;
  const naps: StripCell = usual[0] > 0 ? { kind: "naps", value: `${c.naps} of ${range(usual)}`, label: "naps" } : usual[1] ? { kind: "naps", value: `${c.naps}`, label: c.stage.toddler && c.naps === 1 ? "nap" : "naps" } : { kind: "naps", value: `${c.naps}`, label: "naps" };
  const feeds: StripCell = { kind: "feeds", value: `${c.feeds}`, label: c.feeds === 1 ? "feed" : "feeds" };
  const diapers: StripCell = { kind: "diapers", value: `${c.diapers}`, label: c.diapers === 1 ? "diaper" : "diapers" };
  const woke: StripCell = { kind: "woke", value: c.woke, label: "woke" };
  if (!c.stage.toddler) return [woke, naps, feeds, diapers];
  if (said) {
    // The plan has already asked what was logged lately; here each cell only gets its number.
    const all: Record<CellKey, StripCell> = { woke, naps, feeds, diapers, potty: { kind: "potty", value: `${c.plan!.potty}`, label: "potty" }, meals: { kind: "meals", value: `${c.plan!.meals}`, label: c.plan!.meals === 1 ? "meal" : "meals" } };
    return said.length >= 2 ? said.map((k) => all[k]) : null;
  }
  const cells = [woke];
  if (c.napExpected || c.naps > 0) cells.push(naps);
  if (loggedLately(c.lastFeedAt, c.today, c.tz)) cells.push(feeds);
  if (loggedLately(c.lastDiaperAt, c.today, c.tz)) cells.push(diapers);
  return cells.length >= 2 ? cells : null;
}

/**
 * A day's feeds as one line: "250 ml in 2 bottles · 2 breastfeeds"; "" for none. Entries
 * within 30 minutes of each other are one feed, of the kind it began as (lib/feeds.ts), and
 * the millilitres are every bottle's: a breastfeed with a top-up reads "60 ml by bottle ·
 * 1 breastfeed". `starts` is feedStarts over a longer list, where the caller holds one.
 */
export function feedSums(feeds: readonly FeedLike[], starts: ReadonlySet<FeedLike> = feedStarts(feeds)): string {
  const ml = feeds.filter((e) => e.payload.method === "Bottle").reduce((a, e) => a + (Number(e.payload.amount_ml) || 0), 0);
  const begun = feeds.filter((e) => starts.has(e));
  const bottles = begun.filter((e) => e.payload.method === "Bottle").length;
  const breast = begun.length - bottles;
  return [bottles ? `${ml ? `${ml} ml in ` : ""}${bottles} ${bottles === 1 ? "bottle" : "bottles"}` : ml ? `${ml} ml by bottle` : null, breast ? `${breast} ${breast === 1 ? "breastfeed" : "breastfeeds"}` : null].filter(Boolean).join(" · ");
}

/** The Feeds card (components/FeedDay.tsx) in words. */
export interface FeedCardText {
  /** Drawn at all: always for a baby; for a toddler only when a milk feed was logged lately. */
  show: boolean;
  /** The big line. */
  headline: string;
  /** The line under it. */
  line: string;
  /** "Usual at this age: 6 to 8 feeds a day." for a baby with a birth date; null otherwise. */
  usual: string | null;
  /**
   * What the headline is: a feed running ("Feeding now"), one due ("Feed due now"), the next
   * ("Next feed about 15:10"), none ever logged ("No feed logged yet"), or a day with no clock
   * ("180 ml in 1 bottle", "None today": a toddler's, or a baby's with the Feed entry's reminder
   * switched off, which has feeds and no due time). Home draws the card only for "next" and "day": the
   * others are said above it, by the state card, the due line, the Feed row and the strip.
   */
  kind: "feeding" | "due" | "next" | "none" | "day";
}

/**
 * The Feeds card, on Home and on the Feeds section. A baby's as it has always been: the
 * next feed ("Feed due now", "Next feed about 15:10"), what went in today, the usual number.
 * A toddler's milk has no clock and no usual number: "Feeding now" while a feed runs; fed
 * today, the day's sum ("180 ml in 1 bottle", "2 breastfeeds") over "Last at 18:40."; none
 * today, "None today" over "Last: yesterday 18:40.". Never "yet", "due" or "usual".
 *
 * `day` is for a toddler's home with a saved day (lib/day.ts dayPlan's feedCard): the day
 * says whether the card is drawn, and a family that keeps the feed clock gets the baby's
 * headline back ("Feed due now", "Next feed about 15:10"), still with no usual number.
 * Without it, and for a baby always, the card is as described above.
 */
export function feedCard(c: {
  /** The child's age in days on the home's calendar; null with no birth date. */
  ageDays: number | null;
  /** A feed timer is running. */
  feeding: boolean;
  /** home_summary's next_due for the feed (a baby's only), ISO or null. */
  nextDue: string | null;
  /** Today's feed entries. */
  todayFeeds: readonly FeedLike[];
  /** feedStarts over the list the screen holds (lib/feeds.ts); absent, worked out from today's alone. */
  starts?: ReadonlySet<FeedLike>;
  /** The newest feed, any day (home_summary's last), ISO or null. */
  lastFeedAt: string | null;
  today: string;
  tz: string;
  now: number;
  /** dayPlan's feedCard; null or absent for no day. */
  day?: { show: boolean; clock: boolean } | null;
}): FeedCardText {
  const parts = feedSums(c.todayFeeds, c.starts);
  if (!isToddler(c.ageDays)) {
    const due = c.nextDue;
    const norms = c.ageDays == null ? null : normsForAge(c.ageDays).feeds;
    // No due time with feeds logged (the Feed entry's reminder switched off: home_summary sends no
    // next_due) is a day like a toddler's, said as one: the day's sum or "None today", then the last.
    if (!c.feeding && !due && c.lastFeedAt) {
      return { show: true, headline: parts || "None today", line: parts ? `Last at ${fmtTime(c.lastFeedAt, c.tz)}.` : `Last: ${dayWord(c.lastFeedAt, c.today, c.tz)} ${fmtTime(c.lastFeedAt, c.tz)}.`, usual: norms ? `Usual at this age: ${norms.low} to ${norms.high} feeds a day.` : null, kind: "day" };
    }
    const kind = c.feeding ? "feeding" : due ? (Date.parse(due) <= c.now ? "due" : "next") : "none";
    return {
      show: true,
      headline: kind === "feeding" ? "Feeding now" : kind === "due" ? "Feed due now" : kind === "next" ? `Next feed about ${fmtTime(due!, c.tz)}` : "No feed logged yet",
      line: parts || "Nothing yet today.",
      usual: norms ? `Usual at this age: ${norms.low} to ${norms.high} feeds a day.` : null,
      kind,
    };
  }
  const show = c.day ? c.day.show : loggedLately(c.lastFeedAt, c.today, c.tz);
  // On the clock, with a due time to go by: the next feed. Without one, the day's sum as below.
  if (c.day?.clock && c.nextDue && !c.feeding) {
    const due = Date.parse(c.nextDue) <= c.now;
    return { show, headline: due ? "Feed due now" : `Next feed about ${fmtTime(c.nextDue, c.tz)}`, line: parts || "Nothing yet today.", usual: null, kind: due ? "due" : "next" };
  }
  if (c.feeding) return { show, headline: "Feeding now", line: parts, usual: null, kind: "feeding" };
  if (parts && c.lastFeedAt) return { show, headline: parts, line: `Last at ${fmtTime(c.lastFeedAt, c.tz)}.`, usual: null, kind: "day" };
  return { show, headline: "None today", line: c.lastFeedAt ? `Last: ${dayWord(c.lastFeedAt, c.today, c.tz)} ${fmtTime(c.lastFeedAt, c.tz)}.` : "", usual: null, kind: "day" };
}

/** "yesterday", or the weekday ("Saturday") for an earlier day of the week. */
function dayWord(iso: string, today: string, tz: string): string {
  return ymdInZone(new Date(iso), tz) === addDays(today, -1) ? "yesterday" : dateWords(new Date(iso), { weekday: "long", timeZone: tz });
}

/**
 * The Food card's headline (components/FoodDay.tsx): the meals today, and for a baby on
 * solids what is usual ("usually 1–2 a day"). From 12 months the count alone ("4 meals"):
 * a snack logged as a meal is not a fourth meal against three.
 */
export function foodHeadline(stage: Pick<Stage, "toddler" | "meals">, mealsToday: number): { count: string; usual: string | null } {
  return {
    count: mealsToday ? `${mealsToday} meal${mealsToday === 1 ? "" : "s"}` : "No meal yet",
    usual: !stage.toddler && stage.meals ? `usually ${range(stage.meals)} a day` : null,
  };
}
