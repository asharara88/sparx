"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { OngoingEntry } from "@/lib/types";
import { supabaseBrowser } from "@/lib/supabase/client";
import { endOrQueue, mergeOngoing, newClientId, onQueueChange, readQueueFor, sendOrQueue, type QueuedOp } from "@/lib/offline";
import { fmtTime } from "@/lib/time";
import { Icon } from "@/components/Icon";
import { WhenChips } from "@/components/WhenChips";
import { SavedTick } from "@/components/SavedTick";
import { queuedName } from "@/lib/names";
import { NOW, type When, whenToIso, isEarlier } from "@/lib/when";
import { fromLocalInput } from "@/lib/time";

/** The home-screen shortcut: one big button that starts or ends the child's sleep. */
export function QuickSleep({ subjectId, typeId, asleep: serverAsleep, timezone, childName = null }: { subjectId: string; typeId: string; asleep: OngoingEntry | null; timezone: string; /** Two or more children only: kept with an entry saved on the phone. */ childName?: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [whenBad, setWhenBad] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // Counts the saves that worked: the tick beside the words plays once for each (SavedTick).
  const [tick, setTick] = useState(0);
  const [when, setWhen] = useState<When>(NOW);
  // A sleep started with no signal is still on this phone; it counts as asleep.
  const [queue, setQueue] = useState<QueuedOp[]>([]);
  useEffect(() => {
    const sb = supabaseBrowser();
    const load = () => void readQueueFor(sb).then(setQueue);
    load();
    return onQueueChange(load);
  }, []);
  const asleep = mergeOngoing(serverAsleep ? [serverAsleep] : [], subjectId, queue).find((e) => e.type_id === typeId) ?? null;

  async function go() {
    setMsg(null);
    setTick(0);
    const sb = supabaseBrowser();
    const at = whenToIso(when, Date.now(), (l) => fromLocalInput(l, timezone));
    if (asleep && Date.parse(at) < Date.parse(asleep.occurred_at)) {
      return setMsg(`That is before the sleep started at ${fmtTime(asleep.occurred_at, timezone)}. Pick a later time.`);
    }
    setBusy(true);
    const r = asleep
      ? await endOrQueue(sb, asleep.id, at)
      : await sendOrQueue(sb, { client_id: newClientId(), subject_id: subjectId, type_id: typeId, occurred_at: at, ended_at: null, payload: {}, note: null, ...queuedName(childName) });
    setBusy(false);
    if (r.status === "error") {
      setTick(0); // never a tick beside a refusal, whatever an earlier tap set
      return setMsg(r.message);
    }
    const base = `${asleep ? "Woke up, saved" : "Sleep started"}${isEarlier(when) ? ` as of ${fmtTime(at, timezone)}` : ""}.`;
    setMsg(r.status === "queued" ? `${base} Saved on this phone; it will send when back online.` : base);
    setTick(Date.now());
    setWhen(NOW);
    router.refresh();
  }
  return (
    <div className="flex flex-col gap-3">
      {/* The same round now button as Home's Sleep sheet (DESIGN.md, "Big timer"). */}
      <div className="flex justify-center">
        <button type="button" className="big-timer tint-sleep" disabled={busy || whenBad} onClick={() => void go()}>
          <Icon name={asleep ? "sun" : "zzz"} size={30} />
          <span>{asleep ? (isEarlier(when) ? "Woke up earlier" : "Woke up now") : isEarlier(when) ? "Asleep earlier" : "Asleep now"}</span>
          {asleep && <span className="big-timer-sub">since {fmtTime(asleep.occurred_at, timezone)}</span>}
        </button>
      </div>
      <WhenChips value={when} onChange={setWhen} onValid={(ok) => setWhenBad(!ok)} timezone={timezone} disabled={busy} label={asleep ? "Woke up" : "Fell asleep"} />
      {msg && (
        <p role="status" className="notice notice-ok flex items-center justify-center gap-2 text-center font-semibold">
          {tick > 0 && <SavedTick key={tick} />}
          <span>{msg}</span>
        </p>
      )}
    </div>
  );
}
