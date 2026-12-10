/**
 * The nightly backup's share of the cron's time. One run has 300 seconds for its four jobs
 * (app/api/cron/daily/route.ts). The backup does every home, and a deployment with many
 * homes would use all of it, so the run was stopped before the other jobs began. It now
 * stops starting new homes once this much has passed (the home it is on is finished) and
 * says how many were left. The homes go in the order of `backupOrder`, so the homes that
 * have a backup take turns. Each home lists its own photos in its own turn (`homeTurn`) and
 * a home other than the first may use at most `HOME_CAP_MS`. No imports here: the node test
 * runner loads this file.
 */
export const BACKUP_BUDGET_MS = 150_000;

/** The share of the night a home other than the first may use at most (`eachWithinBudget`). */
export const HOME_CAP_MS = 45_000;

/** A home with no finished backup is new for this long; after it, it was tried and did not finish. */
export const NEW_HOME_MS = 2 * 24 * 60 * 60 * 1000;

/**
 * The order one night's run takes the homes in. The first home (the stored platform home)
 * always first: it holds what every home shares. Then one new home never backed up (the
 * oldest of them), then the homes that have a backup, the longest ago first, then the other
 * new homes. Only one new home goes in front: new homes that each use their whole share,
 * made again every other day, would otherwise keep every home with a backup out of the
 * night. With more homes than fit in the time, the homes with a backup left tonight come
 * before the ones done tonight tomorrow, so they take turns (when it went oldest home first,
 * the same newest homes were left every night), and one new home is tried each night. Last
 * of all, the homes with no finished backup that were made more than two days ago: such a
 * home has been tried and did not finish (too big, or it fails), and second in line it
 * would hold up every other home each night. `ids` come oldest home first and ties
 * keep that order; `last` is each home's last finished backup (an ISO time), nothing for a
 * home that has none; `created` is when each home was made (a home with no time counts as new).
 */
export function backupOrder(
  ids: readonly string[],
  first: string | undefined,
  last: Readonly<Record<string, string | undefined>>,
  created: Readonly<Record<string, string | undefined>> = {},
  now: number = Date.now(),
): string[] {
  const time = (iso: string | undefined): number => {
    const t = iso ? Date.parse(iso) : NaN;
    return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
  };
  // 0: the one new home that goes in front. 1: has a backup, by its time. 2: the other new
  // homes, never backed up. 3: never finished one, and not new.
  let front = false;
  const key = (id: string): [number, number] => {
    const t = time(last[id]);
    if (t !== Number.NEGATIVE_INFINITY) return [1, t];
    const made = time(created[id]);
    if (made !== Number.NEGATIVE_INFINITY && now - made > NEW_HOME_MS) return [3, 0];
    if (front || id === first) return [2, 0];
    front = true;
    return [0, 0];
  };
  const keys = new Map(ids.map((id) => [id, key(id)]));
  const rest = ids.filter((id) => id !== first);
  // Array.prototype.sort is stable: equal times (and the homes never backed up) stay oldest home first.
  rest.sort((a, b) => {
    const [g, x] = keys.get(a) as [number, number];
    const [h, y] = keys.get(b) as [number, number];
    return g !== h ? g - h : x === y ? 0 : x < y ? -1 : 1;
  });
  return first !== undefined && ids.includes(first) ? [first, ...rest] : rest;
}

export interface BudgetRun<T> {
  /** what `one` gave for each id it ran, in the order they ran */
  done: Record<string, T>;
  /** the ids it never started, in their order */
  left: string[];
}

/**
 * `one` for each id in order, until `budgetMs` has passed since `startedAt`: the rest are
 * left, not started. An `one` that throws stops the run, as before (the job fails).
 */
export async function withinBudget<T>(
  ids: readonly string[],
  budgetMs: number,
  one: (id: string) => Promise<T>,
  now: () => number = Date.now,
  startedAt: number = now(),
): Promise<BudgetRun<T>> {
  const done: Record<string, T> = {};
  for (let i = 0; i < ids.length; i++) {
    if (now() - startedAt >= budgetMs) return { done, left: ids.slice(i) };
    done[ids[i]] = await one(ids[i]);
  }
  return { done, left: [] };
}

/** The failure of a home that used its whole share: the line the job fails with names it. */
export function capError(id: string, capMs: number): string {
  return `home ${id}: its backup took more than ${Math.round(capMs / 1000)} seconds and was stopped`;
}

/**
 * `withinBudget` for the nightly run: a home whose backup throws does not stop the homes after
 * it. They still have their turn, and the first error is thrown once they have, so the job
 * fails with it as it did. Needed with `backupOrder`: a home that failed every night would
 * come before every home backed up since, and stop them all, night after night.
 *
 * With `capMs`, a home other than the first of the run may use at most that much: its backup
 * is raced against a timer, a time-out is that home's failure (`capError`) and the next home
 * starts. `one` is given a signal that is aborted then, so it can stop its own work (a
 * promise cannot be stopped from outside). The first of the run is never capped: it is the
 * stored first home, the operator's own, which no stranger can make slow, and with a cap its
 * backup would stop for good the day it needed longer. So a run of one home has no timer and
 * goes on as it always did.
 */
export async function eachWithinBudget<T>(
  ids: readonly string[],
  budgetMs: number,
  one: (id: string, signal: AbortSignal) => Promise<T>,
  now: () => number = Date.now,
  startedAt: number = now(),
  capMs?: number,
): Promise<BudgetRun<T>> {
  let failed: { error: unknown } | undefined;
  const run = await withinBudget<T | undefined>(
    ids,
    budgetMs,
    async (id) => {
      const stop = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const work = one(id, stop.signal);
        if (capMs === undefined || id === ids[0]) return await work;
        // Once the timer has won, what the stopped work throws later is nobody's to catch.
        work.catch(() => {});
        return await Promise.race([
          work,
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error(capError(id, capMs))), capMs);
          }),
        ]);
      } catch (error) {
        stop.abort();
        failed ??= { error };
        return undefined;
      } finally {
        clearTimeout(timer);
      }
    },
    now,
    startedAt,
  );
  if (failed) throw failed.error;
  return run as BudgetRun<T>;
}

/** What the photos bucket answers for one folder: a file has an id, a folder has none. */
export type PhotoLister = (prefix: string) => Promise<readonly { name: string; id?: string | null }[]>;

async function photosUnder(list: PhotoLister, prefix: string): Promise<string[]> {
  const paths: string[] = [];
  for (const f of await list(prefix)) {
    // At the top, every home-* name is a home's own folder (or nobody's): not the first home's.
    if (!prefix && f.name.startsWith("home-")) continue;
    const p = prefix ? `${prefix}/${f.name}` : f.name;
    if (f.id) paths.push(p);
    else paths.push(...(await photosUnder(list, p)));
  }
  return paths;
}

/**
 * The photos a home owns: its own folder (home-<id>/), and for the first home also what lies
 * outside any home-* folder (the photos from before many homes). Only those folders are
 * listed, so a home with thousands of folders costs its own turn and nobody else's.
 */
export async function homePhotos(list: PhotoLister, home: string, first: string | undefined): Promise<string[]> {
  const own = await photosUnder(list, `home-${home}`);
  return home === first ? [...own, ...(await photosUnder(list, ""))] : own;
}

/**
 * One home's turn in the nightly run: list that home's photos, then back it up. The listing
 * is inside the turn (it once ran for every home before the first one, inside the night's
 * time: one home's folders could keep every home out of the backup).
 */
export function homeTurn<T>(
  lister: (signal: AbortSignal) => PhotoLister,
  first: string | undefined,
  backup: (id: string, photos: string[], signal: AbortSignal) => Promise<T>,
): (id: string, signal: AbortSignal) => Promise<T> {
  return async (id, signal) => backup(id, await homePhotos(lister(signal), id, first), signal);
}

/** What the cron records when homes were left: the job failed, in plain words. Nothing when none were. */
export function leftError(done: number, left: number): string | undefined {
  if (left <= 0) return undefined;
  return `${done} of ${done + left} homes were backed up. The time ran out before the other ${left}.`;
}

/** A run's stamp, as its folder is named: run-YYYY-MM-DD-HH-MM (UTC), so stamps sort by time. */
export function runStamp(at: Date): string {
  return at.toISOString().slice(0, 16).replace(/[:T]/g, "-");
}

/** How old a run folder with no record must be before it is taken for a run that failed or was stopped. */
export const PARTIAL_AFTER_MS = 6 * 60 * 60 * 1000;

/**
 * The run folders of one home that a backup left behind: no row in `backups` (a run that failed
 * or was stopped writes none), and older than PARTIAL_AFTER_MS, so a "Back up now" still under
 * way is never taken. `entries` is the listing of the home's folder; `recorded` the paths its
 * rows name (home-<id>/run-<stamp>). Anything that is not a run folder is left alone.
 */
export function partialRuns(home: string, entries: readonly { name: string }[], recorded: readonly string[], now: Date): string[] {
  const before = `run-${runStamp(new Date(now.getTime() - PARTIAL_AFTER_MS))}`;
  const kept = new Set(recorded);
  return entries
    .map((e) => e.name)
    .filter((n) => /^run-\d{4}-\d\d-\d\d-\d\d-\d\d$/.test(n) && n < before && !kept.has(`home-${home}/${n}`))
    .map((n) => `home-${home}/${n}`);
}
