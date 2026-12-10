/**
 * A sign from the new-food watch that has not reached the database yet, kept on this phone
 * (rule 21a of the watch): before the call, `keepPending`; on `ok`, `dropPending`. The watch's
 * row on Meals and its sheet send whatever is pending when they open, with the sign's first
 * moment, so a sign tapped with no signal is saved with the time it was seen.
 *
 * localStorage, every read and write in try/catch: a private window, blocked storage or a
 * preview reads as nothing kept, and the sign is still sent from the screen that tapped it.
 * No health text: the short words of the row the person tapped.
 */
export type PendingSign = { mealId: string; subjectId: string; value: string; short: string; row: string; at: string };

const PREFIX = "food-watch-pending:";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
const store = (s?: Store | null): Store | null => {
  if (s !== undefined) return s;
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

const isPending = (v: unknown): v is PendingSign => {
  if (!v || typeof v !== "object") return false;
  const p = v as Record<string, unknown>;
  return ["mealId", "subjectId", "value", "short", "row", "at"].every((k) => typeof p[k] === "string") && Number.isFinite(Date.parse(p.at as string));
};

/** Keep a sign on the phone, under its meal. A second sign on the same meal before the first is sent replaces nothing: the first is kept. */
export function keepPending(sign: PendingSign, s?: Store | null): void {
  const st = store(s);
  if (!st) return;
  try {
    if (!st.getItem(PREFIX + sign.mealId)) st.setItem(PREFIX + sign.mealId, JSON.stringify(sign));
  } catch {
    /* nothing kept: the call still goes */
  }
}

/** Every sign kept on this phone for this child. */
export function pendingSigns(subjectId: string, s?: Store | null): PendingSign[] {
  const st = store(s);
  if (!st) return [];
  const out: PendingSign[] = [];
  try {
    for (let i = 0; i < st.length; i++) {
      const k = st.key(i);
      if (!k || !k.startsWith(PREFIX)) continue;
      try {
        const v = JSON.parse(st.getItem(k) ?? "null");
        if (isPending(v) && v.subjectId === subjectId) out.push(v);
      } catch {
        /* a broken entry is skipped */
      }
    }
  } catch {
    return [];
  }
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** Forget the sign kept for this meal (sent, or closed after it could not be saved). */
export function dropPending(mealId: string, s?: Store | null): void {
  const st = store(s);
  if (!st) return;
  try {
    st.removeItem(PREFIX + mealId);
  } catch {
    /* nothing to drop */
  }
}
