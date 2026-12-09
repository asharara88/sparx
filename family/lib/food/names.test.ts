/**
 * What a food's name says (lib/food/names.ts): the allergens it may hold, the ones it sets
 * aside, and the foods the guide's "Not yet" list rules out. Each reading only ever holds
 * something back (docs/HEALTH_CLAIMS.md, P25).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { named, notYet, placesBy, setAside } from "./names.ts";
import { RECIPES } from "./recipes.ts";

const reads = (food: string) => named(food).sort();

test("a name is read wide: the words a kitchen uses for each allergen", () => {
  assert.deepEqual(reads("Labneh"), ["milk"]);
  assert.deepEqual(reads("Laban"), ["milk"]);
  assert.deepEqual(reads("Cheese on toast"), ["milk", "wheat"]);
  assert.deepEqual(reads("Toast with butter"), ["milk", "wheat"]);
  assert.deepEqual(reads("Ghee"), ["milk"]);
  assert.deepEqual(reads("Salmon"), ["fish"]);
  assert.deepEqual(reads("Cod"), ["fish"]);
  assert.deepEqual(reads("Tuna"), ["fish"]);
  assert.deepEqual(reads("Hummus"), ["sesame"]);
  assert.deepEqual(reads("Tahini"), ["sesame"]);
  assert.deepEqual(reads("Mayo sandwich"), ["egg"]);
  assert.deepEqual(reads("Tofu"), ["soy"]);
  assert.deepEqual(reads("Prawns"), ["shellfish"]);
  assert.deepEqual(reads("Bread"), ["wheat"]);
  assert.deepEqual(reads("Pasta"), ["wheat"]);
  // A dish names what is likely in it.
  assert.deepEqual(reads("Pancake"), ["egg", "milk", "wheat"]);
  // "nut" is both nuts.
  assert.deepEqual(reads("Nuts"), ["peanut", "tree nuts"]);
});

test("a name is read in the home's words as they are typed in Latin letters, and by whole words only", () => {
  assert.deepEqual(reads("Bayd"), ["egg"]);
  assert.deepEqual(reads("Haleeb"), ["milk"]);
  assert.deepEqual(reads("Jibneh"), ["milk"]);
  assert.deepEqual(reads("Samak"), ["fish"]);
  assert.deepEqual(reads("Simsim"), ["sesame"]);
  assert.deepEqual(reads("Khubz"), ["wheat"]);
  assert.deepEqual(reads("Eggs"), ["egg"], "give or take a final s");
  for (const plain of ["Banana", "Eggplant", "Coconut", "Butternut squash", "Carrot mash", "", "بيض"]) assert.deepEqual(reads(plain), [], plain);
  assert.deepEqual(named(null), []);
});

test("a name that says the allergen is left out does not name it, and reads too much rather than too little", () => {
  // Plant milks and breast milk are no cows' milk; a flour of rice is no wheat; a nut butter is no milk.
  for (const none of ["Rice milk", "Oat milk", "Breast milk", "Rice flour", "Apple butter"]) assert.deepEqual(reads(none), [], none);
  assert.deepEqual(reads("Peanut butter"), ["peanut"]);
  assert.deepEqual(reads("Peanut butter toast"), ["peanut", "wheat"]);
  assert.deepEqual(reads("Egg-free pasta"), ["wheat"]);
  assert.deepEqual(reads("Pasta without egg"), ["wheat"]);
  // Too much rather than too little: the app cannot know what a "coconut yoghurt" or a "vegan cheese" is made of.
  assert.deepEqual(reads("Coconut yoghurt"), ["milk"]);
  assert.deepEqual(reads("Vegan cheese"), ["milk"]);
  assert.deepEqual(reads("Egg yolk"), ["egg"]);
});

test("a name sets aside the allergen saved with it: such a meal does not count the allergen as tried", () => {
  assert.equal(setAside("Egg yolk", "Egg"), true);
  assert.equal(setAside("Mayo sandwich", "Egg"), true);
  assert.equal(setAside("Egg-free pasta", "egg"), true);
  assert.equal(setAside("Pasta without egg", "Egg"), true);
  assert.equal(setAside("Oat milk", "Milk"), true);
  assert.equal(setAside("Dairy-free yoghurt", "Milk"), true);
  assert.equal(setAside("Vegan cheese", "Milk"), true);
  assert.equal(setAside("Rice flour pancake", "Wheat"), true);
  // The controls: the whole food, saved with its allergen, counts.
  assert.equal(setAside("Scrambled egg", "Egg"), false);
  assert.equal(setAside("Hard-boiled egg, mashed", "Egg"), false);
  assert.equal(setAside("Yoghurt", "Milk"), false);
  assert.equal(setAside("Porridge with milk", "Milk"), false);
  assert.equal(setAside("Egg-free pasta", "Wheat"), false);
  assert.equal(setAside("Egg yolk", null), false);
  assert.equal(setAside(null, "Egg"), false);
});

test("Not yet: honey in any form, and a honeydew melon is none", () => {
  for (const honey of ["Honey", "Toast with honey", "Honey yoghurt", "honey-oat porridge", "Asal", "عسل", "خبز بالعسل"]) assert.equal(notYet(honey), true, honey);
  assert.equal(notYet("Honeydew melon"), false);
});

test("Not yet: a whole nut, and cows' milk or a rice drink as a drink", () => {
  for (const nut of ["Peanuts", "Almonds", "Cashews", "Walnut", "Chopped nuts"]) assert.equal(notYet(nut), true, nut);
  for (const made of ["Peanut butter", "Banana with peanut butter", "Almond butter", "Ground almonds", "Smooth peanut paste"]) assert.equal(notYet(made), false, made);
  for (const drink of ["Cow's milk", "Cows' milk", "Milk", "Whole milk", "Cup of milk", "Rice milk", "Rice drink"]) assert.equal(notYet(drink), true, drink);
  for (const food of ["Porridge with milk", "Breast milk", "Yoghurt", "Plain yoghurt", "Rice", "Formula"]) assert.equal(notYet(food), false, food);
});

test("Not yet: cows' milk as a drink under the names a kitchen gives it, and milk in a food is none", () => {
  for (const drink of ["Full cream milk", "Low fat milk", "Camel milk", "Organic milk", "Almarai milk", "Milk 60ml", "Sheep milk", "Evaporated milk", "Milk in a cup", "A little milk", "Goat's milk", "Haleeb", "Haleeb with dates", "حليب"]) assert.equal(notYet(drink), true, drink);
  // The controls: milk that goes in a food, breast milk, formula and the plant milks.
  for (const food of ["Porridge with milk", "Porridge, milk", "Weetabix and milk", "Cereal with warm milk", "Breast milk", "Mum's milk", "Formula milk", "Oat milk", "Almond milk", "Coconut milk", "Milk pudding", "Milky porridge"]) assert.equal(notYet(food), false, food);
});

test("Not yet: a whole nut is held wherever a word of something made stands in the name", () => {
  for (const nut of ["Porridge with milk and walnuts", "Yoghurt with almonds and oil", "Peanut butter and peanuts", "Banana with peanut butter and crushed peanuts", "Toast with butter and almonds", "Porridge with milk and chopped walnuts"]) assert.equal(notYet(nut), true, nut);
  // The controls: the nut that is made into something, by the word straight after it, or ground, by the word straight before or after.
  for (const made of ["Peanut butter", "Peanut butter toast", "Ground almonds", "Almond milk", "Walnut oil", "Almond flour", "Peanut puffs", "Smooth peanut paste"]) assert.equal(notYet(made), false, made);
});

test("Not yet: whole round foods, popcorn, raw sticks, salt, a runny egg; and the plain controls", () => {
  for (const no of ["Whole grapes", "Whole cherry tomatoes", "Popcorn", "Raw carrot sticks", "Salted crisps", "Crisps", "Gravy", "Runny egg", "Soft boiled egg, runny", "Soft-boiled egg", "Dippy egg", "Brie", "Swordfish"]) assert.equal(notYet(no), true, no);
  for (const yes of ["Grapes, quartered", "Cherry tomatoes, quartered", "Carrot", "Carrot mash", "Hard-boiled egg, mashed", "Scrambled egg", "Strawberry", "", null]) assert.equal(notYet(yes), false, String(yes));
});

test("every idea reads as its own allergen and nothing else, and none is on the Not yet list", () => {
  for (const r of RECIPES) {
    assert.deepEqual(named(r.title), r.allergen ? [r.allergen.toLowerCase()] : [], r.title);
    assert.equal(notYet(r.title), false, r.title);
    assert.equal(setAside(r.title, r.allergen), false, r.title);
  }
  // A word that places a reaction names an allergen and is no dish.
  assert.equal(placesBy("cheese"), true);
  assert.equal(placesBy("eggs"), true);
  assert.equal(placesBy("pancake"), false);
  assert.equal(placesBy("banana"), false);
});
