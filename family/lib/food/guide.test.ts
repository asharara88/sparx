/**
 * The food guide (lib/food/guide.ts): the switch that keeps it off, the band an age reads,
 * what her log says of allergens, which ideas are held, a week filled by its rules, and the
 * shopping list. Every sentence the guide can show is held to docs/HEALTH_CLAIMS.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ALLERGEN_UNPLACED, allergenIn, weekBreaks, allergenStatus, buyList, carrierLogged, fillWeek, firstByName, FOODS_BEFORE_ALLERGENS, gapDays, GUIDE_READER, GUIDE_SOURCE, guideBand, guideSentences, held, heldBack, holdsNew, IDEA_GAP, ideasLevel, mealOfRecipe, namesAllergy, nearReaction, NEW_ALLERGEN_GAP_DAYS, noChip, pointsAt, reactedAllergens, reactionOn, readsIdeaRows, ruledOut, seesIdeas, underOne, unplaced, foodWatchOn, watchOn, watchLines, newFoodNotOn } from "./guide.ts";
import { newParts } from "./watch.ts";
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
  // Only the same word, give or take its ending; only the allergen's own name, what the ideas know it by and the wider list (lib/food/names.ts); and not a word the name says is left out.
  for (const food of ["Veggie mash", "Eggplant", "Peas", "Pastry", "Banana", "Sweet potato", "Egg-free cake", "Peanut-free bar", ""]) assert.deepEqual([...reactedAllergens(logOf([...base, meal(2, "09:00", { food, reaction: "Rash" })]), OPTIONS)], [], food);
  const told = (food: string) => [...reactedAllergens(logOf([...base, meal(2, "09:00", { food, reaction: "Rash" })]), OPTIONS)].sort();
  assert.deepEqual(told("Porridge with milk"), ["milk"], "the allergen's own name");
  assert.deepEqual(told("Cheese"), ["milk"], "the wider list: main read nothing here");
  assert.deepEqual(told("Bread without egg"), ["wheat"], "the bread, not the egg it is made without");
  assert.deepEqual(told("No egg mayo"), ["egg"], "only the word after \"no\" is left out: mayo is read wide");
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
  assert.deepEqual([...reactedAllergens(toast)].sort(), ["egg", "wheat"], "egg by the other day, wheat by the toast");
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
  assert.equal(held(recipeById("broccoli-mash")!, milk, true), true, "the idea itself carries no allergen, and her log holds its title with milk: it is not offered while its own row would say a reaction is on record");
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
  assert.deepEqual([...reactedAllergens(tahina)], ["sesame"], "the wider list knows this spelling too");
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

// ---- the safety fixes of 7 December (docs/HEALTH_CLAIMS.md, P25 to P28) -------------------------
// Each from the smallest case the comparison of 6 December found open, with a control that must still work.

/** Three plain foods in, long clean: enough for a first allergen. */
const BASE = [meal(9, "12:00", { food: "Carrot" }), meal(8, "12:00", { food: "Avocado" }), meal(7, "12:00", { food: "Banana" })];
/** And egg and milk in, with no reaction. */
const KEPT = [...BASE, meal(6, "12:00", { food: "Scrambled egg", allergen: "Egg" }), meal(5, "12:00", { food: "Yoghurt", allergen: "Milk" })];
/** Log it's one tap, as the plan and Meals work it out with the switch on (`holdRow`, `holdIt`). */
const oneTap = (m: PlanMeal, log: FoodLog, baby = true) => {
  const recipe = recipeById(m.recipe);
  return prefill(m, log, recipe, (!!recipe && held(recipe, log, holdsNew(log, ""))) || heldBack(m, log, baby)).oneTap;
};
const EGG = recipeById("egg-hard-boiled")!;
const PEANUT = recipeById("banana-peanut-butter")!;
const days2 = (list: string[]) => list.map((d) => d.slice(8));

test("M1: Fill never brings back a food the Not yet list rules out, and a plain carrot is still filled", () => {
  const log = logOf([...BASE, meal(6, "12:00", { food: "Honey" }), meal(6, "13:00", { food: "Peanuts", allergen: "Peanut" }), meal(5, "12:00", { food: "Cow's milk", allergen: "Milk" }), meal(5, "13:00", { food: "Whole grapes" }), meal(4, "12:00", { food: "Popcorn" }), meal(4, "13:00", { food: "Honeydew melon" })]);
  const foods = fill(log, {}, { perDay: 3 }).map((p) => p.meal.food);
  for (const no of ["Honey", "Peanuts", "Cow's milk", "Whole grapes", "Popcorn"]) assert.equal(foods.includes(no), false, no);
  // The controls: what is safe is still filled, the melon too, and the allergens she has are kept in by a safe food.
  for (const yes of ["Carrot", "Honeydew melon", "Banana with peanut butter", "Plain yoghurt"]) assert.ok(foods.includes(yes), yes);
  assert.ok(fill(log, {}, { perDay: 3 }).some((p) => p.tag === "kept" && p.meal.allergen === "Peanut"), "peanut is kept in, as smooth peanut butter");
});

test("M1: no one tap, and no chip, for a Not yet food under 12 months; a carrot mash is still one tap", () => {
  const log = logOf([...BASE, meal(6, "12:00", { food: "Toast with honey" }), meal(6, "13:00", { food: "Cashews", allergen: "Tree nuts" }), meal(5, "12:00", { food: "Cow's milk", allergen: "Milk" }), meal(5, "13:00", { food: "Soft boiled egg, runny", allergen: "Egg" }), meal(4, "12:00", { food: "Honeydew melon" }), meal(4, "13:00", { food: "Peanut butter", allergen: "Peanut" }), meal(3, "12:00", { food: "Carrot mash" })]);
  for (const no of ["Toast with honey", "Cashews", "Cow's milk", "Soft boiled egg, runny"]) {
    assert.equal(heldBack({ food: no }, log, true), true, no);
    assert.equal(oneTap({ food: no }, log), false, no);
    // Main saved each of them in one tap; from 12 months the guide and its list have ended.
    assert.equal(prefill({ food: no }, log, null, pointsAt({ food: no }, log)).oneTap, true, `${no}, as it was`);
    assert.equal(heldBack({ food: no }, log, false), false, `${no}, from 12 months`);
  }
  for (const yes of ["Honeydew melon", "Peanut butter", "Carrot mash", "Carrot"]) {
    assert.equal(heldBack({ food: yes }, log, true), false, yes);
    assert.equal(oneTap({ food: yes }, log), true, yes);
  }
  assert.equal(oneTap({ food: "Carrot mash", recipe: "carrot-mash" }, log), true, "the idea, planned from its page");
});

test("M1: the Not yet list is read under 12 months: also before 24 weeks and with no birth date", () => {
  // A baby of five months whose meals are logged, and a child with no birth date: the guide has no band for either.
  for (const age of [120, 150, 167, 168, 365, null, Number.NaN]) assert.equal(underOne(age), true, String(age));
  assert.equal(guideBand(150), null);
  assert.equal(guideBand(null), null);
  const log = logOf([...BASE, meal(3, "12:00", { food: "Honey" }), meal(2, "12:00", { food: "Carrot mash" })]);
  assert.equal(oneTap({ food: "Honey" }, log, underOne(150)), false, "honey at five months is not one tap");
  assert.equal(noChip("Honey", log, underOne(null)), true, "nor a chip, with no birth date");
  // The controls: from the day after her first birthday the list has ended, and a carrot mash is one tap at any age.
  assert.equal(underOne(366), false);
  assert.equal(oneTap({ food: "Honey" }, log, underOne(366)), true);
  assert.equal(oneTap({ food: "Carrot mash" }, log, underOne(150)), true);
  assert.equal(noChip("Carrot mash", log, underOne(150)), false);
});

test("M2: after a reaction, a food named with that allergen is held whatever it was saved with", () => {
  // Rash after yoghurt, saved with Milk. Labneh, laban and cheese on toast were saved with None, long before.
  const milk = logOf([...BASE, meal(6, "12:00", { food: "Labneh" }), meal(6, "13:00", { food: "Cheese on toast" }), meal(5, "12:00", { food: "Laban" }), meal(4, "12:00", { food: "Plain yoghurt", allergen: "Milk", reaction: "Rash" })]);
  const filled = fill(milk, {}, { perDay: 3 }).map((p) => p.meal.food);
  for (const no of ["Labneh", "Cheese on toast", "Laban"]) {
    assert.equal(filled.includes(no), false, `${no}: not filled`);
    assert.equal(pointsAt({ food: no }, milk), true, `${no}: no chip`);
    assert.equal(oneTap({ food: no }, milk), false, `${no}: not one tap`);
  }
  // The same for egg and a mayo sandwich, fish and salmon, sesame and hummus.
  for (const [food, allergen, later] of [["Scrambled egg", "Egg", "Mayo sandwich"], ["White fish", "Fish", "Salmon"], ["Tahini", "Sesame", "Hummus"]]) {
    const log = logOf([...BASE, meal(6, "12:00", { food: later }), meal(4, "12:00", { food, allergen, reaction: "Rash" })]);
    assert.equal(pointsAt({ food: later }, log), true, later);
    assert.equal(oneTap({ food: later }, log), false, later);
    assert.equal(fill(log).some((p) => p.meal.food === later), false, later);
  }
  // The control: a plain carrot is still filled and still one tap.
  assert.ok(filled.includes("Carrot"));
  assert.equal(oneTap({ food: "Carrot" }, milk), true);
});

test("M2: a reaction after a food whose name holds an allergen points at it, saved with None or not", () => {
  for (const [food, allergen, idea] of [["Salmon", "fish", "white-fish-potato-mash"], ["Hummus", "sesame", "sweet-potato-tahini"], ["Cheese", "milk", "plain-yoghurt"], ["Labneh", "milk", "plain-yoghurt"]]) {
    const log = logOf([...KEPT, meal(1, "09:00", { food, reaction: "Rash" })]);
    assert.deepEqual([...reactedAllergens(log)], [allergen], food);
    assert.equal(unplaced(log), false, `${food}: placed`);
    assert.equal(held(recipeById(idea)!, log, false), true, `${food}: the idea is held`);
    // What it does not point at stays: egg is still kept in, and still one tap.
    assert.ok(fill(log).some((p) => p.tag === "kept" && p.meal.food === "Scrambled egg"), `${food}: egg stays`);
    assert.equal(oneTap({ food: "Scrambled egg" }, log), true, `${food}: egg is one tap`);
  }
  // Milk is pointed at by "Cheese": the yoghurt she had is no longer kept in, nor one tap.
  const cheese = logOf([...KEPT, meal(1, "09:00", { food: "Cheese", reaction: "Rash" })]);
  assert.equal(fill(cheese).some((p) => /yoghurt/i.test(p.meal.food)), false);
  assert.equal(oneTap({ food: "Yoghurt" }, cheese), false);
});

test("M3: a logged food whose name holds an allergen she has not tried is a first taste, and never counts it as tried", () => {
  const log = logOf([...BASE, meal(1, "12:00", { food: "Peanut butter toast" })]);
  const ps = fill(log);
  // Not again as an ordinary food, and the first egg three days or more after it (it was yesterday).
  assert.equal(ps.some((p) => p.meal.food === "Peanut butter toast"), false);
  const first = ps.find((p) => p.meal.allergen);
  assert.ok(first && first.date >= day(2), `the first allergen on ${first?.date}`);
  assert.deepEqual(brief(ps).slice(0, 4), ["02:Banana", "03:Broccoli mash (new)", "04:Avocado", "05:Hard-boiled egg, mashed (new)"]);
  // Peanut is not tried, not in, not on the card: only what a parent picks counts.
  assert.equal(allergenIn(log, "Peanut"), false);
  assert.ok(allergenStatus(log, OPTIONS).notYet.includes("Peanut"));
  assert.deepEqual(allergenStatus(log, OPTIONS).kept, []);
  // The control: with no such food in her log, the first egg is today.
  assert.equal(brief(fill(logOf(BASE)))[0], "02:Hard-boiled egg, mashed (new)");
});

test("M3: a food typed on the plan whose name holds an allergen keeps the next first taste three days away", () => {
  const log = logOf(BASE);
  const typed = fill(log, { [day(1)]: [{ food: "Hummus" }] });
  const egg = typed.find((p) => p.meal.allergen === "Egg");
  assert.ok(egg && egg.date >= day(4), `egg on ${egg?.date}`);
  assert.equal(typed.filter((p) => p.meal.allergen).length, 1, "one first taste in the week");
  // The control: a plain new food typed on the same row leaves the egg where the rules for new foods put it, two days after.
  assert.equal(fill(log, { [day(1)]: [{ food: "Pear" }] }).find((p) => p.meal.allergen)?.date, day(3));
  // A typed yoghurt, with nothing picked, is a first taste of milk on its day too.
  assert.ok((fill(log, { [day(1)]: [{ food: "Yoghurt" }] }).find((p) => p.meal.allergen)?.date ?? "") >= day(4));
});

test("M3: her foods' chips leave out a first taste by its name, and bring it back once the allergen is in", () => {
  // Saved with None six days ago: a tap on its chip would plan a first taste of peanut on any day.
  const first = logOf([...BASE, meal(6, "12:00", { food: "Peanut butter toast" })]);
  assert.equal(firstByName("Peanut butter toast", first), true);
  assert.equal(noChip("Peanut butter toast", first, true), true);
  assert.equal(pointsAt({ food: "Peanut butter toast" }, first), false, "main offered the chip");
  // Saved with Milk, which is in; wheat is not.
  const cheese = logOf([...BASE, meal(8, "12:00", { food: "Plain yoghurt", allergen: "Milk" }), meal(6, "12:00", { food: "Cheese on toast", allergen: "Milk" })]);
  assert.equal(noChip("Cheese on toast", cheese, true), true);
  assert.equal(noChip("Plain yoghurt", cheese, true), false);
  // The controls: once peanut and wheat are in her log the chip is back, and a plain food always has one.
  const both = logOf([...BASE, meal(9, "13:00", { food: "Banana with peanut butter", allergen: "Peanut" }), meal(8, "13:00", { food: "Soft pasta, mashed", allergen: "Wheat" }), meal(6, "12:00", { food: "Peanut butter toast" })]);
  assert.equal(firstByName("Peanut butter toast", both), false);
  assert.equal(noChip("Peanut butter toast", both, true), false);
  assert.equal(noChip("Carrot", first, true), false);
});

test("M3: the chips read a name for a first taste under 12 months only: the three days are the guide's rule, and end with it", () => {
  // "Toast" always saved with None, so wheat is not in her log: a first taste by its name.
  const log = logOf([...BASE, meal(6, "12:00", { food: "Toast" }), meal(4, "12:00", { food: "Toast" })]);
  assert.equal(firstByName("Toast", log), true);
  assert.equal(noChip("Toast", log, underOne(184)), true, "a baby of 184 days: no chip");
  assert.equal(noChip("Toast", log, underOne(400)), false, "a child of 400 days keeps the chip, as on main");
  // Never less careful than main at any age: what a reaction points at, and an allergen food while one cannot be placed, still have no chip.
  assert.equal(noChip("Toast", logOf([...BASE, meal(6, "12:00", { food: "Toast" }), meal(2, "12:00", { food: "Bread", allergen: "Wheat", reaction: "Rash" })]), underOne(400)), true);
  assert.equal(noChip("Toast", logOf([...BASE, meal(6, "12:00", { food: "Toast" }), meal(2, "12:00", { reaction: "Rash" })]), underOne(400)), true);
});

test("M4: the days a first taste may not go on: within three days of another, logged or planned", () => {
  const log = logOf(BASE);
  const none: MealPlan = { v: 1, days: {} };
  assert.equal(NEW_ALLERGEN_GAP_DAYS, 3);
  assert.match(IDEA_GAP, /within three days/);
  assert.deepEqual(gapDays(EGG, log, none, TODAY, TZ), [], "nothing logged, nothing planned: every day is open");
  // Egg planned today: peanut not today, tomorrow or the day after. Both on one day, or a day apart, is what main allowed.
  assert.deepEqual(days2(gapDays(PEANUT, log, { v: 1, days: { [day(0)]: [mealOfRecipe(EGG)] } }, TODAY, TZ)), ["02", "03", "04"]);
  // Egg planned for the fourth day: two days on either side of it are closed.
  assert.deepEqual(days2(gapDays(PEANUT, log, { v: 1, days: { [day(3)]: [mealOfRecipe(EGG)] } }, TODAY, TZ)), ["03", "04", "05", "06", "07"]);
  // Her first egg was logged this morning: "Plan it" for peanut does not offer today or the two days after.
  const morning = logOf([...BASE, meal(0, "08:00", { food: "Hard-boiled egg, mashed", allergen: "Egg" })]);
  assert.deepEqual(days2(gapDays(PEANUT, morning, none, TODAY, TZ)), ["02", "03", "04"]);
  // Her first egg four days ago: nothing waits.
  assert.deepEqual(gapDays(PEANUT, logOf([...BASE, meal(4, "08:00", { food: "Egg", allergen: "Egg" })]), none, TODAY, TZ), []);
});

test("M4: the gap reads a food's name too, leaves the idea's own rows out, and asks nothing of an idea that is no first taste", () => {
  const log = logOf(BASE);
  // A typed "Peanut butter toast" tomorrow is a first taste on its day.
  assert.deepEqual(days2(gapDays(EGG, log, { v: 1, days: { [day(1)]: [{ food: "Peanut butter toast" }] } }, TODAY, TZ)), ["02", "03", "04", "05"]);
  // Logged yesterday with None: today and tomorrow are closed.
  assert.deepEqual(days2(gapDays(EGG, logOf([...BASE, meal(1, "12:00", { food: "Peanut butter toast" })]), { v: 1, days: {} }, TODAY, TZ)), ["02", "03"]);
  // The idea's own row is not another first taste; a plain food on the plan is none.
  assert.deepEqual(gapDays(EGG, log, { v: 1, days: { [day(2)]: [mealOfRecipe(EGG)], [day(3)]: [{ food: "Carrot" }] } }, TODAY, TZ), []);
  // An idea with no allergen, and one whose allergen is in her log, wait for nothing.
  assert.deepEqual(gapDays(recipeById("carrot-mash")!, log, { v: 1, days: { [day(1)]: [mealOfRecipe(EGG)] } }, TODAY, TZ), []);
  assert.deepEqual(gapDays(EGG, logOf(KEPT), { v: 1, days: { [day(1)]: [mealOfRecipe(PEANUT)] } }, TODAY, TZ), []);
});

test("M5: a reaction that cannot be placed holds every allergen: none filled, none offered, none in one tap", () => {
  // The Meal entry always asks what was eaten: a reaction logged alone carries what was typed ("Rash"), read as a food the app does not know. An entry with no food (none can be saved through the app) is read the same way.
  for (const rash of [{}, { food: "Rash" }, { food: "Nothing" }, { food: "Red pepper" }, { food: "Pancake" }, { food: "French toast" }, { food: "Toast with jam" }]) {
    const log = logOf([...KEPT, meal(1, "09:00", { ...rash, reaction: "Rash" })]);
    const what = JSON.stringify(rash);
    assert.equal(unplaced(log), true, what);
    const ps = fill(log);
    assert.equal(ps.some((p) => p.meal.allergen || p.tag === "kept" || /egg|yoghurt/i.test(p.meal.food)), false, `${what}: nothing with an allergen is filled`);
    for (const r of SIX.filter((i) => i.allergen)) assert.equal(held(r, log, true), true, `${what}: ${r.title} is held`);
    assert.equal(oneTap({ food: "Scrambled egg" }, log), false, `${what}: egg is not one tap`);
    assert.equal(oneTap({ food: "Yoghurt" }, log), false, `${what}: yoghurt is not one tap`);
    assert.equal(oneTap({ food: "Plain yoghurt", recipe: "plain-yoghurt", allergen: "Milk" }, log), false, what);
    // The controls: plain foods are still filled, and a plain carrot is still one tap.
    assert.equal(ps.length, 7, what);
    assert.equal(oneTap({ food: "Carrot" }, log), true, what);
  }
  assert.ok(guideSentences().includes(ALLERGEN_UNPLACED));
  assert.match(ALLERGEN_UNPLACED, /ask the doctor first/);
  // A meal already on the plan keeps its row and its place on the list to buy (the last M5 test below), so the line does not say that nothing is planned.
  assert.equal(ALLERGEN_UNPLACED, "A reaction is on record after a meal that may have held an allergen. Nothing with an allergen is offered: ask the doctor first.");
});

test("M5: while a reaction cannot be placed, a plain idea her log holds an allergen for is held too", () => {
  // Broccoli mash is an idea with no allergen of its own, but she had it made with milk once; then a rash the app cannot place.
  const log = logOf([...KEPT, meal(3, "12:00", { food: "Broccoli mash", allergen: "Milk" }), meal(1, "09:00", { food: "Rash", reaction: "Rash" })]);
  assert.equal(unplaced(log), true);
  const broccoli = recipeById("broccoli-mash")!;
  assert.equal(broccoli.allergen, null, "the idea itself carries none");
  assert.equal(held(broccoli, log, true), true, "but her log holds milk for it: it is not offered");
  assert.equal(heldBack(mealOfRecipe(broccoli), log, false), true, "and not saved in one tap, as before");
  // The control: an idea with no allergen of its own or in her log is still offered.
  assert.equal(held(recipeById("carrot-mash")!, log, true), false, "carrot mash is still offered");
});

test("M5: a reaction the app can place holds only what it points at", () => {
  // After a plain food the ideas know: the allergens she has stay in.
  const carrot = logOf([...KEPT, meal(1, "09:00", { food: "Carrot", reaction: "Rash" })]);
  assert.equal(unplaced(carrot), false);
  assert.deepEqual(brief(fill(carrot)).filter((x) => /kept/.test(x)), ["02:Yoghurt (kept)", "03:Scrambled egg (kept)"]);
  assert.equal(oneTap({ food: "Yoghurt" }, carrot), true);
  assert.equal(oneTap({ food: "Carrot" }, carrot), false);
  // After a meal saved with its allergen: only that one.
  const egg = logOf([...KEPT, meal(1, "09:00", { food: "Scrambled egg", allergen: "Egg", reaction: "Rash" })]);
  assert.equal(unplaced(egg), false);
  assert.deepEqual(brief(fill(egg)).filter((x) => /kept/.test(x)), ["02:Yoghurt (kept)"]);
  // An unknown food saved with an allergen is placed by what the parent picked.
  assert.equal(unplaced(logOf([...KEPT, meal(1, "09:00", { food: "Red pepper", allergen: "Egg", reaction: "Rash" })])), false);
  // With nothing on record there is nothing to place.
  assert.equal(unplaced(STEADY), false);
});

test("M5: every word of the name is read: a short word, a crumbed finger food and a name that names nothing are not placed", () => {
  for (const food of ["PB toast", "OJ and toast", "PB&J toast", "Fish fingers", "Fish sticks", "Chicken fingers", "First taste", "Sweets"]) {
    const log = logOf([...KEPT, meal(1, "09:00", { food, reaction: "Rash" })]);
    assert.equal(unplaced(log), true, food);
    assert.equal(fill(log).some((p) => p.meal.allergen || p.tag === "kept"), false, `${food}: nothing with an allergen is filled`);
    assert.equal(oneTap({ food: "Yoghurt" }, log), false, `${food}: yoghurt is not one tap`);
  }
  // What the name does tell is still held: the toast in "PB toast" points at wheat.
  assert.ok(reactedAllergens(logOf([...KEPT, meal(1, "09:00", { food: "PB toast", reaction: "Rash" })])).has("wheat"));
  // The controls: fingers or sticks of a food the app knows, a number, and words of how a food is served place the reaction.
  for (const food of ["Toast fingers", "Carrot sticks", "Omelette fingers", "Egg on toast", "Cow's milk", "Egg 2", "Banana"]) assert.equal(unplaced(logOf([...KEPT, meal(1, "09:00", { food, reaction: "Rash" })])), false, food);
});

test("M5: a reaction saved with its allergen picked is placed, whatever was eaten earlier that day", () => {
  // Mango at 08:00, saved with None; the first egg at 12:00, saved with Egg and a rash. Milk is in and clean.
  const log = logOf([...BASE, meal(9, "13:00", { food: "Yoghurt", allergen: "Milk" }), meal(3, "08:00", { food: "Mango" }), meal(3, "12:00", { food: "Scrambled egg", allergen: "Egg", reaction: "Rash" })]);
  assert.equal(unplaced(log), false);
  assert.deepEqual([...reactedAllergens(log)], ["egg"]);
  assert.equal(oneTap({ food: "Yoghurt" }, log), true, "milk is still one tap");
  assert.ok(fill(log).some((p) => p.tag === "kept" && p.meal.food === "Yoghurt"), "and still kept in");
  // The earlier meal still counts: mango is held, as egg is.
  assert.equal(pointsAt({ food: "Mango" }, log), true);
  assert.equal(oneTap({ food: "Scrambled egg" }, log), false);
  // The control: with nothing picked on the reaction's own meal, the unread meal before it leaves it unplaced.
  assert.equal(unplaced(logOf([...BASE, meal(3, "08:00", { food: "Mango" }), meal(3, "10:30", { food: "Banana", reaction: "Rash" })])), true);
});

test("M5: a reaction that cannot be placed takes the one tap and the chip, not the row's mark or its place on the list to buy", () => {
  // A rash saved on its own 20 days ago; since then yoghurt with Milk and toast with Wheat, clean.
  const log = logOf([meal(40, "12:00", { food: "Carrot mash" }), ...[19, 13, 7].flatMap((d) => [meal(d, "09:00", { food: "Plain yoghurt", allergen: "Milk" }), meal(d, "13:00", { food: "Toast", allergen: "Wheat" })]), meal(20, "12:00", { reaction: "Rash" })]);
  assert.equal(unplaced(log), true);
  const rows: PlanMeal[] = [{ food: "Toast" }, { food: "Plain yoghurt" }, { food: "Pasta with cheese" }, { food: "Plain yoghurt", recipe: "plain-yoghurt", allergen: "Milk" }];
  for (const m of rows) {
    assert.equal(oneTap(m, log), false, `${m.food}: Log it opens the sheet`);
    assert.equal(pointsAt(m, log), false, `${m.food}: the reaction does not point at it`);
    assert.equal(reactionOn(m, log), null, `${m.food}: no mark on its row`);
  }
  const plan: MealPlan = { v: 1, days: { [day(0)]: [rows[0]], [day(1)]: [rows[1]], [day(2)]: [rows[2]], [day(3)]: [{ food: "Carrot mash" }] } };
  assert.deepEqual(buyList(plan, TODAY, (m) => ruledOut(m, log)).map((i) => i.item), ["Toast", "Plain yoghurt", "Pasta with cheese", "Carrot mash"]);
  // Not offered: no chip of her own foods with an allergen, nothing with one filled. The card says of no allergen that it has none.
  assert.equal(noChip("Toast", log, true), true);
  assert.equal(noChip("Plain yoghurt", log, true), true);
  assert.equal(fill(log).some((p) => p.meal.allergen || p.tag === "kept"), false);
  assert.deepEqual(allergenStatus(log, OPTIONS).kept, []);
  // The controls: a carrot mash keeps its chip and its one tap; without the rash the card names both and yoghurt is one tap.
  assert.equal(noChip("Carrot mash", log, true), false);
  assert.equal(oneTap({ food: "Carrot mash" }, log), true);
  const clean = logOf([meal(40, "12:00", { food: "Carrot mash" }), ...[19, 13, 7].flatMap((d) => [meal(d, "09:00", { food: "Plain yoghurt", allergen: "Milk" }), meal(d, "13:00", { food: "Toast", allergen: "Wheat" })])]);
  assert.deepEqual(allergenStatus(clean, OPTIONS).kept, ["Milk", "Wheat"]);
  assert.equal(oneTap({ food: "Plain yoghurt" }, clean), true);
  assert.equal(noChip("Toast", clean, true), false);
});

test("M6: a rash logged alone, or on the next meal, counts against the first egg of that morning", () => {
  const egg = meal(0, "08:00", { food: "Hard-boiled egg, mashed", allergen: "Egg", new_food: "Yes" });
  const planned: PlanMeal = mealOfRecipe(EGG);
  for (const [how, rash] of [["alone", {}], ["on Banana", { food: "Banana" }], ["on a meal with no known food", { food: "Rash after breakfast" }]] as const) {
    const log = logOf([...BASE, meal(6, "12:00", { food: "Yoghurt", allergen: "Milk" }), egg, meal(0, "10:30", { ...rash, reaction: "Rash" })]);
    const card = allergenStatus(log, OPTIONS);
    assert.deepEqual(card.reacted, ["Egg"], `${how}: the card says a reaction is on record after egg`);
    assert.equal(card.kept.includes("Egg") || card.fresh.includes("Egg"), false, how);
    assert.ok(reactedAllergens(log).has("egg"), how);
    assert.equal(held(EGG, log, false), true, `${how}: no chip, no Plan it`);
    assert.equal(oneTap(planned, log), false, `${how}: not one tap`);
    assert.equal(fill(log).some((p) => /egg/i.test(p.meal.food)), false, `${how}: not filled`);
  }
});

test("M6: a meal that had settled is not touched by a later reaction", () => {
  // Egg yesterday morning, clean since midnight; a rash on today's banana is banana's.
  const log = logOf([...BASE, meal(6, "12:00", { food: "Yoghurt", allergen: "Milk" }), meal(1, "08:00", { food: "Hard-boiled egg, mashed", allergen: "Egg" }), meal(0, "10:30", { food: "Banana", reaction: "Rash" })]);
  assert.deepEqual(allergenStatus(log, OPTIONS).reacted, []);
  assert.deepEqual(allergenStatus(log, OPTIONS).kept, ["Egg", "Milk"]);
  assert.equal(held(EGG, log, false), false);
  assert.equal(oneTap(mealOfRecipe(EGG), log), true);
  assert.equal(oneTap({ food: "Banana" }, log), false);
});

test("M7: a meal planned before a reaction that rules it out says so on its row, and leaves the list to buy", () => {
  const log = logOf([...BASE, meal(0, "09:00", { food: "Scrambled egg", allergen: "Egg", reaction: "Rash" })]);
  // The egg idea planned for tomorrow, and an omelette typed for the day after: "Rash on record", where "New" stood.
  assert.equal(reactionOn(mealOfRecipe(EGG), log)?.reaction, "Rash");
  assert.equal(reactionOn({ food: "Omelette" }, log)?.reaction, "Rash");
  assert.equal(reactionOn({ food: "Scrambled egg" }, log)?.reaction, "Rash", "the food itself, as before");
  assert.equal(oneTap(mealOfRecipe(EGG), log), false);
  // The controls: a meal no reaction touches wears nothing, and with nothing on record nothing does.
  assert.equal(reactionOn({ food: "Carrot" }, log), null);
  assert.equal(reactionOn(mealOfRecipe(EGG), STEADY), null);
  // Of two reactions, the row wears the one that rules the meal out.
  const two = logOf([...BASE, meal(3, "09:00", { food: "Scrambled egg", allergen: "Egg", reaction: "Vomiting" }), meal(1, "09:00", { food: "Avocado", reaction: "Rash" })]);
  assert.equal(reactionOn(mealOfRecipe(EGG), two)?.reaction, "Vomiting");
  assert.equal(reactionOn({ food: "Avocado" }, two)?.reaction, "Rash");
  // To buy: what the reaction rules out is left off, the rest stays.
  const plan: MealPlan = { v: 1, days: { [day(1)]: [mealOfRecipe(EGG)], [day(2)]: [{ food: "Carrot" }], [day(3)]: [{ food: "Omelette" }] } };
  assert.deepEqual(buyList(plan, TODAY).map((i) => i.item), ["Egg", "Carrot", "Omelette"], "as it was");
  assert.deepEqual(buyList(plan, TODAY, (m) => ruledOut(m, log)), [{ item: "Carrot", date: day(2) }]);
});

test("M7: the mark and the list to buy follow only a reaction that points at the meal; a first taste that is only held keeps its row", () => {
  // The egg idea planned for the day after tomorrow; then a rash after banana, which the app can place.
  const log = logOf([...BASE, meal(1, "10:00", { food: "Banana", reaction: "Rash" })]);
  const egg = mealOfRecipe(EGG);
  assert.equal(held(EGG, log, holdsNew(log, "")), true, "its page says it is not offered");
  assert.equal(oneTap(egg, log), false, "and Log it opens the sheet");
  assert.equal(reactionOn(egg, log), null, "the row keeps \"New\"");
  assert.deepEqual(buyList({ v: 1, days: { [day(2)]: [egg] } }, TODAY, (m) => ruledOut(m, log)).map((i) => i.item), ["Egg"]);
  // The control: the banana itself wears the mark and is not shopped for.
  assert.equal(reactionOn({ food: "Banana" }, log)?.reaction, "Rash");
  assert.deepEqual(buyList({ v: 1, days: { [day(2)]: [{ food: "Banana" }] } }, TODAY, (m) => ruledOut(m, log)), []);
});

test("M7: a reaction after that very food always points at it, though its name has no word the app reads", () => {
  // "PB" has no word of three letters; the rash was saved on it ten days ago.
  const log = logOf([...BASE, meal(12, "12:00", { food: "PB" }), meal(10, "12:00", { food: "PB", reaction: "Rash" })]);
  const pb: PlanMeal = { food: "PB" };
  assert.equal(reactionOn(pb, log)?.reaction, "Rash", "the row says Rash on record");
  assert.equal(ruledOut(pb, log), true);
  assert.equal(pointsAt(pb, log), true);
  assert.deepEqual(buyList({ v: 1, days: { [day(1)]: [pb], [day(2)]: [{ food: "Carrot" }] } }, TODAY, (m) => ruledOut(m, log)).map((i) => i.item), ["Carrot"], "and the same row is not shopped for");
  assert.equal(oneTap(pb, log), false);
  // The control: another short name, with nothing on record after it.
  assert.equal(ruledOut({ food: "OJ" }, log), false);
});

test("M6: a short-named food a reaction counts against is held and marked, as every food in its reach", () => {
  // "PB" eaten before, and again at 08:00 today; the rash is saved on banana at 10:30, before the 08:00 meal had settled.
  const log = logOf([...BASE, meal(12, "12:00", { food: "PB" }), meal(0, "08:00", { food: "PB" }), meal(0, "10:30", { food: "Banana", reaction: "Rash" })]);
  for (const food of ["PB", "Banana"]) {
    assert.equal(reactionOn({ food }, log)?.reaction, "Rash", food);
    assert.equal(oneTap({ food }, log), false, food);
    assert.equal(noChip(food, log, true), true, food);
    assert.deepEqual(buyList({ v: 1, days: { [day(1)]: [{ food }] } }, TODAY, (m) => ruledOut(m, log)), [], food);
  }
  assert.equal(fill(log, {}, { perDay: 3 }).some((p) => p.meal.food === "PB"), false, "Fill does not propose it");
  // The control: the same food eaten two days before the rash had settled, and nothing counts against it.
  const before = logOf([...BASE, meal(12, "12:00", { food: "PB" }), meal(2, "08:00", { food: "PB" }), meal(0, "10:30", { food: "Banana", reaction: "Rash" })]);
  assert.equal(ruledOut({ food: "PB" }, before), false);
  assert.equal(pointsAt({ food: "PB" }, before), false);
});

test("a short word shared with the food a reaction followed holds the food, with no mark", () => {
  const toast = logOf([...BASE, meal(12, "12:00", { food: "PB" }), meal(11, "12:00", { food: "PB" }), meal(5, "12:00", { food: "PB toast", reaction: "Rash" })]);
  assert.equal(heldBack({ food: "PB" }, toast, true), true, "PB after a rash on PB toast");
  assert.equal(noChip("PB", toast, true), true);
  assert.equal(reactionOn({ food: "PB" }, toast), null, "no reaction is on record after it");
  assert.equal(fill(toast, {}, { perDay: 3 }).some((p) => /^pb/i.test(p.meal.food)), false);
  const pb = logOf([...BASE, meal(5, "12:00", { food: "PB", reaction: "Swelling" })]);
  assert.equal(heldBack({ food: "PB sandwich" }, pb, false), true, "PB sandwich after swelling on PB");
  // The controls: another short name, and a joining word or a number, hold nothing.
  for (const food of ["OJ", "Rice on 2 crackers"]) assert.equal(pointsAt({ food }, logOf([...BASE, meal(5, "12:00", { food: "Carrot on 2 plates", reaction: "Rash" })])), false, food);
});

test("the short-word hold reads no joining word, measure or number as a food", () => {
  // Eaten five times with no reaction, then one rash on a food that shares only a joining word, a measure or a number with it.
  const cases: [string, string, string?][] = [
    ["موز مع شوفان", "بيض مع خبز", "Egg"],
    ["Rice 50 g", "Egg 30 g", "Egg"],
    ["Mango x2", "Egg x2 30 g", "Egg"],
    ["Apple w/ pear", "Egg w/ toast", "Egg"],
    ["Pear 60 ml", "Chicken 30 ml"],
    ["Banana pm", "Avocado pm"],
    ["Rice 2x", "Carrot 2x"],
  ];
  for (const [food, after, allergen] of cases) {
    const log = logOf([...BASE, ...[20, 18, 16, 14, 12].map((d) => meal(d, "12:00", { food })), meal(5, "12:00", { food: after, reaction: "Rash", ...(allergen ? { allergen } : {}) })]);
    assert.equal(nearReaction(food, log), false, `${food} after ${after}`);
    assert.equal(heldBack({ food }, log, false), false, `${food} keeps its one tap after ${after}`);
    assert.equal(noChip(food, log, false), false, `${food} keeps its chip after ${after}`);
  }
  // The control: a real short food word still holds, in a name that also carries a measure.
  const pb = logOf([...BASE, meal(12, "12:00", { food: "PB" }), meal(5, "12:00", { food: "PB toast 30 g", reaction: "Rash" })]);
  assert.equal(nearReaction("PB", pb), true, "PB after a rash on PB toast 30 g");
  assert.equal(heldBack({ food: "PB" }, pb, false), true);
});

test("an amount is no food word: a shared amount marks no other food and keeps it on the list to buy", () => {
  const cases: [string, string][] = [
    ["Banana 100g", "Carrot 100g"],
    ["Rice 2 tsp", "Avocado 2 tsp"],
    ["Pear 1 cup", "Chicken 1 cup"],
    ["Mango 50 grams", "Lentils 50 grams"],
  ];
  for (const [food, after] of cases) {
    const log = logOf([...BASE, meal(5, "12:00", { food: after, reaction: "Rash" })]);
    assert.equal(ruledOut({ food }, log), false, `${food} is not ruled out after a rash on ${after}`);
    assert.equal(reactionOn({ food }, log), null, `${food} wears no mark after ${after}`);
    assert.equal(nearReaction(food, log), false, `${food} is not held after ${after}`);
    assert.deepEqual(buyList({ v: 1, days: { [day(2)]: [{ food }] } }, TODAY, (m) => ruledOut(m, log)).map((i) => i.item), [food], `${food} stays on To buy`);
  }
  // The control: the same food in another amount is still ruled out.
  const carrot = logOf([...BASE, meal(5, "12:00", { food: "Carrot 100g", reaction: "Rash" })]);
  assert.equal(ruledOut({ food: "Carrot 50g" }, carrot), true, "Carrot 50g after a rash on Carrot 100g");
});

test("M7: an idea is not offered when its own row would say a reaction is on record", () => {
  // Carrot mash, banana and oats twice each; then a rash after "Mashed potato", saved with None, which the app can place.
  const log = logOf([...["Carrot mash", "Banana", "Oats"].flatMap((food, i) => [meal(20 + i, "12:00", { food }), meal(15 + i, "12:00", { food })]), meal(5, "12:00", { food: "Mashed potato", reaction: "Rash" })]);
  const hold = holdsNew(log, "");
  assert.equal(unplaced(log), false);
  const sweet = recipeById("sweet-potato-mash")!;
  assert.equal(reactionOn(mealOfRecipe(sweet), log)?.reaction, "Rash", "the row of a sweet potato mash planned before the rash says so");
  assert.equal(held(sweet, log, hold), true, "so it is not a chip, not listed in the guide and has no Plan it");
  assert.equal(fill(log, {}, { perDay: 3 }).some((p) => /potato/i.test(p.meal.food)), false, "and it is not planned by Fill");
  // The control: broccoli mash is offered, planned and unmarked.
  const broccoli = recipeById("broccoli-mash")!;
  assert.equal(held(broccoli, log, hold), false);
  assert.equal(reactionOn(mealOfRecipe(broccoli), log), null);
  assert.ok(fill(log, {}, { perDay: 3 }).some((p) => p.meal.recipe === "broccoli-mash"));
  // No idea that is offered, and no meal Fill proposes, has a row that says a reaction is on record.
  for (const r of SIX) if (!held(r, log, hold)) assert.equal(reactionOn(mealOfRecipe(r), log), null, r.title);
  // A wrong pick: "Plain yoghurt" once saved with Wheat, then a reaction that points at wheat. Main's Fill proposed the yoghurt idea.
  const wrong = logOf([...BASE, meal(30, "12:00", { food: "Plain yoghurt", allergen: "Wheat" }), meal(25, "12:00", { food: "Plain yoghurt", allergen: "Milk" }), meal(10, "12:00", { food: "Bread", allergen: "Wheat", reaction: "Vomiting" })]);
  assert.equal(held(recipeById("plain-yoghurt")!, wrong, holdsNew(wrong, "")), true);
  // And a food of hers that is the title of an older band's idea, after a rash on one of that idea's foods.
  const chicken = recipeById("chicken-vegetables-chopped")!;
  const older = logOf([...BASE, meal(12, "12:00", { food: chicken.title }), meal(11, "12:00", { food: chicken.title }), meal(5, "12:00", { food: "Courgette", reaction: "Rash" })]);
  for (const [l, what] of [[wrong, "the wrong pick"], [older, "the older idea"]] as const) {
    const ps = fill(l, {}, { perDay: 3 });
    assert.ok(ps.length > 0, what);
    for (const p of ps) assert.equal(reactionOn(p.meal, l), null, `${what}: ${p.meal.food}`);
  }
});

test("M7: the mark is a fact of her log: a food that only shares its first letters with the reaction's food is held, and wears no mark", () => {
  const eats = (food: string) => [meal(30, "12:00", { food }), meal(28, "12:00", { food }), meal(26, "12:00", { food })];
  // She eats pear and peas; then a rash on peanut butter, saved with Peanut.
  const log = logOf([...BASE, ...eats("Pear"), ...eats("Peas"), meal(5, "12:00", { food: "Peanut butter", allergen: "Peanut", reaction: "Rash" })]);
  for (const food of ["Pear", "Peas"]) {
    assert.equal(reactionOn({ food }, log), null, `${food}: no rash is on record after it`);
    assert.equal(ruledOut({ food }, log), false, food);
    // The hold is as wide as it was (main's rule): not one tap, no chip at any age, not proposed.
    assert.equal(pointsAt({ food }, log), true, food);
    assert.equal(oneTap({ food }, log), false, food);
    assert.equal(noChip(food, log, false), true, food);
  }
  assert.equal(fill(log, {}, { perDay: 3 }).some((p) => /^pea/i.test(p.meal.food)), false, "Fill proposes neither, nor the pear idea");
  // To buy: the pear and the peas are back on the list; what names peanut is still off it.
  assert.deepEqual(buyList({ v: 1, days: { [day(1)]: [{ food: "Pear" }, { food: "Peas" }, { food: "Peanut butter toast" }] } }, TODAY, (m) => ruledOut(m, log)).map((i) => i.item), ["Pear", "Peas"]);
  // The same for coriander after corn, straw mushrooms after strawberry, and an aubergine after egg.
  for (const [after, food] of [["Corn", "Coriander"], ["Strawberry", "Straw mushrooms"], ["Scrambled egg", "Eggplant"]]) {
    const l = logOf([...BASE, ...eats(food), meal(5, "12:00", { food: after, reaction: "Rash" })]);
    assert.equal(reactionOn({ food }, l), null, `${food} after ${after}`);
    assert.equal(heldBack({ food }, l, false), true, `${food} after ${after}: held, as on main`);
  }
});

test("M7: the whole word, give or take its ending, still wears the mark and leaves the list to buy", () => {
  for (const [after, foods] of [["Carrot", ["Carrots", "Carrot sticks"]], ["Apple", ["Apples", "Apple sauce"]], ["Chicken", ["Chicken soup"]], ["Strawberry", ["Strawberries", "Strawberry yoghurt"]], ["Tomato", ["Tomatoes"]], ["Zucchini", ["Courgette"]]] as const) {
    const log = logOf([...BASE, meal(5, "12:00", { food: after, reaction: "Rash" })]);
    for (const food of foods) {
      assert.equal(reactionOn({ food }, log)?.reaction, "Rash", `${food} after ${after}`);
      assert.deepEqual(buyList({ v: 1, days: { [day(1)]: [{ food }] } }, TODAY, (m) => ruledOut(m, log)), [], `${food} after ${after}`);
      assert.equal(heldBack({ food }, log, false), true, `${food} after ${after}`);
    }
  }
  // An allergen the meal carries or names, and its idea, as before.
  const egg = logOf([...BASE, meal(5, "12:00", { food: "Scrambled egg", allergen: "Egg", reaction: "Rash" })]);
  for (const m of [{ food: "Eggs" }, { food: "Eggy bread" }, { food: "Omelette" }, { food: "Mayo sandwich" }, { food: "Something", allergen: "Egg" }, mealOfRecipe(EGG)] as PlanMeal[]) assert.equal(reactionOn(m, egg)?.reaction, "Rash", m.food);
  // Named by a word of its own, give or take the ending, after a reaction that points at the allergen from another food.
  const omelette = logOf([...BASE, meal(5, "12:00", { food: "Omelette", allergen: "Egg", reaction: "Rash" })]);
  assert.equal(reactionOn({ food: "Eggy bread" }, omelette)?.reaction, "Rash");
  const yoghurt = logOf([...BASE, meal(5, "12:00", { food: "Yoghurt", allergen: "Milk", reaction: "Rash" })]);
  assert.equal(reactionOn({ food: "Milky rice" }, yoghurt)?.reaction, "Rash");
  // Rule 9: a name that sets the allergen aside by another word than the allergen's own still wears the mark; one that leaves the allergen's word out does not.
  for (const food of ["Egg yolk", "Custard"]) assert.equal(reactionOn({ food }, egg)?.reaction, "Rash", food);
  assert.equal(reactionOn({ food: "Dairy-free yoghurt" }, yoghurt)?.reaction, "Rash");
  assert.equal(reactionOn({ food: "Egg-free pasta" }, egg), null);
  // A name that sets the allergen aside, or only starts as it does, is held and wears no mark.
  for (const [food, l] of [["Oat milk", yoghurt], ["Eggplant", omelette], ["Egg-free pasta", omelette]] as const) {
    assert.equal(reactionOn({ food }, l), null, food);
    assert.equal(heldBack({ food }, l, false), true, food);
  }
  // The same when the reaction's own food was typed with the word the name sets aside or leaves out.
  const scrambled = logOf([...BASE, meal(5, "12:00", { food: "Scrambled egg", allergen: "Egg", reaction: "Rash" })]);
  const porridge = logOf([...BASE, meal(5, "12:00", { food: "Porridge with milk", allergen: "Milk", reaction: "Rash" })]);
  const carrot = logOf([...BASE, meal(5, "12:00", { food: "Carrot", reaction: "Rash" })]);
  for (const [food, l] of [["Egg-free pasta", scrambled], ["Pasta without egg", scrambled], ["Oat milk", porridge], ["Soup without carrot", carrot]] as const) {
    assert.equal(reactionOn({ food }, l), null, food);
    assert.deepEqual(buyList({ v: 1, days: { [day(1)]: [{ food }] } }, TODAY, (m) => ruledOut(m, l)).length, 1, food);
    assert.equal(heldBack({ food }, l, false), true, food);
  }
  for (const [food, l] of [["Egg yolk", scrambled], ["Eggy bread", scrambled], ["Porridge", porridge], ["Carrot sticks", carrot]] as const) assert.equal(reactionOn({ food }, l)?.reaction, "Rash", food);
  // Whatever wears the mark is held: the mark never shows on a row Log it saves in one tap.
  for (const food of ["Carrots", "Pear", "Eggs", "Eggplant", "Banana", "Avocado"]) assert.ok(!ruledOut({ food }, egg) || pointsAt({ food }, egg), food);
});

test("M8: an egg yolk or an oat milk saved with the allergen does not count it as tried", () => {
  const log = logOf([...BASE, meal(5, "12:00", { food: "Egg yolk", allergen: "Egg" }), meal(4, "12:00", { food: "Oat milk", allergen: "Milk" })]);
  // The card: logged, and not "no reaction on record".
  assert.deepEqual(allergenStatus(log, OPTIONS).kept, []);
  assert.deepEqual(allergenStatus(log, OPTIONS).fresh, ["Egg", "Milk"]);
  assert.equal(allergenIn(log, "Egg"), false);
  // Fill keeps neither in, plans neither food again, and the whole egg is still a first taste.
  const ps = fill(log);
  assert.equal(ps.some((p) => p.tag === "kept" || /yolk|oat/i.test(p.meal.food)), false);
  assert.equal(brief(ps)[0], "02:Hard-boiled egg, mashed (new)");
  assert.deepEqual(days2(gapDays(EGG, log, { v: 1, days: { [day(0)]: [mealOfRecipe(PEANUT)] } }, TODAY, TZ)), ["02", "03", "04"], "and it keeps the gap as one");
  // A yolk first eaten this morning: no egg at all this week, as before.
  assert.equal(fill(logOf([...BASE, meal(0, "08:00", { food: "Egg yolk", allergen: "Egg" })])).some((p) => /egg/i.test(p.meal.food)), false);
  // The control: the whole egg, saved with Egg, is tried and kept in.
  const whole = logOf([...BASE, meal(5, "12:00", { food: "Scrambled egg", allergen: "Egg" })]);
  assert.deepEqual(allergenStatus(whole, OPTIONS).kept, ["Egg"]);
  assert.equal(allergenIn(whole, "Egg"), true);
  assert.ok(brief(fill(whole)).includes("03:Scrambled egg (kept)"));
});

test("M8: after a set-aside meal, the first taste that counts starts the three days", () => {
  const none: MealPlan = { v: 1, days: {} };
  // "Egg yolk" saved with Egg 20 days ago; the first whole egg this morning.
  const today = logOf([...BASE, meal(20, "12:00", { food: "Egg yolk", allergen: "Egg" }), meal(0, "08:00", { food: "Scrambled egg", allergen: "Egg" })]);
  assert.deepEqual(days2(gapDays(PEANUT, today, none, TODAY, TZ)), ["02", "03", "04"]);
  const first = fill(today).find((p) => p.meal.allergen && p.tag === "new");
  assert.ok(first && first.date >= day(3), `the next first taste on ${first?.date}`);
  // The same with "Oat milk" saved with Milk, then the first yoghurt yesterday.
  const milk = logOf([...BASE, meal(25, "12:00", { food: "Oat milk", allergen: "Milk" }), meal(1, "08:00", { food: "Plain yoghurt", allergen: "Milk" })]);
  assert.deepEqual(days2(gapDays(EGG, milk, none, TODAY, TZ)), ["02", "03"]);
  // The controls: the same morning without the yolk reads the same, and a whole egg 20 days ago keeps nothing waiting.
  assert.deepEqual(days2(gapDays(PEANUT, logOf([...BASE, meal(0, "08:00", { food: "Scrambled egg", allergen: "Egg" })]), none, TODAY, TZ)), ["02", "03", "04"]);
  assert.deepEqual(gapDays(PEANUT, logOf([...BASE, meal(20, "12:00", { food: "Scrambled egg", allergen: "Egg" }), meal(0, "08:00", { food: "Egg yolk", allergen: "Egg" })]), none, TODAY, TZ), []);
});

test("M9: the guide and every idea say that no paediatrician has read them, beside the NHS credit", () => {
  assert.equal(GUIDE_READER, "Not yet read by a paediatrician.");
  assert.equal(GUIDE_SOURCE, "NHS first foods guidance. Not yet read by a paediatrician. The doctor knows this child.");
  // The reader's six words put the guide at 152 where an allergen is in her log with no reaction; the credit gave two up, so the page keeps to its 150 (docs/DESIGN.md).
  assert.equal(GUIDE_SOURCE.split(" ").length, 15);
  for (const s of [GUIDE_READER, GUIDE_SOURCE, IDEA_GAP, ALLERGEN_UNPLACED]) {
    assert.ok(guideSentences().includes(s), s);
    assert.ok(REGISTER.includes(`| ${s} |`), `"${s}" has its own row in the register`);
  }
  // The register names no reader against any row yet, and says the rows added since were read by no one: the line goes only when that changes.
  assert.match(REGISTER, /wants the reader's name against\s+each row/);
  assert.match(REGISTER, /\*\*have not been read by anyone\*\*/);
});

// ---- Fill's limits, named row by row (Meals PR 3) ----------------------------------------------

/** STEADY's meals, to add a morning to. */
const STEADY_MEALS = [meal(8, "12:00", { food: "Carrot" }), meal(7, "12:00", { food: "Avocado" }), meal(6, "12:00", { food: "Banana" }), meal(5, "12:00", { food: "Yoghurt", allergen: "Milk" })];
/** Each break as "date:row rule", for reading. */
const breaks = (log: FoodLog, days: Record<string, PlanMeal[]>, perDay = 1) => weekBreaks(week(days, perDay), log, SIX, TZ).map((b) => `${b.date.slice(8)}:${b.row} ${b.rule}`).sort();

test("weekBreaks: a clean week has none; an idea new on Monday is not new again on Wednesday", () => {
  assert.deepEqual(breaks(STEADY, {}), []);
  assert.deepEqual(breaks(STEADY, { [day(1)]: [{ food: "Carrot" }], [day(2)]: [{ food: "Banana" }], [day(3)]: [{ food: "Yoghurt" }] }), []);
  assert.deepEqual(breaks(STEADY, { [day(1)]: [{ food: "Pear mash", recipe: "pear-mash" }], [day(3)]: [{ food: "Pear mash", recipe: "pear-mash" }], [day(4)]: [{ food: "Carrot" }] }), []);
  assert.deepEqual(breaks(STEADY, { [day(1)]: [{ food: "Pear" }], [day(3)]: [{ food: "Mango" }], [day(5)]: [{ food: "Kiwi" }] }), [], "a day between new foods");
});

test("weekBreaks: two new on a day, new on days running, and a food twice on a day", () => {
  assert.deepEqual(breaks(STEADY, { [day(2)]: [{ food: "Pear" }, { food: "Mango" }] }, 2), ["04:0 new", "04:1 new"]);
  assert.deepEqual(breaks(STEADY, { [day(2)]: [{ food: "Pear" }], [day(3)]: [{ food: "Mango" }] }), ["04:0 running", "05:0 running"]);
  assert.deepEqual(breaks(STEADY, { [day(2)]: [{ food: "Carrot" }, { food: "carrot " }] }, 2), ["04:1 twice"]);
  // A first allergen typed on a known food is new to her.
  assert.deepEqual(breaks(STEADY, { [day(2)]: [{ food: "Banana", allergen: "Egg" }], [day(3)]: [{ food: "Pear" }] }), ["04:0 running", "05:0 running"]);
  // So is a food whose name may hold an allergen that is not in her log, saved with nothing.
  assert.deepEqual(breaks(STEADY, { [day(2)]: [{ food: "Scrambled egg" }], [day(3)]: [{ food: "Pear" }] }), ["04:0 running", "05:0 running"]);
});

test("weekBreaks: what was first logged today or yesterday counts, as Fill counts it", () => {
  const morning = logOf([...STEADY_MEALS, meal(0, "08:00", { food: "Kiwi" })]);
  assert.deepEqual(breaks(morning, { [day(1)]: [{ food: "Pear" }] }), ["03:0 running"], "tomorrow, after a first taste this morning");
  assert.deepEqual(breaks(morning, { [day(0)]: [{ food: "Pear" }] }), ["02:0 new"], "today, beside it");
  const yesterday = logOf([...STEADY_MEALS, meal(1, "09:00", { food: "Kiwi" })]);
  assert.deepEqual(breaks(yesterday, { [day(0)]: [{ food: "Pear" }] }), ["02:0 running"], "today, after one yesterday");
  assert.deepEqual(breaks(yesterday, { [day(1)]: [{ food: "Pear" }] }), []);
});

/** A small seeded random, so a failure can be run again. */
function seeded(seed: number) {
  let x = seed >>> 0;
  return () => ((x = (Math.imul(x ^ (x >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 2 ** 32);
}

test("weekBreaks and fillWeek are one set of rules: no row Fill proposes is ever named", () => {
  const logs = [NOTHING, STEADY, RASH, logOf(BASE), logOf(KEPT), logOf([...KEPT, meal(0, "08:00", { food: "Kiwi" })]), logOf([...KEPT, meal(1, "09:00", { food: "Toast", allergen: "Wheat" })])];
  const typed: PlanMeal[] = [{ food: "Carrot" }, { food: "Banana" }, { food: "Pear" }, { food: "Mango" }, { food: "Kiwi" }, { food: "Scrambled egg" }, { food: "Yoghurt" }, { food: "Banana", allergen: "Egg" }, ...SIX.slice(0, 12).map(mealOfRecipe)];
  const rnd = seeded(20261210);
  let proposed = 0;
  for (let i = 0; i < 500; i++) {
    const log = logs[i % logs.length];
    const perDay = 1 + Math.floor(rnd() * 3);
    const days: Record<string, PlanMeal[]> = {};
    for (let d = 0; d < 7; d++) {
      const n = Math.floor(rnd() * (perDay + 1));
      const meals = Array.from({ length: n }, () => typed[Math.floor(rnd() * typed.length)]);
      if (meals.length > 0) days[day(d)] = meals;
    }
    const before = week(days, perDay);
    const ps = fillWeek(before, SIX, log, { hold: holdsNew(log, ""), tz: TZ });
    proposed += ps.length;
    const filled: Record<string, PlanMeal[]> = {};
    for (const d of before) filled[d.date] = applyFill(d, ps) ?? d.rows.flatMap((r) => (r.meal ? [r.meal] : []));
    const named = weekBreaks(week(filled, perDay), log, SIX, TZ);
    for (const p of ps) assert.equal(named.some((b) => b.date === p.date && b.row === p.row), false, `week ${i}: ${p.date} row ${p.row} ${p.meal.food} is named ${JSON.stringify(named.filter((b) => b.date === p.date))}`);
  }
  assert.ok(proposed > 300, `the walk proposed ${proposed} meals`);
});

// ---- the new-food watch (docs/HEALTH_CLAIMS.md, P30 to P34) -----------------------------------

test("every sentence of the new-food watch is in docs/HEALTH_CLAIMS.md as its own cell, and none says she or he", () => {
  for (const s of watchLines()) {
    assert.ok(REGISTER.includes(`| ${s} |`), `not in the register: ${s}`);
    assert.ok(!/\b(she|her|he|him|his)\b/i.test(s), s);
  }
});

test("foodWatchOn: only 1 is on; watchOn needs both switches, a child under 12 months and the Meal type", () => {
  for (const raw of [undefined, "", "0", "true", "on"]) assert.equal(foodWatchOn(raw), false, String(raw));
  assert.ok(foodWatchOn("1") && foodWatchOn(" 1 "));
  assert.equal(watchOn(false, "parents", true, true), false, "FOOD_WATCH off, MEAL_IDEAS on");
  assert.equal(watchOn(true, "off", true, true), false, "MEAL_IDEAS unset");
  assert.equal(watchOn(true, "parents", true, true), true);
  assert.equal(watchOn(true, "all", true, true), true);
  assert.equal(watchOn(true, "parents", underOne(140), true), true, "20 weeks");
  assert.equal(watchOn(true, "parents", underOne(null), true), true, "no birth date");
  assert.equal(watchOn(true, "parents", underOne(400), true), false, "13 months");
  assert.equal(watchOn(true, "parents", true, false), false, "no Meal type");
});

test("weekBreaks with the watch on: a new food before the next new food's day is `watch`; 2 days apart `running`; 3 days apart nothing", () => {
  const brk = (days: Record<string, PlanMeal[]>, newFrom: string) => weekBreaks(week(days), STEADY, SIX, TZ, newFrom).map((b) => `${b.date.slice(8)} ${b.rule}`).sort();
  assert.deepEqual(brk({ [day(1)]: [{ food: "Pear" }] }, day(2)), [`${day(1).slice(8)} watch`]);
  assert.ok(brk({ [day(2)]: [{ food: "Pear" }], [day(4)]: [{ food: "Kiwi" }] }, day(0)).some((b) => b.endsWith("running")));
  assert.deepEqual(brk({ [day(2)]: [{ food: "Pear" }], [day(5)]: [{ food: "Kiwi" }] }, day(0)), []);
  assert.ok(brk({ [day(2)]: [{ food: "Pear and kiwi" }] }, day(0)).some((b) => b.endsWith("new")), "two new foods in one meal");
});

test("fillWeek with the watch on: no new food before the next new food's day, 3 days apart, never two in one meal", () => {
  const newFrom = day(2);
  const ps = fillWeek(week(), SIX, STEADY, { hold: holdsNew(STEADY, ""), tz: TZ, newFrom });
  const fresh = ps.filter((p) => newParts(p.meal.food, STEADY).length > 0);
  assert.ok(fresh.every((p) => p.date >= newFrom), "none before it");
  assert.ok(fresh.every((p) => newParts(p.meal.food, STEADY).length === 1), "one new part a meal");
  const dates = [...new Set(fresh.map((p) => p.date))].sort();
  for (let i = 1; i < dates.length; i++) assert.ok(Date.parse(dates[i]) - Date.parse(dates[i - 1]) >= 3 * 86_400_000, `${dates[i - 1]} and ${dates[i]}`);
  const days: Record<string, PlanMeal[]> = {};
  for (const p of ps) (days[p.date] ??= []).push(p.meal);
  assert.deepEqual(weekBreaks(week(days), STEADY, SIX, TZ, newFrom), [], "and weekBreaks names none of it");
});

test("newFoodNotOn: an idea with a new part waits for the next new food's day and keeps 3 days from another; one with none never waits", () => {
  const idea = SIX.find((r) => !r.allergen && newParts(r.title, STEADY).length > 0)!;
  const notOn = newFoodNotOn(idea, STEADY, { v: 1, days: {} }, TODAY, day(3), TZ);
  assert.deepEqual(notOn, [day(0), day(1), day(2)]);
  const planned = newFoodNotOn(idea, STEADY, { v: 1, days: { [day(4)]: [{ food: "Kiwi" }] } }, TODAY, day(0), TZ);
  assert.ok(planned.includes(day(3)) && planned.includes(day(5)) && !planned.includes(day(1)));
  const known = { ...idea, title: "Carrot" };
  assert.deepEqual(newFoodNotOn(known, STEADY, { v: 1, days: {} }, TODAY, day(3), TZ), []);
});
