/**
 * The dashboard's food card, from a week of meals: how many today, the foods tried
 * for the first time this week, the allergens she has had, and the last reaction.
 * Pure: no "@/" imports, so the unit tests load it on its own.
 */

export interface MealRow {
  occurred_at: string;
  payload: Record<string, unknown>;
}

export interface FoodDay {
  today: number;
  /** Foods marked "first time" this week, newest first, each once. */
  newThisWeek: string[];
  /** Allergens eaten this week, in the order first eaten. */
  allergens: string[];
  /** The latest meal with a reaction this week. */
  reaction: { food: string; reaction: string; at: string } | null;
}

const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function foodDay(meals: MealRow[], dayStartMs: number, dayEndMs: number): FoodDay {
  const asc = [...meals].sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at));
  const today = asc.filter((m) => {
    const t = Date.parse(m.occurred_at);
    return t >= dayStartMs && t < dayEndMs;
  }).length;
  const seen = new Set<string>();
  const newThisWeek: string[] = [];
  for (const m of [...asc].reverse()) {
    const food = clean(m.payload.food);
    if (m.payload.new_food !== "Yes" || !food || seen.has(food.toLowerCase())) continue;
    seen.add(food.toLowerCase());
    newThisWeek.push(food.toLowerCase());
  }
  const allergens: string[] = [];
  for (const m of asc) {
    const a = clean(m.payload.allergen);
    if (a && a !== "None" && !allergens.includes(a.toLowerCase())) allergens.push(a.toLowerCase());
  }
  const r = [...asc].reverse().find((m) => clean(m.payload.reaction) && m.payload.reaction !== "None");
  return {
    today,
    newThisWeek,
    allergens,
    reaction: r ? { food: clean(r.payload.food).toLowerCase() || "a meal", reaction: clean(r.payload.reaction).toLowerCase(), at: r.occurred_at } : null,
  };
}

/**
 * Meals have a place on screen (the Meals half of the Feeding tab): the home has the Meal
 * type, and the child is of the age to eat (lib/stage, `solids`) or a meal was already
 * logged. Home's Food card asks the same of the age and the log.
 */
export function eatsNow(stage: { solids: boolean } | null, summary: { types: { key: string }[]; last: Record<string, unknown> }): boolean {
  return summary.types.some((t) => t.key === "meal") && (!!stage?.solids || !!summary.last["lana.meal"]);
}

/**
 * The days before today that had a meal, for the Meals screen's week: how many, and what was
 * eaten, each food once in the order eaten. `days` are the days to list, each with its own
 * start and end (the home's calendar is the caller's to work out); a day with no meal has no
 * row, so a family that does not log meals reads nothing, not a column of zeros.
 */
export function mealsByDay<D extends { fromMs: number; toMs: number }>(meals: MealRow[], days: D[]): (D & { count: number; foods: string[] })[] {
  return days
    .map((d) => {
      const own = meals.filter((m) => Date.parse(m.occurred_at) >= d.fromMs && Date.parse(m.occurred_at) < d.toMs).sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at));
      const foods: string[] = [];
      for (const m of own) {
        const food = clean(m.payload.food).toLowerCase();
        if (food && !foods.includes(food)) foods.push(food);
      }
      return { ...d, count: own.length, foods };
    })
    .filter((d) => d.count > 0);
}
