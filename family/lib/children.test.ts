import { test } from "node:test";
import assert from "node:assert/strict";
import { andNames, otherDue, stateLine, type DueLike } from "./children.ts";

const NOW = Date.parse("2026-12-09T10:00:00Z");
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const KIDS = [
  { id: "m", name: "Maya" },
  { id: "a", name: "Adam" },
  { id: "z", name: "Zayd" },
];

test("stateLine: fed and asleep, whole hours from six, nothing older than a day", () => {
  assert.equal(stateLine({ last_feed_at: ago(180), asleep_since: ago(40) }, NOW), "fed 3 h ago · asleep 40 min");
  assert.equal(stateLine({ last_feed_at: ago(95) }, NOW), "fed 1 h 35 min ago");
  assert.equal(stateLine({ last_feed_at: ago(400) }, NOW), "fed 7 h ago");
  assert.equal(stateLine({ last_feed_at: ago(0.5) }, NOW), "fed just now");
  assert.equal(stateLine({ last_feed_at: ago(25 * 60) }, NOW), "");
  assert.equal(stateLine({}, NOW), "");
});

test("andNames", () => {
  assert.equal(andNames([]), "");
  assert.equal(andNames(["Maya"]), "Maya");
  assert.equal(andNames(["Maya", "Adam"]), "Maya and Adam");
  assert.equal(andNames(["Maya", "Adam", "Zayd"]), "Maya, Adam and Zayd");
});

const vax = (subject_id: string, overdue: boolean, visit = "4 months"): DueLike => ({ subject_id, kind: "vaccine", label: "Vaccines", visit, due_at: ago(overdue ? 2000 : -2000), overdue });

test("one child: nothing", () => {
  assert.deepEqual(otherDue([vax("m", true)], "m", [KIDS[0]], null, NOW), { sameVisit: [], line: null });
});

test("the other child's vaccine, name first", () => {
  const r = otherDue([vax("a", false)], "m", KIDS, null, NOW);
  assert.equal(r.line?.words, "Adam: a vaccine is due");
  assert.equal(r.line?.href, "/baby/vaccines");
  assert.deepEqual(r.line?.childIds, ["a"]);
  assert.equal(otherDue([vax("a", true)], "m", KIDS, null, NOW).line?.words, "Adam: vaccine overdue");
  assert.equal(otherDue([vax("a", false), vax("z", false)], "m", KIDS, null, NOW).line?.words, "Adam and Zayd: vaccines due");
});

test("twins due the same visit join the shown child's line instead", () => {
  const shown = vax("m", false);
  const r = otherDue([shown, vax("a", false)], "m", KIDS, shown, NOW);
  assert.deepEqual(r.sameVisit, ["Adam"]);
  assert.equal(r.line, null);
});

test("a treatment counts once it is due; overdue comes first", () => {
  const later: DueLike = { subject_id: "a", kind: "treatment", label: "Vitamin D", due_at: ago(-60), overdue: false };
  assert.equal(otherDue([later], "m", KIDS, null, NOW).line, null);
  const now: DueLike = { ...later, due_at: ago(5) };
  assert.equal(otherDue([now], "m", KIDS, null, NOW).line?.words, "Adam: Vitamin D due");
  assert.equal(otherDue([now], "m", KIDS, null, NOW).line?.href, "/baby/medicine");
  const late: DueLike = { ...now, subject_id: "z", overdue: true };
  const r = otherDue([vax("a", false), late], "m", KIDS, null, NOW);
  assert.equal(r.line?.words, "Zayd: Vitamin D overdue");
  assert.equal(r.line?.overdue, true);
});

test("the shown child's own items are not repeated", () => {
  assert.equal(otherDue([vax("m", true)], "m", KIDS, null, NOW).line, null);
});

test("a shared visit hides only that visit: the other child's older overdue visit still shows", () => {
  const shown = { ...vax("m", false), visit: "6 months" };
  const sameForAdam = { ...vax("a", false), visit: "6 months" };
  const olderForAdam = { ...vax("a", true), visit: "4 months" };
  const r = otherDue([shown, sameForAdam, olderForAdam], "m", KIDS, shown, NOW);
  assert.deepEqual(r.sameVisit, ["Adam"]);
  assert.equal(r.line?.words, "Adam: vaccine overdue");
});
