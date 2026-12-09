import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Erasing the files of removed photos. The database lists a file in photo_removals when
 * its photo row is marked removed (migration 7100); this takes the files out of the bucket
 * and records the outcome on each row. The route behind a removal runs it at once for that
 * home, and the daily cron runs it for every home, so a removal that failed is tried again
 * every day and stays in the cron's report, with its error, until it is done. Service role only.
 */

const BUCKET = "photos";
const BATCH = 100;

export interface PhotoRemovalRun {
  /** Files that were waiting. */
  pending: number;
  /** Files erased now. */
  erased: number;
  /** Files still waiting after this run. */
  failed: number;
  error?: string;
}

interface Row {
  id: number;
  household_id: string | null;
  path: string;
  attempts: number;
}

/** A listed path is erased only when it sits in the folder of the home that listed it. */
export function erasable(row: Pick<Row, "household_id" | "path">): boolean {
  return !!row.household_id && row.path.startsWith(`home-${row.household_id}/`) && !row.path.includes("..");
}

export async function runPhotoRemovals(service: SupabaseClient, opts: { home?: string; limit?: number } = {}): Promise<PhotoRemovalRun> {
  let q = service.from("photo_removals").select("id, household_id, path, attempts").is("done_at", null).order("requested_at").limit(opts.limit ?? 2000);
  if (opts.home) q = q.eq("household_id", opts.home);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rows = ((data as Row[] | null) ?? []);
  const out: PhotoRemovalRun = { pending: rows.length, erased: 0, failed: 0 };
  const now = () => new Date().toISOString();
  const refused = rows.filter((r) => !erasable(r));
  for (const r of refused) await service.from("photo_removals").update({ attempts: r.attempts + 1, last_error: "not in the home's own folder: left alone", done_at: now() }).eq("id", r.id);
  const todo = rows.filter(erasable);
  for (let i = 0; i < todo.length; i += BATCH) {
    const batch = todo.slice(i, i + BATCH);
    // Removing a file that is already gone is not an error: the row is done either way.
    const { error: e } = await service.storage.from(BUCKET).remove(batch.map((r) => r.path));
    if (e) {
      out.failed += batch.length;
      out.error = e.message;
      for (const r of batch) await service.from("photo_removals").update({ attempts: r.attempts + 1, last_error: e.message }).eq("id", r.id);
      continue;
    }
    out.erased += batch.length;
    await service.from("photo_removals").update({ done_at: now(), last_error: null }).in("id", batch.map((r) => r.id));
  }
  return out;
}
