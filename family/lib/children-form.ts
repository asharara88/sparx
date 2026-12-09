/**
 * Adding, putting away and bringing back a child (Members, Children; migration 7099's
 * subject_add, subject_archive, subject_restore). The form checks what it can before the call,
 * in the database's own words, and every refusal the database sends is said in plain words.
 * Pure: tested in children-form.test.ts. The server page and the form both import from here
 * (a helper exported from a "use client" file cannot run while a server page renders).
 */

/** As subject_add and subject_restore: a home holds at most this many children at a time. */
export const MAX_CHILDREN = 4;

export type Sex = "Girl" | "Boy";

export interface ChildDraft {
  name: string;
  /** "yyyy-mm-dd" from the date box; empty when not filled. */
  born: string;
  sex: Sex | null;
}

/** Two names are the same child's name when they differ only by case and outer spaces (as the database compares). */
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** "2026-02-30" is not a day: a date box can hold only real ones, a typed value can. */
function realDay(ymd: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

/**
 * What stops this child being added, in the words subject_add would use, or null when the
 * form may send it. `today` is the home's own date ("yyyy-mm-dd", todayYmd in its time zone),
 * as the database checks the birth date against it. The database checks every one of these again.
 */
export function addProblem(d: ChildDraft, active: { name: string }[], today: string): string | null {
  const name = d.name.trim();
  if (active.length >= MAX_CHILDREN) return `A home can have up to ${MAX_CHILDREN} children.`;
  if (!name) return "What is the child called?";
  if (name.length > 80) return "That name is too long: 80 letters at most.";
  if (!d.born) return `When was ${name} born?`;
  if (!realDay(d.born)) return "That is not a date. Pick the day from the calendar.";
  if (d.born > today) return "The birth date cannot be in the future.";
  if (active.some((c) => same(c.name, name))) return `There is already a child called ${name} here. Give this one another name, so nobody logs for the wrong child.`;
  return null;
}

/** Put away is offered only with two or more children: a home keeps at least one. */
export function canPutAway(activeCount: number): boolean {
  return activeCount >= 2;
}

/** The typed name matches the child's, as subject_archive compares them (case and outer spaces aside). */
export function nameMatches(typed: string, name: string): boolean {
  return typed.trim() !== "" && same(typed, name);
}

type Act = "add" | "archive" | "restore";

/** Said when a refusal came without words of its own (an older server, a lost answer). */
const FALLBACK: Record<string, string> = {
  not_allowed: "Only a parent can do that.",
  bad_input: "Something in the form is not right. Check the name and the birth date.",
  too_many: `A home can have up to ${MAX_CHILDREN} children.`,
  same_name: "Another child here has that name. Give one of them another name first.",
  not_found: "That child is not here any more. The list has been brought up to date.",
  bad_name: "Type the child's name exactly as it is.",
  last_child: "A home keeps at least one child.",
  timer_running: "A timer is running for this child. End it first.",
};

const FAILED: Record<Act, string> = {
  add: "The child was not added. Try again.",
  archive: "The child was not put away. Try again.",
  restore: "The child was not brought back. Try again.",
};

/**
 * One plain sentence for an answer from subject_add, subject_archive or subject_restore that was
 * not ok. The database's own message comes first (it names the child and the parents); a known
 * code without one gets the line above; a network or server error says nothing changed.
 */
export function refusal(act: Act, res: { ok?: boolean; error?: string; message?: string } | null | undefined, failed?: unknown): string {
  if (failed || !res) return navigatorOffline() ? "You are offline. Nothing was changed." : FAILED[act];
  const said = typeof res.message === "string" ? res.message.trim() : "";
  if (said) return said;
  return (res.error && FALLBACK[res.error]) || FAILED[act];
}

function navigatorOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** A put-away child as subjects_archived lists it. */
export interface PutAwayChild {
  id: string;
  name: string;
  birth_date: string | null;
}

/** subjects_archived's answer, or an empty list when it was refused or did not come. */
export function putAwayList(data: unknown): PutAwayChild[] {
  const r = data as { ok?: boolean; items?: PutAwayChild[] } | null;
  return r?.ok && Array.isArray(r.items) ? r.items : [];
}

/** Bring back is offered while the home has room; with four children the line says why not. */
export function canBringBack(activeCount: number): boolean {
  return activeCount < MAX_CHILDREN;
}
