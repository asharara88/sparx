"use client";
import { useRef, useState, type ComponentType } from "react";
import type { AskChange, PlanAsk } from "@/lib/food/ask-types";
import { sheetLoadFailed } from "@/lib/food/ask-take";
import { Icon } from "./Icon";
import type { MealPlanAskSheetProps } from "./MealPlanAskSheet";

/**
 * "Change the week" on This week's plan (DESIGN.md, "Feeding"): one quiet button under "Fill the
 * week", with the helper's sparkles, as Calendar's "Draft next week". It carries
 * `data-own-helper`, so the round helper button leaves this screen (app/globals.css): one helper
 * door here, the one that can change the plan. The sheet is loaded on the first tap, so the
 * plan's own JavaScript does not grow. Imports no rule of lib/food: the page worked them out.
 */
export function MealPlanAsk({ ask, timezone, busy, onTake }: { ask: PlanAsk; timezone: string; busy: boolean; onTake: (days: AskChange[], asOf: string) => Promise<void> }) {
  const [Sheet, setSheet] = useState<ComponentType<MealPlanAskSheetProps> | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  // When the sheet's code does not load (no signal, or a new version of the app went out while this page stayed open), one line says so.
  const [line, setLine] = useState<string | null>(null);
  const failed = useRef(false);
  const go = () => {
    if (Sheet) return setOpen(true);
    setLoading(true);
    setLine(null);
    import("./MealPlanAskSheet")
      .then((m) => {
        setSheet(() => m.MealPlanAskSheet);
        setOpen(true);
      })
      .catch(() => {
        const next = sheetLoadFailed(!(typeof navigator !== "undefined" && navigator.onLine === false), failed.current);
        if (next === "reload") return window.location.reload();
        if (next.line !== "No connection.") failed.current = true;
        setLine(next.line);
      })
      .finally(() => setLoading(false));
  };
  return (
    <>
      <button type="button" className="btn btn-ghost w-full" data-own-helper="" disabled={busy || loading} onClick={go}>
        <Icon name="sparkles" size={18} />
        Change the week
      </button>
      {line && (
        <p role="alert" className="notice notice-warn text-sm">
          {line}
        </p>
      )}
      {open && Sheet && (
        <Sheet
          ask={ask}
          timezone={timezone}
          onClose={() => setOpen(false)}
          onTake={(days, asOf) => {
            setOpen(false);
            void onTake(days, asOf);
          }}
        />
      )}
    </>
  );
}
