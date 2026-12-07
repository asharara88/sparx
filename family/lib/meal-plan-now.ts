import { readPlan, type MealPlan } from "@/lib/food/plan";
import { supabaseBrowser } from "@/lib/supabase/client";

/** One reading of the plan: as a page reads it, and the row's settings it was read from, untouched. */
export type PlanReading = { plan: MealPlan; settings: unknown };

/** The longest a save waits for the plan to be read, ms. Slower, it says it could not save and saves nothing. */
export const PLAN_READ_MS = 10_000;

/**
 * The child's meal plan as the database holds it now, read from the phone just before a save
 * (the child's row, one light select: row security lets anyone who may see the child read it).
 * A save replaces whole days, so it is checked against this reading, never against the days a
 * page opened with: `plan`, read as a page reads it. `settings` is the row's settings as they
 * came, untouched: the save sends back the days it read from them (lib/food/plan.ts `readOf`),
 * and the database refuses it if one of them changed in the moment since (migration 7095). Null
 * when the row could not be read, did not answer within PLAN_READ_MS, or is not this child's.
 * The timer answers by itself: the client may wait on its sign-in before the request even
 * leaves. For phones only: it calls the browser's client.
 */
export async function planNow(subjectId: string, today: string, recipeRows: boolean, ms = PLAN_READ_MS): Promise<PlanReading | null> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => {
    timer = setTimeout(() => {
      stop.abort();
      done(null);
    }, ms);
  });
  const reading = (async () => {
    try {
      const { data, error } = await supabaseBrowser().from("care_subjects").select("id, settings").eq("id", subjectId).limit(1).abortSignal(stop.signal);
      const row = (data as { id: string; settings: unknown }[] | null)?.[0];
      if (error || !row || row.id !== subjectId) return null;
      return { plan: readPlan(row.settings, today, { recipeRows }), settings: row.settings };
    } catch {
      return null;
    }
  })();
  const out = await Promise.race([reading, late]);
  clearTimeout(timer);
  return out;
}
