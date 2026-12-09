/**
 * Words about the children who are not on screen, in a home with two or more
 * (DESIGN.md, "More than one child"). Two things only, both free: the one state line per child
 * in Home's switch ("fed 3 h ago · asleep 40 min", from children_now()), and Home's one alert
 * line for a vaccine or treatment due for a child not on screen, name first (care_due_list
 * already answers for every child). With one child nothing here is called.
 * Pure: tested in children.test.ts.
 */

/** How long, as Home's rows say it: minutes, then hours and minutes, whole hours from six on. */
function span(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  if (m >= 360) return `${Math.round(m / 60)} h`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

/** One child's line in the switch: "fed 3 h ago · asleep 40 min"; empty when nothing is known. */
export function stateLine(row: { last_feed_at?: string | null; asleep_since?: string | null }, nowMs: number): string {
  const parts: string[] = [];
  const fed = row.last_feed_at ? Date.parse(row.last_feed_at) : NaN;
  // A gap of more than a day says nothing true about now (DESIGN.md rule 6).
  if (Number.isFinite(fed) && nowMs - fed >= 0 && nowMs - fed < 24 * 3_600_000) parts.push(nowMs - fed < 60_000 ? "fed just now" : `fed ${span((nowMs - fed) / 60_000)} ago`);
  const slept = row.asleep_since ? Date.parse(row.asleep_since) : NaN;
  if (Number.isFinite(slept) && nowMs - slept >= 0) parts.push(`asleep ${span((nowMs - slept) / 60_000)}`);
  return parts.join(" · ");
}

/** "Maya", "Maya and Adam", "Maya, Adam and Zayd". */
export function andNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export interface DueLike {
  subject_id: string;
  kind: "treatment" | "interval" | "vaccine";
  label: string;
  visit?: string;
  due_at: string;
  overdue: boolean;
}

export interface OtherDue {
  /** The other children due the same vaccine visit as the child on screen: their names join its line. */
  sameVisit: string[];
  /** One line for the children not on screen, or null: the first child named is the one a tap shows. */
  line: { childIds: string[]; words: string; overdue: boolean; href: "/baby/vaccines" | "/baby/medicine" } | null;
}

/**
 * Home's alert across children. `shownVaccine` is the vaccine item Home already shows for the
 * child on screen (or none). A treatment counts once it is due; a vaccine as Home counts it
 * for the child on screen (anything care_due_list lists). Most pressing first: overdue, then a
 * vaccine before a treatment, then the earliest.
 */
export function otherDue(due: DueLike[], shownId: string, kids: { id: string; name: string }[], shownVaccine: DueLike | null | undefined, nowMs: number): OtherDue {
  const none: OtherDue = { sameVisit: [], line: null };
  if (kids.length < 2) return none;
  const nameOf = new Map(kids.map((k) => [k.id, k.name]));
  const theirs = due.filter((d) => d.subject_id !== shownId && nameOf.has(d.subject_id) && (d.kind === "vaccine" || (d.kind === "treatment" && (d.overdue || Date.parse(d.due_at) <= nowMs))));
  // Twins due the same visit: one line naming both, the child on screen first.
  const same = shownVaccine ? theirs.filter((d) => d.kind === "vaccine" && !!d.visit && d.visit === shownVaccine.visit && d.overdue === shownVaccine.overdue) : [];
  const sameIds = new Set(same.map((d) => d.subject_id));
  // Only the items merged into the shared line leave: another child's older overdue visit stays.
  const merged = new Set(same);
  const rest = theirs.filter((d) => !merged.has(d));
  const rank = (d: DueLike) => (d.overdue ? 0 : 2) + (d.kind === "vaccine" ? 0 : 1);
  rest.sort((a, b) => rank(a) - rank(b) || Date.parse(a.due_at) - Date.parse(b.due_at));
  const top = rest[0];
  let line: OtherDue["line"] = null;
  if (top) {
    // Every child with the same kind of item joins the line; the order is the home's.
    const ids = kids.map((k) => k.id).filter((id) => rest.some((d) => d.subject_id === id && d.kind === top.kind && d.overdue === top.overdue));
    const names = andNames(ids.map((id) => nameOf.get(id)!));
    const words = top.kind === "vaccine" ? (top.overdue ? "vaccine overdue" : ids.length > 1 ? "vaccines due" : "a vaccine is due") : top.overdue ? `${top.label} overdue` : `${top.label} due`;
    line = { childIds: ids, words: `${names}: ${words}`, overdue: top.overdue, href: top.kind === "vaccine" ? "/baby/vaccines" : "/baby/medicine" };
  }
  return { sameVisit: kids.filter((k) => sameIds.has(k.id)).map((k) => k.name), line };
}
