/**
 * A sign from the new-food watch that has not reached the database yet, kept on this phone
 * (rule 21a of the watch): before the call, `keepPending`; on `ok`, `dropPending`. Each sign is
 * kept on its own, so a second sign tapped while the first waits is never lost. Home and Meals
 * (components/WatchPending.tsx, there whatever state the watch is in) and the watch's sheet send
 * whatever is kept, each through `sendOnce`, with the sign's first moment: a sign tapped with no
 * signal is saved with the time it was seen, and once.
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

/** Where one sign is kept: its meal and the moment it was tapped, so two signs on one meal are two entries. */
export const pendingKey = (p: Pick<PendingSign, "mealId" | "at">) => `${PREFIX}${p.mealId}|${p.at}`;

/** Keep a sign on the phone, on its own: a second sign on the same meal is kept beside the first. */
export function keepPending(sign: PendingSign, s?: Store | null): void {
  const st = store(s);
  if (!st) return;
  try {
    st.setItem(pendingKey(sign), JSON.stringify(sign));
  } catch {
    /* nothing kept: the call still goes */
  }
}

/** Every sign kept on this phone for this child, oldest first. */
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
        if (isPending(v) && v.subjectId === subjectId && k === pendingKey(v)) out.push(v);
      } catch {
        /* a broken entry is skipped */
      }
    }
  } catch {
    return [];
  }
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** This sign is still kept (true also when the phone keeps nothing: then only the caller knows it). */
function stillKept(p: PendingSign, s?: Store | null): boolean {
  const st = store(s);
  if (!st) return true;
  try {
    return st.getItem(pendingKey(p)) !== null;
  } catch {
    return true;
  }
}

/** Forget this one sign (sent, or closed after it could not be saved); any other sign kept for its meal stays. */
export function dropPending(p: Pick<PendingSign, "mealId" | "at">, s?: Store | null): void {
  const st = store(s);
  if (!st) return;
  try {
    st.removeItem(pendingKey(p));
  } catch {
    /* nothing to drop */
  }
}

export type SendResult = "ok" | "refused" | "offline";

/** The sends on their way, one per kept sign, shared by every screen that asks (the Meals page, its row, the sheet). */
const INFLIGHT = new Map<string, Promise<SendResult>>();

/**
 * Send a kept sign once: a second caller while it is on its way gets the same answer, and a sign
 * already sent and dropped is not sent again. `ok` drops it; `refused` keeps it until the person
 * reads why and closes it; `offline` keeps it for later.
 */
export function sendOnce(p: PendingSign, send: (p: PendingSign) => Promise<SendResult>, s?: Store | null): Promise<SendResult> {
  const key = pendingKey(p);
  const on = INFLIGHT.get(key);
  if (on) return on;
  if (!stillKept(p, s)) return Promise.resolve("ok");
  const run = (async () => {
    let r: SendResult;
    try {
      r = await send(p);
    } catch {
      r = "offline";
    }
    if (r === "ok") dropPending(p, s);
    return r;
  })().finally(() => INFLIGHT.delete(key));
  INFLIGHT.set(key, run);
  return run;
}
