/**
 * "Change the week", one tap on the server: what `POST /api/meals/plan/ask` does, with
 * everything that talks to the world passed in, so lib/food/ask-flow.test.ts runs it with the
 * model and the database stubbed. lib/food/ask-run.ts wires it.
 *
 * The order is the point, and the test holds it. Everything before the booking is free:
 *   1. who asks: a parent of the home who may see the child and use the helper, not viewing as
 *      someone else; then a wish that is not empty;
 *   2. the switch (MEAL_IDEAS) and the model set up, before any read;
 *   3. the child: one of this home's children; its summary, the ideas shown to this viewer for
 *      her age, the Meal type, her log, and a week the helper may change (lib/food/ask.ts);
 *   4. the helper's daily allowance, booked once;
 *   5. exactly one model call (no retry: ask-run.ts);
 *   6. the answer, read as numbers and checked against Fill's own limits (`checkAnswer`);
 *   7. one audit row, which says what happened ("changed 2 days", "refused: new"), never the
 *      model's words.
 * Nothing is saved here: the parent takes the changed days on the phone, or keeps theirs.
 *
 * Pure (no "@/" imports): the unit tests load it as it is.
 */
import type { EntryType, HomeSummary, Me, RpcError } from "../types.ts";
import { can } from "../types.ts";
import { kids } from "../names.ts";
import type { FoodLog } from "./log.ts";
import { readPlan } from "./plan.ts";
import type { Recipe } from "./recipes.ts";
import { cardWordsOf, holdWindows, nextNewFood, readWatch, watchesOf, widenHolds } from "./watch.ts";
import { askState, checkAnswer, cleanWish, readAnswer, type AskCheckCode, type AskInput, type AskState } from "./ask.ts";
import { ASK_NOT_HERE, type AskReply } from "./ask-types.ts";

/** The audit row's note: the only thing it keeps of what happened, and the only number in it is a count of days. */
export const ASK_NOTES = {
  changed: (n: number) => `changed ${n} ${n === 1 ? "day" : "days"}`,
  nothing: "nothing to change",
  failed: "failed",
  cancelled: "cancelled",
  cut: "no answer: cut",
  declined: "no answer: declined",
  stopped: "no answer: stopped",
  noText: "no answer: no text",
  unreadable: "no answer: unreadable",
  refused: {
    day: "refused: day",
    rows: "refused: rows",
    option: "refused: option",
    held: "refused: held",
    allergen: "refused: allergen",
    new: "refused: new",
    running: "refused: running",
    twice: "refused: twice",
    watch: "refused: watch",
    save: "refused: save",
  } satisfies Record<AskCheckCode, string>,
} as const;

/** Every sentence the route answers with. */
export const ASK_WORDS = {
  empty: "Say what should change.",
  notAllowed: "A parent sets the plan.",
  preview: "Read only while viewing as someone else.",
  notHere: ASK_NOT_HERE,
  notConfigured: "The assistant is not set up yet (no ANTHROPIC_API_SECRET_KEY on the server).",
  noAnswer: "The helper could not answer this time. Your plan is as it was.",
  refused: "The helper's answer did not fit the plan's rules, so it is not shown. Your plan is as it was.",
  cancelled: "Stopped.",
} as const;

export type AskUsage = { model: string; input_tokens: number; output_tokens: number; ms: number; [k: string]: unknown };
/** What the one call gave back, kept to what the flow reads: how it stopped, the blocks by type (text only for text), and the counts. */
export type AskCallResult = { stop_reason: string | null; content: { type: string; text?: string }[]; usage: AskUsage };

/** The child as the plan screen reads it, for this viewer (lib/server/meals.ts `mealsView`). */
export type AskView = {
  /** The ideas are shown to this viewer for her age, and This week's plan opens in this home. */
  ideas: boolean;
  parent: boolean;
  mealType: EntryType | undefined;
  today: string;
  tz: string;
  ageDays: number | null;
  /** `ideasOf`: her band's ideas this home's Meal entry can hold. */
  ideasList: Recipe[];
  /** `allergenOptions`. */
  allergens: string[];
  /** The new-food watch runs for this child (lib/server/meals.ts `MealsView.watch`); absent: off. */
  watch?: boolean;
  /** When the tap came, ms, and her first birthday (lib/server/meals.ts `firstBirthdayOf`): for the watch. */
  now?: number;
  firstBirthday?: string | null;
};

/** Everything the flow asks of the world. Each is called at most once per tap. */
export interface AskDeps {
  /** The model can be called at all (a key or federation). */
  configured(): boolean;
  /** home_summary for this child. */
  summary(child: string): Promise<HomeSummary | RpcError | null>;
  view(summary: HomeSummary): AskView;
  /** Her meal log, or null when it could not be read. */
  readLog(summary: HomeSummary, view: AskView): Promise<FoodLog | null>;
  /** The helper's daily allowance: books the call, or says why not. */
  allowance(): Promise<{ ok: true } | RpcError>;
  /** The one request. Throws when it failed. */
  call(state: AskState, wish: string, signal?: AbortSignal): Promise<AskCallResult>;
  audit(note: string, wish: string, usage: Partial<AskUsage>): Promise<void>;
  /** friendlyModelError. */
  friendly(e: unknown): { message: string; setup: boolean };
}

export type AskTap = {
  me: Me;
  /** The page's child, as the phone sent it. */
  child: unknown;
  wish: unknown;
  /** MEAL_IDEAS is "parents" or "all" (lib/food/guide.ts `ideasLevel`). */
  ideasOn: boolean;
  signal?: AbortSignal;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const no = (error: string, message: string): AskReply => ({ ok: false, error, message });

export async function runAsk(tap: AskTap, deps: AskDeps): Promise<AskReply> {
  const { me } = tap;
  // 1. Who asks. Nothing is read before these.
  if (!can(me, "lana", "view") || me.role?.id !== "admin" || !can(me, "assistant", "view")) return no("not_allowed", ASK_WORDS.notAllowed);
  if (me.preview) return no("preview", ASK_WORDS.preview);
  const wish = cleanWish(tap.wish);
  if (!wish) return no("bad_request", ASK_WORDS.empty);
  // 2. The switch, then the model, before any read.
  if (!tap.ideasOn) return no("not_available", ASK_WORDS.notHere);
  if (!deps.configured()) return no("not_configured", ASK_WORDS.notConfigured);
  // 3. The child, her plan and her log.
  const kid = typeof tap.child === "string" && UUID.test(tap.child) ? kids(me).find((s) => s.id === tap.child) : undefined;
  if (!kid || !can(me, kid.module_id, "view")) return no("not_available", ASK_WORDS.notHere);
  let summary: HomeSummary | RpcError | null = null;
  try {
    summary = await deps.summary(kid.id);
  } catch {
    summary = null;
  }
  if (!summary || !summary.ok || summary.subject?.id !== kid.id) return no("not_available", ASK_WORDS.notHere);
  const view = deps.view(summary);
  if (!view.ideas || !view.parent || !view.mealType) return no("not_available", ASK_WORDS.notHere);
  let log: FoodLog | null = null;
  try {
    log = await deps.readLog(summary, view);
  } catch {
    log = null;
  }
  if (!log) return no("not_available", ASK_WORDS.notHere);
  const settings = summary.subject.settings;
  // With the new-food watch on: its holds widen the log (rule 19), and new foods wait for the next new food's day (rule 30).
  let newFrom: string | null = null;
  if (view.watch) {
    const stored = readWatch(settings);
    const watches = watchesOf(log, stored, summary.subject.id, view.today, view.tz, view.now ?? Date.now(), { cardWords: cardWordsOf(summary.subject.profile?.allergies), firstBirthday: view.firstBirthday ?? null });
    log = widenHolds(log, holdWindows(log, stored, view.tz, { firstBirthday: view.firstBirthday ?? null }));
    newFrom = nextNewFood(watches, view.today, view.tz).day;
  }
  const input: AskInput = {
    today: view.today,
    tz: view.tz,
    ageDays: view.ageDays,
    log,
    plan: readPlan(settings, view.today, { recipeRows: true }),
    ideas: view.ideasList,
    allergens: view.allergens,
    cardAllergies: summary.subject.profile?.allergies,
    newFrom,
  };
  const state = askState(input);
  if (state.off) return no("not_available", ASK_WORDS.notHere);
  if (tap.signal?.aborted) return no("cancelled", ASK_WORDS.cancelled);
  // 4. The day's helper turns.
  let allowed: { ok: true } | RpcError;
  try {
    allowed = await deps.allowance();
  } catch {
    allowed = { ok: true };
  }
  if (!allowed.ok) return no(allowed.error, allowed.message ?? ASK_WORDS.noAnswer);
  const audit = async (note: string, usage: Partial<AskUsage>) => {
    try {
      await deps.audit(note, wish, usage);
    } catch {
      /* the answer stands without its row */
    }
  };
  // 5. One call.
  const t0 = Date.now();
  let res: AskCallResult;
  try {
    res = await deps.call(state, wish, tap.signal);
  } catch (e) {
    const zero = { input_tokens: 0, output_tokens: 0, ms: Date.now() - t0 };
    if (tap.signal?.aborted) {
      await audit(ASK_NOTES.cancelled, zero);
      return no("cancelled", ASK_WORDS.cancelled);
    }
    await audit(ASK_NOTES.failed, zero);
    const f = deps.friendly(e);
    return no(f.setup ? "not_configured" : "failed", f.message);
  }
  // 6. The answer: a finished turn, its first text block, read as numbers, then checked.
  const text = res.content.find((b) => b.type === "text" && typeof b.text === "string")?.text;
  let note: string;
  let reply: AskReply;
  if (res.stop_reason !== "end_turn") {
    note = res.stop_reason === "refusal" ? ASK_NOTES.declined : res.stop_reason === "max_tokens" ? ASK_NOTES.cut : ASK_NOTES.stopped;
    reply = no("no_answer", ASK_WORDS.noAnswer);
  } else if (text === undefined) {
    note = ASK_NOTES.noText;
    reply = no("no_answer", ASK_WORDS.noAnswer);
  } else {
    const answer = readAnswer(text);
    if (!answer) {
      note = ASK_NOTES.unreadable;
      reply = no("no_answer", ASK_WORDS.noAnswer);
    } else {
      const checked = checkAnswer(state, input, answer);
      if (!checked.ok) {
        note = ASK_NOTES.refused[checked.code];
        reply = no("refused", ASK_WORDS.refused);
      } else {
        note = checked.days.length > 0 ? ASK_NOTES.changed(checked.days.length) : ASK_NOTES.nothing;
        reply = { ok: true, child: kid.id, today: view.today, met: checked.met, days: checked.days };
      }
    }
  }
  // 7. The audit row: the note and the counts, never the model's words.
  await audit(note, res.usage);
  return reply;
}
