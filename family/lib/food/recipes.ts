/**
 * The meal ideas: simple first foods with what to buy, what is needed and how to make them
 * (Mido, 1 December 2026: "... feature to plan including preparation and recipes"). A parent
 * plans one from "This week's plan"; the plan stores its id beside the food
 * (subject_meal_plan_save, `recipe`), and the idea's own page says how to make it.
 *
 * Every line here is health text: an idea says a food is fit for a baby of an age, and how to
 * make it safe. Each is listed, word for word, in docs/HEALTH_CLAIMS.md with its source, and
 * lib/food/recipes.test.ts fails when a line here is not in that file. Nothing here is shown
 * while the MEAL_IDEAS switch is off (lib/food/guide.ts `ideasLevel`).
 *
 * What keeps them simple:
 *   - One allergen an idea at most, and it is one of the Meal entry's own "Allergen in it"
 *     answers, spelt as that entry spells it: the plan refuses any other word.
 *   - No salt, sugar, honey or stock in any of them; water is plain.
 *   - No name and no "she" or "he": the same words serve every child.
 *   - No amounts to eat: how much is hers to decide. Amounts are for the shop and the pan.
 *
 * Pure: no imports, so the unit tests load it on its own.
 */

/** The age an idea is offered from, in months: the three bands of the guide. */
export type IdeaFrom = 6 | 7 | 10;
export type FoodGroup = "vegetable" | "fruit" | "starchy" | "protein" | "dairy";

export interface Recipe {
  /** What the plan stores: lower case, digits and dashes, 2 to 40 characters. Never changed once shipped. */
  id: string;
  /** The food as it is planned and logged. */
  title: string;
  from: IdeaFrom;
  group: FoodGroup;
  /** One of the Meal entry's "Allergen in it" answers, or null. */
  allergen: string | null;
  /** What it is made of, in the words a meal is logged with, lower case: a reaction on record after any of them holds the idea (lib/food/guide.ts `held`). */
  main: string[];
  /** What to buy, one plain name each: the shopping list merges ideas by these. */
  buy: string[];
  /** What is needed for one small meal. */
  needs: string[];
  /** How to make it, in order. */
  steps: string[];
  /** The rows of docs/HEALTH_CLAIMS.md it leans on. */
  claims: string[];
  /** Not cooked, or cooled before it is eaten: its page does not say "Serve lukewarm." */
  cold?: true;
  /** Its texture is its own at every age (yoghurt, a finger food): its page does not add the age's texture line. */
  asIs?: true;
}

export const RECIPES: Recipe[] = [
  // Vegetables that are not sweet come first (P2): the list's order is the order they are offered in.
  {
    id: "broccoli-mash",
    title: "Broccoli mash",
    from: 6,
    group: "vegetable",
    allergen: null,
    main: ["broccoli"],
    buy: ["Broccoli"],
    needs: ["3 or 4 broccoli florets"],
    steps: ["Steam or boil in plain water until very soft, 8 to 10 minutes.", "Mash or blend until smooth, with a little breast milk, formula or cooking water."],
    claims: ["P2", "P3", "P4"],
  },
  {
    id: "cauliflower-mash",
    title: "Cauliflower mash",
    from: 6,
    group: "vegetable",
    allergen: null,
    main: ["cauliflower"],
    buy: ["Cauliflower"],
    needs: ["3 or 4 cauliflower florets"],
    steps: ["Steam or boil in plain water until very soft, 8 to 10 minutes.", "Mash or blend until smooth, with a little breast milk, formula or cooking water."],
    claims: ["P2", "P3", "P4"],
  },
  {
    id: "spinach-potato-mash",
    title: "Spinach and potato mash",
    from: 6,
    group: "vegetable",
    allergen: null,
    main: ["spinach", "potato"],
    buy: ["Potato", "Spinach"],
    needs: ["1 small potato", "A handful of spinach leaves, washed"],
    steps: ["Peel and dice the potato. Boil in plain water until soft, about 12 minutes.", "Add the spinach for the last 2 minutes, then drain.", "Mash or blend until smooth, with a little breast milk, formula or cooking water."],
    claims: ["P2", "P3", "P4"],
  },
  {
    id: "courgette-mash",
    title: "Courgette mash",
    from: 6,
    group: "vegetable",
    allergen: null,
    main: ["courgette", "zucchini"],
    buy: ["Courgette"],
    needs: ["Half a courgette"],
    steps: ["Peel and slice. Steam or boil in plain water until very soft, about 8 minutes.", "Mash or blend until smooth."],
    claims: ["P2", "P3", "P4"],
  },
  {
    id: "carrot-mash",
    title: "Carrot mash",
    from: 6,
    group: "vegetable",
    allergen: null,
    main: ["carrot"],
    buy: ["Carrot"],
    needs: ["1 carrot"],
    steps: ["Peel and slice. Steam or boil in plain water until very soft, 12 to 15 minutes.", "Mash or blend until smooth, with a little breast milk, formula or cooking water."],
    claims: ["P3", "P4", "P15"],
  },
  {
    id: "sweet-potato-mash",
    title: "Sweet potato mash",
    from: 6,
    group: "vegetable",
    allergen: null,
    main: ["sweet potato"],
    buy: ["Sweet potato"],
    needs: ["Half a small sweet potato"],
    steps: ["Peel and dice. Steam or boil in plain water until very soft, about 12 minutes.", "Mash or blend until smooth, with a little breast milk, formula or cooking water."],
    claims: ["P3", "P4"],
  },
  {
    id: "pumpkin-mash",
    title: "Pumpkin mash",
    from: 6,
    group: "vegetable",
    allergen: null,
    main: ["pumpkin", "squash", "butternut"],
    buy: ["Pumpkin or butternut squash"],
    needs: ["A slice of pumpkin or butternut squash"],
    steps: ["Peel, take out the seeds and dice. Steam or boil in plain water until very soft, about 12 minutes.", "Mash or blend until smooth."],
    claims: ["P3", "P4"],
  },
  {
    id: "avocado-mash",
    title: "Avocado mash",
    from: 6,
    group: "fruit",
    allergen: null,
    main: ["avocado"],
    buy: ["Avocado"],
    needs: ["Half a ripe avocado"],
    steps: ["Scoop out the flesh.", "Mash with a fork until smooth. Serve at once."],
    claims: ["P3", "P4"],
    cold: true,
  },
  {
    id: "banana-mash",
    title: "Banana mash",
    from: 6,
    group: "fruit",
    allergen: null,
    main: ["banana"],
    buy: ["Banana"],
    needs: ["Half a ripe banana"],
    steps: ["Peel.", "Mash with a fork until smooth. Serve at once."],
    claims: ["P3", "P4"],
    cold: true,
  },
  {
    id: "pear-mash",
    title: "Pear mash",
    from: 6,
    group: "fruit",
    allergen: null,
    main: ["pear"],
    buy: ["Pear"],
    needs: ["1 ripe pear"],
    steps: ["Peel, core and dice. Simmer in a little plain water until soft, about 8 minutes.", "Mash or blend until smooth."],
    claims: ["P3", "P4", "P15"],
  },
  {
    id: "stewed-apple",
    title: "Stewed apple",
    from: 6,
    group: "fruit",
    allergen: null,
    main: ["apple"],
    buy: ["Apple"],
    needs: ["1 apple"],
    steps: ["Peel, core and dice. Simmer in a little plain water until soft, about 10 minutes.", "Mash or blend until smooth. No sugar."],
    claims: ["P3", "P4", "P15"],
  },
  {
    id: "potato-mash",
    title: "Potato mash",
    from: 6,
    group: "starchy",
    allergen: null,
    main: ["potato"],
    buy: ["Potato"],
    needs: ["1 small potato"],
    steps: ["Peel and dice. Boil in plain water until soft, about 12 minutes.", "Mash until smooth, with a little breast milk, formula or cooking water."],
    claims: ["P3", "P4"],
  },
  {
    id: "red-lentil-mash",
    title: "Red lentil mash",
    from: 6,
    group: "protein",
    allergen: null,
    main: ["lentil"],
    buy: ["Red lentils"],
    needs: ["2 tablespoons of red lentils"],
    steps: ["Rinse the lentils. Simmer in plain water until very soft, about 20 minutes.", "Drain and mash until smooth."],
    claims: ["P3", "P4"],
  },
  {
    id: "chicken-carrot-mash",
    title: "Chicken and carrot mash",
    from: 6,
    group: "protein",
    allergen: null,
    main: ["chicken", "carrot"],
    buy: ["Chicken breast", "Carrot"],
    needs: ["A small piece of chicken breast, skin off", "1 small carrot"],
    steps: ["Dice the chicken; peel and slice the carrot.", "Simmer both in plain water for about 15 minutes, until the carrot is very soft and the chicken is cooked through, with no pink.", "Blend until smooth, with a little of the cooking water."],
    claims: ["P3", "P4", "P20"],
  },
  // One allergen each. Egg and peanut come first among them (P8).
  {
    id: "egg-hard-boiled",
    title: "Hard-boiled egg, mashed",
    from: 6,
    group: "protein",
    allergen: "Egg",
    main: ["egg"],
    buy: ["Egg"],
    needs: ["1 egg"],
    steps: ["Boil for 10 minutes, until the white and the yolk are firm.", "Peel and mash with a fork, with a little breast milk or formula."],
    claims: ["P4", "P6", "P8", "P11"],
  },
  {
    id: "banana-peanut-butter",
    title: "Banana with peanut butter",
    from: 6,
    group: "protein",
    allergen: "Peanut",
    main: ["banana", "peanut"],
    buy: ["Banana", "Smooth peanut butter with no salt or sugar"],
    needs: ["Half a ripe banana", "Half a teaspoon of smooth peanut butter, with no salt or sugar added"],
    steps: ["Mash the banana until smooth.", "Stir the peanut butter in until no lump is left.", "Never a spoon of peanut butter alone, and never whole or chopped nuts."],
    claims: ["P4", "P6", "P8", "P12"],
    cold: true,
  },
  {
    id: "plain-yoghurt",
    title: "Plain yoghurt",
    from: 6,
    group: "dairy",
    allergen: "Milk",
    main: ["yoghurt", "yogurt"],
    buy: ["Plain full-fat yoghurt, pasteurised, with no sugar"],
    needs: ["Plain full-fat yoghurt, pasteurised, with no sugar or sweetener"],
    steps: ["Serve a few spoons as it is.", "Or stir it into a fruit already logged with no reaction."],
    claims: ["P4", "P6", "P14"],
    cold: true,
    asIs: true,
  },
  {
    id: "soft-pasta",
    title: "Soft pasta, mashed",
    from: 6,
    group: "starchy",
    allergen: "Wheat",
    main: ["pasta"],
    buy: ["Small plain dried pasta, made without egg"],
    needs: ["A small handful of plain dried pasta, made without egg"],
    steps: ["Boil in plain water until very soft, a few minutes longer than the packet says.", "Drain and mash with a fork, with a little of the cooking water."],
    claims: ["P3", "P4", "P6"],
  },
  {
    id: "white-fish-potato-mash",
    title: "White fish and potato mash",
    from: 6,
    group: "protein",
    allergen: "Fish",
    main: ["fish", "potato"],
    buy: ["White fish fillet", "Potato"],
    needs: ["A small piece of white fish fillet, skin off", "1 small potato"],
    steps: ["Peel and dice the potato. Boil in plain water until soft, about 12 minutes.", "Steam the fish, or poach it in plain water, for about 8 minutes, until it is white all through and flakes.", "Flake the fish between the fingers and take out every bone.", "Mash both until smooth, with a little breast milk, formula or cooking water."],
    claims: ["P3", "P4", "P6", "P16", "P20"],
  },
  {
    id: "sweet-potato-tahini",
    title: "Sweet potato with tahini",
    from: 6,
    group: "vegetable",
    allergen: "Sesame",
    main: ["sweet potato", "tahini", "sesame"],
    buy: ["Sweet potato", "Tahini"],
    needs: ["Half a small sweet potato", "Half a teaspoon of tahini"],
    steps: ["Peel and dice the sweet potato. Steam or boil in plain water until very soft, about 12 minutes.", "Mash until smooth, then stir the tahini in until no lump is left."],
    claims: ["P3", "P4", "P6"],
  },
  // From 7 months: soft lumps and finger foods (P3).
  {
    id: "lentils-carrot-potato",
    title: "Lentils with carrot and potato",
    from: 7,
    group: "protein",
    allergen: null,
    main: ["lentil", "carrot", "potato"],
    buy: ["Red lentils", "Carrot", "Potato"],
    needs: ["2 tablespoons of red lentils", "1 small carrot", "1 small potato"],
    steps: ["Rinse the lentils; peel and dice the carrot and the potato.", "Simmer together in plain water until everything is very soft, about 20 minutes.", "Drain and mash with a fork, leaving soft lumps."],
    claims: ["P3", "P4"],
  },
  {
    id: "omelette-fingers",
    title: "Omelette fingers",
    from: 7,
    group: "protein",
    allergen: "Egg",
    main: ["egg", "omelette", "omelet"],
    buy: ["Egg"],
    needs: ["1 egg", "A few drops of oil"],
    steps: ["Beat the egg. Cook in a pan with a few drops of oil until set all the way through, with no runny part.", "Let it cool, then cut into strips the length of a finger."],
    claims: ["P3", "P4", "P6", "P11"],
    cold: true,
    asIs: true,
  },
  // From 10 months: chopped, and soft chunks (P3).
  {
    id: "chicken-vegetables-chopped",
    title: "Chicken with soft vegetables, chopped",
    from: 10,
    group: "protein",
    allergen: null,
    main: ["chicken", "carrot", "courgette", "zucchini"],
    buy: ["Chicken breast", "Carrot", "Courgette"],
    needs: ["A small piece of chicken breast, skin off", "1 small carrot", "Half a courgette"],
    steps: ["Dice the chicken; peel and dice the carrot and the courgette.", "Simmer together in plain water for about 15 minutes, until the vegetables are soft and the chicken is cooked through, with no pink.", "Drain and chop finely, leaving small soft pieces."],
    claims: ["P3", "P4", "P20"],
  },
];

const BY_ID = new Map(RECIPES.map((r) => [r.id, r]));

/** The idea a planned meal came from, or null for an id that is none of ours (the plan checks only its shape). */
export function recipeById(id: string | null | undefined): Recipe | null {
  return (typeof id === "string" && BY_ID.get(id)) || null;
}

const PLAIN_WORDS = new Set(RECIPES.filter((r) => !r.allergen).flatMap((r) => r.main));

/** The allergens the ideas hold, each once, spelled as the Meal entry spells them. */
export const IDEA_ALLERGENS: string[] = [...new Set(RECIPES.flatMap((r) => (r.allergen ? [r.allergen] : [])))];

/**
 * The words that name a food carrying this allergen, as the ideas know them: the main words of
 * the ideas that hold it, less the ones a plain idea is made of ("yoghurt" for Milk, not the
 * banana that goes with the peanut butter). Lower case; none for an allergen with no idea.
 */
export function allergenWords(allergen: string | null | undefined): string[] {
  const k = typeof allergen === "string" ? allergen.trim().toLowerCase() : "";
  if (!k) return [];
  return [...new Set(RECIPES.filter((r) => r.allergen?.toLowerCase() === k).flatMap((r) => r.main))].filter((w) => !PLAIN_WORDS.has(w));
}

/**
 * The other foods an idea with an allergen is made with: its main words that are not the
 * allergen's own ("banana" for the banana with peanut butter). A first taste of the allergen
 * goes with a food she already eats, so that only one thing is new. None for an idea with no
 * allergen, or one that is the allergen alone.
 */
export function carriers(recipe: Recipe): string[] {
  if (!recipe.allergen) return [];
  const own = new Set(allergenWords(recipe.allergen));
  return recipe.main.filter((w) => !own.has(w));
}

const ALL_WORDS = [...new Set(RECIPES.flatMap((r) => r.main))];

/**
 * A food's name as its words: lower case, accents and Arabic marks off, and everything that
 * is not a letter or a digit one space. "Sweet-potato" is "sweet potato", "Crêpe" is "crepe".
 * For matching names only: what makes two meals the same food stays lib/food/log.ts `foodKey`.
 */
export function nameKey(food: string | null | undefined): string {
  return (typeof food === "string" ? food : "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f\u064b-\u065f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const joined = (s: string) => s.replace(/ /g, "");

/**
 * A food's name holds this main word, however it was spaced: "Sweet-potato" and "Sweetpotato"
 * hold "sweet potato". Wide on purpose: "eggplant" holds "egg".
 */
export function namesMain(food: string, word: string): boolean {
  const name = nameKey(food);
  return name.includes(word) || (word.includes(" ") && joined(name).includes(joined(word)));
}

/** A food's name holds this main word as its own: "potato" is in "Spinach and potato mash", not in "Sweet potato", "Sweet-potato" or "Sweetpotato". */
export function holdsWord(food: string, word: string): boolean {
  let rest = nameKey(food);
  for (const longer of ALL_WORDS) if (longer !== word && longer.includes(word)) rest = rest.split(longer).join(" ").split(joined(longer)).join(" ");
  return rest.includes(word);
}

/** One food under more than one name, among the ideas' main words: a reaction after "Zucchini" is a reaction after courgette. */
export const SAME_FOOD: string[][] = [
  ["courgette", "zucchini"],
  ["pumpkin", "squash", "butternut"],
  ["yoghurt", "yogurt"],
  ["omelette", "omelet"],
];

/** Every name the ideas know for what this food's name holds: "courgette" and "zucchini" for "Zucchini fries"; none for a food with one name. */
export function otherNames(food: string): string[] {
  const name = nameKey(food);
  return SAME_FOOD.filter((names) => names.some((w) => name.includes(w))).flat();
}

/**
 * The ideas for a child of `from` months and over, in the order they are offered. An idea
 * whose allergen is not one of this home's "Allergen in it" answers is left out: the plan
 * would refuse it, and the meal sheet could not hold it.
 */
export function recipesFor(from: IdeaFrom, allergenOptions: string[]): Recipe[] {
  const offered = new Set(allergenOptions.map((o) => (typeof o === "string" ? o.trim().toLowerCase() : "")));
  return RECIPES.filter((r) => r.from <= from && (!r.allergen || offered.has(r.allergen.toLowerCase())));
}
