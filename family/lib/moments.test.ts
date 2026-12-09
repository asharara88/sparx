import { test } from "node:test";
import assert from "node:assert/strict";
import { groupMoments, mergeByTime } from "./moments.ts";

const m = (id: string, t: string) => ({ id, taken_at: `2026-06-01T${t}:00Z` });

test("photos minutes apart are one row, newest row first", () => {
  const g = groupMoments([m("c", "10:12"), m("a", "10:00"), m("b", "10:05"), m("d", "14:00")]);
  assert.deepEqual(g.map((x) => [x.id, x.at, x.items.map((i) => i.id)]), [
    ["d", "2026-06-01T14:00:00Z", ["d"]],
    ["a", "2026-06-01T10:00:00Z", ["a", "b", "c"]],
  ]);
});

test("the gap is from one photo to the next, and a broken time is left out", () => {
  assert.equal(groupMoments([m("a", "10:00"), m("b", "10:11")]).length, 2);
  assert.equal(groupMoments([{ id: "x", taken_at: "not a time" }]).length, 0);
  assert.equal(groupMoments([]).length, 0);
});

test("the day's rows mix entries and photos by time, newest first", () => {
  const entries = [{ id: "e2", occurred_at: "2026-06-01T12:00:00Z" }, { id: "e1", occurred_at: "2026-06-01T09:00:00Z" }];
  const rows = mergeByTime(entries, groupMoments([m("p", "10:00"), m("q", "13:00")]));
  assert.deepEqual(rows.map((r) => (r.kind === "entry" ? r.entry.id : r.group.id)), ["q", "e2", "p", "e1"]);
});
