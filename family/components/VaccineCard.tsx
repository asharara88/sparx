"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { RpcError } from "@/lib/types";
import { downscale } from "@/lib/photos";
import { apiFetch, supabaseBrowser } from "@/lib/supabase/client";
import { CHECK_PILL, canTick, lineReason, type BookLine, type ProposalLine } from "@/lib/vaccines/card-match";
import { birthQuestion, buildSteps, cardWords, changeOptions, confirmLines, doneSentence, greyWords, lineTitle, type LiveLine, type RowEdit, type Step } from "@/lib/vaccines/card-steps";

/**
 * A page of the vaccine card, read and checked (docs/DESIGN.md, "The vaccine card"). Three
 * steps on one screen: the photo (nothing is sent until "Read this page"), the reading (one helper
 * turn), and the check, one visit at a time, nothing ticked. The photo lives in this screen's
 * memory only: it is never stored, and is gone on reload (the card's words stay under each row).
 * Everything the card says is drawn as plain text.
 */

export interface CardReadRow {
  id: string;
  status: "reading" | "open" | "failed" | "closed";
  lines: ProposalLine[];
  outcomes: Record<string, string>;
}

type Phase = "pick" | "reading" | "check";

const BIRTH_KEY = (id: string) => `vax-card-birth:${id}`;

function remember(id: string, cardBirth: string | null) {
  try {
    if (cardBirth) sessionStorage.setItem(BIRTH_KEY(id), cardBirth);
    else sessionStorage.removeItem(BIRTH_KEY(id));
  } catch {
    /* the question is asked on this screen all the same */
  }
}
function recall(id: string): string | null {
  try {
    return sessionStorage.getItem(BIRTH_KEY(id));
  } catch {
    return null;
  }
}

export function VaccineCard({ child, today, initial }: { child: { id: string; name: string; birth_date: string | null }; today: string; initial: { read: CardReadRow; book: BookLine[] } | null }) {
  const router = useRouter();
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [phase, setPhase] = useState<Phase>(initial ? "check" : "pick");
  const [photo, setPhoto] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [read, setRead] = useState<CardReadRow | null>(initial?.read ?? null);
  const [book, setBook] = useState<BookLine[]>(initial?.book ?? []);
  const [cardBirth, setCardBirth] = useState<string | null>(null);
  const [passed, setPassed] = useState<string[]>([]);
  const [edits, setEdits] = useState<Record<number, RowEdit>>({});
  const [changing, setChanging] = useState<number | null>(null);
  // A visit saved in the book whose reading could not be reloaded: it waits here, and only the
  // reload is tried again (saving again would send lines the book already holds).
  const [unshown, setUnshown] = useState<string | null>(null);

  // A reload of an unanswered "Is this {Name}'s card?" asks it again on this phone.
  useEffect(() => {
    if (initial?.read) setCardBirth(recall(initial.read.id));
  }, [initial?.read]);

  const steps = useMemo<Step[]>(() => (read ? buildSteps(read.lines, read.outcomes, book) : []), [read, book]);
  const left = steps.filter((s) => !passed.includes(s.visit ?? ""));
  const step = left[0] ?? null;

  async function pick(file: File | null) {
    if (!file) return;
    setMsg(null);
    try {
      const blob = await downscale(file, 1600);
      const url = await new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result));
        r.onerror = () => rej(new Error("Could not read the photo."));
        r.readAsDataURL(blob);
      });
      setPhoto(url);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not read the photo.");
    } finally {
      if (cameraRef.current) cameraRef.current.value = "";
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function load(id: string): Promise<boolean> {
    const { data, error } = await supabaseBrowser().rpc("vaccine_card_read_get", { p_id: id });
    const r = data as { ok: true; read: CardReadRow; book: BookLine[] } | RpcError | null;
    if (error || !r || !r.ok) {
      setMsg((r && !r.ok && r.message) || "Could not open the reading.");
      return false;
    }
    setRead(r.read);
    setBook(r.book);
    return true;
  }

  async function readPage() {
    if (!photo) return;
    setMsg(null);
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setOffline(true);
      return;
    }
    setOffline(false);
    setPhase("reading");
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 100_000);
    try {
      const res = await apiFetch("/api/vaccines/card", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ child: child.id, image: photo }), signal: ctl.signal });
      const data = (await res.json()) as { ok: true; id: string; birth_differs: boolean; card_birth: string | null } | RpcError;
      if (!data.ok) {
        setMsg(data.message ?? "The page could not be read just now.");
        setPhase("pick");
        return;
      }
      const cb = data.birth_differs ? data.card_birth : null;
      remember(data.id, cb);
      setCardBirth(cb);
      if (await load(data.id)) {
        setPassed([]);
        setEdits({});
        setPhase("check");
        window.history.replaceState(null, "", `/baby/vaccines/card?read=${data.id}`);
      } else setPhase("pick");
    } catch {
      // No answer: the photo stays, nothing more is sent until the next tap.
      if (typeof navigator !== "undefined" && navigator.onLine === false) setOffline(true);
      else setMsg("The page could not be read just now.");
      setPhase("pick");
    } finally {
      clearTimeout(timer);
    }
  }

  async function wrongChild() {
    if (!read) return;
    setBusy(true);
    const { data } = await supabaseBrowser().rpc("vaccine_card_read_discard", { p_id: read.id });
    setBusy(false);
    const r = data as { ok: boolean; message?: string } | null;
    if (!r?.ok) {
      setMsg(r?.message ?? "Could not put the reading away.");
      return;
    }
    remember(read.id, null);
    router.push("/baby/vaccines");
    router.refresh();
  }

  function rightChild() {
    if (read) remember(read.id, null);
    setCardBirth(null);
  }

  async function save(skipAll: boolean) {
    if (!read || !step) return;
    const lines = confirmLines(step, edits, skipAll);
    setMsg(null);
    if (lines.length > 0) {
      setBusy(true);
      const { data, error } = await supabaseBrowser().rpc("vaccine_card_confirm", { p_id: read.id, p_lines: lines });
      const r = data as { ok: boolean; message?: string } | null;
      if (error || !r?.ok) {
        setBusy(false);
        setMsg(r?.message ?? "Not saved. Try again.");
        return;
      }
      const shown = await load(read.id);
      setBusy(false);
      if (!shown) {
        setUnshown(step.visit ?? "");
        setMsg("Saved in the book. It could not be shown just now.");
        return;
      }
    }
    advance(step.visit ?? "");
  }

  function advance(visit: string) {
    setPassed((p) => [...p, visit]);
    setEdits({});
    setChanging(null);
    setUnshown(null);
    router.refresh();
  }

  async function showSaved() {
    if (!read || unshown === null) return;
    setMsg(null);
    setBusy(true);
    const shown = await load(read.id);
    setBusy(false);
    if (shown) advance(unshown);
  }

  const edit = (idx: number, e: RowEdit) => setEdits((all) => ({ ...all, [idx]: { ...all[idx], ...e } }));
  const tickable = (l: LiveLine) => {
    const e = edits[l.idx] ?? {};
    // Not one of the book's, or its date box emptied: nothing to save.
    if (l.decided || e.notOne || e.date === null) return false;
    // A dose picked under Change is as good as one picked from "Which dose?".
    const line = e.picked && !l.line.options.includes(e.picked) ? { ...l.line, options: [...l.line.options, e.picked] } : l.line;
    return canTick(line, { opened: e.opened, typedDate: e.date ?? null, picked: e.picked ?? null });
  };

  const strip = photo && (
    <button type="button" className="block w-full overflow-hidden rounded-xl" onClick={() => setBig(!big)} aria-label={big ? "Make the photo small" : "Make the photo bigger"}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the phone's own copy, never uploaded */}
      <img src={photo} alt="The card page" className={big ? "w-full" : "h-20 w-full object-cover"} />
    </button>
  );
  const error = msg && (
    <p className="text-sm text-[var(--danger)]" role="alert">
      {msg}
    </p>
  );

  // --- 1 and 2: the photo, then the reading ------------------------------------------------------
  if (phase !== "check") {
    return (
      <>
        <section className="card flex flex-col gap-3">
          {phase === "reading" ? (
            <p>Reading the page… this can take up to a minute.</p>
          ) : photo ? (
            strip
          ) : (
            <p>Take a photo of one page. Flat, in good light, the whole page.</p>
          )}
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void pick(e.target.files?.[0] ?? null)} />
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void pick(e.target.files?.[0] ?? null)} />
          {offline && <p role="status">No connection. The photo is still here.</p>}
          {error}
          <p className="muted text-sm">Reading a page uses 1 of today&apos;s helper turns. The photo is sent to be read and is not kept.</p>
          {/* The plain choice sits in the card; the main one is the bottom button, by the thumb. */}
          {phase === "pick" && (
            <button type="button" className="btn btn-ghost self-start" onClick={() => (photo ? cameraRef.current : fileRef.current)?.click()}>
              {photo ? "Retake" : "Choose a photo"}
            </button>
          )}
        </section>
        {phase === "pick" && (
          <div className="bottom-action">
            {photo ? (
              <button type="button" className="btn btn-primary btn-lg w-full" onClick={() => void readPage()}>
                {offline ? "Try again" : "Read this page"}
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-lg w-full" onClick={() => cameraRef.current?.click()}>
                Take photo
              </button>
            )}
          </div>
        )}
      </>
    );
  }

  // --- 3: the check -------------------------------------------------------------------------------
  if (!read) return null;
  if (!step) {
    return (
      <>
        <section className="card flex flex-col gap-2">
          <p>{doneSentence(read.outcomes, child.name)}</p>
        </section>
        <div className="bottom-action">
          <Link href="/baby/vaccines" className="btn btn-primary btn-lg w-full">
            Open the book
          </Link>
        </div>
      </>
    );
  }

  const asking = !!cardBirth;
  const anyTicked = step.lines.some((l) => edits[l.idx]?.ticked && tickable(l));
  // "Not one of these" is a choice too: saving keeps that row as text, so it can be saved alone.
  const anyNotOne = step.lines.some((l) => !l.decided && edits[l.idx]?.notOne);
  // A visit with nothing left to tick (in the book already, or on another date) moves on with "Next".
  const anyOpen = step.lines.some((l) => !greyWords(l, book));
  const position = passed.length + 1;
  const total = passed.length + left.length;

  return (
    <>
      {asking && (
        <section className="notice notice-warn flex flex-col gap-2">
          <p>{birthQuestion(cardBirth!, child.name, child.birth_date)}</p>
          <div className="flex flex-col gap-2">
            <button type="button" className="btn" disabled={busy} onClick={() => void wrongChild()}>
              Wrong child, go back
            </button>
            <button type="button" className="btn btn-primary" onClick={rightChild}>
              Yes, it is {child.name}&apos;s
            </button>
          </div>
        </section>
      )}
      <section className="card flex flex-col gap-3">
        {strip}
        <div>
          <h2 className="section-title">{step.visit === null ? "Not in the book's list" : "Is this what the card says?"}</h2>
          <p className="muted text-sm">
            {step.visit ?? "Last step"} · {position} of {total}
          </p>
        </div>
        {step.visit === null && <p className="text-sm">These are kept with this reading. They were not saved as doses.</p>}
        <ul className="flex flex-col divide-y divide-[var(--line)]">
          {step.lines.map((l) => {
            const e = edits[l.idx] ?? {};
            const grey = step.visit === null ? null : greyWords(l, book);
            const title = step.visit === null ? l.line.as_written || "A line of the card" : lineTitle(l.line, book, e.picked);
            if (step.visit === null || grey) {
              return (
                <li key={l.idx} className="flex flex-col gap-0.5 py-2">
                  <p className={grey ? "muted" : "font-medium"}>{title}</p>
                  <p className="muted text-sm">{cardWords(l.line)}</p>
                  {grey?.map((g) => (
                    <p key={g} className="muted text-sm">
                      {g}
                    </p>
                  ))}
                </li>
              );
            }
            const ok = tickable(l);
            const reason = lineReason(l.line, child.name);
            const options = changeOptions(l, steps.flatMap((s) => s.lines), book,Object.fromEntries(Object.entries(edits).map(([k, v]) => [k, v.picked])));
            return (
              <li key={l.idx} className="flex flex-col gap-2 py-2">
                <label className="flex min-h-[44px] items-center gap-3">
                  <input type="checkbox" className="h-6 w-6 shrink-0" disabled={!ok || asking} checked={!!e.ticked && ok} onChange={(ev) => edit(l.idx, { ticked: ev.target.checked })} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{e.notOne ? l.line.as_written : title}</span>
                    <span className="muted block text-sm">{cardWords(l.line)}</span>
                  </span>
                </label>
                {e.notOne ? (
                  <p className="muted text-sm">Kept as text, not saved as a dose.</p>
                ) : (
                  <>
                    {(l.line.state === "check" || reason) && (
                      <p className="flex flex-wrap items-center gap-2 text-sm">
                        {l.line.state === "check" && <span className="pill pill-warn">{CHECK_PILL}</span>}
                        {reason && <span className="muted">{reason}</span>}
                      </p>
                    )}
                    {l.line.state === "which_dose" && !e.picked && (
                      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Which dose?">
                        <span className="text-sm font-medium">Which dose?</span>
                        {options.map((o) => (
                          <button key={o.id} type="button" className="chip" onClick={() => edit(l.idx, { picked: o.id })}>
                            Dose {o.dose}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                    <label className="flex items-center gap-2">
                      <span className="font-medium">Given</span>
                      <input
                        type="date"
                        className="input"
                        min={child.birth_date ?? undefined}
                        max={today}
                        value={(e.date !== undefined ? e.date : l.line.given_on) ?? ""}
                        onFocus={() => edit(l.idx, { opened: true })}
                        onClick={() => edit(l.idx, { opened: true })}
                        onChange={(ev) => edit(l.idx, { opened: true, date: ev.target.value || null, ticked: e.ticked && !!ev.target.value })}
                      />
                    </label>
                    <button type="button" className="btn btn-ghost text-sm" aria-expanded={changing === l.idx} onClick={() => setChanging(changing === l.idx ? null : l.idx)}>
                      Change
                    </button>
                    </div>
                  </>
                )}
                {e.notOne && (
                  <button type="button" className="btn btn-ghost self-start text-sm" aria-expanded={changing === l.idx} onClick={() => setChanging(changing === l.idx ? null : l.idx)}>
                    Change
                  </button>
                )}
                {changing === l.idx && (
                  <div className="flex flex-col gap-2 text-sm">
                    <label className="flex flex-col gap-1">
                      <span className="font-medium">Which vaccine</span>
                      <select
                        className="input"
                        value={e.notOne ? "none" : (e.picked ?? l.line.schedule_id ?? "")}
                        onChange={(ev) => (ev.target.value === "none" ? edit(l.idx, { notOne: true, ticked: false }) : edit(l.idx, { notOne: false, picked: ev.target.value || null }))}
                      >
                        {!(e.picked ?? l.line.schedule_id) && <option value="">Pick one</option>}
                        {options.map((o) => (
                          <option key={o.id} value={o.id}>
                            {lineTitle(l.line, book, o.id)}
                          </option>
                        ))}
                        <option value="none">Not one of these</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-medium">Where</span>
                      <input className="input" maxLength={200} value={e.place ?? l.line.place ?? ""} onChange={(ev) => edit(l.idx, { place: ev.target.value || null })} />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-medium">Batch</span>
                      <input className="input" maxLength={200} value={e.batch ?? l.line.batch ?? ""} onChange={(ev) => edit(l.idx, { batch: ev.target.value || null })} />
                    </label>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {error}
        {/* The plain choice sits at the end of the visit; the main one is the bottom button. */}
        {step.visit !== null && unshown === null && (
          <button type="button" className="btn btn-ghost self-start" disabled={busy || asking} onClick={() => void save(true)}>
            Skip this visit
          </button>
        )}
      </section>
      <div className="bottom-action">
        {unshown !== null ? (
          <button type="button" className="btn btn-primary btn-lg w-full" disabled={busy} onClick={() => void showSaved()}>
            Show what was saved
          </button>
        ) : step.visit === null ? (
          <button type="button" className="btn btn-primary btn-lg w-full" disabled={busy || asking} onClick={() => void save(false)}>
            Done
          </button>
        ) : (
          <button type="button" className="btn btn-primary btn-lg w-full" disabled={busy || asking || (anyOpen && !anyTicked && !anyNotOne)} onClick={() => void save(false)}>
            {!anyOpen ? "Next" : anyTicked ? "Save ticked" : anyNotOne ? "Save" : "Save ticked"}
          </button>
        )}
      </div>
    </>
  );
}
