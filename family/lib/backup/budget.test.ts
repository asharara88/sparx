import { test } from "node:test";
import assert from "node:assert/strict";
import { BACKUP_BUDGET_MS, HOME_CAP_MS, type PhotoLister, backupOrder, capError, eachWithinBudget, homePhotos, homeTurn, leftError, partialRuns, runStamp, withinBudget } from "./budget.ts";

/** A clock the test moves: each home's backup takes `each` ms on it. */
function clock(each: number) {
  let t = 1_000;
  const ran: string[] = [];
  return {
    now: () => t,
    ran,
    one: async (id: string) => {
      ran.push(id);
      t += each;
      return { path: `home-${id}` };
    },
  };
}

test("withinBudget: with time to spare every home is backed up, in order, and none is left", async () => {
  const c = clock(7_500);
  const r = await withinBudget(["a", "b", "c"], BACKUP_BUDGET_MS, c.one, c.now);
  assert.deepEqual(c.ran, ["a", "b", "c"]);
  assert.deepEqual(Object.keys(r.done), ["a", "b", "c"]);
  assert.deepEqual(r.left, []);
});

test("withinBudget: many homes stop the backup at its share of the time, in the order given, and the rest are named as left", async () => {
  // 40 homes at 7.5 seconds each (what one home took on the live project) is 300 seconds: the whole run.
  const ids = Array.from({ length: 40 }, (_, i) => `h${i + 1}`);
  const c = clock(7_500);
  const r = await withinBudget(ids, BACKUP_BUDGET_MS, c.one, c.now);
  // 150 s / 7.5 s: twenty homes start inside the share, the twenty-first does not.
  assert.equal(c.ran.length, 20);
  assert.deepEqual(c.ran, ids.slice(0, 20));
  assert.deepEqual(r.left, ids.slice(20));
  assert.equal(Object.keys(r.done).length + r.left.length, ids.length);
  // What it used: its share, not the run's 300 seconds. The other jobs have the rest.
  assert.equal(c.now() - 1_000, 150_000);
});

test("withinBudget: the home it is on is finished, even when that one runs past the share", async () => {
  const c = clock(100);
  const r = await withinBudget(["a", "b", "c"], 150, c.one, c.now);
  // a ends at 100 (inside), b starts at 100 and ends at 200 (past it, finished), c is never started.
  assert.deepEqual(c.ran, ["a", "b"]);
  assert.deepEqual(r.left, ["c"]);
  assert.deepEqual(r.done, { a: { path: "home-a" }, b: { path: "home-b" } });
});

test("withinBudget: time already used before the first home (listing the photos) counts", async () => {
  const c = clock(10);
  const r = await withinBudget(["a", "b"], 50, c.one, c.now, c.now() - 50);
  assert.deepEqual(c.ran, []);
  assert.deepEqual(r.left, ["a", "b"]);
});

test("withinBudget: a home whose backup throws stops the run, as it did (the job fails)", async () => {
  await assert.rejects(
    withinBudget(["a", "b"], 1_000, async (id) => {
      if (id === "a") throw new Error("upload members: bucket down");
      return 1;
    }),
    /bucket down/,
  );
});

test("leftError: nothing to say when every home was done; plain words when some were left", () => {
  assert.equal(leftError(3, 0), undefined);
  assert.equal(leftError(20, 20), "20 of 40 homes were backed up. The time ran out before the other 20.");
  assert.equal(leftError(0, 2), "0 of 2 homes were backed up. The time ran out before the other 2.");
});

test("backupOrder: the first home first, then one home never backed up, then the longest since its last backup, then the other new homes; every home is reached", async () => {
  // As the database gives them, oldest home first. "first" is the stored first home, not the oldest row.
  const ids = ["a", "first", "b", "new1", "c", "new2"];
  const last = { a: "2026-12-07T03:00:20+00:00", first: "2026-12-07T03:00:05+00:00", b: "2026-12-05T03:00:00+00:00", c: "2026-12-06T03:00:00.5+00:00" };
  assert.deepEqual(backupOrder(ids, "first", last), ["first", "new1", "b", "c", "a", "new2"]);
  // Nothing backed up yet, or a list that could not be read: the first home, then oldest home first.
  assert.deepEqual(backupOrder(ids, "first", {}), ["first", "a", "b", "new1", "c", "new2"]);
  // No stored first home (a database older than it), or one that is not in the list: nothing is put in front, nothing is added.
  assert.deepEqual(backupOrder(["a", "b"], undefined, { a: "2026-12-07T03:00:00Z" }), ["b", "a"]);
  assert.deepEqual(backupOrder(["a", "b"], "gone", {}), ["a", "b"]);
  assert.deepEqual(backupOrder([], "first", {}), []);

  // Seven homes, time for three a night. Oldest home first, h4 to h6 were never reached; now every home is:
  // one new home a night, and the homes with a backup take turns in the place after it.
  const homes = ["first", "h1", "h2", "h3", "h4", "h5", "h6"];
  const done: Record<string, string> = {};
  const nights: string[][] = [];
  for (let night = 1; night <= 5; night++) {
    let t = 0;
    const ran: string[] = [];
    const r = await withinBudget(backupOrder(homes, "first", done), 30, async (id) => {
      ran.push(id);
      t += 10;
      done[id] = `2026-12-0${night}T03:00:${String(t).padStart(2, "0")}Z`;
      return id;
    }, () => t, 0);
    assert.equal(r.left.length, 4);
    nights.push(ran);
  }
  assert.deepEqual(nights, [["first", "h1", "h2"], ["first", "h3", "h1"], ["first", "h4", "h2"], ["first", "h5", "h3"], ["first", "h6", "h1"]]);
});

test("backupOrder: four new homes that each use the whole cap (made again every other day) do not keep the homes with a backup out: each of those is started every night", async () => {
  const day = 24 * 60 * 60 * 1000;
  const honest = ["h1", "h2", "h3", "h4", "h5"];
  const fat = ["fat0", "fat1", "fat2", "fat3"];
  const ids = ["first", ...honest, ...fat];
  const last: Record<string, string> = Object.fromEntries(["first", ...honest].map((id, i) => [id, new Date(Date.parse("2026-12-01T03:00:00Z") + i * 1000).toISOString()]));
  for (let night = 2; night <= 7; night++) {
    const start = Date.parse("2026-12-01T03:00:00Z") + (night - 1) * day;
    // Never older than two days: they are deleted and made again.
    const created = Object.fromEntries(fat.map((id) => [id, new Date(start - day).toISOString()]));
    const order = backupOrder(ids, "first", last, created, start);
    assert.deepEqual(order.slice(0, 2), ["first", "fat0"]);
    assert.deepEqual(order.slice(-3), ["fat1", "fat2", "fat3"]);
    let t = start;
    const ran: string[] = [];
    await assert.rejects(
      eachWithinBudget(order, BACKUP_BUDGET_MS, async (id) => {
        ran.push(id);
        if (fat.includes(id)) {
          t += HOME_CAP_MS;
          throw new Error(capError(id, HOME_CAP_MS));
        }
        t += 7_500;
        last[id] = new Date(t).toISOString();
        return id;
      }, () => t, start),
      (e: Error) => e.message === capError("fat0", HOME_CAP_MS),
    );
    // 7.5 s, 45 s, five homes at 7.5 s, then two more of the new ones: every home with a backup was started.
    assert.deepEqual(ran.filter((id) => honest.includes(id)).sort(), honest, `night ${night}`);
    assert.deepEqual(ran.filter((id) => fat.includes(id)), ["fat0", "fat1", "fat2"]);
  }
});

test("eachWithinBudget: a home that throws every night does not stop the others; the run still fails with its error", async () => {
  // In backupOrder a home that keeps failing has the oldest backup, so it comes before every home done since.
  const last: Record<string, string> = { first: "2026-12-01T03:00:00Z", bad: "2026-12-01T03:00:10Z", h1: "2026-12-01T03:00:20Z", h2: "2026-12-01T03:00:30Z" };
  for (let night = 2; night <= 3; night++) {
    const order = backupOrder(["first", "bad", "h1", "h2"], "first", last);
    assert.deepEqual(order, ["first", "bad", "h1", "h2"]);
    const ran: string[] = [];
    await assert.rejects(
      eachWithinBudget(order, 1_000, async (id) => {
        ran.push(id);
        if (id === "bad") throw new Error("upload members: too large");
        last[id] = `2026-12-0${night}T03:00:${ran.length}0Z`;
        return id;
      }, () => 0, 0),
      /too large/,
    );
    assert.deepEqual(ran, ["first", "bad", "h1", "h2"]);
  }
  // With nothing thrown it is withinBudget: the same homes done, the same homes left.
  const r = await eachWithinBudget(["a", "b", "c"], 20, async (id) => id, (() => { let t = 0; return () => (t += 10) - 10; })(), 0);
  assert.deepEqual(r, { done: { a: "a", b: "b" }, left: ["c"] });
});

test("backupOrder: a home with no backup that is older than two days was tried and did not finish: it goes last; one new home still goes right after the first", () => {
  const now = Date.parse("2026-12-08T03:00:00Z");
  // Oldest home first. "stuck" is a week old with no backup; "new" was made yesterday; "edge" exactly two days ago.
  const ids = ["first", "a", "stuck", "b", "stuck2", "edge", "new"];
  const created = {
    first: "2026-10-01T00:00:00Z", a: "2026-11-01T00:00:00Z", stuck: "2026-12-01T00:00:00Z", b: "2026-12-02T00:00:00Z",
    stuck2: "2026-12-05T00:00:00Z", edge: "2026-12-06T03:00:00Z", new: "2026-12-07T12:00:00Z",
  };
  const last = { first: "2026-12-07T03:00:05Z", a: "2026-12-07T03:00:20Z", b: "2026-12-06T03:00:00Z" };
  assert.deepEqual(backupOrder(ids, "first", last, created, now), ["first", "edge", "b", "a", "new", "stuck", "stuck2"]);
  // Once it finishes one, it is a home like the others.
  assert.deepEqual(backupOrder(ids, "first", { ...last, stuck: "2026-12-05T03:00:00Z" }, created, now), ["first", "edge", "stuck", "b", "a", "new", "stuck2"]);
  // The first home is first whatever its own state; a home whose age is not known counts as new.
  assert.deepEqual(backupOrder(["x", "first", "y"], "first", { y: "2026-12-07T03:00:00Z" }, { first: "2026-10-01T00:00:00Z", x: "not a time" }, now), ["first", "x", "y"]);
});

test("eachWithinBudget: a home other than the first may use at most its cap; the time-out is that home's failure, the next homes still run, and the run fails naming it; the first home is never stopped", async () => {
  assert.equal(HOME_CAP_MS, 45_000);
  const ran: string[] = [];
  const stopped: string[] = [];
  const finished: string[] = [];
  const one = async (id: string, signal: AbortSignal) => {
    ran.push(id);
    signal.addEventListener("abort", () => stopped.push(id));
    if (id === "big") {
      // Never done on its own: it ends only when it is told its time ran out.
      await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve()));
      throw new Error("stopped");
    }
    // The first home takes three times the cap: it is the operator's own, and it is not stopped.
    if (id === "first") await new Promise((resolve) => setTimeout(resolve, 60));
    finished.push(id);
    return id;
  };
  await assert.rejects(eachWithinBudget(["first", "a", "big", "b"], 60_000, one, Date.now, Date.now(), 20), (e: Error) => {
    assert.equal(e.message, capError("big", 20));
    return true;
  });
  assert.deepEqual(ran, ["first", "a", "big", "b"]);
  assert.deepEqual(finished, ["first", "a", "b"]);
  assert.deepEqual(stopped, ["big"]);
  assert.equal(capError("h7", HOME_CAP_MS), "home h7: its backup took more than 45 seconds and was stopped");

  // A home inside its cap is untouched, and its own error is still the one thrown.
  const ok = await eachWithinBudget(["a", "b"], 60_000, async (id) => id, Date.now, Date.now(), 1_000);
  assert.deepEqual(ok, { done: { a: "a", b: "b" }, left: [] });
  await assert.rejects(eachWithinBudget(["a", "b"], 60_000, async (id) => { if (id === "a") throw new Error("upload members: bucket down"); return id; }, Date.now, Date.now(), 1_000), /bucket down/);
});

test("eachWithinBudget: the only home is not capped (the live project has one home: it runs as it did)", async () => {
  let aborted = false;
  const r = await eachWithinBudget(["only"], 60_000, async (id, signal) => {
    signal.addEventListener("abort", () => { aborted = true; });
    await new Promise((resolve) => setTimeout(resolve, 60));
    return id;
  }, Date.now, Date.now(), 10);
  assert.deepEqual(r, { done: { only: "only" }, left: [] });
  assert.equal(aborted, false);
});

/** A photos bucket as storage answers it: one folder at a time, a file has an id, a folder has none. */
function bucket(paths: string[], log: string[]): PhotoLister {
  return async (prefix) => {
    log.push(`list ${prefix || "(top)"}`);
    const names = new Map<string, string | null>();
    for (const p of paths) {
      if (prefix && !p.startsWith(`${prefix}/`)) continue;
      const rest = prefix ? p.slice(prefix.length + 1) : p;
      const [head, ...tail] = rest.split("/");
      if (!names.has(head) || tail.length) names.set(head, tail.length ? null : `id-${p}`);
    }
    return [...names].map(([name, id]) => ({ name, id }));
  };
}

const PHOTOS = [
  "home-first/kid/a.jpg", "home-first/b.jpg", "old/kid/c.jpg", "d.jpg", "home-stray.jpg",
  "home-b/kid/e.jpg", "home-c/x1/f.jpg", "home-c/x2/g.jpg", "home-c/x3/deep/h.jpg", "home-gone/i.jpg",
];

test("homePhotos: a home's own folder; the first home also what lies outside any home-* folder (the files the whole-bucket listing gave it)", async () => {
  // What run.ts did before: list the whole bucket, then filter.
  const before = (home: string, first: string | undefined) => PHOTOS.filter((p) => p.startsWith(`home-${home}/`) || (home === first && !p.startsWith("home-")));
  for (const first of ["first", undefined]) {
    for (const home of ["first", "b", "c", "none"]) {
      const log: string[] = [];
      assert.deepEqual((await homePhotos(bucket(PHOTOS, log), home, first)).sort(), before(home, first).sort(), `${home} with first ${first}`);
      // Only its own folder is opened; the top and the old folders only for the first home.
      for (const l of log) assert.ok(l.startsWith(`list home-${home}`) || (home === first && !l.startsWith("list home-")), `${home} listed: ${l}`);
    }
  }
  assert.deepEqual(await homePhotos(bucket(PHOTOS, []), "c", "first"), ["home-c/x1/f.jpg", "home-c/x2/g.jpg", "home-c/x3/deep/h.jpg"]);
});

test("homeTurn: the first home's backup starts before any other home's folder is listed, and the photo count is the homes' sum", async () => {
  const log: string[] = [];
  const turn = homeTurn(() => bucket(PHOTOS, log), "first", async (id, photos) => {
    log.push(`backup ${id}`);
    return { photos: photos.length };
  });
  const r = await eachWithinBudget(["first", "c", "b"], 60_000, turn, Date.now, Date.now(), HOME_CAP_MS);
  const started = log.indexOf("backup first");
  assert.ok(started >= 0);
  assert.deepEqual(log.slice(0, started).filter((l) => /^list home-(?!first)/.test(l)), []);
  assert.deepEqual(log.slice(0, started), ["list home-first", "list home-first/kid", "list (top)", "list old", "list old/kid"]);
  // Each home's folders are listed in its own turn, just before its own backup.
  assert.deepEqual(log.slice(started + 1), ["list home-c", "list home-c/x1", "list home-c/x2", "list home-c/x3", "list home-c/x3/deep", "backup c", "list home-b", "list home-b/kid", "backup b"]);
  assert.deepEqual(r.done, { first: { photos: 4 }, c: { photos: 3 }, b: { photos: 1 } });
  assert.equal(Object.values(r.done).reduce((n, h) => n + h.photos, 0), 8);

  // A home with folders without end uses its own turn only: it is stopped at its cap, its listing stops, the others are backed up.
  const calls: string[] = [];
  const endless = (signal: AbortSignal): PhotoLister => async (prefix) => {
    if (signal.aborted) throw new Error("stopped");
    calls.push(prefix);
    await new Promise((resolve) => setTimeout(resolve, 5));
    return prefix.startsWith("home-bad") ? [{ name: "more", id: null }] : [];
  };
  const done: string[] = [];
  await assert.rejects(
    eachWithinBudget(["first", "bad", "b"], 60_000, homeTurn(endless, "first", async (id) => { done.push(id); return id; }), Date.now, Date.now(), 40),
    (e: Error) => e.message === capError("bad", 40),
  );
  assert.deepEqual(done, ["first", "b"]);
  const n = calls.length;
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.ok(calls.length <= n + 1, "the stopped home's listing went on");
});

test("partialRuns: a run folder with no record, 6 hours old, is taken; recorded, recent and other entries are not", () => {
  const now = new Date("2026-12-10T03:00:00Z");
  assert.equal(runStamp(now), "2026-12-10-03-00");
  const entries = [
    { name: "run-2026-12-08-02-00" }, // recorded: kept
    { name: "run-2026-12-09-02-00" }, // no record, a day old: a run that failed
    { name: "run-2026-12-09-21-00" }, // no record, exactly 6 h old: not yet
    { name: "run-2026-12-09-21-01" }, // no record, just under 6 h: maybe a "Back up now" still under way
    { name: "run-2026-12-10-02-59" }, // tonight's, before its record: kept
    { name: "notes.txt" }, // not a run folder
    { name: "run-old" },
  ];
  assert.deepEqual(partialRuns("h1", entries, ["home-h1/run-2026-12-08-02-00"], now), ["home-h1/run-2026-12-09-02-00"]);
  assert.deepEqual(partialRuns("h1", entries.slice(0, 1), ["home-h1/run-2026-12-08-02-00"], now), []);
});
