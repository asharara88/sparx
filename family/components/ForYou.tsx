"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { buzz } from "@/lib/moment";
import { MAX_ITEMS, MAX_LABEL, unusedSuggestions, type SelfItem } from "@/lib/for-you";
import { Fold } from "./Fold";
import { Icon } from "./Icon";

type Answer = { ok?: boolean; items?: SelfItem[] | null; message?: string } | null;

// Everything this screen sends goes out one at a time, in the order she tapped. Every answer
// carries the whole list as the server holds it, so each one is newer than the last and none
// can land out of turn and leave the screen saying the opposite. The line is one for the tab,
// not one per visit: a screen she left with a tick still on its way and the screen she comes
// back to share it, so the new one's first read waits behind the old one's tick and shows it.
let queue: Promise<unknown> = Promise.resolve();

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
  // She came to an empty list: the picker stays open for this visit, so the first pick does
  // not close it on the second.
  const [startedEmpty] = useState(initial.length === 0);
  const chips = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const full = useRef<HTMLParagraphElement>(null);
  const refocus = useRef<"chip" | "box" | null>(null);
  // Ticks tapped and not yet answered, by row: there the screen is ahead of the server.
  const waiting = useRef(new Map<string, number>());
  // The list as the server last gave it: what a row goes back to when a tick could not be saved.
  const server = useRef(initial);
  // The row the red line is about, when it is about a tick: a later answer for that row that
  // shows what she asked for takes the line away again.
  const failedOn = useRef<string | null>(null);
  const say = useCallback((message: string | null, row: string | null = null) => {
    failedOn.current = message ? row : null;
    setFailed(message);
  }, []);

  const send = useCallback((fn: string, args: Record<string, unknown> = {}, wait = 15_000): Promise<Answer> => {
    const run = async (): Promise<Answer> => {
      // A call that never comes back would hold up every tap behind it.
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), wait);
      try {
        const { data, error } = await supabaseBrowser().rpc(fn, args).abortSignal(stop.signal);
        return error ? null : (data as Answer);
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };
    const next = queue.then(run);
    queue = next;
    return next;
  }, []);

  /** The server's list takes the screen's place, but for a row with a tick still on its way. */
  const settle = useCallback((list: SelfItem[]) => {
    server.current = list;
    setItems((now) => list.map((n) => (waiting.current.get(n.id) ? { ...n, done: now.find((i) => i.id === n.id)?.done ?? n.done } : n)));
  }, []);

  /**
   * Ask for the list again, quietly: if the read fails, the screen keeps what it has. It is
   * given up on sooner than a tap is, since a tap made meanwhile waits behind it.
   */
  const reread = useCallback(() => {
    void send("me_self", {}, 8_000).then((res) => {
      if (res?.ok && res.items) settle(res.items);
    });
  }, [send, settle]);

  // What the page was drawn from can be an old copy (a swipe back draws the screen from the
  // phone's memory), and a screen left open overnight still shows yesterday. So the list is
  // read again on arriving and whenever the app comes back to the front.
  useEffect(() => {
    const read = () => {
      if (document.visibilityState === "visible") reread();
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [reread]);

  // A suggestion she tapped is on the list now and gone from the picker: the next one takes
  // the focus, so a keyboard or a screen reader is not dropped at the top of the page. The
  // box keeps it after her own words, if the first thing on a list redrew the picker under
  // her. Only when the focus was lost with what she used, or is still in the picker: if she
  // has moved on while the answer was on its way (typing her own words, ticking a row), she
  // is left where she is. At five the picker is gone, and the line that says so takes it.
  useEffect(() => {
    const to = refocus.current;
    refocus.current = null;
    if (!to) return;
    const at = document.activeElement;
    const lost = !at || at === document.body;
    if (!lost && !(to === "chip" && chips.current?.contains(at))) return;
    ((to === "chip" && chips.current?.querySelector("button")) || box.current || full.current)?.focus();
  }, [items]);

  async function tick(item: SelfItem) {
    const done = !item.done;
    say(null);
    waiting.current.set(item.id, (waiting.current.get(item.id) ?? 0) + 1);
    setItems((now) => now.map((i) => (i.id === item.id ? { ...i, done } : i)));
    if (done) buzz();
    const res = await send("me_self_tick", { p_item: item.id, p_done: done });
    const left = (waiting.current.get(item.id) ?? 1) - 1;
    if (left > 0) waiting.current.set(item.id, left);
    else waiting.current.delete(item.id);
    // Saved, or refused with her list as it is (the thing was removed on another phone).
    if (res?.items) settle(res.items);
    else if (!left) {
      // Not saved, and no later tap on this row is on its way: the row goes back to the
      // server's last word (not to "the opposite": the tap before this one may have failed
      // too). Then the list is asked for again: a call that timed out may have been saved
      // all the same, and then there is nothing to say.
      setItems((now) => now.map((i) => (i.id === item.id ? { ...i, done: server.current.find((x) => x.id === i.id)?.done ?? i.done } : i)));
      void send("me_self").then((again) => {
        if (!again?.ok || !again.items) return;
        settle(again.items);
        if (failedOn.current === item.id && !waiting.current.get(item.id) && again.items.find((x) => x.id === item.id)?.done === done) say(null);
      });
    }
    if (!res?.ok) say(res?.message ?? "Could not save that tick. Try again.", item.id);
    else if (failedOn.current === item.id) say(null);
  }

  async function change(fn: "me_self_add" | "me_self_remove", args: Record<string, unknown>, fallback: string): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    say(null);
    const res = await send(fn, args);
    setBusy(false);
    if (res?.items) settle(res.items);
    if (!res?.ok) say(res?.message ?? fallback);
    return !!res?.ok;
  }

  async function add(label: string, from: "box" | "chip", back = true) {
    if (!label.trim()) return;
    if (!(await change("me_self_add", { p_label: label }, "Could not add that. Try again."))) return;
    // Her own words are cleared only when they are what was added: a suggestion tapped while
    // typing leaves them, and so does anything she typed while the answer was on its way.
    if (from === "box") setWords((now) => (now === label ? "" : now));
    refocus.current = back ? from : null;
  }

  const unused = unusedSuggestions(items);
  const adder =
    items.length < MAX_ITEMS ? (
      <>
        {unused.length > 0 && (
          <div ref={chips} className="flex flex-wrap gap-2">
            {unused.map((s) => (
              <button key={s} type="button" className="chip" disabled={busy} onClick={() => void add(s, "chip")}>
                {s}
              </button>
            ))}
          </div>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            // Enter on the keyboard leaves her in the box. A tap on Add does not put her back
            // there: on a phone that would bring the keyboard up again over her list.
            void add(words, "box", document.activeElement === box.current);
          }}
        >
          <input ref={box} className="input min-w-0 flex-1" value={words} onChange={(e) => setWords(e.target.value)} maxLength={MAX_LABEL} placeholder="Or your own words" aria-label="Your own words" enterKeyHint="done" />
          <button type="submit" className="btn" disabled={busy || !words.trim()}>
            Add
          </button>
        </form>
      </>
    ) : (
      <p ref={full} tabIndex={-1} className="muted text-sm outline-none">
        Five is the most. Remove one to add another.
      </p>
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
          <Fold title="Change the list" open={startedEmpty}>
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
      <p className="muted text-sm">Only you see this in the app. Each day starts clear, and the app keeps no history.</p>
    </>
  );
}
