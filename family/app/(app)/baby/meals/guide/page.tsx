import Link from "next/link";
import { redirect } from "next/navigation";
import { allergenOptions, ideasOf, mealsGate, readMealLog, watchFor } from "@/lib/server/meals";
import { PageHeader } from "@/components/PageHeader";
import { Fold } from "@/components/Fold";
import { Icon } from "@/components/Icon";
import { foodKey } from "@/lib/food/log";
import { ALLERGEN_ASK, ALLERGEN_HELD, ALLERGEN_HOW, ALLERGEN_LINES, ALLERGEN_UNPLACED, allergenStatus, GUIDE, GUIDE_ALWAYS, GUIDE_SOURCE, held, holdsNew, NOT_YET, unplaced } from "@/lib/food/guide";

export const dynamic = "force-dynamic";

/** The ideas that show before the fold. */
const IDEA_ROWS = 5;

/** "egg, milk and wheat", in lower case as a sentence holds them. */
const listWords = (words: string[]) => {
  const w = words.map((x) => x.toLowerCase());
  return w.length <= 1 ? (w[0] ?? "") : `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]}`;
};

/**
 * "Food guide" (Mido, 1 December: "... a personalized nutrition guide ..."). A door under
 * "This week's plan". The question: what does she eat at this age?
 *
 * By her age: how many meals a day and what texture (lib/food/guide.ts `GUIDE`). By her log:
 * which allergens have a reaction on record, which are in with none, which were logged too
 * lately to say, which are not logged yet, and how a new one goes in; while a reaction is on record, or her card names an allergy,
 * the line says to ask the doctor instead, and while a reaction cannot be placed (`unplaced`) it says that nothing with an
 * allergen is offered. Then the ideas for her age, each opening how it is
 * made (an idea that is held is not listed), and a closed list of what waits.
 *
 * Every sentence here is health text, listed in docs/HEALTH_CLAIMS.md. The screen exists only
 * for a viewer who is shown the ideas (lib/server/meals.ts `ideas`: off unless MEAL_IDEAS is
 * set on the server, parents first); anyone else goes back to Meals.
 * Database calls: three (me, home_summary, her meal log); a fourth, her reactions, only for a
 * child whose log came back full.
 */
export default async function FoodGuidePage() {
  const gate = await mealsGate({ sub: true });
  const { summary, ideas, band } = gate;
  if (!ideas || !band) redirect("/baby/meals");
  // Widened by the new-food watch's holds (rule 19), as on Meals and the plan: a food a sign holds back is not offered.
  const log = watchFor(gate, await readMealLog(gate)).log;
  const guide = GUIDE[band];
  const status = log ? allergenStatus(log, allergenOptions(gate)) : null;
  const hold = log ? holdsNew(log, summary.subject.profile?.allergies) : true;
  const known = new Set((log?.foods ?? []).map((f) => f.key));
  // Without her log nothing is known of what is held: no idea is listed.
  const offered = log ? ideasOf(gate).filter((r) => !held(r, log, hold)) : [];

  const row = (r: (typeof offered)[number]) => (
    <Link prefetch={false} key={r.id} href={`/baby/meals/guide/${r.id}`} className="row row-link px-4">
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{r.title}</span>
        {/* One pill at most: the allergen it holds, else that it is in her log already. */}
        {r.allergen ? <span className="pill pill-warn shrink-0">{r.allergen}</span> : known.has(foodKey(r.title)) ? <span className="pill shrink-0">logged</span> : null}
      </span>
      <Icon name="forward" size={18} className="muted shrink-0" />
    </Link>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/baby/meals/plan" title="Food guide" />
      <section className="card flex flex-col gap-2">
        <h2 className="section-title px-0">{guide.age}</h2>
        {[...guide.lines, ...GUIDE_ALWAYS].map((line) => (
          <p key={line}>{line}</p>
        ))}
      </section>
      <section className="card flex flex-col gap-2">
        <h2 className="section-title px-0">Allergens</h2>
        {!status ? (
          <p className="muted">Could not read the meals. Try again in a moment.</p>
        ) : (
          <>
            {(["reacted", "kept", "fresh", "notYet"] as const).map((k) => status[k].length > 0 && (
              <p key={k}>
                {ALLERGEN_LINES[k]} {listWords(status[k])}.
              </p>
            ))}
            {hold ? (
              // Amber words, not a notice: a notice inside a card is a card inside a card.
              <p className="text-sm font-semibold text-[var(--warn)]">{log && unplaced(log) ? ALLERGEN_UNPLACED : ALLERGEN_HELD}</p>
            ) : (
              <p className="muted text-sm">
                {ALLERGEN_HOW} {ALLERGEN_ASK}
              </p>
            )}
          </>
        )}
      </section>
      {offered.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="section-title">Ideas</h2>
          <nav aria-label="Ideas" className="card flex flex-col overflow-hidden p-0">
            {offered.slice(0, IDEA_ROWS).map(row)}
            {offered.length > IDEA_ROWS && (
              <details className="row-fold">
                <summary className="row row-link px-4">
                  <span className="flex-1 font-medium">All {offered.length} ideas</span>
                  <Icon name="forward" size={18} className="fold-chev muted" />
                </summary>
                {offered.slice(IDEA_ROWS).map(row)}
              </details>
            )}
          </nav>
        </section>
      )}
      <Fold title="Not yet" flat>
        <ul className="flex flex-col gap-2">
          {NOT_YET.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Fold>
      <p className="muted px-1 text-sm">{GUIDE_SOURCE}</p>
    </div>
  );
}
