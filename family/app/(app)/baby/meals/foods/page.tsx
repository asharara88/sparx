import Link from "next/link";
import { MEAL_LOG_CAP, mealsGate, readMealLog, watchFor } from "@/lib/server/meals";
import { cardWordsOf, isWatched, readWatch } from "@/lib/food/watch";
import { PageHeader } from "@/components/PageHeader";
import { FoodsList, type FoodsRow } from "@/components/FoodsList";
import { cap, possessive } from "@/lib/names";
import { addDays, fmtDate, ymdInZone } from "@/lib/time";
import { reactionAfter, reactionWord } from "@/lib/food/log";

export const dynamic = "force-dynamic";

/**
 * "{Name}'s foods" (DESIGN.md, "Feeding"; Mido, 1 December: "refine and polish the meal
 * section for a personalized nutrition guide ..."). The first door under Meals. The question:
 * what has she had, and how did it go?
 *
 * This is the half of the guide that is facts: it reads her meal log (lib/food/log.ts) and
 * says what the family logged. Reactions, if there are any, each opening its meal, with the
 * way to the Emergency card under them. Allergens that were logged, with how often and the
 * reaction if one followed. Foods, newest first. One last grey line says what a log cannot
 * know: a food typed another way counts as another, and past the newest 1,000 meals the counts
 * are of those meals. It holds no sentence on what to do about a food.
 *
 * Who gets in is lib/server/meals.ts `mealsGate`, as for Meals: a child who does not eat yet,
 * or a home with the Meal type off, never lands here. Everyone who may see the child reads the
 * same screen. One thing is changed here, by a parent only: a food typed another way is said to be
 * the same as another ("Same as…" in its opened row, migration 7130 `meal_food_merge`); a single
 * meal is still fixed from its own row.
 * Database calls: three (me, home_summary, her meal log); a fourth, her reactions, only for a
 * child whose log came back full.
 */
export default async function FoodsPage() {
  const gate = await mealsGate({ sub: true });
  const { summary, tz, today } = gate;
  // Widened by the new-food watch's holds (rule 19), as on Meals and the plan: a food a sign holds back is not offered.
  const log = watchFor(gate, await readMealLog(gate)).log;

  // A day the way people say it: "today", "yesterday", then "Sat 28 Nov" (with its year once it is another).
  const day = (iso: string) => {
    const ymd = ymdInZone(new Date(iso), tz);
    if (ymd === today) return "today";
    if (ymd === addDays(today, -1)) return "yesterday";
    return fmtDate(iso, tz, ymd.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" });
  };
  const reactions = (log?.reactions ?? []).map((r) => ({ id: r.entryId, words: reactionAfter(r), when: cap(day(r.at)) }));
  // The pill is the newest reaction that followed a meal with this allergen.
  const allergens: FoodsRow[] = (log?.allergens ?? []).map((a) => {
    const followed = a.reacted ? log?.reactions.find((r) => r.allergen?.toLowerCase() === a.allergen.toLowerCase()) : undefined;
    return { key: a.allergen, name: a.allergen, times: a.times, pill: followed ? reactionWord(followed.reaction) : null, last: day(a.lastAt) };
  });
  // The pill is how the newest meal of it went: "refused" (migration 7145), else "a taste" when that was the amount.
  // Opened, the row says how often she refused it and her tummy after it ("tummy: gas twice"): facts, never a hold.
  // "watched 3 days" (the new-food watch, rule 33): last in that order, only while the watch is on.
  const stored = readWatch(summary.subject.settings);
  const cardWords = cardWordsOf(summary.subject.profile?.allergies);
  const often = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
  const foods: FoodsRow[] = (log?.foods ?? []).map((f) => ({
    key: f.key, name: f.food, times: f.times, last: day(f.lastAt),
    pill: f.lastRefused ? "refused" : f.lastAmount?.toLowerCase() === "a taste" ? "a taste" : gate.watch && !!log && isWatched(f.food, stored, log, cardWords, tz) ? "watched 3 days" : null,
    refused: f.refused, tummy: f.tummy.map((t) => `tummy: ${t.word.toLowerCase()} ${often(t.times)}`),
  }));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/baby/meals" title={`${possessive(summary.subject.name)} foods`} />
      {!log ? (
        // Not "No meals logged yet.": nothing is known of her log, so nothing is said of it.
        <p className="card muted">Could not read the meals. Try again in a moment.</p>
      ) : log.meals === 0 && reactions.length === 0 ? (
        <>
          <p className="muted px-1">No meals logged yet.</p>
          {gate.canAdd && (
            <Link prefetch={false} href="/baby/meals" className="btn">
              Log a meal
            </Link>
          )}
        </>
      ) : (
        <>
          <FoodsList reactions={reactions} allergens={allergens} foods={foods} merge={gate.parent && gate.canEdit ? summary.subject.id : null} />
          <p className="muted px-1 text-sm">{log.complete ? "From what was logged." : `From the last ${MEAL_LOG_CAP.toLocaleString("en-GB")} meals.`}{gate.parent && gate.canEdit ? " A food typed another way counts as another: open it to say which food it is." : " A food typed another way counts as another."}</p>
        </>
      )}
    </div>
  );
}
