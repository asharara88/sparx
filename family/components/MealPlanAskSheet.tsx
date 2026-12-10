"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import { dayLabel } from "@/lib/by-day";
import { todayYmd } from "@/lib/time";
import { possessive } from "@/lib/names";
import { ASK_NOT_HERE, type AskChange, type AskOk, type AskReply, type PlanAsk } from "@/lib/food/ask-types";
import { answerUse, NEW_DAY } from "@/lib/food/ask-take";
import { Sheet } from "./Sheet";

export type MealPlanAskSheetProps = { ask: PlanAsk; timezone: string; onClose: () => void; onTake: (days: AskChange[], asOf: string) => void };

/** The longest wish, in characters (lib/food/ask.ts `WISH_MAX`; the server cuts there too). */
const WISH_MAX = 120;

/**
 * The sheet of "Change the week" (DESIGN.md, "Feeding"). Asking: what should change, two
 * example chips that only put words in the box (a chip never sends, so a stray thumb cannot
 * spend), the box, and "Ask the helper": one booked call a tap (app/api/meals/plan/ask). The
 * answer: the changed days, each with what it held, and "Use these days" or "Keep mine". Nothing
 * is saved until "Use these days", and closing the sheet drops the answer: it is kept nowhere.
 * Closing while it waits stops the request.
 */
export function MealPlanAskSheet({ ask, timezone, onClose, onTake }: MealPlanAskSheetProps) {
  const [wish, setWish] = useState("");
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const [answer, setAnswer] = useState<(AskOk & { wish: string }) | null>(null);
  const [turned, setTurned] = useState(false);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  const name = possessive(ask.name);

  const close = () => {
    stop.current?.abort();
    onClose();
  };

  const addChip = (words: string) => {
    const now = wish.trim();
    if (now.includes(words)) return;
    const next = now ? `${now} ${words}` : words;
    if ([...next].length > WISH_MAX) return;
    setWish(next);
  };

  const send = async () => {
    const sent = wish.trim().replace(/\s+/g, " ");
    if (!sent || busy) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return setLine("No connection.");
    setBusy(true);
    setLine(null);
    const ctl = new AbortController();
    stop.current = ctl;
    try {
      const res = await fetch("/api/meals/plan/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ child: ask.child, wish: sent }), signal: ctl.signal });
      const reply = (await res.json().catch(() => null)) as AskReply | null;
      if (ctl.signal.aborted) return;
      if (!reply) return setLine("The helper could not answer this time. Your plan is as it was.");
      if (!reply.ok) return reply.error === "cancelled" ? undefined : setLine(reply.message);
      const use = answerUse(reply, ask.child, todayYmd(timezone));
      if (use === "other_child") return setLine(ASK_NOT_HERE);
      if (reply.days.length === 0) return setLine(reply.met === 1 ? "Nothing to change for that. Your plan is as it was." : `Nothing in ${name} foods fits that. Your plan is as it was.`);
      setTurned(use === "new_day");
      setAnswer({ ...reply, wish: sent });
    } catch {
      if (!ctl.signal.aborted) setLine(typeof navigator !== "undefined" && navigator.onLine === false ? "No connection." : "The helper could not answer this time. Your plan is as it was.");
    } finally {
      if (stop.current === ctl) stop.current = null;
      if (!ctl.signal.aborted) setBusy(false);
    }
  };

  const use = () => {
    if (!answer) return;
    // The home's day may have turned since the answer: "tomorrow" would then be today, which the helper never changes.
    if (answerUse(answer, ask.child, todayYmd(timezone)) !== "ok") return setTurned(true);
    onTake(answer.days, answer.today);
  };

  if (answer) {
    const today = todayYmd(timezone);
    return (
      <Sheet title="Changed days" onClose={close}>
        <p className="muted text-sm [overflow-wrap:anywhere]">{answer.wish}</p>
        <ul className="card flex flex-col p-0">
          {answer.days.map((c) => (
            <li key={c.date} className="row flex-col items-start gap-1 px-4 py-3">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold">{dayLabel(c.date, today)}</span>
                <span aria-hidden="true">·</span>
                {c.now.length === 0 ? (
                  <span>Nothing planned</span>
                ) : (
                  c.now.map((m, i) => (
                    <Fragment key={i}>
                      <span className="[overflow-wrap:anywhere]">
                        {m.food}
                        {i < c.now.length - 1 ? "," : ""}
                      </span>
                      {c.isNew[i] && <span className="pill pill-accent shrink-0">New</span>}
                    </Fragment>
                  ))
                )}
              </span>
              <span className="muted text-sm [overflow-wrap:anywhere]">{c.was.length === 0 ? "Was nothing planned" : `Was ${c.was.map((m) => m.food).join(", ")}`}</span>
            </li>
          ))}
        </ul>
        {answer.met === 0 && <p className="text-sm">Part of that could not be done from {name} foods.</p>}
        <p className="muted text-sm">
          From {name} own foods and the meal ideas. {ask.reader}
        </p>
        {turned ? (
          <p role="alert" className="notice notice-warn text-sm">
            {NEW_DAY}
          </p>
        ) : (
          <p className="muted text-sm">Nothing is saved yet.</p>
        )}
        <div className="flex flex-col gap-2">
          <button type="button" className="btn btn-primary btn-lg" disabled={turned} onClick={use}>
            Use these days
          </button>
          <button type="button" className="btn" onClick={close}>
            Keep mine
          </button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="Change the week" onClose={close}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <label htmlFor="ask-wish" className="font-semibold">
          What should change?
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Examples">
          {ask.chips.map((c) => (
            <button key={c.label} type="button" className="chip" disabled={busy} onClick={() => addChip(c.words)}>
              {c.label}
            </button>
          ))}
        </div>
        {/* The box never takes focus by itself: the chips stay in view. Enter is "Ask the helper". */}
        <input id="ask-wish" className="input" value={wish} onChange={(e) => setWish(e.target.value)} placeholder="Or say it in your own words" maxLength={WISH_MAX} disabled={busy} enterKeyHint="send" />
        <p className="muted text-sm">Today stays as it is.</p>
        {line && (
          <p role="alert" className="notice notice-warn text-sm">
            {line}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy || !wish.trim()}>
          {busy ? "Asking the helper…" : "Ask the helper"}
        </button>
      </form>
    </Sheet>
  );
}
