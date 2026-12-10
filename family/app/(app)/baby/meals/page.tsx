import type { EntryRow } from "@/lib/types";
import { addDays, dayRange } from "@/lib/time";
import { mealsGate, readMealLog, watchFor, watchMayLive } from "@/lib/server/meals";
import { WatchRow } from "@/components/WatchRow";
import { WatchPending } from "@/components/WatchPending";
import { cardWordsOf, mealsLine, openCheck, pickWatch, readWatch } from "@/lib/food/watch";
import { watchSheet } from "@/lib/food/guide";
import { ambulanceOf } from "@/lib/emergency";
import { PageHeader } from "@/components/PageHeader";
import { FeedingSwitch } from "@/components/FeedingSwitch";
import { FoodDay } from "@/components/FoodDay";
import { EntryList } from "@/components/EntryList";
import { DayPager } from "@/components/DayPager";
import { LanaNow } from "@/components/LanaNow";
import { MealDoors } from "@/components/MealDoors";
import { dayNav } from "@/lib/day-nav";
import { reactionFor, reactionWord, type FoodLog } from "@/lib/food/log";
import { nextPlanned, PLAN_DAYS, plannedWords, prefill, readPlan } from "@/lib/food/plan";
import { held, heldBack, holdsNew, reactionOn, underOne } from "@/lib/food/guide";
import { recipeById } from "@/lib/food/recipes";
import { ageInDays } from "@/lib/stage";

export const dynamic = "force-dynamic";

/** Her log when it could not be read: nothing is known, so nothing is one tap. */
const UNREAD: FoodLog = { foods: [], allergens: [], reactions: [], meals: 0, complete: false };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Meals, one day at a time: the Meals half of the Feeding tab (DESIGN.md, "Feeding"; Mido,
 * 30 November: "change milk to feeding and add meals there plus the milk as is inside"; and
 * 1 December: "refine and polish the meal section ... and feature to plan").
 * The frame is the Feeds section's. Under the title, Milk | Meals crosses to the stash (only
 * where milk has a place: a home whose day says no milk is stored has Meals alone). Then, on
 * today, the first meal a parent planned for today that is not logged yet, in plain words
 * under "Planned today". Then the day: the pager, today's card (how many, the week's new foods and allergens, the last
 * reaction) and that day's meals, each led by its food, to fix or delete; the doors: her foods
 * and the week's plan. Last, held above the tab bar (6 December, as on Feeds and Sleep): Log it
 * and Something else for the planned meal, or the one button, Log a meal (LanaNow's, so the
 * save, Undo and the no-signal queue are Home's own). Someone who may not add reads the planned
 * words and has no button.
 * A day before today is its meals alone: the card's lists are the week's as it stands now.
 * Who gets in is lib/server/meals.ts `mealsGate`, shared with the screens behind the doors: a
 * child who does not eat yet has no Meals and the address goes to Milk; so does a home with
 * the Meal type switched off. Only where Milk has no half either the screen is drawn all the
 * same, with nothing to log and no doors.
 * Database calls: three (me, home_summary, the week), and a fourth, her whole meal log, only
 * when a planned meal waits and the viewer may add: Log it must know what is on record before
 * it saves in one tap.
 */
export default async function MealsPage({ searchParams }: { searchParams: Promise<{ day?: string | string[]; watch?: string | string[]; from?: string | string[] }> }) {
  const gate = await mealsGate();
  const { supabase, summary, tz, today, now, stage, mealType, milk, canAdd } = gate;
  const sp = await searchParams;
  const nav = dayNav(sp.day, today);
  // Today and the six days before: the pager's reach, and the week the card's lists are read from.
  const { data: listData } = await supabase.rpc("care_entries_list", { p_subject_id: summary.subject.id, p_from: dayRange(addDays(today, -6), tz).from, p_to: new Date(now + 3_600_000).toISOString() });
  const entries = ((listData as { entries?: EntryRow[] } | null)?.entries ?? []) as EntryRow[];
  const meals = mealType ? entries.filter((e) => e.type_id === mealType.id) : [];
  const range = dayRange(nav.day, tz);
  const [dayFrom, dayTo] = [Date.parse(range.from), Date.parse(range.to)];
  const dayMeals = meals.filter((e) => Date.parse(e.occurred_at) >= dayFrom && Date.parse(e.occurred_at) < dayTo).sort((x, y) => Date.parse(y.occurred_at) - Date.parse(x.occurred_at));
  // The week a parent planned. A meal that came from an idea is read only for a viewer the switch includes
  // (lib/server/meals.ts `ideaRows`; off unless MEAL_IDEAS is set): for anyone else it is not there.
  const plan = readPlan(summary.subject.settings, today, { recipeRows: gate.ideaRows });
  // The first meal planned for today that is not logged yet. "Logged" is read from today's meals, never stored.
  const next = nav.isToday && mealType ? nextPlanned(plan, today, dayMeals) : null;
  // Her whole log, only for Log it: what one tap may write, and whether a reaction is on record for the food.
  // Also while a new-food watch could be live (lib/server/meals.ts `watchFor`): 4 calls at most, as today's worst case.
  const watchLive = gate.watch && nav.isToday && watchMayLive(summary, now);
  const read = (next && canAdd) || watchLive ? await readMealLog(gate) : null;
  const { watches, log: widened } = watchFor(gate, read);
  const log = next && canAdd ? widened : null;
  // The watch's row and its sheet (DESIGN.md, Feeding): one watch on the card; `?watch=` opens that watch's sheet.
  const rowWatch = pickWatch(watches, "meals", now);
  const asked = watches.find((w) => w.id === one(sp.watch)) ?? null;
  const viewOf = (w: NonNullable<typeof rowWatch>) =>
    watchSheet(w, { canAdd, canMark: gate.parent && !gate.me.preview, now, tz, today, others: watches, stored: readWatch(summary.subject.settings), emergencyTel: ambulanceOf(summary.subject.profile), cardWords: cardWordsOf(summary.subject.profile?.allergies), memberId: gate.me.member.id });
  const rowLine = rowWatch ? mealsLine(rowWatch, now, cardWordsOf(summary.subject.profile?.allergies)) : null;
  const home = one(sp.from) === "home";
  const rowOpens = !!asked && asked.id === rowWatch?.id;
  // Keyed by its watch: when the row moves to another watch (after a sign) it is a new row, never the old sheet over another food.
  const watchRow = rowWatch && rowLine ? <WatchRow key={rowWatch.id} line={rowLine} due={!!openCheck(rowWatch, now)} view={viewOf(rowWatch)} open={rowOpens} home={home} /> : null;
  // Another watch named by the address (a seen one from Home's line): its sheet alone.
  const askedSheet = asked && !rowOpens ? <WatchRow key={asked.id} line={null} due={false} view={viewOf(asked)} open home={home} /> : null;
  // While the switch is on for anyone, also a reaction that rules out a meal planned before it (lib/food/guide.ts `reactionOn`).
  const strict = gate.ideasFor !== "off";
  const onRecord = next && log ? (strict ? reactionOn(next, log) : reactionFor(log, next.food)) : null;
  // The idea it came from: Log it fills in its allergen, and never saves a held one in one tap. Nor, while the
  // switch is on for anyone, any meal a reaction on record points at, one with an allergen while a reaction cannot be placed, or one the
  // guide's "Not yet" list rules out (lib/food/guide.ts `heldBack`);
  // that list is read under 12 months, also before 24 weeks and with no birth date (`underOne`).
  const recipe = next && gate.ideaRows ? recipeById(next.recipe) : null;
  const holdIt = (!!recipe && held(recipe, log ?? UNREAD, holdsNew(log ?? UNREAD, summary.subject.profile?.allergies))) || (!!next && !!log && strict && heldBack(next, log, underOne(ageInDays(summary.subject.birth_date, now, tz))));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Meals" large />
      {milk && <FeedingSwitch current="meals" />}
      {/* What is planned for today, in words, at the top: the day's next meal, one block (its label
          and its food). Logging it is held above the tab bar (6 December, "Log at the thumb", as on
          Feeds and Sleep). */}
      {nav.isToday && mealType && next && (
        <div key="planned" data-block className="flex flex-col gap-1 px-1">
          <h2 className="section-title px-0">Planned today</h2>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 text-lg font-semibold">{plannedWords(next, stage.toddler)}</span>
            {/* On record means ever: also after the food was logged again with no reaction. Log it then opens the sheet. */}
            {onRecord && <span className="pill pill-warn">{reactionWord(onRecord.reaction)} on record</span>}
          </p>
        </div>
      )}
      <DayPager base="/baby/meals" nav={nav} today={today} />
      {/* A sign kept on this phone is sent from here whatever the watch's state, and said when it waits or was refused. */}
      {gate.watch && canAdd && <WatchPending subjectId={summary.subject.id} tz={tz} notices />}
      {nav.isToday && <FoodDay section meals={meals} dayStartMs={dayFrom} dayEndMs={dayTo} stage={stage} timezone={tz} now={now} watch={watchRow ?? undefined} />}
      {nav.isToday && askedSheet}
      {dayMeals.length > 0 ? (
        <EntryList mealFirst entries={dayMeals} types={summary.types} timezone={tz} canEdit={gate.canEdit} canDelete={gate.canDelete} />
      ) : (
        // Today's card already says "No meal yet": the line is for a day before, which has no card.
        !nav.isToday && <p className="muted px-1 text-sm">None logged that day.</p>
      )}
      {mealType && <MealDoors name={summary.subject.name} planned={Array.from({ length: PLAN_DAYS }, (_, i) => addDays(today, i)).filter((d) => plan.days[d]?.length).length} />}
      {/* The last thing on the page whatever is planned, so "Carrot saved." and its Undo stay when
          the planned words above change under them: Log it | Something else, or Log a meal. */}
      {nav.isToday && mealType && canAdd && (
        <LanaNow key="log" section="meal" planned={next ? { ...prefill(next, log ?? UNREAD, recipe, holdIt, gate.watch), other: true } : undefined} subject={summary.subject} types={summary.types} ongoing={summary.ongoing} recent={entries} timezone={tz} clockIso={new Date(now).toISOString()} defaultMilk={null} lastFeedMethod={null} />
      )}
    </div>
  );
}
