/**
 * "Change the week" (Meals PR 3): the checks that run only on the phone, before an answer is
 * shown and before it is saved. Plain functions with no rule of lib/food/ask.ts in them, so a
 * "use client" file may import them; lib/food/ask-take.test.ts holds them, and holds that the
 * sheet and the plan still call them.
 *
 * Why they matter: the server checks an answer against Fill's limits on the day it was made.
 * After the home's midnight that answer's "tomorrow" is today, a date subject_meal_plan_save
 * takes, so without `answerUse` (at the tap) and `dayHolds` (again after the plan is read, just
 * before the save) the helper would overwrite today's rows. The save also sends the answer's day
 * (`p_today`) and the database refuses it on any other (migration 7170): a tap in the last
 * second before midnight, or a phone clock behind the server's, is refused there. Without
 * `stillAsAsked` a day planned on another phone since the answer would be overwritten with no word.
 */
import type { PlanMeal } from "./plan.ts";

/** The same meals, in the same order: food, idea, allergen and meal word. */
export const sameMeals = (a: PlanMeal[], b: PlanMeal[]) =>
  a.length === b.length && a.every((m, i) => m.food.trim() === b[i].food.trim() && (m.recipe ?? null) === (b[i].recipe ?? null) && (m.allergen?.trim() ?? null) === (b[i].allergen?.trim() ?? null) && (m.which ?? null) === (b[i].which ?? null));

/**
 * Whether an answer may be used here, now: "other_child" when it is about another child than the
 * plan on screen, "new_day" when the home's day (`today`, YYYY-MM-DD) is no longer the one it was
 * made on, else "ok". The child is checked first: such an answer is never shown at all.
 */
export function answerUse(answer: { child: string; today: string }, child: string, today: string): "ok" | "other_child" | "new_day" {
  if (answer.child !== child) return "other_child";
  if (answer.today !== today) return "new_day";
  return "ok";
}

/** Said when the home's day turned between the answer and its save: nothing is saved. */
export const NEW_DAY = "A new day has started. Ask again.";

/**
 * Whether an answer made on the home's day `asOf` may still be saved now (`today`, the home's day
 * by the phone's clock): the day has not turned, and every day it saves is after today.
 */
export function dayHolds(asOf: string, dates: string[], today: string): boolean {
  return asOf === today && dates.every((d) => d > today);
}

/** Whether each day the answer changes is still on screen, holding what the answer read as its "Was". */
/**
 * What Undo sends as the days it read: the days as "Use these days" saved them, never the days on
 * screen now. When a refresh has brought another phone's change of one of those days onto this
 * screen, there is nothing to undo (null): putting the old days back would erase that change. The
 * save compares the same days with the stored ones, so a change not yet on this screen is refused there.
 */
export function undoRead(undo: { saved: Record<string, PlanMeal[]> }, shown: Record<string, PlanMeal[]>): Record<string, PlanMeal[]> | null {
  for (const [date, meals] of Object.entries(undo.saved)) if (!shown[date] || !sameMeals(shown[date], meals)) return null;
  return undo.saved;
}

export function stillAsAsked(asked: { date: string; was: PlanMeal[] }[], shown: Record<string, PlanMeal[]>): boolean {
  return asked.every((c) => !!shown[c.date] && sameMeals(shown[c.date], c.was));
}

/**
 * The sheet's code did not load on a tap of "Change the week". Offline: "No connection.". Online,
 * the first time: one line to try again. Online again after that: most likely a new version of
 * the app went out while this page stayed open and its old piece of code is gone, so the page is
 * loaded again ("reload").
 */
export function sheetLoadFailed(online: boolean, failedBefore: boolean): { line: string } | "reload" {
  if (!online) return { line: "No connection." };
  if (failedBefore) return "reload";
  return { line: "Could not open. Try again." };
}
