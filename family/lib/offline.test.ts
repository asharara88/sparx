import test from "node:test";
import assert from "node:assert/strict";

// A localStorage stand-in so the queue helpers run under node's test runner.
const store = new Map<string, string>();
let storageBroken = false; // a full or blocked localStorage throws on every write
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (storageBroken) throw new Error("QuotaExceededError");
    store.set(k, v);
  },
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
} as Storage;

const { isTransient, mergeOngoing, newClientId, enqueue, readQueue, QUEUED_ID_PREFIX, sendOrQueue, endOrQueue, flushQueue, setQueueHome, clampNote, NOTE_MAX } = await import("./offline.ts");

type Call = { fn: string; args: Record<string, unknown>; headers: Record<string, string> };
/** A Supabase client stand-in: signed in as `owner`, answering each RPC through `answer`. */
function fakeSupabase(owner: string, answer: (fn: string, args: Record<string, unknown>) => unknown) {
  const calls: Call[] = [];
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: owner } } } }) },
    // Like a PostgREST request builder: headers can be set on it, and awaiting it sends.
    rpc: (fn: string, args: Record<string, unknown>) => {
      const call: Call = { fn, args, headers: {} };
      const req = {
        setHeader(name: string, value: string) {
          call.headers[name] = value;
          return req;
        },
        then(resolve: (v: { data: unknown; error: null }) => void, reject: (e: unknown) => void) {
          calls.push(call);
          Promise.resolve()
            .then(async () => {
              const v = await answer(fn, args);
              // An answer of { __error } stands for a request that came back with an error (a network failure, a refusal).
              return v && typeof v === "object" && "__error" in v ? { data: null, error: (v as { __error: unknown }).__error } : { data: v, error: null };
            })
            .then(resolve, reject);
        },
      };
      return req;
    },
  };
  return { client: client as unknown as Parameters<typeof flushQueue>[0], calls };
}
const start = (client_id: string, owner: string) => ({ op: "log" as const, client_id, subject_id: "s", type_id: "lana.sleep", occurred_at: "2026-10-14T10:00:00.000Z", ended_at: null, payload: {}, note: null, queued_at: "2026-10-14T10:00:00.000Z", owner });

test("newClientId is always a uuid, with or without crypto.randomUUID", () => {
  const re = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  assert.match(newClientId(), re);
  const c = globalThis.crypto;
  Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
  try {
    assert.match(newClientId(), re);
  } finally {
    Object.defineProperty(globalThis, "crypto", { value: c, configurable: true });
  }
});

test("isTransient keeps network trouble for later and refuses real errors", () => {
  assert.equal(isTransient({ message: "TypeError: Failed to fetch" }), true);
  assert.equal(isTransient({ message: "Load failed" }), true);
  assert.equal(isTransient({ code: "", message: "<html>502 Bad Gateway</html>" }), true);
  assert.equal(isTransient({ code: "PGRST301", message: "JWT expired" }), true);
  assert.equal(isTransient({ code: "57014", message: "canceling statement due to statement timeout" }), true);
  assert.equal(isTransient({ code: "42501", message: "permission denied" }), false);
  assert.equal(isTransient({ code: "P0001", message: "bad type" }), false);
  assert.equal(isTransient({ code: "22P02", message: "invalid input syntax for type uuid" }), false);
  assert.equal(isTransient(null), false);
});

test("mergeOngoing shows a queued start as running and hides a server timer with a queued end", () => {
  store.clear();
  const sleep = { id: "srv-1", type_id: "lana.sleep", occurred_at: "2026-10-21T01:00:00.000Z", payload: {}, by: "Dana" };
  const feed = { id: "srv-2", type_id: "lana.feed", occurred_at: "2026-10-21T01:30:00.000Z", payload: { method: "Breast" }, by: "Dana" };
  enqueue({ op: "end", client_id: "e1", entry_id: "srv-1", start_client_id: null, ended_at: "2026-10-21T02:00:00.000Z", queued_at: "x" });
  enqueue({ op: "log", client_id: "s1", subject_id: "lana", type_id: "lana.sleep", occurred_at: "2026-10-21T02:10:00.000Z", ended_at: null, payload: {}, note: null, queued_at: "x" });
  enqueue({ op: "log", client_id: "d1", subject_id: "lana", type_id: "lana.diaper", occurred_at: "2026-10-21T02:11:00.000Z", ended_at: "2026-10-21T02:11:00.000Z", payload: {}, note: null, queued_at: "x" });
  enqueue({ op: "log", client_id: "other", subject_id: "other", type_id: "other.note", occurred_at: "2026-10-21T02:12:00.000Z", ended_at: null, payload: {}, note: null, queued_at: "x" });
  const merged = mergeOngoing([sleep, feed], "lana", readQueue(), "Wafa");
  assert.deepEqual(
    merged.map((e) => e.id),
    ["srv-2", QUEUED_ID_PREFIX + "s1"],
  );
  assert.equal(merged[1].by, "Wafa");
});

test("mergeOngoing applies the type's timer rule: a queued bottle is not feeding, a queued breastfeed is", () => {
  store.clear();
  const types = [
    { id: "lana.feed", has_end: true, settings: { end_if: { method: "Breast" } } },
    { id: "lana.sleep", has_end: true, settings: {} },
    { id: "lana.diaper", has_end: false, settings: {} },
  ];
  enqueue({ op: "log", client_id: "b1", subject_id: "lana", type_id: "lana.feed", occurred_at: "2026-10-21T02:00:00.000Z", ended_at: null, payload: { method: "Bottle", amount_ml: 90 }, note: null, queued_at: "x" });
  enqueue({ op: "log", client_id: "f1", subject_id: "lana", type_id: "lana.feed", occurred_at: "2026-10-21T02:05:00.000Z", ended_at: null, payload: { method: "Breast", side: "Left" }, note: null, queued_at: "x" });
  enqueue({ op: "log", client_id: "d1", subject_id: "lana", type_id: "lana.diaper", occurred_at: "2026-10-21T02:06:00.000Z", ended_at: null, payload: { kind: "Wet" }, note: null, queued_at: "x" });
  const merged = mergeOngoing([], "lana", readQueue(), null, types);
  assert.deepEqual(
    merged.map((e) => e.id),
    [QUEUED_ID_PREFIX + "f1"],
  );
});

test("readQueue filters by owner but keeps entries queued before owners existed", () => {
  store.clear();
  enqueue({ op: "log", client_id: "a", subject_id: "s", type_id: "t", occurred_at: "x", ended_at: null, payload: {}, note: null, queued_at: "x", owner: "user-1" });
  enqueue({ op: "log", client_id: "b", subject_id: "s", type_id: "t", occurred_at: "x", ended_at: null, payload: {}, note: null, queued_at: "x", owner: "user-2" });
  enqueue({ op: "log", client_id: "c", subject_id: "s", type_id: "t", occurred_at: "x", ended_at: null, payload: {}, note: null, queued_at: "x" });
  assert.deepEqual(readQueue("user-1").map((e) => e.client_id), ["a", "c"]);
  assert.deepEqual(readQueue().map((e) => e.client_id), ["a", "b", "c"]);
});

test("a wake-up tapped while the queued sleep start is uploading is not lost", async () => {
  store.clear();
  enqueue(start("sleep-1", "user-1"));
  const woke = "2026-10-14T11:00:00.000Z";
  let tapped = false;
  const { client, calls } = fakeSupabase("user-1", (fn) => {
    if (fn === "care_entry_log") {
      // The carer taps "woke up" while this send is in flight: the end lands on the queued start.
      if (!tapped) {
        tapped = true;
        return endOrQueue(client, QUEUED_ID_PREFIX + "sleep-1", woke).then((r) => {
          assert.equal(r.status, "queued");
          return { ok: true, id: "srv-1" };
        });
      }
      return { ok: true, id: "srv-1" };
    }
    return { ok: true, id: "srv-1" };
  });
  const r = await flushQueue(client);
  assert.deepEqual(r, { sent: 2, failed: 0 });
  assert.deepEqual(calls.map((c) => c.fn), ["care_entry_log", "care_entry_end"]);
  assert.equal(calls[1].args.p_id, "srv-1");
  assert.equal(calls[1].args.p_ended_at, woke);
  assert.deepEqual(readQueue(), []);
});

test("an end that was already on the queued start before the upload still goes with it", async () => {
  store.clear();
  enqueue({ ...start("sleep-2", "user-1"), ended_at: "2026-10-14T11:00:00.000Z" });
  const { client, calls } = fakeSupabase("user-1", () => ({ ok: true, id: "srv-2" }));
  await flushQueue(client);
  assert.deepEqual(calls.map((c) => c.fn), ["care_entry_log"]);
  assert.equal(calls[0].args.p_ended_at, "2026-10-14T11:00:00.000Z");
  assert.deepEqual(readQueue(), []);
});

test("a queued entry is replayed into the home it was made in, whatever the phone shows now", async () => {
  store.clear();
  // Two entries kept while the phone showed home A, one while it showed home B, and one from before homes were stamped.
  enqueue({ ...start("a1", "user-1"), home: "home-a" });
  enqueue({ ...start("b1", "user-1"), home: "home-b" });
  enqueue({ ...start("old", "user-1") });
  const { client, calls } = fakeSupabase("user-1", () => ({ ok: true, id: "srv" }));
  const r = await flushQueue(client);
  assert.deepEqual(r, { sent: 3, failed: 0 });
  assert.deepEqual(
    calls.map((c) => [c.args.p_client_id, c.headers["x-home"]]),
    [
      ["a1", "home-a"],
      ["b1", "home-b"],
      ["old", undefined],
    ],
    "each request names the home its entry was made in; one from before homes were stamped names none",
  );
  assert.deepEqual(readQueue(), []);
});

test("a new operation is stamped with the home the page shows", async () => {
  store.clear();
  setQueueHome("home-c");
  try {
    const { client } = fakeSupabase("user-1", () => ({ ok: true, id: "x" }));
    // navigator.onLine is undefined under node, which the queue reads as offline: the entry is kept.
    const r = await sendOrQueue(client, { client_id: "c1", subject_id: "s", type_id: "lana.feed", occurred_at: "2026-10-14T10:00:00.000Z", ended_at: null, payload: {}, note: null });
    assert.equal(r.status, "queued");
    assert.equal(readQueue()[0].home, "home-c");
    const e = await endOrQueue(client, "srv-1", "2026-10-14T11:00:00.000Z");
    assert.equal(e.status, "queued");
    assert.equal(readQueue()[1].home, "home-c");
  } finally {
    setQueueHome(null);
  }
});

test("when this phone cannot keep an entry, the carer is told, not shown 'saved'", async () => {
  store.clear();
  const { client, calls } = fakeSupabase("user-1", () => ({ ok: true, id: "x" }));
  // In node `navigator.onLine` is undefined, which the queue reads as offline: nothing is sent.
  storageBroken = true;
  try {
    const r = await sendOrQueue(client, { client_id: "c1", subject_id: "s", type_id: "lana.feed", occurred_at: "2026-10-14T10:00:00.000Z", ended_at: null, payload: {}, note: null });
    assert.equal(r.status, "error");
    assert.match((r as { message: string }).message, /could not keep/);
    const e = await endOrQueue(client, "srv-9", "2026-10-14T11:00:00.000Z");
    assert.equal(e.status, "error");
  } finally {
    storageBroken = false;
  }
  assert.deepEqual(calls, []);
  assert.deepEqual(readQueue(), []);
  const ok = await sendOrQueue(client, { client_id: "c2", subject_id: "s", type_id: "lana.feed", occurred_at: "2026-10-14T10:00:00.000Z", ended_at: null, payload: {}, note: null });
  assert.equal(ok.status, "queued");
  assert.equal(readQueue().length, 1);
});

// ---- a tap answers at once: the operation shows while its request is out (DESIGN.md, rule 9)
const { readPending, releaseConfirmed, mergeRecent } = await import("./offline.ts");
const online = (on: boolean) => Object.defineProperty(globalThis.navigator, "onLine", { value: on, configurable: true });

test("in flight: pending while the request is out, kept until the screen has caught up, then released", async () => {
  online(true);
  store.clear();
  storageBroken = false;
  releaseConfirmed(); // nothing left over from an earlier test
  try {
    let answer!: (v: unknown) => void;
    const gate = new Promise((r) => (answer = r));
    const { client, calls } = fakeSupabase("u1", async () => {
      await gate;
      return { ok: true, id: "srv-1" };
    });
    const sent = sendOrQueue(client, { client_id: "c1", subject_id: "s", type_id: "lana.sleep", occurred_at: "2026-10-30T10:00:00.000Z", ended_at: null, payload: {}, note: null });
    while (!calls.length) await new Promise((r) => setImmediate(r)); // the request is out
    assert.equal(readPending().length, 1, "shown the instant it is tapped");
    assert.equal(readPending()[0].server_id, null);
    answer(null);
    const r = await sent;
    assert.equal(r.status, "saved");
    assert.deepEqual(readPending().map((x) => x.server_id), ["srv-1"], "stays until the refreshed screen carries it");
    assert.equal(readQueue().length, 0, "never in the queue that is sent again");
    releaseConfirmed();
    assert.equal(readPending().length, 0);
  } finally {
    online(false);
  }
});

test("in flight: a refusal takes the operation off the screen; a network failure moves it to the queue", async () => {
  online(true);
  store.clear();
  storageBroken = false;
  releaseConfirmed(); // nothing left over from an earlier test
  try {
    const refused = fakeSupabase("u1", async () => ({ ok: false, message: "No." }));
    const r1 = await sendOrQueue(refused.client, { client_id: "c2", subject_id: "s", type_id: "lana.sleep", occurred_at: "2026-10-30T10:00:00.000Z", ended_at: null, payload: {}, note: null });
    assert.equal(r1.status, "error");
    assert.equal(readPending().length, 0);
    const down = fakeSupabase("u1", async () => {
      throw new Error("fetch failed");
    });
    const r2 = await sendOrQueue(down.client, { client_id: "c3", subject_id: "s", type_id: "lana.sleep", occurred_at: "2026-10-30T10:00:00.000Z", ended_at: null, payload: {}, note: null }).catch(() => ({ status: "threw" }));
    assert.notEqual(r2.status, "saved");
    assert.equal(readPending().length, 0, "not shown twice: the queue shows it now");
  } finally {
    online(false);
    store.clear();
  }
});

test("mergeRecent: a tap just made is at the front, an ended timer carries its end, a server copy is not doubled", () => {
  const recent = [
    { id: "e2", type_id: "lana.sleep", occurred_at: "2026-10-30T09:00:00.000Z", ended_at: null, payload: {} },
    { id: "e1", type_id: "lana.feed", occurred_at: "2026-10-30T08:00:00.000Z", ended_at: "2026-10-30T08:00:00.000Z", payload: { method: "Bottle", amount_ml: 90 } },
  ];
  const t = "2026-10-30T10:00:00.000Z";
  const q = [
    { op: "log" as const, client_id: "n1", subject_id: "s", type_id: "lana.diaper", occurred_at: t, ended_at: t, payload: { kind: "Wet" }, note: null, queued_at: t, owner: "u1", home: null },
    { op: "end" as const, client_id: "x1", entry_id: "e2", start_client_id: null, ended_at: t, queued_at: t, owner: "u1", home: null },
    { op: "log" as const, client_id: "n2", subject_id: "s", type_id: "lana.feed", occurred_at: "2026-10-30T09:30:00.000Z", ended_at: null, payload: {}, note: null, queued_at: t, owner: "u1", home: null, server_id: "e9" },
  ];
  const seen = mergeRecent(recent, "s", q);
  assert.deepEqual(seen.map((e) => e.id), [QUEUED_ID_PREFIX + "n1", QUEUED_ID_PREFIX + "n2", "e2", "e1"]);
  assert.equal(seen.find((e) => e.id === "e2")?.ended_at, t, "the sleep being ended reads as ended");
  const after = mergeRecent([{ id: "e9", type_id: "lana.feed", occurred_at: "2026-10-30T09:30:00.000Z", ended_at: null, payload: {} }, ...recent], "s", q);
  assert.equal(after.filter((e) => e.type_id === "lana.feed" && e.occurred_at.startsWith("2026-10-30T09:30")).length, 1, "once the server has it, only its copy shows");
});

test("in flight: an end tapped while its start is still on its way shows at once, then goes by the start's server id", async () => {
  online(true);
  store.clear();
  storageBroken = false;
  releaseConfirmed(); // nothing left over from an earlier test
  try {
    let answerStart!: (v: unknown) => void;
    const gate = new Promise((r) => (answerStart = r));
    const { client, calls } = fakeSupabase("u1", async (fn) => {
      if (fn === "care_entry_log") {
        await gate;
        return { ok: true, id: "srv-start" };
      }
      return { ok: true, id: "srv-start" };
    });
    const started = sendOrQueue(client, { client_id: "s1", subject_id: "s", type_id: "lana.sleep", occurred_at: "2026-10-30T10:00:00.000Z", ended_at: null, payload: {}, note: null });
    while (!calls.length) await new Promise((r) => setImmediate(r));
    const ended = endOrQueue(client, QUEUED_ID_PREFIX + "s1", "2026-10-30T10:30:00.000Z");
    await new Promise((r) => setImmediate(r));
    const shown = mergeOngoing([], "s", readPending(), null, [{ id: "lana.sleep", has_end: true, settings: {} }]);
    assert.equal(shown.length, 0, "the screen shows the sleep ended before the server has either");
    answerStart(null);
    await started;
    const r = await ended;
    assert.equal(r.status, "saved");
    const endCall = calls.find((c) => c.fn === "care_entry_end");
    assert.equal(endCall?.args.p_id, "srv-start", "ended by the server id the start got");
    releaseConfirmed();
    assert.equal(readPending().length, 0);
  } finally {
    online(false);
    store.clear();
  }
});

test("in flight: once a screen shows the server's copy of a confirmed start, the in-flight copy leaves on its own", async () => {
  online(true);
  store.clear();
  storageBroken = false;
  releaseConfirmed(); // nothing left over from an earlier test
  try {
    const { client } = fakeSupabase("u1", async () => ({ ok: true, id: "srv-7" }));
    await sendOrQueue(client, { client_id: "k1", subject_id: "s", type_id: "lana.sleep", occurred_at: "2026-10-30T10:00:00.000Z", ended_at: null, payload: {}, note: null });
    assert.equal(readPending().length, 1);
    const types = [{ id: "lana.sleep", has_end: true, settings: {} }];
    const shown = mergeOngoing([{ id: "srv-7", type_id: "lana.sleep", occurred_at: "2026-10-30T10:00:00.000Z", payload: {}, by: null }], "s", readPending(), null, types);
    assert.equal(shown.length, 1, "never shown twice");
    await new Promise((r) => setImmediate(r));
    assert.equal(readPending().length, 0, "released without anyone calling releaseConfirmed");
    // Ended later by its server id: nothing lingers to reappear as running.
    const after = mergeOngoing([], "s", readPending(), null, types);
    assert.equal(after.length, 0);
  } finally {
    online(false);
    store.clear();
  }
});

test("in flight: an end tapped during a start learns the start's server id as soon as it has one", async () => {
  online(true);
  store.clear();
  storageBroken = false;
  releaseConfirmed(); // nothing left over from an earlier test
  try {
    let answerStart!: (v: unknown) => void;
    const startGate = new Promise((r) => (answerStart = r));
    let answerEnd!: (v: unknown) => void;
    const endGate = new Promise((r) => (answerEnd = r));
    const { client, calls } = fakeSupabase("u1", async (fn) => {
      if (fn === "care_entry_log") await startGate;
      else await endGate;
      return { ok: true, id: "srv-s" };
    });
    const started = sendOrQueue(client, { client_id: "s2", subject_id: "s", type_id: "lana.sleep", occurred_at: "2026-10-30T10:00:00.000Z", ended_at: null, payload: {}, note: null });
    while (!calls.length) await new Promise((r) => setImmediate(r));
    const ended = endOrQueue(client, QUEUED_ID_PREFIX + "s2", "2026-10-30T10:30:00.000Z");
    answerStart(null);
    await started;
    while (calls.length < 2) await new Promise((r) => setImmediate(r)); // the end's request is out
    const end = readPending().find((x) => x.op === "end");
    assert.equal(end?.op === "end" && end.entry_id, "srv-s", "the held end names the server's sleep before its own request answers");
    // The start's refresh lands now, carrying the sleep: it stays hidden.
    const shown = mergeOngoing([{ id: "srv-s", type_id: "lana.sleep", occurred_at: "2026-10-30T10:00:00.000Z", payload: {}, by: null }], "s", readPending(), null, [{ id: "lana.sleep", has_end: true, settings: {} }]);
    assert.equal(shown.length, 0, "the sleep does not reappear as running");
    answerEnd(null);
    assert.equal((await ended).status, "saved");
  } finally {
    online(false);
    store.clear();
  }
});

test("in flight: an end tapped during a start that is then kept for later rides with it in the queue", async () => {
  online(true);
  store.clear();
  storageBroken = false;
  releaseConfirmed(); // nothing left over from an earlier test
  try {
    let failStart!: (v: unknown) => void;
    const gate = new Promise((r) => (failStart = r));
    const { client, calls } = fakeSupabase("u1", async () => {
      await gate;
      return { __error: { code: "", message: "fetch failed" } }; // the network, not the request: kept for later
    });
    const started = sendOrQueue(client, { client_id: "s3", subject_id: "s", type_id: "lana.sleep", occurred_at: "2026-10-30T10:00:00.000Z", ended_at: null, payload: {}, note: null });
    while (!calls.length) await new Promise((r) => setImmediate(r));
    const ended = endOrQueue(client, QUEUED_ID_PREFIX + "s3", "2026-10-30T10:30:00.000Z");
    failStart(null);
    assert.equal((await started).status, "queued");
    assert.equal((await ended).status, "queued");
    const q = readQueue("u1");
    assert.equal(q.length, 1);
    assert.equal(q[0].op === "log" && q[0].ended_at, "2026-10-30T10:30:00.000Z", "the kept start carries its end for the replay");
    assert.equal(readPending().length, 0);
  } finally {
    online(false);
    store.clear();
  }
});

test("in flight: a confirmed end keeps hiding the sleep while the screen's list still carries it open", async () => {
  online(true);
  store.clear();
  storageBroken = false;
  releaseConfirmed();
  try {
    const { client } = fakeSupabase("u1", async () => ({ ok: true, id: "srv-open" }));
    const r = await endOrQueue(client, "srv-open", "2026-10-30T10:30:00.000Z");
    assert.equal(r.status, "saved");
    const types = [{ id: "lana.sleep", has_end: true, settings: {} }];
    const stale = [{ id: "srv-open", type_id: "lana.sleep", occurred_at: "2026-10-30T10:00:00.000Z", payload: {}, by: null }];
    // A queue change re-reads the queue before the refresh lands: the old open sleep is still in the list.
    assert.equal(mergeOngoing(stale, "s", readPending(), null, types).length, 0, "hidden");
    await new Promise((r) => setImmediate(r));
    assert.equal(readPending().length, 1, "the end is not released by the stale list");
    assert.equal(mergeOngoing(stale, "s", readPending(), null, types).length, 0, "still hidden");
    releaseConfirmed(); // the refresh landed
    assert.equal(readPending().length, 0);
  } finally {
    online(false);
    store.clear();
  }
});

test("two flushes at once send each queued item once", async () => {
  store.clear();
  enqueue({ ...start("twice-1", "user-1") });
  const { client, calls } = fakeSupabase("user-1", () => ({ ok: true, id: "srv-t" }));
  const [a, b] = await Promise.all([flushQueue(client), flushQueue(client)]);
  assert.deepEqual(calls.map((c) => c.args.p_client_id), ["twice-1"]);
  assert.deepEqual(a, { sent: 1, failed: 0 });
  assert.deepEqual(b, a);
  assert.deepEqual(readQueue(), []);
});

// ---- More than one child (DESIGN.md, "More than one child"): the queue carries the child's name
// only where there are two or more, and the replay goes by the stored id alone.

test("two children: the name rides with the entry and names its waiting line, and is never sent", async () => {
  store.clear();
  const { waitingNames } = await import("./offline.ts");
  enqueue({ ...start("maya-1", "user-1"), subject_id: "maya", subject_name: "Maya" });
  enqueue({ ...start("adam-1", "user-1"), subject_id: "adam", subject_name: "Adam" });
  assert.deepEqual(waitingNames(readQueue("user-1")), ["Maya", "Adam"]);
  // Whatever the phone shows now (the queue reads no cookie and no screen), each goes to its own child.
  const { client, calls } = fakeSupabase("user-1", () => ({ ok: true, id: "srv" }));
  await flushQueue(client);
  assert.deepEqual(calls.map((c) => [c.args.p_client_id, c.args.p_subject_id]), [["maya-1", "maya"], ["adam-1", "adam"]]);
  assert.ok(calls.every((c) => !Object.values(c.args).includes("Maya") && !Object.values(c.args).includes("Adam")), "the name is not sent");
});

test("an entry queued without a name (one child, or before the field) replays and reads as today", async () => {
  store.clear();
  const { waitingNames, failedLine, readFailed } = await import("./offline.ts");
  enqueue(start("old-1", "user-1"));
  assert.deepEqual(waitingNames(readQueue("user-1")), [], "no name, no names");
  const { client, calls } = fakeSupabase("user-1", () => ({ ok: false, error: "not_allowed", message: "Not allowed." }));
  await flushQueue(client);
  assert.equal(calls[0].args.p_subject_id, "s");
  assert.equal(failedLine(readFailed("user-1")[0]), "Not allowed.", "the refusal reads exactly as before");
});

test("a put-away child's entry fails by name and is never sent to another child", async () => {
  store.clear();
  const { failedLine, readFailed } = await import("./offline.ts");
  enqueue({ ...start("gone-1", "user-1"), subject_id: "adam", subject_name: "Adam" });
  const { client, calls } = fakeSupabase("user-1", (_fn, args) => (args.p_subject_id === "adam" ? { ok: false, error: "not_found", message: "That child is not in this home." } : { ok: true, id: "x" }));
  const r = await flushQueue(client);
  assert.deepEqual(r, { sent: 0, failed: 1 });
  assert.deepEqual(calls.map((c) => c.args.p_subject_id), ["adam"], "sent once, to its own child, never elsewhere");
  assert.equal(failedLine(readFailed("user-1")[0]), "Adam: That child is not in this home.");
  assert.deepEqual(readQueue(), []);
});

test("a note longer than the database allows is cut to NOTE_MAX before it is sent or kept (7150)", async () => {
  assert.equal(NOTE_MAX, 1000);
  assert.equal(clampNote(null), null);
  assert.equal(clampNote("short"), "short");
  assert.equal(clampNote("n".repeat(1500))?.length, 1000);
  // An emoji across the cut is dropped whole, not split in half.
  const split = clampNote("n".repeat(999) + "😀" + "n".repeat(10));
  assert.equal(split, "n".repeat(999));
  assert.equal(clampNote("n".repeat(998) + "😀" + "n".repeat(10)), "n".repeat(998) + "😀");
  store.clear();
  // Offline under node: the entry is kept on the phone, already cut.
  await sendOrQueue(fakeSupabase("user-1", () => ({ ok: true })).client, { client_id: "long", subject_id: "s", type_id: "lana.note", occurred_at: "2026-12-09T10:00:00.000Z", ended_at: null, payload: {}, note: "n".repeat(1500) });
  assert.equal((readQueue().find((e) => e.client_id === "long") as { note: string | null } | undefined)?.note?.length, 1000);
  store.clear();
});
