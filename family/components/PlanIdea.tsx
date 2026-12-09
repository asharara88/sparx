"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { dayLabel } from "@/lib/by-day";
import { ideaDays, ideaOnto, readOf, type IdeaDay, type PlanMeal } from "@/lib/food/plan";
import { planNow } from "@/lib/meal-plan-now";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Sheet } from "./Sheet";

const NOT_SAVED = "Could not save the plan. Try again.";
/** The day tapped does not take the idea any more: since the page opened it took the idea, or filled up. */
const CHANGED = "That day changed. Pick again.";

/**
 * "Plan it", on an idea's page, for a parent: one button that opens the plan's seven days.
 * A tap on a day adds the idea to it, after the meals it already holds (the whole day is
 * sent, as "This week's plan" sends it: subject_meal_plan_save), and goes to the plan. A day
 * that already holds the idea says "planned"; a day with no room says "full"; for a first taste
 * of an allergen (`first`), a day within three days of another first taste says "too soon",
 * and one line under the days says why; none of them can be
 * tapped. A refusal stays here and says why, in the database's words or in this sheet's own.
 *
 * The save replaces the whole day, and this page may have been open a while (it is a recipe),
 * so the days the page was made with are only what the sheet lists. A tap reads the plan again
 * first, from the phone (the child's row, one light select), and the idea goes after the
 * meals the day holds in that reading: what the other parent planned there since the page
 * opened stays. The tapped day reads "Checking…" meanwhile, then "Saving…". If the day now
 * holds the idea or is full, nothing is saved, the sheet says the day changed and lists the
 * days as just read. If the reading fails, or has not answered within 10 seconds (lib/meal-plan-now.ts), nothing is
 * saved and the sheet says so: nothing is ever saved from the page's own days. The seven days
 * stay the ones the page was made for (its date, from the server): past the home's midnight a
 * tap on the day that was today is refused by the database, in its own words.
 *
 * The save carries the day tapped as that reading held it (lib/food/plan.ts `readOf`), and the
 * database compares it with what it holds under its lock (migration 7095): if the other
 * parent's save landed in the moment between the reading and this one, nothing is stored, the
 * sheet says the day changed and reads the days again to list them. Only the plan is read
 * again: whether the idea is held is as the page read it, as it is for the idea chips on the plan.
 *
 * For a first taste the days that are too soon were worked out on the server from the week the
 * page read, so the whole week counts, not only the day tapped. If the week read again differs
 * at all from the page's, nothing is saved, the sheet says the day changed and the page is asked
 * again (the phone's own check: the page's days are tidied for the screen, and the database
 * compares a day only as it is stored). And the save carries all seven days as that reading held
 * them, so the database refuses it if any of them changed in the moment since; the page is
 * asked again then too.
 *
 * The days that are too soon also come from her log, which another phone may have added a first
 * taste to since this page was made (a recipe stays open a while). So for a first taste the page
 * is asked again as the sheet opens (her log is read on the server), and no day can be tapped
 * until it has answered. What is logged while the sheet stays open is not seen until it is
 * opened again; with no signal nothing is asked, and nothing can be saved either.
 */
export function PlanIdea({
  subjectId,
  meal,
  today,
  days,
  perDay,
  toddler,
  first,
}: {
  subjectId: string;
  /** The idea as the plan stores it (lib/food/guide.ts `mealOfRecipe`). */
  meal: PlanMeal;
  /** The home's date when the page was made, and the seven days as the page read them (lib/food/plan.ts `ideaDays`). */
  today: string;
  days: IdeaDay[];
  /** The plan's rows a day at her age, and whether they carry meal words: what `ideaDays` lays a week out with. */
  perDay: number;
  toddler: boolean;
  /** Only for a first taste of an allergen: the days too close to another first taste (lib/food/guide.ts `gapDays`), and the line that says why (`IDEA_GAP`, health text: docs/HEALTH_CLAIMS.md). */
  first?: { wait: string[]; why: string };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // The day whose tap is out, and whether the plan is being read for it or the save is out.
  const [busy, setBusy] = useState<{ date: string; step: "reading" | "saving" } | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  // The days as a tap last read them, shown in place of the page's own until the page brings newer ones.
  const [read, setRead] = useState<{ under: IdeaDay[]; days: IdeaDay[] } | null>(null);
  const shown = read && read.under === days ? read.days : days;
  // Counts taps, closings and leaving the page: a reading that comes back under another count was dropped.
  const turn = useRef(0);
  // A save is out: it cannot be taken back.
  const sending = useRef(false);
  // The page is gone (the phone's back, a link): a save that answers after it moves nobody anywhere.
  const gone = useRef(false);
  // For a first taste: the page, and her log with it, is being read again since the sheet opened.
  const [refreshing, startRefresh] = useTransition();
  const openSheet = () => {
    setOpen(true);
    if (first && !(typeof navigator !== "undefined" && navigator.onLine === false)) startRefresh(() => router.refresh());
  };
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      turn.current += 1;
    };
  }, []);

  /**
   * The seven days as the database holds them now, and the row's settings they were read from
   * (what the save sends back); null when the plan could not be read, not in time, or is not this child's.
   */
  async function readDays(): Promise<{ days: IdeaDay[]; settings: unknown } | null> {
    const reading = await planNow(subjectId, today, true);
    return reading && { days: ideaDays(reading.plan, today, perDay, toddler, meal), settings: reading.settings };
  }

  async function plan(date: string) {
    setRefused(null);
    // No signal: nothing is asked and nothing is sent.
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setRefused(NOT_SAVED);
      return;
    }
    const mine = ++turn.current;
    const under = days;
    setBusy({ date, step: "reading" });
    const reading = await readDays();
    // The sheet was closed, or the page left, while the plan was read: this tap saves nothing.
    if (turn.current !== mine) return;
    const now = reading?.days ?? null;
    if (now) setRead({ under, days: now });
    // A first taste: the gap was worked out from the week the page read, so a week that changed since is asked again, not saved onto.
    const stale = !!first && !!now && JSON.stringify(now.map((d) => d.meals)) !== JSON.stringify(days.map((d) => d.meals));
    const next = now && !stale && ideaOnto(now, date, meal);
    if (!reading || !next) {
      setBusy(null);
      setRefused(now ? CHANGED : NOT_SAVED);
      if (stale) router.refresh();
      return;
    }
    sending.current = true;
    setBusy({ date, step: "saving" });
    let message: string | null = NOT_SAVED;
    let changed = false;
    try {
      // What was read: the day tapped; for a first taste the whole week, which it was placed by.
      const { data, error } = await supabaseBrowser().rpc("subject_meal_plan_save", { p_subject_id: subjectId, p_days: { [date]: next }, p_read: readOf(reading.settings, first ? reading.days.map((d) => d.date) : [date]) });
      const res = data as { ok: boolean; message?: string; error?: string } | null;
      changed = !error && res?.error === "changed";
      message = error || !res?.ok ? (changed ? CHANGED : (res?.message ?? NOT_SAVED)) : null;
    } catch {
      message = NOT_SAVED;
    }
    sending.current = false;
    if (gone.current) return;
    if (message) {
      setBusy(null);
      setRefused(message);
      // The day changed in the moment between the reading and the save: the days are read again,
      // so the sheet lists them as they are now. Dropped if the sheet is closed or tapped meanwhile.
      if (changed && turn.current === mine) {
        // For a first taste the days that are too soon are the page's: it works them out again.
        if (first) router.refresh();
        const again = await readDays();
        if (again && turn.current === mine && !gone.current) setRead({ under, days: again.days });
      }
      return;
    }
    router.push("/baby/meals/plan");
    router.refresh();
  }

  function close() {
    // A tap still waiting for its reading is dropped and saves nothing. A save already sent
    // cannot be taken back: the days stay off until it answers, here or in the sheet reopened.
    if (!sending.current) {
      turn.current += 1;
      setBusy(null);
    }
    setRefused(null);
    setOpen(false);
  }

  return (
    <>
      <button type="button" className="btn btn-primary btn-lg" onClick={openSheet}>
        Plan it
      </button>
      {open && (
        <Sheet title="Which day?" onClose={close}>
          {refused && (
            <p role="alert" className="notice notice-warn text-sm">
              {refused}
            </p>
          )}
          <div className="flex flex-col gap-2">
            {shown.map((d) => {
              // The day tapped says what its tap is doing, where "planned" and "full" stand.
              const soon = d.state === "free" && !!first?.wait.includes(d.date);
              const note = busy?.date === d.date ? (busy.step === "reading" ? "Checking…" : "Saving…") : d.state !== "free" ? d.state : soon ? "too soon" : null;
              return (
                <button key={d.date} type="button" className="btn flex w-full items-center justify-between gap-3" disabled={d.state !== "free" || soon || busy !== null || refreshing} onClick={() => void plan(d.date)}>
                  <span>{dayLabel(d.date, today)}</span>
                  {note && <span className="text-sm font-normal">{note}</span>}
                </button>
              );
            })}
          </div>
          {first && shown.some((d) => d.state === "free" && first.wait.includes(d.date)) && <p className="muted text-sm">{first.why}</p>}
        </Sheet>
      )}
    </>
  );
}
