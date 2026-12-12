/**
 * The week's plan (lib/food/plan.ts): what is stored reads back or reads as nothing, a week
 * of rows by her age, "logged" from the log, the next planned meal, and what one tap on
 * Log it may write. The recipe case uses a made-up recipe: the real ones are in lib/food/recipes.ts, which plan.ts does not need.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { calendarMeals, changedDays, ideaDays, ideaOnto, logsRow, MEAL_WORDS, mayAdd, nextPlanned, PLAN_BABY_ROWS_MAX, PLAN_MEALS_MAX, planDone, planDoneDay, plannedNew, plannedWords, planRows, planWeek, prefill, readOf, readPlan, rowMeals, withMeal, type MealPlan, type PlanMeal, type PlanRecipe } from "./plan.ts";
import { foodLog, type LogMeal } from "./log.ts";
import { eatsNow, type MealRow } from "../food-day.ts";
import { ageInDays, isToddler, stageFor, stageOf } from "../stage.ts";
import { addDays, fromLocalInput } from "../time.ts";

const TZ = "Asia/Dubai";
const TODAY = "2026-12-02"; // a Wednesday
const OPTIONS = ["None", "Egg", "Peanut", "Milk", "Wheat", "Fish", "Sesame", "Tree nuts", "Soy", "Shellfish"];
const EMPTY: MealPlan = { v: 1, days: {} };

let ids = 0;
const at = (daysAgo: number, hhmm = "12:00") => fromLocalInput(`${addDays(TODAY, -daysAgo)}T${hhmm}`, TZ);
const meal = (daysAgo: number, hhmm: string, payload: Record<string, unknown>): LogMeal => ({ id: `m${++ids}`, occurred_at: at(daysAgo, hhmm), payload: { new_food: "No", allergen: "None", reaction: "None", ...payload } });
/** A meal of today, as the day's list holds it. */
const ate = (payload: Record<string, unknown>): MealRow => meal(0, "12:00", payload);
/** settings.meal_plan as subject_meal_plan_save writes it, beside the keys a child's settings already hold. */
const stored = (days: unknown, over: Record<string, unknown> = {}) => ({ night_from: "19:30", night_to: "06:30", meal_plan: { v: 1, days, saved_at: "2026-12-01T08:12:00Z", saved_by: "m1", ...over } });
const read = (days: unknown, recipeRows = false) => readPlan(stored(days), TODAY, { recipeRows });
/** The clock her log is read at: noon on the home's today. */
const NOW = Date.parse(at(0, "12:00"));

// ---- what is stored -----------------------------------------------------------------------------

test("a broken settings reads as no plan", () => {
  const good = { [TODAY]: [{ food: "Carrot mash" }] };
  assert.deepEqual(read(good), { v: 1, days: { [TODAY]: [{ food: "Carrot mash" }] } }, "the same days, whole, read back");
  const broken: unknown[] = [
    null, undefined, "plan", 7, true, [], {},
    { meal_plan: null }, { meal_plan: "x" }, { meal_plan: 7 }, { meal_plan: [] }, { meal_plan: [{ v: 1, days: good }] },
    { meal_plan: { days: good } }, { meal_plan: { v: 2, days: good } }, { meal_plan: { v: "1", days: good } },
    { meal_plan: { v: 1 } }, { meal_plan: { v: 1, days: null } }, { meal_plan: { v: 1, days: "x" } }, { meal_plan: { v: 1, days: [[{ food: "Carrot mash" }]] } },
  ];
  for (const settings of broken) assert.deepEqual(readPlan(settings, TODAY, { recipeRows: true }), EMPTY, JSON.stringify(settings) ?? "undefined");
  for (const today of ["", "today", "2026-12-32", "02/12/2026"]) assert.deepEqual(readPlan(stored(good), today, { recipeRows: true }), EMPTY, `today "${today}"`);
});

test("a broken day or meal reads as nothing, and what is good beside it is kept", () => {
  const days: [string, unknown][] = [
    ["a key that is no date", { tomorrow: [{ food: "Pear" }] }],
    ["a 13th month", { "2026-13-01": [{ food: "Pear" }] }],
    ["a 32nd day", { "2026-12-32": [{ food: "Pear" }] }],
    ["a day that is no list", { [TODAY]: { food: "Pear" } }],
    ["a day that is text", { [TODAY]: "Pear" }],
    ["a cleared day", { [TODAY]: null }],
    ["an empty day", { [TODAY]: [] }],
    ["a meal that is text", { [TODAY]: ["Pear"] }],
    ["a meal that is null", { [TODAY]: [null] }],
    ["a meal that is a list", { [TODAY]: [["Pear"]] }],
    ["no food", { [TODAY]: [{ which: "Lunch" }] }],
    ["an empty food", { [TODAY]: [{ food: "" }] }],
    ["a food of spaces", { [TODAY]: [{ food: "   " }] }],
    ["a food that is no text", { [TODAY]: [{ food: 7 }] }],
    ["81 characters", { [TODAY]: [{ food: "x".repeat(81) }] }],
    ["a recipe id with a capital", { [TODAY]: [{ food: "Pear", recipe: "Pear-mash" }] }],
    ["a recipe id that is no text", { [TODAY]: [{ food: "Pear", recipe: 7 }] }],
    ["allergen None", { [TODAY]: [{ food: "Pear", allergen: "None" }] }],
    ["an empty allergen", { [TODAY]: [{ food: "Pear", allergen: " " }] }],
    ["an allergen that is no text", { [TODAY]: [{ food: "Pear", allergen: ["Egg"] }] }],
    ["a meal word that is not one of the three", { [TODAY]: [{ food: "Pear", which: "Snack" }] }],
    ["a meal word in lower case", { [TODAY]: [{ food: "Pear", which: "lunch" }] }],
  ];
  for (const [why, d] of days) assert.deepEqual(read(d, true), EMPTY, why);
  // One broken meal does not take the day with it, nor one broken day the week.
  assert.deepEqual(read({ [TODAY]: [{ food: 7 }, { food: "Pear" }, "x"], tomorrow: [{ food: "Rice" }], [addDays(TODAY, 2)]: [{ food: "Rice" }] }, true), { v: 1, days: { [TODAY]: [{ food: "Pear" }], [addDays(TODAY, 2)]: [{ food: "Rice" }] } });
});

test("a good meal reads back with its four parts, trimmed, in the order of the day, four at most", () => {
  const plan = read({ [TODAY]: [
    { food: "  Pasta ", which: "Dinner" },
    { food: "Banana" },
    { food: "Toast fingers", allergen: " Wheat ", which: "Breakfast", note: "for Wafa" },
    { food: "Test mash", recipe: "test-mash", which: "Lunch" },
    { food: "A fifth" },
  ] }, true);
  assert.deepEqual(plan.days[TODAY], [
    { food: "Toast fingers", allergen: "Wheat", which: "Breakfast" },
    { food: "Test mash", recipe: "test-mash", which: "Lunch" },
    { food: "Pasta", which: "Dinner" },
    { food: "Banana" },
  ], "Breakfast, Lunch, Dinner, then the rest as stored; a key that is not one of the four is not read");
  assert.deepEqual(read({ [TODAY]: [{ food: "x".repeat(80) }] }).days[TODAY], [{ food: "x".repeat(80) }], "80 characters is a food");
  assert.deepEqual(read({ [TODAY]: [{ food: "🥕".repeat(80) }] }).days[TODAY], [{ food: "🥕".repeat(80) }], "counted as the database counts them, by character");
  assert.deepEqual(read({ [TODAY]: [{ food: "Pear", recipe: null, allergen: null, which: null }] }).days[TODAY], [{ food: "Pear" }]);
  // A baby's two meals stay in the order a parent put them.
  assert.deepEqual(read({ [TODAY]: [{ food: "Pear" }, { food: "Carrot mash" }] }).days[TODAY], [{ food: "Pear" }, { food: "Carrot mash" }]);
});

test("days before today are not shown", () => {
  const plan = read({ [addDays(TODAY, -3)]: [{ food: "Old" }], [addDays(TODAY, -1)]: [{ food: "Yesterday" }], [TODAY]: [{ food: "Carrot mash" }], [addDays(TODAY, 1)]: [{ food: "Pear" }], [addDays(TODAY, 7)]: [{ food: "Next week" }] });
  assert.deepEqual(Object.keys(plan.days), [TODAY, addDays(TODAY, 1), addDays(TODAY, 7)]);
  const week = planWeek(plan, TODAY, 1, false);
  assert.deepEqual(week.map((d) => d.date), [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(TODAY, i)), "seven days, today first");
  assert.deepEqual(week.map((d) => d.rows[0].meal?.food ?? null), ["Carrot mash", "Pear", null, null, null, null, null], "the eighth day waits its turn");
  // Tomorrow, today's row is gone and the week has moved on.
  const next = readPlan(stored({ [TODAY]: [{ food: "Carrot mash" }], [addDays(TODAY, 1)]: [{ food: "Pear" }] }), addDays(TODAY, 1), { recipeRows: false });
  assert.deepEqual(planWeek(next, addDays(TODAY, 1), 1, false).map((d) => d.rows[0].meal?.food ?? null), ["Pear", null, null, null, null, null, null]);
  assert.deepEqual(planWeek(plan, "today", 1, false), [], "no day to start from");
});

// ---- rows a day ---------------------------------------------------------------------------------

// The days a month turns, as lib/stage.ts counts months (30.4375 days): 7 months is day 214, 10 is
// day 305, 12 is day 366 (where isToddler turns). Each "less a day" is the day before.
const M7 = 214;
const M10 = 305;
const M12 = 366;

test("rows a day by age: 1 to start, 2 from 7 months, 3 from 10 months, 3 with the meal words from 12 months", () => {
  assert.deepEqual([isToddler(M12 - 1), isToddler(M12)], [false, true], "12 months is the day stage.ts makes her a toddler");
  assert.deepEqual([stageOf(273).band, stageOf(274).band], ["6-9", "9-12"], "and months are counted as stage.ts counts them");
  const cases: [string, number | null, number, boolean][] = [
    ["167 days", 167, 1, false],
    ["168 days", 168, 1, false],
    ["7 months less a day", M7 - 1, 1, false],
    ["7 months", M7, 2, false],
    ["10 months less a day", M10 - 1, 2, false],
    ["10 months", M10, 3, false],
    ["12 months less a day", M12 - 1, 3, false],
    ["12 months", M12, 3, true],
    ["24 months", 731, 3, true],
    ["no birth date", null, 1, false],
  ];
  for (const [name, age, rows, toddler] of cases) {
    assert.equal(planRows(age), rows, name);
    const stage = age === null ? stageFor(null, Date.parse(at(0)), TZ) : stageOf(age);
    assert.equal(stage.toddler, toddler, `${name}: her stage`);
    const week = planWeek(EMPTY, TODAY, planRows(age), stage.toddler);
    assert.equal(week.length, 7);
    for (const d of week) assert.deepEqual(d.rows, Array.from({ length: rows }, (_, i) => ({ which: toddler ? MEAL_WORDS[i] : null, meal: null })), `${name}, ${d.date}`);
  }
  for (const age of [-3, NaN, Infinity]) assert.equal(planRows(age), 1, `${age}`);
  // From a birth date on the home's calendar, as the page reads it: 7 months on the day stage.ts says.
  const born = addDays(TODAY, -M7);
  assert.equal(planRows(ageInDays(born, Date.parse(at(0, "00:00")), TZ)), 2, "7 months from the home's midnight");
  assert.equal(planRows(ageInDays(born, Date.parse(at(1, "23:59")), TZ)), 1, "a minute before it, 7 months less a day");
  assert.equal(planRows(ageInDays(null, Date.parse(at(0)), TZ)), 1);
});

test("a parent may still add a meal up to 3 a day under 12 months, 4 after", () => {
  assert.equal(PLAN_BABY_ROWS_MAX, 3);
  // The rows a day holds when "Add another meal" goes: the day filled one meal at a time.
  const most = (age: number) => {
    const toddler = stageOf(age).toddler;
    for (let k = 0; k <= PLAN_MEALS_MAX; k++) {
      const meals: PlanMeal[] = Array.from({ length: k }, (_, i) => ({ food: `Food ${i + 1}`, ...(toddler && i < MEAL_WORDS.length ? { which: MEAL_WORDS[i] } : {}) }));
      const day = planWeek({ v: 1, days: k > 0 ? { [TODAY]: meals } : {} }, TODAY, planRows(age), toddler)[0];
      if (!mayAdd(day, toddler)) return day.rows.length;
    }
    return -1;
  };
  assert.deepEqual([168, M7 - 1, M7, M10, M12 - 1, M12].map(most), [3, 3, 3, 3, 3, 4]);
});

test("one row a day, not a crash, for a baby of 150 days with a meal logged and for a child with no birth date", () => {
  const types = [{ key: "feed" }, { key: "meal" }];
  const logged = { types, last: { "lana.meal": { occurred_at: at(1) } } };
  // 150 days: not yet of the age to eat, so her stage has no meals; Meals opens because one was logged.
  const baby = stageOf(150);
  assert.equal(baby.meals, null);
  assert.equal(eatsNow(baby, logged), true);
  assert.equal(planRows(150), 1);
  // No birth date: the stage is taken as 120 days, and the plan has one row.
  const unknown = stageFor(null, Date.parse(at(0)), TZ);
  assert.equal(unknown.meals, null);
  assert.equal(eatsNow(unknown, logged), true);
  assert.equal(planRows(null), 1);
  for (const [stage, rows] of [[baby, planRows(150)], [unknown, planRows(null)]] as const) {
    const week = planWeek(read({ [addDays(TODAY, 2)]: [{ food: "Pear" }] }), TODAY, rows, stage.toddler);
    assert.deepEqual(week.map((d) => d.rows), [0, 1, 2, 3, 4, 5, 6].map((i) => [{ which: null, meal: i === 2 ? { food: "Pear" } : null }]));
  }
  // A number that is no number of rows is one row.
  for (const perDay of [0, -2, NaN, Infinity]) assert.equal(planWeek(EMPTY, TODAY, perDay, false)[0].rows.length, 1, `perDay ${perDay}`);
  assert.equal(planWeek(EMPTY, TODAY, 2.9, false)[0].rows.length, 2);
  assert.equal(planWeek(EMPTY, TODAY, 9, false)[0].rows.length, 4, "never more rows than a day can hold");
});

test("a parent's added meals show too, under 12 months in the order stored", () => {
  const plan = read({ [TODAY]: [{ food: "Pear" }, { food: "Carrot mash" }], [addDays(TODAY, 1)]: [{ food: "Rice" }] });
  const one = planWeek(plan, TODAY, 1, false);
  assert.deepEqual(one[0].rows, [{ which: null, meal: { food: "Pear" } }, { which: null, meal: { food: "Carrot mash" } }], "one row a day, and the one she added");
  assert.deepEqual(one[1].rows, [{ which: null, meal: { food: "Rice" } }]);
  const two = planWeek(plan, TODAY, 2, false);
  assert.deepEqual(two[1].rows, [{ which: null, meal: { food: "Rice" } }, { which: null, meal: null }], "two rows a day, one still empty");
  // A meal word stored for a baby is not shown as one: under 12 months no meal word shows.
  const worded = planWeek(read({ [TODAY]: [{ food: "Pear", which: "Lunch" }] }), TODAY, 1, false);
  assert.deepEqual(worded[0].rows, [{ which: null, meal: { food: "Pear", which: "Lunch" } }]);
});

test("from 12 months the rows are Breakfast, Lunch and Dinner, and no meal is put under a word nobody chose", () => {
  const plan = read({
    [TODAY]: [{ food: "Pasta", which: "Dinner" }, { food: "Banana" }, { food: "Porridge", which: "Breakfast" }],
    [addDays(TODAY, 1)]: [{ food: "Rice", which: "Lunch" }, { food: "Soup", which: "Lunch" }],
    // Planned before her first birthday, with no meal word.
    [addDays(TODAY, 2)]: [{ food: "Carrot mash" }],
  });
  const week = planWeek(plan, TODAY, 3, true);
  assert.deepEqual(week[0].rows, [
    { which: "Breakfast", meal: { food: "Porridge", which: "Breakfast" } },
    { which: "Lunch", meal: null },
    { which: "Dinner", meal: { food: "Pasta", which: "Dinner" } },
    { which: null, meal: { food: "Banana" } },
  ]);
  assert.deepEqual(week[1].rows, [
    { which: "Breakfast", meal: null },
    { which: "Lunch", meal: { food: "Rice", which: "Lunch" } },
    { which: "Dinner", meal: null },
    { which: "Lunch", meal: { food: "Soup", which: "Lunch" } },
  ]);
  assert.deepEqual(week[2].rows.map((r) => [r.which, r.meal?.food ?? null]), [["Breakfast", null], ["Lunch", null], ["Dinner", null], [null, "Carrot mash"]]);
  assert.deepEqual(week[3].rows.map((r) => r.which), ["Breakfast", "Lunch", "Dinner"]);
  assert.equal(plannedWords({ food: "Chicken and rice", which: "Lunch" }, true), "Lunch · Chicken and rice");
  assert.equal(plannedWords({ food: "Banana" }, true), "Banana");
  assert.equal(plannedWords({ food: "Pear", which: "Lunch" }, false), "Pear", "under 12 months no meal word shows");
});

test("from 12 months, a day planned before with two or three meals keeps to four rows, and every row on it can be filled", () => {
  const before = read({ [TODAY]: [{ food: "Carrot mash" }, { food: "Banana" }, { food: "Lentils" }], [addDays(TODAY, 1)]: [{ food: "Pear" }, { food: "Rice" }] });
  const week = planWeek(before, TODAY, 3, true);
  assert.deepEqual(week[0].rows.map((r) => [r.which, r.meal?.food ?? null]), [["Breakfast", null], [null, "Carrot mash"], [null, "Banana"], [null, "Lentils"]]);
  assert.deepEqual(week[1].rows.map((r) => [r.which, r.meal?.food ?? null]), [["Breakfast", null], ["Lunch", null], [null, "Pear"], [null, "Rice"]]);
  assert.equal(mayAdd(week[0], true), false);
  assert.equal(mayAdd(week[1], true), false);
  for (const first of week.slice(0, 2)) {
    // Fill each empty row, one save at a time, as a parent would: no save holds more than the function takes.
    let day = first;
    for (let i = day.rows.findIndex((r) => !r.meal); i >= 0; i = day.rows.findIndex((r) => !r.meal)) {
      const meals = withMeal(day, i, { food: "Toast" });
      assert.ok(meals.length <= PLAN_MEALS_MAX, `${day.date}: ${meals.length} meals`);
      day = planWeek(read({ [day.date]: meals }), TODAY, 3, true).find((d) => d.date === day.date) ?? day;
    }
    assert.equal(day.rows.length, PLAN_MEALS_MAX);
  }
  // A meal cleared gives a word row back.
  const cleared = planWeek(read({ [TODAY]: withMeal(week[0], 1, null) }), TODAY, 3, true)[0];
  assert.deepEqual(cleared.rows.map((r) => [r.which, r.meal?.food ?? null]), [["Breakfast", null], ["Lunch", null], [null, "Banana"], [null, "Lentils"]]);
});

test("setting one row gives the whole day to save, and a day takes only so many meals", () => {
  const baby = planWeek(read({ [TODAY]: [{ food: "Pear" }] }), TODAY, 2, false)[0];
  assert.deepEqual(withMeal(baby, 1, { food: "Carrot mash" }), [{ food: "Pear" }, { food: "Carrot mash" }]);
  assert.deepEqual(withMeal(baby, 0, { food: "Rice" }), [{ food: "Rice" }]);
  assert.deepEqual(withMeal(baby, 0, null), [], "the last meal cleared: an empty list clears the day");
  assert.deepEqual(withMeal(baby, 2, { food: "Banana" }), [{ food: "Pear" }, { food: "Banana" }], "add another meal");
  assert.deepEqual(withMeal(baby, 2, null), [{ food: "Pear" }]);
  assert.equal(mayAdd(baby, false), true, "two rows: a third may come");
  assert.equal(mayAdd(planWeek(read({ [TODAY]: [{ food: "Pear" }, { food: "Rice" }, { food: "Peas" }] }), TODAY, 2, false)[0], false), false, "three is the most under 12 months");
  assert.equal(mayAdd(planWeek(EMPTY, TODAY, 1, false)[0], false), true);

  const toddler = planWeek(read({ [TODAY]: [{ food: "Pasta", which: "Dinner" }] }), TODAY, 3, true)[0];
  assert.deepEqual(withMeal(toddler, 1, { food: "Chicken and rice" }), [{ food: "Chicken and rice", which: "Lunch" }, { food: "Pasta", which: "Dinner" }], "the row gives the meal its word");
  assert.deepEqual(withMeal(toddler, 0, { food: "Porridge", which: "Dinner" }), [{ food: "Porridge", which: "Breakfast" }, { food: "Pasta", which: "Dinner" }], "the row's word, whatever came with the meal");
  assert.deepEqual(withMeal(toddler, 2, null), []);
  assert.deepEqual(withMeal(toddler, 3, { food: "Banana" }), [{ food: "Pasta", which: "Dinner" }, { food: "Banana" }]);
  assert.equal(mayAdd(toddler, true), true, "three rows: a fourth may come");
  assert.equal(mayAdd(planWeek(read({ [TODAY]: [{ food: "Pasta", which: "Dinner" }, { food: "Banana" }] }), TODAY, 3, true)[0], true), false, "four is what the function takes");
  // What is saved reads back as the same rows.
  const saved = planWeek(read({ [TODAY]: withMeal(toddler, 1, { food: "Chicken and rice" }) }), TODAY, 3, true)[0];
  assert.deepEqual(saved.rows.map((r) => [r.which, r.meal?.food ?? null]), [["Breakfast", null], ["Lunch", "Chicken and rice"], ["Dinner", "Pasta"]]);
});

// ---- "Plan it", on an idea's page ---------------------------------------------------------------

const AN_IDEA: PlanMeal = { food: "Test mash", recipe: "test-mash" };
const on = (n: number) => addDays(TODAY, n);

test("Plan it, the seven days for one idea: planned where a day holds it by its id or under its name, full where no meal fits, free elsewhere", () => {
  const plan = read(
    {
      [on(-1)]: [{ food: "Test mash", recipe: "test-mash" }],
      [on(0)]: [{ food: "Carrot" }],
      [on(1)]: [{ food: "Test mash", recipe: "test-mash" }],
      [on(2)]: [{ food: "test  MASH" }],
      [on(3)]: [{ food: "Pear" }, { food: "Banana" }, { food: "Avocado" }],
      [on(4)]: [{ food: "Other mash", recipe: "other-mash" }, { food: "Rice" }],
      [on(5)]: [{ food: "Renamed since", recipe: "test-mash" }],
    },
    true,
  );
  const days = ideaDays(plan, TODAY, 1, false, AN_IDEA);
  assert.deepEqual(days.map((d) => d.date), [0, 1, 2, 3, 4, 5, 6].map(on), "seven days, today first, none before it");
  assert.deepEqual(days.map((d) => d.state), ["free", "planned", "planned", "full", "free", "planned", "free"]);
  assert.deepEqual(days[0].meals, [{ food: "Carrot" }], "a day's meals as stored");
  assert.deepEqual(days[4].meals, [{ food: "Other mash", recipe: "other-mash" }, { food: "Rice" }], "in the order stored, another idea's row among them");
  assert.deepEqual(days[6].meals, [], "an empty day");
  // A day with an empty row is free whatever it holds; one with every row filled is free only while a meal may be added.
  assert.deepEqual(ideaDays(read({ [on(0)]: [{ food: "Pear" }, { food: "Rice" }] }, true), TODAY, 3, false, AN_IDEA)[0].state, "free");
  assert.deepEqual(ideaDays(read({ [on(0)]: [{ food: "Pear" }, { food: "Rice" }, { food: "Peas" }] }, true), TODAY, 3, false, AN_IDEA)[0].state, "full", "three is the most under 12 months");
  const four = [{ food: "Porridge", which: "Breakfast" }, { food: "Soup", which: "Lunch" }, { food: "Pasta", which: "Dinner" }, { food: "Banana" }];
  assert.deepEqual(ideaDays(read({ [on(0)]: four.slice(0, 3) }, true), TODAY, 3, true, AN_IDEA)[0].state, "free", "from 12 months a fourth may come");
  assert.deepEqual(ideaDays(read({ [on(0)]: four }, true), TODAY, 3, true, AN_IDEA)[0].state, "full", "four is what the function takes");
  // An idea told only by its name (a row typed by hand) is found by name alone.
  assert.deepEqual(ideaDays(plan, TODAY, 1, false, { food: "Carrot" }).map((d) => d.state)[0], "planned");
  assert.deepEqual(ideaDays(plan, "not a day", 1, false, AN_IDEA), [], "no days without the home's date");
});

test("Plan it, a tap on a day: the idea goes after the meals of the week as just read, and a day that no longer takes it saves nothing", () => {
  // The week when the idea's page opened, and the week now: the other parent planned three days since.
  const opened = ideaDays(read({ [on(0)]: [{ food: "Carrot" }] }, true), TODAY, 1, false, AN_IDEA);
  const now = ideaDays(read({ [on(0)]: [{ food: "Carrot" }], [on(2)]: [{ food: "Banana" }], [on(3)]: [{ food: "Test mash", recipe: "test-mash" }], [on(4)]: [{ food: "Pear" }, { food: "Rice" }, { food: "Peas" }] }, true), TODAY, 1, false, AN_IDEA);
  assert.deepEqual(opened.map((d) => d.state), Array(7).fill("free"), "every day could be tapped on the page as it opened");
  assert.deepEqual(ideaOnto(now, on(2), AN_IDEA), [{ food: "Banana" }, AN_IDEA], "her meal stays and the idea goes after it");
  assert.deepEqual(ideaOnto(opened, on(2), AN_IDEA), [AN_IDEA], "the page's own days would send the idea alone and replace her meal: why a tap reads again");
  assert.equal(ideaOnto(now, on(3), AN_IDEA), null, "the day took the idea meanwhile");
  assert.equal(ideaOnto(now, on(4), AN_IDEA), null, "the day filled up meanwhile");
  assert.equal(ideaOnto(now, on(-1), AN_IDEA), null, "the day passed");
  assert.equal(ideaOnto(now, on(7), AN_IDEA), null, "a day past the seven");
  assert.equal(ideaOnto([], on(1), AN_IDEA), null);
  assert.deepEqual(ideaOnto(now, on(0), AN_IDEA), [{ food: "Carrot" }, AN_IDEA]);
  assert.deepEqual(ideaOnto(now, on(6), AN_IDEA), [AN_IDEA], "an empty day");
  assert.deepEqual(now[0].meals, [{ food: "Carrot" }], "the week read is not changed by it");
  // Every part of a stored meal goes back: another idea's id, an allergen, a meal word.
  const mixed = [{ food: "Hard-boiled egg, mashed", recipe: "egg-hard-boiled", allergen: "Egg" }, { food: "Toast fingers", allergen: "Wheat" }, { food: "Pear" }];
  assert.deepEqual(ideaOnto(ideaDays(read({ [on(1)]: mixed }, true), TODAY, 3, false, AN_IDEA), on(1), AN_IDEA), null, "three is the most under 12 months");
  assert.deepEqual(ideaOnto(ideaDays(read({ [on(1)]: mixed.slice(0, 2) }, true), TODAY, 3, false, AN_IDEA), on(1), AN_IDEA), [...mixed.slice(0, 2), AN_IDEA]);
  const worded = [{ food: "Porridge", which: "Breakfast" }, { food: "Fish pie", allergen: "Fish", which: "Dinner" }];
  assert.deepEqual(ideaOnto(ideaDays(read({ [on(1)]: worded }, true), TODAY, 3, true, AN_IDEA), on(1), AN_IDEA), [...worded, AN_IDEA], "from 12 months, with their meal words");
  // Whatever the day stores, a tap either saves nothing or sends every stored meal of it (as stored, in the order of the day), then the idea, and never more than the function takes.
  const meals: PlanMeal[] = [{ food: "Pear" }, { food: "Rice", allergen: "Wheat" }, { food: "Peas", which: "Lunch" }, { food: "Banana", recipe: "banana-test" }, { food: "Test mash" }, { food: "Fish flakes", allergen: "Fish", which: "Dinner" }, { food: "Oats", which: "Breakfast" }];
  for (let k = 0; k < 400; k++) {
    const toddler = k % 2 === 1;
    // A baby's meals carry no meal word (the plan screen never gives one before 12 months).
    const stored = Array.from({ length: k % 5 }, (_, i) => meals[(k + i * 3) % meals.length]).map((m) => (toddler ? m : { ...m, which: undefined })).map((m) => JSON.parse(JSON.stringify(m)) as PlanMeal);
    const week = ideaDays(read({ [on(1)]: stored }, true), TODAY, 1 + (k % 3), toddler, AN_IDEA);
    const sent = ideaOnto(week, on(1), AN_IDEA);
    const inOrder = toddler ? [...stored].sort((a, b) => rankOf(a) - rankOf(b)) : stored;
    if (sent === null) {
      assert.ok(stored.some((m) => m.food === "Test mash") || stored.length >= (toddler ? PLAN_MEALS_MAX : PLAN_BABY_ROWS_MAX), `${k}: refused though the day takes it: ${JSON.stringify(stored)}`);
    } else {
      assert.deepEqual(sent, [...inOrder, AN_IDEA], `${k}: ${JSON.stringify(stored)}`);
      assert.ok(sent.length <= PLAN_MEALS_MAX, `${k}: ${sent.length} meals`);
    }
  }
});

// ---- two parents, one day: a save is checked against the plan read again -----------------------

test("a save from the plan screen, checked: a day the other parent changed since the page drew it is named, with what it holds now", () => {
  const drawn = planWeek(read({ [on(0)]: [{ food: "Carrot" }], [on(1)]: [{ food: "Pear" }], [on(3)]: [{ food: "Rice", allergen: "Wheat" }] }), TODAY, 1, false);
  const seen = (n: number) => ({ [on(n)]: rowMeals(drawn[n]) });
  assert.deepEqual(rowMeals(drawn[1]), [{ food: "Pear" }], "a day's meals in row order");
  assert.deepEqual(rowMeals(drawn[2]), [], "an empty day");
  // Nothing changed: the save may go.
  const same = read({ [on(0)]: [{ food: "Carrot" }], [on(1)]: [{ food: "Pear" }], [on(3)]: [{ food: "Rice", allergen: "Wheat" }] });
  for (const n of [0, 1, 2, 3, 6]) assert.deepEqual(changedDays(same, TODAY, 1, false, seen(n)), {}, `day ${n} as it was`);
  // Every way the other parent can change a day is a change; a day not asked about is not looked at.
  const cases: [string, unknown, number, PlanMeal[]][] = [
    ["planned an empty day", [{ food: "Avocado" }], 2, [{ food: "Avocado" }]],
    ["changed the food", [{ food: "Banana" }], 1, [{ food: "Banana" }]],
    ["changed only its case", [{ food: "pear" }], 1, [{ food: "pear" }]],
    ["cleared the day", null, 1, []],
    ["added a meal", [{ food: "Pear" }, { food: "Oats" }], 1, [{ food: "Pear" }, { food: "Oats" }]],
    ["gave it an allergen", [{ food: "Pear", allergen: "Milk" }], 1, [{ food: "Pear", allergen: "Milk" }]],
    ["changed the allergen", [{ food: "Rice", allergen: "Soy" }], 3, [{ food: "Rice", allergen: "Soy" }]],
    ["took the allergen off", [{ food: "Rice" }], 3, [{ food: "Rice" }]],
  ];
  for (const [what, day, n, now] of cases) {
    const plan = read({ [on(0)]: [{ food: "Carrot" }], [on(1)]: [{ food: "Pear" }], [on(3)]: [{ food: "Rice", allergen: "Wheat" }], ...(day ? { [on(n)]: day } : { [on(n)]: [] }) });
    assert.deepEqual(changedDays(plan, TODAY, 1, false, seen(n)), { [on(n)]: now }, what);
    const other = n === 0 ? 6 : 0;
    assert.deepEqual(changedDays(plan, TODAY, 1, false, seen(other)), {}, `${what}: another day's save is not stopped by it`);
  }
  // An idea, from 12 months a meal word and the order of the rows count too.
  const idea = read({ [on(1)]: [{ food: "Test mash" }] }, true);
  assert.deepEqual(changedDays(read({ [on(1)]: [{ food: "Test mash", recipe: "test-mash" }] }, true), TODAY, 1, false, { [on(1)]: rowMeals(planWeek(idea, TODAY, 1, false)[1]) }), { [on(1)]: [{ food: "Test mash", recipe: "test-mash" }] }, "the same name, now from an idea");
  const worded = planWeek(read({ [on(1)]: [{ food: "Soup", which: "Lunch" }] }), TODAY, 3, true)[1];
  assert.deepEqual(changedDays(read({ [on(1)]: [{ food: "Soup", which: "Dinner" }] }), TODAY, 3, true, { [on(1)]: rowMeals(worded) }), { [on(1)]: [{ food: "Soup", which: "Dinner" }] }, "moved to another meal");
  const two = planWeek(read({ [on(1)]: [{ food: "Pear" }, { food: "Oats" }] }), TODAY, 1, false)[1];
  assert.deepEqual(changedDays(read({ [on(1)]: [{ food: "Oats" }, { food: "Pear" }] }), TODAY, 1, false, { [on(1)]: rowMeals(two) }), { [on(1)]: [{ food: "Oats" }, { food: "Pear" }] }, "the same meals in other rows");
  // "Use these" asks about the whole week: a change on a day it does not fill stops it too.
  const week = Object.fromEntries(drawn.map((d) => [d.date, rowMeals(d)]));
  assert.deepEqual(changedDays(read({ [on(0)]: [{ food: "Carrot" }], [on(1)]: [{ food: "Pear" }], [on(3)]: [{ food: "Rice", allergen: "Wheat" }], [on(5)]: [{ food: "Egg", allergen: "Egg" }] }), TODAY, 1, false, week), { [on(5)]: [{ food: "Egg", allergen: "Egg" }] });
  assert.deepEqual(changedDays(same, TODAY, 1, false, week), {});
  // A row the page did not show (an idea's, where the page reads none) is not compared, as it was not seen.
  assert.deepEqual(changedDays(read({ [on(1)]: [{ food: "Pear" }, { food: "Test mash", recipe: "test-mash" }] }, false), TODAY, 1, false, seen(1)), {});
  // Spaces at either end are the database's to trim, not a change; a day that has passed is empty.
  assert.deepEqual(changedDays(same, TODAY, 1, false, { [on(1)]: [{ food: " Pear " }] }), {});
  assert.deepEqual(changedDays(same, TODAY, 1, false, { [on(-1)]: [{ food: "Pear" }] }), { [on(-1)]: [] });
  // A baby's day with meal words from before her birth date was put right: this phone shows it in the order it sent it, the database reads it back with the worded meal first. Not a change.
  const sent = [{ food: "Oats" }, { food: "Rice", which: "Dinner" as const }];
  assert.deepEqual(rowMeals(planWeek(read({ [on(1)]: sent }), TODAY, 2, false)[1]), [{ food: "Rice", which: "Dinner" }, { food: "Oats" }], "read back with the worded meal first");
  assert.deepEqual(changedDays(read({ [on(1)]: sent }), TODAY, 2, false, { [on(1)]: rowMeals(planWeek({ v: 1, days: { [on(1)]: sent } }, TODAY, 2, false)[1]) }), {});
});

test("what a save says it read: each day as the child's row held it, untouched, and null for a day that held nothing", () => {
  // As stored: a day the phone shows tidied (a recipe row hidden, meals in another order, a past
  // day, a key with spaces) goes back exactly as the reading held it, for the database compares it so.
  const days = {
    [on(0)]: [{ food: "Carrot" }],
    [on(1)]: [{ food: "Oats" }, { food: "Rice", which: "Dinner" }],
    [on(2)]: [{ food: "Pear" }, { food: "Test mash", recipe: "test-mash" }],
    [on(-1)]: [{ food: "Porridge" }],
    [on(4)]: [],
    [on(5)]: null,
  };
  const settings = { night_from: "19:00", meal_plan: { v: 1, days, saved_at: "2026-12-06T10:00:00Z" } };
  assert.deepEqual(readOf(settings, [on(0), on(1), on(2), on(-1)]), { [on(0)]: days[on(0)], [on(1)]: days[on(1)], [on(2)]: days[on(2)], [on(-1)]: days[on(-1)] });
  assert.equal(readOf(settings, [on(1)])[on(1)], days[on(1)], "the very value read, not a copy made from it");
  assert.deepEqual(readOf(settings, [on(3), on(4), on(5)]), { [on(3)]: null, [on(4)]: [], [on(5)]: null }, "a day with no key is null; an empty list and a null are sent as they are");
  assert.deepEqual(readOf(settings, new Set([on(0), on(0)])), { [on(0)]: days[on(0)] }, "each day once");
  assert.deepEqual(readOf(settings, []), {});
  // Anything malformed above the days reads as no plan: every day null, and nothing throws.
  for (const bad of [null, undefined, "plan", 5, [], { meal_plan: null }, { meal_plan: [] }, { meal_plan: { v: 1 } }, { meal_plan: { v: 1, days: [] } }, { meal_plan: { v: 1, days: "x" } }]) {
    assert.deepEqual(readOf(bad, [on(0), on(1)]), { [on(0)]: null, [on(1)]: null }, JSON.stringify(bad) ?? "undefined");
  }
  // A key only the prototype has is not a day.
  assert.deepEqual(readOf({ meal_plan: { v: 1, days: {} } }, ["toString"]), { toString: null });
});

test("a save from the plan screen, checked: whatever a day holds, a page that drew it, or a save built on it, finds it unchanged", () => {
  const meals: PlanMeal[] = [{ food: "Pear" }, { food: "Rice", allergen: "Wheat" }, { food: "Peas", which: "Lunch" }, { food: "Banana", recipe: "banana-test" }, { food: "Test mash" }, { food: "Fish flakes", allergen: "Fish", which: "Dinner" }, { food: "Oats", which: "Breakfast" }];
  for (let k = 0; k < 400; k++) {
    const toddler = k % 2 === 1;
    const perDay = 1 + (k % 3);
    // A baby's day may hold meal words too: planned while her birth date read 12 months or more, before it was put right.
    const stored = Array.from({ length: k % 5 }, (_, i) => meals[(k + i * 3) % meals.length]).map((m) => (toddler || k % 4 === 0 ? m : { ...m, which: undefined })).map((m) => JSON.parse(JSON.stringify(m)) as PlanMeal);
    const plan = read({ [on(1)]: stored }, true);
    const day = planWeek(plan, TODAY, perDay, toddler)[1];
    assert.deepEqual(changedDays(plan, TODAY, perDay, toddler, { [on(1)]: rowMeals(day) }), {}, `${k}: the page that drew it: ${JSON.stringify(stored)}`);
    // A second tap on the same day goes after the first and is checked against it: what the first saved reads back as what it sent.
    // (A meal is added only where the day may take one, as the sheet offers it.)
    for (let row = 0; row < day.rows.length + (mayAdd(day, toddler) ? 1 : 0); row++) {
      for (const meal of [{ food: "Avocado" }, null]) {
        const sent = withMeal(day, row, meal);
        const back = read({ [on(1)]: sent }, true);
        const shown = planWeek({ v: 1, days: sent.length > 0 ? { [on(1)]: sent } : {} }, on(1), perDay, toddler)[0];
        assert.deepEqual(changedDays(back, TODAY, perDay, toddler, { [on(1)]: rowMeals(shown) }), {}, `${k}, row ${row}, ${meal ? "set" : "cleared"}: ${JSON.stringify(sent)}`);
      }
    }
  }
});

/** A meal's place in a day from 12 months, as readPlan orders a day: Breakfast, Lunch, Dinner, then the meals with no word, each group in the order stored. */
const rankOf = (m: PlanMeal) => (m.which ? MEAL_WORDS.indexOf(m.which) : MEAL_WORDS.length);

// ---- logged -------------------------------------------------------------------------------------

test("logged by key, by meal word, and by a meal with no food and the same meal word", () => {
  // By key: the same food, however it was typed.
  assert.equal(planDone({ food: "Carrot mash" }, [ate({ food: " carrot  MASH " })]), true);
  assert.equal(planDone({ food: "Carrot mash" }, [ate({ food: "Carrot" })]), false, "another food");
  assert.equal(planDone({ food: "Carrot mash" }, [ate({ food: "Mashed carrot" })]), false, "no guessing");
  assert.equal(planDone({ food: "Carrot mash" }, []), false);
  assert.equal(planDone({ food: "Carrot mash" }, [ate({ food: "Pear" }), ate({ food: "Carrot mash", reaction: "Rash" })]), true, "logged is logged, whatever followed");
  // By meal word: the same food, and the same word where both have one.
  const lunch: PlanMeal = { food: "Chicken and rice", which: "Lunch" };
  assert.equal(planDone(lunch, [ate({ food: "Chicken and rice", which: "Lunch" })]), true);
  assert.equal(planDone(lunch, [ate({ food: "Chicken and rice", which: "Dinner" })]), false, "the same food at dinner is not lunch");
  assert.equal(planDone(lunch, [ate({ food: "chicken and rice" })]), true, "a meal logged with no meal word");
  assert.equal(planDone({ food: "Chicken and rice" }, [ate({ food: "Chicken and rice", which: "Dinner" })]), true, "a planned meal with no meal word");
  // By a meal with no food and the same meal word.
  assert.equal(planDone(lunch, [ate({ which: "Lunch" })]), true, "Lunch · Chicken and rice logged as just Lunch is logged");
  assert.equal(planDone(lunch, [ate({ food: "", which: "Lunch" })]), true);
  assert.equal(planDone(lunch, [ate({ which: "Dinner" })]), false);
  assert.equal(planDone(lunch, [ate({ food: "Soup", which: "Lunch" })]), false, "lunch was something else: that food is logged, this one is not");
  assert.equal(planDone({ food: "Chicken and rice" }, [ate({ which: "Lunch" })]), false, "no word to go by");
  assert.equal(planDone(lunch, [ate({})]), false, "a meal with no food and no word says nothing");
});

test("one logged meal stands for one planned meal", () => {
  const rice: PlanMeal = { food: "Rice" };
  assert.deepEqual(planDoneDay([rice, rice], [ate({ food: "Rice" })]), [true, false], "planned twice, logged once");
  assert.deepEqual(planDoneDay([rice, rice], [ate({ food: "Rice" }), ate({ food: "rice" })]), [true, true]);
  assert.deepEqual(planDoneDay([rice], [ate({ food: "Rice" }), ate({ food: "Rice" })]), [true]);
  assert.deepEqual(planDoneDay([rice, null, { food: "Pear" }], [ate({ food: "Pear" })]), [false, false, true], "an empty row is never logged");
  assert.deepEqual(planDoneDay([], [ate({ food: "Pear" })]), []);
  const lunch: PlanMeal = { food: "Rice", which: "Lunch" };
  const dinner: PlanMeal = { food: "Rice", which: "Dinner" };
  assert.deepEqual(planDoneDay([lunch, dinner], [ate({ food: "Rice" })]), [true, false], "the earlier row's");
  assert.deepEqual(planDoneDay([lunch, dinner], [ate({ food: "Rice", which: "Dinner" })]), [false, true], "the word says which");
  assert.deepEqual(planDoneDay([lunch, dinner], [ate({ food: "Rice" }), ate({ which: "Lunch" })]), [true, true], "the wordless rice may stand for dinner, so both are logged");
  assert.deepEqual(planDoneDay([lunch, dinner], [ate({ which: "Lunch" }), ate({ which: "Lunch" })]), [true, false]);
});

test("a row offers to log only a meal the plan would count for it", () => {
  const planned: PlanMeal[] = [{ food: "Pasta", which: "Lunch" }, { food: "Pasta", which: "Dinner" }, { food: "Banana" }];
  // A meal saved with no word counts for the first Pasta that waits: Dinner's would tick Lunch off.
  assert.deepEqual([0, 1, 2].map((i) => logsRow(planned, [], i, false)), [true, false, true]);
  // Saved with its word (the Meal entry asks which meal, one tap): each row counts its own.
  assert.deepEqual([0, 1, 2].map((i) => logsRow(planned, [], i, true)), [true, true, true]);
  // Once Lunch is logged, Dinner's turn comes; a logged row offers nothing.
  const lunch = ate({ food: "Pasta" });
  assert.deepEqual([0, 1, 2].map((i) => logsRow(planned, [lunch], i, false)), [false, true, true]);
  assert.deepEqual([0, 1, 2].map((i) => logsRow(planned, [lunch, ate({ food: "Pasta" }), ate({ food: "banana" })], i, false)), [false, false, false]);
  assert.equal(logsRow([null, { food: "Pear" }], [], 0, false), false, "an empty row offers nothing");
});

test("the next planned meal is the first of today's not logged yet", () => {
  const plan = read({ [TODAY]: [{ food: "Porridge" }, { food: "Carrot mash" }], [addDays(TODAY, 1)]: [{ food: "Pear" }] });
  assert.deepEqual(nextPlanned(plan, TODAY, []), { food: "Porridge" });
  assert.deepEqual(nextPlanned(plan, TODAY, [ate({ food: "porridge" })]), { food: "Carrot mash" });
  assert.deepEqual(nextPlanned(plan, TODAY, [ate({ food: "Carrot mash" })]), { food: "Porridge" });
  assert.equal(nextPlanned(plan, TODAY, [ate({ food: "Carrot mash" }), ate({ food: "Porridge" })]), null, "all of it logged");
  assert.equal(nextPlanned(plan, addDays(TODAY, 2), []), null, "nothing planned that day");
  assert.equal(nextPlanned(EMPTY, TODAY, []), null);
  assert.equal(nextPlanned(plan, "__proto__", []), null, "a day that is no day");
  // A toddler's day goes Breakfast, Lunch, Dinner, in whatever order it was stored.
  const toddler = read({ [TODAY]: [{ food: "Pasta", which: "Dinner" }, { food: "Porridge", which: "Breakfast" }, { food: "Rice", which: "Lunch" }] });
  assert.deepEqual(nextPlanned(toddler, TODAY, []), { food: "Porridge", which: "Breakfast" });
  assert.deepEqual(nextPlanned(toddler, TODAY, [ate({ which: "Breakfast" })]), { food: "Rice", which: "Lunch" });
  assert.deepEqual(nextPlanned(toddler, TODAY, [ate({ which: "Breakfast" }), ate({ food: "Rice" })]), { food: "Pasta", which: "Dinner" });
  // The same food twice a day: after one is logged the other still waits.
  const twice = read({ [TODAY]: [{ food: "Lentil mash" }, { food: "Lentil mash" }] });
  assert.deepEqual(nextPlanned(twice, TODAY, [ate({ food: "Lentil mash" })]), { food: "Lentil mash" });
  assert.equal(nextPlanned(twice, TODAY, [ate({ food: "Lentil mash" }), ate({ food: "Lentil mash" })]), null);
});

// ---- rows that hold a recipe id -----------------------------------------------------------------

test("with recipeRows false a row with a recipe id is dropped, and nextPlanned passes over it", () => {
  const days = {
    [TODAY]: [{ food: "Test mash", recipe: "test-mash" }, { food: "Pear" }],
    [addDays(TODAY, 1)]: [{ food: "Other test mash", recipe: "other-test-mash", allergen: "Fish" }],
    [addDays(TODAY, 2)]: [{ food: "Rice" }],
  };
  const off = read(days, false);
  assert.deepEqual(off, { v: 1, days: { [TODAY]: [{ food: "Pear" }], [addDays(TODAY, 2)]: [{ food: "Rice" }] } });
  assert.deepEqual(nextPlanned(off, TODAY, []), { food: "Pear" });
  assert.equal(nextPlanned(off, TODAY, [ate({ food: "Pear" })]), null);
  assert.deepEqual(planWeek(off, TODAY, 1, false).slice(0, 3).map((d) => d.rows.map((r) => r.meal?.food ?? null)), [["Pear"], [null], ["Rice"]], "the dropped row's day reads as nothing planned");
  assert.equal(/mash|recipe/i.test(JSON.stringify(off)), false, "nothing of a dropped row is left to send to the phone");
  // The stored row stays: read with recipeRows true it is back, first in its day.
  const on = read(days, true);
  assert.deepEqual(on.days[TODAY], [{ food: "Test mash", recipe: "test-mash" }, { food: "Pear" }]);
  assert.deepEqual(on.days[addDays(TODAY, 1)], [{ food: "Other test mash", recipe: "other-test-mash", allergen: "Fish" }]);
  assert.deepEqual(nextPlanned(on, TODAY, []), { food: "Test mash", recipe: "test-mash" });
  // A parent who plans that day by hand saves what is on screen: the dropped row is not kept.
  assert.deepEqual(withMeal(planWeek(off, TODAY, 1, false)[0], 0, { food: "Banana" }), [{ food: "Banana" }]);
});

// ---- Log it -------------------------------------------------------------------------------------

/** Her log: carrot and toast, a recipe's title once, an egg rash that egg was logged after, an omelette before it, a strawberry rash and strawberry since. */
const LOG = foodLog([
  meal(8, "12:00", { food: "Omelette", allergen: "Egg" }),
  meal(7, "17:00", { food: "Strawberry", reaction: "Rash" }),
  meal(3, "17:00", { food: "strawberry" }),
  meal(6, "12:00", { food: "Carrot", new_food: "Yes" }),
  meal(5, "12:00", { food: "carrot", amount: "A taste" }),
  meal(5, "08:00", { food: "Toast", allergen: "Wheat" }),
  meal(4, "08:00", { food: "Egg", allergen: "Egg", reaction: "Rash" }),
  meal(3, "12:00", { food: "Test mash", allergen: "Fish", new_food: "Yes" }),
  meal(2, "08:00", { food: "Egg", allergen: "Egg" }),
  meal(0, "08:00", { food: "Pear", new_food: "Yes" }),
], [], OPTIONS, TODAY, TZ, NOW, { complete: true });
/** A made-up recipe: its title and its one allergen are all Log it reads. */
const TEST_MASH: PlanRecipe = { title: "Test mash", allergen: "Fish" };

test("the pill New: not logged under this name, and never said past the cap", () => {
  assert.equal(plannedNew({ food: "Mango" }, LOG), true);
  assert.equal(plannedNew({ food: "Carrots" }, LOG), true, "typed another way: not logged under this name");
  assert.equal(plannedNew({ food: " carrot " }, LOG), false);
  assert.equal(plannedNew({ food: "Pear" }, LOG), false, "logged this morning");
  assert.equal(plannedNew({ food: "Egg" }, LOG), false);
  assert.equal(plannedNew({ food: "Mango" }, { ...LOG, complete: false }), false, "her older meals were not read: nothing is called new");
  assert.equal(plannedNew({ food: "Mango" }, foodLog([], [], OPTIONS, TODAY, TZ, NOW, { complete: true })), true, "an empty log");
});

test("prefill, case 1: a food already in her log under this name is one tap, written as last logged", () => {
  assert.deepEqual(prefill({ food: "Carrot" }, LOG, null, false), { food: "Carrot", allergen: "None", isNew: false, oneTap: true });
  assert.deepEqual(prefill({ food: " CARROT" }, LOG, null, false), { food: " CARROT", allergen: "None", isNew: false, oneTap: true }, "food as planned, found by its key");
  assert.deepEqual(prefill({ food: "Toast" }, LOG, null, false), { food: "Toast", allergen: "Wheat", isNew: false, oneTap: true }, "the allergen as last logged with it");
  assert.deepEqual(prefill({ food: "Pear" }, LOG, null, false), { food: "Pear", allergen: "None", isNew: false, oneTap: true }, "first logged this morning: it is in her log");
  assert.deepEqual(prefill({ food: "Test mash", recipe: "test-mash" }, LOG, TEST_MASH, false), { food: "Test mash", allergen: "Fish", isNew: false, oneTap: true }, "a recipe's title counts once it was logged");
  // The planned meal word goes along; whether it is written is the caller's to ask of the home's Meal entry.
  assert.deepEqual(prefill({ food: "Carrot", which: "Lunch" }, LOG, null, false), { food: "Carrot", allergen: "None", isNew: false, oneTap: true, which: "Lunch" });
});

test("prefill, case 2: a recipe whose title is not in her log yet opens the sheet with the food, its allergen and First time", () => {
  assert.deepEqual(prefill({ food: "Other test mash", recipe: "other-test-mash" }, LOG, { title: "Other test mash", allergen: "Sesame" }, false), { food: "Other test mash", allergen: "Sesame", isNew: true, oneTap: false });
  assert.deepEqual(prefill({ food: "Plain test mash", recipe: "plain-test-mash" }, LOG, { title: "Plain test mash", allergen: null }, false), { food: "Plain test mash", allergen: "None", isNew: true, oneTap: false }, "a first-time recipe is never one tap, allergen or none");
  // Past the cap "not in the meals read" is not "not logged": First time is left for the person.
  const cut = { ...LOG, complete: false };
  assert.equal(prefill({ food: "Other test mash", recipe: "other-test-mash" }, cut, { title: "Other test mash", allergen: null }, false).isNew, false);
});

test("prefill, case 3: a food typed by hand and never logged opens the sheet with the food, and a row's own allergen reaches the sheet", () => {
  assert.deepEqual(prefill({ food: "Mango" }, LOG, null, false), { food: "Mango", allergen: "None", isNew: false, oneTap: false }, "First time is the person's to tap");
  assert.deepEqual(prefill({ food: "Toast fingers", allergen: "Wheat" }, LOG, null, false), { food: "Toast fingers", allergen: "Wheat", isNew: false, oneTap: false });
  assert.deepEqual(prefill({ food: "Carrots" }, LOG, null, false), { food: "Carrots", allergen: "None", isNew: false, oneTap: false }, "typed another way is another food");
  assert.deepEqual(prefill({ food: "Mango" }, foodLog([], [], OPTIONS, TODAY, TZ, NOW, { complete: true }), null, false), { food: "Mango", allergen: "None", isNew: false, oneTap: false }, "an empty log");
  // The row's own allergen comes before the recipe's and before what was last logged.
  assert.equal(prefill({ food: "Test mash", recipe: "test-mash", allergen: "Milk" }, LOG, TEST_MASH, false).allergen, "Milk");
  // An allergen the food was not last logged with is never saved by one tap: the sheet shows it.
  assert.deepEqual(prefill({ food: "Carrot", allergen: "Wheat" }, LOG, null, false), { food: "Carrot", allergen: "Wheat", isNew: false, oneTap: false });
  assert.deepEqual(prefill({ food: "Toast", allergen: "Wheat" }, LOG, null, false), { food: "Toast", allergen: "Wheat", isNew: false, oneTap: true }, "the one it was last logged with is");
  assert.equal(prefill({ food: "Carrot", recipe: "carrot-test" }, LOG, { title: "Carrot", allergen: "Milk" }, false).oneTap, false, "nor the recipe's, where the log has none");
});

test("prefill, case 4: a food with a reaction on record, or a held recipe, opens the sheet and is never one tap", () => {
  assert.deepEqual(LOG.reactions.map((r) => [r.food, r.open]), [["Egg", false], ["Strawberry", false]], "both were logged again since, with no reaction");
  assert.deepEqual(prefill({ food: "Egg" }, LOG, null, false), { food: "Egg", allergen: "Egg", isNew: false, oneTap: false }, "on record means ever");
  assert.deepEqual(prefill({ food: "Strawberry" }, LOG, null, false), { food: "Strawberry", allergen: "None", isNew: false, oneTap: false }, "a food with no allergen, the same");
  assert.deepEqual(prefill({ food: "Omelette" }, LOG, null, false), { food: "Omelette", allergen: "Egg", isNew: false, oneTap: false }, "logged with no reaction itself, and it would be saved with an allergen that has one");
  assert.deepEqual(prefill({ food: "Meringue", allergen: "Egg" }, LOG, null, false), { food: "Meringue", allergen: "Egg", isNew: false, oneTap: false });
  // A recipe the caller holds (blocked by a reaction, or an allergen recipe while the health card has a note).
  assert.deepEqual(prefill({ food: "Test mash", recipe: "test-mash" }, LOG, TEST_MASH, true), { food: "Test mash", allergen: "Fish", isNew: false, oneTap: false }, "logged before, and still the sheet");
  assert.deepEqual(prefill({ food: "Other test mash", recipe: "other-test-mash" }, LOG, { title: "Other test mash", allergen: "Sesame" }, true), { food: "Other test mash", allergen: "Sesame", isNew: false, oneTap: false });
  assert.equal(prefill({ food: "Carrot" }, LOG, null, true).oneTap, false);
  assert.equal(prefill({ food: "Egg test mash", recipe: "egg-test-mash" }, LOG, { title: "Egg test mash", allergen: "Egg" }, false).isNew, false, "an allergen with a reaction on record: nothing but the food and the allergen is filled in");
});

// ---- the Calendar (calendarMeals) ---------------------------------------------------------------
// The Calendar shows the plan's next seven days, read on every load from the stored plan, in the
// plan screen's order and words. It is handed words only: never the stored plan.

const CAL_TODAY = "2026-12-04"; // a Friday
const BABY = { recipeRows: false, ageDays: 181, toddler: false }; // one row a day
const TODDLER = { recipeRows: false, ageDays: 730, toddler: true }; // Breakfast, Lunch, Dinner
const cal = (days: unknown, opts: { recipeRows: boolean; ageDays: number | null; toddler: boolean } = BABY) => calendarMeals(stored(days), CAL_TODAY, opts);
/** Every plan the Calendar's tests below read, with how it is read: the sync guard runs them all. */
const CAL_FIXTURES: [unknown, { recipeRows: boolean; ageDays: number | null; toddler: boolean }][] = [];
const seen = (days: unknown, opts: { recipeRows: boolean; ageDays: number | null; toddler: boolean } = BABY) => {
  CAL_FIXTURES.push([stored(days), opts]);
  return cal(days, opts);
};

test("the Calendar, 1: no plan, or one that is not a plan, is no meal on any day", () => {
  for (const settings of [{}, null, undefined, { meal_plan: "x" }, { meal_plan: { v: 2, days: {} } }, { meal_plan: { v: 2, days: { [CAL_TODAY]: [{ food: "Pear" }] } } }]) {
    assert.deepEqual(calendarMeals(settings, CAL_TODAY, BABY), [], JSON.stringify(settings) ?? "undefined");
  }
  assert.deepEqual(seen({}), [], "a plan with no day");
  assert.deepEqual(calendarMeals(stored({ [CAL_TODAY]: [{ food: "Pear" }] }), "today", BABY), [], "a today that is no date");
});

test("the Calendar, 2: only today and the six days after it, in date order", () => {
  const days = { "2026-12-11": [{ food: "Pear" }], "2026-12-10": [{ food: "Rice" }], "2026-12-03": [{ food: "Plum" }], "2026-12-04": [{ food: "Carrot" }] };
  assert.deepEqual(seen(days), [{ date: "2026-12-04", meals: ["Carrot"] }, { date: "2026-12-10", meals: ["Rice"] }], "yesterday has passed and +7 is next week's");
});

test("the Calendar, 3: a baby's meals in the order stored, whatever her rows a day", () => {
  assert.deepEqual(seen({ "2026-12-05": [{ food: "Banana" }, { food: "Lentils" }] }), [{ date: "2026-12-05", meals: ["Banana", "Lentils"] }], "one row a day, a meal added");
  assert.equal(planRows(250), 2);
  assert.deepEqual(seen({ "2026-12-05": [{ food: "Pear" }, { food: "Oats" }, { food: "Plum" }] }, { ...BABY, ageDays: 250 }), [{ date: "2026-12-05", meals: ["Pear", "Oats", "Plum"] }], "two rows a day, three meals");
});

test("the Calendar, 4: from 12 months the meal word comes first, in the order of the day", () => {
  const days = { [CAL_TODAY]: [{ food: "Soup" }, { food: "Pasta", which: "Dinner" }, { food: "Oats", which: "Breakfast" }] };
  assert.deepEqual(seen(days, TODDLER), [{ date: CAL_TODAY, meals: ["Breakfast · Oats", "Dinner · Pasta", "Soup"] }]);
});

test("the Calendar, 5: rows by her age as the plan screen counts them, not one a day", () => {
  // Two meals under one word. The plan screen lays the day out with planRows (3 rows from 10
  // months), so Dinner's row comes before the second Lunch. Read with one row a day (perDay 1),
  // Breakfast's row would be the only word row and the rest would follow as stored: Rice, Soup,
  // Fish. The Calendar must say the day as the plan screen does.
  const days = { [CAL_TODAY]: [{ food: "Rice", which: "Lunch" }, { food: "Soup", which: "Lunch" }, { food: "Oats", which: "Breakfast" }, { food: "Fish", which: "Dinner" }] };
  assert.deepEqual(seen(days, TODDLER), [{ date: CAL_TODAY, meals: ["Breakfast · Oats", "Lunch · Rice", "Dinner · Fish", "Lunch · Soup"] }]);
  const one = planWeek(readPlan(stored(days), CAL_TODAY, { recipeRows: false }), CAL_TODAY, 1, true)[0].rows.flatMap((r) => (r.meal ? [plannedWords(r.meal, true)] : []));
  assert.deepEqual(one, ["Breakfast · Oats", "Lunch · Rice", "Lunch · Soup", "Dinner · Fish"], "what perDay 1 would have said");
});

test("the Calendar, 6: a recipe's row is read only as the plan screen reads it", () => {
  const days = { "2026-12-04": [{ food: "Carrot mash", recipe: "carrot-mash" }], "2026-12-05": [{ food: "Carrot mash", recipe: "carrot-mash" }, { food: "Banana" }] };
  assert.deepEqual(seen(days), [{ date: "2026-12-05", meals: ["Banana"] }], "recipeRows false: a day of only a recipe has no meal, a mixed day keeps the plain food");
  assert.deepEqual(seen(days, { ...BABY, recipeRows: true }), [{ date: "2026-12-04", meals: ["Carrot mash"] }, { date: "2026-12-05", meals: ["Carrot mash", "Banana"] }], "recipeRows true: both");
});

test("the Calendar, 7: words only, never the stored plan", () => {
  const days = { [CAL_TODAY]: [{ food: "Carrot mash", recipe: "carrot-mash", allergen: "Milk", which: "Lunch" }, { food: "Egg", allergen: "Egg" }], "2026-12-06": [{ food: "Pear" }] };
  for (const opts of [TODDLER, { ...TODDLER, recipeRows: true }, BABY, { ...BABY, recipeRows: true }]) {
    const out = seen(days, opts);
    assert.ok(out.length > 0);
    for (const d of out) assert.deepEqual(Object.keys(d).sort(), ["date", "meals"]);
    const json = JSON.stringify(out);
    for (const word of ["recipe", "meal_plan", "carrot-mash", "allergen", "saved_by", "night_from"]) assert.ok(!json.includes(word), `${word} in ${json}`);
  }
});

test("the Calendar, 8: four meals a day at most, as the plan holds them", () => {
  const foods = ["Pear", "Plum", "Rice", "Oats", "Fig"].map((food) => ({ food }));
  assert.deepEqual(seen({ [CAL_TODAY]: foods.slice(0, 4) }), [{ date: CAL_TODAY, meals: ["Pear", "Plum", "Rice", "Oats"] }], "four lines");
  assert.deepEqual(seen({ [CAL_TODAY]: foods }), [{ date: CAL_TODAY, meals: ["Pear", "Plum", "Rice", "Oats"] }], `five stored, ${PLAN_MEALS_MAX} shown`);
  assert.deepEqual(seen({ [CAL_TODAY]: foods }, TODDLER), [{ date: CAL_TODAY, meals: ["Pear", "Plum", "Rice", "Oats"] }], "from 12 months too: meals with no word fill the day");
});

test("the Calendar, 9: no birth date is one row a day, not a crash", () => {
  const days = { [CAL_TODAY]: [{ food: "Pear" }], "2026-12-06": [{ food: "Plum" }, { food: "Rice" }] };
  assert.equal(planRows(null), 1);
  assert.deepEqual(seen(days, { ...BABY, ageDays: null }), [{ date: CAL_TODAY, meals: ["Pear"] }, { date: "2026-12-06", meals: ["Plum", "Rice"] }]);
  assert.deepEqual(seen(days, { ...BABY, ageDays: Number.NaN }), [{ date: CAL_TODAY, meals: ["Pear"] }, { date: "2026-12-06", meals: ["Plum", "Rice"] }], "an age that is no number");
});

test("the Calendar, 10: the Calendar says each day with the plan screen's own steps", () => {
  // The plan screen's steps, written out as app/(app)/baby/meals/plan/page.tsx takes them: readPlan,
  // then planWeek with her planRows and the toddler flag, then each row that holds a meal, in words.
  // This pins calendarMeals to those same functions, at every age and both ways of reading recipe
  // rows. It does not read the plan page: test 11 holds the one choice the two make apart.
  const planScreen = (settings: unknown, today: string, o: { recipeRows: boolean; ageDays: number | null; toddler: boolean }) => {
    const out: { date: string; meals: string[] }[] = [];
    for (const day of planWeek(readPlan(settings, today, { recipeRows: o.recipeRows }), today, planRows(o.ageDays), o.toddler)) {
      const meals: string[] = [];
      for (const row of day.rows) if (row.meal) meals.push(plannedWords(row.meal, o.toddler));
      if (meals.length > 0) out.push({ date: day.date, meals });
    }
    return out;
  };
  assert.ok(CAL_FIXTURES.length >= 15, `${CAL_FIXTURES.length} fixtures`);
  for (const [settings, opts] of CAL_FIXTURES) {
    for (const ageDays of [opts.ageDays, null, 181, M7, M10, M12, 730]) {
      for (const recipeRows of [false, true]) {
        const o = { recipeRows, ageDays, toddler: ageDays !== null && ageDays >= M12 };
        assert.deepEqual(calendarMeals(settings, CAL_TODAY, o), planScreen(settings, CAL_TODAY, o), JSON.stringify({ settings, o }));
      }
    }
  }
});

test("the Calendar, 11: the Calendar reads recipe rows by the plan page's own rule", async () => {
  // The plan page and lib/food/calendar-meals.ts `plannedForCalendar` each choose how readPlan treats a
  // recipe's row. If they differ, a day the plan shows (a recipe) is missing on the Calendar. The
  // advice switch is spelt `gate.mode` on the page and `adviceMode()` on the server: the same thing.
  const { readFileSync } = await import("node:fs");
  const page = readFileSync(new URL("../../app/(app)/baby/meals/plan/page.tsx", import.meta.url), "utf8");
  const server = readFileSync(new URL("./calendar-meals.ts", import.meta.url), "utf8");
  const onPage = /readPlan\(summary\.subject\.settings, today, \{ recipeRows: ([^}]+?) \}\)/.exec(page)?.[1];
  const calendar = /recipeRows: ([^,\n]+),/.exec(server.slice(server.indexOf("export function plannedForCalendar")))?.[1];
  assert.ok(onPage && calendar, `found the plan page's rule (${onPage}) and the Calendar's (${calendar})`);
  const rule = (x: string) => x.trim().replace(/gate\.mode|adviceMode\(\)/g, "MODE");
  assert.equal(rule(calendar), rule(onPage), "plannedForCalendar must read recipe rows as the plan page does");
});

test("with the new-food watch, \"new\" reads a meal's parts: a mix of foods she ate is not new, one she only refused is", () => {
  const mix: PlanMeal = { food: "Carrot and zucchini mash", recipe: "carrot-zucchini" };
  const idea: PlanRecipe = { title: "Carrot and zucchini mash", allergen: null };
  const both = foodLog([meal(3, "08:00", { food: "Carrot" }), meal(2, "08:00", { food: "Zucchini" })], [], OPTIONS, TODAY, TZ, NOW, { complete: true });
  assert.equal(plannedNew(mix, both, true), false, "both parts eaten");
  assert.equal(prefill(mix, both, idea, false, true).isNew, false);
  const refused = foodLog([meal(3, "08:00", { food: "Carrot" }), meal(2, "08:00", { food: "Zucchini", went: "Refused" })], [], OPTIONS, TODAY, TZ, NOW, { complete: true });
  assert.equal(plannedNew(mix, refused, true), true, "zucchini only refused");
  assert.equal(prefill(mix, refused, idea, false, true).isNew, true);
  // Without the watch the name is read whole, as on main.
  assert.equal(plannedNew(mix, both), true, "the mix itself was never logged");
});
