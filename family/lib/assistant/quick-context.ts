import type { EntryType, HomeSummary, Me, OngoingEntry, RpcError } from "@/lib/types";
import { can } from "@/lib/types";

/** A child the typed quick log may save for, in a home with two or more (the one order). */
export interface QuickChild {
  id: string;
  name: string;
  /** The name in other languages, as the helper's matcher reads them. */
  names?: Record<string, string>;
  birth_date: string | null;
}

/**
 * What a screen needs to save plain logs on the phone ("120 ml bottle", "wet nappy"): the
 * child on screen, her feed, diaper and sleep types, any running sleep, and whether Undo may
 * delete. Built on the server from home_summary (Home and Ask), read by the Assistant. Not in a
 * "use client" file, so server pages can call it.
 *
 * With two or more children it also carries `children` (lib/assistant/quick-who.ts decides
 * whose a sentence is, and asks "Whose?" when it names nobody); `subjectId` stays the child on
 * screen. With one child the object is exactly as it always was.
 */
export interface QuickContext {
  subjectId: string;
  subjectName: string;
  types: EntryType[];
  ongoing: OngoingEntry[];
  canDelete: boolean;
  children?: QuickChild[];
}

/** Null when the member may not add to the log. */
export function quickContextOf(summary: HomeSummary | RpcError | null | undefined, me: Me): QuickContext | null {
  if (!summary || !summary.ok || !can(me, "lana", "add")) return null;
  const kids = (me.subjects ?? []).filter((s) => s.kind === "child");
  return {
    subjectId: summary.subject.id,
    subjectName: summary.subject.name,
    types: summary.types.filter((t) => ["feed", "diaper", "sleep"].includes(t.key)),
    ongoing: summary.ongoing,
    canDelete: can(me, "lana", "delete"),
    ...(kids.length >= 2 ? { children: kids.map((k) => ({ id: k.id, name: k.name, ...(k.names && Object.keys(k.names).length ? { names: k.names } : {}), birth_date: k.birth_date })) } : {}),
  };
}
