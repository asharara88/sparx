"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { PlanMeal } from "@/lib/food/plan";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Sheet } from "./Sheet";

/** One of the plan's seven days, as an idea's page sees it: its meals as stored, and whether it takes this idea. */
export type IdeaDay = { date: string; label: string; meals: PlanMeal[]; state: "free" | "planned" | "full" };

const NOT_SAVED = "Could not save the plan. Try again.";

/**
 * "Plan it", on an idea's page, for a parent: one button that opens the plan's seven days.
 * A tap on a day adds the idea to it, after the meals it already holds (the whole day is
 * sent, as "This week's plan" sends it: subject_meal_plan_save), and goes to the plan. A day
 * that already holds the idea says "planned"; a day with no room says "full"; neither can be
 * tapped. A refusal stays here and says why in the database's words.
 */
export function PlanIdea({ subjectId, meal, days }: { subjectId: string; meal: PlanMeal; days: IdeaDay[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  async function plan(day: IdeaDay) {
    setBusy(day.date);
    setRefused(null);
    let message: string | null = NOT_SAVED;
    try {
      const { data, error } = await supabaseBrowser().rpc("subject_meal_plan_save", { p_subject_id: subjectId, p_days: { [day.date]: [...day.meals, meal] } });
      const res = data as { ok: boolean; message?: string } | null;
      message = error || !res?.ok ? (res?.message ?? NOT_SAVED) : null;
    } catch {
      message = NOT_SAVED;
    }
    if (message) {
      setBusy(null);
      setRefused(message);
      return;
    }
    router.push("/baby/meals/plan");
    router.refresh();
  }

  return (
    <>
      <button type="button" className="btn btn-primary btn-lg" onClick={() => setOpen(true)}>
        Plan it
      </button>
      {open && (
        <Sheet title="Which day?" onClose={() => setOpen(false)}>
          {refused && (
            <p role="alert" className="notice notice-warn text-sm">
              {refused}
            </p>
          )}
          <div className="flex flex-col gap-2">
            {days.map((d) => (
              <button key={d.date} type="button" className="btn flex w-full items-center justify-between gap-3" disabled={d.state !== "free" || busy !== null} onClick={() => void plan(d)}>
                <span>{d.label}</span>
                {d.state !== "free" && <span className="text-sm font-normal">{d.state}</span>}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
