import { redirect } from "next/navigation";
import { mealsGate } from "@/lib/server/meals";
import { PageHeader } from "@/components/PageHeader";
import { CopyList } from "@/components/CopyList";
import { dayLabel } from "@/lib/by-day";
import { readPlan } from "@/lib/food/plan";
import { buyList } from "@/lib/food/guide";

export const dynamic = "force-dynamic";

/**
 * "To buy this week": what the plan's seven days need, each thing once, in the order it is
 * first needed, with that day on the right (lib/food/guide.ts `buyList`). A door under "This
 * week's plan". The question: what do I need to buy?
 *
 * A meal planned from an idea lists what the idea is made of; a food typed by hand is listed
 * as it was typed. One button copies the list, to send to whoever shops. Nothing is ticked
 * and nothing is stored: the list is the plan, read again each time.
 *
 * Only for a viewer who is shown the ideas (lib/server/meals.ts `ideas`: off unless MEAL_IDEAS
 * is set, parents first); anyone else goes back to Meals.
 * Database calls: two (me, home_summary): the plan comes with home_summary.
 */
export default async function BuyPage() {
  const gate = await mealsGate({ sub: true });
  const { summary, today, ideas } = gate;
  if (!ideas) redirect("/baby/meals");
  const items = buyList(readPlan(summary.subject.settings, today, { recipeRows: true }), today);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/baby/meals/plan" title="To buy this week" />
      {items.length === 0 ? (
        <p className="muted px-1">Nothing is planned from today on.</p>
      ) : (
        <>
          <ul className="card flex flex-col p-0">
            {items.map((i) => (
              <li key={i.item} className="row px-4">
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{i.item}</span>
                <span className="muted shrink-0 whitespace-nowrap text-sm">{dayLabel(i.date, today)}</span>
              </li>
            ))}
          </ul>
          <CopyList text={items.map((i) => i.item).join("\n")} />
        </>
      )}
    </div>
  );
}
