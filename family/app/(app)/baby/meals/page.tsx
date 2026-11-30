import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { EntryRow, HomeSummary, Me, RpcError } from "@/lib/types";
import { can } from "@/lib/types";
import { addDays, dayRange, todayYmd } from "@/lib/time";
import { meOnce } from "@/lib/server/me";
import { PageHeader } from "@/components/PageHeader";
import { FeedingSwitch } from "@/components/FeedingSwitch";
import { FoodDay } from "@/components/FoodDay";
import { EntryList } from "@/components/EntryList";
import { DayPager } from "@/components/DayPager";
import { LanaNow } from "@/components/LanaNow";
import { Fold } from "@/components/Fold";
import { dayNav } from "@/lib/day-nav";
import { dayLabel } from "@/lib/by-day";
import { eatsNow, mealsByDay } from "@/lib/food-day";
import { stageFor } from "@/lib/stage";
import { ageDays } from "@/lib/norms";
import { milkTab, readDay } from "@/lib/day";

export const dynamic = "force-dynamic";

/**
 * Meals, one day at a time: the Meals half of the Feeding tab (DESIGN.md, "Feeding"; Mido,
 * 30 November: "change milk to feeding and add meals there plus the milk as is inside").
 * The frame is the Feeds section's. Under the title, Milk | Meals crosses to the stash (only
 * where milk has a place: a home whose day says no milk is stored has Meals alone). Then, on
 * today, one button that opens Home's meal sheet over this screen. Then the day: the pager,
 * today's card (how many, the week's new foods and allergens, the last reaction) and that
 * day's meals to fix or delete. Last, the days before that had a meal, with what was eaten.
 * A day before today is its meals alone: the card's lists are the week's as it stands now.
 * A child who does not eat yet (lib/food-day.ts `eatsNow`) has no Meals: the address goes to
 * Milk. So does a home with the Meal type switched off, and a baby not yet of the age to eat
 * whose only meal was deleted. Only where Milk has no half either (the day says no milk is
 * stored, and the Meal type is off) the screen is drawn all the same, with nothing to log:
 * the tab opens here, and sending it on to a Milk screen that is closed would be a dead end.
 */
export default async function MealsPage({ searchParams }: { searchParams: Promise<{ day?: string | string[] }> }) {
  const supabase = await createClient();
  const { data: meData } = await meOnce();
  const me = meData as Me;
  if (!can(me, "lana", "view")) redirect("/");
  const tz = me.household.timezone;
  const today = todayYmd(tz);
  const nav = dayNav((await searchParams).day, today);
  const { data: sumData } = await supabase.rpc("home_summary");
  const summary = sumData as HomeSummary | RpcError;
  if (!summary.ok) redirect("/");
  const now = Date.now();
  const stage = stageFor(summary.subject.birth_date, now, tz);
  const mealType = summary.types.find((t) => t.key === "meal");
  // Milk has its half unless the child's day says no milk is stored: the rule the tab bar follows.
  const age = summary.subject.birth_date ? ageDays(summary.subject.birth_date, today) : null;
  const milk = milkTab(readDay(summary.subject.settings, age, summary.subject.birth_date));
  if (milk && (!mealType || !eatsNow(stage, summary))) redirect("/baby/milk");
  const canAdd = can(me, "lana", "add");
  // Today and the six days before: the pager's reach, and the week the card's lists are read from.
  const { data: listData } = await supabase.rpc("care_entries_list", { p_subject_id: summary.subject.id, p_from: dayRange(addDays(today, -6), tz).from, p_to: new Date(now + 3_600_000).toISOString() });
  const entries = ((listData as { entries?: EntryRow[] } | null)?.entries ?? []) as EntryRow[];
  const meals = mealType ? entries.filter((e) => e.type_id === mealType.id) : [];
  const range = dayRange(nav.day, tz);
  const [dayFrom, dayTo] = [Date.parse(range.from), Date.parse(range.to)];
  const dayMeals = meals.filter((e) => Date.parse(e.occurred_at) >= dayFrom && Date.parse(e.occurred_at) < dayTo).sort((x, y) => Date.parse(y.occurred_at) - Date.parse(x.occurred_at));
  // The days before today that had a meal, newest first (a day with none has no row).
  const week = mealsByDay(
    meals,
    Array.from({ length: 6 }, (_, i) => addDays(today, -(i + 1))).map((d) => ({ day: d, fromMs: Date.parse(dayRange(d, tz).from), toMs: Date.parse(dayRange(d, tz).to) })),
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Meals" large />
      {milk && <FeedingSwitch current="meals" />}
      {canAdd && nav.isToday && mealType && (
        <LanaNow section="meal" subject={summary.subject} types={summary.types} ongoing={summary.ongoing} recent={entries} timezone={tz} clockIso={new Date(now).toISOString()} defaultMilk={null} lastFeedMethod={null} />
      )}
      <DayPager base="/baby/meals" nav={nav} today={today} />
      {nav.isToday && <FoodDay section meals={meals} dayStartMs={dayFrom} dayEndMs={dayTo} stage={stage} timezone={tz} />}
      {dayMeals.length > 0 ? (
        <EntryList entries={dayMeals} types={summary.types} timezone={tz} canEdit={can(me, "lana", "edit")} canDelete={can(me, "lana", "delete")} />
      ) : (
        // Today's card already says "No meal yet": the line is for a day before, which has no card.
        !nav.isToday && <p className="muted px-1 text-sm">None logged that day.</p>
      )}
      {week.length > 0 && (
        <Fold title="The week" icon="bowl" tint="food">
          <ul className="flex flex-col">
            {week.map((d) => (
              <li key={d.day} className="row">
                <span className="w-24 shrink-0 font-semibold">{dayLabel(d.day, today)}</span>
                <span className="muted min-w-0 flex-1 text-sm">
                  {d.count} {d.count === 1 ? "meal" : "meals"}
                  {d.foods.length > 0 ? ` · ${d.foods.join(", ")}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </Fold>
      )}
    </div>
  );
}
