import type { ReactNode } from "react";
import { foodDay, sameReaction, type MealRow } from "@/lib/food-day";
import { reactionLine } from "@/lib/food/log";
import type { Stage } from "@/lib/stage";
import { foodHeadline } from "@/lib/logged";
import { ymdInZone } from "@/lib/time";

/**
 * Food today, on the dashboard once the child eats (lib/stage): one number (meals
 * today, against what is usual at this age; from 12 months the count alone), then the
 * week's new foods and the allergens logged this week, and the last reaction if there was one
 * ("Rash after egg, Monday"; lib/food/log.ts `reactionLine`). Home draws the `short` form
 * (6 December): the count and the reaction; the rest is on Meals, one tap away.
 * Server-rendered. On the Meals screen (`section`) it is today's card: no title of its own,
 * since the pager over it says "Today". A day before today has no card there: these lists are
 * the week's as it stands now, not that day's.
 */
export function FoodDay({ meals, dayStartMs, dayEndMs, stage, timezone, section = false, short = false, watch, noReaction = null, now }: {
  meals: MealRow[]; dayStartMs: number; dayEndMs: number; stage: Stage; timezone: string; section?: boolean;
  /** Home's short form (Home A, 6 December): the count and the reaction. What is usual and the week's foods are on Meals. */ short?: boolean;
  /** Meals: the new-food watch's one row (components/WatchRow.tsx), drawn where "New this week" is, in its place. */ watch?: ReactNode;
  /** Home, while its Now line says the watch's reaction: when it was seen. The card leaves its reaction line out only when it is that same reaction (DESIGN rule 6, one place per fact); a newer one stays. */ noReaction?: string | null;
  /** When the page was made, ms: bounds a reaction's seen time. */ now?: number;
}) {
  const f = foodDay(meals, dayStartMs, dayEndMs, now);
  const { count, usual } = foodHeadline(stage, f.today);
  return (
    <section className="card tint-food flex flex-col gap-2" aria-labelledby={section ? undefined : "food-day-h"} aria-label={section ? "Food today" : undefined}>
      {!section && <h2 id="food-day-h" className="section-title">Food today</h2>}
      <p className="card-head">
        {count}
        {usual && !short && <span className="muted text-base font-normal"> · {usual}</span>}
      </p>
      {watch}
      {!short && !watch && f.newThisWeek.length > 0 && <p className="text-sm">New this week: {f.newThisWeek.join(", ")}</p>}
      {/* Seven days are all this card reads, so it says so. */}
      {!short && f.allergens.length > 0 && <p className="text-sm">Allergens this week: {f.allergens.join(", ")}</p>}
      {/* The card is only drawn for today, so the day it starts on is the home's today. */}
      {f.reaction && !sameReaction(f.reaction, noReaction) && <p className="text-sm font-semibold">{reactionLine(f.reaction, ymdInZone(new Date(dayStartMs), timezone), timezone)}</p>}
    </section>
  );
}
