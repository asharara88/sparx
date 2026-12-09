"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { fmtDate, fromLocalInput, toLocalInput } from "@/lib/time";
import { photoPastTime, queuePhoto } from "@/lib/photo-queue";
import { supabaseBrowser } from "@/lib/supabase/client";
import { PhotoGate } from "./PhotoConsent";

/** How many photos one pick takes: a phone keeps every one redrawn until it is sent. */
export const PAST_PHOTOS_MAX = 20;

interface Picked {
  key: string;
  file: File;
  preview: string;
  /** The time in the home's clock, as a datetime-local value; "" until the parent sets one. */
  at: string;
}

/**
 * Past photos from the phone's library (migration 7130). Each is dated by its own time, read on
 * the phone; the parent sees them by day, can change a date or leave a photo out, then adds
 * them. They are photos of the child, shown on their day in the list, never log entries: they
 * count as nothing. Sent in the background by the same queue as a log photo.
 */
export function PastPhotos({ subjectId, timezone, onDone }: { subjectId: string; timezone: string; onDone: () => void }) {
  const router = useRouter();
  const [items, setItems] = useState<Picked[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const nowLocal = toLocalInput(new Date().toISOString(), timezone);

  async function pick(files: FileList | null) {
    setMsg(null);
    const all = Array.from(files ?? []);
    const take = all.slice(0, PAST_PHOTOS_MAX);
    const next: Picked[] = [];
    for (const file of take) {
      const iso = await photoPastTime(file);
      const preview = URL.createObjectURL(file);
      previews.current.push(preview);
      next.push({ key: crypto.randomUUID(), file, preview, at: iso ? toLocalInput(iso, timezone) : "" });
    }
    setItems((cur) => [...cur, ...next].slice(0, PAST_PHOTOS_MAX));
    if (all.length > take.length || items.length + next.length > PAST_PHOTOS_MAX) setMsg(`Up to ${PAST_PHOTOS_MAX} at a time. Add the rest after these.`);
    if (input.current) input.current.value = "";
  }

  // By day, oldest first; photos with no date yet come first, so they are seen.
  const days = useMemo(() => {
    const sorted = [...items].sort((a, b) => (a.at && b.at ? a.at.localeCompare(b.at) : a.at ? 1 : b.at ? -1 : 0));
    const out: { day: string; rows: Picked[] }[] = [];
    for (const p of sorted) {
      const day = p.at ? p.at.slice(0, 10) : "";
      const last = out[out.length - 1];
      if (last && last.day === day) last.rows.push(p);
      else out.push({ day, rows: [p] });
    }
    return out;
  }, [items]);
  const missing = items.filter((p) => !p.at).length;
  const future = items.some((p) => p.at && p.at > nowLocal);

  async function save() {
    if (!items.length || missing || future) return;
    setBusy(true);
    setMsg(null);
    const supabase = supabaseBrowser();
    let added = 0;
    const failed: string[] = [];
    for (const p of items) {
      try {
        await queuePhoto(supabase, { file: p.file, subjectId, takenAt: fromLocalInput(p.at, timezone) });
        added += 1;
      } catch (e) {
        failed.push(e instanceof Error ? e.message : "A photo could not be kept.");
      }
    }
    setBusy(false);
    if (failed.length) {
      setMsg(`${added} of ${items.length} kept to send. ${failed[0]}`);
      setItems([]);
      return;
    }
    router.refresh();
    onDone();
  }

  return (
    <PhotoGate label="Add past photos">
      <div className="flex flex-col gap-3">
        {items.length === 0 && <p className="muted text-sm">Pick photos from your phone. Each goes on the day it was taken. They are not added to the log.</p>}
        {days.map((d) => (
          <section key={d.day || "none"} className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold">{d.day ? fmtDate(fromLocalInput(`${d.day}T12:00`, timezone), timezone, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "When were these taken?"}</h3>
            <ul className="card flex flex-col p-0">
              {d.rows.map((p) => (
                <li key={p.key} className="row px-3">
                  <span className="flex w-full items-start gap-2 py-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.preview} alt="" className="mt-0.5 h-11 w-11 shrink-0 rounded-lg object-cover" />
                    <span className="flex min-w-0 flex-1 flex-col items-start">
                      <input
                        type="datetime-local"
                        aria-label="When it was taken"
                        className="input min-h-[44px] w-full"
                        value={p.at}
                        max={nowLocal}
                        disabled={busy}
                        onChange={(e) => setItems((cur) => cur.map((x) => (x.key === p.key ? { ...x, at: e.target.value } : x)))}
                      />
                      <button type="button" className="min-h-[44px] text-sm font-semibold underline" disabled={busy} onClick={() => setItems((cur) => cur.filter((x) => x.key !== p.key))}>
                        Leave out
                      </button>
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {missing > 0 && <p className="text-sm text-[var(--warn)]">{missing === 1 ? "One photo has no date. Set when it was taken." : `${missing} photos have no date. Set when they were taken.`}</p>}
        {future && <p className="text-sm text-[var(--warn)]">A date is after now. Pick an earlier one.</p>}
        {msg && <p className="text-sm">{msg}</p>}
        <label className={`btn ${items.length ? "" : "btn-primary btn-lg"} w-full ${busy || items.length >= PAST_PHOTOS_MAX ? "pointer-events-none opacity-50" : ""}`}>
          {items.length ? "Pick more" : "Pick photos"}
          <input ref={input} type="file" accept="image/*" multiple className="sr-only" disabled={busy || items.length >= PAST_PHOTOS_MAX} onChange={(e) => void pick(e.target.files)} />
        </label>
        {items.length > 0 && (
          <button type="button" className="btn btn-primary btn-lg w-full" disabled={busy || !!missing || future} onClick={() => void save()}>
            {busy ? "Keeping them…" : items.length === 1 ? "Add 1 photo" : `Add ${items.length} photos`}
          </button>
        )}
      </div>
    </PhotoGate>
  );
}
