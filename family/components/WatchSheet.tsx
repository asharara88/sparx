"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Sheet } from "./Sheet";
import { Icon } from "./Icon";
import type { SignRow, WatchView } from "@/lib/food/watch";
import { dropPending, keepPending, pendingKey, pendingSigns, type PendingSign } from "@/lib/food/watch-pending";
import { sendPending } from "@/lib/food/watch-send";

/**
 * The new-food watch's sheet (DESIGN.md, Feeding; docs/HEALTH_CLAIMS.md P30 to P34): every line
 * comes from the server in `view` (lib/food/guide.ts `watchSheet`); this file hard-codes no
 * health text, only the words of saving.
 *
 * A tick ("Nothing seen") closes the sheet at once and the call runs behind it; a refusal opens
 * it again with the reason. A sign waits for the server (the one exception to "never wait" the
 * watch makes, DESIGN rule 9): it is kept on the phone first (lib/food/watch-pending.ts), the
 * button reads "Saving…", and the after-sign state is drawn only on `ok`. A live tap sends no
 * time (the database's clock is the sign's moment, whatever the phone's clock says); a sign sent
 * later from the phone carries the moment it was tapped. `onSigned` keeps the sheet on screen
 * after a sign (WatchRow puts the watch in the address before the refresh).
 */

type Result = { ok?: boolean; error?: string; message?: string; noted?: boolean } | null;

const time = (iso: string, tz: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso));



export function WatchSheet({ view, onClose, notice, onSigned }: { view: WatchView; onClose: (ticked?: boolean) => void; /** A refusal to show at the top when the sheet opens again after a tick. */ notice?: string | null; /** After a sign is saved: bring the server's after-sign state without losing the sheet. */ onSigned?: () => void }) {
  const router = useRouter();
  const [picked, setPicked] = useState<SignRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(notice ?? null);
  // The after-sign state before the page's refresh brings the server's own.
  const [signed, setSigned] = useState<{ short: string; value: string; at: string } | null>(null);
  const [undoUntil, setUndoUntil] = useState<number | null>(view.undo ? view.undo.saved + 30_000 : null);
  const [pending, setPending] = useState<{ p: PendingSign; state: "sending" | "lost" }[]>([]);
  const [marking, setMarking] = useState(false);

  // A sign still on this phone is sent when the sheet opens (rule 21a).
  useEffect(() => {
    const kept = pendingSigns(view.subjectId);
    if (kept.length === 0) return;
    setPending(kept.map((p) => ({ p, state: "sending" })));
    void (async () => {
      for (const p of kept) {
        const r = await sendPending(p);
        const k = pendingKey(p);
        setPending((all) => (r === "ok" ? all.filter((x) => pendingKey(x.p) !== k) : all.map((x) => (pendingKey(x.p) === k && r === "refused" ? { ...x, state: "lost" } : x))));
        if (r === "ok") router.refresh();
      }
    })();
  }, [view.subjectId, router]);

  useEffect(() => {
    if (!undoUntil) return;
    const t = setTimeout(() => setUndoUntil(null), Math.max(0, undoUntil - Date.now()));
    return () => clearTimeout(t);
  }, [undoUntil]);

  const seen = view.seen || signed;
  const call = async (args: Record<string, unknown>): Promise<Result | "offline"> => {
    try {
      const { data, error } = await supabaseBrowser().rpc("subject_food_watch_mark", { p_subject_id: view.subjectId, ...args });
      if (error) return "offline";
      return data as Result;
    } catch {
      return "offline";
    }
  };

  // The sheet closes at once and the call runs behind it (WatchRow): a refusal opens it again.
  const tick = () => onClose(true);

  const sign = async (row: SignRow) => {
    // The phone's moment is kept for a send later; the live call sends none, so a phone clock
    // set wrong cannot have the sign refused (the database's clock is the moment).
    // "Try again" after a save that did not reach the database sends the sign already kept, with
    // its first moment, once (sendPending): a new copy each tap would save one sign twice.
    const kept = pendingSigns(view.subjectId).find((k) => k.mealId === view.signMealId && k.row === row.id);
    setSaving(true);
    setErr(null);
    if (kept) {
      const sent = await sendPending(kept);
      setSaving(false);
      if (sent === "ok") {
        setPicked(null);
        setSigned({ short: kept.short, value: kept.value, at: kept.at });
        setUndoUntil(Date.now() + 30_000);
        for (const k of pendingSigns(view.subjectId)) void sendPending(k);
        if (onSigned) onSigned();
        else router.refresh();
      } else if (sent === "refused") {
        dropPending(kept);
        setErr("This sign was not saved.");
      } else setErr("Not saved yet. It is kept on this phone and sent when you are online.");
      return;
    }
    const at = new Date().toISOString();
    const p: PendingSign = { mealId: view.signMealId, subjectId: view.subjectId, value: row.value, short: row.short, row: row.id, at };
    keepPending(p);
    const r = await call({ p_meal_id: view.signMealId, p_what: "sign", p_value: row.value, p_note: row.short, p_at: null });
    setSaving(false);
    if (r !== "offline" && r?.ok) {
      dropPending(p);
      setPicked(null);
      setSigned({ short: row.short, value: row.value, at });
      setUndoUntil(Date.now() + 30_000);
      // Signs kept from before, now that the phone is online: each once, with its own moment.
      for (const k of pendingSigns(view.subjectId)) void sendPending(k);
      if (onSigned) onSigned();
      else router.refresh();
      return;
    }
    if (r !== "offline" && r?.message) {
      // Refused for good: the phone's copy would only be refused again.
      dropPending(p);
      setErr(r.message);
    } else setErr("Not saved yet. It is kept on this phone and sent when you are online.");
  };

  const undo = async () => {
    const r = await call({ p_meal_id: view.signMealId, p_what: "unsign" });
    if (r !== "offline" && r?.ok) {
      setSigned(null);
      setUndoUntil(null);
      router.refresh();
    } else setErr(r !== "offline" && r?.message ? r.message : "Not saved. Try again when you are online.");
  };

  const mark = async () => {
    setMarking(true);
    const r = await call({ p_meal_id: view.id, p_what: "watched", p_keys: view.keys });
    setMarking(false);
    if (r !== "offline" && r?.ok) {
      router.refresh();
      onClose();
    } else setErr(r !== "offline" && r?.message ? r.message : "Not saved. Try again when you are online.");
  };

  const signRow = (row: SignRow) => {
    const on = picked?.id === row.id;
    return (
      <li key={row.id} className={`rounded-xl border ${on ? "border-[var(--ink)]" : "border-transparent"}`}>
        <button type="button" className="w-full px-2 py-2 text-left" disabled={saving} aria-pressed={on} onClick={() => setPicked(on ? null : row)}>
          {row.text}
        </button>
        {on && (
          <div className="flex gap-2 px-2 pb-2">
            <button type="button" className="btn btn-primary flex-1" disabled={saving} onClick={() => void sign(row)}>
              {saving ? "Saving…" : err ? "Try again" : `Save as ${row.short}`}
            </button>
            <button type="button" className="btn" disabled={saving} onClick={() => { setPicked(null); setErr(null); }}>
              Cancel
            </button>
          </div>
        )}
      </li>
    );
  };

  const rows = view.signs ? (
    <>
      <h3 className="section-title px-0">{seen ? view.after.anything : view.signs.firstHeading}</h3>
      <ul className="flex flex-col">{view.signs.first.map(signRow)}</ul>
      {!seen && <h3 className="section-title px-0">{view.signs.laterHeading}</h3>}
      <ul className="flex flex-col">{[...view.signs.later, view.signs.other].map(signRow)}</ul>
    </>
  ) : null;

  const ambulance = (
    <>
      {view.tel ? (
        <a href={`tel:${view.tel}`} className="notice notice-danger font-semibold no-underline">{view.ambulance}</a>
      ) : (
        <p className="notice notice-danger font-semibold">{view.ambulance}</p>
      )}
      <Link prefetch={false} href="/baby/emergency" className="flex items-center gap-2 px-1 no-underline">
        <Icon name="bell" size={18} /> <span className="flex-1 font-semibold">Emergency</span> <Icon name="forward" size={18} />
      </Link>
    </>
  );

  // The stricter line: a first-2-hours sign within 2 hours of the first meal of any watch live with this one, or the server says two signs came together.
  const strict = view.seen?.strict || (!!signed && view.after.firstShorts.includes(signed.short) && view.t0s.some((t) => Date.parse(signed.at) >= t && Date.parse(signed.at) <= t + 2 * 3_600_000));
  const again = view.seen?.again || signed?.short === view.after.againShort;
  // Until the refresh brings the server's line: the sign's reaction, with the watch's words ("Rash after banana, today").
  const word = signed ? (signed.value === "Other" ? "A reaction" : signed.value) : "";
  const localLine = signed ? `${view.foodsLine.startsWith("while") ? `${word}, ${view.foodsLine}` : `${word} ${view.foodsLine}`}, today` : "";

  return (
    <Sheet title={view.title} onClose={() => onClose()}>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
        <p className="muted text-sm">{view.dayLine}</p>
        {/* The ambulance line first, above every notice (DESIGN.md, Feeding). */}
        {ambulance}
        {err && <p className="notice notice-warn text-sm" role="alert">{err}</p>}
        {pending.map(({ p, state }) => (
          <p key={pendingKey(p)} className="notice notice-warn text-sm" role="status">
            {state === "sending" ? `Not sent yet: ${p.short}, seen ${time(p.at, view.tz)}. Sending…` : `A sign seen ${time(p.at, view.tz)} was not saved. Add it on the meal: open it in the day's list, Edit.`}
            {state === "lost" && (
              <button type="button" className="btn mt-2" onClick={() => { dropPending(p); setPending((all) => all.filter((x) => pendingKey(x.p) !== pendingKey(p))); }}>
                Close
              </button>
            )}
          </p>
        ))}
        {seen ? (
          <>
            {strict && <p className="font-semibold">{view.after.strict}</p>}
            <p className="font-semibold">{view.seen?.line ?? localLine}</p>
            {again && <p>{view.after.again}</p>}
            {!strict && <p>{view.after.stop}</p>}
            {rows}
          </>
        ) : (
          <>
            {view.twoFoods && <p className="text-sm">{view.twoFoods}</p>}
            {rows}
            {view.missed && <p className="text-sm">{view.missed}</p>}
            {view.also && (
              <Link prefetch={false} href={`/baby/meals?watch=${view.also.id}`} replace className="text-sm font-semibold no-underline">
                {view.also.words} ›
              </Link>
            )}
            {view.lastTick && <p className="muted text-sm">{view.lastTick}</p>}
          </>
        )}
        <p className="muted text-xs">{view.reader}</p>
      </div>
      <div className="sticky bottom-0 flex flex-col gap-2 bg-[var(--bg)] pt-2">
        {seen ? (
          undoUntil && (
            <button type="button" className="btn" onClick={() => void undo()}>
              Undo
            </button>
          )
        ) : view.foot.kind === "tick" ? (
          <button type="button" className="btn btn-primary" disabled={!!picked || saving} onClick={tick}>
            Nothing seen
          </button>
        ) : view.foot.kind === "words" ? (
          <p className="muted text-sm">{view.foot.words}</p>
        ) : view.foot.kind === "ready" ? (
          <>
            <p className="font-semibold">{view.foot.words}</p>
            <p className="text-sm">{view.foot.note}</p>
            {view.foot.mark && (
              <button type="button" className="btn btn-primary" disabled={marking} onClick={() => void mark()}>
                {marking ? "Saving…" : "Mark as watched"}
              </button>
            )}
          </>
        ) : null}
      </div>
    </Sheet>
  );
}
