import { redirect } from "next/navigation";
import type { EntryRow } from "@/lib/types";
import { can } from "@/lib/types";
import { allergenOptions, ideasOf, mealsGate, readMealLog, watchFor } from "@/lib/server/meals";
import { nextNewFood } from "@/lib/food/watch";
import { dateWords } from "@/lib/time";
import { modelConfigured } from "@/lib/server/anthropic";
import { PageHeader } from "@/components/PageHeader";
import { Doors } from "@/components/MealDoors";
import { MealPlanWeek, type PlanIdeas, type WeekDay } from "@/components/MealPlanWeek";
import { foodKey, reactionFor, reactionWord, type FoodLog } from "@/lib/food/log";
import { PLAN_FOOD_MAX, planDoneDay, plannedNew, planRows, planWeek, prefill, readPlan } from "@/lib/food/plan";
import { allergenIn, carrierLogged, buyList, fillWeek, gapDays, GUIDE, GUIDE_READER, held, heldBack, holdsNew, newFoodNotOn, noChip, reactionOn, ruledOut, twoNewDays, underOne, WATCH_ONE_AT_A_TIME, WATCH_REACTION_LOGGED, WATCH_TWO_FOODS } from "@/lib/food/guide";
import { askChips, askState } from "@/lib/food/ask";
import type { PlanAsk } from "@/lib/food/ask-types";
import { recipeById } from "@/lib/food/recipes";
import { ageInDays } from "@/lib/stage";

export const dynamic = "force-dynamic";

/** Her log when it could not be read: nothing is known, so nothing is "New" and nothing is one tap. */
const UNREAD: FoodLog = { foods: [], allergens: [], reactions: [], meals: 0, complete: false };

/** The most foods the day's sheet offers as chips. */
const SHEET_CHIPS = 8;
/** The most ideas it offers beside them: the next ones with no allergen, and the next allergens. */
const IDEA_CHIPS = { plain: 4, allergen: 2 };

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
 * today's meals, which home_summary also sends.
 *
 * Where the ideas are on for this viewer (lib/server/meals.ts `ideas`; off unless MEAL_IDEAS is
 * set, parents first: docs/HEALTH_CLAIMS.md) a meal planned from an idea is read, its row leads
 * to how it is made, and under the week two doors open: the food guide and what to buy. A
 * parent also gets a few ideas in the day's sheet and "Fill the week" (lib/food/guide.ts
 * `fillWeek`: meals for the empty rows, looked at before they are saved), and, where the helper
 * is set up, "Change the week" (lib/food/ask.ts: the helper re-arranges the week from her own
 * foods and the ideas, inside Fill's limits, looked at before it is saved). For anyone else a
 * row that holds an idea is never read (`recipeRows`): it reads "Nothing planned".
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
  const { summary, tz, today, now, stage, mealType, canAdd, parent, ideas, ideaRows, band } = gate;
  if (!mealType) redirect("/baby/meals");
  const fetched = await readMealLog(gate);
  // The new-food watch (lib/server/meals.ts `watchFor`): the log widened by its holds (rule 19), and the next new food's day for the plan's parts.
  const { watches, log: read } = watchFor(gate, fetched);
  const log = read ?? UNREAD;
  const watchParts = gate.watch && band !== null && !!read;
  const next = watchParts ? nextNewFood(watches, today, tz) : null;
  const newFrom = next?.day;
  const plan = readPlan(summary.subject.settings, today, { recipeRows: ideaRows });
  // The ideas for her age, and whether new allergens wait (a reaction on record, or an allergy on her card).
  const offered = ideasOf(gate);
  const hold = holdsNew(log, summary.subject.profile?.allergies);
  // Her age as her stage counts it (stageFor), so the rows and the meal words turn on the same day; no birth date is null: one row.
  const age = ageInDays(summary.subject.birth_date, now, tz);
  const perDay = planRows(age);
  const week = planWeek(plan, today, perDay, stage.toddler);
  // While the switch is on for anyone, the ideas' rules hold for every planned meal and for her own foods too (lib/food/guide.ts `heldBack`, `noChip`).
  const strict = gate.ideasFor !== "off";
  // The "Not yet" list is read under 12 months: also before 24 weeks and with no birth date, where the guide has no band (`underOne`).
  const baby = underOne(age);
  const days: WeekDay[] = week.map((day, d) => ({
    date: day.date,
    rows: day.rows.map((row) => {
      if (!row.meal) return { ...row, fact: null };
      // "On record" means ever: also after the food was logged again with no reaction. While the switch is on, also for a
      // meal planned before a reaction that now rules it out (`reactionOn`): its row says so where "New" would stand.
      const onRecord = strict ? reactionOn(row.meal, log) : reactionFor(log, row.meal.food);
      // The idea the meal came from, for a viewer who reads such rows; an id that is none of ours is a food like any other.
      const recipe = ideaRows ? recipeById(row.meal.recipe) : null;
      // No one tap for a held idea, nor, while the switch is on for anyone, for any meal a reaction on record points at, one with an allergen while a reaction cannot be placed, or one the guide's "Not yet" list rules out (lib/food/guide.ts `heldBack`).
      const holdRow = (!!recipe && held(recipe, log, hold)) || (strict && heldBack(row.meal, log, baby));
      // The row leads to how it is made only while the ideas are shown: from her first birthday it is a plain food.
      return { ...row, fact: { isNew: plannedNew(row.meal, log, gate.watch), onRecord: onRecord ? reactionWord(onRecord.reaction) : null, fill: d === 0 && canAdd ? prefill(row.meal, log, recipe, holdRow, gate.watch) : null, recipe: ideas ? (recipe?.id ?? null) : null } };
    }),
  }));
  // Today's meals, newest first, as home_summary holds them: no call of their own.
  const todayMeals = ((summary.today_entries ?? []) as EntryRow[]).filter((e) => e.type_id === mealType.id);
  // A parent's ideas, only where her log was read: what is held and what is new cannot be known without it.
  let planIdeas: PlanIdeas | null = null;
  if (parent && ideas && read) {
    const known = new Set(log.foods.map((f) => f.key));
    // Not held, not in her log, and never a first allergen with another food that is new too.
    const fresh = offered.filter((r) => !held(r, log, hold) && !known.has(foodKey(r.title)) && carrierLogged(r, log));
    const chips = [...fresh.filter((r) => !r.allergen).slice(0, IDEA_CHIPS.plain), ...fresh.filter((r) => r.allergen).slice(0, IDEA_CHIPS.allergen)];
    // Meals logged today that no planned row counts: that many of today's empty rows are behind her.
    const counted = planDoneDay(week[0]?.rows.map((r) => r.meal) ?? [], todayMeals).filter(Boolean).length;
    // A first taste of an allergen is offered only on the days the three-day gap allows (`gapDays`).
    // With the watch on, an idea with a new part waits for the next new food's day too (`newFoodNotOn`), merged with the allergen gap.
    const notOnOf = (r: (typeof chips)[number]) => {
      const gap = r.allergen && !allergenIn(log, r.allergen) ? gapDays(r, log, plan, today, tz) : null;
      const watchDays = newFrom ? newFoodNotOn(r, log, plan, today, newFrom, tz) : [];
      if (!gap && watchDays.length === 0) return {};
      return { notOn: [...new Set([...(gap ?? []), ...watchDays])].sort() };
    };
    // "Saturday" inside the week on screen, else "13 December" (P34's line under the week).
    const dayWords = (d: string) => dateWords(new Date(d + "T12:00:00Z"), d <= week[week.length - 1].date ? { weekday: "long", timeZone: "UTC" } : { day: "numeric", month: "long", timeZone: "UTC" });
    const footLine = next?.afterReaction ? WATCH_REACTION_LOGGED : newFrom && newFrom > today ? `Next new food: ${dayWords(newFrom)}. ${WATCH_ONE_AT_A_TIME}` : null;
    planIdeas = {
      chips: chips.map((r) => ({ id: r.id, title: r.title, allergen: r.allergen, ...notOnOf(r) })),
      fill: fillWeek(week, offered, log, { hold, tz, eatenToday: Math.max(0, todayMeals.length - counted), ...(newFrom ? { newFrom } : {}) }),
      newFood: footLine ? { line: footLine } : null,
      twoNewDays: newFrom ? { dates: twoNewDays(plan, log, today, newFrom), text: WATCH_TWO_FOODS } : null,
    };
  }
  // "Change the week" (lib/food/ask.ts): a parent's, where the ideas are on, her log was read, the helper is theirs and set up,
  // and the helper may change some day of this week. Worked out from what the page already read: no call of its own.
  let ask: PlanAsk | null = null;
  if (parent && ideas && read && !gate.me.preview && can(gate.me, "assistant", "view") && modelConfigured()) {
    const input = { today, tz, ageDays: age, log, plan, ideas: offered, allergens: allergenOptions(gate), cardAllergies: summary.subject.profile?.allergies, newFrom: newFrom ?? null };
    const state = askState(input);
    if (!state.off) ask = { child: summary.subject.id, name: summary.subject.name, reader: GUIDE_READER, chips: askChips(state, input) };
  }
  // A meal a reaction on record rules out is not shopped for.
  const toBuy = ideas ? buyList(plan, today, (m) => ruledOut(m, log)).length : 0;
  // A parent's chips: foods she has logged, newest first. Never one with a reaction on record, nor one
  // longer than the plan takes (a meal's food may be logged at any length): a tap on a chip saves and closes.
  // While the switch is on for anyone, nor one whose Log it is not one tap (`heldBack`), nor, under 12 months, one whose name may hold
  // an allergen that is not in her log, a first taste the three days could not hold (`noChip`): the ideas' rules, for her own foods too.
  const chips = parent ? log.foods.filter((f) => !f.reacted && [...f.food].length <= PLAN_FOOD_MAX && !(strict && noChip(f.food, log, baby))).slice(0, SHEET_CHIPS).map((f) => f.food) : [];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/baby/meals" title="This week's plan" />
      {/* Keyed by the child: a refresh that brings another child (the switch made in another tab) starts the plan afresh, so no Undo, change or open sheet of the first child's is kept and saved into the second's. */}
      <MealPlanWeek key={summary.subject.id} days={days} today={today} perDay={perDay} toddler={stage.toddler} chips={chips} ideas={planIdeas} ask={ask} ideaRows={ideaRows} parent={parent} canAdd={canAdd} subject={summary.subject} types={summary.types} ongoing={summary.ongoing} recent={todayMeals} timezone={tz} clockIso={new Date(now).toISOString()} />
      {ideas && band && (
        <Doors
          label="More on the plan"
          doors={[
            { href: "/baby/meals/guide", icon: "clipboard", label: "Food guide", hint: GUIDE[band].age },
            { href: "/baby/meals/plan/buy", icon: "cart", label: "To buy this week", hint: toBuy > 0 ? (toBuy === 1 ? "1 thing" : `${toBuy} things`) : null },
          ]}
        />
      )}
      {/* Parents first: said where it would otherwise surprise, on the screen a carer reads too. Also after her first birthday, while a row from an idea is still in the week. */}
      {parent && gate.ideasFor === "parents" && (ideas || Object.values(plan.days).some((meals) => meals.some((m) => m.recipe))) && <p className="muted px-1 text-sm">Only parents see a meal planned from an idea, for now.</p>}
    </div>
  );
}
