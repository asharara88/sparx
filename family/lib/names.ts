/**
 * Who the app is about. The child's name comes from the database
 * (care_subjects, carried on me().subjects), never from code, so the same build
 * serves any household. Pure functions, testable without React.
 */
import type { Me, SubjectName } from "./types";

type Named = Pick<Me, "subjects"> & { shown?: string };

/** The home's children, in the one order (me().subjects keeps it: sort, created_at, id). */
export function kids(me: Named | null | undefined): SubjectName[] {
  return me?.subjects?.filter((s) => s.kind === "child") ?? [];
}

/** Two or more children: every new word, prop and control about the child sits behind this. */
export function manyChildren(me: Named | null | undefined): boolean {
  return kids(me).length >= 2;
}

/**
 * The child this screen is about: the one this phone shows (me.shown, set by meOnce in a home
 * with two or more children), else the first child as always. Callers that ask rpc("me")
 * themselves have no `shown` and must not use this for "the child on screen"
 * (lib/no-first-child.test.ts).
 */
export function child(me: Named | null | undefined): SubjectName | null {
  const all = kids(me);
  return (me?.shown ? all.find((s) => s.id === me.shown) : undefined) ?? all[0] ?? null;
}

/** The first child, for what stays the home's in this version: the night, the story, the medals' "since she was born". */
export function firstChild(me: Named | null | undefined): SubjectName | null {
  return kids(me)[0] ?? null;
}

/** The child with this id (an entry's own subject_id), or null. */
export function childById(me: Named | null | undefined, id: string | null | undefined): SubjectName | null {
  return (id && kids(me).find((s) => s.id === id)) || null;
}

/**
 * The child a part of a page is about, by the id the page was drawn with (its summary's
 * subject), else the child on screen. With one child both are the one child.
 */
export function childFor(me: Named | null | undefined, id: string | null | undefined): SubjectName | null {
  return childById(me, id) ?? child(me);
}

/** A child's name, in the member's language when the household gave one. */
export function nameOf(c: Pick<SubjectName, "name" | "names"> | null | undefined, lang?: string | null): string {
  if (!c) return "the baby";
  return (lang && c.names?.[lang]) || c.name;
}

/** The child's name, in the member's language when the household gave one. */
export function childName(me: Named | null | undefined, lang?: string | null): string {
  return nameOf(child(me), lang);
}

/**
 * The name a sheet, a button or a message carries: the child's name in a home with two or more
 * children, null with one (so the words stay today's). `name` is the page's own child.
 */
export function nameIfMany(me: Named | null | undefined, name: string | null | undefined): string | null {
  return manyChildren(me) && name ? name : null;
}

/** The log's name, where the home's log is named: "Lana's log" with one child, "the children's log" with more. */
export function logName(me: Named | null | undefined): string {
  return manyChildren(me) ? "the children's log" : `${possessive(childName(me))} log`;
}

/**
 * The name of the child with this id (the page's own child, by the id it was drawn with) in a
 * home with two or more children; null with one, so every sheet and button keeps today's words.
 */
export function namedChild(me: Named | null | undefined, id: string | null | undefined): string | null {
  return manyChildren(me) ? (childById(me, id)?.name ?? null) : null;
}

/** The queued entry's name field: present only with two or more children (lib/offline.ts). */
export function queuedName(name: string | null | undefined): { subject_name?: string } {
  return name ? { subject_name: name } : {};
}

/** A component's `childName` prop, present only with two or more children (a one-child page's props stay as they were). */
export function childProp(me: Named | null | undefined, name: string | null | undefined): { childName?: string } {
  const n = nameIfMany(me, name);
  return n ? { childName: n } : {};
}

/** The save message: "Feed saved." with one child, "Maya: feed saved." with two or more. */
export function savedFor(said: string, name: string | null | undefined): string {
  return name ? `${name}: ${said.charAt(0).toLowerCase()}${said.slice(1)}` : said;
}

/** A save button: "Save" with one child, "Save for Maya" with two or more. */
export function saveFor(words: string, name: string | null | undefined): string {
  return name ? `${words} for ${name}` : words;
}

/** "Feed" with one child (`name` null), "Feed · Maya" with two or more. */
export function forChild(words: string, name: string | null | undefined): string {
  return name ? `${words} · ${name}` : words;
}

/** "Lana's", "James'". */
export function possessive(name: string): string {
  return /s$/i.test(name) ? `${name}'` : `${name}'s`;
}

export interface Pronouns {
  /** she / he / they */
  they: string;
  /** her / him / them */
  them: string;
  /** her / his / their */
  their: string;
  /** is / is / are */
  is: string;
  /** was / was / were */
  was: string;
  /** The verb's "s": "she naps", "they nap". s / s / "" */
  s: string;
}

/**
 * The child's recorded sex as the app reads it: "girl", "boy" or null for anything else.
 * Case does not matter; nothing else is trimmed or guessed (" girl" and "woman" are null).
 * Pronouns, the growth curves and every sentence the app writes about the child go through it.
 */
export function sexOf(raw: string | null | undefined): "girl" | "boy" | null {
  const s = (raw ?? "").toLowerCase();
  if (s === "girl" || s === "female" || s === "f") return "girl";
  if (s === "boy" || s === "male" || s === "m") return "boy";
  return null;
}

/** English pronouns for a subject from its recorded sex; they/them when unknown. */
export function pronouns(sex: string | null | undefined): Pronouns {
  const s = sexOf(sex);
  if (s === "girl") return { they: "she", them: "her", their: "her", is: "is", was: "was", s: "s" };
  if (s === "boy") return { they: "he", them: "him", their: "his", is: "is", was: "was", s: "s" };
  return { they: "they", them: "them", their: "their", is: "are", was: "were", s: "" };
}

export function childPronouns(me: Named | null | undefined): Pronouns {
  return pronouns(child(me)?.sex);
}

/** Capitalise the first letter: "she" → "She". */
export function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
