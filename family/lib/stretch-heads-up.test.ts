import { test } from "node:test";
import assert from "node:assert/strict";
import { firstSentence, headsUpFor, headsUpNotice, headsUpOn, whenWords } from "./stretch-heads-up.ts";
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
