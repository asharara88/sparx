"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { WatchView } from "@/lib/food/watch";
import { pendingSigns } from "@/lib/food/watch-pending";
import { sendPending, WatchSheet } from "./WatchSheet";

/**
 * The new-food watch's one row on Meals' card (components/FoodDay.tsx `watch`): its words from
 * the server ("Watching banana · day 2 of 3"), an amber dot while a check is open, and the sheet
 * behind it. With no `line` it draws only the sheet (a seen watch opened from Home's link).
 * On mount it sends a sign still kept on this phone (rule 21a of the watch).
 * `open`: the page was opened at this watch (`?watch=`); `home`: a close goes back to Home.
 */
export function WatchRow({ line, due, view, open: startOpen = false, home = false }: { line: string | null; due: boolean; view: WatchView; open?: boolean; home?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [notice, setNotice] = useState<string | null>(null);
  const [ticked, setTicked] = useState(false);

  useEffect(() => {
    if (startOpen) return; // the sheet sends them itself
    const kept = pendingSigns(view.subjectId);
    if (kept.length === 0) return;
    void (async () => {
      let sent = false;
      for (const p of kept) if ((await sendPending(p)) === "ok") sent = true;
      if (sent) router.refresh();
    })();
  }, [view.subjectId, startOpen, router]);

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
      {open && <WatchSheet view={view} onClose={close} notice={notice} />}
    </>
  );
}
