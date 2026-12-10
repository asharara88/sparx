/**
 * What to Expect, step 5 (spec of 9 December 2026): the monthly outlook, the fifth moment. On a
 * month birthday the story gets a short "month ahead": the stretches of the coming month, what
 * each brings in the calendar's own words, and, where her own log already shows signs of one,
 * a sentence tying the two. This file gives the story the facts for it; the model connects
 * them and adds nothing.
 *
 * - comingStretches: the stretch she is in and each that begins in the next 31 days, counted
 *   from the day the calendar counts from (the due date for a baby born early, step 4).
 * - ownLog: her last four weeks of sleep and feeds, a week at a time, with the usual range for
 *   her age (lib/norms.ts). Null when too little was logged: a thin log gets the general version.
 *   From 12 months there is no usual range (the story's own rule), so `usual` is null.
 *
 * No "@/" imports: the unit tests run it as it is.
 */
import { BANDS, leapWeek } from "./leaps.ts";
import { normsForAge } from "./norms.ts";
import { addDays } from "./time.ts";

/** How far ahead the outlook looks, in days: the coming month. */
export const OUTLOOK_DAYS = 31;
/** Fewer days with sleep or feeds logged than this, in the four weeks, is a thin log. */
export const THIN_LOG_DAYS = 10;

export interface ComingStretch {
  title: string;
  expect: string;
  often_harder: boolean;
  /** 0 for the stretch she is in; else in how many days it begins. */
  starts_in_days: number;
  /** For the stretch she is in: in how many days it ends (the day after its last). */
  ends_in_days?: number;
}

/** The stretch she is in and those that begin within `days`, in order; [] with no age. */
export function comingStretches(calAgeDays: number | null, days = OUTLOOK_DAYS): ComingStretch[] {
  if (calAgeDays == null) return [];
  const out: ComingStretch[] = [];
  const now = calAgeDays >= 0 ? leapWeek(calAgeDays) : null;
  if (now) out.push({ title: now.band.title, expect: now.band.expect, often_harder: now.band.tough, starts_in_days: 0, ends_in_days: (now.band.toWeek + 1) * 7 - calAgeDays });
  for (const b of BANDS) {
    const start = b.fromWeek * 7 - calAgeDays;
    if (start > 0 && start <= days) out.push({ title: b.title, expect: b.expect, often_harder: b.tough, starts_in_days: start });
  }
  return out;
}

export interface DayLike {
  day: string;
  sleep_min?: number | null;
  night_sleep_min?: number | null;
  nap_count?: number | null;
  night_wakes?: number | null;
  breast_count?: number | null;
  bottle_count?: number | null;
}

export interface WeekLog {
  from: string;
  to: string;
  days_logged: number;
  /** Averages over the days that logged it; null when none did. Hours to one decimal. */
  sleep_h: number | null;
  night_sleep_h: number | null;
  naps: number | null;
  night_wakes: number | null;
  feeds: number | null;
}

export interface OwnLog {
  /** Oldest first: the four weeks ending on `to`. */
  weeks: WeekLog[];
  /** The usual range for her age, [low, high]; null from 12 months. */
  usual: { sleep_h: [number, number]; night_sleep_h: [number, number]; feeds: [number, number] | null } | null;
}

const n = (v: number | null | undefined) => Number(v ?? 0) || 0;
const avg = (xs: number[], digits = 1) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10 ** digits) / 10 ** digits : null);
const h = (min: number) => Math.round((min / 60) * 10) / 10;

/** Her last four weeks ending on `to` (YYYY-MM-DD), or null when the log is thin. */
export function ownLog(days: readonly DayLike[], to: string, ageDays: number, toddler: boolean): OwnLog | null {
  const weeks: WeekLog[] = [];
  let logged = 0;
  for (let i = 3; i >= 0; i--) {
    const wTo = addDays(to, -7 * i);
    const wFrom = addDays(wTo, -6);
    const inWeek = days.filter((d) => d.day >= wFrom && d.day <= wTo);
    const slept = inWeek.filter((d) => n(d.sleep_min) > 0);
    const fed = inWeek.filter((d) => n(d.breast_count) + n(d.bottle_count) > 0);
    const any = inWeek.filter((d) => n(d.sleep_min) > 0 || n(d.breast_count) + n(d.bottle_count) > 0).length;
    logged += any;
    weeks.push({
      from: wFrom,
      to: wTo,
      days_logged: any,
      sleep_h: avg(slept.map((d) => h(n(d.sleep_min)))),
      night_sleep_h: avg(slept.filter((d) => n(d.night_sleep_min) > 0).map((d) => h(n(d.night_sleep_min)))),
      naps: avg(slept.map((d) => n(d.nap_count))),
      night_wakes: avg(slept.map((d) => n(d.night_wakes))),
      feeds: avg(fed.map((d) => n(d.breast_count) + n(d.bottle_count))),
    });
  }
  if (logged < THIN_LOG_DAYS) return null;
  if (toddler) return { weeks, usual: null };
  const u = normsForAge(Math.max(0, ageDays));
  return { weeks, usual: { sleep_h: [h(u.sleepMin.low), h(u.sleepMin.high)], night_sleep_h: [h(u.nightSleepMin.low), h(u.nightSleepMin.high)], feeds: u.feeds ? [u.feeds.low, u.feeds.high] : null } };
}
