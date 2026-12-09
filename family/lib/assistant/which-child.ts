/**
 * Which child a name in a request means, in a home with more than one child. The helper never
 * guesses: a name that fits no child, or more than one, or no name at all, is a question to the
 * member ("Which child?", the names as buttons), never the first child.
 *
 * The order of the tries: the name as the home wrote it, then the names in other languages the
 * family gave (profile.names: Arabic, Russian...), then the start of a name, only when it fits
 * exactly one child. "Ali" against Ali and Alia is Ali; "Al" is a question. The module id
 * ("lana") is not a name and is never matched, so a second child called Lana is found by her
 * name and the first child is not found by the module's.
 *
 * Pure, no imports: unit tested in which-child.test.ts.
 */

export interface NamedChild {
  id: string;
  name: string;
  /** The name in other languages, e.g. { ar: "لانا", ru: "Лана" }. */
  names?: Record<string, string> | null;
}

export type ChildMatch<T extends NamedChild> =
  | { ok: true; child: T }
  /** "none": no name given; "unknown": a name that fits nobody; "unclear": it fits more than one. */
  | { ok: false; why: "none" | "unknown" | "unclear"; options: T[] };

/**
 * A name as it is compared: trimmed, one space, lower case (Cyrillic too), "ё" as "е", the
 * Arabic short vowels dropped and the alef forms as one, and a trailing "'s" gone ("Adam's").
 */
export function nameKey(raw: unknown): string {
  return String(raw ?? "")
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/['’]s$/u, "")
    .trim();
}

/** Every name a child goes by, as compared: the home's own first, then the other languages. */
function keysOf(c: NamedChild): string[] {
  return [...new Set([nameKey(c.name), ...Object.values(c.names ?? {}).map(nameKey)].filter(Boolean))];
}

export function whichChild<T extends NamedChild>(kids: T[], said: unknown): ChildMatch<T> {
  const q = nameKey(said);
  if (!q) return { ok: false, why: "none", options: kids };
  const one = (hits: T[]): ChildMatch<T> | null => (hits.length === 1 ? { ok: true, child: hits[0] } : hits.length > 1 ? { ok: false, why: "unclear", options: hits } : null);
  return (
    one(kids.filter((c) => nameKey(c.name) === q)) ??
    one(kids.filter((c) => keysOf(c).includes(q))) ??
    one(kids.filter((c) => keysOf(c).some((k) => k.startsWith(q)))) ?? { ok: false, why: "unknown", options: kids }
  );
}

/** The one-tap question when the child is not clear, in the member's language. */
export function whichChildQuestion(lang: string | null | undefined): string {
  return lang === "ar" ? "أي طفل؟" : lang === "ru" ? "Какой ребёнок?" : "Which child?";
}
