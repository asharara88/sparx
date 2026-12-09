import { NextResponse } from "next/server";
import { cronAuthorized, serviceClient } from "@/lib/server/member";
import { runDaily } from "@/lib/push/cron";
import { runBackup } from "@/lib/backup/run";
import { leftError } from "@/lib/backup/budget";
import { runHomeCleanups } from "@/lib/server/cleanup";
import { runPhotoRemovals } from "@/lib/server/photo-removals";
import { allWell, runJobs } from "@/lib/jobs";
import { recordRun } from "@/lib/server/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Vercel cron, early morning. Four jobs, run apart and in this order (lib/jobs.ts,
 * JOBS): the nightly backup of every home, the file cleanup of deleted homes, the
 * timers left on, and the pushes (briefs, open suggestions, the Sunday plan). The
 * pushes go last and each job is recorded as soon as it ends, so a long push run
 * that meets the time limit cannot stop the others. The backup keeps to its share
 * of the time (lib/backup/budget.ts): with more homes than fit, it stops starting
 * new ones, says how many were left and counts as failed, and the other jobs still
 * run. Each has its own configuration check and its own failure: a missing push key
 * or a thrown push error never stops the backup or the cleanups. Each job's last
 * run is recorded in job_runs (the Audit screen shows it). Needs CRON_SECRET.
 */
export async function GET(req: Request) {
  // No secret set means the cron is not configured, not that the caller is wrong.
  if (!process.env.CRON_SECRET)
    return NextResponse.json(
      { ok: false, error: "not_configured", missing: ["CRON_SECRET"] },
      { status: 503 },
    );
  if (!cronAuthorized(req))
    return NextResponse.json(
      { ok: false, error: "forbidden" },
      { status: 403 },
    );
  const env = process.env;

  const { outcomes, unrecorded } = await runJobs(
    env,
    {
      backup: async () => {
        const r = await runBackup();
        const homes = Object.keys(r.homes).length;
        return {
          report: {
            rows: r.rows,
            size: r.size,
            photos: r.photos,
            removed: r.removed,
            homes,
            left: r.left.length,
          },
          error: leftError(homes, r.left.length),
        };
      },
      cleanups: async () => {
        const r = await runHomeCleanups(serviceClient());
        // The files of photos that were removed (migration 7100), every home's.
        const p = await runPhotoRemovals(serviceClient());
        const errors = [
          r.failed ? `${r.failed} of ${r.pending} cleanups failed` : null,
          p.failed
            ? `${p.failed} of ${p.pending} removed photos' files could not be erased${p.error ? `: ${p.error}` : ""}`
            : null,
        ].filter(Boolean);
        return {
          report: {
            pending: r.pending,
            done: r.done,
            failed: r.failed,
            results: r.results,
            photo_files: p,
          },
          error: errors.length ? errors.join("; ") : undefined,
        };
      },
      // Timers nobody ended (a breastfeed, a sleep) are closed at a cap after 12 hours, with a note on the entry.
      timers: async () => {
        const { data, error } = await serviceClient().rpc(
          "timers_close_forgotten",
        );
        if (error) throw new Error(error.message);
        const r = data as {
          ok: boolean;
          message?: string;
          closed?: number;
          entries?: unknown[];
        } | null;
        if (!r?.ok) throw new Error(r?.message ?? "The database refused.");
        return { report: { closed: r.closed ?? 0, entries: r.entries ?? [] } };
      },
      pushes: async () => {
        const r = await runDaily();
        return {
          report: {
            members: r.members,
            sent: r.sent,
            skipped: r.skipped,
            errors: r.errors,
            detail: r.detail,
          },
          error: r.errors.length
            ? `${r.errors.length} of ${r.members} failed; first: ${r.errors[0]}`
            : undefined,
        };
      },
    },
    recordRun,
  );

  const jobs = Object.fromEntries(outcomes.map((o) => [o.job, o]));
  const ok = allWell(outcomes);
  return NextResponse.json(
    { ok, jobs, ...(unrecorded.length ? { unrecorded } : {}) },
    { status: ok ? 200 : 500 },
  );
}
