import { test } from "node:test";
import assert from "node:assert/strict";
import { LEAST_NIGHTS, nightMinutes, nightsLine, nightsShort, reassureFor, reassureOn, sleepStretch } from "./stretch-reassure.ts";
import { BANDS } from "./leaps.ts";
import { addDays, fromLocalInput } from "./time.ts";

const TZ = "Asia/Dubai";
const TODAY = "2026-12-09";
const at = (day: string, hhmm: string) => fromLocalInput(`${day}T${hhmm}`, TZ);

/** One night: asleep at `from` the evening before `morning`, up at `to` that morning. */
function night(morning: string, from: string, to: string, wakes: [string, string][] = []) {
  const prev = addDays(morning, -1);
  const start = at(from < "12:00" ? morning : prev, from);
  const pieces: { type_id: string; occurred_at: string; ended_at: string | null }[] = [];
  let s = start;
  for (const [up, back] of wakes) {
    pieces.push({ type_id: "lana.sleep", occurred_at: s, ended_at: at(morning, up) });
    s = at(morning, back);
  }
  pieces.push({ type_id: "lana.sleep", occurred_at: s, ended_at: at(morning, to) });
  return pieces;
}
const nights = (n: number, from: string, to: string, wakes: [string, string][] = []) => Array.from({ length: n }, (_, i) => night(addDays(TODAY, -i), from, to, wakes)).flat();

// 4-month sleep change: weeks 16 to 20; day 115 is in it. The usual night at 4 months starts at 9 h.
const IN_SLEEP_CHANGE = 115;

test("the sleep stretches are the tough ones whose words are about sleep, not the first week", () => {
  const weeks = BANDS.filter(sleepStretch).map((b) => b.fromWeek);
  assert.deepEqual(weeks, [13, 16, 31, 37, 49, 57, 92]);
  assert.ok(!weeks.includes(0));
  assert.ok(BANDS.filter(sleepStretch).every((b) => b.tough));
});

test("a night is counted only when fully logged, and up to 10:00", () => {
  assert.equal(nightMinutes(night(TODAY, "20:00", "06:00"), TODAY, TZ), 600);
  assert.equal(nightMinutes(night(TODAY, "20:00", "06:00", [["01:00", "02:00"]]), TODAY, TZ), 540, "an hour up at 1 am");
  assert.equal(nightMinutes([], TODAY, TZ), null, "nothing logged");
  const open = night(TODAY, "20:00", "06:00");
  open[0].ended_at = null;
  assert.equal(nightMinutes(open, TODAY, TZ), null, "a sleep still running");
  assert.equal(nightMinutes(night(TODAY, "20:00", "02:00"), TODAY, TZ), null, "no morning wake: the night was not finished in the log");
  assert.equal(nightMinutes([{ type_id: "lana.sleep", occurred_at: at(TODAY, "08:00"), ended_at: at(TODAY, "09:00") }], TODAY, TZ), null, "a morning nap is no night");
  // Up at 05:00 and back to sleep at 06:00 is one night (Codex on #216): 9 h + 2 h.
  assert.equal(nightMinutes(night(TODAY, "20:00", "08:00", [["05:00", "06:00"]]), TODAY, TZ), 660, "more sleep after 06:00 counts");
  const later = night(TODAY, "20:00", "08:00", [["05:00", "06:00"]]);
  later[1].ended_at = null;
  assert.equal(nightMinutes(later, TODAY, TZ), null, "the sleep after 06:00 still running: not finished");
});

test("interrupted nights that add up to a usual night earn nothing", () => {
  // 20:00 to 05:00 and 06:00 to 08:00: 11 hours, above the 9 h low at 4 months.
  assert.equal(reassureFor(nights(3, "20:00", "08:00", [["05:00", "06:00"]]), IN_SLEEP_CHANGE, TODAY, TZ), null);
});

test("three shorter nights in a row, inside the sleep change, earn it", () => {
  const r = reassureFor(nights(3, "21:00", "05:00"), IN_SLEEP_CHANGE, TODAY, TZ);
  assert.equal(r?.nights, 3);
  assert.equal(r?.band.fromWeek, 16);
  assert.equal(nightsLine(r!.nights), "Three shorter nights in a row");
  assert.equal(nightsShort(r!.nights), "3 shorter nights");
  assert.equal(reassureFor(nights(5, "21:00", "05:00"), IN_SLEEP_CHANGE, TODAY, TZ)?.nights, 5);
});

test("the same nights outside a sleep stretch say nothing", () => {
  const short = nights(4, "21:00", "05:00");
  const quiet = BANDS.find((b) => b.fromWeek === 21)!;
  assert.equal(reassureFor(short, quiet.fromWeek * 7 + 2, TODAY, TZ), null, "five months is quiet");
  const crying = BANDS.find((b) => b.fromWeek === 6)!;
  assert.equal(reassureFor(short, crying.fromWeek * 7 + 2, TODAY, TZ), null, "tough, but its words are about crying");
});

test("fine nights, two short ones, a gap in the log, or no age say nothing", () => {
  assert.equal(reassureFor(nights(4, "19:30", "06:30"), IN_SLEEP_CHANGE, TODAY, TZ), null, "11 h nights are fine");
  assert.equal(reassureFor(nights(LEAST_NIGHTS - 1, "21:00", "05:00"), IN_SLEEP_CHANGE, TODAY, TZ), null, "two are not a run");
  const broken = [...night(TODAY, "21:00", "05:00"), ...night(addDays(TODAY, -2), "21:00", "05:00"), ...night(addDays(TODAY, -3), "21:00", "05:00")];
  assert.equal(reassureFor(broken, IN_SLEEP_CHANGE, TODAY, TZ), null, "last night was not logged: the run is broken, not assumed");
  const lastFine = [...night(TODAY, "19:00", "06:30"), ...nights(4, "21:00", "05:00").slice(1)];
  assert.equal(reassureFor(lastFine, IN_SLEEP_CHANGE, TODAY, TZ), null, "a good night last night ends it");
  assert.equal(reassureFor(nights(3, "21:00", "05:00"), null, TODAY, TZ), null);
});

test("reassureOn: its own switch, and only where the stretch notices are on too", () => {
  // Off unless STRETCH_REASSURE is set, whatever STRETCH_HEADS_UP says.
  assert.equal(reassureOn({ STRETCH_HEADS_UP: "all" }, true), false);
  assert.equal(reassureOn({ STRETCH_HEADS_UP: "all", STRETCH_REASSURE: "off" }, true), false);
  // Needs STRETCH_HEADS_UP on as well.
  assert.equal(reassureOn({ STRETCH_REASSURE: "all" }, true), false);
  assert.equal(reassureOn({ STRETCH_HEADS_UP: "off", STRETCH_REASSURE: "all" }, true), false);
  // "platform": the first home only, even when the stretch notices are on for every home.
  assert.equal(reassureOn({ STRETCH_HEADS_UP: "all", STRETCH_REASSURE: "platform" }, true), true);
  assert.equal(reassureOn({ STRETCH_HEADS_UP: "all", STRETCH_REASSURE: "platform" }, false), false);
  // "all": every home where the stretch notices are on.
  assert.equal(reassureOn({ STRETCH_HEADS_UP: "all", STRETCH_REASSURE: "all" }, false), true);
  assert.equal(reassureOn({ STRETCH_HEADS_UP: "platform", STRETCH_REASSURE: "all" }, false), false);
  assert.equal(reassureOn({ STRETCH_HEADS_UP: "platform", STRETCH_REASSURE: "all" }, true), true);
  // ASSISTANT_OTHER_HOMES=off keeps it to the first home, as it does the stretch notices.
  assert.equal(reassureOn({ STRETCH_HEADS_UP: "all", STRETCH_REASSURE: "all", ASSISTANT_OTHER_HOMES: "off" }, false), false);
});
