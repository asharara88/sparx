"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { dropPending, pendingKey, pendingSigns, type PendingSign } from "@/lib/food/watch-pending";
import { sendPending } from "@/lib/food/watch-send";

const time = (iso: string, tz: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso));

/**
 * Signs of the new-food watch kept on this phone (lib/food/watch-pending.ts), sent from a place
 * that is there whatever state the watch is in: Meals and Home, while the watch's switch is on.
 * A watch that lapsed or was seen meanwhile has no row and no sheet, and its kept sign is still
 * sent; the database takes it while its moment is inside the watch. On Meals (`notices`) a sign
 * that waits, or that was refused, is said in one line, the sheet's own words; Home sends only, and
 * leaves a refused sign kept for Meals to say. Sends again when the phone comes back online.
 */
export function WatchPending({ subjectId, tz, notices = false }: { subjectId: string; tz: string; notices?: boolean }) {
  const router = useRouter();
  const [shown, setShown] = useState<{ p: PendingSign; state: "waiting" | "lost" }[]>([]);

  useEffect(() => {
    let live = true;
    const run = async () => {
      const kept = pendingSigns(subjectId);
      if (kept.length === 0) return;
      if (live) setShown(kept.map((p) => ({ p, state: "waiting" as const })));
      let sent = false;
      for (const p of kept) {
        const r = await sendPending(p);
        if (r === "ok") sent = true;
        if (!live) continue;
        const k = pendingKey(p);
        setShown((all) => (r === "ok" ? all.filter((x) => pendingKey(x.p) !== k) : all.map((x) => (pendingKey(x.p) === k && r === "refused" ? { ...x, state: "lost" } : x))));
      }
      if (sent && live) router.refresh();
    };
    void run();
    const online = () => void run();
    window.addEventListener("online", online);
    return () => {
      live = false;
      window.removeEventListener("online", online);
    };
  }, [subjectId, router]);

  if (!notices || shown.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {shown.map(({ p, state }) => (
        <p key={pendingKey(p)} className="notice notice-warn text-sm" role="status">
          {state === "waiting" ? `Not sent yet: ${p.short}, seen ${time(p.at, tz)}.` : `A sign seen ${time(p.at, tz)} was not saved. Add it on the meal: open it in the day's list, Edit.`}
          {state === "lost" && (
            <button type="button" className="btn mt-2" onClick={() => { dropPending(p); setShown((all) => all.filter((x) => pendingKey(x.p) !== pendingKey(p))); }}>
              Close
            </button>
          )}
        </p>
      ))}
    </div>
  );
}
