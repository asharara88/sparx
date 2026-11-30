import { foodDay, type MealRow } from "@/lib/food-day";
import type { Stage } from "@/lib/stage";
import { foodHeadline } from "@/lib/logged";
import { fmtDate } from "@/lib/time";

/**
 * Food today, on the dashboard once the child eats (lib/stage): one number (meals
 * today, against what is usual at this age; from 12 months the count alone), then the
 * week's new foods and the allergens she has had, and the last reaction if there was one.
 * Server-rendered. On the Meals screen (`section`) it is today's card: no title of its own,
 * since the pager over it says "Today". A day before today has no card there: these lists are
 * the week's as it stands now, not that day's.
 */
export function FoodDay({ meals, dayStartMs, dayEndMs, stage, timezone, section = false }: { meals: MealRow[]; dayStartMs: number; dayEndMs: number; stage: Stage; timezone: string; section?: boolean }) {
  const f = foodDay(meals, dayStartMs, dayEndMs);
  const { count, usual } = foodHeadline(stage, f.today);
  return (
    <section className="card tint-food flex flex-col gap-2" aria-labelledby={section ? undefined : "food-day-h"} aria-label={section ? "Food today" : undefined}>
      {!section && <h2 id="food-day-h" className="section-title">Food today</h2>}
      <p className="card-head">
        {count}
        {usual && <span className="muted text-base font-normal"> · {usual}</span>}
      </p>
      {f.newThisWeek.length > 0 && <p className="text-sm">New this week: {f.newThisWeek.join(", ")}</p>}
      {f.allergens.length > 0 && <p className="text-sm">Allergens tried: {f.allergens.join(", ")}</p>}
      {f.reaction && (
        <p className="text-sm font-semibold">
          A {f.reaction.reaction} after {f.reaction.food}, {fmtDate(f.reaction.at, timezone, { weekday: "long" })}
        </p>
      )}
    </section>
  );
}
