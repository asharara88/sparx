/**
 * What a food's name says, read with care (Mido, 4 December 2026: "Only the allergen a parent
 * picks when logging a meal counts as tried. A food's name can make the app more careful, never
 * less."). Three readings, each used only to hold something back (docs/HEALTH_CLAIMS.md, P25):
 *   - `named`: the allergens a name may hold, read wide ("Labneh", "Cheese on toast", "Salmon");
 *   - `setAside`: the name says the allergen saved with it is not really in ("Egg yolk", "Oat
 *     milk", "Egg-free pasta"), so that meal does not count the allergen as tried;
 *   - `notYet`: a food the guide's own "Not yet" list rules out before 12 months.
 * None of them ever counts an allergen as tried, and none is shown to a person.
 *
 * Pure: relative imports only, so the unit tests load it on its own. Only lib/food/guide.ts
 * imports it, and the guide runs on the server: lib/food/log.ts and lib/food/plan.ts are loaded
 * on phones and must not, or the ideas' text (lib/food/recipes.ts) would ride along.
 */
import { nameKey } from "./recipes.ts";

/**
 * Words that name an allergen, by the Meal entry's own "Allergen in it" answers. Words that
 * mean the allergen, and the home's languages as they are typed in Latin letters ("bayd",
 * "haleeb", "laban", "samak", "simsim"). "nut" is both nuts; custard is egg and milk; brioche
 * and a pancake are wheat, egg and milk. Matched as whole words, give or take a final "s" or
 * "es": "eggs" and "nuts" count, "eggplant", "coconut" and "butternut" do not.
 */
const WORDS: Record<string, string> = {
  Egg: "egg omelette omelet yolk mayonnaise mayo bayd beid baid anda custard brioche pancake",
  Milk: "milk dairy yoghurt yogurt zabadi labneh labne labna laban kefir cheese cheddar parmesan feta halloumi mozzarella paneer ricotta jibneh jibna gebna haleeb halib doodh dahi cream ghee butter buttermilk milkshake custard brioche pancake",
  Peanut: "peanut groundnut nut",
  "Tree nuts": "nut almond cashew walnut pistachio hazelnut pecan macadamia",
  Wheat: "wheat pasta bread toast flour couscous semolina bulgur burghul freekeh pitta pita khubz roti chapati paratha naan spaghetti macaroni brioche pancake",
  Fish: "fish salmon cod hake bream tuna sardine trout mackerel haddock tilapia hammour hamour kingfish bass anchovy anchovies samak seabass",
  Sesame: "sesame tahini tahina simsim semsem hummus houmous hommus",
  Soy: "soy soya tofu",
  Shellfish: "shellfish shrimp prawn crab lobster mussel clam oyster scallop squid calamari",
};
const BY_WORD = new Map<string, string[]>();
for (const [allergen, words] of Object.entries(WORDS)) for (const w of words.split(" ")) BY_WORD.set(w, [...(BY_WORD.get(w) ?? []), allergen.toLowerCase()]);

/** A dish: its name tells what is likely in it, never all that is. A reaction after one cannot be placed (`placesBy`). */
const DISHES = ["pancake"];

/** A word, and the word less a final "es" or "s": "tomatoes" is "tomato", "eggs" is "egg". No other guessing. */
export const forms = (w: string) => [w, ...(w.endsWith("es") ? [w.slice(0, -2)] : []), ...(w.endsWith("s") ? [w.slice(0, -1)] : [])];
const lookup = (w: string) => forms(w).flatMap((f) => BY_WORD.get(f) ?? []);
const isOne = (w: string | undefined, list: string[]) => !!w && forms(w).some((f) => list.includes(f));

/**
 * A word of the list that does not count straight after one of these: breast milk and plant
 * milks are no cows' milk, a flour of rice, corn or oats is no wheat, and a nut, seed or apple
 * butter is no milk. Nor does a word straight before "free" ("egg-free") or after "no",
 * "non" or "without".
 */
const NOT_AFTER: Record<string, string[]> = {
  milk: ["breast", "coconut", "oat", "rice", "almond", "soy", "soya", "cashew", "hemp", "pea", "hazelnut"],
  flour: ["rice", "corn", "maize", "oat", "coconut", "chickpea", "almond"],
  butter: ["peanut", "nut", "almond", "cashew", "hazelnut", "pistachio", "seed", "sunflower", "pumpkin", "apple", "cocoa", "shea"],
};
const LEFT_OUT = ["without", "no", "non"];
/** Words that set an allergen aside wherever they stand: a yolk, mayonnaise or custard is not the whole egg; "vegan", "plant" and "GF" say it is not there. */
const ASIDE: Record<string, string[]> = { yolk: ["egg"], mayo: ["egg"], mayonnaise: ["egg"], custard: ["egg"], eggplant: ["egg"], eggless: ["egg"], vegan: ["egg", "milk"], plant: ["milk"], gf: ["wheat"] };

function read(food: string | null | undefined): { names: Set<string>; aside: Set<string> } {
  const words = nameKey(food).split(" ").filter(Boolean);
  const names = new Set<string>();
  const aside = new Set<string>();
  words.forEach((w, i) => {
    const gone = words[i + 1] === "free" || LEFT_OUT.includes(words[i - 1] ?? "") || forms(w).some((f) => isOne(words[i - 1], NOT_AFTER[f] ?? []));
    for (const a of lookup(w)) (gone ? aside : names).add(a);
    for (const f of forms(w)) for (const a of ASIDE[f] ?? []) aside.add(a);
  });
  return { names, aside };
}

/**
 * The allergens a food's name may hold, in lower case, read wide: "Cheese on toast" is milk
 * and wheat, "Hummus" sesame, "Peanut butter toast" peanut and wheat (not milk), "Coconut
 * yoghurt" milk all the same. "Rice milk", "Egg-free pasta" and "Pasta without egg" name
 * neither milk nor egg. It only knows its words: "Banana" names nothing.
 */
export function named(food: string | null | undefined): string[] {
  return [...read(food).names];
}

/**
 * The name sets this allergen aside: saved with Egg, an "Egg yolk", "Mayo sandwich" or
 * "Egg-free pasta" is not the whole egg, and saved with Milk an "Oat milk" is no cows' milk.
 * Such a meal is in her log as it was saved, and does not count the allergen as tried.
 */
export function setAside(food: string | null | undefined, allergen: string | null | undefined): boolean {
  return read(food).aside.has((allergen ?? "").trim().toLowerCase());
}

/** A word that names an allergen and is no dish: a reaction after a food made of such words, and of foods the ideas know, can be placed (lib/food/guide.ts `unplaced`). */
export function placesBy(word: string): boolean {
  return forms(word).some((f) => BY_WORD.has(f) && !DISHES.includes(f));
}

const NUTS = ["peanut", "groundnut", "nut", "almond", "cashew", "walnut", "pistachio", "hazelnut", "pecan", "macadamia"];
/** Said of a nut that is made into something, straight after it ("Peanut butter", "Almond milk", "Walnut oil"), or ground, straight before or after it ("Ground almonds"). */
const NUT_MADE = ["butter", "flour", "milk", "paste", "powder", "oil", "puff", "ground"];
const NUT_GROUND = ["ground", "smooth"];
/** Milk, and the home's word for it, in Latin letters and in Arabic script. */
const MILK = ["milk", "haleeb", "halib", "حليب", "الحليب"];
/** Words a drink of milk is typed with: "Cow's milk", "Cup of whole milk", "Warm haleeb". Breast milk and formula are not among them. */
const MILK_DRINK = [...MILK, "cow", "cows", "goat", "goats", "whole", "full", "fat", "semi", "skimmed", "fresh", "warm", "cold", "cup", "glass", "bottle", "drink", "of", "a", "s"];
/** Milk that is no cows' milk as a drink: breast milk, formula, and a plant's (the rice drink has its own line of the list). */
const NOT_COWS = [...NOT_AFTER.milk, "breastmilk", "formula", "mother", "mum", "mom", "mama", "expressed", "baby", "infant", "follow", "plant", "vegan"];
/** After one of these the name goes on to something else: "Milk in a cup", "Milk at bedtime". Before it stands what the food is. */
const GOES_ON = ["with", "and", "in", "on", "at", "for", "before", "after"];
/** A number or a measure says how much, not what: "Milk 60ml". */
const amount = (w: string) => /^\d/.test(w) || ["ml", "oz"].includes(w);
const ROUND = ["grape", "cherry", "cherries", "tomato", "blueberry", "blueberries", "olive"];

/**
 * A food the guide's "Not yet" list (lib/food/guide.ts `NOT_YET`) rules out for a baby under
 * 12 months, by its name: honey in any form ("Toast with honey", "asal", "عسل"; a honeydew
 * melon is none); a whole nut (any nut word that does not stand beside a word that says it is
 * made into something or ground: "Peanuts", "Almonds", "Porridge with milk and walnuts",
 * "Peanut butter and peanuts"; "Peanut butter", "Almond milk" and "Ground almonds" are none);
 * cows' milk as a drink (the food itself is milk: the name is milk and the words a drink is
 * typed with, or milk is the last word before "with", "and", "in" and the like: "Milk", "Cow's
 * milk", "Full cream milk", "Camel milk", "Milk in a cup", "Haleeb with dates"; "Porridge with milk",
 * "Breast milk", "Formula milk" and "Oat milk" are none) and a rice drink; whole grapes and
 * other small round foods; popcorn; raw hard food; salted food, crisps and gravy; a runny egg;
 * shark, swordfish and marlin; mould-ripened and unpasteurised cheese. Wide on purpose: holding
 * one food too many is the safe mistake.
 */
export function notYet(food: string | null | undefined): boolean {
  // A comma, a plus or an ampersand joins two foods, as "and" does: "Porridge, milk" is no drink of milk.
  const words = nameKey((typeof food === "string" ? food : "").replace(/[,+&/]/g, " and ")).split(" ").filter(Boolean);
  const has = (...list: string[]) => words.some((w) => isOne(w, list));
  if (words.some((w) => (w.startsWith("honey") && !w.startsWith("honeydew")) || w === "asal" || w.includes("عسل"))) return true;
  if (words.some((w, i) => isOne(w, NUTS) && !isOne(words[i + 1], NUT_MADE) && !isOne(words[i - 1], NUT_GROUND))) return true;
  // What the food is: the words before the name goes on to something else, less the amount.
  const stop = words.findIndex((w) => GOES_ON.includes(w));
  const what = (stop < 0 ? words : words.slice(0, stop)).filter((w) => !amount(w));
  if (has(...MILK) && (words.every((w) => MILK_DRINK.includes(w) || amount(w)) || (isOne(what[what.length - 1], MILK) && !has(...NOT_COWS, ...NUTS)))) return true;
  if (words.some((w, i) => w === "rice" && isOne(words[i + 1], ["milk", "drink"]))) return true;
  if (has("whole") && has(...ROUND)) return true;
  if (has("soft") && has("boiled") && has("egg")) return true;
  return has("popcorn", "raw", "salted", "salty", "crisp", "gravy", "runny", "dippy", "shark", "swordfish", "marlin", "brie", "camembert", "unpasteurised", "unpasteurized");
}
