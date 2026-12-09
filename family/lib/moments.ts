/**
 * Past photos in the day's list (migration 7135). Pure, so the unit tests hold it: no "@/" imports.
 *
 * Photos taken within a few minutes of one another are one row ("Photos · 4"), at the time of
 * the first; a row never runs longer than that gap from one photo to the next.
 */
export interface MomentLike {
  id: string;
  taken_at: string;
}

export interface MomentGroup<M extends MomentLike> {
  /** The row's id: its first photo's. */
  id: string;
  /** When the first photo was taken. */
  at: string;
  /** Oldest first. */
  items: M[];
}

export function groupMoments<M extends MomentLike>(moments: readonly M[], gapMin = 10): MomentGroup<M>[] {
  const sorted = [...moments].filter((m) => Number.isFinite(Date.parse(m.taken_at))).sort((a, b) => Date.parse(a.taken_at) - Date.parse(b.taken_at) || a.id.localeCompare(b.id));
  const out: MomentGroup<M>[] = [];
  for (const m of sorted) {
    const last = out[out.length - 1];
    const prev = last?.items[last.items.length - 1];
    if (last && prev && Date.parse(m.taken_at) - Date.parse(prev.taken_at) <= gapMin * 60_000) last.items.push(m);
    else out.push({ id: m.id, at: m.taken_at, items: [m] });
  }
  return out.reverse();
}

/** The day's rows, newest first: the entries as they are, and the photo groups at their times. */
export function mergeByTime<E extends { occurred_at: string }, G extends { at: string }>(entries: readonly E[], groups: readonly G[]): ({ kind: "entry"; entry: E } | { kind: "photos"; group: G })[] {
  const rows: ({ kind: "entry"; entry: E; t: number } | { kind: "photos"; group: G; t: number })[] = [
    ...entries.map((entry) => ({ kind: "entry" as const, entry, t: Date.parse(entry.occurred_at) })),
    ...groups.map((group) => ({ kind: "photos" as const, group, t: Date.parse(group.at) })),
  ];
  // Stable: entries keep their own order among themselves.
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => b.r.t - a.r.t || a.i - b.i)
    .map(({ r }) => (r.kind === "entry" ? { kind: "entry" as const, entry: r.entry } : { kind: "photos" as const, group: r.group }));
}
