/**
 * The food guide: what her age says of meals, what her log says of allergens, which ideas
 * (lib/food/recipes.ts) are offered or held, a week filled by rules, and the shopping list
 * (Mido, 1 December 2026: "... a personalized nutrition guide and feature to plan including
 * preparation and recipes"). The second of the Meals pull requests; the first holds the facts
 * (lib/food/log.ts) and the plan by hand (lib/food/plan.ts).
 *
 * Everything this file says to a person is health text. Each sentence is listed, word for
 * word, in docs/HEALTH_CLAIMS.md with its source, and lib/food/guide.test.ts fails when one
 * is not. "New health text: none until a paediatrician has read it" (docs/AGES.md): so all of
 * it sits behind one switch on the server, MEAL_IDEAS, off unless it is set (`ideasLevel`),
 * and shown to a home's parents first (`seesIdeas`). It ends at 12 months: a toddler's food
 * needs its own reading.
 *
 * No name and no "she" or "he" in any sentence: the same words serve every child.
 *
 * Pure: relative imports only, so the unit tests load it on its own.
 */
import { SOLIDS_FROM_DAYS } from "../stage.ts";
import { addDays, ymdInZone } from "../time.ts";
import { allergenReacted, foodKey, NONE, type FoodLog, type LoggedFood } from "./log.ts";
import { PLAN_DAYS, PLAN_FOOD_MAX, type MealPlan, type PlanDay, type PlanMeal, type Proposal } from "./plan.ts";
import { allergenWords, carriers, holdsWord, IDEA_ALLERGENS, nameKey, namesMain, otherNames, recipeById, RECIPES, type IdeaFrom, type Recipe } from "./recipes.ts";

// ---- the switch ---------------------------------------------------------------------------------

/** Who is shown the guide and the ideas: nobody, a home's parents, or everyone who sees the plan. */
export type IdeasLevel = "off" | "parents" | "all";

/**
 * MEAL_IDEAS as the server holds it. Only the two words turn anything on: unset, empty, "1",
 * "true" or a typing mistake are all off, so the health text is never shown by accident.
 */
export function ideasLevel(raw: string | null | undefined): IdeasLevel {
  const v = (raw ?? "").trim().toLowerCase();
  return v === "parents" || v === "all" ? v : "off";
}

/** A month in days, as lib/stage.ts counts one (so do lib/food/plan.ts and lib/norms.ts). */
const MONTH = 30.4375;

/**
 * The guide's band for an age in days: 6 (from the day solids start, 24 weeks), 7 (7 to 9
 * months), 10 (10 to 12 months). Null before solids, from 12 months, and with no birth date:
 * nothing is said of an age that is not known.
 */
export function guideBand(ageDays: number | null): IdeaFrom | null {
  if (ageDays === null || !Number.isFinite(ageDays) || ageDays < SOLIDS_FROM_DAYS) return null;
  const months = ageDays / MONTH;
  return months >= 12 ? null : months >= 10 ? 10 : months >= 7 ? 7 : 6;
}

/**
 * This viewer reads a planned meal that came from an idea, whatever the child's age: the
 * switch alone says so. A week planned before her first birthday still reads on the day after
 * it, as plain foods, though the guide has ended.
 */
export function readsIdeaRows(level: IdeasLevel, parent: boolean): boolean {
  return level === "all" || (level === "parents" && parent);
}

/** This viewer is shown the guide and the ideas: the switch says so, and the child is in one of the guide's bands. */
export function seesIdeas(level: IdeasLevel, parent: boolean, band: IdeaFrom | null): boolean {
  return band !== null && readsIdeaRows(level, parent);
}

// ---- what the guide says ------------------------------------------------------------------------

/** The band's own lines: its name, how many meals, what texture. */
export const GUIDE: Record<IdeaFrom, { age: string; lines: string[] }> = {
  6: { age: "Around 6 months", lines: ["One meal a day to start, a few spoons at a time.", "Smooth or mashed food, and soft finger foods.", "Vegetables that are not sweet come first: broccoli, cauliflower, spinach."] },
  7: { age: "7 to 9 months", lines: ["Moving towards three meals a day.", "Mashed food with soft lumps, and finger foods."] },
  10: { age: "10 to 12 months", lines: ["Three meals a day.", "Chopped food and soft chunks, and more finger foods."] },
};

/** Said in every band. */
export const GUIDE_ALWAYS = ["No salt or sugar in the food or in the cooking water.", "Breast milk or formula stays the main drink until 12 months."];

/** An idea's page: how it is served at this age, and the line under every idea. */
export const TEXTURE: Record<IdeaFrom, string> = {
  6: "At this age: smooth or mashed.",
  7: "At this age: mashed, with soft lumps.",
  10: "At this age: chopped, in small soft pieces.",
};
export const SERVE_WARM = "Serve lukewarm.";
/** Under every idea, whatever it is. */
export const STAY = "Stay with the baby for the whole meal.";

/** How an allergen goes in, and when to ask first. */
export const ALLERGEN_HOW = "One new one at a time, a small taste, on a day with no illness. Once one is in with no reaction, keep offering it.";
export const ALLERGEN_ASK = "With eczema or a known food allergy, ask the doctor before a new one.";
/** In their place while new allergens are held (`holdsNew`). */
export const ALLERGEN_HELD = "Ask the doctor before a new allergen: a reaction or an allergy is on record.";
/** An allergen idea's page, while the allergen is not in her log. */
export const ALLERGEN_FIRST = "The first time: a small taste, early in the day, and no other new food that day.";
/** An idea's page, in place of "Plan it", when the idea is held (`held`). */
export const IDEA_HELD = "Not offered: a reaction or an allergy is on record. Ask the doctor first.";
/** On an idea that would bring a first allergen with another food that is not in her log (`carrierLogged`). */
export const IDEA_WAITS = "The other food in it is not in the log yet. Offer that one on its own first, so that only one thing is new.";
/** The Allergens card: what her log says of each, as facts. Each is followed by the allergens' names. */
export const ALLERGEN_LINES = {
  reacted: "A reaction on record:",
  kept: "Logged, no reaction on record:",
  fresh: "Logged, too soon to say:",
  notYet: "Not logged yet:",
} as const;

/** The closed list on the guide: what waits, and what is made safe first. */
export const NOT_YET = [
  "Honey: not before 12 months.",
  "Whole or chopped nuts: not before 5 years. Smooth nut butter stirred into food is fine.",
  "Salt, sugar, stock cubes and gravy.",
  "Cows' milk as a drink: not before 12 months. In cooking or mixed with food it is fine.",
  "Runny eggs: cook until the white and the yolk are firm.",
  "Grapes, cherry tomatoes and other small round foods: cut lengthways into quarters.",
  "Hard raw foods like carrot or apple: cook until soft.",
  "Shark, swordfish and marlin.",
  "Mould-ripened and unpasteurised cheese.",
  "Rice drinks.",
];

/** The guide's last line: where it comes from, and what it does not know. */
export const GUIDE_SOURCE = "From NHS guidance on first foods. It is general, and the doctor knows this child.";

/** Every sentence above, for the test that holds them to docs/HEALTH_CLAIMS.md. */
export function guideSentences(): string[] {
  return [...Object.values(GUIDE).flatMap((g) => [g.age, ...g.lines]), ...GUIDE_ALWAYS, ...Object.values(TEXTURE), SERVE_WARM, STAY, ALLERGEN_HOW, ALLERGEN_ASK, ALLERGEN_HELD, ALLERGEN_FIRST, IDEA_HELD, IDEA_WAITS, ...Object.values(ALLERGEN_LINES), ...NOT_YET, GUIDE_SOURCE];
}

// ---- her log and the allergens ------------------------------------------------------------------

/**
 * The Meal entry's "Allergen in it" answers against her log, each in the entry's order and
 * spelling. Each line is a fact of her log, so an allergen a reaction only points at (by the
 * food's name, or by what the same food was logged with on another day: `reactedAllergens`)
 * is in no line: the card does not say it has a reaction, and does not say it has none.
 */
export type AllergenStatus = {
  /** Logged, a meal with it is clean (lib/food/log.ts `cleanMeal`), and no reaction is on record after it. */
  kept: string[];
  /** Logged with no reaction on record, and no meal with it is clean yet: eaten today, or late yesterday. */
  fresh: string[];
  /** A reaction is on record after a meal logged with it, ever. */
  reacted: string[];
  /** Not in her log. Empty for a child past the cap, whose older meals were not read. */
  notYet: string[];
};

export function allergenStatus(log: FoodLog, options: string[]): AllergenStatus {
  const logged = new Map(log.allergens.map((a) => [a.allergen.toLowerCase(), a]));
  const status: AllergenStatus = { kept: [], fresh: [], reacted: [], notYet: [] };
  const pointed = reactedAllergens(log, options);
  const seen = new Set<string>();
  for (const raw of options) {
    const o = typeof raw === "string" ? raw.trim() : "";
    const k = o.toLowerCase();
    if (!o || k === NONE.toLowerCase() || seen.has(k)) continue;
    seen.add(k);
    if (allergenReacted(log, o)) status.reacted.push(o);
    else if (pointed.has(k)) continue;
    else if (logged.has(k)) (logged.get(k)!.cleanTimes > 0 ? status.kept : status.fresh).push(o);
    else if (log.complete) status.notYet.push(o);
  }
  return status;
}

/** What a family types on the card to say there is none (the Emergency card asks until something is typed). */
const NO_ALLERGY = /^(no|none|nil|na|n a|nothing|unknown|not known|none known|no known|none so far|none yet|(no|no known|no food|no known food) allerg(y|ies)|nka|nkda|nkfa|لا|لا يوجد|لا شيء|нет|нет аллергии)$/u;

/**
 * The child's card names an allergy (`card`: profile.allergies, the family's own words). Words
 * that say there is none ("None", "None known", "N/A") name none; any other words do, since a
 * line that cannot be read is treated as an allergy.
 */
export function namesAllergy(card: unknown): boolean {
  if (typeof card !== "string") return false;
  const words = card.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return words.length > 0 && !NO_ALLERGY.test(words);
}

/**
 * No new allergen is offered while this holds: a reaction is on record, after any food, or
 * the child's card names an allergy (`namesAllergy`). It lifts by itself only when neither is
 * true; nothing here decides a reaction is over.
 */
export function holdsNew(log: FoodLog, cardAllergies: unknown): boolean {
  return log.reactions.length > 0 || namesAllergy(cardAllergies);
}

/** Words of a food's name that say how it is made or joined, not what it is. */
const FILLER = new Set(["and", "with", "the", "mash", "mashed", "puree", "pureed", "plain", "soft", "chopped", "fingers", "stewed", "boiled", "hard", "cooked", "steamed", "baked"]);
const nameWords = (name: string | null | undefined) => nameKey(name).split(" ").filter((w) => w.length >= 3 && !FILLER.has(w));
/** One food typed two ways: "egg" and "eggs", "strawberry" and "strawberries". Wide on purpose ("pea" and "pear"). */
const sameWord = (a: string, b: string) => {
  const n = Math.max(3, Math.min(a.length, b.length) - 1);
  return a.slice(0, n) === b.slice(0, n);
};

/** The same word, give or take its ending: "eggs" and "eggy" tell "egg"; "eggplant" and "veggie" do not. */
const tells = (word: string, of: string) => word.startsWith(of) && word.length - of.length <= 2;

/** Words that say a food is left out: "without egg", "no egg". "Egg-free" is read by the word after. */
const LEFT_OUT = new Set(["without", "no", "non"]);
/** The words of a food's name that can tell an allergen: its words, less one the name says is left out. */
const tellingWords = (food: string) => {
  const all = nameKey(food).split(" ");
  return all.filter((w, i) => w.length >= 3 && !FILLER.has(w) && all[i + 1] !== "free" && !LEFT_OUT.has(all[i - 1] ?? ""));
};

/**
 * The allergens a reaction on record points at, in lower case. Three ways, the first a fact of
 * her log and the other two a reading of it:
 *   - the meal the reaction followed was logged with it;
 *   - the same food was logged with it on another day ("French toast" with Egg last week, and
 *     today left at "None", which is where the Meal entry starts, with a rash);
 *   - the food's own name tells it: a word of the name is the allergen's own name, or one the
 *     ideas know it by (lib/food/recipes.ts `allergenWords`), give or take its ending. An
 *     omelette logged with "None" is still egg, and "Porridge with milk" is milk; "Egg-free
 *     pasta" and "Pasta without egg" are not egg.
 * It reads too much rather than too little ("Coconut yoghurt" points at milk), and only knows
 * these words: "Cheese" logged with no allergen points at nothing. Everything below that
 * decides what is offered, proposed or saved in one tap asks this; the guide's card, which
 * states facts, asks only the first (`allergenStatus`). `options`: allergens to read beside
 * the ideas' and the ones in her log (the Meal entry's answers, for the card).
 */
export function reactedAllergens(log: FoodLog, options: string[] = []): Set<string> {
  const out = new Set<string>(log.allergens.filter((a) => a.reacted).map((a) => a.allergen.toLowerCase()));
  for (const r of log.reactions) if (r.allergen) out.add(r.allergen.toLowerCase());
  for (const f of log.foods) if (f.reacted) for (const a of f.allergens) out.add(a.toLowerCase());
  const named = [...IDEA_ALLERGENS, ...log.allergens.map((a) => a.allergen), ...options].map((a) => (typeof a === "string" ? a.trim().toLowerCase() : ""));
  const candidates = [...new Set(named)].filter((a) => a && a !== NONE.toLowerCase() && !out.has(a));
  for (const r of log.reactions) {
    const words = tellingWords(r.food);
    for (const a of candidates) if ([...allergenWords(a), ...nameWords(a)].some((x) => words.some((w) => tells(w, x)))) out.add(a);
  }
  return out;
}

/**
 * A food whose name is near something a reaction is on record after: it shares a word with
 * the food the reaction followed ("Eggs" for "Scrambled egg", "Crepe" for "Crêpe"), with
 * another name the ideas know for that food ("Courgette" after "Zucchini"), or with an
 * allergen the reaction points at ("Egg" for "Egg yolk"), or it holds a word the ideas know
 * that allergen by ("Yoghurt" after a reaction to a meal logged with Milk). The log counts a
 * food typed another way as another food; a proposal must not. It holds too much rather than
 * too little: "Pear" after "Peas".
 */
export function nearReaction(name: string, log: FoodLog): boolean {
  const reacted = [...reactedAllergens(log)];
  const record = [...log.reactions.flatMap((r) => [...nameWords(r.food), ...otherNames(r.food)]), ...reacted.flatMap((a) => nameWords(a))];
  const key = nameKey(name);
  return nameWords(name).some((w) => record.some((x) => sameWord(w, x))) || reacted.some((a) => allergenWords(a).some((w) => key.includes(w)));
}

/**
 * An idea that is not offered, and whose Log it never saves in one tap (lib/food/plan.ts
 * `prefill`, `hold`): a reaction on record points at its allergen (`reactedAllergens`: an
 * omelette logged with "None" holds every egg idea), or followed a food whose name holds one
 * of its main ingredients, however it was spaced ("eggs" holds every idea made of egg, and
 * "Sweet-potato" the sweet potato ideas; so would "eggplant": holding one idea too many is the
 * safe mistake); or it carries an allergen that is not in her log while new allergens are
 * held (`hold`, from `holdsNew`).
 */
export function held(recipe: Recipe, log: FoodLog, hold: boolean): boolean {
  if (recipe.allergen && reactedAllergens(log).has(recipe.allergen.toLowerCase())) return true;
  const title = nameKey(recipe.title);
  for (const r of log.reactions) {
    const food = nameKey(r.food);
    if (food && (food === title || recipe.main.some((word) => namesMain(r.food, word)))) return true;
  }
  return !!recipe.allergen && hold && !log.allergens.some((a) => a.allergen.toLowerCase() === recipe.allergen?.toLowerCase());
}

/**
 * An idea that would bring an allergen her log does not hold comes with a food she already
 * eats: every other food it is made with (lib/food/recipes.ts `carriers`) is in her log, with
 * no reaction on record after it. True for an idea with no allergen, one whose allergen is
 * already in her log, and one that is the allergen alone. Where it is false the idea is not
 * proposed, not offered as a chip and not planned from its page: two things would be new.
 */
export function carrierLogged(recipe: Recipe, log: FoodLog): boolean {
  if (!recipe.allergen || log.allergens.some((a) => a.allergen.toLowerCase() === recipe.allergen?.toLowerCase())) return true;
  return carriers(recipe).every((w) => log.foods.some((f) => !f.reacted && holdsWord(f.key, w)));
}

/**
 * A meal a reaction on record points at, whether it was planned from an idea or typed: its
 * food is near one (`nearReaction`); or an allergen it carries has one (`reactedAllergens`):
 * the row's own, its idea's, or any her log holds for this food; or it is the food of an idea
 * that is held for a reaction (by its id, or by its name: "Chicken with soft vegetables,
 * chopped" after a rash that followed courgette). Such a meal is not offered as a chip, and
 * Log it does not save it in one tap (lib/food/plan.ts `prefill`, `hold`).
 */
export function pointsAt(meal: PlanMeal, log: FoodLog): boolean {
  if (log.reactions.length === 0) return false;
  const known = log.foods.find((f) => f.key === foodKey(meal.food));
  const name = nameKey(meal.food);
  const idea = recipeById(meal.recipe) ?? RECIPES.find((r) => nameKey(r.title) === name) ?? null;
  const reacted = reactedAllergens(log);
  if ([meal.allergen, idea?.allergen, known?.allergen, ...(known?.allergens ?? [])].some((a) => reacted.has((a ?? "").toLowerCase()))) return true;
  return nearReaction(meal.food, log) || (!!idea && held(idea, log, false));
}

/** The meal the plan stores for an idea: its title, its id and its allergen. */
export function mealOfRecipe(recipe: Recipe): PlanMeal {
  return { food: recipe.title, recipe: recipe.id, ...(recipe.allergen ? { allergen: recipe.allergen } : {}) };
}

// ---- a week filled by rules ---------------------------------------------------------------------

/** A new allergen is proposed no sooner than this many days after the last new one (ours: P19). */
export const NEW_ALLERGEN_GAP_DAYS = 3;
/** And only once this many foods are in her log (ours: P19; vegetables come first, P2). */
export const FOODS_BEFORE_ALLERGENS = 3;


const dayNo = (ymd: string) => Math.round(Date.parse(`${ymd}T00:00:00Z`) / 86_400_000);

/**
 * Meals for the empty rows of a week (lib/food/plan.ts `planWeek`), for a parent to look at
 * and then save or not: nothing here is stored. A row a parent filled is never changed.
 *
 * The rules, in the order a row is tried against them (docs/HEALTH_CLAIMS.md, P6 to P9 and P19):
 *   1. A new allergen: only in the day's first row, on a day with no other new food, with
 *      none the day before and none planned for the day after, once `FOODS_BEFORE_ALLERGENS`
 *      foods are logged, `NEW_ALLERGEN_GAP_DAYS` days from any other first allergen (in her
 *      log or in the week), never while one is held (`held`), and only with a food she
 *      already eats (`carrierLogged`). Ideas are taken in their own order: egg and peanut
 *      first.
 *   2. An allergen that is in, with a clean meal and no reaction on record that points at it
 *      (`reactedAllergens`), is kept in: once in the week, as a food she logged with it, else
 *      as an idea.
 *   3. A new idea with no allergen: one new food a day at most, with none the day before and
 *      none planned for the day after.
 *   4. A food again: one she has logged with nothing on record for it or for a food with a
 *      like name (`nearReaction`), or an idea already in the week; the one planned least this
 *      week, never twice in a day, and not two days running where another will do. Never a
 *      food that carries an allergen which is not in: all it was ever logged with, and the
 *      allergen of the idea it is named after ("Plain yoghurt" logged with Soy carries both).
 * An idea whose name is near a reaction on record is not proposed by any rule.
 * A row nothing fits stays empty. Of the first day (today), as many empty rows as meals were
 * logged outside the plan (`eatenToday`), from the top, are left alone: those meals are
 * eaten, and nothing logged today is proposed again for today. "New" is a food not logged
 * under this name, or a meal whose allergen is not in her log; a food or an allergen first
 * logged today or yesterday counts as that day's new food. With her log unread or cut at the cap nothing is
 * proposed: what is new to her cannot be known.
 */
export function fillWeek(week: PlanDay[], ideas: Recipe[], log: FoodLog, opts: { hold: boolean; tz: string; /** Meals logged today that no planned row counts: that many of today's empty rows, from the top, are behind her. */ eatenToday?: number }): Proposal[] {
  if (!log.complete) return [];
  const known = new Map<string, LoggedFood>(log.foods.map((f) => [f.key, f]));
  const loggedAllergens = new Set(log.allergens.map((a) => a.allergen.toLowerCase()));
  // An allergen that is in: a clean meal with it, and no reaction on record that points at it.
  const reacted = reactedAllergens(log);
  const kept = log.allergens.filter((a) => a.cleanTimes > 0 && !reacted.has(a.allergen.toLowerCase()));
  const keptAllergens = new Set(kept.map((a) => a.allergen.toLowerCase()));
  // An idea the fill may propose: not held, and its name not near a reaction on record (a food dropped for a like name does not come back as the idea).
  const offered = ideas.filter((r) => !held(r, log, opts.hold) && !nearReaction(r.title, log));
  const offeredByTitle = new Map(offered.map((r) => [foodKey(r.title), r]));
  const ideaByTitle = new Map(ideas.map((r) => [foodKey(r.title), r]));
  // An idea held for a reaction on record (not only for `hold`): her log may hold its title as a plain food.
  const heldTitles = new Set(ideas.filter((r) => held(r, log, false)).map((r) => foodKey(r.title)));
  /**
   * Every allergen a meal carries, in lower case: its own, its idea's, and for a food in her
   * log all it was ever logged with and the allergen of the idea it is named after. "Plain
   * yoghurt" logged with Soy carries soy by her log and milk by the idea: it is not known which.
   */
  const allergensOf = (m: PlanMeal): string[] => {
    const f = known.get(foodKey(m.food));
    const all = [m.allergen, recipeById(m.recipe)?.allergen, ...(f ? [...f.allergens, ideaByTitle.get(f.key)?.allergen] : [])];
    return [...new Set(all.map((a) => (a ?? "").toLowerCase()).filter(Boolean))];
  };
  /** A meal that brings an allergen her log does not hold: new to her, whatever the food is called. */
  const firstAllergen = (m: PlanMeal) => allergensOf(m).some((a) => !loggedAllergens.has(a));
  // A food she has logged that the plan may hold again: nothing on record for it or for a food with a like name, every allergen it carries is in (so none a reaction points at), and not too long for the plan.
  const again = log.foods.filter((f) => !f.reacted && allergensOf({ food: f.food }).every((a) => keptAllergens.has(a)) && !heldTitles.has(f.key) && !nearReaction(f.food, log) && [...f.food].length <= PLAN_FOOD_MAX);
  const mealOfFood = (f: LoggedFood): PlanMeal => {
    const idea = offeredByTitle.get(f.key);
    return idea ? mealOfRecipe(idea) : { food: f.food };
  };

  // The week as it stands: how often each food is planned, which allergens it carries, and the days of first allergens.
  const uses = new Map<string, number>();
  const weekAllergens = new Set<string>();
  const firstAllergenDays = log.allergens.map((a) => dayNo(ymdInZone(new Date(a.firstAt), opts.tz))).filter((n) => Number.isFinite(n));
  const count = (m: PlanMeal, date: string) => {
    const key = foodKey(m.food);
    uses.set(key, (uses.get(key) ?? 0) + 1);
    for (const a of allergensOf(m)) {
      if (!loggedAllergens.has(a) && !weekAllergens.has(a)) firstAllergenDays.push(dayNo(date));
      weekAllergens.add(a);
    }
  };
  for (const day of week) for (const r of day.rows) if (r.meal) count(r.meal, day.date);

  const proposals: Proposal[] = [];
  // Foods planned on the days before, so a food that is new on Monday is not "new" again on Wednesday.
  const introduced = new Set<string>();
  let before = new Set<string>();
  const onDay = (iso: string, date: string) => ymdInZone(new Date(iso), opts.tz) === date;
  // What was new to her on a day in her log: a food first logged then, or an allergen (under a name she already had, too).
  const firstLoggedOn = (date: string) => log.foods.filter((f) => onDay(f.firstAt, date)).length + log.allergens.filter((a) => onDay(a.firstAt, date)).length;
  // What a parent already planned, day by day, that is new to her: the day before such a day takes no new food either.
  const plannedNew: boolean[] = [];
  const seen = new Set<string>();
  for (const day of week) {
    const meals = day.rows.flatMap((r) => (r.meal ? [r.meal] : []));
    plannedNew.push(meals.some((m) => firstAllergen(m) || (!known.has(foodKey(m.food)) && !seen.has(foodKey(m.food)))));
    for (const m of meals) seen.add(foodKey(m.food));
  }
  let newDayBefore = week.length > 0 && firstLoggedOn(addDays(week[0].date, -1)) > 0;
  for (const [d, day] of week.entries()) {
    // The foods of the day: planned, proposed, and on the first day what was logged today.
    const today = new Set<string>(d === 0 ? log.foods.filter((f) => onDay(f.lastAt, day.date)).map((f) => f.key) : []);
    let newToday = d === 0 ? firstLoggedOn(day.date) : 0;
    const isNew = (key: string) => !known.has(key) && !introduced.has(key) && !today.has(key);
    for (const r of day.rows) {
      if (!r.meal) continue;
      const key = foodKey(r.meal.food);
      if (isNew(key) || firstAllergen(r.meal)) newToday += 1;
      today.add(key);
    }
    const take = (row: number, meal: PlanMeal, tag: Proposal["tag"]) => {
      const key = foodKey(meal.food);
      if (isNew(key) || firstAllergen(meal)) newToday += 1;
      today.add(key);
      count(meal, day.date);
      proposals.push({ date: day.date, row, meal, tag });
    };
    let behind = d === 0 ? Math.max(0, Math.floor(opts.eatenToday ?? 0)) : 0;
    day.rows.forEach((r, row) => {
      if (r.meal) return;
      if (behind > 0) return void (behind -= 1);
      // A new food fits the day: it has none, the day before had none, and none is planned for the day after.
      const roomForNew = newToday === 0 && !newDayBefore && !plannedNew[d + 1];
      // 1. A new allergen.
      if (row === 0 && roomForNew && known.size >= FOODS_BEFORE_ALLERGENS && firstAllergenDays.every((n) => Math.abs(dayNo(day.date) - n) >= NEW_ALLERGEN_GAP_DAYS)) {
        const idea = offered.find((i) => i.allergen && !loggedAllergens.has(i.allergen.toLowerCase()) && !weekAllergens.has(i.allergen.toLowerCase()) && carrierLogged(i, log));
        if (idea) return take(row, mealOfRecipe(idea), "new");
      }
      // 2. An allergen kept in.
      for (const a of kept) {
        const k = a.allergen.toLowerCase();
        if (weekAllergens.has(k)) continue;
        const food = again.find((f) => allergensOf({ food: f.food }).includes(k) && !today.has(f.key));
        const idea = food ? null : offered.find((i) => i.allergen?.toLowerCase() === k && !today.has(foodKey(i.title)) && (!isNew(foodKey(i.title)) || roomForNew));
        if (food) return take(row, mealOfFood(food), "kept");
        if (idea) return take(row, mealOfRecipe(idea), "kept");
      }
      // 3. A new idea with no allergen.
      if (roomForNew) {
        const idea = offered.find((i) => !i.allergen && isNew(foodKey(i.title)));
        if (idea) return take(row, mealOfRecipe(idea), "new");
      }
      // 4. A food again: hers first, then the ideas already in the week. An allergen with no clean meal yet is not repeated here.
      const pool: PlanMeal[] = [...again.map(mealOfFood), ...offered.filter((i) => introduced.has(foodKey(i.title)) && !known.has(foodKey(i.title))).map(mealOfRecipe)].filter((m) => !today.has(foodKey(m.food)) && allergensOf(m).every((a) => keptAllergens.has(a)));
      const rested = pool.filter((m) => !before.has(foodKey(m.food)));
      const from = rested.length > 0 ? rested : pool;
      let best: PlanMeal | null = null;
      for (const m of from) if (!best || (uses.get(foodKey(m.food)) ?? 0) < (uses.get(foodKey(best.food)) ?? 0)) best = m;
      if (best) return take(row, best, null);
    });
    for (const key of today) introduced.add(key);
    before = today;
    newDayBefore = newToday > 0;
  }
  return proposals;
}

// ---- the shopping list --------------------------------------------------------------------------

/** One thing to buy, and the first day of the plan that needs it. */
export type BuyItem = { item: string; date: string };

/**
 * What the plan's seven days need, each thing once, in the order it is first needed: an
 * idea's own shopping names, and a food planned by hand as it was typed. `plan` is read with
 * its recipe rows (`readPlan`, `recipeRows`).
 */
export function buyList(plan: MealPlan, today: string): BuyItem[] {
  const items: BuyItem[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < PLAN_DAYS; i++) {
    const date = addDays(today, i);
    for (const meal of plan.days[date] ?? []) {
      for (const item of recipeById(meal.recipe)?.buy ?? [meal.food]) {
        const key = foodKey(item);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        items.push({ item, date });
      }
    }
  }
  return items;
}
