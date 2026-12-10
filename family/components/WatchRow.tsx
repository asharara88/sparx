"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { WatchView } from "@/lib/food/watch";
// The sheet loads when it opens, not with Meals: Meals' JavaScript budget (scripts/speed-check.mjs).
const WatchSheet = dynamic(() => import("./WatchSheet").then((m) => m.WatchSheet), { ssr: false });

/**
 * The new-food watch's one row on Meals' card (components/FoodDay.tsx `watch`): its words from
 * the server ("Watching banana · day 2 of 3"), an amber dot while a check is open, and the sheet
 * behind it. With no `line` it draws only the sheet (a seen watch opened from Home's link).
 * Signs kept on this phone are sent by components/WatchPending.tsx, there whatever the watch's state.
 * `open`: the page was opened at this watch (`?watch=`); `home`: a close goes back to Home.
 * After a sign the watch is seen and leaves the row (lib/food/watch.ts `pickWatch`): the sheet
 * stays open because the address then names this watch, and the page draws its sheet from it.
 * The page keys each row by its watch, so another watch's row is never this one's sheet.
 */
export function WatchRow({ line, due, view, open: startOpen = false, home = false }: { line: string | null; due: boolean; view: WatchView; open?: boolean; home?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [notice, setNotice] = useState<string | null>(null);
  const [ticked, setTicked] = useState(false);

  const leave = () => {
    if (home) router.push("/");
    else if (startOpen) router.replace("/baby/meals", { scroll: false });
  };

  const close = (tick?: boolean) => {
    setOpen(false);
    if (!tick) {
      leave();
      return;
    }
    setTicked(true);
    setNotice(null);
    void (async () => {
      let msg: string | null = null;
      try {
        const { data, error } = await supabaseBrowser().rpc("subject_food_watch_mark", { p_subject_id: view.subjectId, p_meal_id: view.id, p_what: "nothing" });
        const r = data as { ok?: boolean; message?: string } | null;
        if (error || !r?.ok) msg = r?.message ?? "Not saved. Try again when you are online.";
      } catch {
        msg = "Not saved. Try again when you are online.";
      }
      setTicked(false);
      if (msg) {
        setNotice(msg);
        setOpen(true);
      } else {
        router.refresh();
        leave();
      }
    })();
  };

  return (
    <>
      {line && (
        <button type="button" className="flex items-center gap-2 text-left text-sm font-semibold" onClick={() => { setNotice(null); setOpen(true); }}>
          {due && !ticked && <span aria-hidden className="inline-block h-2 w-2 shrink-0 rounded-full bg-[var(--warn)]" />}
          <span className="min-w-0 flex-1">{line}</span>
        </button>
      )}
      {open && <WatchSheet view={view} onClose={close} notice={notice} onSigned={startOpen ? undefined : () => router.replace(`/baby/meals?watch=${encodeURIComponent(view.id)}`, { scroll: false })} />}
    </>
  );
}
