"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { dayLabel } from "@/lib/by-day";
import { ideaDays, ideaOnto, readPlan, type IdeaDay, type PlanMeal } from "@/lib/food/plan";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Sheet } from "./Sheet";

const NOT_SAVED = "Could not save the plan. Try again.";
/** The day tapped does not take the idea any more: since the page opened it took the idea, or filled up. */
const CHANGED = "That day changed. Pick again.";
/** The longest a tap waits for the plan to be read, ms. Slower, it says it could not save and saves nothing. */
const READ_MS = 10_000;

/**
 * "Plan it", on an idea's page, for a parent: one button that opens the plan's seven days.
 * A tap on a day adds the idea to it, after the meals it already holds (the whole day is
 * sent, as "This week's plan" sends it: subject_meal_plan_save), and goes to the plan. A day
 * that already holds the idea says "planned"; a day with no room says "full"; neither can be
 * tapped. A refusal stays here and says why, in the database's words or in this sheet's own.
 *
 * The save replaces the whole day, and this page may have been open a while (it is a recipe),
 * so the days the page was made with are only what the sheet lists. A tap reads the plan again
 * first, from the phone (the child's row, one light select), and the idea goes after the
 * meals the day holds in that reading: what the other parent planned there since the page
 * opened stays. The tapped day reads "Checking…" meanwhile, then "Saving…". If the day now
 * holds the idea or is full, nothing is saved, the sheet says the day changed and lists the
 * days as just read. If the reading fails, or has not answered within READ_MS, nothing is
 * saved and the sheet says so: nothing is ever saved from the page's own days. The seven days
 * stay the ones the page was made for (its date, from the server): past the home's midnight a
 * tap on the day that was today is refused by the database, in its own words.
 *
 * What is left is the time between that reading and the save: two calls, one after the other.
 * Closing it for good needs the database to refuse a day that changed, which
 * subject_meal_plan_save does not do. Only the plan is read again: whether the idea is held
 * is as the page read it, as it is for the idea chips on the plan.
 */
export function PlanIdea({
  subjectId,
  meal,
  today,
  days,
  perDay,
  toddler,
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
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      turn.current += 1;
    };
  }, []);

  /** The seven days as the database holds them now; null when the plan could not be read, not in time, or is not this child's. */
  async function readDays(): Promise<IdeaDay[] | null> {
    const stop = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The timer answers by itself: the client may wait on its sign-in before the request even leaves.
    const late = new Promise<null>((done) => {
      timer = setTimeout(() => {
        stop.abort();
        done(null);
      }, READ_MS);
    });
    const reading = (async () => {
      try {
        const { data, error } = await supabaseBrowser().from("care_subjects").select("id, settings").eq("id", subjectId).limit(1).abortSignal(stop.signal);
        const row = (data as { id: string; settings: unknown }[] | null)?.[0];
        if (error || !row || row.id !== subjectId) return null;
        return ideaDays(readPlan(row.settings, today, { recipeRows: true }), today, perDay, toddler, meal);
      } catch {
        return null;
      }
    })();
    const out = await Promise.race([reading, late]);
    clearTimeout(timer);
    return out;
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
    const now = await readDays();
    // The sheet was closed, or the page left, while the plan was read: this tap saves nothing.
    if (turn.current !== mine) return;
    if (now) setRead({ under, days: now });
    const next = now && ideaOnto(now, date, meal);
    if (!next) {
      setBusy(null);
      setRefused(now ? CHANGED : NOT_SAVED);
      return;
    }
    sending.current = true;
    setBusy({ date, step: "saving" });
    let message: string | null = NOT_SAVED;
    try {
      const { data, error } = await supabaseBrowser().rpc("subject_meal_plan_save", { p_subject_id: subjectId, p_days: { [date]: next } });
      const res = data as { ok: boolean; message?: string } | null;
      message = error || !res?.ok ? (res?.message ?? NOT_SAVED) : null;
    } catch {
      message = NOT_SAVED;
    }
    sending.current = false;
    if (gone.current) return;
    if (message) {
      setBusy(null);
      setRefused(message);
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
      <button type="button" className="btn btn-primary btn-lg" onClick={() => setOpen(true)}>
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
              const note = busy?.date === d.date ? (busy.step === "reading" ? "Checking…" : "Saving…") : d.state !== "free" ? d.state : null;
              return (
                <button key={d.date} type="button" className="btn flex w-full items-center justify-between gap-3" disabled={d.state !== "free" || busy !== null} onClick={() => void plan(d.date)}>
                  <span>{dayLabel(d.date, today)}</span>
                  {note && <span className="text-sm font-normal">{note}</span>}
                </button>
              );
            })}
          </div>
        </Sheet>
      )}
    </>
  );
}
