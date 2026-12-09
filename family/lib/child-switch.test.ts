/**
 * The child switch (app/api/child/switch/route.ts): a POST from this site, by a member of a home
 * with two or more children, for one of that home's children. Everything else is refused, and
 * `next` never leaves the site.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { decideSwitch } from "./child-switch.ts";

const MAYA = "00000000-0000-4000-8000-0000000000a1";
const ADAM = "00000000-0000-4000-8000-0000000000a2";
const FOREIGN = "00000000-0000-4000-8000-0000000000c1";
const twins = { ok: true, subjects: [{ id: MAYA, kind: "child" }, { id: ADAM, kind: "child" }] };
const base = { sameOrigin: true, me: twins, child: ADAM, next: "/baby", cookie: null };

test("a post from another site is refused before anything is read", () => {
  assert.deepEqual(decideSwitch({ ...base, sameOrigin: false }), { status: 403, error: "cross_site" });
});

test("not signed in, or no home", () => {
  assert.deepEqual(decideSwitch({ ...base, me: null }), { status: 401, error: "not_signed_in" });
  assert.deepEqual(decideSwitch({ ...base, me: { ok: false } }), { status: 401, error: "not_signed_in" });
});

test("a one-child home has nothing to switch", () => {
  assert.deepEqual(decideSwitch({ ...base, me: { ok: true, subjects: [{ id: MAYA, kind: "child" }] }, child: MAYA }), { status: 400, error: "one_child" });
});

test("another home's child, or no child, is refused", () => {
  assert.deepEqual(decideSwitch({ ...base, child: FOREIGN }), { status: 400, error: "not_your_child" });
  assert.deepEqual(decideSwitch({ ...base, child: "" }), { status: 400, error: "bad_request" });
  assert.deepEqual(decideSwitch({ ...base, child: undefined }), { status: 400, error: "bad_request" });
});

test("next never leaves the site", () => {
  const r = decideSwitch({ ...base, next: "//evil.example" });
  assert.equal(r.status, 303);
  assert.equal("location" in r && r.location, "/");
  const s = decideSwitch({ ...base, next: "https://evil.example/" });
  assert.equal("location" in s && s.location, "/");
});

test("success: 303 to next, the cookie with the child first", () => {
  assert.deepEqual(decideSwitch({ ...base, cookie: `${MAYA}.${FOREIGN}` }), { status: 303, location: "/baby", cookie: `${ADAM}.${MAYA}.${FOREIGN}` });
  assert.deepEqual(decideSwitch({ ...base, child: ADAM.toUpperCase() }), { status: 303, location: "/baby", cookie: ADAM });
});
