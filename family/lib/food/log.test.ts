/**
 * Her meal log as facts (lib/food/log.ts): what makes two meals the same food, the counts,
 * what a clean meal is, when a reaction is open and that it is on record for ever, the child
 * past the cap whose oldest reaction must not be lost, and the card's reaction line.
 * The home is in Dubai (UTC+4), so its day does not turn when UTC's does. The log is read at
 * noon on the home's today unless a test says when.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { allergenReacted, CLEAN_AFTER_DAYS, CLEAN_AFTER_HOURS, cleanMeal, foodKey, foodLog, keepReactionSeen, likeWord, reactionTime, foodMatches, foodOf, mealTitle, mealWord, reactionAfter, reactionFor, reactionLine, reactionOf, reactionWord, refusedMeal, tummyOf, type LogMeal } from "./log.ts";
import { prefill } from "./plan.ts";
import { allergenIn } from "./guide.ts";
import { addDays, fromLocalInput } from "../time.ts";

const TZ = "Asia/Dubai";
const TODAY = "2026-12-02"; // a Wednesday
/** The Meal entry's own "Allergen in it" answers (migration 5800). */
const OPTIONS = ["None", "Egg", "Peanut", "Milk", "Wheat", "Fish", "Sesame", "Tree nuts", "Soy", "Shellfish"];

let ids = 0;
/** An instant on the home's clock, `daysAgo` days before today. */
const at = (daysAgo: number, hhmm = "12:00") => fromLocalInput(`${addDays(TODAY, -daysAgo)}T${hhmm}`, TZ);
/** A meal as the sheet saves it: the three "fresh" answers at their defaults unless given. */
const meal = (daysAgo: number, hhmm: string, payload: Record<string, unknown>): LogMeal => ({ id: `m${++ids}`, occurred_at: at(daysAgo, hhmm), payload: { new_food: "No", allergen: "None", reaction: "None", ...payload } });
/** The clock the log is read at: noon on the home's today, when every meal of yesterday is 12 hours old. */
const NOW = Date.parse(at(0, "12:00"));
const log = (meals: LogMeal[], reactionRows: LogMeal[] = [], complete = true) => foodLog(meals, reactionRows, OPTIONS, TODAY, TZ, NOW, { complete });

// ---- keys ---------------------------------------------------------------------------------------

test("foodKey: lower case, trimmed, spaces joined, and no guessing", () => {
  assert.equal(foodKey("  Red  Lentil\tMash "), "red lentil mash");
  assert.equal(foodKey("Carrot"), foodKey("carrot "));
  assert.equal(foodKey("Purée"), foodKey("Purée"), "the same letters, typed on two keyboards");
  assert.notEqual(foodKey("lentil"), foodKey("lentils"), "a plural is another food");
  assert.notEqual(foodKey("carrot mash"), foodKey("mashed carrot"));
  assert.notEqual(foodKey("egg"), foodKey("eggs"));
  assert.equal(foodKey(""), "");
  assert.equal(foodKey("   "), "");
});

test("a meal's first line: the food, else the meal word, else Meal", () => {
  const row = (payload: Record<string, unknown>) => ({ occurred_at: at(0), payload });
  assert.equal(mealTitle(row({ food: " Chicken  and rice ", which: "Lunch" })), "Chicken and rice");
  assert.equal(mealTitle(row({ food: "", which: "Lunch" })), "Lunch");
  assert.equal(mealTitle(row({ which: "Snack" })), "Snack");
  assert.equal(mealTitle(row({ food: "   " })), "Meal");
  assert.equal(mealTitle(row({})), "Meal");
  assert.equal(foodOf(row({ food: 7 })), "", "only text is a food");
  assert.equal(mealWord(row({ food: "Rice" })), "");
  assert.equal(reactionOf(row({ reaction: "Rash" })), "Rash");
  for (const none of ["None", "none", "", undefined, null]) assert.equal(reactionOf(row({ reaction: none })), "", `reaction ${String(none)}`);
});

// ---- counts, first and last ---------------------------------------------------------------------

test("counts, first and last: each food and each allergen once, newest first, as last logged", () => {
  const carrot1 = meal(5, "08:00", { food: "Carrot", amount: "A few spoons" });
  const carrot2 = meal(3, "12:00", { food: "carrot ", amount: "Half a bowl" });
  const carrot3 = meal(0, "09:00", { food: "CARROT" });
  const broccoli = meal(4, "12:00", { food: "Broccoli", amount: "A taste", new_food: "Yes" });
  const egg1 = meal(4, "08:00", { food: "Scrambled egg", allergen: "Egg" });
  const egg2 = meal(2, "08:00", { food: "Omelette", allergen: "egg" });
  const toast1 = meal(2, "17:00", { food: "Toast", allergen: "Wheat" });
  const toast2 = meal(0, "08:00", { food: "Toast" });
  const lunch = meal(1, "12:30", { which: "Lunch" });
  // Handed over in no order: the select's order is not leaned on.
  const l = log([toast1, carrot3, lunch, egg1, carrot1, toast2, broccoli, egg2, carrot2]);

  assert.equal(l.meals, 9);
  assert.equal(l.complete, true);
  assert.deepEqual(l.foods.map((f) => f.food), ["CARROT", "Toast", "Omelette", "Broccoli", "Scrambled egg"], "newest first; a meal with no food is no food");
  assert.deepEqual(l.foods[0], { key: "carrot", food: "CARROT", times: 3, cleanTimes: 2, firstAt: carrot1.occurred_at, lastAt: carrot3.occurred_at, lastAmount: null, allergen: null, allergens: [], reacted: false, refused: 0, lastRefused: false, tummy: [] });
  assert.deepEqual(l.foods[3], { key: "broccoli", food: "Broccoli", times: 1, cleanTimes: 1, firstAt: broccoli.occurred_at, lastAt: broccoli.occurred_at, lastAmount: "A taste", allergen: null, allergens: [], reacted: false, refused: 0, lastRefused: false, tummy: [] });
  assert.equal(l.foods[1].allergen, null, "Toast was last logged with no allergen: as last logged, not as once logged");
  assert.equal(l.foods[2].allergen, "Egg", "spelt as the Meal entry spells it");

  assert.deepEqual(l.allergens, [
    { allergen: "Wheat", times: 1, cleanTimes: 1, firstAt: toast1.occurred_at, lastAt: toast1.occurred_at, lastCleanAt: toast1.occurred_at, reacted: false, savedWith: [{ food: "Toast", times: 1, cleanTimes: 1, firstAt: toast1.occurred_at }] },
    { allergen: "Egg", times: 2, cleanTimes: 2, firstAt: egg1.occurred_at, lastAt: egg2.occurred_at, lastCleanAt: egg2.occurred_at, reacted: false, savedWith: [{ food: "Scrambled egg", times: 1, cleanTimes: 1, firstAt: egg1.occurred_at }, { food: "Omelette", times: 1, cleanTimes: 1, firstAt: egg2.occurred_at }] },
  ]);
  assert.deepEqual(l.reactions, []);
});

test("nothing logged: an empty log, and None is never an allergen", () => {
  // `facts`: the meals read, for the new-food watch (none here).
  assert.deepEqual(log([]), { foods: [], allergens: [], reactions: [], meals: 0, complete: true, facts: [] });
  const l = log([meal(1, "12:00", { food: "Pear", allergen: "None" }), meal(2, "12:00", { food: "Rice", allergen: "none" }), meal(3, "12:00", { food: "Oats", allergen: "" })]);
  assert.deepEqual(l.allergens, []);
  assert.equal(l.foods.length, 3);
});

test("an allergen the Meal entry does not list is kept as logged; a first allergen of today is logged and not yet clean", () => {
  const l = log([meal(3, "12:00", { food: "Lupin bread", allergen: "Lupin" }), meal(0, "08:00", { food: "Peanut puffs", allergen: "Peanut" })]);
  assert.deepEqual(l.allergens.map((a) => [a.allergen, a.times, a.cleanTimes, a.lastCleanAt !== null]), [["Peanut", 1, 0, false], ["Lupin", 1, 1, true]]);
});

// ---- a clean meal -------------------------------------------------------------------------------

test("cleanMeal: reaction None and its home day before today", () => {
  assert.equal(CLEAN_AFTER_DAYS, 1);
  const clean = (m: Parameters<typeof cleanMeal>[0], today = TODAY, now = NOW) => cleanMeal(m, today, TZ, now);
  assert.equal(clean(meal(0, "08:00", { food: "Egg" })), false, "a meal of today is not clean");
  assert.equal(clean(meal(1, "08:00", { food: "Egg" })), true, "yesterday's with reaction None is");
  assert.equal(clean(meal(1, "08:00", { food: "Egg", reaction: "Rash" })), false, "yesterday's with a reaction is not");
  assert.equal(clean(meal(30, "08:00", { food: "Egg", reaction: "Other" })), false);
  assert.equal(clean({ occurred_at: at(1), payload: { food: "Egg" } }), true, "no reaction given reads as None");
  // The day is the home's, not UTC's.
  assert.equal(clean(meal(1, "23:59", { food: "Egg" })), true, "a minute before the home's midnight, read at noon");
  assert.equal(clean(meal(0, "00:00", { food: "Egg" })), false, "the home's midnight is today");
  assert.equal(clean({ occurred_at: "2026-12-01T21:00:00Z", payload: { food: "Egg", reaction: "None" } }), false, "01:00 in Dubai today is still 1 December in UTC");
  assert.equal(clean({ occurred_at: "2026-12-01T19:59:00Z", payload: { food: "Egg", reaction: "None" } }), true);
  // The same meal turns clean when the home's day does, which is 12 hours after a meal at noon.
  const m = meal(0, "12:00", { food: "Egg" });
  assert.equal(clean(m, TODAY, Date.parse(at(0, "23:59"))), false);
  assert.equal(clean(m, addDays(TODAY, 1), Date.parse(at(-1, "00:00"))), true);
  assert.equal(clean(meal(-1, "09:00", { food: "Egg" })), false, "a time ahead of today");
  assert.equal(clean({ occurred_at: "not a time", payload: { food: "Egg", reaction: "None" } }), false);
  assert.equal(clean(meal(3, "12:00", { food: "Egg" }), "soon"), false, "no day to hold it against: nothing is clean");
  assert.equal(clean(meal(3, "12:00", { food: "Egg" }), TODAY, NaN), false, "no clock to hold it against: nothing is clean");
  assert.equal(clean(meal(3, "12:00", { food: "Peas", eaten: "None" })), false, "logged with nothing eaten proves nothing");
  assert.equal(clean(meal(3, "12:00", { food: "Peas", eaten: "Some" })), true);
});

test("cleanMeal: and at least 12 hours old, a day and a night", () => {
  assert.equal(CLEAN_AFTER_HOURS, 12);
  const late = meal(1, "22:30", { food: "Egg", allergen: "Egg" });
  const readAt = (hhmm: string) => cleanMeal(late, TODAY, TZ, Date.parse(at(0, hhmm)));
  assert.equal(readAt("00:00"), false, "not clean at midnight: its day has passed, not 12 hours");
  assert.equal(readAt("08:00"), false, "22:30 yesterday, read at 08:00 today, is not clean");
  assert.equal(readAt("10:29"), false, "a minute short of 12 hours");
  assert.equal(readAt("10:30"), true, "12 hours to the minute is");
  assert.equal(readAt("11:00"), true, "read at 11:00 it is");
  assert.equal(cleanMeal(meal(1, "12:00", { food: "Egg" }), TODAY, TZ, Date.parse(at(0, "01:00"))), true, "yesterday's 12:00 meal, read at 01:00, is clean");
  assert.equal(cleanMeal(meal(1, "12:00", { food: "Egg" }), TODAY, TZ, Date.parse(at(1, "23:59"))), false, "and not on its own day, 12 hours on or not");
  // The log reads the same rule: the count of clean meals and what closes a reaction.
  const rash = meal(3, "12:00", { food: "Scrambled egg", allergen: "Egg", reaction: "Rash" });
  const again = meal(1, "22:30", { food: "Scrambled egg", allergen: "Egg" });
  const at8 = foodLog([rash, again], [], OPTIONS, TODAY, TZ, Date.parse(at(0, "08:00")), { complete: true });
  const at11 = foodLog([rash, again], [], OPTIONS, TODAY, TZ, Date.parse(at(0, "11:00")), { complete: true });
  assert.deepEqual([at8.foods[0].cleanTimes, at8.allergens[0].cleanTimes, at8.allergens[0].lastCleanAt, at8.reactions[0].open], [0, 0, null, true], "at 08:00 the late meal proves nothing yet");
  assert.deepEqual([at11.foods[0].cleanTimes, at11.allergens[0].cleanTimes, at11.allergens[0].lastCleanAt, at11.reactions[0].open], [1, 1, again.occurred_at, false], "at 11:00 it is clean, and closes the rash");
});

// ---- open, and on record ------------------------------------------------------------------------

test("a reaction stays open until a clean meal of the same food", () => {
  const rash = meal(4, "12:00", { food: "Scrambled egg", allergen: "Egg", reaction: "Rash" });
  const open = (...more: LogMeal[]) => log([rash, ...more]).reactions.find((r) => r.entryId === rash.id)?.open;

  assert.deepEqual(log([rash]).reactions, [{ entryId: rash.id, food: "Scrambled egg", allergen: "Egg", reaction: "Rash", at: rash.occurred_at, open: true, also: [] }]);
  assert.equal(open(meal(2, "12:00", { food: "Egg biscuit", allergen: "Egg" })), true, "a clean meal of the same allergen under another name does not close it");
  assert.equal(open(meal(0, "08:00", { food: "Scrambled egg", allergen: "Egg" })), true, "a meal of the same food saved today does not");
  assert.equal(open(meal(6, "12:00", { food: "Scrambled egg", allergen: "Egg" })), true, "nor one from before the reaction");
  assert.equal(open(meal(2, "12:00", { food: "Scrambled egg", allergen: "Egg", reaction: "Vomiting" })), true, "nor the same food with another reaction");
  assert.equal(open(meal(2, "12:00", { food: "Scrambled egg", allergen: "Egg", eaten: "None" })), true, "nor a plate she did not touch");
  assert.equal(open(meal(1, "12:00", { food: " scrambled  EGG " })), false, "a clean meal of the same food, yesterday, does");
  // Tomorrow, today's meal of the same food is a day old: the row may close then.
  const again = meal(0, "08:00", { food: "Scrambled egg", allergen: "Egg" });
  assert.equal(foodLog([rash, again], [], OPTIONS, addDays(TODAY, 1), TZ, Date.parse(at(-1, "12:00")), { complete: true }).reactions[0].open, false);
});

test("each reaction is open or closed by what came after it, and a meal with no food stays open", () => {
  const first = meal(6, "12:00", { food: "Yoghurt", allergen: "Milk", reaction: "Rash" });
  const fine = meal(4, "12:00", { food: "Yoghurt", allergen: "Milk" });
  const second = meal(2, "12:00", { food: "yoghurt", allergen: "Milk", reaction: "Vomiting" });
  const noFood = meal(5, "18:00", { which: "Dinner", reaction: "Swelling" });
  const later = meal(1, "18:00", { which: "Dinner" });
  const l = log([first, fine, second, noFood, later]);
  assert.deepEqual(l.reactions.map((r) => [r.entryId, r.reaction, r.open]), [[second.id, "Vomiting", true], [noFood.id, "Swelling", true], [first.id, "Rash", false]], "newest first");
  assert.equal(l.reactions[1].food, "");
  assert.equal(l.foods[0].reacted, true);
  assert.equal(l.foods[0].times, 3);
  assert.equal(l.foods[0].cleanTimes, 1);
});

test("reacted is for ever, whatever was logged since", () => {
  const rash = meal(10, "12:00", { food: "Egg", allergen: "Egg", reaction: "Rash" });
  const l = log([rash, meal(8, "12:00", { food: "Egg", allergen: "Egg" }), meal(6, "12:00", { food: "egg", allergen: "Egg" }), meal(1, "12:00", { food: "Egg", allergen: "Egg" }), meal(3, "12:00", { food: "Omelette", allergen: "Egg" }), meal(2, "12:00", { food: "Carrot" })]);
  const food = (key: string) => l.foods.find((f) => f.key === key);
  assert.equal(l.reactions.length, 1);
  assert.equal(l.reactions[0].open, false, "closed by the clean meals since");
  assert.equal(food("egg")?.reacted, true, "and still on record");
  assert.equal(food("egg")?.times, 4);
  assert.equal(l.allergens.find((a) => a.allergen === "Egg")?.reacted, true);
  assert.equal(food("omelette")?.reacted, false, "another name is another food: its own record is clear");
  assert.equal(food("carrot")?.reacted, false);
  assert.equal(reactionFor(l, " EGG ")?.entryId, rash.id);
  assert.equal(reactionFor(l, "Omelette"), null);
  assert.equal(reactionFor(l, ""), null);
  assert.equal(allergenReacted(l, "egg"), true);
  assert.equal(allergenReacted(l, "Peanut"), false);
  assert.equal(allergenReacted(l, "None"), false);
  assert.equal(allergenReacted(l, null), false);
});

// ---- past the cap -------------------------------------------------------------------------------

test("1,001 meals with a swelling on the oldest: the reaction is still listed, and one tap is still refused", () => {
  // A toddler's log: the swelling on day 1, then 1,000 meals, peanut butter among them, all with no reaction.
  const swelling = meal(400, "12:00", { food: "Peanut butter", allergen: "Peanut", reaction: "Swelling" });
  const since = Array.from({ length: 1000 }, (_, i) => meal(1 + Math.floor(i / 3), ["08:00", "12:30", "18:00"][i % 3], i % 100 === 50 ? { food: "Peanut butter", allergen: "Peanut" } : { food: ["Rice", "Chicken", "Peas"][i % 3] }));
  const all = [swelling, ...since].sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));
  assert.equal(all.length, 1001);
  // The two selects of lib/server/meals.ts: the newest 1,000, and (the first came back full) every meal with a reaction.
  const newest = all.slice(0, 1000);
  const reactionRows = all.filter((m) => m.payload.reaction !== "None");
  assert.equal(newest.includes(swelling), false, "the swelling is the one meal the cap cuts");
  assert.deepEqual(reactionRows, [swelling]);

  const l = foodLog(newest, reactionRows, OPTIONS, TODAY, TZ, NOW, { complete: false });
  assert.equal(l.meals, 1000, "the counts are of the meals read");
  assert.equal(l.complete, false);
  assert.deepEqual(l.reactions, [{ entryId: swelling.id, food: "Peanut butter", allergen: "Peanut", reaction: "Swelling", at: swelling.occurred_at, open: false, also: [] }]);
  const peanutButter = l.foods.find((f) => f.key === "peanut butter");
  assert.equal(peanutButter?.times, 10);
  assert.equal(peanutButter?.reacted, true);
  assert.equal(l.allergens.find((a) => a.allergen === "Peanut")?.reacted, true);
  assert.equal(reactionFor(l, "peanut butter")?.reaction, "Swelling");
  assert.equal(prefill({ food: "Peanut butter" }, l, null, false).oneTap, false, "logged ten times since with no reaction, and still no one tap");
  assert.equal(prefill({ food: "Rice" }, l, null, false).oneTap, true);

  // Read from the newest 1,000 alone the swelling is off the record: this is what the second select is for.
  const cut = foodLog(newest, [], OPTIONS, TODAY, TZ, NOW, { complete: false });
  assert.deepEqual(cut.reactions, []);
  assert.equal(cut.foods.find((f) => f.key === "peanut butter")?.reacted, false);

  // The same child, had she not been given it since: the food is in none of the meals read, and the reaction is still found.
  const stopped = newest.filter((m) => m.payload.food !== "Peanut butter");
  const s = foodLog(stopped, reactionRows, OPTIONS, TODAY, TZ, NOW, { complete: false });
  assert.equal(s.foods.some((f) => f.key === "peanut butter"), false, "not counted: it is in none of the meals read");
  assert.equal(s.allergens.some((a) => a.allergen === "Peanut"), false);
  assert.deepEqual(s.reactions.map((r) => [r.entryId, r.open]), [[swelling.id, true]]);
  assert.equal(reactionFor(s, "Peanut butter")?.entryId, swelling.id);
  assert.equal(allergenReacted(s, "Peanut"), true);
  assert.equal(prefill({ food: "Peanut butter" }, s, null, false).oneTap, false);

  // And a food of another name, in the meals read, last logged with that allergen: no one tap either.
  const satay = foodLog([...stopped, meal(5, "19:00", { food: "Satay noodles", allergen: "Peanut" })], reactionRows, OPTIONS, TODAY, TZ, NOW, { complete: false });
  assert.equal(satay.foods.find((f) => f.key === "satay noodles")?.reacted, false, "nothing followed the noodles themselves");
  assert.equal(satay.allergens.find((a) => a.allergen === "Peanut")?.reacted, true);
  assert.equal(prefill({ food: "Satay noodles" }, satay, null, false).oneTap, false);
});

test("a reaction both selects bring is listed once and counted once", () => {
  const rash = meal(3, "12:00", { food: "Egg", allergen: "Egg", reaction: "Rash" });
  const l = log([rash, meal(5, "12:00", { food: "Egg", allergen: "Egg" })], [rash], false);
  assert.equal(l.reactions.length, 1);
  assert.equal(l.meals, 2);
  assert.equal(l.foods[0].times, 2);
  assert.equal(l.allergens[0].times, 2);
});

// ---- the card's line ----------------------------------------------------------------------------

test("reactionLine: each reaction word, the day in words, and today", () => {
  const monday = at(2, "12:10"); // 30 November 2026
  const line = (reaction: string, food = "egg", when = monday) => reactionLine({ reaction, food, at: when }, TODAY, TZ);
  assert.equal(line("Rash"), "Rash after egg, Monday");
  assert.equal(line("Vomiting"), "Vomiting after egg, Monday");
  assert.equal(line("Swelling"), "Swelling after egg, Monday");
  assert.equal(line("Other"), "A reaction after egg, Monday");
  // The card hands them over in lower case (lib/food-day.ts), the log as typed.
  assert.equal(line("vomiting"), "Vomiting after egg, Monday");
  assert.equal(line("other"), "A reaction after egg, Monday");
  assert.equal(line("Rash", "Scrambled  Egg"), "Rash after scrambled egg, Monday");
  assert.equal(line("Rash", "a meal"), "Rash after a meal, Monday");
  assert.equal(line("Rash", ""), "Rash after a meal, Monday", "a meal logged with no food");
  // Today says today, right up to the home's midnight; the six days before say their weekday.
  assert.equal(line("Rash", "egg", at(0, "08:00")), "Rash after egg, today");
  assert.equal(line("Other", "egg", at(0, "00:00")), "A reaction after egg, today");
  assert.equal(line("Rash", "egg", at(1, "23:59")), "Rash after egg, Tuesday");
  assert.equal(line("Rash", "egg", "2026-12-01T21:00:00Z"), "Rash after egg, today", "01:00 in Dubai on the 2nd");
  assert.equal(line("Rash", "egg", at(6, "09:00")), "Rash after egg, Thursday");
  // Older than the week the card reads: the date, so "Wednesday" is never read as this week's.
  assert.equal(line("Rash", "egg", at(7, "09:00")), "Rash after egg, Wed 25 Nov");
  assert.equal(line("Rash", "egg", at(4, "09:00")), "Rash after egg, Saturday");
  assert.equal(line("Swelling", "peanut butter", at(400, "12:00")), "Swelling after peanut butter, Tue 28 Oct 2025", "another year says so");
  assert.equal(line("Rash", "egg", "not a time"), "Rash after egg");
  assert.equal(reactionLine({ reaction: "Rash", food: "egg", at: monday }, "soon", TZ), "Rash after egg", "no day to hold it against: no day is said");
  // The same words without the day, and the one word, for a row and a pill.
  assert.equal(reactionAfter({ reaction: "Swelling", food: "Peanut butter" }), "Swelling after peanut butter");
  assert.equal(reactionAfter({ reaction: "Other", food: "" }), "A reaction after a meal");
  assert.deepEqual(["Rash", "Vomiting", "Swelling", "Other", "rash", " other "].map(reactionWord), ["Rash", "Vomiting", "Swelling", "A reaction", "Rash", "A reaction"]);
});

// ---- a reaction's window, and a name that sets an allergen aside (docs/HEALTH_CLAIMS.md, P10 and P25) ----

test("a reaction logged on its own, or on a later meal, also counts against a meal that had not settled", () => {
  const egg = meal(0, "08:00", { food: "Hard-boiled egg, mashed", allergen: "Egg", new_food: "Yes" });
  // The rash as an entry of its own, with no food.
  const alone = log([meal(3, "12:00", { food: "Banana" }), egg, meal(0, "10:30", { reaction: "Rash" })]);
  assert.deepEqual(alone.reactions.map((r) => [r.food, r.also]), [["", [{ food: "Hard-boiled egg, mashed", allergen: "Egg" }]]]);
  // The rash on the next meal: the egg of that morning is named too, the banana of three days ago is not.
  const onBanana = log([meal(3, "12:00", { food: "Banana" }), egg, meal(0, "10:30", { food: "Banana", reaction: "Rash" })]);
  assert.deepEqual(onBanana.reactions[0].also, [{ food: "Hard-boiled egg, mashed", allergen: "Egg" }]);
  // What was saved stays as it was saved: the egg's own counts do not say "reacted".
  assert.equal(onBanana.allergens.find((a) => a.allergen === "Egg")?.reacted, false);
  assert.equal(onBanana.foods.find((f) => f.key === "banana")?.reacted, true);
});

test("a meal that had settled before the reaction came is not touched by it: its day over, and 12 hours old", () => {
  // Egg yesterday at 08:00 settled at midnight: a rash at 10:30 today is not after it.
  const settled = log([meal(1, "08:00", { food: "Egg", allergen: "Egg" }), meal(0, "10:30", { food: "Banana", reaction: "Rash" })]);
  assert.deepEqual(settled.reactions[0].also, []);
  // Egg yesterday at 23:30 settles at 11:30 today: a rash at 08:00 counts against it, one at 11:30 does not.
  const late = meal(1, "23:30", { food: "Egg", allergen: "Egg" });
  assert.deepEqual(log([late, meal(0, "08:00", { food: "Banana", reaction: "Rash" })]).reactions[0].also, [{ food: "Egg", allergen: "Egg" }]);
  assert.deepEqual(log([late, meal(0, "11:30", { food: "Banana", reaction: "Rash" })]).reactions[0].also, []);
  // A meal after the reaction is never one of its meals; a reaction with nothing before it has none.
  assert.deepEqual(log([meal(0, "08:00", { food: "Banana", reaction: "Rash" }), meal(0, "09:00", { food: "Egg", allergen: "Egg" })]).reactions[0].also, []);
  // With no home day to hold a meal against, nothing is read into it.
  assert.deepEqual(foodLog([meal(0, "08:00", { food: "Egg", allergen: "Egg" }), meal(0, "10:30", { reaction: "Rash" })], [], OPTIONS, "", TZ, NOW, { complete: true }).reactions[0].also, []);
});

test("each allergen keeps the foods it was saved with, for the guide to read their names", () => {
  const [yolk, oat, yog, plain] = [meal(5, "12:00", { food: "Egg yolk", allergen: "Egg" }), meal(4, "12:00", { food: "Oat milk", allergen: "Milk" }), meal(3, "12:00", { food: "Yoghurt", allergen: "Milk" }), meal(0, "09:00", { food: "Plain yoghurt", allergen: "Milk" })];
  const l = log([yolk, oat, yog, plain]);
  const egg = l.allergens.find((a) => a.allergen === "Egg");
  const milk = l.allergens.find((a) => a.allergen === "Milk");
  assert.deepEqual(egg?.savedWith, [{ food: "Egg yolk", times: 1, cleanTimes: 1, firstAt: yolk.occurred_at }]);
  // Milk: three meals of three foods, each with the day of its first meal; today's yoghurt is not clean yet. The counts stay as they were.
  assert.deepEqual(milk?.savedWith, [{ food: "Oat milk", times: 1, cleanTimes: 1, firstAt: oat.occurred_at }, { food: "Yoghurt", times: 1, cleanTimes: 1, firstAt: yog.occurred_at }, { food: "Plain yoghurt", times: 1, cleanTimes: 0, firstAt: plain.occurred_at }]);
  assert.deepEqual([milk?.times, milk?.cleanTimes], [3, 2]);
  // The same food again: one line, as last typed, counted twice. A meal with no food is "".
  const [first, second, bare] = [meal(3, "12:00", { food: "yoghurt", allergen: "Milk" }), meal(2, "12:00", { food: "Yoghurt", allergen: "Milk" }), meal(1, "12:00", { allergen: "Milk" })];
  assert.deepEqual(log([second, bare, first]).allergens[0].savedWith, [{ food: "Yoghurt", times: 2, cleanTimes: 2, firstAt: first.occurred_at }, { food: "", times: 1, cleanTimes: 1, firstAt: bare.occurred_at }]);
});

test("the meal box offers a food she has had for what is being typed", () => {
  const known = ["Zucchini day 2", "Carrot and zucchini", "Zucchini", "Carrot", "zucchini "];
  assert.deepEqual(foodMatches("zucc", known), ["Zucchini day 2", "Zucchini", "Carrot and zucchini"], "names that start with it first, then a word that does; one per food");
  assert.deepEqual(foodMatches("  ZUCC ", known, 1), ["Zucchini day 2"], "case and spaces aside, and no more than asked");
  assert.deepEqual(foodMatches("z", known), [], "one letter offers nothing");
  assert.deepEqual(foodMatches("carrot", known), [], "a food she has had, typed whole, offers nothing");
  assert.deepEqual(foodMatches("banana", known), [], "a food she has never had offers nothing");
});

test("how it went and her tummy after (migration 7145): facts on her foods, and a refusal holds nothing back", () => {
  const egg1 = meal(4, "08:00", { food: "Scrambled egg", allergen: "Egg", went: "Refused" });
  const egg2 = meal(3, "08:00", { food: "scrambled egg", allergen: "Egg", went: "Ate some", tummy: "Gas" });
  const egg3 = meal(2, "08:00", { food: "Scrambled egg", allergen: "Egg", went: "Refused", tummy: "Gas" });
  const peas = meal(1, "08:00", { food: "Peas", went: "Ate it", tummy: "Tummy ache" });
  const l = log([egg1, egg2, egg3, peas]);
  const egg = l.foods.find((f) => f.key === "scrambled egg")!;
  assert.equal(egg.refused, 2, "refused twice");
  assert.equal(egg.lastRefused, true, "and the newest was refused");
  assert.deepEqual(egg.tummy, [{ word: "Gas", times: 2 }], "gas after it twice");
  assert.equal(egg.cleanTimes, 1, "only the meal she ate counts as eaten with no reaction");
  assert.equal(l.allergens.find((a) => a.allergen === "Egg")!.cleanTimes, 1, "and for the allergen, the same");
  assert.equal(l.reactions.length, 0, "neither a refusal nor a tummy answer is a reaction");
  const p = l.foods.find((f) => f.key === "peas")!;
  assert.equal(p.refused, 0);
  assert.equal(p.lastRefused, false);
  assert.deepEqual(p.tummy, [{ word: "Tummy ache", times: 1 }]);
  assert.equal(refusedMeal(meal(0, "08:00", { went: "refused" })), true);
  assert.equal(refusedMeal(meal(0, "08:00", {})), false, "a meal saved before 7145 says nothing of how it went");
  for (const none of ["None", "none", "", undefined]) assert.equal(tummyOf(meal(0, "08:00", { tummy: none })), "", `tummy ${String(none)}`);
});

test("a refused meal never puts an allergen in her log, and a later reaction does not count against it", () => {
  const refusedEgg = meal(2, "08:00", { food: "Scrambled egg", allergen: "Egg", went: "Refused" });
  const banana = meal(2, "09:00", { food: "Banana" });
  const rash = meal(2, "10:30", { food: "Banana", reaction: "Rash" });
  const l = log([refusedEgg, banana, rash]);
  const egg = l.allergens.find((a) => a.allergen === "Egg")!;
  assert.equal(egg.times, 1, "the refused egg meal is still counted as logged");
  assert.deepEqual(egg.savedWith, [], "but no food counts as eaten with egg");
  assert.equal(allergenIn(l, "Egg"), false, "so for the guide egg is not in her log: its ideas stay held while new allergens are");
  assert.equal(egg.reacted, false);
  assert.deepEqual(l.reactions[0].also, [{ food: "Banana", allergen: null }], "the rash counts against the banana she ate, not the egg she refused");
});

// ---- a sign from the new-food watch (migration 7200) -------------------------------------------

test("reactionTime: reaction_seen.at when the meal has a reaction and it is a time from the meal to now; else the meal's", () => {
  const mealAt = at(2, "07:40");
  const seen = at(0, "09:00");
  assert.equal(reactionTime({ reaction: "Rash", reaction_seen: { at: seen, signs: 1 } }, mealAt, NOW), seen);
  assert.equal(reactionTime({ reaction: "None", reaction_seen: { at: seen, signs: 1 } }, mealAt, NOW), mealAt, "no reaction: the meal's");
  assert.equal(reactionTime({ reaction: "Rash", reaction_seen: { at: at(3), signs: 1 } }, mealAt, NOW), mealAt, "before the meal: ignored");
  assert.equal(reactionTime({ reaction: "Rash", reaction_seen: { at: at(-1), signs: 1 } }, mealAt, NOW), mealAt, "in the future: ignored");
  assert.equal(reactionTime({ reaction: "Rash", reaction_seen: { at: "not a time" } }, mealAt, NOW), mealAt, "not a time: ignored");
  assert.equal(reactionTime({ reaction: "Rash", reaction_seen: { signs: 2 } }, mealAt, NOW), mealAt, "a noted sign has no time of its own");
  assert.equal(reactionTime({ reaction: "Rash" }, mealAt, NOW), mealAt);
});

test("a sign seen today on an older meal: `at`, `also`, `open` and the order all use when it was seen", () => {
  const zucchini = meal(2, "07:40", { food: "Zucchini", reaction: "Rash", reaction_seen: { at: at(0, "09:00"), signs: 1 } });
  const egg = meal(0, "07:00", { food: "Egg", allergen: "Egg" });
  const older = meal(4, "08:00", { food: "Pear" });
  const banana = meal(1, "08:00", { food: "Banana", reaction: "Vomiting" });
  const l = log([zucchini, egg, older, banana]);
  assert.equal(l.reactions[0].entryId, zucchini.id, "newest by when it was seen");
  assert.equal(l.reactions[0].at, at(0, "09:00"));
  assert.deepEqual(l.reactions[0].also.map((m) => m.food), ["Egg"], "today's egg is held; Pear, settled days before, is not");
  assert.equal(reactionLine(l.reactions[0], TODAY, TZ), "Rash after zucchini, today", "though the meal was two days ago");
  const plain = log([meal(2, "07:40", { food: "Zucchini", reaction: "Rash" }), meal(0, "07:00", { food: "Egg" })]);
  assert.deepEqual(plain.reactions[0].also, [], "a meal with no reaction_seen reads as before");
});

test("facts: the meals read, oldest first, with refused, the reaction, its time and whether a sign is on it", () => {
  const a = meal(1, "08:00", { food: "Pear", went: "Refused" });
  const b = meal(0, "08:00", { food: "Zucchini", reaction: "Rash", reaction_seen: { at: at(0, "09:00"), signs: 1 } });
  const l = log([b, a]);
  assert.deepEqual(l.facts!.map((f) => [f.id, f.food, f.refused, f.reaction, f.signed]), [[a.id, "Pear", true, "", false], [b.id, "Zucchini", false, "Rash", true]]);
  assert.equal(l.facts![1].rt, Date.parse(at(0, "09:00")));
});

test("keepReactionSeen: the full form keeps the sign whatever the reaction became; the database drops it on None", () => {
  const before = { food: "Zucchini", reaction: "Rash", reaction_seen: { at: at(0), signs: 1 } };
  assert.deepEqual(keepReactionSeen(before, { food: "Zucchini", reaction: "Rash", amount: "A taste" }), { food: "Zucchini", reaction: "Rash", amount: "A taste", reaction_seen: { at: at(0), signs: 1 } });
  assert.deepEqual(keepReactionSeen(before, { food: "Zucchini", reaction: "Swelling" }).reaction_seen, { at: at(0), signs: 1 }, "whatever it changed to");
  assert.deepEqual(keepReactionSeen(before, { food: "Zucchini", reaction: "None" }), { food: "Zucchini", reaction: "None", reaction_seen: { at: at(0), signs: 1 } }, "kept, so the guard lets the save through and drops it itself");
  assert.deepEqual(keepReactionSeen({ food: "Pear" }, { food: "Pear", reaction: "Rash" }), { food: "Pear", reaction: "Rash" });
});

test("likeWord lives here now: one word, give or take its ending", () => {
  assert.ok(likeWord("zucchini", "zucchinis") && likeWord("strawberry", "strawberries") && likeWord("tomato", "tomatoes"));
  assert.ok(!likeWord("pea", "pear") && !likeWord("potato", "sweet"));
});
