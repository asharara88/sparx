import { test } from "node:test";
import assert from "node:assert/strict";
import { allWell, JOBS, missingFor, runJob, runJobs, type JobOutcome } from "./jobs.ts";

const service = { SUPABASE_SERVICE_ROLE_KEY: "k" };
const pushes = {
  ...service,
  SUPABASE_JWT_SECRET: "s",
  VAPID_PUBLIC_KEY: "p",
  VAPID_PRIVATE_KEY: "q",
};

test("each job needs only its own keys: no push keys means no pushes, but the backup and the cleanups still run", () => {
  assert.deepEqual(missingFor("pushes", service), [
    "SUPABASE_JWT_SECRET",
    "VAPID_PUBLIC_KEY",
    "VAPID_PRIVATE_KEY",
  ]);
  assert.deepEqual(missingFor("backup", service), []);
  assert.deepEqual(missingFor("cleanups", service), []);
  assert.deepEqual(missingFor("timers", service), []);
  assert.deepEqual(missingFor("backup", {}), ["SUPABASE_SERVICE_ROLE_KEY"]);
  assert.deepEqual(missingFor("pushes", pushes), []);
});

test("runJob: a job without its configuration is skipped and says what is missing, without running", async () => {
  let ran = false;
  const o = await runJob("pushes", service, async () => {
    ran = true;
    return { report: {} };
  });
  assert.equal(o.status, "not_configured");
  assert.deepEqual(o.missing, [
    "SUPABASE_JWT_SECRET",
    "VAPID_PUBLIC_KEY",
    "VAPID_PRIVATE_KEY",
  ]);
  assert.equal(ran, false);
});

test("runJob: a job that throws is a failed job, not a thrown route", async () => {
  const o = await runJob("backup", service, async () => {
    throw new Error("bucket down");
  });
  assert.equal(o.status, "failed");
  assert.equal(o.error, "bucket down");
});

test("runJob: a job that returns is ok with its report", async () => {
  const o = await runJob("cleanups", service, async () => ({
    report: { pending: 2, done: 2, failed: 0 },
  }));
  assert.equal(o.status, "ok");
  assert.deepEqual(o.report, { pending: 2, done: 2, failed: 0 });
});

test("runJob: a job that comes back with an error of its own is failed, and keeps its report", async () => {
  const o = await runJob("cleanups", service, async () => ({
    report: { pending: 1, done: 1, failed: 1 },
    error: "1 cleanup failed",
  }));
  assert.equal(o.status, "failed");
  assert.equal(o.error, "1 cleanup failed");
  assert.deepEqual(o.report, { pending: 1, done: 1, failed: 1 });
});

test("allWell: one failed job marks the run; a job not configured does not", async () => {
  const ok = await runJob("backup", service, async () => ({ report: {} }));
  const skipped = await runJob("pushes", service, async () => ({ report: {} }));
  const failed = await runJob("cleanups", service, async () => {
    throw new Error("x");
  });
  assert.equal(allWell([ok, skipped]), true);
  assert.equal(allWell([ok, skipped, failed]), false);
});

test("runJobs: the backup runs first and the pushes last, each recorded before the next starts", async () => {
  assert.deepEqual([...JOBS], ["backup", "cleanups", "timers", "pushes"]);
  const log: string[] = [];
  const job = (name: string) => async () => {
    log.push(`run ${name}`);
    return { report: {} };
  };
  const { outcomes } = await runJobs(
    pushes,
    { backup: job("backup"), pushes: job("pushes"), cleanups: job("cleanups"), timers: job("timers") },
    async (o: JobOutcome) => {
      log.push(`record ${o.job}`);
      return null;
    },
  );
  assert.deepEqual(log, [
    "run backup",
    "record backup",
    "run cleanups",
    "record cleanups",
    "run timers",
    "record timers",
    "run pushes",
    "record pushes",
  ]);
  assert.deepEqual(
    outcomes.map((o) => o.job),
    ["backup", "cleanups", "timers", "pushes"],
  );
});

test("runJobs: pushes that never finish (the run reaching its time limit) leave the backup, the cleanups and the timers done and recorded", async () => {
  const recorded: JobOutcome[] = [];
  const ran: string[] = [];
  // The pushes hang: the platform stops the function there. They are last, so nothing is left to run.
  void runJobs(
    pushes,
    {
      backup: async () => {
        ran.push("backup");
        return { report: { homes: 1 } };
      },
      pushes: () => new Promise(() => {}),
      cleanups: async () => {
        ran.push("cleanups");
        return { report: {} };
      },
      timers: async () => {
        ran.push("timers");
        return { report: {} };
      },
    },
    async (o: JobOutcome) => {
      recorded.push(o);
      return null;
    },
  );
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(ran, ["backup", "cleanups", "timers"]);
  assert.deepEqual(
    recorded.map((o) => [o.job, o.status]),
    [
      ["backup", "ok"],
      ["cleanups", "ok"],
      ["timers", "ok"],
    ],
  );
});

test("runJobs: a backup that left homes for lack of time is a failed job with its report, and the others still run", async () => {
  const ran: string[] = [];
  const job = (name: string) => async () => {
    ran.push(name);
    return { report: {} };
  };
  const { outcomes } = await runJobs(pushes, {
    backup: async () => {
      ran.push("backup");
      return { report: { homes: 2, left: 3 }, error: "2 of 5 homes backed up" };
    },
    pushes: job("pushes"),
    cleanups: job("cleanups"),
    timers: job("timers"),
  });
  assert.deepEqual(ran, ["backup", "cleanups", "timers", "pushes"]);
  assert.deepEqual(
    outcomes.map((o) => [o.job, o.status]),
    [
      ["backup", "failed"],
      ["cleanups", "ok"],
      ["timers", "ok"],
      ["pushes", "ok"],
    ],
  );
  assert.deepEqual(outcomes[0].report, { homes: 2, left: 3 });
  assert.equal(allWell(outcomes), false);
});

test("runJobs: a record that cannot be kept is reported and does not stop the next job", async () => {
  const ran: string[] = [];
  const job = (name: string) => async () => {
    ran.push(name);
    return { report: {} };
  };
  const { unrecorded, outcomes } = await runJobs(
    pushes,
    { backup: job("backup"), pushes: job("pushes"), cleanups: job("cleanups"), timers: job("timers") },
    async (o: JobOutcome) => {
      if (o.job === "backup") throw new Error("database down");
      return o.job === "pushes" ? "pushes: refused" : null;
    },
  );
  assert.deepEqual(ran, ["backup", "cleanups", "timers", "pushes"]);
  assert.deepEqual(unrecorded, ["backup: database down", "pushes: refused"]);
  assert.equal(allWell(outcomes), true);
});
