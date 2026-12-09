/**
 * The child switch's decision (app/api/child/switch/route.ts), kept apart from Next so the node
 * test runner can try every refusal: a post from another site, a home with one child, an id that
 * is not one of this home's children, and a `next` that leaves the site.
 * No imports beyond child-cookie.ts, which has none.
 */
import { safeNext, withChild } from "./child-cookie.ts";

export type SwitchAnswer =
  | { status: 303; location: string; cookie: string }
  | { status: 400 | 401 | 403; error: "cross_site" | "not_signed_in" | "one_child" | "not_your_child" | "bad_request" };

interface Kid {
  id: string;
  kind?: string | null;
}

export function decideSwitch(a: {
  sameOrigin: boolean;
  me: { ok?: boolean; subjects?: Kid[] } | null;
  child: unknown;
  next: unknown;
  cookie: string | null | undefined;
}): SwitchAnswer {
  if (!a.sameOrigin) return { status: 403, error: "cross_site" };
  if (!a.me || a.me.ok !== true) return { status: 401, error: "not_signed_in" };
  const kids = (a.me.subjects ?? []).filter((s) => !s.kind || s.kind === "child");
  if (kids.length < 2) return { status: 400, error: "one_child" };
  const id = typeof a.child === "string" ? a.child.trim().toLowerCase() : "";
  if (!id) return { status: 400, error: "bad_request" };
  const kid = kids.find((k) => k.id.toLowerCase() === id);
  if (!kid) return { status: 400, error: "not_your_child" };
  return { status: 303, location: safeNext(a.next), cookie: withChild(a.cookie, kid.id) };
}
