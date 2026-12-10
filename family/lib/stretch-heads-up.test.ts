import { test } from "node:test";
import assert from "node:assert/strict";
import { catchLine, FIRSTS_TO_CATCH, firstSentence, headsUpFor, headsUpNotice, headsUpOn, noticesWanted, stretchDates, stretchEnded, stretchEndedThisWeek, stretchStarted, usualLength, whenWords } from "./stretch-heads-up.ts";
import { BANDS } from "./leaps.ts";

test("off unless switched on; the first home first, then all", () => {
  assert.equal(headsUpOn({}, true), false);
  assert.equal(headsUpOn({ STRETCH_HEADS_UP: "off" }, true), false);
  assert.equal(headsUpOn({ STRETCH_HEADS_UP: "platform" }, true), true);
  assert.equal(headsUpOn({ STRETCH_HEADS_UP: "platform" }, false), false);
  assert.equal(headsUpOn({ STRETCH_HEADS_UP: "1" }, false), false);
  assert.equal(headsUpOn({ STRETCH_HEADS_UP: "all" }, false), true);
  assert.equal(headsUpOn({ STRETCH_HEADS_UP: "ALL " }, false), true);
  assert.equal(headsUpOn({ STRETCH_HEADS_UP: "all", ASSISTANT_OTHER_HOMES: "off" }, false), false);
  assert.equal(headsUpOn({ STRETCH_HEADS_UP: "all", ASSISTANT_OTHER_HOMES: "off" }, true), true);
});

test("four days before a tough stretch, and not before or after", () => {
  // The 4-month sleep change begins on day 112.
  assert.equal(headsUpFor(107), null);
  assert.deepEqual(headsUpFor(108)?.inDays, 4);
  assert.equal(headsUpFor(108)?.band.title, "The 4-month sleep change");
  assert.equal(headsUpFor(111)?.inDays, 1);
  assert.equal(headsUpFor(112), null, "on its first day it is no longer ahead");
});

test("quiet stretches and the first week get none; no birth date gets none", () => {
  const quiet = BANDS.find((b) => !b.tough && b.fromWeek > 0)!;
  assert.equal(headsUpFor(quiet.fromWeek * 7 - 2), null);
  assert.equal(headsUpFor(0), null);
  assert.equal(headsUpFor(null), null);
  assert.equal(headsUpFor(-3), null);
  // Every tough stretch but the first week is reached once: eleven in three years.
  let n = 0;
  for (let d = 0; d <= 156 * 7; d++) if (headsUpFor(d)?.inDays === 4) n++;
  assert.equal(n, BANDS.filter((b) => b.tough && b.fromWeek > 0).length);
  assert.equal(n, 11);
});

test("the words are the calendar's", () => {
  assert.equal(whenWords(1), "tomorrow");
  assert.equal(whenWords(4), "in 4 days");
  assert.equal(firstSentence("Sleep cycles change. Rolling may start."), "Sleep cycles change.");
  assert.equal(firstSentence("Up to 2.5 hours (within normal). More."), "Up to 2.5 hours (within normal).");
  const h = headsUpFor(108)!;
  const n = headsUpNotice(h, "c1", "Lana");
  assert.equal(n.key, "stretch:c1:16");
  assert.equal(n.title, "Lana, in 4 days: The 4-month sleep change");
  assert.ok(n.body.startsWith(firstSentence(h.band.expect)) && n.body.includes(h.band.tip));
  assert.equal(n.url, "/baby/weeks?stretch=16");
});

test("step 2: a stretch is marked on its first day and the day after its last", () => {
  // The 4-month sleep change runs weeks 16 to 20: days 112 to 146.
  assert.equal(stretchStarted(111), null);
  assert.equal(stretchStarted(112)?.title, "The 4-month sleep change");
  assert.equal(stretchStarted(113), null);
  assert.equal(stretchEnded(146), null);
  assert.equal(stretchEnded(147)?.title, "The 4-month sleep change");
  assert.equal(stretchStarted(147)?.fromWeek, 21, "the next begins the same day");
  assert.equal(stretchEnded(148), null);
  assert.equal(stretchStarted(0), null, "the first week begins at birth: nothing to mark");
  assert.equal(stretchStarted(null), null);
  assert.equal(stretchEnded(null), null);
});

test("step 2: quiet stretches get moments 2 and 4 too, every one of the twenty ends once", () => {
  const quiet = BANDS.find((b) => !b.tough && b.fromWeek > 0)!;
  assert.equal(stretchStarted(quiet.fromWeek * 7)?.title, quiet.title);
  const ends = Array.from({ length: 1200 }, (_, d) => stretchEnded(d)).filter(Boolean);
  assert.equal(ends.length, BANDS.length);
  const starts = Array.from({ length: 1200 }, (_, d) => stretchStarted(d)).filter(Boolean);
  assert.equal(starts.length, BANDS.length - 1);
});

test("step 2: the Sunday card's stretch is the one that ended in the last seven days", () => {
  assert.equal(stretchEndedThisWeek(146), null, "weeks 13 to 15 ended on day 112, over a month before");
  assert.equal(stretchEndedThisWeek(147)?.fromWeek, 16);
  assert.equal(stretchEndedThisWeek(153)?.fromWeek, 16);
  assert.equal(stretchEndedThisWeek(154)?.fromWeek === 16, false);
});

test("step 2: how long it runs, the likely first, and the dates", () => {
  const sleep = BANDS.find((b) => b.fromWeek === 16)!;
  assert.equal(usualLength(sleep), "usually 5 weeks");
  assert.equal(catchLine(sleep), null);
  assert.equal(catchLine(BANDS.find((b) => b.fromWeek === 26)!), "Sitting may come: catch it with a photo.");
  assert.equal(catchLine(BANDS.find((b) => b.fromWeek === 49)!), "First steps and words may come: catch them with a photo.");
  // Each likely first is named in its own stretch's words.
  for (const [w, what] of Object.entries(FIRSTS_TO_CATCH)) {
    const b = BANDS.find((x) => x.fromWeek === Number(w))!;
    for (const word of what.toLowerCase().split(" and ")) assert.ok(b.expect.toLowerCase().includes(word.replace(/s$/, "")), `${word} in week ${w}`);
  }
  assert.deepEqual(stretchDates("2026-01-01", sleep), { from: "2026-04-23", to: "2026-05-28" });
});

test("a baby born six weeks early gets each heads-up six weeks later (step 4)", async () => {
  const { calendarFrom } = await import("./leaps.ts");
  const { ageDays } = await import("./norms.ts");
  const { addDays } = await import("./time.ts");
  const born = "2026-01-01";
  const at = (birth: string, day: string) => headsUpFor(ageDays(birth, day))?.band.fromWeek ?? null;
  const term = calendarFrom(born, { gestation: "40 weeks" })!;
  const early = calendarFrom(born, { gestation: "34 weeks" })!;
  let heard = 0;
  for (let d = 0; d < 700; d++) {
    const day = addDays(born, d);
    const t = at(term, day);
    assert.equal(at(early, addDays(day, 42)), t, `day ${d}`);
    if (t != null) heard += 1;
  }
  assert.ok(heard > 20, "the term baby hears of several stretches");
  // Before the due date she is ahead of nothing.
  assert.equal(at(early, addDays(born, 30)), null);
});

test("noticesWanted: on unless she turned stretch notices off (migration 7200)", () => {
  assert.equal(noticesWanted({ stretch_notices: true }), true);
  assert.equal(noticesWanted({}), true);
  assert.equal(noticesWanted({ stretch_notices: null }), true);
  assert.equal(noticesWanted({ stretch_notices: false }), false);
});
