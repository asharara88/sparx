import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { meOnce } from "@/lib/server/me";
import type { CalendarMeal, EntryType, HomeSummary, Me, RpcError } from "@/lib/types";
import { can } from "@/lib/types";
import { addDays, todayYmd } from "@/lib/time";
import { ageInDays, stageFor, type Stage } from "@/lib/stage";
import { ageDays } from "@/lib/norms";
import { milkTab, readDay } from "@/lib/day";
import { eatsNow } from "@/lib/food-day";
import { foodLog, type FoodLog, type LogMeal } from "@/lib/food/log";
import { foodWatchOn, guideBand, ideasLevel, readsIdeaRows, seesIdeas, underOne, watchOn, type IdeasLevel } from "@/lib/food/guide";
import { cardWordsOf, holdWindows, readWatch, watchesOf, widenHolds, WATCH_KEEP_DAYS, type Watch } from "@/lib/food/watch";
import { calendarMeals } from "@/lib/food/plan";
import { recipesFor, type IdeaFrom, type Recipe } from "@/lib/food/recipes";
import { homeSummary } from "@/lib/server/child";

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
  /**
   * The new-food watch runs for this child (lib/food/guide.ts `watchOn`): FOOD_WATCH=1, MEAL_IDEAS
   * set (the home's level, not the viewer's, so carers get it), under 12 months today or 4 days
   * ago, and a Meal type. Meals, Home and the plan ask this one rule.
   */
  watch: boolean;
};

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
  const { data: sumData } = await homeSummary(supabase, me);
  const summary = sumData as HomeSummary | RpcError;
  if (!summary.ok) redirect("/");
  const now = Date.now();
  const view = mealsView(me, summary, today, tz, now);
  const { stage, mealType, milk, meals, plan, parent, band, ideas, ideaRows, ideasFor, watch } = view;
  if (!meals) redirect("/baby/milk");
  // Past the line above Meals opens, so `!plan` is a home with no Meal type: the doors have nothing to show.
  if (opts.sub && !plan) redirect("/baby/meals");
  return { supabase, me, summary, tz, today, now, stage, mealType, milk, canAdd: can(me, "lana", "add"), canEdit: can(me, "lana", "edit"), canDelete: can(me, "lana", "delete"), parent, band, ideas, ideaRows, ideasFor, watch };
}

/** What `mealsGate` decides of a child for a viewer, as values: `meals` and `plan` are where it would redirect (`mealsPlace`). */
export type MealsView = Pick<MealsGate, "stage" | "mealType" | "milk" | "parent" | "band" | "ideas" | "ideaRows" | "ideasFor" | "watch"> & { meals: boolean; plan: boolean };

/**
 * The gate's own reading, with no redirect: Meals' screens and "Change the week"
 * (app/api/meals/plan/ask) ask the same function, so the button and the route cannot drift
 * on who is shown the ideas.
 */
export function mealsView(me: Me, summary: HomeSummary, today: string, tz: string, now: number): MealsView {
  const stage = stageFor(summary.subject.birth_date, now, tz);
  const { mealType, milk, meals, plan } = mealsPlace(summary, stage, today);
  const parent = me.role.id === "admin";
  // Her age as her stage counts it (stageFor), so the guide's band and the plan's rows turn on the same day.
  const band = guideBand(ageInDays(summary.subject.birth_date, now, tz));
  const ideasFor = ideasLevel(process.env.MEAL_IDEAS);
  const ideas = !!mealType && seesIdeas(ideasFor, parent, band);
  const ideaRows = ideaRowsFor(mealType, parent);
  const watch = watchGate(summary, ideasFor, !!mealType, now, tz);
  return { stage, mealType, milk, meals, plan, parent, band, ideas, ideaRows, ideasFor, watch };
}

/** The watch's gate (rule 1) for a child, as `mealsView` and Home read it: under 12 months today or 4 days ago. */
export function watchGate(summary: HomeSummary, level: IdeasLevel, hasMealType: boolean, now: number, tz: string): boolean {
  const birth = summary.subject.birth_date;
  const young = underOne(ageInDays(birth, now, tz)) || underOne(ageInDays(birth, now - 4 * 86_400_000, tz));
  return watchOn(foodWatchOn(process.env.FOOD_WATCH), level, young, hasMealType);
}

/**
 * A planned meal that came from an idea is read for this viewer (`MealsGate.ideaRows`): the
 * switch and who is looking, in a home with the Meal type. One rule for the plan screen and
 * the Calendar (`plannedForCalendar`), so a day cannot show an idea on one and not the other.
 */
export function ideaRowsFor(mealType: EntryType | undefined, parent: boolean): boolean {
  return !!mealType && readsIdeaRows(ideasLevel(process.env.MEAL_IDEAS), parent);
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

/** The first day she is 12 months by `underOne` (366 days after her birth date), or null with no birth date: meals from it start no watch. */
export function firstBirthdayOf(birth: string | null | undefined): string | null {
  return birth ? addDays(birth, 366) : null;
}

/** Her newest meal is recent enough that a watch could still be live (`WATCH_KEEP_DAYS`): Home and Meals read the log only then. */
export function watchMayLive(summary: HomeSummary, now: number): boolean {
  const last = summary.last?.["lana.meal"]?.occurred_at;
  return !!last && now - Date.parse(last) < WATCH_KEEP_DAYS * 86_400_000;
}

/**
 * The watches for this child, or [] (rule 1, rule 2, no Meal type), and the log widened by
 * `widenHolds` (rule 19). No database call: the log is the caller's, the stored part is the row's
 * settings, the card words its profile.
 */
export function watchFor(g: Pick<MealsGate, "summary" | "today" | "tz" | "now" | "mealType" | "watch">, log: FoodLog | null): { watches: Watch[]; log: FoodLog | null } {
  if (!g.watch || !g.mealType || !log) return { watches: [], log };
  const subject = g.summary.subject;
  const stored = readWatch(subject.settings);
  const firstBirthday = firstBirthdayOf(subject.birth_date);
  const watches = watchesOf(log, stored, subject.id, g.today, g.tz, g.now, { cardWords: cardWordsOf(subject.profile?.allergies), firstBirthday });
  // The holds read every window, not only the ones still shown: a sign keeps holding an older food back.
  return { watches, log: widenHolds(log, holdWindows(log, stored, g.tz, { firstBirthday })) };
}
