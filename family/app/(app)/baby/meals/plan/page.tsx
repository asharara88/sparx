import { redirect } from "next/navigation";
import type { EntryRow } from "@/lib/types";
import { mealsGate, readMealLog } from "@/lib/server/meals";
import { PageHeader } from "@/components/PageHeader";
import { MealPlanWeek, type WeekDay } from "@/components/MealPlanWeek";
import { reactionFor, reactionWord, type FoodLog } from "@/lib/food/log";
import { PLAN_FOOD_MAX, plannedNew, planRows, planWeek, prefill, readPlan } from "@/lib/food/plan";
import { ageInDays } from "@/lib/stage";

export const dynamic = "force-dynamic";

/** Her log when it could not be read: nothing is known, so nothing is "New" and nothing is one tap. */
const UNREAD: FoodLog = { foods: [], allergens: [], reactions: [], meals: 0, complete: false };

/** The most foods the day's sheet offers as chips. */
const SHEET_CHIPS = 8;

/**
 * "This week's plan" (DESIGN.md, "Feeding"; Mido, 1 December: "... and feature to plan
 * including preparation and recipes"). The second door under Meals. The question: what does
 * she eat this week?
 *
 * Seven days, today first, set by a parent, by hand: a food she has logged, or one typed. The
 * plan is on the child's row (settings.meal_plan, read by lib/food/plan.ts `readPlan`) and
 * arrives with home_summary; it is changed only through subject_meal_plan_save, which takes a
 * parent. Rows a day follow her age (lib/food/plan.ts `planRows`): one to start, two from 7
 * months, three from 10, and from 12 months Breakfast, Lunch and Dinner. "logged" is read from
 * today's meals, which home_summary also sends. In this pull request a row that holds a recipe
 * is never read (`recipeRows`).
 *
 * Her meal log is read here and stays here: the page works out, for each planned meal, whether
 * it is new to her log, whether a reaction is on record for it, and what the round ＋ on
 * today's row may write (lib/food/plan.ts `prefill`: one tap only for a food already logged
 * under this name with nothing on record), and hands the rows those answers.
 *
 * Who gets in is lib/server/meals.ts `mealsGate`, as for Meals. A parent sets the plan; a carer
 * reads it and may log from it; someone who may only view has no button.
 * Database calls: three (me, home_summary, her meal log); a fourth, her reactions, only for a
 * child whose log came back full.
 */
export default async function MealPlanPage() {
  const gate = await mealsGate({ sub: true });
  const { summary, tz, today, now, stage, mealType, canAdd, parent } = gate;
  if (!mealType) redirect("/baby/meals");
  const log = (await readMealLog(gate)) ?? UNREAD;
  const plan = readPlan(summary.subject.settings, today, { recipeRows: false });
  // Her age as her stage counts it (stageFor), so the rows and the meal words turn on the same day; no birth date is null: one row.
  const perDay = planRows(ageInDays(summary.subject.birth_date, now, tz));
  const days: WeekDay[] = planWeek(plan, today, perDay, stage.toddler).map((day, d) => ({
    date: day.date,
    rows: day.rows.map((row) => {
      if (!row.meal) return { ...row, fact: null };
      // "On record" means ever: also after the food was logged again with no reaction.
      const onRecord = reactionFor(log, row.meal.food);
      return { ...row, fact: { isNew: plannedNew(row.meal, log), onRecord: onRecord ? reactionWord(onRecord.reaction) : null, fill: d === 0 && canAdd ? prefill(row.meal, log, null, false) : null } };
    }),
  }));
  // Today's meals, newest first, as home_summary holds them: no call of their own.
  const todayMeals = ((summary.today_entries ?? []) as EntryRow[]).filter((e) => e.type_id === mealType.id);
  // A parent's chips: foods she has logged, newest first. Never one with a reaction on record, nor one
  // longer than the plan takes (a meal's food may be logged at any length): a tap on a chip saves and closes.
  const chips = parent ? log.foods.filter((f) => !f.reacted && [...f.food].length <= PLAN_FOOD_MAX).slice(0, SHEET_CHIPS).map((f) => f.food) : [];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/baby/meals" title="This week's plan" />
      <MealPlanWeek days={days} today={today} perDay={perDay} toddler={stage.toddler} chips={chips} parent={parent} canAdd={canAdd} subject={summary.subject} types={summary.types} ongoing={summary.ongoing} recent={todayMeals} timezone={tz} clockIso={new Date(now).toISOString()} />
    </div>
  );
}
