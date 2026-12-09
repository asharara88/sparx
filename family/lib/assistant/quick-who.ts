/**
 * Whose is a typed quick log ("120 ml bottle", "Adam wet diaper"), in a home with two or more
 * children (DESIGN.md, "More than one child"; free, no model call). With one child none of this
 * runs: the log is the child's, as always.
 *
 * - One child named (by the helper's matcher's keys: the name, the Arabic and Russian names):
 *   saved for that child, the line says the name.
 * - Nobody named: nothing is saved; "Whose?" with the names as buttons. Never the last child
 *   logged for, never the first child.
 * - Two or more named, or a name that cannot be told apart: the full helper.
 * - What the phone saves itself: feeds and diapers for any child when all the children are the
 *   same stage (all under, or all over, the toddler line); feeds, diapers and sleep for the
 *   child on screen always. Anything else (sleep for the child not on screen, a mixed-age home's
 *   other child) goes to the full helper, as every such log does today.
 *
 * Pure: tested in quick-who.test.ts.
 */
import { nameKey, type NamedChild } from "./which-child.ts";

/**
 * The toddler line as lib/stage.ts draws it (12 months of 30.4375 days, from the birth date to
 * the home's date), kept here so the Ask sheet on every screen does not load the age tables
 * (quick-who.test.ts holds the two together).
 */
export function pastToddlerLine(birth: string, today: string): boolean {
  return Math.floor((Date.parse(today) - Date.parse(birth)) / 86_400_000) / 30.4375 >= 12;
}

export type QuickKind = "bottle" | "diaper" | "sleep_start" | "sleep" | "wake";

export interface WhoChild extends NamedChild {
  birth_date: string | null;
}

export type QuickWho<T> = { save: T } | { ask: T[] } | { helper: true };

/** Every name a child goes by, compared as the matcher compares. */
function keysOf(c: NamedChild): string[] {
  return [...new Set([nameKey(c.name), ...Object.values(c.names ?? {}).map(nameKey)].filter(Boolean))];
}

/** The children a sentence names: each whose name (in any language given) is a whole word of it. */
export function namedIn<T extends NamedChild>(kids: T[], sentence: string): T[] {
  const words = ` ${(nameKey(sentence).match(/[\p{L}\p{M}]+/gu) ?? []).join(" ")} `;
  return kids.filter((k) => keysOf(k).some((key) => words.includes(` ${(key.match(/[\p{L}\p{M}]+/gu) ?? []).join(" ")} `)));
}

/** The sentence with every child's name taken out ("Adam's", "for Adam"), so the plain reader sees only the log. */
export function withoutNames(kids: NamedChild[], sentence: string): string {
  let s = ` ${sentence} `;
  for (const key of kids.flatMap(keysOf)) {
    const esc = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    s = s.replace(new RegExp(`(^|[^\\p{L}\\p{M}])${esc}(?:['’]s)?(?=$|[^\\p{L}\\p{M}])`, "giu"), "$1 ");
  }
  return s.replace(/\s+/g, " ").trim();
}

/** All the children on one side of the toddler line on the home's date (a missing birth date is a baby, as everywhere). */
export function sameStage(kids: { birth_date: string | null }[], today: string): boolean {
  const toddler = kids.map((k) => (k.birth_date ? pastToddlerLine(k.birth_date, today) : false));
  return toddler.every((t) => t === toddler[0]);
}

/** The phone may save this kind for this child itself; otherwise the helper does. */
export function phoneMaySave(kind: QuickKind, child: { id: string }, shownId: string, kids: { birth_date: string | null }[], today: string): boolean {
  if (child.id === shownId) return true;
  return (kind === "bottle" || kind === "diaper") && sameStage(kids, today);
}

export function quickWho<T extends WhoChild>(kids: T[], sentence: string, kind: QuickKind, shownId: string, today: string): QuickWho<T> {
  const named = namedIn(kids, sentence);
  if (named.length > 1) return { helper: true };
  if (named.length === 0) return { ask: kids };
  return phoneMaySave(kind, named[0], shownId, kids, today) ? { save: named[0] } : { helper: true };
}

/** "Whose?" in the member's language. */
export function whoseQuestion(lang: string | null | undefined): string {
  return lang === "ar" ? "لمن؟" : lang === "ru" ? "Чьё?" : "Whose?";
}
