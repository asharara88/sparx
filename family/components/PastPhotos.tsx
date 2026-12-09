"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { fmtDate, fromLocalInput, toLocalInput, todayYmd } from "@/lib/time";
import { photoPastTime, queuePhoto } from "@/lib/photo-queue";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Icon } from "./Icon";
import { PhotoGate } from "./PhotoConsent";
import { TimeBox } from "./TimeBox";

/** How many photos one pick takes: a phone keeps every one redrawn until it is sent. */
export const PAST_PHOTOS_MAX = 20;

interface Picked {
  key: string;
  file: File;
  preview: string;
  /** The day in the home's clock ("YYYY-MM-DD"), "" until known. */
  day: string;
  /** The time ("HH:MM"), "" until known or while what is typed is not a time. */
  time: string;
}

const atOf = (p: Picked) => (p.day && p.time ? `${p.day}T${p.time}` : "");

/**
 * Past photos from the phone's library (migration 7135). Each is dated by its own time, read on
 * the phone. They are listed by day as rows (DESIGN.md: like things are rows in one white list);
 * a row opens where it stands to change its day or time, or to leave the photo out. A photo with
 * no time of its own opens by itself. They are photos of the child, shown on their day in the
 * list, never log entries: they count as nothing. Sent in the background like a log photo.
 */
export function PastPhotos({ subjectId, timezone, onDone }: { subjectId: string; timezone: string; onDone: () => void }) {
  const router = useRouter();
  const [items, setItems] = useState<Picked[]>([]);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const today = todayYmd(timezone);
  const thisYear = today.slice(0, 4);

  async function pick(files: FileList | null) {
    setMsg(null);
    const all = Array.from(files ?? []);
    const take = all.slice(0, PAST_PHOTOS_MAX - items.length);
    const next: Picked[] = [];
    for (const file of take) {
      const iso = await photoPastTime(file);
      const local = iso ? toLocalInput(iso, timezone) : "";
      const preview = URL.createObjectURL(file);
      previews.current.push(preview);
      next.push({ key: crypto.randomUUID(), file, preview, day: local.slice(0, 10), time: local.slice(11, 16) });
    }
    setItems((cur) => [...cur, ...next]);
    // A photo with no time of its own opens, so the question is in front of the parent.
    setOpen((o) => new Set([...o, ...next.filter((p) => !atOf(p)).map((p) => p.key)]));
    if (all.length > take.length) setMsg(`Up to ${PAST_PHOTOS_MAX} at a time. Add the rest after these.`);
    if (input.current) input.current.value = "";
  }

  const set = (key: string, patch: Partial<Picked>) => setItems((cur) => cur.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const toggle = (key: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  // By day, oldest first; photos with no date come first, so they are seen. A row stays where
  // it was put while its time is typed; the list is sorted again when photos are added or left out.
  const [placed, setPlaced] = useState<{ n: number; at: Map<string, string> }>({ n: 0, at: new Map() });
  if (placed.n !== items.length) setPlaced({ n: items.length, at: new Map(items.map((p) => [p.key, atOf(p)])) });
  const days = useMemo(() => {
    const at = (p: Picked) => placed.at.get(p.key) ?? atOf(p);
    const sorted = [...items].sort((a, b) => {
      const x = at(a), y = at(b);
      return x && y ? x.localeCompare(y) : x ? 1 : y ? -1 : 0;
    });
    const out: { day: string; rows: Picked[] }[] = [];
    for (const p of sorted) {
      const day = at(p).slice(0, 10);
      const last = out[out.length - 1];
      if (last && last.day === day) last.rows.push(p);
      else out.push({ day, rows: [p] });
    }
    return out;
  }, [items, placed]);
  const missing = items.filter((p) => !atOf(p)).length;
  // A day moved to today keeps its time, which may not have come yet: the time box says so
  // under it, and nothing is added until it is fixed (the database would move it to now).
  const nowLocal = toLocalInput(new Date().toISOString(), timezone).slice(0, 16);
  const ahead = items.filter((p) => atOf(p) > nowLocal).length;

  async function save() {
    if (!items.length || missing || ahead) return;
    setBusy(true);
    setMsg(null);
    const supabase = supabaseBrowser();
    const kept = new Set<string>();
    let reason = "";
    for (const p of items) {
      try {
        await queuePhoto(supabase, { file: p.file, subjectId, takenAt: fromLocalInput(atOf(p), timezone) });
        kept.add(p.key);
      } catch (e) {
        reason ||= e instanceof Error ? e.message : "A photo could not be kept.";
      }
    }
    setBusy(false);
    if (kept.size < items.length) {
      // Only the ones kept leave the list: the rest stay with their times, to try again
      // (a second pick of the whole batch would add the kept ones twice).
      const left = items.length - kept.size;
      setItems((cur) => cur.filter((x) => !kept.has(x.key)));
      setMsg(`${kept.size ? `${kept.size} added. ` : ""}${left === 1 ? "1 photo" : `${left} photos`} could not be added (${reason.replace(/\.$/, "")}). Try again below.`);
      if (kept.size) router.refresh();
      return;
    }
    router.refresh();
    onDone();
  }

  // "Thu 14 May"; another year's day carries its year.
  const dayName = (ymd: string) => {
    const iso = fromLocalInput(`${ymd}T12:00`, timezone);
    return ymd.slice(0, 4) === thisYear ? fmtDate(iso, timezone) : fmtDate(iso, timezone, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  };
  const full = items.length >= PAST_PHOTOS_MAX;
  const picker = <input ref={input} type="file" accept="image/*" multiple className="sr-only" disabled={busy || full} onChange={(e) => void pick(e.target.files)} />;

  return (
    <PhotoGate label="Add past photos">
      <div className="flex flex-col gap-4">
        {items.length === 0 && <p className="muted">Each photo goes on the day it was taken.</p>}
        {days.map((d) => (
          <section key={d.day || "none"} className="flex flex-col gap-2">
            <h3 className="section-title">{d.day ? dayName(d.day) : "No date"}</h3>
            <ul className="card flex flex-col overflow-hidden p-0">
              {d.rows.map((p) => {
                const at = atOf(p);
                const isOpen = open.has(p.key);
                return (
                  <li key={p.key} className="row flex-col items-stretch px-4">
                    <button type="button" className="flex min-h-[48px] w-full items-center gap-3 text-left" aria-expanded={isOpen} disabled={busy} onClick={() => toggle(p.key)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.preview} alt="" className="h-11 w-11 shrink-0 rounded-[var(--radius-sm)] bg-[var(--card-2)] object-cover" />
                      <span className="min-w-0 flex-1 font-semibold">
                        {at ? (
                          <span className="tabular-nums">{p.time}</span>
                        ) : (
                          // Needs a look, said quietly: an amber dot, not a loud line (BRAND.md).
                          <span className="flex items-center gap-2 font-normal">
                            <span aria-hidden className="dot dot-warn" />
                            <span className="muted">No time yet</span>
                          </span>
                        )}
                      </span>
                      <Icon name="forward" size={18} className={`muted shrink-0 transition-transform ${isOpen ? "rotate-90" : ""}`} />
                    </button>
                    {isOpen && (
                      <div className="flex flex-col gap-3 pb-1 pt-1">
                        <label className="flex items-center gap-2">
                          <span className="w-10 shrink-0 font-semibold">Day</span>
                          <input
                            type="date"
                            className="input min-w-0 flex-1 text-center text-lg tabular-nums"
                            value={p.day}
                            max={today}
                            disabled={busy}
                            onChange={(e) => set(p.key, { day: e.target.value && e.target.value > today ? today : e.target.value })}
                          />
                        </label>
                        <TimeBox
                          key={`${p.key}-${p.day}`}
                          label="At"
                          labelClassName="w-10"
                          timezone={timezone}
                          day={p.day || today}
                          yesterday={false}
                          value={at || null}
                          disabled={busy}
                          onChange={(local) => set(p.key, { time: local ? local.slice(11, 16) : "", day: p.day || (local ? local.slice(0, 10) : "") })}
                        />
                        <button type="button" className="muted min-h-[44px] self-end px-1 font-semibold" disabled={busy} onClick={() => setItems((cur) => cur.filter((x) => x.key !== p.key))}>
                          Leave out
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {msg && (
          <p className="muted text-sm" role="status">
            {msg}
          </p>
        )}
        {items.length === 0 ? (
          <label className={`btn btn-primary btn-lg w-full ${busy ? "pointer-events-none opacity-50" : ""}`}>
            Pick photos
            {picker}
          </label>
        ) : (
          <div className="flex gap-2">
            {!full && (
              <label className={`btn btn-lg shrink-0 px-5 ${busy ? "pointer-events-none opacity-50" : ""}`}>
                More
                {picker}
              </label>
            )}
            <button type="button" className="btn btn-primary btn-lg min-w-0 flex-1" disabled={busy || !!missing || !!ahead} onClick={() => void save()}>
              {busy ? "Adding…" : ahead ? (ahead === 1 ? "1 time is after now" : `${ahead} times are after now`) : missing ? (missing === 1 ? "1 photo needs a time" : `${missing} need a time`) : items.length === 1 ? "Add 1 photo" : `Add ${items.length} photos`}
            </button>
          </div>
        )}
      </div>
    </PhotoGate>
  );
}
