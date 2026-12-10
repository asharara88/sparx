import { redirect } from "next/navigation";
import { ideasOf, mealsGate, readMealLog, watchFor } from "@/lib/server/meals";
import { nextNewFood } from "@/lib/food/watch";
import { PageHeader } from "@/components/PageHeader";
import { PlanIdea } from "@/components/PlanIdea";
import { ideaDays, planRows, readPlan, type IdeaDay } from "@/lib/food/plan";
import { ALLERGEN_FIRST, allergenIn, carrierLogged, gapDays, GUIDE_READER, held, holdsNew, IDEA_GAP, IDEA_HELD, IDEA_WAITS, mealOfRecipe, newFoodNotOn, WATCH_ONE_AT_A_TIME, SERVE_WARM, STAY, TEXTURE } from "@/lib/food/guide";
import { ageInDays } from "@/lib/stage";

export const dynamic = "force-dynamic";

/**
 * One idea: what is needed and how it is made (Mido, 1 December: "... feature to plan
 * including preparation and recipes"). Reached from the food guide, from the day's sheet on
 * "This week's plan", and from a planned row. The question: how do I make this?
 *
 * Its allergen, if it holds one, is a pill under the title; then what is needed, the steps,
 * and how it is served at her age, with the line that no paediatrician has read it yet. An
 * idea whose allergen is not in her log yet says how a first time goes. A parent plans it from
 * here, onto one of the plan's seven days (a first taste only onto a day three days from any
 * other first taste, logged or planned: lib/food/guide.ts `gapDays`); an idea
 * that is held (lib/food/guide.ts `held`: a reaction or an allergy on record) says so and has
 * no button, and neither has one that would bring a first allergen with a food that is not
 * in her log either (`carrierLogged`).
 *
 * Every line is health text, listed in docs/HEALTH_CLAIMS.md. Only for a viewer who is shown
 * the ideas, and only an idea for her age that this home's Meal entry can hold: anything else
 * goes back to the guide (and from there, where the ideas are off, to Meals).
 * Database calls: three (me, home_summary, her meal log). A tap on a day in "Plan it" makes
 * up to two more from the phone: a select of her row, to read the plan as it is now, and the
 * save where that day still takes the idea (components/PlanIdea.tsx).
 */
export default async function IdeaPage({ params }: { params: Promise<{ id: string }> }) {
  const gate = await mealsGate({ sub: true });
  const { summary, tz, today, now, stage, ideas, band, parent } = gate;
  if (!ideas || !band) redirect("/baby/meals");
  const { id } = await params;
  const recipe = ideasOf(gate).find((r) => r.id === id);
  if (!recipe) redirect("/baby/meals/guide");
  // With the new-food watch on, its holds widen the log (rule 19) and an idea with a new part waits for the next new food's day.
  const { watches, log } = watchFor(gate, await readMealLog(gate));
  // Without her log nothing is known of what is on record: the idea is read, not planned from here, and nothing is said of a reaction.
  const isHeld = !!log && held(recipe, log, holdsNew(log, summary.subject.profile?.allergies));
  const firstTime = !!recipe.allergen && !!log && log.complete && !allergenIn(log, recipe.allergen);
  // A first allergen with another food that is not in her log either: that food goes first, on its own.
  const waits = !!log && !isHeld && !carrierLogged(recipe, log);

  // The plan's seven days, for a parent: which already hold this idea, and which are full.
  const idea = mealOfRecipe(recipe);
  const perDay = planRows(ageInDays(summary.subject.birth_date, now, tz));
  const plan = readPlan(summary.subject.settings, today, { recipeRows: true });
  const days: IdeaDay[] = parent && log && !isHeld && !waits ? ideaDays(plan, today, perDay, stage.toddler, idea) : [];
  // A first taste of an allergen: the days too close to another one are listed and cannot be tapped.
  const gap = log && recipe.allergen && !allergenIn(log, recipe.allergen) ? { wait: gapDays(recipe, log, plan, today, tz), why: IDEA_GAP } : undefined;
  const watchWait = gate.watch && gate.band !== null && log ? newFoodNotOn(recipe, log, plan, today, nextNewFood(watches, today, tz).day, tz) : [];
  const first = watchWait.length > 0 ? { wait: [...new Set([...(gap?.wait ?? []), ...watchWait])].sort(), why: gap ? gap.why : WATCH_ONE_AT_A_TIME } : gap;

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
      {/* One block: how it is served, and under it that no paediatrician has read the idea yet. */}
      <p className="px-1">
        {[recipe.asIs ? null : TEXTURE[band], recipe.cold ? null : SERVE_WARM, STAY].filter(Boolean).join(" ")}
        <span className="muted block text-sm">{GUIDE_READER}</span>
      </p>
      {!log ? (
        <p className="muted px-1">Could not read the meals. Try again in a moment.</p>
      ) : isHeld ? (
        <p className="notice notice-warn">{IDEA_HELD}</p>
      ) : waits ? (
        <p className="notice">{IDEA_WAITS}</p>
      ) : (
        <>
          {firstTime && <p className="notice">{ALLERGEN_FIRST}</p>}
          {parent && <PlanIdea subjectId={summary.subject.id} meal={idea} today={today} days={days} perDay={perDay} toddler={stage.toddler} first={first} />}
        </>
      )}
    </div>
  );
}
