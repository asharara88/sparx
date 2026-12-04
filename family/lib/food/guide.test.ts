/**
 * The food guide (lib/food/guide.ts): the switch that keeps it off, the band an age reads,
 * what her log says of allergens, which ideas are held, a week filled by its rules, and the
 * shopping list. Every sentence the guide can show is held to docs/HEALTH_CLAIMS.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allergenStatus, buyList, carrierLogged, fillWeek, FOODS_BEFORE_ALLERGENS, guideBand, guideSentences, held, holdsNew, ideasLevel, mealOfRecipe, namesAllergy, nearReaction, NEW_ALLERGEN_GAP_DAYS, pointsAt, reactedAllergens, readsIdeaRows, seesIdeas } from "./guide.ts";
import { foodKey, foodLog, type FoodLog, type LogMeal } from "./log.ts";
import { applyFill, planWeek, prefill, readPlan, type MealPlan, type PlanMeal, type Proposal } from "./plan.ts";
import { recipeById, recipesFor, RECIPES } from "./recipes.ts";
import { addDays, fromLocalInput } from "../time.ts";

const TZ = "Asia/Dubai";
const TODAY = "2026-12-02"; // a Wednesday
const OPTIONS = ["None", "Egg", "Peanut", "Milk", "Wheat", "Fish", "Sesame", "Tree nuts", "Soy", "Shellfish"];
const REGISTER = readFileSync(new URL("../../docs/HEALTH_CLAIMS.md", import.meta.url), "utf8");

let ids = 0;
const at = (daysAgo: number, hhmm = "12:00") => fromLocalInput(`${addDays(TODAY, -daysAgo)}T${hhmm}`, TZ);
const meal = (daysAgo: number, hhmm: string, payload: Record<string, unknown>): LogMeal => ({ id: `g${++ids}`, occurred_at: at(daysAgo, hhmm), payload: { new_food: "No", allergen: "None", reaction: "None", ...payload } });
const NOW = Date.parse(at(0, "12:00"));
const logOf = (meals: LogMeal[], complete = true): FoodLog => foodLog(meals, [], OPTIONS, TODAY, TZ, NOW, { complete });
const NOTHING = logOf([]);
/** Four foods in, one of them with milk, nothing on record. */
const STEADY = logOf([meal(8, "12:00", { food: "Carrot" }), meal(7, "12:00", { food: "Avocado" }), meal(6, "12:00", { food: "Banana" }), meal(5, "12:00", { food: "Yoghurt", allergen: "Milk" })]);
/** The same, and a rash after egg two days ago. */
const RASH = logOf([meal(8, "12:00", { food: "Carrot" }), meal(7, "12:00", { food: "Avocado" }), meal(6, "12:00", { food: "Banana" }), meal(5, "12:00", { food: "Yoghurt", allergen: "Milk" }), meal(2, "09:00", { food: "Eggs", allergen: "Egg", reaction: "Rash" })]);

const SIX = recipesFor(6, OPTIONS);
const week = (days: Record<string, PlanMeal[]> = {}, perDay = 1) => planWeek({ v: 1, days }, TODAY, perDay, false);
const fill = (log: FoodLog, days: Record<string, PlanMeal[]> = {}, opts: { perDay?: number; hold?: boolean; eatenToday?: number } = {}) => fillWeek(week(days, opts.perDay ?? 1), SIX, log, { hold: opts.hold ?? holdsNew(log, ""), tz: TZ, eatenToday: opts.eatenToday });
const brief = (ps: Proposal[]) => ps.map((p) => `${p.date.slice(8)}:${p.meal.food}${p.tag ? ` (${p.tag})` : ""}`);
const day = (n: number) => addDays(TODAY, n);

// ---- the switch ---------------------------------------------------------------------------------

test("the switch: only the two words turn the ideas on", () => {
  assert.equal(ideasLevel("parents"), "parents");
  assert.equal(ideasLevel(" All "), "all");
  for (const off of [undefined, null, "", "0", "1", "true", "on", "yes", "parent", "everyone"]) assert.equal(ideasLevel(off), "off", String(off));
});

test("the band an age reads: from the day solids start to the first birthday, and nothing outside it", () => {
  assert.equal(guideBand(null), null, "no birth date: nothing is said");
  assert.equal(guideBand(Number.NaN), null);
  assert.equal(guideBand(167), null, "the day before solids start");
  assert.equal(guideBand(168), 6);
  assert.equal(guideBand(213), 6);
  assert.equal(guideBand(214), 7, "7 months");
  assert.equal(guideBand(304), 7);
  assert.equal(guideBand(305), 10, "10 months");
  assert.equal(guideBand(365), 10, "the first birthday is still a baby's day");
  assert.equal(guideBand(366), null, "a toddler from day 366: the guide has ended");
});

test("who is shown the ideas: nobody while the switch is off, parents first, and never a child outside the bands", () => {
  for (const band of [6, 7, 10] as const) {
    assert.equal(seesIdeas("off", true, band), false);
    assert.equal(seesIdeas("off", false, band), false);
    assert.equal(seesIdeas("parents", true, band), true);
    assert.equal(seesIdeas("parents", false, band), false, "a carer, parents first");
    assert.equal(seesIdeas("all", false, band), true);
  }
  assert.equal(seesIdeas("all", true, null), false, "a toddler, or a baby who does not eat yet");
  // A meal already planned from an idea is read by the switch alone: a week planned before her first birthday stays on her parents' plan.
  assert.equal(readsIdeaRows("parents", true), true);
  assert.equal(readsIdeaRows("parents", false), false);
  assert.equal(readsIdeaRows("all", false), true);
  assert.equal(readsIdeaRows("off", true), false);
});

// ---- what the guide says ------------------------------------------------------------------------

test("every sentence the guide can show is in docs/HEALTH_CLAIMS.md, word for word, and none says she or he", () => {
  const sentences = guideSentences();
  assert.ok(sentences.length > 20);
  for (const s of sentences) {
    assert.ok(REGISTER.includes(s), `"${s}" is not in the register`);
    assert.equal(/\b(she|her|hers|he|him|his)\b/i.test(s), false, `"${s}": the same words serve every child`);
  }
  // The register says, for every row, that no paediatrician has read it yet: the switch stays off until that changes.
  assert.match(REGISTER, /MEAL_IDEAS/);
});

// ---- her log and the allergens ------------------------------------------------------------------

test("the allergens against her log: kept, on record, not logged yet, each in the entry's order", () => {
  assert.deepEqual(allergenStatus(NOTHING, OPTIONS), { kept: [], fresh: [], reacted: [], notYet: OPTIONS.slice(1) });
  assert.deepEqual(allergenStatus(STEADY, OPTIONS), { kept: ["Milk"], fresh: [], reacted: [], notYet: ["Egg", "Peanut", "Wheat", "Fish", "Sesame", "Tree nuts", "Soy", "Shellfish"] });
  // Egg for the first time this morning: logged, and too soon to call it in. Tomorrow it will be.
  const morning = logOf([meal(5, "12:00", { food: "Yoghurt", allergen: "Milk" }), meal(0, "08:00", { food: "Scrambled egg", allergen: "Egg" })]);
  assert.deepEqual(allergenStatus(morning, OPTIONS).fresh, ["Egg"]);
  assert.deepEqual(allergenStatus(morning, OPTIONS).kept, ["Milk"]);
  assert.equal(allergenStatus(morning, OPTIONS).notYet.includes("Egg"), false);
  assert.deepEqual(allergenStatus(RASH, OPTIONS).reacted, ["Egg"]);
  assert.deepEqual(allergenStatus(RASH, OPTIONS).kept, ["Milk"]);
  // Egg logged again with no reaction: still on record, for good.
  const after = logOf([meal(9, "09:00", { food: "Egg", allergen: "Egg", reaction: "Rash" }), meal(3, "09:00", { food: "Egg", allergen: "Egg" })]);
  assert.deepEqual(allergenStatus(after, OPTIONS).reacted, ["Egg"]);
  assert.deepEqual(allergenStatus(after, OPTIONS).kept, []);
  // Past the cap her older meals were not read: nothing is called "not logged yet".
  assert.deepEqual(allergenStatus({ ...STEADY, complete: false }, OPTIONS), { kept: ["Milk"], fresh: [], reacted: [], notYet: [] });
  assert.deepEqual(allergenStatus(STEADY, ["None", "Egg", "egg", " ", "Milk"]), { kept: ["Milk"], fresh: [], reacted: [], notYet: ["Egg"] }, "an answer twice, or an empty one, is read once or not at all");
});

test("new allergens are held while a reaction is on record or the card names an allergy", () => {
  assert.equal(holdsNew(STEADY, ""), false);
  assert.equal(holdsNew(STEADY, undefined), false);
  assert.equal(holdsNew(STEADY, "   "), false);
  assert.equal(holdsNew(STEADY, "Cow's milk protein"), true);
  assert.equal(holdsNew(RASH, ""), true);
  assert.equal(holdsNew(logOf([meal(40, "09:00", { food: "Strawberry", reaction: "Rash" }), meal(3, "09:00", { food: "Strawberry" })]), ""), true, "logged again since with no reaction: still on record");
});

test("a card that says there is no allergy names none; any other words do", () => {
  // The Emergency card asks for the line until something is typed, so "None" is what a family with no allergy types.
  for (const none of ["None", "none.", "None known", "No known allergies", "No allergies", "N/A", "n.a.", "Nil", "NKA", "-", "—", "لا يوجد", "нет"]) {
    assert.equal(namesAllergy(none), false, none);
    assert.equal(holdsNew(STEADY, none), false, none);
  }
  for (const named of ["Egg", "Cow's milk protein", "none except egg", "No nuts", "eczema", "?"]) assert.equal(namesAllergy(named), named !== "?", named);
  assert.equal(namesAllergy(null), false);
  assert.equal(namesAllergy(7), false);
});

test("a food typed another way is near a reaction on record: by the food's own words and by the allergen's", () => {
  const eggs = logOf([meal(2, "09:00", { food: "Eggs", reaction: "Rash" })]);
  assert.equal(nearReaction("Scrambled egg", eggs), true);
  assert.equal(nearReaction("Hard-boiled egg, mashed", eggs), true);
  assert.equal(nearReaction("Carrot", eggs), false);
  const berries = logOf([meal(2, "09:00", { food: "Strawberries", reaction: "Hives" })]);
  assert.equal(nearReaction("Strawberry", berries), true);
  assert.equal(nearReaction("Stewed apple", berries), false, "a word that says how it is made joins nothing");
  const cheese = logOf([meal(2, "09:00", { food: "Cheese", allergen: "Milk", reaction: "Rash" })]);
  assert.equal(nearReaction("Milk pudding", cheese), true, "the allergen's own name");
  assert.equal(nearReaction("Greek yogurt", cheese), true, "and a food the ideas know holds it");
  assert.equal(nearReaction("Banana", logOf([meal(2, "09:00", { food: "Peanut butter on toast", allergen: "Peanut", reaction: "Hives" })])), false, "not what an idea only serves it with");
  assert.equal(nearReaction("Avocado", NOTHING), false);
});

test("an idea is held by a reaction after its allergen or one of its main foods, and a new allergen by the hold", () => {
  const id = (x: string) => recipeById(x)!;
  // Nothing on record: nothing is held.
  for (const r of RECIPES) assert.equal(held(r, STEADY, false), false, r.id);
  // A rash after "Eggs" (allergen Egg): both egg ideas, by the allergen and by the word.
  assert.equal(held(id("egg-hard-boiled"), RASH, true), true);
  assert.equal(held(id("omelette-fingers"), RASH, true), true);
  // The hold: an allergen that is not in her log waits; one that is in with no reaction does not.
  assert.equal(held(id("banana-peanut-butter"), RASH, true), true);
  assert.equal(held(id("plain-yoghurt"), RASH, true), false, "milk is in her log with no reaction");
  assert.equal(held(id("carrot-mash"), RASH, true), false, "no allergen: never held by the hold");
  assert.equal(held(id("banana-peanut-butter"), STEADY, true), true, "the card names an allergy");
  // A reaction after a food with no allergen logged holds the ideas made of it, whatever was typed around it.
  const carrot = logOf([meal(4, "12:00", { food: "Carrot sticks", reaction: "Vomiting" }), meal(3, "12:00", { food: "Avocado" })]);
  assert.equal(held(id("carrot-mash"), carrot, false), true);
  assert.equal(held(id("chicken-carrot-mash"), carrot, false), true);
  assert.equal(held(id("broccoli-mash"), carrot, false), false);
  // A reaction after a meal with no food logged holds no idea by its words (the hold still stops new allergens).
  const unnamed = logOf([meal(4, "12:00", { reaction: "Rash" })]);
  assert.equal(held(id("carrot-mash"), unnamed, true), false);
  assert.equal(held(id("egg-hard-boiled"), unnamed, true), true);
});

// ---- a week filled by rules ---------------------------------------------------------------------

/** What every filled week keeps to, whatever the log: checked on each case below. */
function keeps(ps: Proposal[], log: FoodLog, days: Record<string, PlanMeal[]>, hold: boolean) {
  const known = new Set(log.foods.map((f) => f.key));
  const logged = new Set(log.allergens.map((a) => a.allergen.toLowerCase()));
  const seen = new Set<string>();
  const firsts: number[] = [];
  const allergenOf = (m: PlanMeal) => (m.allergen ?? recipeById(m.recipe)?.allergen ?? "").toLowerCase();
  // Per day: how many meals are new to her (a name not logged, or an allergen not logged), and whether the fill put one there.
  const news: { all: number; filled: boolean }[] = [];
  for (let i = 0; i < 7; i++) {
    const date = day(i);
    const filled = ps.filter((p) => p.date === date).map((p) => p.meal);
    const todays = [...(days[date] ?? []), ...filled];
    const keys = todays.map((m) => foodKey(m.food));
    assert.equal(new Set(keys).size, keys.length, `${date}: a food twice in a day`);
    const isNew = (m: PlanMeal) => (!known.has(foodKey(m.food)) && !seen.has(foodKey(m.food))) || (!!allergenOf(m) && !logged.has(allergenOf(m)));
    news.push({ all: todays.filter(isNew).length, filled: filled.some(isNew) });
    if (news[i].filled) assert.ok(news[i].all <= 1, `${date}: the fill put a new food on a day that has another`);
    for (const p of ps.filter((x) => x.date === date)) {
      const recipe = recipeById(p.meal.recipe);
      if (recipe) assert.equal(held(recipe, log, hold), false, `${date}: ${recipe.id} is held`);
      const a = (p.meal.allergen ?? recipe?.allergen ?? "").toLowerCase();
      if (a && !logged.has(a) && p.tag === "new") {
        assert.equal(p.row, 0, `${date}: a new allergen is the day's first meal`);
        firsts.push(i);
      }
    }
    for (const k of keys) seen.add(k);
  }
  for (let i = 1; i < firsts.length; i++) assert.ok(firsts[i] - firsts[i - 1] >= NEW_ALLERGEN_GAP_DAYS, "two new allergens too close");
  for (let i = 0; i < 7; i++) if (news[i].filled) assert.ok(!(news[i - 1]?.all || news[i + 1]?.all), `${day(i)}: the fill put a new food beside a day that has one`);
}

test("fill, her first week: one new vegetable every other day, the ones that are not sweet first, and each again", () => {
  const ps = fill(NOTHING);
  assert.deepEqual(brief(ps), ["02:Broccoli mash (new)", "03:Broccoli mash", "04:Cauliflower mash (new)", "05:Broccoli mash", "06:Spinach and potato mash (new)", "07:Cauliflower mash", "08:Courgette mash (new)"]);
  assert.equal(ps.some((p) => p.meal.allergen), false, `no allergen before ${FOODS_BEFORE_ALLERGENS} foods are logged`);
  assert.deepEqual(ps[0].meal, mealOfRecipe(recipeById("broccoli-mash")!));
  keeps(ps, NOTHING, {}, false);
});

test("fill, a steady eater: egg first, milk kept in, a new food every other day, peanut three days after egg", () => {
  const ps = fill(STEADY);
  assert.deepEqual(brief(ps), ["02:Hard-boiled egg, mashed (new)", "03:Yoghurt (kept)", "04:Broccoli mash (new)", "05:Banana", "06:Banana with peanut butter (new)", "07:Avocado", "08:Cauliflower mash (new)"]);
  assert.deepEqual(ps[0].meal, { food: "Hard-boiled egg, mashed", recipe: "egg-hard-boiled", allergen: "Egg" });
  assert.deepEqual(ps[1].meal, { food: "Yoghurt" }, "kept in as the family logged it, in their words");
  keeps(ps, STEADY, {}, false);
});

test("fill, with a reaction on record: no new allergen, nothing made of the food, and what is in stays in", () => {
  const ps = fill(RASH);
  assert.equal(ps.some((p) => /egg|omelette|peanut|pasta|fish|tahini/i.test(p.meal.food)), false, brief(ps).join(" | "));
  assert.equal(ps.some((p) => p.meal.food === "Yoghurt" && p.tag === "kept"), true, "milk is kept in");
  assert.equal(ps.length, 7);
  keeps(ps, RASH, {}, true);
  // The card names an allergy and the log is clean: the same hold.
  const card = fill(STEADY, {}, { hold: true });
  assert.equal(card.some((p) => p.tag === "new" && p.meal.allergen), false);
  keeps(card, STEADY, {}, true);
});

test("fill never changes a row a parent filled, and counts what is planned by hand", () => {
  const days = { [day(0)]: [{ food: "Mango" }], [day(3)]: [{ food: "Fish pie", allergen: "Fish" }] };
  const ps = fill(STEADY, days);
  assert.equal(ps.some((p) => p.date === day(0) || p.date === day(3)), false, "the two days a parent planned are left alone");
  assert.equal(ps.length, 5);
  // Mango is today's new food, so tomorrow has none; fish on Saturday is a first allergen, so egg waits three days on either side of it.
  assert.equal(ps.find((p) => p.date === day(1))?.tag === "new", false);
  assert.equal(ps.some((p) => p.tag === "new" && p.meal.allergen && Math.abs(Number(p.date.slice(8)) - Number(day(3).slice(8))) < NEW_ALLERGEN_GAP_DAYS), false);
  keeps(ps, STEADY, days, false);
});

test("fill, more rows a day: one new food a day, a new allergen only first, and no food twice in a day", () => {
  const two = fill(STEADY, {}, { perDay: 2 });
  assert.equal(two.length, 14);
  keeps(two, STEADY, {}, false);
  const three = fill(STEADY, { [day(0)]: [{ food: "Carrot" }] }, { perDay: 3 });
  assert.equal(three.length, 20);
  assert.equal(three.some((p) => p.date === day(0) && p.tag === "new" && p.meal.allergen), false, "today's first row is taken: no new allergen today");
  keeps(three, STEADY, { [day(0)]: [{ food: "Carrot" }] }, false);
});

test("fill leaves today's rows that a meal was already logged for, and counts a food first logged today", () => {
  const fed = logOf([meal(8, "12:00", { food: "Carrot" }), meal(7, "12:00", { food: "Avocado" }), meal(6, "12:00", { food: "Banana" }), meal(0, "08:00", { food: "Pear", new_food: "Yes" })]);
  const ps = fill(fed, {}, { eatenToday: 1 });
  assert.equal(ps.some((p) => p.date === day(0)), false, "today's one row is behind her");
  assert.notEqual(ps.find((p) => p.date === day(1))?.tag, "new", "pear was new today: tomorrow is a food again");
  const two = fill(fed, {}, { perDay: 2, eatenToday: 1 });
  assert.deepEqual(two.filter((p) => p.date === day(0)).map((p) => p.row), [1]);
  assert.equal(two.find((p) => p.date === day(0))?.tag, null, "and today's second row is not a second new food");
  keeps(two, fed, {}, false);
  // A planned row that is logged is no meal outside the plan: the page counts none, and the empty row beside it is filled.
  const planned = fill(fed, { [day(0)]: [{ food: "Pear" }] }, { perDay: 2, eatenToday: 0 });
  assert.deepEqual(planned.filter((p) => p.date === day(0)).map((p) => p.row), [1]);
});

test("fill does not propose a food again under another spelling once a reaction is on record", () => {
  const base = [meal(9, "12:00", { food: "Carrot" }), meal(8, "12:00", { food: "Avocado" }), meal(7, "12:00", { food: "Banana" })];
  // Egg went in clean under the idea's own name; then "Eggs", typed with no allergen, and a rash.
  const eggs = logOf([...base, meal(6, "12:00", { food: "Hard-boiled egg, mashed", allergen: "Egg" }), meal(2, "09:00", { food: "Eggs", reaction: "Rash" })]);
  for (const perDay of [1, 2, 3]) {
    const ps = fill(eggs, {}, { perDay });
    assert.equal(ps.some((p) => /egg|omelette/i.test(p.meal.food)), false, brief(ps).join(" | "));
    keeps(ps, eggs, {}, true);
  }
  const berries = logOf([...base, meal(6, "12:00", { food: "Strawberry" }), meal(2, "09:00", { food: "Strawberries", reaction: "Hives" })]);
  assert.equal(fill(berries).some((p) => /strawberr/i.test(p.meal.food)), false);
  // Yoghurt last logged with no allergen, and a rash after cheese logged with milk: the yoghurt idea is held, and so is her own "Yoghurt".
  const milk = logOf([...base, meal(6, "12:00", { food: "Yoghurt" }), meal(2, "09:00", { food: "Cheese", allergen: "Milk", reaction: "Rash" })]);
  assert.equal(fill(milk, {}, { perDay: 3 }).some((p) => /yoghurt|cheese/i.test(p.meal.food)), false);
});

test("a reaction counts for the allergen the food's own name tells, whatever the meal was logged with", () => {
  const base = [meal(9, "12:00", { food: "Carrot" }), meal(8, "12:00", { food: "Avocado" }), meal(7, "12:00", { food: "Banana" })];
  const id = (x: string) => recipeById(x)!;
  // Egg went in clean; then an omelette, logged with no allergen, and a rash.
  const omelette = logOf([...base, meal(6, "12:00", { food: "Hard-boiled egg, mashed", allergen: "Egg" }), meal(2, "09:00", { food: "Omelette fingers", reaction: "Rash" })]);
  assert.deepEqual([...reactedAllergens(omelette)], ["egg"]);
  assert.equal(held(id("egg-hard-boiled"), omelette, true), true, "the other egg idea is held too");
  assert.equal(held(id("omelette-fingers"), omelette, true), true);
  assert.equal(held(id("carrot-mash"), omelette, true), false);
  // The card states facts: egg is pointed at, not on record, so no line says anything of it.
  assert.deepEqual(allergenStatus(omelette, OPTIONS), { kept: [], fresh: [], reacted: [], notYet: ["Peanut", "Milk", "Wheat", "Fish", "Sesame", "Tree nuts", "Soy", "Shellfish"] });
  assert.equal(nearReaction("Scrambled eggs", omelette), true);
  for (const perDay of [1, 2, 3]) {
    const ps = fill(omelette, {}, { perDay });
    assert.equal(ps.some((p) => /egg|omelette/i.test(p.meal.food) || p.meal.allergen === "Egg"), false, brief(ps).join(" | "));
    keeps(ps, omelette, {}, true);
  }
  // The allergen was never logged: it is on record all the same, not "not logged yet".
  const yoghurt = logOf([...base, meal(2, "09:00", { food: "Greek yoghurts", reaction: "Hives" })]);
  assert.deepEqual(allergenStatus(yoghurt, OPTIONS).reacted, []);
  assert.equal(allergenStatus(yoghurt, OPTIONS).notYet.includes("Milk"), false);
  assert.equal(held(id("plain-yoghurt"), yoghurt, false), true);
  // The meal's own allergen and the one its name tells both count.
  const both = logOf([...base, meal(2, "09:00", { food: "Eggy pasta", allergen: "Milk", reaction: "Rash" })]);
  assert.deepEqual([...reactedAllergens(both)].sort(), ["egg", "milk", "wheat"]);
  // Only the same word, give or take its ending; only the allergen's own name and what the ideas know it by; and not a word the name says is left out.
  for (const food of ["Veggie mash", "Eggplant", "Peas", "Pastry", "Banana", "Sweet potato", "Cheese", "Egg-free cake", "Bread without egg", "No egg mayo", "Peanut-free bar", ""]) assert.deepEqual([...reactedAllergens(logOf([...base, meal(2, "09:00", { food, reaction: "Rash" })]), OPTIONS)], [], food);
  const told = (food: string) => [...reactedAllergens(logOf([...base, meal(2, "09:00", { food, reaction: "Rash" })]), OPTIONS)].sort();
  assert.deepEqual(told("Porridge with milk"), ["milk"], "the allergen's own name");
  assert.deepEqual(told("Wheat biscuit"), ["wheat"]);
  assert.deepEqual(told("Soya dessert"), ["soy"], "an answer of the Meal entry that no idea holds, for the card");
  assert.deepEqual(told("Shellfish soup"), ["shellfish"], "and not fish: the word begins another way");
  assert.deepEqual(told("Free-range egg"), ["egg"], "free of nothing");
  assert.deepEqual(told("Egg-free pasta"), ["wheat"], "the pasta, not the egg it is made without");
  assert.deepEqual(told("Crème with ÉGGS"), ["egg"]);
  assert.deepEqual([...reactedAllergens(STEADY)], []);
  assert.deepEqual([...reactedAllergens(RASH)], ["egg"]);
  // Every idea with an allergen, logged under its own name with no allergen: a reaction after it counts for that allergen, and holds every idea that carries it.
  for (const r of RECIPES.filter((x) => x.allergen)) {
    const log = logOf([...base, meal(6, "12:00", { food: "Something else", allergen: r.allergen }), meal(2, "09:00", { food: r.title, reaction: "Rash" })]);
    assert.equal(reactedAllergens(log).has(r.allergen!.toLowerCase()), true, r.title);
    for (const other of RECIPES.filter((x) => x.allergen === r.allergen)) assert.equal(held(other, log, false), true, `${other.id} after ${r.title}`);
    for (const perDay of [1, 3]) assert.equal(fill(log, {}, { perDay }).some((p) => (p.meal.allergen ?? recipeById(p.meal.recipe)?.allergen) === r.allergen || p.meal.food === "Something else"), false, `fill after ${r.title}`);
  }
});

test("a reaction points at what the same food was logged with on another day, and the card says only what is on record", () => {
  const base = [meal(12, "12:00", { food: "Carrot" }), meal(11, "12:00", { food: "Avocado" }), meal(10, "12:00", { food: "Banana" })];
  const id = (x: string) => recipeById(x)!;
  // French toast went in with Egg; logged again left at "None" (where the Meal entry starts), with a rash.
  const toast = logOf([...base, meal(6, "12:00", { food: "French toast", allergen: "Egg" }), meal(2, "09:00", { food: "French toast", reaction: "Rash" })]);
  assert.deepEqual([...reactedAllergens(toast)], ["egg"]);
  assert.equal(held(id("egg-hard-boiled"), toast, true), true);
  assert.equal(held(id("omelette-fingers"), toast, true), true);
  const card = allergenStatus(toast, OPTIONS);
  assert.deepEqual([card.reacted, card.kept, card.fresh, card.notYet.includes("Egg")], [[], [], [], false], "egg is in no line: not on record, and not without a reaction");
  for (const perDay of [1, 2, 3]) {
    const ps = fill(toast, {}, { perDay });
    assert.equal(ps.some((p) => /egg|omelette|toast/i.test(p.meal.food) || p.meal.allergen === "Egg"), false, brief(ps).join(" | "));
    keeps(ps, toast, {}, true);
  }
  // The other order: the rash first, with "None"; the same food logged later with Fish, and clean.
  const salmon = logOf([...base, meal(6, "12:00", { food: "Salmon", reaction: "Rash" }), meal(3, "12:00", { food: "Salmon", allergen: "Fish" })]);
  assert.deepEqual([...reactedAllergens(salmon)], ["fish"]);
  assert.equal(fill(salmon, {}, { perDay: 3 }).some((p) => /fish|salmon/i.test(p.meal.food)), false);
  // The reaction older than the meals read: the food is among them, logged with Milk.
  const cheese = foodLog([...base, meal(5, "12:00", { food: "Cheese", allergen: "Milk" }), meal(4, "12:00", { food: "Yoghurt", allergen: "Milk" })], [meal(40, "12:00", { food: "Cheese", reaction: "Hives" })], OPTIONS, TODAY, TZ, NOW, { complete: true });
  assert.deepEqual([...reactedAllergens(cheese)], ["milk"]);
  assert.equal(held(id("plain-yoghurt"), cheese, true), true);
  assert.equal(fill(cheese, {}, { perDay: 3 }).some((p) => /yoghurt|cheese/i.test(p.meal.food)), false);
  // A food once logged with Egg and last with "None" is not proposed again after a reaction logged with Egg.
  const once = logOf([...base, meal(8, "12:00", { food: "French toast", allergen: "Egg" }), meal(5, "12:00", { food: "French toast" }), meal(2, "09:00", { food: "Omelette", allergen: "Egg", reaction: "Rash" })]);
  assert.equal(fill(once, {}, { perDay: 3 }).some((p) => /toast|egg|omelette/i.test(p.meal.food)), false);
  // On record is on record: the card says so, and only then.
  assert.deepEqual(allergenStatus(once, OPTIONS).reacted, ["Egg"]);
});

test("a name is read however it was typed: spacing, accents, and the other name of the same food", () => {
  const veg = [meal(12, "12:00", { food: "Broccoli mash" }), meal(11, "12:00", { food: "Cauliflower mash" }), meal(10, "12:00", { food: "Carrot mash" })];
  const id = (x: string) => recipeById(x)!;
  for (const typed of ["Sweet-potato", "Sweetpotato", "SWEET  POTATO mash"]) {
    const log = logOf([...veg, meal(2, "09:00", { food: typed, reaction: "Rash" })]);
    assert.equal(held(id("sweet-potato-mash"), log, true), true, typed);
    assert.equal(held(id("potato-mash"), log, true), true, `${typed}: holding one too many is the safe mistake`);
    for (const perDay of [1, 3]) assert.equal(fill(log, {}, { perDay }).some((p) => /sweet/i.test(p.meal.food)), false, typed);
  }
  // In her log a sweet potato is no potato, however it was typed: the fish with potato still waits (P23).
  for (const typed of ["Sweet potato", "Sweet-potato", "Sweetpotato"]) {
    const log = logOf([...veg, meal(9, "12:00", { food: typed }), meal(8, "12:00", { food: "Scrambled egg", allergen: "Egg" })]);
    assert.equal(carrierLogged(id("white-fish-potato-mash"), log), false, typed);
  }
  // The other name of the same food: a rash after "Zucchini" holds the courgette idea and her own "Courgette".
  const zucchini = logOf([...veg, meal(6, "12:00", { food: "Courgette" }), meal(2, "09:00", { food: "Zucchini", reaction: "Rash" })]);
  assert.equal(held(id("courgette-mash"), zucchini, true), true);
  assert.equal(nearReaction("Courgette", zucchini), true);
  assert.equal(nearReaction("Carrot", zucchini), false);
  assert.equal(fill(zucchini, {}, { perDay: 3 }).some((p) => /courgette|zucchini/i.test(p.meal.food)), false);
  // With and without its accent, its hamza or its dots: one food.
  for (const [clean, typed] of [["Crepe", "Crêpe"], ["Свекла", "Свёкла"], ["ارز", "أرز"]]) {
    const log = logOf([...veg, meal(6, "12:00", { food: clean }), meal(2, "09:00", { food: typed, reaction: "Rash" })]);
    assert.equal(nearReaction(clean, log), true, clean);
    assert.equal(fill(log, {}, { perDay: 3 }).some((p) => p.meal.food === clean), false, clean);
  }
});

test("Log it: no one tap for a meal typed by hand that a reaction on record points at", () => {
  const base = [meal(12, "12:00", { food: "Carrot" }), meal(11, "12:00", { food: "Avocado" }), meal(10, "12:00", { food: "Banana" })];
  const log = logOf([...base, meal(6, "12:00", { food: "Scrambled egg", allergen: "Egg" }), meal(5, "12:00", { food: "Courgette" }), meal(2, "09:00", { food: "Omelette fingers", reaction: "Rash" })]);
  assert.equal(pointsAt({ food: "Scrambled egg" }, log), true, "last logged with egg, and the omelette points at egg");
  assert.equal(pointsAt({ food: "Egg yolk" }, log), true, "a like name");
  assert.equal(pointsAt({ food: "Something", allergen: "Egg" }, log), true, "the row's own allergen");
  assert.equal(pointsAt({ food: "Carrot" }, log), false);
  assert.equal(pointsAt({ food: "Courgette" }, log), false);
  assert.equal(pointsAt({ food: "Carrot" }, NOTHING), false);
  // A row planned from an idea asks the same: broccoli she logged with milk, and a rash after yoghurt that points at milk.
  const milk = logOf([...base, meal(6, "12:00", { food: "Broccoli mash", allergen: "Milk" }), meal(2, "09:00", { food: "Yoghurt", reaction: "Rash" })]);
  assert.equal(held(recipeById("broccoli-mash")!, milk, true), false, "the idea itself carries no allergen");
  assert.equal(pointsAt({ food: "Broccoli mash", recipe: "broccoli-mash" }, milk), true);
  assert.equal(prefill({ food: "Broccoli mash", recipe: "broccoli-mash" }, milk, recipeById("broccoli-mash"), pointsAt({ food: "Broccoli mash", recipe: "broccoli-mash" }, milk)).oneTap, false);
  // The food of an idea that is held, under the idea's own name, with or without its id: no word of this name is near "courgette".
  const chicken = recipeById("chicken-vegetables-chopped")!;
  const courgette = logOf([...base, meal(5, "12:00", { food: chicken.title }), meal(2, "09:00", { food: "Courgette", reaction: "Rash" })]);
  assert.equal(held(chicken, courgette, true), true);
  assert.equal(nearReaction(chicken.title, courgette), false);
  assert.equal(pointsAt({ food: chicken.title }, courgette), true);
  assert.equal(pointsAt({ food: chicken.title.toUpperCase(), recipe: chicken.id }, courgette), true);
  assert.equal(pointsAt({ food: "Hard-boiled egg, mashed" }, log), true, "an egg idea's own food after the omelette: no chip for it");
  // What the pages do with it: the hold turns the tap into the sheet.
  assert.equal(prefill({ food: "Scrambled egg" }, log, null, pointsAt({ food: "Scrambled egg" }, log)).oneTap, false);
  assert.equal(prefill({ food: "Carrot" }, log, null, pointsAt({ food: "Carrot" }, log)).oneTap, true);
});

test("fill looks at the day after too: no new food the day before one a parent planned", () => {
  // Tomorrow a parent planned a food that is new: today takes no new food, and no new allergen.
  const mango = { [day(1)]: [{ food: "Mango" }] };
  const a = fill(STEADY, mango);
  assert.notEqual(a.find((p) => p.date === day(0))?.tag, "new", brief(a).join(" | "));
  keeps(a, STEADY, mango, false);
  // Tomorrow a parent planned the first egg, from the idea: today's meal is a food again.
  const egg = { [day(1)]: [mealOfRecipe(recipeById("egg-hard-boiled")!)] };
  const b = fill(STEADY, egg);
  assert.notEqual(b.find((p) => p.date === day(0))?.tag, "new", brief(b).join(" | "));
  assert.notEqual(b.find((p) => p.date === day(2))?.tag, "new", "nor the day after it");
  keeps(b, STEADY, egg, false);
});

test("fill, a short log and more rows a day: a row stays empty before a new food lands on two days running", () => {
  for (const perDay of [2, 3]) {
    const ps = fill(NOTHING, {}, { perDay });
    keeps(ps, NOTHING, {}, false);
    assert.equal(ps.some((p) => p.date === day(1) && p.tag === "new"), false, "the day after the first new food has none");
    assert.ok(ps.length < 7 * perDay, "with one food in the week, a second row of the first day has nothing to hold");
  }
});

test("fill, an allergen first eaten today: not again today, and not kept in before a clean meal", () => {
  const fed = logOf([meal(8, "12:00", { food: "Carrot" }), meal(7, "12:00", { food: "Avocado" }), meal(6, "12:00", { food: "Banana" }), meal(0, "08:00", { food: "Scrambled egg", allergen: "Egg", new_food: "Yes" })]);
  const ps = fill(fed, {}, { perDay: 2, eatenToday: 1 });
  assert.equal(ps.some((p) => /egg/i.test(p.meal.food)), false, brief(ps).join(" | "));
  assert.equal(ps.some((p) => p.tag === "new" && p.meal.allergen && Number(p.date.slice(8)) - Number(TODAY.slice(8)) < NEW_ALLERGEN_GAP_DAYS), false, "and the next new allergen waits its days after it");
  // A plain food logged this morning is not proposed for today's other row either.
  const pear = logOf([meal(8, "12:00", { food: "Carrot" }), meal(7, "12:00", { food: "Avocado" }), meal(0, "08:00", { food: "Pear", new_food: "Yes" })]);
  assert.equal(fill(pear, {}, { perDay: 2, eatenToday: 1 }).some((p) => p.date === day(0) && p.meal.food === "Pear"), false);
});

test("a first allergen comes with a food she already eats: an idea that would bring two new things waits", () => {
  const id = (x: string) => recipeById(x)!;
  // Vegetables and egg are in; banana, potato and sweet potato were never logged.
  const greens = logOf([meal(9, "12:00", { food: "Broccoli mash" }), meal(8, "12:00", { food: "Cauliflower mash" }), meal(7, "12:00", { food: "Courgette mash" }), meal(6, "12:00", { food: "Hard-boiled egg, mashed", allergen: "Egg" })]);
  assert.equal(carrierLogged(id("banana-peanut-butter"), greens), false);
  assert.equal(carrierLogged(id("white-fish-potato-mash"), greens), false);
  assert.equal(carrierLogged(id("sweet-potato-tahini"), greens), false);
  assert.equal(carrierLogged(id("plain-yoghurt"), greens), true, "the allergen alone");
  assert.equal(carrierLogged(id("omelette-fingers"), greens), true, "its allergen is in her log already");
  assert.equal(carrierLogged(id("carrot-mash"), greens), true, "no allergen");
  const ps = fill(greens);
  assert.equal(ps.some((p) => /peanut|fish|tahini/i.test(p.meal.food)), false, brief(ps).join(" | "));
  assert.equal(ps.some((p) => p.tag === "new" && p.meal.allergen === "Milk"), true, "yoghurt, which is milk alone, is the next first allergen");
  keeps(ps, greens, {}, false);
  // With banana in her log the peanut idea is ready; a sweet potato is no potato, so the fish still waits.
  const fruit = logOf([meal(9, "12:00", { food: "Broccoli mash" }), meal(8, "12:00", { food: "Banana" }), meal(7, "12:00", { food: "Sweet potato" })]);
  assert.equal(carrierLogged(id("banana-peanut-butter"), fruit), true);
  assert.equal(carrierLogged(id("sweet-potato-tahini"), fruit), true);
  assert.equal(carrierLogged(id("white-fish-potato-mash"), fruit), false);
  // A reaction on record after the banana is no food she "already eats".
  assert.equal(carrierLogged(id("banana-peanut-butter"), logOf([meal(9, "12:00", { food: "Banana", reaction: "Rash" })])), false);
});

test("fill, an idea's own name logged with no allergen: its allergen is still new, and goes in by the first rule only", () => {
  const log = logOf([meal(9, "12:00", { food: "Carrot" }), meal(8, "12:00", { food: "Avocado" }), meal(7, "12:00", { food: "Banana" }), meal(6, "12:00", { food: "Yoghurt" })]);
  for (const perDay of [1, 2, 3]) {
    const ps = fill(log, {}, { perDay });
    keeps(ps, log, {}, false);
    for (const p of ps) if (p.meal.allergen) assert.equal(p.row, 0, `${p.date}: ${p.meal.food} carries an allergen her log does not hold, outside the first row`);
  }
});

test("fill, an idea's own name logged with another allergen: the idea's allergen is still new, and nothing is kept in twice", () => {
  const base = [meal(9, "12:00", { food: "Carrot" }), meal(8, "12:00", { food: "Avocado" }), meal(7, "12:00", { food: "Banana" })];
  // A soy yoghurt typed "Plain yoghurt" and logged with Soy: milk is not in her log.
  const soy = logOf([...base, meal(6, "12:00", { food: "Plain yoghurt", allergen: "Soy" })]);
  for (const perDay of [1, 2, 3]) {
    const ps = fill(soy, {}, { perDay });
    const milk = ps.filter((p) => p.meal.allergen === "Milk");
    assert.ok(milk.length <= 1, brief(ps).join(" | "));
    for (const p of milk) assert.deepEqual([p.tag, p.row], ["new", 0], brief(ps).join(" | "));
    assert.equal(ps.some((p) => p.tag === "kept"), false, "what the food carries is not known: it is not what keeps soy in");
    keeps(ps, soy, {}, false);
  }
  // The soy yoghurt alone in her log: no milk before three foods are logged.
  assert.equal(fill(logOf([meal(6, "12:00", { food: "Plain yoghurt", allergen: "Soy" })])).some((p) => p.meal.allergen === "Milk"), false);
  // Logged with the idea's own allergen, it is kept in once a week as before.
  const milky = logOf([...base, meal(6, "12:00", { food: "Plain yoghurt", allergen: "Milk" })]);
  assert.equal(fill(milky, {}, { perDay: 2 }).filter((p) => p.meal.food === "Plain yoghurt" && p.tag === "kept").length, 1);
});

test("fill, a food dropped for a like name does not come back as the idea of the same name", () => {
  const base = [meal(9, "12:00", { food: "Carrot" }), meal(8, "12:00", { food: "Avocado" }), meal(7, "12:00", { food: "Banana" })];
  const tahina = logOf([...base, meal(7, "18:00", { food: "Sweet potato" }), meal(6, "12:00", { food: "Sweet potato with tahini", allergen: "Sesame" }), meal(2, "09:00", { food: "Tahina", reaction: "Rash" })]);
  assert.deepEqual([...reactedAllergens(tahina)], [], "the known limit: this spelling tells no allergen");
  for (const perDay of [1, 2, 3]) assert.equal(fill(tahina, {}, { perDay }).some((p) => /tahini/i.test(p.meal.food)), false);
  const pastina = logOf([...base, meal(6, "12:00", { food: "Soft pasta, mashed", allergen: "Wheat" }), meal(2, "09:00", { food: "Pastina", reaction: "Rash" })]);
  assert.equal(fill(pastina, {}, { perDay: 3 }).some((p) => /pasta/i.test(p.meal.food)), false);
});

test("fill, an allergen first logged today under a name she already had: that is today's new thing", () => {
  // Porridge is in her log; this morning it was made with milk for the first time.
  const log = logOf([meal(8, "12:00", { food: "Carrot" }), meal(7, "12:00", { food: "Avocado" }), meal(6, "12:00", { food: "Porridge" }), meal(0, "08:00", { food: "Porridge", allergen: "Milk" })]);
  const two = fill(log, {}, { perDay: 2, eatenToday: 1 });
  assert.equal(two.some((p) => p.tag === "new" && (p.date === day(0) || p.date === day(1))), false, brief(two).join(" | "));
  const one = fill(log, {}, { perDay: 1, eatenToday: 1 });
  assert.equal(one.some((p) => p.tag === "new" && p.date === day(1)), false, brief(one).join(" | "));
});

test("applying a fill: only rows that are still empty take a proposal, and a day none applies to is not sent", () => {
  const ps = fill(STEADY, {}, { perDay: 2 });
  const first = week({}, 2)[0];
  assert.deepEqual(applyFill(first, ps), ps.filter((p) => p.date === day(0)).map((p) => p.meal));
  // The first row was filled by hand since: it keeps its meal, and the second still takes its proposal.
  const since = week({ [day(0)]: [{ food: "Mango" }] }, 2)[0];
  assert.deepEqual(applyFill(since, ps), [{ food: "Mango" }, ps.find((p) => p.date === day(0) && p.row === 1)!.meal]);
  // Both rows filled since: nothing applies.
  assert.equal(applyFill(week({ [day(0)]: [{ food: "Mango" }, { food: "Pear" }] }, 2)[0], ps), null);
  assert.equal(applyFill(first, []), null);
  // From 12 months a row gives its meal word to the meal it takes.
  const toddler = planWeek({ v: 1, days: {} }, TODAY, 3, true)[0];
  assert.deepEqual(applyFill(toddler, [{ date: day(0), row: 1, meal: { food: "Carrot mash", recipe: "carrot-mash" }, tag: null }]), [{ food: "Carrot mash", recipe: "carrot-mash", which: "Lunch" }]);
});

test("fill proposes nothing where her log was not read whole, and nothing for a week that is full", () => {
  assert.deepEqual(fill({ ...STEADY, complete: false }), []);
  const full = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [day(i), [{ food: "Carrot" }]]));
  assert.deepEqual(fill(STEADY, full), []);
  assert.deepEqual(fillWeek([], SIX, STEADY, { hold: false, tz: TZ }), []);
});

// ---- the shopping list --------------------------------------------------------------------------

test("the shopping list: each thing once, in the order it is first needed, ideas by what they need and typed foods as typed", () => {
  const plan: MealPlan = readPlan({ meal_plan: { v: 1, days: {
    [day(0)]: [{ food: "Spinach and potato mash", recipe: "spinach-potato-mash" }],
    [day(1)]: [{ food: "Mango" }, { food: "Potato mash", recipe: "potato-mash" }],
    [day(2)]: [{ food: "mango" }, { food: "Something of ours", recipe: "not-one-of-ours" }],
    [day(7)]: [{ food: "Next week" }],
  } } }, TODAY, { recipeRows: true });
  assert.deepEqual(buyList(plan, TODAY), [
    { item: "Potato", date: day(0) },
    { item: "Spinach", date: day(0) },
    { item: "Mango", date: day(1) },
    { item: "Something of ours", date: day(2) },
  ]);
  assert.deepEqual(buyList({ v: 1, days: {} }, TODAY), []);
});
