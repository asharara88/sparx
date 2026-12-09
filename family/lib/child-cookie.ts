/**
 * Which child a phone shows, in a home with two or more children ("More than one child",
 * DESIGN.md). The phone keeps the last child it showed in a cookie: up to six child ids joined
 * by ".", newest first, so each home the phone visits keeps its own last child. The cookie is
 * only ever a wish: an id that is not one of this home's active children (stale, put away,
 * another home's) is passed over, and the first child shows. With one child there is nothing to
 * choose and every answer here is "nothing" (null, or the object unchanged), so a one-child
 * home never carries a new key, prop or cookie.
 *
 * No imports: the node test runner loads this file (child-cookie.test.ts).
 */
export const CHILD_COOKIE = "elnunu_child";
export const CHILD_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
/** How many children's ids the cookie keeps, across every home the phone visits. */
export const CHILD_COOKIE_KEEP = 6;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Kid {
  id: string;
  kind?: string | null;
}

/** The ids the cookie holds, newest first: only uuids, lower case, no repeats, at most six. */
export function childIds(cookie: string | null | undefined): string[] {
  const out: string[] = [];
  for (const part of String(cookie ?? "").split(".")) {
    const id = part.trim().toLowerCase();
    if (UUID.test(id) && !out.includes(id)) out.push(id);
    if (out.length >= CHILD_COOKIE_KEEP) break;
  }
  return out;
}

/** The home's children in the one order (me().subjects keeps it; nothing here re-sorts). */
function childrenOf(subjects: Kid[] | null | undefined): Kid[] {
  return (subjects ?? []).filter((s) => !s.kind || s.kind === "child");
}

/**
 * The child this phone shows: null with fewer than two children (or none known), else the
 * newest id in the cookie that is one of `subjects`, else the first child.
 */
export function shownChild(subjects: Kid[] | null | undefined, cookie: string | null | undefined): string | null {
  const kids = childrenOf(subjects);
  if (kids.length < 2) return null;
  const mine = new Set(kids.map((k) => k.id.toLowerCase()));
  const hit = childIds(cookie).find((id) => mine.has(id));
  return hit ? kids.find((k) => k.id.toLowerCase() === hit)!.id : kids[0].id;
}

/** The cookie with `id` first: a repeat is dropped, the oldest beyond six fall off. */
export function withChild(cookie: string | null | undefined, id: string): string {
  const head = id.trim().toLowerCase();
  if (!UUID.test(head)) return childIds(cookie).join(".");
  return [head, ...childIds(cookie).filter((x) => x !== head)].slice(0, CHILD_COOKIE_KEEP).join(".");
}

/**
 * me() as the app reads it: with two or more children, `shown` is added (the child this phone
 * shows); with one child, or a refusal, the very same object comes back.
 */
export function withShown<T>(me: T, cookie: string | null | undefined): T {
  const m = me as { ok?: boolean; subjects?: Kid[] } | null;
  if (!m || m.ok !== true) return me;
  const shown = shownChild(m.subjects, cookie);
  return shown ? ({ ...m, shown } as T) : me;
}

/**
 * Where a switch goes afterwards: a path of this site only ("/baby?tab=week"), never another
 * site ("//evil", "https://..."), never a back-slash trick; anything else is Home.
 */
export function safeNext(next: unknown): string {
  const s = typeof next === "string" ? next.trim() : "";
  if (!s.startsWith("/") || s.startsWith("//") || s.includes("\\") || /[\u0000-\u001f]/.test(s)) return "/";
  return s.slice(0, 512);
}
