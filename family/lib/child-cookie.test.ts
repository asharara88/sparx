import { test } from "node:test";
import assert from "node:assert/strict";
import { CHILD_COOKIE_KEEP, childIds, safeNext, shownChild, withChild, withShown } from "./child-cookie.ts";

const MAYA = "00000000-0000-4000-8000-0000000000a1";
const ADAM = "00000000-0000-4000-8000-0000000000a2";
const OTHER_HOME = "00000000-0000-4000-8000-0000000000c1";
const PUT_AWAY = "00000000-0000-4000-8000-0000000000a3";
const TWINS = [
  { id: MAYA, kind: "child" },
  { id: ADAM, kind: "child" },
];

test("one child, or none known: nothing is shown, whatever the cookie says", () => {
  assert.equal(shownChild([{ id: MAYA, kind: "child" }], ADAM), null);
  assert.equal(shownChild([{ id: MAYA, kind: "child" }], MAYA), null);
  assert.equal(shownChild([], MAYA), null);
  assert.equal(shownChild(undefined, MAYA), null);
  assert.equal(shownChild(null, null), null);
});

test("two children: the cookie's child, else the first", () => {
  assert.equal(shownChild(TWINS, null), MAYA);
  assert.equal(shownChild(TWINS, ""), MAYA);
  assert.equal(shownChild(TWINS, ADAM), ADAM);
  assert.equal(shownChild(TWINS, ADAM.toUpperCase()), ADAM);
  assert.equal(shownChild(TWINS, "not-a-uuid"), MAYA);
});

test("a stale, put-away or other home's id is passed over", () => {
  assert.equal(shownChild(TWINS, OTHER_HOME), MAYA);
  assert.equal(shownChild(TWINS, PUT_AWAY), MAYA);
  // The phone visits two homes: each keeps its own last child.
  const cookie = [OTHER_HOME, ADAM].join(".");
  assert.equal(shownChild(TWINS, cookie), ADAM);
  assert.equal(shownChild([{ id: OTHER_HOME, kind: "child" }, { id: "00000000-0000-4000-8000-0000000000c2", kind: "child" }], cookie), OTHER_HOME);
});

test("a subject that is not a child does not count", () => {
  assert.equal(shownChild([{ id: MAYA, kind: "child" }, { id: ADAM, kind: "pet" }], ADAM), null);
});

test("withChild puts the id first, drops repeats and keeps six", () => {
  assert.equal(withChild(null, ADAM), ADAM);
  assert.equal(withChild(`${MAYA}.${ADAM}`, ADAM), `${ADAM}.${MAYA}`);
  const many = Array.from({ length: 8 }, (_, i) => `00000000-0000-4000-8000-00000000000${i}`);
  const out = withChild(many.join("."), ADAM).split(".");
  assert.equal(out.length, CHILD_COOKIE_KEEP);
  assert.equal(out[0], ADAM);
  assert.equal(withChild(MAYA, "bad"), MAYA);
  assert.deepEqual(childIds(`${MAYA}.junk.${MAYA}`), [MAYA]);
});

test("withShown leaves a one-child me() as the very same object", () => {
  const one = { ok: true, subjects: [{ id: MAYA, kind: "child" }] };
  assert.equal(withShown(one, ADAM), one);
  const refused = { ok: false, error: "no_household" };
  assert.equal(withShown(refused, ADAM), refused);
  assert.equal(withShown(null, ADAM), null);
  const two = { ok: true, subjects: TWINS };
  assert.deepEqual(withShown(two, ADAM), { ...two, shown: ADAM });
  assert.deepEqual(withShown(two, null), { ...two, shown: MAYA });
});

test("safeNext keeps a path of this site only", () => {
  assert.equal(safeNext("/baby?tab=week"), "/baby?tab=week");
  assert.equal(safeNext("//evil.example"), "/");
  assert.equal(safeNext("https://evil.example"), "/");
  assert.equal(safeNext("/\\evil.example"), "/");
  assert.equal(safeNext("/a\nb"), "/");
  assert.equal(safeNext(undefined), "/");
  assert.equal(safeNext(42), "/");
  assert.equal(safeNext("/" + "a".repeat(600)).length, 512);
});
