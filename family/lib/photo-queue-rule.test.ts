import { test } from "node:test";
import assert from "node:assert/strict";
import { alreadyUploaded, offeredTime, pastTime, PHOTO_GIVE_UP_MS, photoPaths, photoStep } from "./photo-queue-rule.ts";

const fresh = { ageMs: 1000 };
const old = { ageMs: PHOTO_GIVE_UP_MS + 1 };

test("a photo whose row is on the server is done", () => {
  assert.deepEqual(photoStep({ ...fresh, res: { ok: true } }), { step: "done" });
  // The upload said "already there" (an earlier try got that far), and the row went in: done.
  assert.deepEqual(photoStep({ ...fresh, uploadError: "The resource already exists", res: { ok: true } }), { step: "done" });
});

test("no signal, a server hiccup, or an entry still on its way: wait, never drop", () => {
  for (const uploadError of ["Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource.", "Gateway Timeout", "503 Service Unavailable"]) {
    assert.equal(photoStep({ ...fresh, uploadError }).step, "wait", uploadError);
  }
  assert.equal(photoStep({ ...fresh, rpcError: { message: "Failed to fetch", transient: true } }).step, "wait");
  assert.deepEqual(photoStep({ ...fresh, res: { ok: false, error: "not_yet", message: "That entry is not here." } }), { step: "wait", why: "its entry has not arrived yet" });
});

test("a refusal is dropped and said, with the entry's own state", () => {
  for (const res of [{ ok: false, error: "not_allowed", message: "You are not allowed to add photos here." }, { ok: false, error: "too_many", message: "An entry holds up to 6 photos." }, { ok: false, error: "not_found", message: "That entry is not here." }, { ok: false, error: "bad_input", message: "That photo is not in this home's folder." }]) {
    const s = photoStep({ ...fresh, res });
    assert.equal(s.step, "drop", res.error);
    assert.match((s as { message: string }).message, /The entry itself is saved\.$/);
    assert.ok((s as { message: string }).message.includes(res.message));
  }
  assert.equal(photoStep({ ...fresh, uploadError: "new row violates row-level security policy" }).step, "drop");
  assert.equal(photoStep({ ...fresh, rpcError: { message: "permission denied", transient: false } }).step, "drop");
  assert.equal(photoStep({ ...fresh, res: null }).step, "drop", "no answer at all from a call that did reach the server");
});

test("after a week of waiting it is let go, and said", () => {
  for (const t of [{ uploadError: "Failed to fetch" }, { rpcError: { message: "x", transient: true } }, { res: { ok: false, error: "not_yet" } }]) {
    const s = photoStep({ ...old, ...t });
    assert.equal(s.step, "drop");
    assert.match((s as { message: string }).message, /waited a week/);
  }
  assert.deepEqual(photoStep({ ...old, res: { ok: true } }), { step: "done" }, "but one that arrives late is still done");
});

test("the files are named by the photo's id, in the home's entries folder", () => {
  assert.deepEqual(photoPaths("h1", "p1"), { path: "home-h1/entries/p1.jpg", thumb: "home-h1/entries/p1.t.jpg" });
  assert.ok(alreadyUploaded("The resource already exists"));
  assert.ok(alreadyUploaded("Duplicate"));
  assert.ok(!alreadyUploaded("Failed to fetch"));
  assert.ok(!alreadyUploaded(null));
});

test("a library photo offers its own time; a photo just taken, a future or an ancient one offers none", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  const wall = (w: string) => Date.parse(`${w}+04:00`); // this phone is in Dubai
  assert.equal(offeredTime({ wall: "2026-12-08T18:30:00", offset: "+01:00" }, null, now, wall), "2026-12-08T17:30:00.000Z", "the camera's own offset wins");
  assert.equal(offeredTime({ wall: "2026-12-08T18:30:00", offset: null }, 1, now, wall), "2026-12-08T14:30:00.000Z", "no offset: this phone's wall clock");
  assert.equal(offeredTime(null, Date.parse("2026-12-07T09:00:00Z"), now, wall), "2026-12-07T09:00:00.000Z", "no camera time: when the file was last changed");
  assert.equal(offeredTime(null, now - 30_000, now, wall), null, "taken just now");
  assert.equal(offeredTime({ wall: "2026-12-10T10:00:00", offset: "+04:00" }, null, now, wall), null, "the future");
  assert.equal(offeredTime({ wall: "2019-01-01T10:00:00", offset: null }, null, now, wall), null, "years ago");
  assert.equal(offeredTime(null, null, now, wall), null);
  assert.equal(offeredTime({ wall: "garbage", offset: null }, null, now, () => NaN), null);
});

test("a past photo offers its own time at any age, never the future, and not a just-now copy's stamp", () => {
  const now = Date.parse("2026-12-09T10:00:00Z");
  const wall = (w: string) => Date.parse(`${w}Z`);
  assert.equal(pastTime({ wall: "2025-03-01T08:00:00", offset: "+04:00" }, null, now, wall), "2025-03-01T04:00:00.000Z", "a photo from last year is offered, where a log photo's is not");
  assert.equal(offeredTime({ wall: "2025-03-01T08:00:00", offset: "+04:00" }, null, now, wall), null);
  assert.equal(pastTime({ wall: "2026-12-09T09:59:30", offset: null }, null, now, wall), "2026-12-09T09:59:30.000Z", "the camera's time, even a minute ago");
  assert.equal(pastTime({ wall: "2027-01-01T00:00:00", offset: null }, null, now, wall), null, "a camera clock in the future: none");
  assert.equal(pastTime(null, now - 30 * 86_400_000, now, wall), new Date(now - 30 * 86_400_000).toISOString(), "no camera time: the file's own date");
  assert.equal(pastTime(null, now - 10_000, now, wall), null, "a file stamped as it was picked: no date, the parent sets one");
  assert.equal(pastTime(null, null, now, wall), null);
});

test("a past photo that is refused says nothing about an entry", () => {
  const step = photoStep({ ageMs: 1000, res: { ok: false, message: "Only a parent can add past photos." }, past: true });
  assert.deepEqual(step, { step: "drop", message: "A photo was not added: Only a parent can add past photos." });
  assert.match((photoStep({ ageMs: 1000, res: { ok: false, message: "x" } }) as { message: string }).message, /entry itself is saved/);
});
