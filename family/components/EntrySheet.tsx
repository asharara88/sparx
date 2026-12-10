"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { EntryRow, EntryType, FieldDef } from "@/lib/types";
import { useMe } from "@/lib/me-context";
import { supabaseBrowser } from "@/lib/supabase/client";
import { fmtDuration, fmtTime, fromLocalInput, toLocalInput } from "@/lib/time";
import { NAP_LENGTHS } from "@/lib/backlog";
import { reactionTime } from "@/lib/food/log";
import { CheerButton } from "./CheerButton";
import { Sheet } from "./Sheet";
import { TimeBox } from "./TimeBox";

const FEED_LENGTHS = [5, 10, 15, 20, 30] as const;

/**
 * Tap an entry, change it in place (DESIGN.md, "Edit an entry"; Huckleberry's edit path):
 * when it started (the phone's own time picker), when it ended as clock-time chips, its
 * choices and amounts as chips, Save, and Delete in the same sheet. A note or a photo is
 * on the full form behind "All details".
 */
export function EntrySheet({ entry, type, timezone, canEdit, canDelete, onClose }: { entry: EntryRow; type: EntryType | undefined; timezone: string; canEdit: boolean; canDelete: boolean; onClose: () => void }) {
  const me = useMe();
  const router = useRouter();
  const flags = me.member as unknown as Record<string, unknown>;
  const [start, setStart] = useState(toLocalInput(entry.occurred_at, timezone));
  const [end, setEnd] = useState(entry.ended_at ? toLocalInput(entry.ended_at, timezone) : "");
  const [payload, setPayload] = useState<Record<string, unknown>>(entry.payload ?? {});
  const [confirmDelete, setConfirmDelete] = useState(false);
  // The time a watch's sign was seen, when the meal holds one ("Wed 02:00", the home's time).
  const seenIso = reactionTime(entry.payload ?? {}, entry.occurred_at, Date.now());
  const seenAt = seenIso !== entry.occurred_at ? `${new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: timezone }).format(new Date(seenIso))} ${fmtTime(seenIso, timezone)}` : null;
  // A typed time still being typed, or refused (later than now): Save waits for a real one.
  const [badStart, setBadStart] = useState(false);
  const [badEnd, setBadEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const startMs = Date.parse(fromLocalInput(start, timezone));
  const endMs = end ? Date.parse(fromLocalInput(end, timezone)) : null;
  const lastedMin = endMs != null ? Math.round((endMs - startMs) / 60_000) : null;
  // An end applies to timers (a sleep, a breastfeed), never to a bottle logged with its end at
  // its start. A bottle changed to Breast becomes one, and must be given its end. A type that
  // was switched off is not in the list: the entry's own end says whether it is a timer.
  const wasBottle = entry.payload?.method === "Bottle";
  const hasEnd = type ? type.has_end : !!entry.ended_at;
  const timed = hasEnd && (!!entry.ended_at ? Date.parse(entry.ended_at) - Date.parse(entry.occurred_at) >= 60_000 || wasBottle : true) && payload.method !== "Bottle";
  const lengths = entry.type_id === "lana.sleep" ? NAP_LENGTHS : FEED_LENGTHS;
  const endChoices = lengths.map((m) => toLocalInput(new Date(startMs + m * 60_000).toISOString(), timezone)).filter((l) => Date.parse(fromLocalInput(l, timezone)) <= Date.now());
  const visible = (type?.fields ?? []).filter((f) => !f.show_if || Object.entries(f.show_if).every(([k, v]) => payload[k] === v));
  const chipFields = visible.filter((f) => (f.type === "choice" && f.options?.length) || (f.type === "number" && f.quick?.length));
  const allowed = (f: FieldDef, o: string) => !f.option_flags?.[o] || !!flags[f.option_flags[o]];
  const noun = entry.type_label.toLowerCase();

  async function save() {
    // Only a timer's end is checked: an instant entry's hidden end moves with its start.
    if (timed && endMs != null && endMs < startMs) return setMsg("It ends before it starts. Pick a later end.");
    if (timed && wasBottle && (endMs == null || endMs <= startMs)) return setMsg("Pick when the feed ended.");
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabaseBrowser().rpc("care_entry_update", {
      p_id: entry.id,
      p_occurred_at: new Date(startMs).toISOString(),
      // A bottle is logged with its end at its start: moving it moves both.
      p_ended_at: timed ? (endMs != null ? new Date(endMs).toISOString() : null) : entry.ended_at ? new Date(startMs).toISOString() : null,
      // A field its condition now hides (the side of a feed changed to Bottle) is dropped.
      p_payload: Object.fromEntries(Object.entries(payload).filter(([k]) => !(type?.fields ?? []).some((f) => f.key === k && !visible.includes(f)))),
      // Always sent: a missing key calls a function that does not exist (10 December).
      p_note: entry.note ?? null,
    });
    setBusy(false);
    const res = data as { ok: boolean; message?: string } | null;
    if (error || !res?.ok) return setMsg(res?.message ?? error?.message ?? "Could not save.");
    onClose();
    router.refresh();
  }

  async function remove() {
    // Destroying is a word and a second tap, never a pop-up (DESIGN.md, rule 8).
    if (!confirmDelete) return setConfirmDelete(true);
    setBusy(true);
    const { data } = await supabaseBrowser().rpc("care_entry_delete", { p_id: entry.id });
    setBusy(false);
    const res = data as { ok: boolean; message?: string } | null;
    if (!res?.ok) return setMsg(res?.message ?? "Could not delete.");
    onClose();
    router.refresh();
  }

  return (
    <Sheet title={`${entry.type_label}${timed && lastedMin && lastedMin > 0 ? ` · ${fmtDuration(lastedMin)}` : ""}`} onClose={onClose}>
      {/* Whoever the line names can be cheered for this entry (migration 7000), unless that is me. */}
      {(() => {
        const who = entry.attributed_name ? { id: entry.attributed_to, name: entry.attributed_name } : { id: entry.logged_by, name: entry.logged_by_name };
        const line = <p className="muted text-sm">Logged by {who.name ?? "someone"}</p>;
        return who.id && who.name && who.id !== me.member.id && !me.preview ? (
          <div className="-my-2 flex min-h-[44px] items-center justify-between gap-2">
            {line}
            <CheerButton target={{ to: { id: who.id, name: who.name }, about: "log", refId: entry.id, forWords: `the ${entry.type_label.toLowerCase()} at ${fmtTime(entry.occurred_at, timezone)}` }} />
          </div>
        ) : (
          <div className="-mt-2">{line}</div>
        );
      })()}
      <div className="card flex flex-col p-0">
        {/* Typed (Mido, 7 November): on the entry's own day; "Yesterday" moves it a day back. */}
        <div className="row px-4">
          <TimeBox label={timed ? (entry.type_id === "lana.sleep" ? "Fell asleep" : "Started") : "At"} value={start} day={toLocalInput(entry.occurred_at, timezone).slice(0, 10)} timezone={timezone} disabled={!canEdit} onChange={(l) => { setBadStart(!l); if (l) setStart(l); }} />
        </div>
        {timed && (
          <div className="row flex-col items-stretch px-4">
            <span className="font-semibold">{entry.type_id === "lana.sleep" ? "Woke up" : "Ended"}</span>
            <div className="grid grid-cols-4 gap-2" role="group" aria-label="Ended">
              {endChoices.map((l) => (
                <button key={l} type="button" className="chip px-0 tabular-nums" aria-pressed={end === l} disabled={!canEdit} onClick={() => { setBadEnd(false); setEnd(l); }}>
                  {l.slice(11)}
                </button>
              ))}
            </div>
            <TimeBox label="or at" value={end || null} day={start.slice(0, 10)} rollAfter={start} yesterday={false} timezone={timezone} disabled={!canEdit} onChange={(l) => { setBadEnd(!l); if (l) setEnd(l); }} />
          </div>
        )}
        {chipFields.map((f) => (
          <div key={f.key} className="row flex-col items-stretch px-4">
            <span className="font-semibold">{f.label}</span>
            <div className="flex flex-wrap gap-2" role="group" aria-label={f.label}>
              {f.type === "choice"
                ? f.options!.filter((o) => allowed(f, o) || payload[f.key] === o).map((o) => (
                    <button key={o} type="button" className="chip" aria-pressed={payload[f.key] === o} disabled={!canEdit} onClick={() => setPayload({ ...payload, [f.key]: o })}>
                      {o}
                    </button>
                  ))
                : [...new Set([...(f.quick ?? []), ...(typeof payload[f.key] === "number" ? [payload[f.key] as number] : [])])].sort((a, b) => a - b).map((n) => (
                    <button key={n} type="button" className="chip" aria-pressed={payload[f.key] === n} disabled={!canEdit} onClick={() => setPayload({ ...payload, [f.key]: n })}>
                      {n}
                      {f.key.endsWith("_ml") ? " ml" : ""}
                    </button>
                  ))}
            </div>
          </div>
        ))}
      </div>
      {msg && <p className="text-sm text-[var(--danger)]">{msg}</p>}
      {canEdit && (
        <button type="button" className="btn btn-primary btn-lg" disabled={busy || badStart || badEnd} onClick={() => void save()}>
          Save
        </button>
      )}
      {/* A sign from the new-food watch rides on this meal: a delete as a duplicate would take it too. */}
      {confirmDelete && seenAt && <p className="text-sm font-semibold">It holds a reaction seen {seenAt}.</p>}
      <div className="flex items-center justify-between gap-2">
        <Link prefetch={false} href={`/baby/entry/${entry.id}`} className="flex min-h-[44px] items-center text-sm font-semibold">
          All details ›
        </Link>
        {canDelete && (
          <button type="button" className="px-2 font-bold text-[var(--danger)]" disabled={busy} onClick={() => void remove()}>
            {confirmDelete ? "Tap again to delete" : `Delete this ${noun}`}
          </button>
        )}
      </div>
    </Sheet>
  );
}
