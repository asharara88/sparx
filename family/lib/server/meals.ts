import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { meOnce } from "@/lib/server/me";
import type { EntryType, HomeSummary, Me, RpcError } from "@/lib/types";
import { can } from "@/lib/types";
import { todayYmd } from "@/lib/time";
import { ageInDays, stageFor, type Stage } from "@/lib/stage";
import { ageDays } from "@/lib/norms";
import { milkTab, readDay } from "@/lib/day";
import { eatsNow } from "@/lib/food-day";
import { foodLog, type FoodLog, type LogMeal } from "@/lib/food/log";
import { guideBand, ideasLevel, readsIdeaRows, seesIdeas, type IdeasLevel } from "@/lib/food/guide";
import { recipesFor, type IdeaFrom, type Recipe } from "@/lib/food/recipes";

/**
 * What every screen under /baby/meals starts from: who is looking, the child, and whether
 * meals have a place for her. Kept once, here, so Meals and the screens behind its doors
 * ("{Name}'s foods", "This week's plan") cannot drift apart on who gets in.
 */
export type MealsGate = {
  supabase: SupabaseClient;
  me: Me;
  summary: HomeSummary;
  tz: string;
  /** The home's date, YYYY-MM-DD. */
  today: string;
  /** When the page was made, ms. */
  now: number;
  /** Her stage; a child with no birth date is taken as 120 days, as everywhere. */
  stage: Stage;
  /** The home's Meal type; undefined only where it is switched off and Milk has no half either (Meals is then drawn with nothing to log). */
  mealType: EntryType | undefined;
  /** Milk has its half of the Feeding tab (the Milk | Meals switch is drawn). */
  milk: boolean;
  canAdd: boolean;
  canEdit: boolean;
  canDelete: boolean;
  /** A parent: an admin of the home. Only a parent changes the plan (subject_meal_plan_save refuses anyone else). */
  parent: boolean;
  /** The food guide's band for her age (lib/food/guide.ts `guideBand`): null before solids, from 12 months, and with no birth date. */
  band: IdeaFrom | null;
  /**
   * This viewer is shown the food guide and the meal ideas. False for everyone
   * unless MEAL_IDEAS is set on the server: "parents" for a home's parents, "all" for everyone
   * who sees the plan (docs/HEALTH_CLAIMS.md). Never for a child outside the guide's bands, nor
   * in a home with the Meal type off.
   */
  ideas: boolean;
  /**
   * A planned meal that came from an idea is read for this viewer (lib/food/plan.ts `readPlan`,
   * `recipeRows`): the switch alone, not her age, so a week planned before her first birthday
   * does not vanish from her parents' plan on it. True wherever `ideas` is.
   */
  ideaRows: boolean;
  /** MEAL_IDEAS as the server holds it: who the ideas are for ("parents" first, then "all"). */
  ideasFor: IdeasLevel;
};

/**
 * The gate, lifted from the Meals page as it stood (30 November). In order:
 *
 * 1. Someone who may not view the child goes Home.
 * 2. A child who does not eat yet (lib/food-day.ts `eatsNow`: under the age to eat with no
 *    meal logged), or a home with the Meal type switched off, goes to Milk: no Meals, no door,
 *    nothing new.
 * 3. Only where Milk has no half either (the child's day says no milk is stored, and the Meal
 *    type is off) Meals is drawn all the same, with nothing to log: the Feeding tab opens
 *    there, and a closed Milk screen would be a dead end. A screen behind one of Meals' doors
 *    (`sub`) has nothing to show in that home and goes to Meals.
 */
export async function mealsGate(opts: { /** A screen behind one of Meals' doors, not Meals itself. */ sub?: boolean } = {}): Promise<MealsGate> {
  const supabase = await createClient();
  const { data: meData } = await meOnce();
  const me = meData as Me;
  if (!can(me, "lana", "view")) redirect("/");
  const tz = me.household.timezone;
  const today = todayYmd(tz);
  const { data: sumData } = await supabase.rpc("home_summary");
  const summary = sumData as HomeSummary | RpcError;
  if (!summary.ok) redirect("/");
  const now = Date.now();
  const stage = stageFor(summary.subject.birth_date, now, tz);
  const mealType = summary.types.find((t) => t.key === "meal");
  // Milk has its half unless the child's day says no milk is stored: the rule the tab bar follows.
  const age = summary.subject.birth_date ? ageDays(summary.subject.birth_date, today) : null;
  const milk = milkTab(readDay(summary.subject.settings, age, summary.subject.birth_date));
  if (milk && (!mealType || !eatsNow(stage, summary))) redirect("/baby/milk");
  if (opts.sub && !mealType) redirect("/baby/meals");
  const parent = me.role.id === "admin";
  // Her age as her stage counts it (stageFor), so the guide's band and the plan's rows turn on the same day.
  const band = guideBand(ageInDays(summary.subject.birth_date, now, tz));
  const ideasFor = ideasLevel(process.env.MEAL_IDEAS);
  const ideas = !!mealType && seesIdeas(ideasFor, parent, band);
  const ideaRows = !!mealType && readsIdeaRows(ideasFor, parent);
  return { supabase, me, summary, tz, today, now, stage, mealType, milk, canAdd: can(me, "lana", "add"), canEdit: can(me, "lana", "edit"), canDelete: can(me, "lana", "delete"), parent, band, ideas, ideaRows, ideasFor };
}

/** The Meal entry's own "Allergen in it" answers for this home; none where the entry is off or was changed to have none. */
export function allergenOptions(g: Pick<MealsGate, "mealType">): string[] {
  return g.mealType?.fields.find((f) => f.key === "allergen")?.options ?? [];
}

/** The ideas for her age that this home's Meal entry can hold (lib/food/recipes.ts `recipesFor`); none for a viewer who is not shown them. */
export function ideasOf(g: Pick<MealsGate, "ideas" | "band" | "mealType">): Recipe[] {
  return g.ideas && g.band ? recipesFor(g.band, allergenOptions(g)) : [];
}

/**
 * The most meals read for her log, newest first. Under 12 months it cannot be reached; a
 * toddler who logs four or five meals a day passes it after about seven months. Past it the
 * counts are of these meals only (`FoodLog.complete` is false), and no reaction is lost: see
 * `readMealLog`. It is also the most rows one read returns on a Supabase project as it is set
 * up by default (the API's "Max rows"): lower that setting and a full log would read as whole.
 */
export const MEAL_LOG_CAP = 1000;

/**
 * Her whole meal log (lib/food/log.ts `foodLog`): one direct select, as /baby/quick/feed reads
 * the last breastfeed. Row security decides who sees it. Only when that comes back full, a
 * second select reads every meal of hers with a reaction, whatever its age (few rows): read
 * from the newest meals alone, an old swelling would drop off the record, and the food would
 * be one tap again.
 *
 * Null where the home has no Meal type or the log could not be read: say nothing from it,
 * and save nothing by one tap.
 */
export async function readMealLog(g: Pick<MealsGate, "supabase" | "summary" | "mealType" | "today" | "tz" | "now">): Promise<FoodLog | null> {
  const { supabase, summary, mealType } = g;
  if (!mealType) return null;
  const meals = () => supabase.from("care_entries").select("id, occurred_at, payload").eq("subject_id", summary.subject.id).eq("type_id", mealType.id).is("deleted_at", null);
  const { data: rows, error } = await meals().order("occurred_at", { ascending: false }).limit(MEAL_LOG_CAP);
  if (error || !rows) return null;
  const complete = rows.length < MEAL_LOG_CAP;
  let reactionRows: LogMeal[] = [];
  if (!complete) {
    // A meal saved with no reaction says "None"; one with no such key is no reaction either, and is left out here as there.
    const { data: reacted, error: failed } = await meals().neq("payload->>reaction", "None");
    if (failed || !reacted) return null;
    reactionRows = reacted as LogMeal[];
  }
  return foodLog(rows as LogMeal[], reactionRows, allergenOptions(g), g.today, g.tz, g.now, { complete });
}
