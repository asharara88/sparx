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

import { reactionTime } from "./food/log.ts";

const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** `now` (ms) bounds a sign's time (lib/food/log.ts `reactionTime`): the reaction is the newest by when it was seen, and `at` is that time. */
export function foodDay(meals: MealRow[], dayStartMs: number, dayEndMs: number, now: number = Date.now()): FoodDay {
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
  // The newest reaction by its own time: a sign seen today on Tuesday's meal is today's.
  let r: { m: MealRow; at: string; t: number } | null = null;
  for (const m of asc) {
    if (!clean(m.payload.reaction) || m.payload.reaction === "None") continue;
    const at = reactionTime(m.payload, m.occurred_at, now);
    const t = Date.parse(at);
    if (!r || t >= r.t) r = { m, at, t };
  }
  return {
    today,
    newThisWeek,
    allergens,
    reaction: r ? { food: clean(r.m.payload.food).toLowerCase() || "a meal", reaction: clean(r.m.payload.reaction).toLowerCase(), at: r.at } : null,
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

/** The card's reaction is the one seen at `seenAt` (Home's watch line says it): the same moment, whatever way the time is written. */
export function sameReaction(r: { at: string } | null, seenAt: string | null | undefined): boolean {
  if (!r || !seenAt) return false;
  const a = Date.parse(r.at);
  return Number.isFinite(a) && a === Date.parse(seenAt);
}
