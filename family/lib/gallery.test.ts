import { test } from "node:test";
import assert from "node:assert/strict";
import { byKind, byMonth, findGroup, hearted, monthOf, photoWhat, type GalleryPhoto } from "./gallery.ts";

const tz = "Asia/Dubai";
const p = (id: string, at: string, extra: Partial<GalleryPhoto> = {}): GalleryPhoto => ({ id, path: `x/${id}.jpg`, at, ...extra });

test("by month of her life: Story's count, the latest month first, with its dates", () => {
  const photos = [
    p("a", "2026-03-20T08:00:00Z", { type: "lana.bath", label: "Bath" }),
    p("b", "2026-06-11T21:30:00Z"), // 12 Jun 01:30 in Dubai: her month 4 begins on the 12th
    p("c", "2026-06-11T18:00:00Z"), // 11 Jun 22:00 in Dubai: still month 3
  ];
  const g = byMonth(photos, "2026-03-12", tz);
  assert.deepEqual(g.map((x) => x.title), ["Month 4", "Month 3", "Month 1"]);
  assert.equal(g[0].hint, "12 Jun to 11 Jul");
  assert.deepEqual(g[1].items.map((x) => x.id), ["c"]);
  assert.equal(g[2].hint, "12 Mar to 11 Apr");
});

test("without a birth date, calendar months; before the birth, its own group", () => {
  assert.deepEqual(byMonth([p("a", "2026-03-20T08:00:00Z"), p("b", "2026-05-01T08:00:00Z")], null, tz).map((x) => x.title), ["May 2026", "March 2026"]);
  assert.deepEqual(monthOf(p("a", "2026-03-01T08:00:00Z"), "2026-03-12", tz), { key: "m0", title: "Before birth", order: 0 });
});

test("by kind: Firsts first, then the most photographed kind, then photos kept on the child alone", () => {
  const photos = [
    p("f", "2026-05-12T13:00:00Z", { type: "lana.milestone", label: "Milestone", first: true, what: "First swim" }),
    p("b1", "2026-05-10T06:00:00Z", { type: "lana.bath", label: "Bath" }),
    p("m1", "2026-05-09T06:00:00Z", { type: "lana.meal", label: "Meal" }),
    p("m2", "2026-05-11T06:00:00Z", { type: "lana.meal", label: "Meal" }),
    p("o", "2026-05-11T09:00:00Z"),
  ];
  const g = byKind(photos);
  assert.deepEqual(g.map((x) => [x.key, x.title, x.items.length]), [["firsts", "Firsts", 1], ["lana.meal", "Meal", 2], ["lana.bath", "Bath", 1], ["other", "Other photos", 1]]);
  assert.deepEqual(g[1].items.map((x) => x.id), ["m2", "m1"]);
  assert.equal(findGroup(photos, "kind", "lana.bath", null, tz)?.items[0].id, "b1");
  assert.equal(findGroup(photos, "month", "m9", "2026-03-12", tz), null);
});

test("hearts, newest first; a photo's words; a bad time is left out", () => {
  const photos = [p("a", "2026-05-10T06:00:00Z", { heart: true }), p("b", "2026-05-12T06:00:00Z", { heart: true }), p("c", "2026-05-11T06:00:00Z"), p("d", "not a time", { heart: true })];
  assert.deepEqual(hearted(photos).map((x) => x.id), ["b", "a"]);
  assert.equal(photoWhat(p("f", "2026-05-12T13:00:00Z", { first: true, what: "First swim" })), "First swim");
  assert.equal(photoWhat(p("f", "2026-05-12T13:00:00Z", { first: true })), "A first");
  assert.equal(photoWhat(p("g", "2026-05-12T13:00:00Z", { label: "Bath" })), "Bath");
  assert.equal(photoWhat(p("h", "2026-05-12T13:00:00Z")), "Photo");
});
