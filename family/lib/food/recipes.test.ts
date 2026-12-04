/**
 * The meal ideas (lib/food/recipes.ts): each is one the plan can store and the meal sheet can
 * hold, none carries what a baby's food never has, and every line of every idea is in the
 * register of health claims, word for word, for whoever reads it before the switch goes on.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allergenWords, carriers, holdsWord, IDEA_ALLERGENS, nameKey, namesMain, otherNames, RECIPES, recipeById, recipesFor, SAME_FOOD } from "./recipes.ts";
import { foodKey } from "./log.ts";
import { PLAN_FOOD_MAX } from "./plan.ts";

/** The Meal entry's "Allergen in it" answers, as migration 5800 seeds them. */
const OPTIONS = ["None", "Egg", "Peanut", "Milk", "Wheat", "Fish", "Sesame", "Tree nuts", "Soy", "Shellfish"];
const REGISTER = readFileSync(new URL("../../docs/HEALTH_CLAIMS.md", import.meta.url), "utf8");
/** Every line of an idea a person can read: what it needs, how it is made, and what the shopping list says. */
const lines = (r: (typeof RECIPES)[number]) => [...r.needs, ...r.steps, ...r.buy];

test("an idea is one the plan stores: its id, its title and its allergen are what subject_meal_plan_save takes", () => {
  const ids = new Set<string>();
  const titles = new Set<string>();
  for (const r of RECIPES) {
    assert.match(r.id, /^[a-z][a-z0-9-]{1,39}$/, r.id);
    assert.equal(ids.has(r.id), false, `${r.id} twice`);
    ids.add(r.id);
    const key = foodKey(r.title);
    assert.equal(titles.has(key), false, `"${r.title}" twice`);
    titles.add(key);
    assert.ok([...r.title].length >= 1 && [...r.title].length <= PLAN_FOOD_MAX && r.title === r.title.trim(), r.title);
    if (r.allergen !== null) assert.ok(OPTIONS.includes(r.allergen) && r.allergen !== "None", `${r.id}: "${r.allergen}" is not one of the Meal entry's answers`);
    assert.ok([6, 7, 10].includes(r.from), r.id);
    assert.ok(r.buy.length > 0 && r.needs.length > 0 && r.steps.length > 0 && r.main.length > 0 && r.claims.length > 0, `${r.id} is whole`);
    for (const word of r.main) assert.equal(word, foodKey(word), `${r.id}: main words are lower case`);
  }
});

test("no idea holds what a baby's food never has, and no idea says she or he", () => {
  for (const r of RECIPES) {
    const text = [r.title, ...lines(r)].join(" ");
    assert.equal(/honey|stock|gravy|syrup|juice/i.test(text), false, `${r.id}: honey, stock, syrup or juice`);
    // Salt and sugar are only ever named to say there is none.
    for (const m of text.matchAll(/\b(salt|sugar|sweetener)\b/gi)) {
      const lead = text.slice(Math.max(0, m.index - 24), m.index).toLowerCase();
      assert.ok(/\bno\b[^.]*$/.test(lead), `${r.id}: "${m[0]}" is named without "no"`);
    }
    assert.equal(/\b(she|her|hers|he|him|his)\b/i.test(text), false, `${r.id}: the same words serve every child`);
    // Water is plain wherever something is boiled, simmered or poached, and nothing is poached in anything else.
    for (const step of r.steps) if ((/\b(boil|simmer)\b/i.test(step) && /water/i.test(step)) || /\bpoach/i.test(step)) assert.match(step, /plain water/, `${r.id}: "${step}"`);
  }
});

test("an egg is cooked until it is firm, fish is boned, chicken has no pink, and peanut is never whole", () => {
  for (const r of RECIPES) {
    const text = lines(r).join(" ");
    if (r.allergen === "Egg") assert.match(text, /firm|set all the way through/, r.id);
    if (r.allergen === "Fish") assert.match(text, /every bone/, r.id);
    if (r.main.includes("chicken")) assert.match(text, /cooked through, with no pink/, r.id);
    if (r.allergen === "Peanut") assert.match(text, /smooth peanut butter/i, r.id);
    if (r.allergen === "Peanut") assert.match(text, /never whole or chopped nuts/, r.id);
  }
});

test("every line of every idea is in docs/HEALTH_CLAIMS.md, word for word, and so is every row it leans on", () => {
  for (const r of RECIPES) {
    assert.ok(REGISTER.includes(`\`${r.id}\``), `${r.id} is not in the register`);
    for (const line of [r.title, ...lines(r)]) assert.ok(REGISTER.includes(line), `${r.id}: "${line}" is not in the register`);
    for (const claim of r.claims) assert.match(REGISTER, new RegExp(`^\\| ${claim} \\|`, "m"), `${r.id} leans on ${claim}, which the register does not hold`);
  }
});

test("an allergen's own words, and the other foods an idea brings it with", () => {
  assert.deepEqual(allergenWords("Egg").sort(), ["egg", "omelet", "omelette"]);
  assert.deepEqual(allergenWords("milk").sort(), ["yoghurt", "yogurt"]);
  assert.deepEqual(allergenWords("Peanut"), ["peanut"], "not the banana it is stirred into");
  assert.deepEqual(allergenWords("Fish"), ["fish"]);
  assert.deepEqual(allergenWords("Soy"), [], "an allergen with no idea has no words");
  assert.deepEqual(allergenWords(null), []);
  const of = (id: string) => carriers(recipeById(id)!);
  assert.deepEqual(of("banana-peanut-butter"), ["banana"]);
  assert.deepEqual(of("white-fish-potato-mash"), ["potato"]);
  assert.deepEqual(of("sweet-potato-tahini"), ["sweet potato"]);
  for (const alone of ["egg-hard-boiled", "plain-yoghurt", "soft-pasta", "omelette-fingers", "carrot-mash"]) assert.deepEqual(of(alone), [], alone);
  // A sweet potato is no potato.
  assert.equal(holdsWord("spinach and potato mash", "potato"), true);
  assert.equal(holdsWord("sweet potato", "potato"), false);
  assert.equal(holdsWord("sweet potato", "sweet potato"), true);
  assert.equal(holdsWord("potato and sweet potato", "potato"), true);
});

test("an idea not served warm, or with a texture of its own, says so: its page leaves the line out", () => {
  const cold = RECIPES.filter((r) => r.cold).map((r) => r.id);
  assert.deepEqual(cold, ["avocado-mash", "banana-mash", "banana-peanut-butter", "plain-yoghurt", "omelette-fingers"]);
  // Nothing that is boiled, simmered or steamed and eaten at once is marked cold; the omelette is, because it is left to cool.
  for (const r of RECIPES) if (r.cold) assert.ok(!/\b(boil|simmer|steam)/i.test(r.steps.join(" ")) || /Let it cool/.test(r.steps.join(" ")), r.id);
  assert.deepEqual(RECIPES.filter((r) => r.asIs).map((r) => r.id), ["plain-yoghurt", "omelette-fingers"]);
});

test("recipeById and recipesFor: an id that is none of ours is null, an age gets its ideas and those before it", () => {
  assert.equal(recipeById("carrot-mash")?.title, "Carrot mash");
  for (const id of ["lentil-soup", "", null, undefined, "Carrot-mash"]) assert.equal(recipeById(id), null, String(id));
  const six = recipesFor(6, OPTIONS);
  assert.ok(six.length >= 15 && six.every((r) => r.from === 6));
  assert.deepEqual(six.slice(0, 3).map((r) => r.id), ["broccoli-mash", "cauliflower-mash", "spinach-potato-mash"], "the vegetables that are not sweet come first");
  assert.deepEqual(six.filter((r) => r.allergen).slice(0, 2).map((r) => r.allergen), ["Egg", "Peanut"], "egg and peanut are the first allergens offered");
  assert.equal(recipesFor(7, OPTIONS).length, six.length + RECIPES.filter((r) => r.from === 7).length);
  assert.equal(recipesFor(10, OPTIONS).length, RECIPES.length);
  // A home whose Meal entry does not offer an allergen is not offered its ideas: the plan would refuse them.
  const noEgg = recipesFor(10, OPTIONS.filter((o) => o !== "Egg"));
  assert.equal(noEgg.some((r) => r.allergen === "Egg"), false);
  assert.equal(noEgg.length, RECIPES.filter((r) => r.allergen !== "Egg").length);
  assert.equal(recipesFor(6, []).some((r) => r.allergen), false, "no answers at all: only the ideas with no allergen");
});

test("names are matched as words: spacing, accents, and the other names the ideas know for one food", () => {
  assert.equal(nameKey("  Sweet-potato,  MASH "), "sweet potato mash");
  assert.equal(nameKey("Crêpe"), "crepe");
  assert.equal(nameKey("Свёкла"), "свекла");
  assert.equal(nameKey("أرز"), "ارز");
  assert.equal(nameKey(null), "");
  for (const typed of ["Sweet potato", "sweet-potato", "Sweetpotato fries"]) {
    assert.equal(namesMain(typed, "sweet potato"), true, typed);
    assert.equal(holdsWord(typed, "potato"), false, `${typed} is no potato`);
    assert.equal(holdsWord(typed, "sweet potato"), typed !== "Sweetpotato fries", typed);
  }
  assert.equal(holdsWord("Spinach and potato mash", "potato"), true);
  assert.equal(namesMain("Eggplant", "egg"), true, "wide on purpose");
  // Each set of names is one idea's own main words, so the table cannot drift from the ideas.
  for (const names of SAME_FOOD) assert.ok(RECIPES.some((r) => names.every((w) => r.main.includes(w))), names.join(", "));
  assert.deepEqual(otherNames("Zucchini fries"), ["courgette", "zucchini"]);
  assert.deepEqual(otherNames("Butternut soup"), ["pumpkin", "squash", "butternut"]);
  assert.deepEqual(otherNames("Carrot"), []);
  assert.deepEqual(IDEA_ALLERGENS, ["Egg", "Peanut", "Milk", "Wheat", "Fish", "Sesame"]);
});
