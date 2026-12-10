/**
 * The week's meals, as a parent planned them ("This week's plan", and "Planned today" on
 * Meals). The plan is kept on the child's row (settings.meal_plan, a map from the home's date
 * to that day's meals) and changed only by subject_meal_plan_save; this file reads it, lays
 * out a week of rows, says which planned meal is logged, and decides what one tap on Log it
 * may write. Everything here is the family's own words: a food they typed or logged.
 *
 * "Logged" is read from the log every time, never stored, so the plan and the log cannot
 * disagree.
 *
 * Pure: relative imports only, so the unit tests load it on its own.
 */
import type { MealRow } from "../food-day.ts";
import { addDays } from "../time.ts";
import { allergenReacted, foodKey, foodOf, mealWord, NONE, reactionFor, type FoodLog } from "./log.ts";
import { newParts } from "./watch.ts";

/** The meal words a planned meal may carry, in the order of the day. From 12 months they name the day's three rows. */
export const MEAL_WORDS = ["Breakfast", "Lunch", "Dinner"] as const;
export type MealWord = (typeof MEAL_WORDS)[number];

/** The days the plan's screen shows, today first. */
export const PLAN_DAYS = 7;
/** The most meals a day may hold (what subject_meal_plan_save takes). */
export const PLAN_MEALS_MAX = 4;
/** The most rows a day shows under 12 months, added meals included. */
export const PLAN_BABY_ROWS_MAX = 3;
/** The longest food a planned meal may hold, in characters (what subject_meal_plan_save takes). */
export const PLAN_FOOD_MAX = 80;

/** One planned meal, as stored: the food, and where it has them a recipe id, an allergen (never "None") and a meal word. */
export type PlanMeal = { food: string; recipe?: string; allergen?: string; which?: MealWord };
/** The plan as read: each day from today on that holds a meal, in the order of the day. */
export type MealPlan = { v: 1; days: Record<string, PlanMeal[]> };
/** One row of a day: its meal word where the day has them, and the meal planned there or null ("Nothing planned"). */
export type PlanRow = { which: MealWord | null; meal: PlanMeal | null };
export type PlanDay = { date: string; rows: PlanRow[] };
/** What Log it needs to know of a recipe. Its own small type, so this file needs no recipe. */
export type PlanRecipe = { title: string; allergen: string | null };
/** What Log it writes or fills in (`prefill`): the food, the allergen ("None" for none), "First time", and whether one tap may save it. */
export type Prefill = { food: string; allergen: string; isNew: boolean; oneTap: boolean; which?: string };

const RECIPE_ID = /^[a-z][a-z0-9-]{1,39}$/;
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && addDays(v, 0) === v;
const rank = (m: PlanMeal) => (m.which ? MEAL_WORDS.indexOf(m.which) : MEAL_WORDS.length);

/** One stored meal, or null for anything that is not one. A row that holds a recipe id is read only when `recipeRows`. */
function readMeal(raw: unknown, recipeRows: boolean): PlanMeal | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const m = raw as Record<string, unknown>;
  const food = typeof m.food === "string" ? m.food.trim() : "";
  const length = [...food].length;
  if (length < 1 || length > PLAN_FOOD_MAX) return null;
  const meal: PlanMeal = { food };
  if (m.recipe !== undefined && m.recipe !== null) {
    if (!recipeRows || typeof m.recipe !== "string" || !RECIPE_ID.test(m.recipe)) return null;
    meal.recipe = m.recipe;
  }
  if (m.allergen !== undefined && m.allergen !== null) {
    if (typeof m.allergen !== "string" || !m.allergen.trim() || m.allergen.trim().toLowerCase() === NONE.toLowerCase()) return null;
    meal.allergen = m.allergen.trim();
  }
  if (m.which !== undefined && m.which !== null) {
    const which = MEAL_WORDS.find((w) => w === m.which);
    if (!which) return null;
    meal.which = which;
  }
  return meal;
}

/**
 * The plan from a child's settings, from the home's `today` on. Anything malformed reads as
 * empty: no plan, a day with nothing, a meal that is not there. With `recipeRows` false a row
 * that holds a recipe id is dropped here, before a page draws, so it reads "Nothing planned"
 * and `nextPlanned` passes over it; the stored row stays (and is still part of the child's
 * settings, which a page hands to its sheets: it is not shown, which is not the same as not sent). A
 * day's meals come back in the order of the day: Breakfast, Lunch, Dinner, then the rest as
 * stored.
 */
export function readPlan(settings: unknown, today: string, opts: { recipeRows: boolean }): MealPlan {
  const plan: MealPlan = { v: 1, days: {} };
  if (!isDay(today) || !settings || typeof settings !== "object") return plan;
  const raw = (settings as Record<string, unknown>).meal_plan;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return plan;
  const { v, days } = raw as Record<string, unknown>;
  if (v !== 1 || !days || typeof days !== "object" || Array.isArray(days)) return plan;
  for (const date of Object.keys(days).sort()) {
    const list = (days as Record<string, unknown>)[date];
    if (!isDay(date) || date < today || !Array.isArray(list)) continue;
    const meals = list.map((m) => readMeal(m, opts.recipeRows)).filter((m): m is PlanMeal => m !== null).slice(0, PLAN_MEALS_MAX);
    if (meals.length > 0) plan.days[date] = meals.sort((a, b) => rank(a) - rank(b));
  }
  return plan;
}

/** A month in days, as lib/stage.ts counts one (so do lib/norms.ts and lib/who.ts): day 214 is 7 months, day 366 is 12. */
const MONTH = 30.4375;

/**
 * The plan's rows a day, by her age in days: 1 to start, 2 from 7 months, 3 from 10 months
 * (row P5 of docs/HEALTH_CLAIMS.md: NHS, once a day to start, "gradually move towards
 * eating 3 meals a day" from about 7 months, 3 a day from about 10; the 2 is ours). From 12
 * months the three are Breakfast, Lunch and Dinner (`planWeek`'s `toddler`, from her stage).
 * No birth date, or an age that is no number: 1. It is the plan's shape, the same for every
 * viewer; a parent may still add a meal (`mayAdd`). Not her stage's `meals`, which the Food
 * card says as "usually 1–2 a day".
 */
export function planRows(ageDays: number | null): number {
  if (ageDays === null || !Number.isFinite(ageDays)) return 1;
  const months = ageDays / MONTH;
  return months >= 10 ? 3 : months >= 7 ? 2 : 1;
}

/**
 * Seven days of rows, today first. A day has `perDay` rows (`planRows`), and one more for
 * each meal a parent added beyond them. Under 12 months a row has no meal word and the meals
 * sit in the order stored. From 12 months (`toddler`) the rows are Breakfast, Lunch and
 * Dinner, each holding the meal planned under its word; a meal with no word, or a second one
 * under the same word, is a row of its own after them, never put under a word nobody chose.
 * A day never shows more rows than the 4 meals it may hold: when meals planned before her first
 * birthday (with no word) fill it, the empty word rows go, from Dinner back, so every row on
 * screen can be filled. Clearing one of those meals gives a word row back.
 */
export function planWeek(plan: MealPlan, today: string, perDay: number, toddler: boolean): PlanDay[] {
  if (!isDay(today)) return [];
  const n = Math.max(1, Math.min(PLAN_MEALS_MAX, Number.isFinite(perDay) ? Math.floor(perDay) : 1));
  return Array.from({ length: PLAN_DAYS }, (_, i) => {
    const date = addDays(today, i);
    const left = [...(plan.days[date] ?? [])];
    const rows: PlanRow[] = [];
    for (const which of toddler ? MEAL_WORDS.slice(0, n) : []) {
      const at = left.findIndex((m) => m.which === which);
      rows.push({ which, meal: at < 0 ? null : left.splice(at, 1)[0] });
    }
    for (const meal of left) rows.push({ which: toddler ? (meal.which ?? null) : null, meal });
    for (let r = rows.length - 1; r >= 0 && rows.length > PLAN_MEALS_MAX; r--) if (rows[r].which && !rows[r].meal) rows.splice(r, 1);
    while (rows.length < n) rows.push({ which: null, meal: null });
    return { date, rows };
  });
}

/** A day may take one more meal: up to 3 rows under 12 months, 4 after (what the function takes). */
export function mayAdd(day: PlanDay, toddler: boolean): boolean {
  return day.rows.length < (toddler ? PLAN_MEALS_MAX : PLAN_BABY_ROWS_MAX);
}

/** One of the plan's seven days as an idea's page offers it ("Plan it"): the day's meals as stored, and whether it takes the idea. */
export type IdeaDay = { date: string; meals: PlanMeal[]; state: "free" | "planned" | "full" };

/**
 * The plan's seven days for one idea, today first. A day that holds the idea already, by its
 * id or under its name, is "planned"; a day with no empty row that may not take another meal
 * (`mayAdd`) is "full"; any other is "free". `meals` is the day as `readPlan` gave it, in
 * order: what a save of that day sends back, with the idea after it.
 */
export function ideaDays(plan: MealPlan, today: string, perDay: number, toddler: boolean, idea: PlanMeal): IdeaDay[] {
  return planWeek(plan, today, perDay, toddler).map((day) => {
    const meals = plan.days[day.date] ?? [];
    const has = meals.some((m) => (!!idea.recipe && m.recipe === idea.recipe) || foodKey(m.food) === foodKey(idea.food));
    const room = day.rows.some((r) => !r.meal) || mayAdd(day, toddler);
    return { date: day.date, meals, state: has ? "planned" : room ? "free" : "full" };
  });
}

/**
 * What a tap on a day saves: that day's meals as `days` holds them, then the idea (the whole
 * day, as subject_meal_plan_save takes it). Null where the day does not take the idea: it
 * holds it already, it is full, or it is not one of the seven (the home's midnight passed).
 * `days` must be the week as it was read for this tap, not as a page opened earlier read it:
 * the save replaces the day, and the other parent may have planned it since.
 */
export function ideaOnto(days: IdeaDay[], date: string, idea: PlanMeal): PlanMeal[] | null {
  const day = days.find((d) => d.date === date);
  return day && day.state === "free" ? [...day.meals, idea] : null;
}

/**
 * The day's meals to save after a parent set one row: `meal` in row `row`, null to clear it,
 * and `row` = `day.rows.length` to add another meal. A row with a meal word gives its word to
 * the meal. It is the whole day, in row order, as subject_meal_plan_save takes it ([] clears
 * the day). It is built from the rows on screen, so a row `readPlan` dropped is not kept.
 */
export function withMeal(day: PlanDay, row: number, meal: PlanMeal | null): PlanMeal[] {
  const meals = day.rows.map((r, i) => (i !== row ? r.meal : meal && r.which ? { ...meal, which: r.which } : meal));
  if (row >= day.rows.length) meals.push(meal);
  return meals.filter((m): m is PlanMeal => m !== null);
}

/** A day's meals as its rows hold them, top to bottom: what the day's sheet and "Fill the week" build a save from. */
export function rowMeals(day: PlanDay): PlanMeal[] {
  return day.rows.map((r) => r.meal).filter((m): m is PlanMeal => m !== null);
}

/** The same planned meal: the same food, idea, allergen and meal word (spaces at either end aside, as the database trims them). */
const sameMeal = (a: PlanMeal, b: PlanMeal) =>
  a.food.trim() === b.food.trim() && (a.recipe ?? null) === (b.recipe ?? null) && (a.allergen?.trim() ?? null) === (b.allergen?.trim() ?? null) && (a.which ?? null) === (b.which ?? null);

/**
 * The days of `seen` that `plan` no longer holds as they were seen, each with its meals as
 * `plan` holds them now (in row order): what the other parent changed since a page drew them.
 * `seen` is each day's meals as the page showed them (`rowMeals`), laid out with the same
 * `today`, `perDay` and `toddler`, and `plan` is read with the same `recipeRows`, so a row the
 * page did not show is not compared. A day outside the week reads as empty. Both are put in the
 * order `readPlan` reads a day back in (Breakfast, Lunch, Dinner, then the rest, each as
 * stored): a day this phone just saved is shown in the order it was sent, and a baby's day can
 * hold meal words from before a birth date was put right. Empty when every day is as it was
 * seen: only then may a save built from the page's days be sent, since it replaces them whole.
 */
export function changedDays(plan: MealPlan, today: string, perDay: number, toddler: boolean, seen: Record<string, PlanMeal[]>): Record<string, PlanMeal[]> {
  const week = new Map(planWeek(plan, today, perDay, toddler).map((d) => [d.date, rowMeals(d)]));
  const changed: Record<string, PlanMeal[]> = {};
  for (const [date, was] of Object.entries(seen)) {
    const now = week.get(date) ?? [];
    const [a, b] = [now, was].map((day) => [...day].sort((x, y) => rank(x) - rank(y)));
    if (a.length !== b.length || a.some((m, i) => !sameMeal(m, b[i]))) changed[date] = now;
  }
  return changed;
}

/**
 * The days a save says it read (subject_meal_plan_save's `p_read`, migration 7095): each date
 * of `dates` as the child's `settings` held it in the phone's reading, untouched, or null for a
 * day that held nothing. Untouched, because the database compares it with what it stores as it is
 * stored: a day the phone tidied for its screen (`readPlan` drops what it cannot show) would read
 * as changed. Anything malformed above the days reads as no plan: every day null.
 */
export function readOf(settings: unknown, dates: Iterable<string>): Record<string, unknown> {
  const plan = settings && typeof settings === "object" && !Array.isArray(settings) ? (settings as Record<string, unknown>).meal_plan : null;
  const days = plan && typeof plan === "object" && !Array.isArray(plan) ? (plan as Record<string, unknown>).days : null;
  const stored = days && typeof days === "object" && !Array.isArray(days) ? (days as Record<string, unknown>) : {};
  const read: Record<string, unknown> = {};
  for (const date of dates) read[date] = Object.hasOwn(stored, date) ? stored[date] : null;
  return read;
}

/** One meal proposed for an empty row (lib/food/guide.ts `fillWeek`): the day and row it would fill, and why ("new" to her log, an allergen "kept" in, or a food again). */
export type Proposal = { date: string; row: number; meal: PlanMeal; tag: "new" | "kept" | null };

/**
 * A day's meals with its proposals put in, as subject_meal_plan_save takes a day; null where
 * none of them applies any more. A proposal is for an empty row: a row filled since (on this
 * phone, or by the other parent) keeps what it holds. A row with a meal word gives it to the meal.
 */
export function applyFill(day: PlanDay, proposals: Proposal[]): PlanMeal[] | null {
  let applied = 0;
  const meals = day.rows.map((r, row) => {
    if (r.meal) return r.meal;
    const p = proposals.find((x) => x.date === day.date && x.row === row);
    if (!p) return null;
    applied += 1;
    return r.which ? { ...p.meal, which: r.which } : p.meal;
  });
  return applied > 0 ? meals.filter((m): m is PlanMeal => m !== null) : null;
}

/** A planned meal in words: the food, and from 12 months the meal first ("Lunch · Chicken and rice"). */
export function plannedWords(meal: PlanMeal, toddler: boolean): string {
  return toddler && meal.which ? `${meal.which} · ${meal.food}` : meal.food;
}

/**
 * The plan's next seven days as the Calendar says them: each day with a meal, its meals in
 * words, in the plan screen's row order (`planWeek` with her `planRows`, as the plan page
 * builds it), and nothing else. Same reading rule as the plan screen: `recipeRows` false drops
 * a recipe's row, so the Calendar shows what the plan shows.
 */
export function calendarMeals(
  settings: unknown,
  today: string,
  opts: { recipeRows: boolean; ageDays: number | null; toddler: boolean },
): { date: string; meals: string[] }[] {
  return planWeek(readPlan(settings, today, { recipeRows: opts.recipeRows }), today, planRows(opts.ageDays), opts.toddler)
    .map((d) => ({ date: d.date, meals: d.rows.flatMap((r) => (r.meal ? [plannedWords(r.meal, opts.toddler)] : [])) }))
    .filter((d) => d.meals.length > 0);
}

/**
 * Which of a day's planned meals are logged, one answer a row (false for an empty row). A
 * planned meal is logged by a meal of that day with the same food (`foodKey`), and where both
 * carry a meal word the same word; or by a meal with no food and the same meal word, so
 * "Lunch · Chicken and rice" logged as just "Lunch" is logged. One logged meal stands for one
 * planned meal: the same food planned for lunch and dinner and logged once is one "logged",
 * the earlier row's. `dayMeals` are that home day's meals.
 */
export function planDoneDay(planned: (PlanMeal | null)[], dayMeals: MealRow[]): boolean[] {
  const logged = dayMeals.map((m) => ({ key: foodKey(foodOf(m)), word: mealWord(m).toLowerCase() }));
  const fits = (p: PlanMeal, l: { key: string; word: string }) => {
    const word = (p.which ?? "").toLowerCase();
    return l.key ? l.key === foodKey(p.food) && (!word || !l.word || word === l.word) : !!word && word === l.word;
  };
  // Each logged meal is given to at most one planned row; a row already given one keeps one
  // (it may be handed another so a later row can have the first).
  const givenTo: number[] = logged.map(() => -1);
  const give = (p: number, asked: Set<number>): boolean => {
    const meal = planned[p];
    if (!meal) return false;
    for (let l = 0; l < logged.length; l++) {
      if (asked.has(l) || !fits(meal, logged[l])) continue;
      asked.add(l);
      if (givenTo[l] < 0 || give(givenTo[l], asked)) {
        givenTo[l] = p;
        return true;
      }
    }
    return false;
  };
  return planned.map((_, p) => give(p, new Set()));
}

/** One planned meal against that home day's meals: logged by the same food, or by a meal with no food and the same meal word. For a whole day, `planDoneDay`. */
export function planDone(meal: PlanMeal, dayMeals: MealRow[]): boolean {
  return planDoneDay([meal], dayMeals)[0];
}

/**
 * Whether a meal logged from today's row `row` is the one the plan counts for that row, so the
 * row may offer to log it. The meal carries the row's word only where it is written
 * (`withWord`: the home's Meal entry asks which meal, and the tap saves at once); without it,
 * the same food planned twice is counted against the first row that waits, so only that row
 * offers it, and a log from the other could never tick that other off.
 */
export function logsRow(planned: (PlanMeal | null)[], dayMeals: MealRow[], row: number, withWord: boolean): boolean {
  const meal = planned[row];
  if (!meal || planDoneDay(planned, dayMeals)[row]) return false;
  const probe: MealRow = { occurred_at: "", payload: { food: meal.food, ...(withWord && meal.which ? { which: meal.which } : {}) } };
  return planDoneDay(planned, [...dayMeals, probe])[row];
}

/** The first meal planned for today that is not logged yet, or null. `todayMeals` are today's meals. */
export function nextPlanned(plan: MealPlan, today: string, todayMeals: MealRow[]): PlanMeal | null {
  const planned = isDay(today) ? (plan.days[today] ?? []) : [];
  const done = planDoneDay(planned, todayMeals);
  return planned.find((_, i) => !done[i]) ?? null;
}

/**
 * The plan's pill "New": this food is not logged under this name. Never said of a child past
 * the cap, whose older meals were not read. With `parts` (the new-food watch on, rule 27 of the
 * watch) "New" is a food with a part in no meal of her log: "Carrot and zucchini mash" after
 * both were eaten is not new.
 */
export function plannedNew(meal: PlanMeal, log: FoodLog, parts = false): boolean {
  if (parts) return newParts(meal.food, log).length > 0;
  const key = foodKey(meal.food);
  return log.complete && !log.foods.some((f) => f.key === key);
}

/**
 * What Log it does with a planned meal: `oneTap` saves it as given here; otherwise the sheet
 * opens with these filled in, and the person saves what they see. Nothing is saved that
 * nobody saw.
 *
 * `allergen` is the row's own, else the recipe's, else as last logged with this food, else
 * "None". One tap only for a food already in her log under this name, written exactly as it
 * was last logged: never while a reaction is on record for the food or for that allergen
 * (ever: a later meal with no reaction does not bring the tap back), never with an allergen
 * the food was not last logged with, never when `hold`. `isNew` ("First time") is filled in
 * only for a recipe whose title is not in her log yet. `which` is the planned meal word; the
 * caller writes it only where the home's Meal entry asks for one.
 */
export function prefill(meal: PlanMeal, log: FoodLog, recipe: PlanRecipe | null, hold: boolean, parts = false): Prefill {
  const key = foodKey(meal.food);
  const known = log.foods.find((f) => f.key === key) ?? null;
  const allergen = meal.allergen ?? recipe?.allergen ?? known?.allergen ?? null;
  const onRecord = !!reactionFor(log, meal.food) || allergenReacted(log, allergen);
  const asLogged = (known?.allergen ?? "").toLowerCase() === (allergen ?? "").toLowerCase();
  return {
    food: meal.food,
    allergen: allergen ?? NONE,
    isNew: !!recipe && plannedNew(meal, log, parts) && !hold && !onRecord,
    oneTap: !!known && !hold && !onRecord && asLogged,
    ...(meal.which ? { which: meal.which } : {}),
  };
}
