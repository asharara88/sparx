/**
 * What to Expect, step 3 (spec of 9 December 2026): moment 3, reassurance. During a tough
 * stretch whose own words are about sleep, when the family's own log shows a run of shorter
 * nights, Home says so and that it fits the stretch. Earned by the log, never sent by the
 * calendar: if the nights are fine, or not fully logged, it says nothing. Home only, never a
 * push; it reads the week Home already has. Behind its own switch, STRETCH_REASSURE (see
 * reassureOn), and only where STRETCH_HEADS_UP is on too.
 *
 * A night is counted only when it is fully logged: at least one sleep starting between
 * 18:00 and 06:00, every sleep from 18:00 to 10:00 ended, the last ending after 04:00 (the
 * morning wake is known). Its length is the sum of those sleeps up to 10:00. "Shorter" is under the low end
 * of the usual night range for her age (lib/norms.ts), the comparison the guide already
 * shows. Three or more such nights, back to back up to this morning, make the run.
 *
 * Urgent stays apart from usual: Home hides this while the guide's red or yellow tip is on
 * (that tip names the doctor), and the notice always offers "When to call".
 *
 * No "@/" imports: the unit tests run it as it is.
 */
import { BANDS, type LeapBand } from "./leaps.ts";
import { headsUpOn } from "./stretch-heads-up.ts";
import { normsForAge } from "./norms.ts";
import { addDays, fromLocalInput } from "./time.ts";

/**
 * Whether the reassurance is on for this home. Its own switch, STRETCH_REASSURE (10 December
 * 2026, Mido's ask): it decides from the log when nights look harder, so it waits for the
 * pilot's real logs before every home gets it, while the rest of What to Expect goes on with
 * STRETCH_HEADS_UP. Read as that switch is: off unless set, "platform" (or "1", "on") for the
 * first home on the deployment, "all" for every home, ASSISTANT_OTHER_HOMES=off keeping it to
 * the first. And only where STRETCH_HEADS_UP is on as well: it is a moment of the same stretch.
 */
export function reassureOn(env: Record<string, string | undefined>, platform: boolean): boolean {
  return headsUpOn(env, platform) && headsUpOn({ ...env, STRETCH_HEADS_UP: env.STRETCH_REASSURE }, platform);
}

/** The fewest shorter nights in a row that earn the notice (the spec's "three"). */
export const LEAST_NIGHTS = 3;
const START = "18:00";
const LATEST_START = "06:00";
const MORNING_WAKE = "04:00";
const NIGHT_ENDS = "10:00";

/** The tough stretches whose own words are about sleep, nights, naps or bedtime; not the first week. */
export function sleepStretch(band: LeapBand): boolean {
  return band.tough && band.fromWeek > 0 && /\b(sleep|night|nap|bedtime)/i.test(band.expect);
}

export interface EntryLike {
  type_id: string;
  occurred_at: string;
  ended_at: string | null;
}

/** Minutes of night sleep for the night that ended on the morning of `morning`, or null when it was not fully logged. */
export function nightMinutes(entries: readonly EntryLike[], morning: string, tz: string, sleepType = "lana.sleep"): number | null {
  const prev = addDays(morning, -1);
  const from = Date.parse(fromLocalInput(`${prev}T${START}`, tz));
  const latest = Date.parse(fromLocalInput(`${morning}T${LATEST_START}`, tz));
  const wake = Date.parse(fromLocalInput(`${morning}T${MORNING_WAKE}`, tz));
  const end = Date.parse(fromLocalInput(`${morning}T${NIGHT_ENDS}`, tz));
  // Every sleep that starts in the night or the morning after it, up to 10:00: a wake at 05:00
  // and more sleep from 06:00 is one night, not a short one. It is a night only when one of
  // them began before 06:00.
  const sleeps = entries.filter((e) => e.type_id === sleepType).map((e) => ({ s: Date.parse(e.occurred_at), e: e.ended_at ? Date.parse(e.ended_at) : NaN })).filter((x) => x.s >= from && x.s < end);
  if (!sleeps.some((x) => x.s < latest) || sleeps.some((x) => !Number.isFinite(x.e))) return null;
  if (Math.max(...sleeps.map((x) => x.e)) < wake) return null;
  return Math.round(sleeps.reduce((sum, x) => sum + Math.max(0, Math.min(x.e, end) - x.s), 0) / 60_000);
}

export interface Reassurance {
  band: LeapBand;
  /** Shorter nights in a row, up to this morning. */
  nights: number;
}

/**
 * The run of shorter nights up to this morning, inside a sleep stretch, or null. `ageDays` is
 * today's age; `today` the home date. Looks back at most `back` nights (Home reads 7 days).
 */
export function reassureFor(entries: readonly EntryLike[], ageDays: number | null, today: string, tz: string, back = 6): Reassurance | null {
  if (ageDays == null || ageDays < 0) return null;
  const week = Math.floor(ageDays / 7);
  const band = BANDS.find((b) => week >= b.fromWeek && week <= b.toWeek);
  if (!band || !sleepStretch(band)) return null;
  const low = normsForAge(ageDays).nightSleepMin.low;
  let nights = 0;
  for (let i = 0; i < back; i++) {
    const min = nightMinutes(entries, addDays(today, -i), tz);
    if (min == null || min >= low) break;
    nights += 1;
  }
  return nights >= LEAST_NIGHTS ? { band, nights } : null;
}

const WORDS = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven"];

/** "Three shorter nights in a row". */
export function nightsLine(n: number): string {
  return `${WORDS[n] ?? String(n)} shorter nights in a row`;
}

/** The spec's own words for what is usual. */
export const FITS = "That fits this stretch. It usually passes.";

/** Home's slim slot: "3 shorter nights" over "Fits this stretch". */
export function nightsShort(n: number): string {
  return `${n} shorter nights`;
}
export const FITS_SHORT = "Fits this stretch";
