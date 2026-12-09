import { test } from "node:test";
import assert from "node:assert/strict";
import { namedIn, pastToddlerLine, phoneMaySave, quickWho, sameStage, whoseQuestion, withoutNames } from "./quick-who.ts";
import { ageDays } from "../norms.ts";
import { isToddler } from "../stage.ts";

const TODAY = "2026-12-09";
const MAYA = { id: "m", name: "Maya", names: { ar: "مايا", ru: "Майя" }, birth_date: "2026-08-01" };
const ADAM = { id: "a", name: "Adam", names: { ar: "آدم", ru: "Адам" }, birth_date: "2026-08-01" };
const ZAYD = { id: "z", name: "Zayd", birth_date: "2024-06-01" }; // a toddler
const TWINS = [MAYA, ADAM];

test("one child named: saved for that child", () => {
  assert.deepEqual(quickWho(TWINS, "Adam 120 ml bottle", "bottle", "m", TODAY), { save: ADAM });
  assert.deepEqual(quickWho(TWINS, "wet diaper for adam", "diaper", "m", TODAY), { save: ADAM });
  assert.deepEqual(quickWho(TWINS, "Adam's bottle 90 ml", "bottle", "m", TODAY), { save: ADAM });
  assert.deepEqual(quickWho(TWINS, "Адам 120 мл", "bottle", "m", TODAY), { save: ADAM });
});

test("nobody named: ask, with every child (never the last or the first)", () => {
  assert.deepEqual(quickWho(TWINS, "120 ml bottle", "bottle", "m", TODAY), { ask: TWINS });
  // "Adamant" is not Adam.
  assert.deepEqual(quickWho(TWINS, "adamant 120 ml", "bottle", "m", TODAY), { ask: TWINS });
});

test("two named: the helper", () => {
  assert.deepEqual(quickWho(TWINS, "Maya and Adam 120 ml each", "bottle", "m", TODAY), { helper: true });
});

test("sleep for the child not on screen goes to the helper; on screen is saved", () => {
  assert.deepEqual(quickWho(TWINS, "Adam fell asleep", "sleep_start", "m", TODAY), { helper: true });
  assert.deepEqual(quickWho(TWINS, "Adam fell asleep", "sleep_start", "a", TODAY), { save: ADAM });
  assert.deepEqual(quickWho(TWINS, "Maya woke up", "wake", "m", TODAY), { save: MAYA });
});

test("mixed ages: only the child on screen is saved by the phone", () => {
  const kids = [MAYA, ZAYD];
  assert.equal(sameStage(kids, TODAY), false);
  assert.equal(sameStage(TWINS, TODAY), true);
  assert.deepEqual(quickWho(kids, "Zayd wet diaper", "diaper", "m", TODAY), { helper: true });
  assert.deepEqual(quickWho(kids, "Zayd wet diaper", "diaper", "z", TODAY), { save: ZAYD });
  assert.equal(phoneMaySave("bottle", ADAM, "m", TWINS, TODAY), true);
  assert.equal(phoneMaySave("bottle", ZAYD, "m", kids, TODAY), false);
});

test("names are taken out of the sentence for the plain reader", () => {
  assert.equal(withoutNames(TWINS, "Adam 120 ml bottle"), "120 ml bottle");
  assert.equal(withoutNames(TWINS, "Adam's wet diaper"), "wet diaper");
  assert.equal(withoutNames(TWINS, "adamant 120 ml"), "adamant 120 ml");
  assert.deepEqual(namedIn(TWINS, "Maya"), [MAYA]);
});

test("Whose? in the member's language", () => {
  assert.equal(whoseQuestion("en"), "Whose?");
  assert.equal(whoseQuestion("ar"), "لمن؟");
  assert.equal(whoseQuestion("ru"), "Чьё?");
  assert.equal(whoseQuestion(null), "Whose?");
});

test("the toddler line is lib/stage.ts's, day by day around the first birthday", () => {
  for (let d = 330; d <= 400; d++) {
    const birth = new Date(Date.parse(TODAY) - d * 86_400_000).toISOString().slice(0, 10);
    assert.equal(pastToddlerLine(birth, TODAY), isToddler(ageDays(birth, TODAY)), `${d} days`);
  }
});
