/**
 * The vaccine card, step 3 of 3: what the check screen shows, worked out here so the screen only
 * draws it (components/VaccineCard.tsx) and the unit tests read it (card-steps.test.ts).
 *
 * The reading is checked one visit at a time, against the book as it is now: a line the matcher
 * found clear may since be in the book, and a dose in the book on another date may since have been
 * undone. A line already decided from this card (saved, already there, skipped, not in the list)
 * is never offered again: `vaccine_card_confirm` refuses it, so even a saved dose that was later
 * undone in the book is added there by hand, not from the card a second time.
 *
 * Every word here is about the reading, never about timing or what a vaccine does.
 * Pure (no "@/" imports): the unit tests load it as it is.
 */
import { SCHEDULE_KIND, type BookLine, type ProposalLine } from "./card-match.ts";

export type Outcome = "saved" | "already" | "skipped" | "not_listed";

/** One line as the check shows it now. `decided` is what became of it from this card, if anything. */
export interface LiveLine {
  idx: number;
  line: ProposalLine;
  decided: Outcome | null;
}

export interface Step {
  /** The book's visit ("2 months"), or null for the last step: lines not in the book's list. */
  visit: string | null;
  lines: LiveLine[];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-03-12" → "12 Mar 2026"; anything else as it is. */
export function fmtDay(ymd: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? "");
  if (!m) return ymd ?? "";
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/** The book's name for a vaccine without its brand: "Hexavalent (Infanrix Hexa)" → "Hexavalent". */
export function shortVaccine(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*$/, "").trim() || name;
}

/** "Hexavalent, dose 2" for a book line; the card's own words when it is none of the book's. */
export function lineTitle(line: ProposalLine, book: BookLine[], picked?: string | null): string {
  const id = picked ?? line.schedule_id;
  const b = id ? book.find((x) => x.id === id) : null;
  if (b) return `${shortVaccine(b.vaccine)}, dose ${b.dose}`;
  const any = line.options.map((o) => book.find((x) => x.id === o)).find(Boolean);
  if (any) return shortVaccine(any.vaccine);
  return line.as_written || "A line of the card";
}

/** "Card: Hexyon · 12/03/26": the card's words under each row. */
export function cardWords(line: ProposalLine): string {
  return `Card: ${[line.as_written, line.date_as_written].filter((s) => s && s.trim()).join(" · ") || "no words read"}`;
}

/** The line against the book as it is now. Only a line not yet decided changes. */
export function liveLine(line: ProposalLine, book: BookLine[]): ProposalLine {
  if (!line.schedule_id || line.state === "not_listed" || line.state === "which_dose") return line;
  const b = book.find((x) => x.id === line.schedule_id);
  // A line gone from the book's active list is not one to save any more.
  if (!b) return { ...line, state: "not_listed", schedule_id: null, book_date: null };
  if (b.given) {
    const state = line.given_on && line.given_on !== b.given.given_on ? "conflict" : "already";
    return { ...line, state, book_date: b.given.given_on };
  }
  if (line.state === "already" || line.state === "conflict") {
    // In the book then, not now (it was undone): as the matcher would have said with an empty book.
    const state = !line.given_on ? "empty_date" : line.flags.length > 0 ? "check" : "clear";
    return { ...line, state, book_date: null };
  }
  return line;
}

/** The visit a line is checked under: its own line's, or for "which dose?" its first choice's. */
function visitOf(line: ProposalLine, book: BookLine[]): string | null {
  const id = line.schedule_id ?? line.options[0] ?? null;
  return id ? (book.find((x) => x.id === id)?.visit ?? null) : null;
}

/**
 * The steps still to check, in the book's order: each visit with a line not yet decided, then, when
 * any line is not among the book's, that last step. A visit's decided lines show with it, greyed.
 */
export function buildSteps(lines: ProposalLine[], outcomes: Record<string, string>, book: BookLine[]): Step[] {
  const live: LiveLine[] = lines.map((l, idx) => ({ idx, line: liveLine(l, book), decided: (outcomes[String(idx)] as Outcome | undefined) ?? null }));
  const visits = [...new Set(book.map((b) => b.visit))];
  const byVisit = new Map<string, LiveLine[]>();
  const notListed: LiveLine[] = [];
  for (const l of live) {
    const v = l.line.state === "not_listed" ? null : visitOf(l.line, book);
    if (!v) {
      if (!l.decided) notListed.push(l);
      continue;
    }
    byVisit.set(v, [...(byVisit.get(v) ?? []), l]);
  }
  const steps: Step[] = [];
  for (const v of visits) {
    const group = byVisit.get(v);
    if (group && group.some((l) => !l.decided)) steps.push({ visit: v, lines: group });
  }
  if (notListed.length) steps.push({ visit: null, lines: notListed });
  return steps;
}

/**
 * "Which vaccine" under Change: the child's lines of the same kind not yet in the book and not
 * taken by another open line of this reading (two rows never take one line), in dose order.
 */
export function changeOptions(l: LiveLine, all: LiveLine[], book: BookLine[], picks: Record<number, string | null | undefined> = {}): BookLine[] {
  const taken = new Set(all.filter((o) => o.idx !== l.idx && !o.decided).map((o) => picks[o.idx] ?? o.line.schedule_id).filter((x): x is string => !!x));
  return book.filter((b) => SCHEDULE_KIND[b.id] === l.line.kind && !b.given && !taken.has(b.id)).sort((a, b) => a.dose - b.dose);
}

/** The grey words for a line that is not to be ticked, or null when it is. */
export function greyWords(l: LiveLine, book: BookLine[]): string[] | null {
  if (l.decided === "saved") {
    const b = l.line.schedule_id ? book.find((x) => x.id === l.line.schedule_id) : null;
    return b?.given ? ["Saved from this card"] : ["Saved from this card, then undone in the book.", "Add it in the book by hand."];
  }
  if (l.decided === "already") return ["Already in the book"];
  if (l.decided === "skipped") return ["Skipped"];
  if (l.decided === "not_listed") return ["Kept with this reading"];
  if (l.line.state === "already") return ["Already in the book"];
  if (l.line.state === "conflict") return [`In the book: ${fmtDay(l.line.book_date)}. Card: ${fmtDay(l.line.given_on)}.`, "To use the card's date, undo it in the book first."];
  return null;
}

/** "Saved 7 doses to Maya's book. 2 lines are not in the book's list." */
export function doneSentence(outcomes: Record<string, string>, name: string): string {
  const vals = Object.values(outcomes);
  const saved = vals.filter((v) => v === "saved").length;
  const off = vals.filter((v) => v === "not_listed").length;
  const first = saved === 0 ? `Nothing new was saved to ${name}'s book.` : `Saved ${saved} ${saved === 1 ? "dose" : "doses"} to ${name}'s book.`;
  return off === 0 ? first : `${first} ${off} ${off === 1 ? "line is" : "lines are"} not in the book's list.`;
}

/** "The card says born 3 May 2025. Maya: 9 Jan 2026. Is this Maya's card?" */
export function birthQuestion(cardBirth: string, name: string, childBirth: string | null): string {
  return `The card says born ${fmtDay(cardBirth)}. ${name}: ${childBirth ? fmtDay(childBirth) : "no birth date"}. Is this ${name}'s card?`;
}

/** What a row holds while it is checked: ticked, its date box opened, a date typed, a dose picked, place and batch. */
export interface RowEdit {
  ticked?: boolean;
  opened?: boolean;
  date?: string | null;
  picked?: string | null;
  /** "Not one of these": the line goes to the last step, kept as text. */
  notOne?: boolean;
  place?: string | null;
  batch?: string | null;
}

export type ConfirmLine =
  | { idx: number; schedule_id: string; given_on: string; place: string | null; batch: string | null }
  | { idx: number; outcome: "skipped" | "not_listed" };

/**
 * What "Save ticked" sends for one visit: each ticked row as a dose; each other row of the visit
 * that is still open (and not in the book on another date, which stays open for an undo) as
 * skipped. "Skip this visit" (`skipAll`) marks every open row skipped, the one on another date too.
 * A row moved off the book's list ("Not one of these") is kept as not listed.
 */
export function confirmLines(step: Step, edits: Record<number, RowEdit>, skipAll = false): ConfirmLine[] {
  const out: ConfirmLine[] = [];
  for (const l of step.lines) {
    if (l.decided) continue;
    const e = edits[l.idx] ?? {};
    if (step.visit === null || e.notOne) {
      out.push({ idx: l.idx, outcome: "not_listed" });
      continue;
    }
    const id = e.picked ?? l.line.schedule_id;
    // A date box emptied by hand is empty, not the card's date again.
    const date = e.date !== undefined ? e.date : l.line.given_on;
    if (!skipAll && e.ticked && id && date) {
      out.push({ idx: l.idx, schedule_id: id, given_on: date, place: e.place !== undefined ? e.place : l.line.place, batch: e.batch !== undefined ? e.batch : l.line.batch });
      continue;
    }
    if (!skipAll && l.line.state === "conflict") continue;
    out.push({ idx: l.idx, outcome: "skipped" });
  }
  return out;
}
