import { test } from "node:test";
import assert from "node:assert/strict";
import { comingStretches, ownLog, THIN_LOG_DAYS, type DayLike } from "./stretch-outlook.ts";
import { addDays } from "./time.ts";

test("the coming month: the stretch she is in, and each that begins in the next 31 days", () => {
  // Day 100 is week 14, in "Three months" (weeks 13 to 15); the 4-month sleep change begins on day 112.
  const c = comingStretches(100);
  assert.equal(c[0].starts_in_days, 0);
  assert.match(c[0].title, /Three months/);
  assert.equal(c[0].ends_in_days, 12);
  assert.equal(c[1].starts_in_days, 12);
  assert.match(c[1].title, /4-month sleep change/);
  assert.ok(c.every((s) => s.starts_in_days <= 31));
  assert.deepEqual(comingStretches(null), []);
  // Before the due date (a baby born early): nothing now, only what begins in the month ahead.
  const early = comingStretches(-10);
  assert.ok(early.every((s) => s.starts_in_days > 0));
  assert.match(early[0].title, /first week/i);
});

const day = (d: string, sleepMin: number, nightMin: number, feeds: number): DayLike => ({ day: d, sleep_min: sleepMin, night_sleep_min: nightMin, nap_count: 3, night_wakes: 2, breast_count: feeds, bottle_count: 0 });

test("her last four weeks, a week at a time, against the usual range", () => {
  const to = "2026-12-09";
  const days = Array.from({ length: 28 }, (_, i) => day(addDays(to, -27 + i), i < 21 ? 14 * 60 : 12 * 60, i < 21 ? 10 * 60 : 8 * 60, 7));
  const log = ownLog(days, to, 110, false)!;
  assert.equal(log.weeks.length, 4);
  assert.equal(log.weeks[0].from, addDays(to, -27));
  assert.equal(log.weeks[3].to, to);
  assert.equal(log.weeks[0].night_sleep_h, 10);
  assert.equal(log.weeks[3].night_sleep_h, 8, "the last week's nights were shorter");
  assert.equal(log.weeks[3].feeds, 7);
  assert.ok(log.usual && log.usual.night_sleep_h[0] > 0 && log.usual.feeds[1] >= log.usual.feeds[0]);
});

test("a thin log gets the general version; a toddler gets no usual range", () => {
  const to = "2026-12-09";
  const few = Array.from({ length: THIN_LOG_DAYS - 1 }, (_, i) => day(addDays(to, -i), 600, 500, 6));
  assert.equal(ownLog(few, to, 110, false), null);
  assert.equal(ownLog([], to, 110, false), null);
  const many = Array.from({ length: 20 }, (_, i) => day(addDays(to, -i), 700, 600, 4));
  assert.equal(ownLog(many, to, 400, true)!.usual, null);
  // A day with nothing logged is not a day logged.
  const empty = Array.from({ length: 28 }, (_, i) => ({ day: addDays(to, -i), sleep_min: 0, breast_count: 0, bottle_count: 0 }));
  assert.equal(ownLog(empty, to, 110, false), null);
});
