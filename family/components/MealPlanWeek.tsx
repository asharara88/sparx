"use client";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { EntryRow, EntryType, OngoingEntry, Subject } from "@/lib/types";
import { dayLabel } from "@/lib/by-day";
import { dayRange, todayYmd } from "@/lib/time";
import { foodKey } from "@/lib/food/log";
import { applyFill, changedDays, logsRow, mayAdd, PLAN_FOOD_MAX, planDoneDay, planWeek, readOf, readPlan, rowMeals, withMeal, type PlanMeal, type PlanRow, type Prefill, type Proposal } from "@/lib/food/plan";
import { planNow } from "@/lib/meal-plan-now";
import type { AskChange, PlanAsk } from "@/lib/food/ask-types";
import { dayHolds, NEW_DAY, stillAsAsked, undoRead } from "@/lib/food/ask-take";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Icon } from "./Icon";
import { LanaNow, type PlanLog } from "./LanaNow";
import { MealPlanAsk } from "./MealPlanAsk";
import { Sheet } from "./Sheet";

/**
 * What her log says of one planned meal, worked out on the server (the log itself stays there):
 * the pill "New" (not logged under this name), the reaction on record for the food ("Rash"),
 * and, for a meal of today and someone who may add, what the round ＋ writes or fills in.
 */
export type PlanFact = { isNew: boolean; onRecord: string | null; fill: Prefill | null; /** The idea the meal came from, where this viewer is shown the ideas: its page says how to make it. */ recipe?: string | null };
export type WeekRow = PlanRow & { fact: PlanFact | null };
export type WeekDay = { date: string; rows: WeekRow[] };

/** One idea offered in the day's sheet: what a tap stores (lib/food/guide.ts `mealOfRecipe`). */
export type IdeaChip = { id: string; title: string; allergen: string | null; /** For a first taste of an allergen, or with the new-food watch on for an idea with a new part: the days it is not offered on (lib/food/guide.ts `gapDays`, `newFoodNotOn`). */ notOn?: string[] };
/**
 * What a parent is handed where the ideas are on (docs/HEALTH_CLAIMS.md; off unless MEAL_IDEAS
 * is set): a few ideas for the day's sheet, and meals proposed for the week's empty rows
 * (lib/food/guide.ts `fillWeek`), both worked out on the server from her log.
 */
export type PlanIdeas = {
  chips: IdeaChip[];
  fill: Proposal[];
  /** The new-food watch's line under the week (P34, P33): "Next new food: Saturday. One new food at a time.", or null. */
  newFood?: { line: string } | null;
  /** The days W7 goes under in the day's sheet (P34), with its text; null with the watch off. */
  twoNewDays?: { dates: string[]; text: string } | null;
};

const NOT_SAVED = "Could not save the plan. Try again.";
/** The day a tap in its sheet would save was changed on another phone since this page drew it. */
const DAY_CHANGED = "That day changed. Pick again.";
/** A day "Use these" would save, or one its proposals were made around, was changed on another phone. */
const WEEK_CHANGED = "The week changed. Look again.";

/** How long "Undo" stays after "Use these days", ms. */
const UNDO_MS = 30_000;

/** How a save ended: stored (no message), or the words that say why not, with the days that changed on another phone when that is why. */
type Saved = { message: string | null; now?: Record<string, PlanMeal[]> };
/** Where an idea's page is. */
const ideaHref = (id: string) => `/baby/meals/guide/${id}`;

/**
 * "This week's plan", the rows and the day's sheet (DESIGN.md, "Feeding"). Seven days in one
 * white list, today first. With one meal a day the row leads with the day; with more, the day
 * is a small label over its rows, as Calendar's are, and from 12 months a row leads with its
 * meal word. A row wears one pill at most: grey "logged" (read from today's meals each time,
 * never stored), amber "Rash on record" for a food with a reaction on record, or "New" for a
 * food not logged under this name.
 *
 * Today's meal that is not logged yet is drawn as Home's log row: the food's disc, the food
 * with the day (or the meal) under it, and one round ＋ on the right. The ＋ logs it for anyone
 * who may add, through LanaNow's own save, so Undo and the no-signal queue are Home's: solid
 * where one tap saves, soft where it opens the meal sheet filled in. The row itself opens the
 * day's sheet, for a parent only. No other row carries a button.
 *
 * A parent's tap on any row opens a sheet named for the day: the foods she has logged as
 * chips (never one with a reaction on record), a box to type one, "Add another meal" where
 * the day may take one, and "Clear". A tap on a chip saves and closes. The row changes at
 * once; a refusal puts it back and says why. Anyone else reads the same rows, may log if they
 * may add, and reads "A parent sets the plan." Each save sends one whole day
 * (subject_meal_plan_save), so a save of one day never touches another.
 *
 * Two parents on two phones: a save replaces the day, and it is built from the day as this
 * page shows it, so before it is sent the plan is read again from the phone (the child's row,
 * lib/meal-plan-now.ts). If the other parent changed that day since this page drew it, nothing
 * is sent: the row shows her meals at once, and "That day changed. Pick again." "Use these"
 * checks the whole week, since its meals were chosen around the days on either side, and says
 * "The week changed. Look again." A reading that fails, or has not answered in 10 seconds, saves
 * nothing and says it could not save. The save then sends the days it read, as the reading held
 * them (lib/food/plan.ts `readOf`), and the database compares them with what it holds under its
 * lock (migration 7095): if the other parent's save landed in the moment between the reading and
 * this one, nothing is stored, and the screen does as above, with the days the database names.
 *
 * Where the ideas are on (`ideas`, a parent only): the day's sheet has a second row of chips,
 * "Ideas", and a meal that came from one has a link to how it is made; under the week,
 * **Fill the week** opens the meals proposed for the empty rows, to look at before
 * "Use these" saves them (nothing is saved that nobody saw). Someone who is shown the ideas
 * and does not set the plan reaches an idea's page from its row.
 *
 * Where the page hands `ask` (a parent, the ideas on, the helper set up: lib/food/ask.ts),
 * **Change the week** sits under "Fill the week": the parent says what should change, the
 * helper's changed days are shown, and "Use these days" saves them as "Use these" saves its
 * days (the whole week checked first), with "Undo" for 30 seconds.
 */
export function MealPlanWeek({
  days: served,
  today,
  perDay,
  toddler,
  chips,
  ideas = null,
  ask = null,
  ideaRows,
  parent,
  canAdd,
  subject,
  types,
  ongoing,
  recent,
  timezone,
  clockIso,
}: {
  /** The week as the server read it, today first, each row with what her log says of it. */
  days: WeekDay[];
  /** The home's date, YYYY-MM-DD. */
  today: string;
  /** Rows a day by her age (lib/food/plan.ts `planRows`). */
  perDay: number;
  /** From 12 months: the rows are Breakfast, Lunch and Dinner. */
  toddler: boolean;
  /** The day sheet's chips: up to 8 foods she has logged, newest first, none with a reaction on record. Empty for anyone but a parent. */
  chips: string[];
  /** The ideas, for a parent where they are on; null everywhere else. */
  ideas?: PlanIdeas | null;
  /** "Change the week", for a parent where the page drew it; null everywhere else. */
  ask?: PlanAsk | null;
  /** Whether the page showed the rows planned from an idea (lib/server/meals.ts `ideaRowsFor`): the plan is read again the same way before a save. */
  ideaRows: boolean;
  /** A parent (an admin of the home): the one who changes the plan. */
  parent: boolean;
  canAdd: boolean;
  subject: Subject;
  types: EntryType[];
  ongoing: OngoingEntry[];
  /** Today's meals, as home_summary sends them: what "logged" is read from. */
  recent: EntryRow[];
  timezone: string;
  clockIso: string;
}) {
  const router = useRouter();
  // A day a parent just changed, shown at once while its save is out and until the screen has caught up.
  const [changes, setChanges] = useState<Record<string, PlanMeal[]>>({});
  const [refused, setRefused] = useState<string | null>(null);
  // The refusal is drawn over the week; a tap far down the list (a long week, "Fill the week") brings it into view.
  const refusal = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (refused) refusal.current?.scrollIntoView({ block: "center" });
  }, [refused]);
  // The day's sheet: which row it was opened from, and whether it now adds a meal to that day.
  // `ideas`: the idea chips on offer as the sheet opened, kept in place while it is open (`ideaChips`).
  const [open, setOpen] = useState<{ date: string; row: number; adding: boolean; ideas: IdeaChip[] } | null>(null);
  const [typed, setTyped] = useState("");
  // "Fill the week": the proposals are on screen, waiting for "Use these".
  const [filling, setFilling] = useState(false);
  // After "Use these days": the days as they were, to put back, until the time is up or another save is made.
  // `subject`: the child they were saved for. The page is keyed by the child, so a refresh that brings another
  // child starts afresh; the Undo is also tied to its child, so it is never drawn nor saved for another one.
  const [undo, setUndo] = useState<{ subject: string; days: Record<string, PlanMeal[]>; saved: Record<string, PlanMeal[]>; until: number } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), Math.max(0, undo.until - Date.now()));
    return () => clearTimeout(t);
  }, [undo]);
  // "Week changed. Undo" is drawn over the week, as the refusal is; "Use these days" was tapped at its foot, so the line is brought into view.
  const undoLine = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (undo) undoLine.current?.scrollIntoView({ block: "center" });
  }, [undo]);
  const out = useRef(0);
  const [refreshing, startRefresh] = useTransition();
  const was = useRef(false);
  // A refresh started and not landed yet (`refreshing`, read in a save's closure, would be stale).
  const catching = useRef(false);
  // Each day's last save, answered or not: the next save of that day goes after it.
  const queue = useRef(new Map<string, Promise<Saved>>());
  // In the commit that ends the refresh, so no save's answer lands between the two and is undone.
  useLayoutEffect(() => {
    if (was.current && !refreshing) {
      catching.current = false;
      // The refresh has landed and no save is out: the server's week is the week.
      if (out.current === 0) setChanges({});
    }
    was.current = refreshing;
  }, [refreshing]);

  const days: WeekDay[] = served.map((d) => {
    const meals = changes[d.date];
    if (!meals) return d;
    // A row the change left alone keeps what her log says of it; a changed row waits for the server.
    const facts = new Map(d.rows.map((r) => [r.meal, r.fact]));
    const rows = planWeek({ v: 1, days: meals.length > 0 ? { [d.date]: meals } : {} }, d.date, perDay, toddler)[0]?.rows ?? [];
    return { date: d.date, rows: rows.map((r) => ({ ...r, fact: (r.meal && facts.get(r.meal)) || null })) };
  });

  /**
   * The save of the days named, with the days it was built on as the reading held them (`read`):
   * stored (no message), or the words that say why not. When the database refuses because one
   * of them changed since the reading, the days it names are laid out as this page lays them out
   * and compared with `seen`, as the reading was, so the rows can show them (`now`).
   */
  async function send(next: Record<string, PlanMeal[]>, read: Record<string, unknown>, seen: Record<string, PlanMeal[]>, changed: string, asOf?: string): Promise<Saved> {
    try {
      // `p_today` only for "Change the week": the database refuses the save on any other home day (migration 7170).
      const { data, error } = await supabaseBrowser().rpc("subject_meal_plan_save", { p_subject_id: subject.id, p_days: next, p_read: read, ...(asOf ? { p_today: asOf } : {}) });
      const res = data as { ok: boolean; message?: string; error?: string; days?: Record<string, unknown> } | null;
      if (!error && res?.ok) return { message: null };
      if (!error && res?.error === "new_day") return { message: NEW_DAY };
      if (!error && res?.error === "changed") {
        const named = res.days && typeof res.days === "object" ? res.days : {};
        const plan = readPlan({ meal_plan: { v: 1, days: named } }, today, { recipeRows: ideaRows });
        const them = Object.fromEntries(Object.entries(seen).filter(([d]) => Object.hasOwn(named, d)));
        return { message: changed, now: changedDays(plan, today, perDay, toddler, them) };
      }
      return { message: res?.message ?? NOT_SAVED };
    } catch {
      return { message: NOT_SAVED };
    }
  }

  /**
   * The save of `next`, once the plan read again holds every day of `seen` as this page showed
   * it: null when stored, else the words that say why not, and the days that changed (as the
   * plan holds them now) when that is why. The save carries every day of `seen` and `next` as
   * that reading held them, so the database can refuse it if one changed in the moment since.
   * `asOf` ("Change the week" only): the home's day the answer was made on. The reading can take
   * seconds, so the day is looked at again after it, and the database looks once more as it saves.
   */
  async function check(next: Record<string, PlanMeal[]>, seen: Record<string, PlanMeal[]>, changed: string, asOf?: string): Promise<Saved> {
    const reading = await planNow(subject.id, today, ideaRows);
    if (!reading) return { message: NOT_SAVED };
    if (asOf && !dayHolds(asOf, Object.keys(next), todayYmd(timezone))) return { message: NEW_DAY };
    const now = changedDays(reading.plan, today, perDay, toddler, seen);
    if (Object.keys(now).length > 0) return { message: changed, now };
    return send(next, readOf(reading.settings, new Set([...Object.keys(seen), ...Object.keys(next)])), seen, changed, asOf);
  }

  /**
   * Whole days, saved in one call: one day after a tap in its sheet, several after "Use these".
   * `seen` is the days the save was built from, as this page showed them; `changed` is what the
   * screen says when one of them changed on another phone; `asOf` is "Change the week"'s day (`check`).
   */
  async function store(next: Record<string, PlanMeal[]>, seen: Record<string, PlanMeal[]>, changed: string, asOf?: string): Promise<boolean> {
    const dates = Object.keys(next);
    if (dates.length === 0) return false;
    setOpen(null);
    setFilling(false);
    setRefused(null);
    setUndo(null);
    setChanges((c) => ({ ...c, ...next }));
    out.current += 1;
    // One save of a day at a time: a second change to a day waits for the first to answer, so
    // the two cannot reach the database out of order and leave the older one stored, and the
    // second is checked against the first, which it was built on. A change built on one that
    // was not stored is not sent either: it ends as that one did, in its words.
    const waits = [...new Set([...dates, ...Object.keys(seen)])];
    const sent = Promise.all(waits.map((d) => queue.current.get(d) ?? Promise.resolve<Saved>({ message: null }))).then((before) => before.find((b) => b.message) ?? check(next, seen, changed, asOf));
    for (const d of dates) queue.current.set(d, sent);
    const { message, now } = await sent;
    for (const d of dates) if (queue.current.get(d) === sent) queue.current.delete(d);
    out.current -= 1;
    if (message && !now) {
      // Refused: each day goes back to what the server holds (unless a newer change to it is on
      // its way), and the screen says why. With no other save out and no refresh on its way, any
      // other day still shown from this phone's copy was saved and its refresh has landed, so the
      // server's week holds it: the copies go. No fetch here: a save refused for want of a signal
      // would turn a refresh into a reload of the page.
      setChanges((c) => {
        const rest = { ...c };
        for (const d of dates) if (rest[d] === next[d]) delete rest[d];
        return rest;
      });
      setRefused(message);
      if (out.current === 0 && !catching.current) setChanges({});
      return false;
    }
    if (message && now) {
      // Changed on another phone, and nothing sent: each day shows what it holds now (unless a
      // newer change to it is on its way from this phone, which will be checked in its turn), and
      // the page is read again. The plan has just been read, so there is a signal.
      setChanges((c) => {
        const rest = { ...c };
        for (const d of dates) if (rest[d] === next[d]) delete rest[d];
        for (const [d, meals] of Object.entries(now)) if (!(d in rest)) rest[d] = meals;
        return rest;
      });
      setRefused(message);
    }
    catching.current = true;
    startRefresh(() => router.refresh());
    return !message;
  }

  // `week`: a first taste of an allergen was placed by the days around it, so the whole week is checked, as for "Use these".
  const save = (day: WeekDay, row: number, meal: PlanMeal | null, week = false) => store({ [day.date]: withMeal(day, row, meal) }, week ? Object.fromEntries(days.map((d) => [d.date, rowMeals(d)])) : { [day.date]: rowMeals(day) }, week ? WEEK_CHANGED : DAY_CHANGED);

  // "Fill the week": the proposals that still have an empty row to go to, as the week stands on
  // this phone, and the days they would save.
  const proposals = (ideas?.fill ?? []).filter((p) => {
    const day = days.find((d) => d.date === p.date);
    return !!day && p.row < day.rows.length && !day.rows[p.row].meal;
  });
  // The week and its proposals are read again before they are shown: the other parent may have
  // planned a day since this page opened, and "Use these" sends whole days. With no signal the
  // page's own are shown (a refresh would reload the page, and the save will say why not).
  const openFill = () => {
    setFilling(true);
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    catching.current = true;
    startRefresh(() => router.refresh());
  };
  // The whole week is checked, not only the days it fills: its meals were chosen around the days on either side.
  const useFill = () => {
    const next: Record<string, PlanMeal[]> = {};
    for (const day of days) {
      const meals = applyFill(day, proposals);
      if (meals) next[day.date] = meals;
    }
    void store(next, Object.fromEntries(days.map((d) => [d.date, rowMeals(d)])), WEEK_CHANGED);
  };

  // "Use these days": the helper's days, saved as "Use these" saves (the whole week checked first), only while each day is
  // still as the answer read it on this phone; else nothing is sent, and the page is read again.
  const shownWeek = () => Object.fromEntries(days.map((d) => [d.date, rowMeals(d)]));
  // `asOf`: the home's day the answer was made on; the save is refused if the day has turned by the time it is sent.
  const take = async (asked: AskChange[], asOf: string) => {
    const shown = shownWeek();
    if (!stillAsAsked(asked, shown)) {
      setRefused(WEEK_CHANGED);
      catching.current = true;
      startRefresh(() => router.refresh());
      return;
    }
    const was = Object.fromEntries(asked.map((c) => [c.date, c.was]));
    // The child it was saved for, read from this render (`subject` here is the one the save went to).
    const child = subject.id;
    const saved = Object.fromEntries(asked.map((c) => [c.date, c.now]));
    if (await store(saved, shown, WEEK_CHANGED, asOf)) setUndo({ subject: child, days: was, saved, until: Date.now() + UNDO_MS });
  };
  // An Undo for this child only: never one of another child's days.
  const undoHere = undo && undo.subject === subject.id ? undo : null;
  // "Undo": the days as they were, saved the same way, against the days as "Use these days" saved them (`undoRead`):
  // a day the other parent changed since, even one a refresh has brought onto this screen, is never put back over.
  const putBack = () => {
    if (!undoHere) return;
    const read = undoRead(undoHere, shownWeek());
    if (!read) {
      setUndo(null);
      setRefused(WEEK_CHANGED);
      catching.current = true;
      startRefresh(() => router.refresh());
      return;
    }
    void store(undoHere.days, read, WEEK_CHANGED);
  };

  // A first taste of an allergen (`notOn`) is offered only on a day the three-day gap allows, and only while the week on screen is the one the server worked that out from.
  const offered = (c: IdeaChip, date: string) => !c.notOn || (Object.keys(changes).length === 0 && !c.notOn.includes(date));

  const openSheet = (day: WeekDay, row: number) => {
    const food = day.rows[row]?.meal?.food ?? "";
    // A food typed by hand is in the box, to be fixed there; one of the chips is the chip that is pressed.
    setTyped(food && !chips.some((c) => foodKey(c) === foodKey(food)) ? food : "");
    setOpen({ date: day.date, row, adding: false, ideas: (ideas?.chips ?? []).filter((c) => offered(c, day.date)) });
    // First-taste chips are placed by her log, which another phone may have added a first taste to
    // since this page was made: the page is read again as the sheet opens, as for "Fill the week",
    // and those chips wait for it, dimmed in their place (`ideaChips`). With no signal nothing is asked, and a save would be refused.
    if (parent && (ideas?.chips ?? []).some((c) => c.notOn) && !(typeof navigator !== "undefined" && navigator.onLine === false)) {
      catching.current = true;
      startRefresh(() => router.refresh());
    }
  };

  // With one meal a day the row leads with the day; with more, the day is a small label over its rows.
  const labels = perDay > 1;
  const range = dayRange(today, timezone);
  const [from, to] = [Date.parse(range.from), Date.parse(range.to)];

  const plus = (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </svg>
  );

  // A meal is saved with its meal word only where the home's Meal entry asks which meal (LanaNow's rule).
  const asksWhich = !!types.find((t) => t.key === "meal")?.fields.some((f) => f.key === "which");

  // `log` is LanaNow's, for someone who may add; null for someone who may only view.
  const list = (log: PlanLog | null) => {
    // A meal this phone holds counts as logged at once, as Home's rows count it.
    const held = (log?.held ?? []).filter((m) => Date.parse(m.occurred_at) >= from && Date.parse(m.occurred_at) < to);
    const todays = days[0]?.rows.map((r) => r.meal) ?? [];
    const done = planDoneDay(todays, [...recent, ...held]);
    const planned = days.filter((day) => day.rows.some((r) => r.meal)).length;
    // One day's rows: its label where a day has more than one meal, then each meal.
    const dayRows = (day: WeekDay, d: number) => (
        <Fragment key={day.date}>
          {labels && (
            <li className="agenda-day px-4">
              <h2 className="section-title p-0">{dayLabel(day.date, today)}</h2>
            </li>
          )}
          {day.rows.map((r, i) => {
            const { meal, fact } = r;
            const logged = d === 0 && !!meal && done[i];
            // What leads the row: the day (once), the meal word, or nothing.
            const lead = labels ? (toddler ? (r.which ?? "") : null) : i === 0 ? dayLabel(day.date, today) : "";
            const pill = !meal ? null : logged ? (
              <span className="pill shrink-0">logged</span>
            ) : fact?.onRecord ? (
              <span className="pill pill-warn shrink-0">{fact.onRecord} on record</span>
            ) : fact?.isNew ? (
              <span className="pill pill-accent shrink-0">New</span>
            ) : null;
            // Today's meal that waits is drawn as Home's log row: the food's disc, the food with the day
            // (or the meal) under it, and the round ＋ that logs it. What the ＋ writes was worked out on
            // the server from her log; a row just changed opens the sheet filled in until the server has said.
            const fill: Prefill | null = d === 0 && meal && !logged && log ? (fact?.fill ?? { food: meal.food, allergen: meal.allergen ?? "None", isNew: false, oneTap: false, ...(meal.which ? { which: meal.which } : {}) }) : null;
            // Only where a meal logged from this row is counted for this row (the same food planned
            // twice, and the meal saved with no word, counts for the first that waits).
            if (fill && meal && log && logsRow(todays, [...recent, ...held], i, fill.oneTap && asksWhich)) {
              const body = (
                <>
                  <span className="icon-disc tint-food">
                    <Icon name="bowl" size={21} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="log-row-name min-w-0 [overflow-wrap:anywhere]">{meal.food}</span>
                      {pill}
                    </span>
                    <span className="log-row-sub muted">{r.which ?? "Today"}</span>
                  </span>
                </>
              );
              return (
                <li key={i} className="row log-row">
                  {parent ? (
                    <button type="button" className="log-row-body" onClick={() => openSheet(day, i)}>
                      {body}
                    </button>
                  ) : fact?.recipe ? (
                    <Link prefetch={false} href={ideaHref(fact.recipe)} className="log-row-body row-link">
                      {body}
                    </Link>
                  ) : (
                    <div className="log-row-body">{body}</div>
                  )}
                  {/* Solid where the tap saves at once, soft where it opens the sheet, as Home's round buttons are. */}
                  <button type="button" className={`round-go ${fill.oneTap ? "" : "round-go-open"}`} aria-label={`Log ${meal.food}`} disabled={log.off || !!changes[day.date]} onClick={() => log.log(fill)}>
                    {plus}
                  </button>
                </li>
              );
            }
            const words = (
              <>
                {/* The column holds the longest word it may show, "Wednesday" or "Breakfast". Under 360 px the
                    words step down a size, in px so large text does not undo it: "Nothing planned" stays on one line. */}
                {lead !== null && <span className={`shrink-0 font-semibold max-[360px]:text-[15px] ${labels ? "w-[5.2rem] max-[360px]:w-[74px]" : "w-24 max-[360px]:w-[88px]"}`}>{lead}</span>}
                {/* The food is the family's own words and is never cut: whoever cooks reads it here. The pill
                    sits on the right where it fits beside the food, and under it where it does not. */}
                <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2 gap-y-1 max-[360px]:text-[16px]">
                  {meal ? (
                    <span className={`min-w-0 [overflow-wrap:anywhere] ${d === 0 ? "plan-today-food" : ""}`}>{meal.food}</span>
                  ) : parent ? (
                    // A parent's empty row asks to be filled: the row is the button, the words say what it does.
                    <span className="plan-add">
                      {plus}
                      Add a meal
                    </span>
                  ) : (
                    <span className="muted">Nothing planned</span>
                  )}
                  {pill}
                </span>
              </>
            );
            return (
              <li key={i} className="row px-4 py-0">
                {parent ? (
                  <button type="button" className="flex min-h-[48px] w-full items-center gap-3 py-3 text-left" onClick={() => openSheet(day, i)}>
                    {words}
                  </button>
                ) : fact?.recipe ? (
                  // Whoever cooks reaches how it is made from the row itself.
                  <Link prefetch={false} href={ideaHref(fact.recipe)} className="row-link flex min-h-[48px] w-full items-center gap-3 py-3">
                    {words}
                  </Link>
                ) : (
                  <div className="flex min-h-[48px] w-full items-center gap-3 py-3">{words}</div>
                )}
              </li>
            );
          })}
        </Fragment>
    );
    return (
      <>
        {/* How much of the week is planned, in words and as seven small bars, today's first: a glance, not a number to read. */}
        <div className="flex items-center justify-between gap-3 px-1">
          <p className="muted text-sm">{planned === 0 ? "Nothing planned yet." : `${planned} of ${days.length} days planned`}</p>
          <span className="plan-week" aria-hidden="true">
            {days.map((day) => (
              <i key={day.date} className={day.rows.some((r) => r.meal) ? "on" : ""} />
            ))}
          </span>
        </div>
        {refused && (
          <p ref={refusal} role="alert" className="notice notice-warn text-sm">
            {refused}
          </p>
        )}
        {undoHere && !refused && (
          <div ref={undoLine} role="status" className="notice flex items-center justify-between gap-3 py-1 text-sm">
            <span>Week changed.</span>
            <button type="button" className="min-h-[44px] px-2 font-bold text-[var(--accent)]" onClick={putBack}>
              Undo
            </button>
          </div>
        )}
        {/* Today on its own, in the food's tint, so the meal to give now stands apart from the week to come. */}
        <ul className={`card tint-food plan-today flex flex-col overflow-hidden p-0 ${labels ? "agenda" : ""}`}>{days[0] && dayRows(days[0], 0)}</ul>
        {days.length > 1 && <ul className={`card flex flex-col overflow-hidden p-0 ${labels ? "agenda" : ""}`}>{days.slice(1).map((day, k) => dayRows(day, k + 1))}</ul>}
        {!parent && <p className="muted px-1 text-sm">A parent sets the plan.</p>}
        {/* One plain button, only while a row is empty and something fits it, and the helper's quiet one under it: one block.
            Both wait while a save is out or the page is read again: what they offer is for the week the server holds.
            The new-food watch's line (the next new food's day) heads the same block: it is what Fill keeps to. */}
        {parent && (proposals.length > 0 || !!ask || !!ideas?.newFood) && (
          <div data-block className="flex flex-col gap-3">
            {ideas?.newFood && <p className="muted px-1 text-sm">{ideas.newFood.line}</p>}
            {proposals.length > 0 && (
              <button type="button" className="btn w-full" disabled={Object.keys(changes).length > 0 || refreshing} onClick={openFill}>
                Fill the week
              </button>
            )}
            {ask && <MealPlanAsk ask={ask} timezone={timezone} busy={Object.keys(changes).length > 0 || refreshing} onTake={take} />}
          </div>
        )}
      </>
    );
  };

  const sheetDay = open ? days.find((d) => d.date === open.date) : undefined;
  const current = open && !open.adding ? (sheetDay?.rows[open.row]?.meal ?? null) : null;
  const sheetRow = open ? sheetDay?.rows[open.row] : undefined;
  const close = () => setOpen(null);
  // The chips drawn are those on offer as the sheet opened, in their places: nothing arrives or moves under a finger.
  // A first taste waits, dimmed, while the page is read again (`openSheet`); a chip the new reading no longer offers stays dimmed.
  const ideaChips = (open?.ideas ?? []).map((c) => {
    const now = (ideas?.chips ?? []).find((x) => x.id === c.id);
    return { ...c, off: !now || (!!now.notOn && refreshing) || !offered(now, open?.date ?? "") };
  });

  return (
    <>
      {canAdd ? (
        <LanaNow section="plan" plan={list} subject={subject} types={types} ongoing={ongoing} recent={recent} timezone={timezone} clockIso={clockIso} defaultMilk={null} lastFeedMethod={null} />
      ) : (
        <div className="flex flex-col gap-3">{list(null)}</div>
      )}
      {parent && open && sheetDay && (
        <Sheet title={`${dayLabel(sheetDay.date, today)}${open.adding ? " · another meal" : sheetRow?.which ? ` · ${sheetRow.which}` : ""}`} onClose={close}>
          {/* W7 (P34), with the new-food watch on: this day holds a meal with two new foods, or a new food inside a running watch. */}
          {ideas?.twoNewDays?.dates.includes(sheetDay.date) && <p className="text-sm">{ideas.twoNewDays.text}</p>}
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Foods logged">
              {chips.map((c) => {
                // The row's own food is the chip that is pressed; a tap on it changes nothing and closes.
                const pressed = !!current && foodKey(current.food) === foodKey(c);
                return (
                  <button key={c} type="button" className="chip" aria-pressed={pressed} onClick={() => (pressed ? close() : void save(sheetDay, open.adding ? sheetDay.rows.length : open.row, { food: c }))}>
                    <span className="min-w-0 truncate">{c}</span>
                  </button>
                );
              })}
            </div>
          )}
          {ideaChips.length > 0 && (
            <div className="flex flex-col gap-2">
              <h2 className="section-title px-0">Ideas</h2>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Ideas">
                {ideaChips.map((c) => {
                  const pressed = current?.recipe === c.id;
                  return (
                    <button key={c.id} type="button" className="chip" aria-pressed={pressed} disabled={c.off} onClick={() => (pressed ? close() : void save(sheetDay, open.adding ? sheetDay.rows.length : open.row, { food: c.title, recipe: c.id, ...(c.allergen ? { allergen: c.allergen } : {}) }, !!c.notOn))}>
                      <span className="min-w-0 truncate">{c.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const food = typed.trim().replace(/\s+/g, " ");
              if (food && food !== current?.food) void save(sheetDay, open.adding ? sheetDay.rows.length : open.row, { food });
            }}
          >
            {/* With chips the box does not take focus by itself: a food she has logged needs no keyboard. */}
            <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={chips.length > 0 ? "Or type a food" : "Type a food"} aria-label="Type a food" maxLength={PLAN_FOOD_MAX} autoFocus={chips.length === 0} enterKeyHint="done" />
            <button type="submit" className="btn btn-primary btn-lg" disabled={!typed.trim() || typed.trim().replace(/\s+/g, " ") === current?.food}>
              Save
            </button>
          </form>
          {ideas && (
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {sheetRow?.fact?.recipe && current && (
                <Link prefetch={false} href={ideaHref(sheetRow.fact.recipe)} className="flex min-h-[44px] items-center font-semibold text-[var(--accent)] no-underline">
                  How to make it
                </Link>
              )}
              <Link prefetch={false} href="/baby/meals/guide" className="flex min-h-[44px] items-center font-semibold text-[var(--accent)] no-underline">
                All ideas
              </Link>
            </div>
          )}
          {current && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {mayAdd(sheetDay, toddler) ? (
                <button type="button" className="btn whitespace-nowrap" onClick={() => { setTyped(""); setOpen({ ...open, adding: true }); }}>
                  Add another meal
                </button>
              ) : (
                <span />
              )}
              {/* Removing is a word, and never the first button (DESIGN.md rule 8). */}
              <button type="button" className="min-h-[44px] px-2 font-bold text-[var(--danger)]" onClick={() => void save(sheetDay, open.row, null)}>
                Clear
              </button>
            </div>
          )}
        </Sheet>
      )}
      {parent && filling && (
        <Sheet title="Fill the week" onClose={() => setFilling(false)}>
          {refreshing ? (
            <p role="status" className="muted">
              Reading the week.
            </p>
          ) : proposals.length > 0 ? (
            <>
              <ul className="card flex flex-col p-0">
                {proposals.map((p) => (
                  <li key={`${p.date}:${p.row}`} className="row px-4">
                    <span className="w-24 shrink-0 font-semibold max-[360px]:w-[88px] max-[360px]:text-[15px]">{dayLabel(p.date, today)}</span>
                    <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <span className="min-w-0 [overflow-wrap:anywhere]">{p.meal.food}</span>
                      {p.tag === "new" && <span className="pill pill-accent shrink-0">New</span>}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="muted text-sm">Only the empty rows are filled. Change any of them after.</p>
              <button type="button" className="btn btn-primary btn-lg" onClick={useFill}>
                Use these
              </button>
            </>
          ) : (
            <p className="muted">Every row has a meal.</p>
          )}
        </Sheet>
      )}
    </>
  );
}
