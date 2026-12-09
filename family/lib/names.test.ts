import { test } from "node:test";
import assert from "node:assert/strict";
import { childName, childPronouns, possessive, pronouns } from "./names.ts";

const me = {
  subjects: [
    { id: "c", module_id: "lana", kind: "child" as const, name: "Omar", birth_date: "2026-10-01", names: { ar: "عمر" }, sex: "Boy" },
  ],
};

test("names come from the subjects, in the member's language when given", () => {
  assert.equal(childName(me), "Omar");
  assert.equal(childName(me, "ar"), "عمر");
  assert.equal(childName(me, "ru"), "Omar");
  assert.equal(childName({ subjects: [] }), "the baby");
  assert.equal(childName(undefined), "the baby");
});

test("possessive and pronouns", () => {
  assert.equal(possessive("Lana"), "Lana's");
  assert.equal(possessive("James"), "James'");
  assert.deepEqual(pronouns("Girl"), { they: "she", them: "her", their: "her", is: "is", was: "was", s: "s" });
  assert.equal(childPronouns(me).they, "he");
  assert.equal(pronouns(null).they, "they");
  assert.equal(pronouns(undefined).is, "are");
});

// More than one child (DESIGN.md): every new word sits behind two or more children.
const twins = {
  subjects: [
    { id: "m", module_id: "lana", kind: "child" as const, name: "Maya", birth_date: "2026-08-01", names: { ar: "مايا" }, sex: "Girl" },
    { id: "a", module_id: "lana", kind: "child" as const, name: "Adam", birth_date: "2026-08-01", names: {}, sex: "Boy" },
  ],
};

test("the child on screen follows shown; the first child stays the first", async () => {
  const n = await import("./names.ts");
  assert.equal(n.child(twins)?.name, "Maya");
  assert.equal(n.child({ ...twins, shown: "a" })?.name, "Adam");
  assert.equal(n.child({ ...twins, shown: "gone" })?.name, "Maya");
  assert.equal(n.firstChild({ ...twins, shown: "a" })?.name, "Maya");
  assert.equal(n.childPronouns({ ...twins, shown: "a" }).they, "he");
  assert.equal(n.childById(twins, "a")?.name, "Adam");
  assert.equal(n.childById(twins, "x"), null);
  assert.equal(n.childById(twins, null), null);
  assert.equal(n.childFor({ ...twins, shown: "a" }, "m")?.name, "Maya");
  assert.equal(n.childFor({ ...twins, shown: "a" }, null)?.name, "Adam");
  assert.equal(n.manyChildren(twins), true);
  assert.equal(n.manyChildren(me), false);
});

test("words with one child are as they were; with two they carry the name", async () => {
  const n = await import("./names.ts");
  assert.equal(n.nameIfMany(me, "Omar"), null);
  assert.equal(n.nameIfMany(twins, "Adam"), "Adam");
  assert.equal(n.namedChild(me, "c"), null);
  assert.equal(n.namedChild(twins, "a"), "Adam");
  assert.deepEqual(n.childProp(me, "Omar"), {});
  assert.deepEqual(n.childProp(twins, "Adam"), { childName: "Adam" });
  assert.deepEqual(n.queuedName(null), {});
  assert.deepEqual(n.queuedName("Adam"), { subject_name: "Adam" });
  assert.equal(n.logName(me), "Omar's log");
  assert.equal(n.logName(twins), "the children's log");
  assert.equal(n.forChild("Feed", null), "Feed");
  assert.equal(n.forChild("Feed", "Maya"), "Feed · Maya");
  assert.equal(n.savedFor("Feed saved.", null), "Feed saved.");
  assert.equal(n.savedFor("Feed saved.", "Maya"), "Maya: feed saved.");
  assert.equal(n.saveFor("Save", null), "Save");
  assert.equal(n.saveFor("Save", "Maya"), "Save for Maya");
  assert.equal(n.nameOf(twins.subjects[0], "ar"), "مايا");
  assert.equal(n.nameOf(null), "the baby");
});
