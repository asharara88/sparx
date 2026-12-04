"use client";
import { useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { buzz } from "@/lib/moment";
import { MAX_ITEMS, MAX_LABEL, unusedSuggestions, type SelfItem } from "@/lib/for-you";
import { Fold } from "./Fold";
import { Icon } from "./Icon";

type Answer = { ok?: boolean; items?: SelfItem[] | null; message?: string } | null;

/**
 * For you (DESIGN.md, "For you"): her few things, a tick each, for today. A row is one tap
 * target: tap it and it is ticked at once (rule 9), the phone buzzes softly, and the server
 * catches up; a refused tick goes back and says why. Nothing here counts, compares or
 * remembers: no "2 of 5", nothing struck through, nothing about yesterday.
 *
 * The list is changed under a fold, so the screen she opens every day is only her things.
 */
export function ForYou({ initial }: { initial: SelfItem[] }) {
  const [items, setItems] = useState(initial);
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // Ticks on their way to the server: a second tap on the same row waits for the first, so
  // two answers can never land in the wrong order and leave the screen saying the opposite.
  const sending = useRef(new Set<string>());
  // Each tick takes the next number. An add or a remove notes the number it started at, and
  // its answer (the whole list, read on the server at some moment in between) is not allowed
  // to overrule a tick made after that.
  const seq = useRef(0);
  const tickedAt = useRef(new Map<string, number>());

  async function ask(fn: string, args: Record<string, unknown>, fallback: string): Promise<SelfItem[] | null> {
    setFailed(null);
    try {
      const { data, error } = await supabaseBrowser().rpc(fn, args);
      const res = data as Answer;
      if (error || !res?.ok || !res.items) {
        setFailed(res?.message ?? fallback);
        return null;
      }
      return res.items;
    } catch {
      setFailed(fallback);
      return null;
    }
  }

  async function tick(item: SelfItem) {
    if (sending.current.has(item.id)) return;
    sending.current.add(item.id);
    const done = !item.done;
    tickedAt.current.set(item.id, ++seq.current);
    setItems((list) => list.map((i) => (i.id === item.id ? { ...i, done } : i)));
    if (done) buzz();
    // The screen already shows it; the answer is used only to put a refused tick back.
    const saved = await ask("me_self_tick", { p_item: item.id, p_done: done }, "Could not save that tick. Try again.");
    sending.current.delete(item.id);
    if (!saved) setItems((list) => list.map((i) => (i.id === item.id ? { ...i, done: !done } : i)));
  }

  async function change(fn: "me_self_add" | "me_self_remove", args: Record<string, unknown>, fallback: string) {
    if (busy) return;
    setBusy(true);
    const started = seq.current;
    const next = await ask(fn, args, fallback);
    setBusy(false);
    if (!next) return false;
    // A row ticked since this began keeps what the screen shows: the answer may be older than the tick.
    setItems((list) => next.map((n) => ((tickedAt.current.get(n.id) ?? 0) > started ? { ...n, done: list.find((i) => i.id === n.id)?.done ?? n.done } : n)));
    return true;
  }

  async function add(label: string) {
    if (!label.trim()) return;
    if (await change("me_self_add", { p_label: label }, "Could not add that. Try again.")) setWords("");
  }

  const unused = unusedSuggestions(items);
  const adder =
    items.length < MAX_ITEMS ? (
      <>
        {unused.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {unused.map((s) => (
              <button key={s} type="button" className="chip" disabled={busy} onClick={() => void add(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void add(words);
          }}
        >
          <input className="input min-w-0 flex-1" value={words} onChange={(e) => setWords(e.target.value)} maxLength={MAX_LABEL} placeholder="Or your own words" aria-label="Your own words" enterKeyHint="done" />
          <button type="submit" className="btn" disabled={busy || !words.trim()}>
            Add
          </button>
        </form>
      </>
    ) : (
      <p className="muted text-sm">Five is the most. Remove one to add another.</p>
    );

  return (
    <>
      {items.length > 0 ? (
        <>
          <ul className="card flex flex-col p-0">
            {items.map((i) => (
              <li key={i.id} className="row p-0">
                <button type="button" className="row-link flex min-h-[60px] w-full items-center gap-3 px-4 text-left" aria-pressed={i.done} onClick={() => void tick(i)}>
                  <span className="tick" data-on={i.done ? "true" : undefined} aria-hidden="true">
                    <Icon name="check" size={18} />
                  </span>
                  <span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">{i.label}</span>
                </button>
              </li>
            ))}
          </ul>
          <Fold title="Change the list">
            <div className="flex flex-col gap-3">
              <ul className="flex flex-col">
                {items.map((i) => (
                  <li key={i.id} className="row">
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{i.label}</span>
                    <button type="button" className="btn btn-ghost shrink-0" disabled={busy} aria-label={`Remove: ${i.label}`} onClick={() => void change("me_self_remove", { p_item: i.id }, "Could not remove that. Try again.")}>
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              {adder}
            </div>
          </Fold>
        </>
      ) : (
        <section className="card flex flex-col gap-3" aria-label="Start your list">
          <p>Pick up to five, or write your own.</p>
          {adder}
        </section>
      )}
      {failed && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {failed}
        </p>
      )}
      <p className="muted text-sm">Only you see this in the app. Each day starts clear, and no ticks are kept.</p>
    </>
  );
}
