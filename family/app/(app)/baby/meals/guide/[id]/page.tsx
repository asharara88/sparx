import { redirect } from "next/navigation";
import { ideasOf, mealsGate, readMealLog } from "@/lib/server/meals";
import { PageHeader } from "@/components/PageHeader";
import { PlanIdea, type IdeaDay } from "@/components/PlanIdea";
import { dayLabel } from "@/lib/by-day";
import { foodKey } from "@/lib/food/log";
import { mayAdd, PLAN_DAYS, planRows, planWeek, readPlan } from "@/lib/food/plan";
import { ALLERGEN_FIRST, carrierLogged, held, holdsNew, IDEA_HELD, IDEA_WAITS, mealOfRecipe, SERVE_WARM, STAY, TEXTURE } from "@/lib/food/guide";
import { ageInDays } from "@/lib/stage";

export const dynamic = "force-dynamic";

/**
 * One idea: what is needed and how it is made (Mido, 1 December: "... feature to plan
 * including preparation and recipes"). Reached from the food guide, from the day's sheet on
 * "This week's plan", and from a planned row. The question: how do I make this?
 *
 * Its allergen, if it holds one, is a pill under the title; then what is needed, the steps,
 * and how it is served at her age. An idea whose allergen is not in her log yet says how a
 * first time goes. A parent plans it from here, onto one of the plan's seven days; an idea
 * that is held (lib/food/guide.ts `held`: a reaction or an allergy on record) says so and has
 * no button, and neither has one that would bring a first allergen with a food that is not
 * in her log either (`carrierLogged`).
 *
 * Every line is health text, listed in docs/HEALTH_CLAIMS.md. Only for a viewer who is shown
 * the ideas, and only an idea for her age that this home's Meal entry can hold: anything else
 * goes back to the guide (and from there, where the ideas are off, to Meals).
 * Database calls: three (me, home_summary, her meal log).
 */
export default async function IdeaPage({ params }: { params: Promise<{ id: string }> }) {
  const gate = await mealsGate({ sub: true });
  const { summary, tz, today, now, stage, ideas, band, parent } = gate;
  if (!ideas || !band) redirect("/baby/meals");
  const { id } = await params;
  const recipe = ideasOf(gate).find((r) => r.id === id);
  if (!recipe) redirect("/baby/meals/guide");
  const log = await readMealLog(gate);
  // Without her log nothing is known of what is on record: the idea is read, not planned from here, and nothing is said of a reaction.
  const isHeld = !!log && held(recipe, log, holdsNew(log, summary.subject.profile?.allergies));
  const firstTime = !!recipe.allergen && !!log && log.complete && !log.allergens.some((a) => a.allergen.toLowerCase() === recipe.allergen?.toLowerCase());
  // A first allergen with another food that is not in her log either: that food goes first, on its own.
  const waits = !!log && !isHeld && !carrierLogged(recipe, log);

  // The plan's seven days, for a parent: which already hold this idea, and which are full.
  let days: IdeaDay[] = [];
  if (parent && log && !isHeld && !waits) {
    const plan = readPlan(summary.subject.settings, today, { recipeRows: true });
    const week = planWeek(plan, today, planRows(ageInDays(summary.subject.birth_date, now, tz)), stage.toddler);
    days = week.slice(0, PLAN_DAYS).map((day) => {
      const meals = plan.days[day.date] ?? [];
      const has = meals.some((m) => m.recipe === recipe.id || foodKey(m.food) === foodKey(recipe.title));
      // A day with an empty row takes it; a day whose rows are all filled takes one more only where it may.
      const room = day.rows.some((r) => !r.meal) || mayAdd(day, stage.toddler);
      return { date: day.date, label: dayLabel(day.date, today), meals, state: has ? "planned" : room ? "free" : "full" };
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/baby/meals/guide" title={recipe.title} />
      {recipe.allergen && (
        <p className="px-1">
          <span className="pill pill-warn">{recipe.allergen}</span>
        </p>
      )}
      <section className="flex flex-col gap-2">
        <h2 className="section-title">You need</h2>
        <ul className="card flex flex-col p-0">
          {recipe.needs.map((n) => (
            <li key={n} className="row px-4">
              {n}
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="section-title">How</h2>
        <ol className="card flex list-decimal flex-col gap-2 ps-9">
          {recipe.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </section>
      <p className="px-1">{[recipe.asIs ? null : TEXTURE[band], recipe.cold ? null : SERVE_WARM, STAY].filter(Boolean).join(" ")}</p>
      {!log ? (
        <p className="muted px-1">Could not read the meals. Try again in a moment.</p>
      ) : isHeld ? (
        <p className="notice notice-warn">{IDEA_HELD}</p>
      ) : waits ? (
        <p className="notice">{IDEA_WAITS}</p>
      ) : (
        <>
          {firstTime && <p className="notice">{ALLERGEN_FIRST}</p>}
          {parent && <PlanIdea subjectId={summary.subject.id} meal={mealOfRecipe(recipe)} days={days} />}
        </>
      )}
    </div>
  );
}
