import { gzipSync } from "node:zlib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { serviceClient } from "@/lib/server/member";
import { platformHomeId } from "@/lib/server/platform";
import { BACKUP_BUDGET_MS, HOME_CAP_MS, type PhotoLister, backupOrder, eachWithinBudget, homePhotos, homeTurn, partialRuns, runStamp } from "./budget";

/**
 * The nightly backup, one per home: every table the family would mind losing,
 * as gzipped JSON, in the private "backups" bucket under home-<id>/run-<stamp>,
 * plus a list of the home's photos' paths (its home-<id>/ folder; the first
 * home also owns the photos from before many homes). The definitions every home shares (roles,
 * modules, permissions, entry types) go in each home's run too, so a home's
 * folder restores on its own. Keeps the newest 8 runs per home, and removes the folders of runs
 * that failed or were stopped (no record) once they are 6 hours old. Photos
 * themselves stay in the photos bucket (Supabase keeps that); the manifest says
 * what was there on each night.
 */

const SHARED = ["roles", "modules", "permissions", "care_entry_types"] as const;
const HOME = [
  "members", "presence", "work_schedules",
  "care_subjects", "care_entries", "care_custody", "attachments",
  "milk_bottles", "vaccine_card_reads", "vaccinations", "medicines", "assistant_memories",
  "calendar_events", "notes", "family_messages",
  "attendance", "bag_items", "ask_chats", "assistant_briefs", "audit_log",
  // The home's share of the rows archived when the shopping and house tables were dropped (migration 4600).
  "retired_rows",
] as const;
export const KEEP = 8;

async function all(db: SupabaseClient, table: string, home: string | null): Promise<Record<string, unknown>[] | null> {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    let q = db.from(table).select("*").range(from, from + 999);
    if (home) q = q.eq(table === "household" ? "id" : "household_id", home);
    const { data, error } = await q;
    if (error) {
      // A table that does not exist in this project (an older migration set) is skipped, not fatal.
      if (/does not exist|schema cache/i.test(error.message)) return null;
      throw new Error(`${table}: ${error.message}`);
    }
    out.push(...((data as Record<string, unknown>[]) ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/** One folder of the photos bucket. A turn that was stopped (its home's time ran out) lists no more. */
function photoLister(db: SupabaseClient, signal?: AbortSignal): PhotoLister {
  return async (prefix) => {
    if (signal?.aborted) throw new Error("stopped");
    const { data } = await db.storage.from("photos").list(prefix, { limit: 1000 });
    return data ?? [];
  };
}

export interface BackupReport {
  path: string;
  rows: number;
  size: number;
  tables: Record<string, number>;
  photos: number;
  removed: number;
}

/**
 * One home's backup. A `signal` that is aborted (the home's time ran out) stops it before its
 * next table, and it is checked once more before the record: a stopped home writes no row in
 * `backups` (unless the insert was already on its way) and prunes nothing. The files it had
 * written stay in its run folder until the home's next finished backup removes them.
 */
export async function backupHome(db: SupabaseClient, home: string, photos: string[], stamp: string, signal?: AbortSignal): Promise<BackupReport> {
  const folder = `home-${home}/run-${stamp}`;
  const tables: Record<string, number> = {};
  let rows = 0;
  let size = 0;
  for (const t of ["household", ...HOME, ...SHARED]) {
    if (signal?.aborted) throw new Error("stopped");
    const data = await all(db, t, SHARED.includes(t as (typeof SHARED)[number]) ? null : home);
    if (data === null) continue;
    tables[t] = data.length;
    rows += data.length;
    const gz = gzipSync(Buffer.from(JSON.stringify(data)));
    size += gz.byteLength;
    const { error } = await db.storage.from("backups").upload(`${folder}/${t}.json.gz`, gz, { contentType: "application/gzip", upsert: true });
    if (error) throw new Error(`upload ${t}: ${error.message}`);
  }
  if (signal?.aborted) throw new Error("stopped");
  const manifest = Buffer.from(JSON.stringify({ taken_at: new Date().toISOString(), home, tables, photos }));
  size += manifest.byteLength;
  const { error: mErr } = await db.storage.from("backups").upload(`${folder}/manifest.json`, manifest, { contentType: "application/json", upsert: true });
  if (mErr) throw new Error(`upload manifest: ${mErr.message}`);
  // The time may have run out during the manifest's upload: the run has said this home was stopped, so no record.
  if (signal?.aborted) throw new Error("stopped");

  const { error: rowErr } = await db.from("backups").insert({ household_id: home, path: folder, size_bytes: size, rows, tables, photos: photos.length });
  if (rowErr) throw new Error(`record: ${rowErr.message}`);

  // Keep the newest KEEP runs of this home.
  const { data: old } = await db.from("backups").select("id, path").eq("household_id", home).order("created_at", { ascending: false }).range(KEEP, KEEP + 50);
  let removed = 0;
  for (const o of (old as { id: string; path: string }[] | null) ?? []) {
    if (signal?.aborted) break;
    const { data: files } = await db.storage.from("backups").list(o.path, { limit: 200 });
    if (files?.length) await db.storage.from("backups").remove(files.map((f) => `${o.path}/${f.name}`));
    await db.from("backups").delete().eq("id", o.id);
    removed += 1;
  }
  // The folders of this home's runs that failed or were stopped: they have no record.
  if (!signal?.aborted) removed += await removePartial(db, home, signal);
  return { path: folder, rows, size, tables, photos: photos.length, removed };
}

/**
 * Remove a home's run folders that have no record (lib/backup/budget.ts, partialRuns). A listing
 * that fails removes nothing; a home whose time runs out stops before its next folder.
 */
async function removePartial(db: SupabaseClient, home: string, signal?: AbortSignal): Promise<number> {
  const { data: entries, error } = await db.storage.from("backups").list(`home-${home}`, { limit: 1000 });
  if (error || !entries) return 0;
  const { data: rows, error: rowsErr } = await db.from("backups").select("path").eq("household_id", home);
  if (rowsErr) return 0;
  let removed = 0;
  for (const path of partialRuns(home, entries, ((rows as { path: string }[] | null) ?? []).map((r) => r.path), new Date())) {
    if (signal?.aborted) break;
    const { data: files } = await db.storage.from("backups").list(path, { limit: 200 });
    if (files?.length) await db.storage.from("backups").remove(files.map((f) => `${path}/${f.name}`));
    removed += 1;
  }
  return removed;
}

/** One home's backup now: what "Back up now" on the Audit screen runs, for the caller's home only. */
export async function runBackupFor(home: string, db: SupabaseClient = serviceClient()): Promise<BackupReport> {
  const stamp = runStamp(new Date());
  const { data, error } = await db.from("household").select("id").order("created_at");
  if (error) throw new Error(`homes: ${error.message}`);
  const ids = ((data as { id: string }[] | null) ?? []).map((h) => h.id);
  if (!ids.includes(home)) throw new Error("no such home");
  return backupHome(db, home, await homePhotos(photoLister(db), home, await firstHome(db, ids)), stamp);
}

/** The first home: the stored id (migration 7097); the oldest home only from a database without it. */
async function firstHome(db: SupabaseClient, ids: string[]): Promise<string | undefined> {
  return (await platformHomeId(db)) ?? ids[0];
}

/**
 * When each home's last backup finished: the newest row of `backups` per home (a row is
 * written only once a home's run is complete; "Back up now" writes one too). A list that
 * cannot be read gives nothing, and the run goes oldest home first as it did: the night's
 * backup does not fail for its order.
 */
async function lastBackups(db: SupabaseClient): Promise<Record<string, string>> {
  const last: Record<string, string> = {};
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("backups").select("household_id, created_at").order("created_at", { ascending: false }).range(from, from + 999);
    if (error) return {};
    const rows = (data as { household_id: string | null; created_at: string }[] | null) ?? [];
    for (const r of rows) if (r.household_id && !(r.household_id in last)) last[r.household_id] = r.created_at;
    if (rows.length < 1000) return last;
  }
}

/**
 * Every home's backup, in one run: the nightly cron. The report sums them; `homes` has each.
 * The first home first, then one new home never backed up, then the homes with a backup, the
 * longest ago first, then the other new homes (lib/backup/budget.ts, backupOrder), and no
 * new home is started once the backup's share of the cron's time has passed: `left` names
 * the homes not backed up this run, and those with a backup come before the ones done
 * tonight in the next one. A home whose backup throws does not stop the homes
 * after it; the run throws its error once they have had their turn (the job fails, as it did).
 * Each home lists its own photos in its own turn, and a home other than the first may use
 * at most HOME_CAP_MS: past it that home has failed and the next one starts. `photos` is the
 * sum over the homes backed up.
 */
export async function runBackup(
  db: SupabaseClient = serviceClient(),
  budgetMs: number = BACKUP_BUDGET_MS,
): Promise<BackupReport & { homes: Record<string, BackupReport>; left: string[] }> {
  const t0 = Date.now();
  const stamp = runStamp(new Date());
  const { data, error } = await db.from("household").select("id, created_at").order("created_at");
  if (error) throw new Error(`homes: ${error.message}`);
  const sum: BackupReport = { path: `run-${stamp}`, rows: 0, size: 0, tables: {}, photos: 0, removed: 0 };
  const rows = (data as { id: string; created_at: string }[] | null) ?? [];
  const ids = rows.map((h) => h.id);
  const first = await firstHome(db, ids);
  const order = backupOrder(ids, first, await lastBackups(db), Object.fromEntries(rows.map((h) => [h.id, h.created_at])));
  const turn = homeTurn((signal) => photoLister(db, signal), first, (id, photos, signal) => backupHome(db, id, photos, stamp, signal));
  const { done: homes, left } = await eachWithinBudget(order, budgetMs, turn, Date.now, t0, HOME_CAP_MS);
  for (const r of Object.values(homes)) {
    sum.rows += r.rows;
    sum.photos += r.photos;
    sum.size += r.size;
    sum.removed += r.removed;
    for (const [t, n] of Object.entries(r.tables)) sum.tables[t] = (sum.tables[t] ?? 0) + n;
  }
  return { ...sum, homes, left };
}
