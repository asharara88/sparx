/**
 * The daily cron's jobs, run apart. The backup, the pushes, the file cleanups and the
 * timers left on each
 * have their own configuration and their own failure: one missing key or one
 * thrown error stops that job, never the others. No imports here: the node test
 * runner loads this file.
 */
export type JobName = "pushes" | "backup" | "cleanups" | "timers";
/**
 * The order they run in. The backup first and the pushes last: the pushes grow with every
 * member who has them on (a brief and more for each), and a run that reaches the time limit
 * is stopped where it is. Whatever happens to the pushes, the night's backup, the file
 * cleanups and the timers left on are done and recorded before they start. The backup keeps
 * to a share of the time itself (lib/backup/budget.ts), so many homes cannot stop the rest.
 */
export const JOBS: readonly JobName[] = [
  "backup",
  "cleanups",
  "timers",
  "pushes",
];

/** What each job needs set on the server. */
const NEEDS: Record<JobName, readonly string[]> = {
  pushes: [
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_JWT_SECRET",
    "VAPID_PUBLIC_KEY",
    "VAPID_PRIVATE_KEY",
  ],
  backup: ["SUPABASE_SERVICE_ROLE_KEY"],
  cleanups: ["SUPABASE_SERVICE_ROLE_KEY"],
  timers: ["SUPABASE_SERVICE_ROLE_KEY"],
};

export function missingFor(
  job: JobName,
  env: Record<string, string | undefined>,
): string[] {
  return NEEDS[job].filter((k) => !env[k]);
}

export interface JobOutcome {
  job: JobName;
  status: "ok" | "failed" | "not_configured";
  /** the keys a not_configured job is missing */
  missing?: string[];
  /** the failure, for a failed job */
  error?: string;
  /** a short summary of what an ok job did */
  report?: Record<string, unknown>;
  ms: number;
}

/** What a job hands back: its report, and an error when part of the work failed without throwing. */
export interface JobResult {
  report: Record<string, unknown>;
  error?: string;
}

/**
 * Run one job: skipped when its configuration is missing, failed when it throws or
 * comes back with an error of its own (a push that failed for one member, a cleanup
 * still pending), ok otherwise. A failed job keeps its report. Never throws.
 */
export async function runJob(
  job: JobName,
  env: Record<string, string | undefined>,
  fn: () => Promise<JobResult>,
): Promise<JobOutcome> {
  const missing = missingFor(job, env);
  if (missing.length) return { job, status: "not_configured", missing, ms: 0 };
  const t0 = Date.now();
  try {
    const { report, error } = await fn();
    if (error)
      return { job, status: "failed", error, report, ms: Date.now() - t0 };
    return { job, status: "ok", report, ms: Date.now() - t0 };
  } catch (e) {
    return {
      job,
      status: "failed",
      error: e instanceof Error ? e.message : String(e),
      ms: Date.now() - t0,
    };
  }
}

/** The run as a whole went well when no job failed; a job that is not configured is reported, not counted as a failure. */
export function allWell(outcomes: JobOutcome[]): boolean {
  return outcomes.every((o) => o.status !== "failed");
}

/**
 * Every job, in the order of JOBS, one after the other. `done` hears of each one as soon as
 * it ends (the cron writes its record then), so a later job that runs out of time cannot
 * take an earlier one's record with it. A `done` that throws is reported, never stops the run.
 */
export async function runJobs(
  env: Record<string, string | undefined>,
  fns: Record<JobName, () => Promise<JobResult>>,
  done: (o: JobOutcome) => Promise<string | null> = async () => null,
): Promise<{ outcomes: JobOutcome[]; unrecorded: string[] }> {
  const outcomes: JobOutcome[] = [];
  const unrecorded: string[] = [];
  for (const job of JOBS) {
    const o = await runJob(job, env, fns[job]);
    outcomes.push(o);
    try {
      const m = await done(o);
      if (m) unrecorded.push(m);
    } catch (e) {
      unrecorded.push(`${job}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { outcomes, unrecorded };
}
