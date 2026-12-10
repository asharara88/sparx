/**
 * "Change the week" (Meals PR 3): the shapes the route answers with and the page hands down.
 * Types and one plain sentence only, so a "use client" file may import it: the rules live in
 * lib/food/ask.ts, which no client file loads (lib/food/ask.test.ts holds that).
 */
import type { PlanMeal } from "./plan.ts";

/** One changed day: its meals before and after, and for each meal after it the plan's pill "New" (not in her log under this name). */
export type AskChange = { date: string; was: PlanMeal[]; now: PlanMeal[]; isNew: boolean[] };
/** A checked answer: the child it is for, the home's date it was made on, whether the whole wish was met, and the changed days (none: nothing to change). */
export type AskOk = { ok: true; child: string; today: string; met: 0 | 1; days: AskChange[] };
export type AskCode =
  | "bad_request"
  | "not_signed_in"
  | "no_member"
  | "not_allowed"
  | "preview"
  | "not_available"
  | "not_configured"
  | "limit"
  | "failed"
  | "no_answer"
  | "refused"
  | "cancelled";
export type AskError = { ok: false; error: AskCode | string; message: string };
export type AskReply = AskOk | AskError;

/** What the plan page hands the client, only when the button shows: the child, the name for the sheet's lines, the reader line, and the chips with the words each puts in the box. */
export type PlanAsk = { child: string; name: string; reader: string; chips: { label: string; words: string }[] };

/** Said when the helper may not change this plan: by the server, and by the sheet for an answer about another child. */
export const ASK_NOT_HERE = "The helper cannot change this plan. Change it by hand.";
