import { test } from "node:test";
import assert from "node:assert/strict";
import { feedCount, feedEnd, feedStarts, SAME_FEED_MIN } from "./feeds.ts";
import { feedSums } from "./logged.ts";
import { windowStats } from "./handover.ts";
import type { EntryRow } from "./types.ts";

const at = (hhmm: string, day = "2026-12-09") => `${day}T${hhmm}:00.000Z`;
const breast = (from: string, to: string | null, side = "Left", more: Record<string, unknown> = {}) => ({ type_id: "lana.feed", occurred_at: from, ended_at: to, payload: { method: "Breast", side, ...more } });
const bottle = (when: string, ml = 120) => ({ type_id: "lana.feed", occurred_at: when, ended_at: null, payload: { method: "Bottle", amount_ml: ml } });

test("the left side and then the right are one feed, and so is the top-up after them", () => {
  const left = breast(at("08:00"), at("08:15"));
  const right = breast(at("08:20"), at("08:35"), "Right");
  const topUp = bottle(at("08:50"), 60);
  const later = bottle(at("11:30"));
  const starts = feedStarts([later, topUp, right, left]);
  assert.deepEqual([...starts], [left, later], "in any order: the first entry of each feed");
  assert.equal(feedCount([left, right, topUp, later]), 2);
});

test("30 minutes is measured from the end of the one before, and exactly 30 still joins", () => {
  assert.equal(SAME_FEED_MIN, 30);
  // 40 minutes on the left, the right five minutes later: 45 minutes start to start, one feed.
  assert.equal(feedCount([breast(at("08:00"), at("08:40")), breast(at("08:45"), at("09:00"), "Right")]), 1);
  assert.equal(feedCount([bottle(at("12:00")), bottle(at("12:30"))]), 1, "exactly 30 minutes");
  assert.equal(feedCount([bottle(at("12:00")), bottle(at("12:31"))]), 2, "31 minutes");
  // Each is measured from the latest end so far: 0, 25 and 50 minutes are one feed.
  assert.equal(feedCount([bottle(at("12:00")), bottle(at("12:25")), bottle(at("12:50"))]), 1);
  // A short entry inside a long one does not pull the end back.
  assert.equal(feedCount([breast(at("08:00"), at("09:00")), bottle(at("08:10")), bottle(at("09:25"))]), 1);
});

test("an end the app guessed, or none at all, is the start", () => {
  const guessed = breast(at("15:00"), at("16:00"), "Left", { auto_end: true });
  assert.equal(feedEnd(guessed), Date.parse(at("15:00")));
  assert.equal(feedCount([guessed, bottle(at("15:45"))]), 2, "a bottle 45 minutes after a timer left on is another feed");
  assert.equal(feedCount([breast(at("15:00"), null), bottle(at("15:20"))]), 1, "a feed still running, and a bottle 20 minutes in");
  assert.equal(feedCount([{ payload: { method: "Bottle" } }, { payload: { method: "Bottle" } }]), 2, "entries with no time are each a feed");
  assert.equal(feedCount([]), 0);
});

test("the day's line: feeds by how they began, millilitres from every bottle", () => {
  const left = breast(at("08:00"), at("08:15"));
  const right = breast(at("08:20"), at("08:35"), "Right");
  assert.equal(feedSums([left, right]), "1 breastfeed");
  assert.equal(feedSums([left, right, bottle(at("08:50"), 60)]), "60 ml by bottle · 1 breastfeed", "a top-up is not a bottle feed of its own");
  assert.equal(feedSums([bottle(at("12:00"), 120), bottle(at("12:20"), 30), bottle(at("15:00"), 150)]), "300 ml in 2 bottles");
  assert.equal(feedSums([left, bottle(at("12:00"), 120)]), "120 ml in 1 bottle · 1 breastfeed");
  // Over midnight: with the evening's entries to go by, the bottle at 00:10 began yesterday.
  const late = bottle(at("23:50", "2026-12-08"), 100);
  const early = bottle(at("00:10"), 50);
  assert.equal(feedSums([early]), "50 ml in 1 bottle", "the day's entries alone");
  assert.equal(feedSums([early], feedStarts([late, early])), "50 ml by bottle", "with the night before");
});

test("the handover counts feeds the same way", () => {
  const rows = [breast(at("08:00"), at("08:15")), breast(at("08:20"), at("08:35"), "Right"), bottle(at("08:50"), 60), bottle(at("12:00"), 120), bottle(at("12:10"), 30)] as unknown as EntryRow[];
  const s = windowStats(rows, at("07:00"), at("13:00"));
  assert.deepEqual({ breast: s.breast, bottles: s.bottles, ml: s.ml }, { breast: 1, bottles: 1, ml: 210 });
});

test("a day of bottles each followed by the breast is not judged as bottle-only", async () => {
  const { checkDay } = await import("./norms.ts");
  const t = { breast_count: 0, bottle_count: 8, bottle_ml: 240, diapers_wet: 6, diapers_dirty: 2, sleep_min: 900, night_sleep_min: 600 };
  const ml = (x: typeof t & { breast_entries?: number }) => checkDay(x, 60, true, { feed: true, diaper: true, sleep: true }).find((r) => r.key === "ml");
  assert.equal(ml(t)?.verdict, "short", "bottles alone: 240 ml is little");
  assert.deepEqual([ml({ ...t, breast_entries: 8 })?.verdict, ml({ ...t, breast_entries: 8 })?.typical], ["ok", ""], "with breastfeeds, no usual amount");
});

test("two entries at the same instant: the lower id begins the feed, whatever order they come in", () => {
  const a = { id: "0a", ...breast(at("08:00"), null) };
  const b = { id: "0b", ...bottle(at("08:00")) };
  assert.deepEqual([...feedStarts([b, a])], [a]);
  assert.deepEqual([...feedStarts([a, b])], [a]);
});
