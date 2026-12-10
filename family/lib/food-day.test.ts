import { test } from "node:test";
import assert from "node:assert/strict";
import { eatsNow, foodDay, sameReaction } from "./food-day.ts";

const day = Date.parse("2026-12-10T00:00:00Z");
const m = (iso: string, payload: Record<string, unknown>) => ({ occurred_at: iso, payload });

test("today's meals, new foods this week (newest first, once each), allergens in the order eaten, the last reaction", () => {
  const f = foodDay([
    m("2026-12-05T08:00:00Z", { food: "Avocado", new_food: "Yes", allergen: "None", reaction: "None" }),
    m("2026-12-07T08:00:00Z", { food: "Egg", new_food: "Yes", allergen: "Egg", reaction: "Rash" }),
    m("2026-12-08T08:00:00Z", { food: "avocado", new_food: "Yes", allergen: "None", reaction: "None" }),
    m("2026-12-09T08:00:00Z", { food: "Toast", new_food: "No", allergen: "Wheat", reaction: "None" }),
    m("2026-12-10T08:00:00Z", { food: "Porridge", new_food: "No", allergen: "Milk", reaction: "None" }),
    m("2026-12-10T12:00:00Z", { food: "Banana", new_food: "Yes" }),
  ], day, day + 86_400_000);
  assert.equal(f.today, 2);
  assert.deepEqual(f.newThisWeek, ["banana", "avocado", "egg"]);
  assert.deepEqual(f.allergens, ["egg", "wheat", "milk"]);
  assert.deepEqual(f.reaction, { food: "egg", reaction: "rash", at: "2026-12-07T08:00:00Z" });
});

test("no meals: zeros and nothing to list", () => {
  assert.deepEqual(foodDay([], day, day + 86_400_000), { today: 0, newThisWeek: [], allergens: [], reaction: null });
});

test("eatsNow: the Meal type, and the age to eat or a meal already logged", () => {
  const types = [{ key: "feed" }, { key: "meal" }];
  assert.equal(eatsNow({ solids: true }, { types, last: {} }), true);
  assert.equal(eatsNow({ solids: false }, { types, last: {} }), false, "a young baby with no meal logged");
  assert.equal(eatsNow({ solids: false }, { types, last: { "lana.meal": { occurred_at: "2026-12-01T08:00:00Z" } } }), true, "a first taste before six months counts");
  assert.equal(eatsNow(null, { types, last: {} }), false, "no birth date, nothing logged");
  assert.equal(eatsNow({ solids: true }, { types: [{ key: "feed" }], last: {} }), false, "a home with the Meal type off");
  assert.equal(eatsNow({ solids: false }, { types: [{ key: "feed" }], last: { "lana.meal": {} } }), false, "the Meal type off, whatever was logged before");
});

test("a sign from the new-food watch reads at the time it was seen (lib/food/log.ts reactionTime)", () => {
  const day = Date.parse("2026-12-10T00:00:00+04:00");
  const now = Date.parse("2026-12-10T12:00:00+04:00");
  const older = { occurred_at: "2026-12-08T07:40:00+04:00", payload: { food: "Zucchini", reaction: "Rash", reaction_seen: { at: "2026-12-10T09:00:00+04:00", signs: 1 } } };
  const newer = { occurred_at: "2026-12-09T08:00:00+04:00", payload: { food: "Banana", reaction: "Vomiting" } };
  const f = foodDay([older, newer], day, day + 86_400_000, now);
  assert.deepEqual(f.reaction, { food: "zucchini", reaction: "rash", at: "2026-12-10T09:00:00+04:00" }, "the older meal's sign, seen today, is the newest reaction");
  const bad = { ...older, payload: { ...older.payload, reaction_seen: { at: "never" } } };
  assert.equal(foodDay([bad, newer], day, day + 86_400_000, now).reaction?.food, "banana", "a bad reaction_seen reads as the meal's time");
});

test("sameReaction: Home's card leaves out only the reaction its watch line says", () => {
  const today = { at: "2026-12-10T10:00:00+04:00" };
  assert.ok(sameReaction(today, "2026-12-10T06:00:00.000Z"), "the same moment, written two ways");
  assert.ok(!sameReaction(today, "2026-12-09T15:00:00.000Z"), "a watch seen yesterday does not hide today's rash after banana");
  assert.ok(!sameReaction(today, null) && !sameReaction(null, "2026-12-10T06:00:00.000Z"));
});
