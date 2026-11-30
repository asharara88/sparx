import { test } from "node:test";
import assert from "node:assert/strict";
import { eatsNow, foodDay, mealsByDay } from "./food-day.ts";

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

test("mealsByDay: only days with a meal, each food once in the order eaten", () => {
  const D = 86_400_000;
  const days = [1, 2, 3].map((n) => ({ day: `d-${n}`, fromMs: day - n * D, toMs: day - (n - 1) * D }));
  const got = mealsByDay([
    m("2026-12-09T12:00:00Z", { food: "Lentils" }),
    m("2026-12-09T08:00:00Z", { food: "Carrot" }),
    m("2026-12-09T17:00:00Z", { food: "carrot " }),
    m("2026-12-07T09:00:00Z", { food: "" }),
    m("2026-12-10T09:00:00Z", { food: "Banana" }),
  ], days);
  // A meal at midnight belongs to the day that starts then, not to the one that ends.
  assert.deepEqual(mealsByDay([m("2026-12-09T00:00:00Z", { food: "Pear" })], days).map((d) => d.day), ["d-1"]);
  assert.deepEqual(got, [
    { day: "d-1", fromMs: day - D, toMs: day, count: 3, foods: ["carrot", "lentils"] },
    { day: "d-3", fromMs: day - 3 * D, toMs: day - 2 * D, count: 1, foods: [] },
  ]);
  assert.deepEqual(mealsByDay([], days), [], "no meals, no rows");
});
