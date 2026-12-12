/**
 * The week's planned meals as the Calendar and the helper read them. No database call and
 * nothing from the server: each caller hands in the child's home summary it already has. Kept
 * apart from lib/server/meals.ts (which redirects and reads the session) so the helper's
 * calendar tool can import it.
 */
import type { CalendarMeal, EntryType, HomeSummary, RpcError } from "../types.ts";
import { ageInDays, stageFor, type Stage } from "../stage.ts";
import { ageDays } from "../norms.ts";
import { milkTab, readDay } from "../day.ts";
import { eatsNow } from "../food-day.ts";
import { ideasLevel, readsIdeaRows } from "./guide.ts";
import { calendarMeals } from "./plan.ts";

/**
 * Where Meals is for this home, as values: the rule `mealsGate` redirects by, so the Calendar
 * can ask the same question without redirecting. `meals`: Meals opens (else Milk). `plan`: a
 * screen behind Meals' doors, This week's plan among them, has something to show.
 */
export function mealsPlace(summary: HomeSummary, stage: Stage, today: string): { mealType: EntryType | undefined; milk: boolean; meals: boolean; plan: boolean } {
  const mealType = summary.types.find((t) => t.key === "meal");
  // Milk has its half unless the child's day says no milk is stored: the rule the tab bar follows.
  const age = summary.subject.birth_date ? ageDays(summary.subject.birth_date, today) : null;
  const milk = milkTab(readDay(summary.subject.settings, age, summary.subject.birth_date));
  const meals = !(milk && (!mealType || !eatsNow(stage, summary)));
  return { mealType, milk, meals, plan: meals && !!mealType };
}

/**
 * A planned meal that came from an idea is read for this viewer (`MealsGate.ideaRows`): the
 * switch and who is looking, in a home with the Meal type. One rule for the plan screen and
 * the Calendar (`plannedForCalendar`), so a day cannot show an idea on one and not the other.
 */
export function ideaRowsFor(mealType: EntryType | undefined, parent: boolean): boolean {
  return !!mealType && readsIdeaRows(ideasLevel(process.env.MEAL_IDEAS), parent);
}

/**
 * The week's meals for the Calendar: [] unless the summary came back and the plan screen
 * opens in this home (`mealsPlace`). No database call: it reads the summary the Calendar
 * fetched. The caller decides who may see it (the child's log, not the simple screen). The
 * same today, rows, meal words, order and words as This week's plan (lib/food/plan.ts
 * `calendarMeals`); only words come back, never the stored plan.
 */
export function plannedForCalendar(summary: HomeSummary | RpcError | null, tz: string, today: string, parent: boolean, now = Date.now()): CalendarMeal[] {
  if (!summary || !summary.ok) return [];
  const stage = stageFor(summary.subject.birth_date, now, tz);
  const place = mealsPlace(summary, stage, today);
  if (!place.plan) return [];
  // A meal planned from an idea, by the plan screen's own rule for this viewer (`ideaRowsFor`).
  const ideaRows = ideaRowsFor(place.mealType, parent);
  return calendarMeals(summary.subject.settings, today, {
    // The Calendar must read recipe rows exactly as the plan screen does (its readPlan, in
    // app/(app)/baby/meals/plan/page.tsx): change the two together.
    recipeRows: ideaRows,
    ageDays: ageInDays(summary.subject.birth_date, now, tz),
    toddler: stage.toddler,
  });
}
