/**
 * What to Expect, step 1 (spec of 9 December 2026): a heads-up a few days before a tough
 * stretch of the weeks calendar (lib/leaps.ts) begins. One push, once per child and stretch,
 * with the morning job, and the same words as a notice on Home. Parents only. The words are
 * the calendar's as written: its title, the first sentence of what it brings, its one thing
 * to try. Only TIMING_VARIES is new, and it is no health claim.
 *
 * Behind STRETCH_HEADS_UP, off unless set: "platform" (or "1", "on") for the first home on
 * the deployment, "all" for every home. ASSISTANT_OTHER_HOMES=off keeps it to the first home
 * even with "all", as for the vaccine card.
 *
 * No "@/" imports: the unit tests run it as it is.
 */
import { BANDS, type LeapBand } from "./leaps.ts";

/** How many days ahead the heads-up comes (the spec's proposal: four). */
export const HEADS_UP_DAYS = 4;

/** The one new line: the calendar counts from the birth date, and children keep their own time. */
export const TIMING_VARIES = "Every child keeps their own time: it can come a few weeks earlier or later.";

const OFF = ["", "0", "off", "false", "no", "none"];

/** Whether the heads-up is on for this home. */
export function headsUpOn(env: Record<string, string | undefined>, platform: boolean): boolean {
  const v = (env.STRETCH_HEADS_UP ?? "").trim().toLowerCase();
  if (OFF.includes(v)) return false;
  if (!platform && ["off", "0", "false", "no", "none"].includes((env.ASSISTANT_OTHER_HOMES ?? "").trim().toLowerCase())) return false;
  if (v === "all") return true;
  return platform;
}

/** Her own switch (migration 7200): off, no heads-up push and no stretch notice on her Home. On unless she turned it off. */
export function noticesWanted(member: { stretch_notices?: boolean | null }): boolean {
  return member.stretch_notices !== false;
}

export interface HeadsUp {
  band: LeapBand;
  /** Days until it begins, 1 to HEADS_UP_DAYS. */
  inDays: number;
}

/**
 * The tough stretch that begins in the next few days, counted from the child's age in days
 * (a stretch begins on day fromWeek × 7). Null when none does, and for the first week, which
 * begins at birth: there is nothing to be ahead of.
 */
export function headsUpFor(ageDays: number | null): HeadsUp | null {
  if (ageDays == null || ageDays < 0) return null;
  for (const band of BANDS) {
    if (!band.tough || band.fromWeek === 0) continue;
    const inDays = band.fromWeek * 7 - ageDays;
    if (inDays >= 1 && inDays <= HEADS_UP_DAYS) return { band, inDays };
  }
  return null;
}

/** "tomorrow", "in 3 days". */
export function whenWords(inDays: number): string {
  return inDays === 1 ? "tomorrow" : `in ${inDays} days`;
}

/** The first sentence of a stretch's "what it brings". */
export function firstSentence(text: string): string {
  const m = text.match(/^.*?[.!?](?=\s|$)/);
  return (m ? m[0] : text).trim();
}

/** The push: once per child and stretch (the key), opening the stretch's card. */
export function headsUpNotice(h: HeadsUp, childId: string, name: string): { kind: string; key: string; title: string; body: string; url: string } {
  return {
    kind: "stretch",
    key: `stretch:${childId}:${h.band.fromWeek}`,
    title: `${name}, ${whenWords(h.inDays)}: ${h.band.title}`,
    body: `${firstSentence(h.band.expect)} One thing to try: ${h.band.tip} ${TIMING_VARIES}`,
    url: `/baby/weeks?stretch=${h.band.fromWeek}`,
  };
}

/*
 * What to Expect, step 2: the first day of a stretch (moment 2) and the day after its last
 * (moment 4), as notices on Home only: they never buzz the phone. Every stretch gets both,
 * tough or quiet, but the very first, which begins at birth. A stretch ends the day before the
 * next begins, so both can fall on one day; Home queues them as two notices. Same switch.
 */

/** The stretch that begins today (its first day is day fromWeek × 7). Not the first week. */
export function stretchStarted(ageDays: number | null): LeapBand | null {
  if (ageDays == null || ageDays <= 0) return null;
  return BANDS.find((b) => b.fromWeek > 0 && b.fromWeek * 7 === ageDays) ?? null;
}

/** The day after a stretch's last: day (toWeek + 1) × 7. */
export function endDay(band: LeapBand): number {
  return (band.toWeek + 1) * 7;
}

/** The stretch whose last day was yesterday. */
export function stretchEnded(ageDays: number | null): LeapBand | null {
  if (ageDays == null || ageDays <= 0) return null;
  return BANDS.find((b) => endDay(b) === ageDays) ?? null;
}

/** The stretch that ended in the last week (for the Sunday note's card): over 0 to 6 days ago. */
export function stretchEndedThisWeek(ageDays: number | null): LeapBand | null {
  if (ageDays == null || ageDays <= 0) return null;
  return BANDS.find((b) => ageDays - endDay(b) >= 0 && ageDays - endDay(b) < 7) ?? null;
}

/** How long it usually runs, in the calendar's own weeks: "usually 5 weeks". */
export function usualLength(band: LeapBand): string {
  const n = band.toWeek - band.fromWeek + 1;
  return `usually ${n} ${n === 1 ? "week" : "weeks"}`;
}

/**
 * The stretches that bring a likely first, by their first week, with the words of their own
 * "what it brings". Moment 2 adds one line for them: catch it with a photo when it comes.
 */
export const FIRSTS_TO_CATCH: Record<number, string> = {
  26: "Sitting",
  37: "Crawling",
  49: "First steps and words",
};

/** "Sitting may come: catch it with a photo." Null for a stretch with no likely first. */
export function catchLine(band: LeapBand): string | null {
  const what = FIRSTS_TO_CATCH[band.fromWeek];
  if (!what) return null;
  return `${what} may come: catch ${/ and /.test(what) ? "them" : "it"} with a photo.`;
}

/** A stretch's days as dates, first day to the day after its last, from the birth date (YYYY-MM-DD). */
export function stretchDates(birthDate: string, band: LeapBand): { from: string; to: string } {
  const at = (d: number) => new Date(Date.parse(`${birthDate}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
  return { from: at(band.fromWeek * 7), to: at(endDay(band)) };
}
