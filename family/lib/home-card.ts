/**
 * The kind of card Home's state card shows (components/HomeState.tsx, lib/child-insights
 * topCard), as the phone has it now: with taps still waiting on this phone and its own 30 s
 * clock. Sleep today's headline follows it (components/SleepHeadline.tsx; Home A, 6 December:
 * the headline is said only while the card above is not about sleep), so the two never drift
 * apart while the server cannot be reached. Null while no state card is mounted: the server's
 * kind is used then.
 */
let kind: string | null = null;
const listeners = new Set<() => void>();

export function setHomeCardKind(next: string | null): void {
  if (next === kind) return;
  kind = next;
  for (const l of listeners) l();
}

export function homeCardKind(): string | null {
  return kind;
}

export function subscribeHomeCardKind(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Sleep today's headline is drawn while the card above says nothing of sleep: a feed runs, or nothing is known. */
export const headlineWith = (cardKind: string): boolean => cardKind === "feeding" || cardKind === "nothing";
