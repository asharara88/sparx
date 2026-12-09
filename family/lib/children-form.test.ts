import { test } from "node:test";
import assert from "node:assert/strict";
import { addProblem, canBringBack, canPutAway, MAX_CHILDREN, nameMatches, putAwayList, refusal } from "./children-form.ts";

const today = "2026-12-09";
const lana = [{ name: "Lana" }];
const four = [{ name: "Lana" }, { name: "Adam" }, { name: "Maya" }, { name: "Zayd" }];

test("a good draft goes to the server", () => {
  assert.equal(addProblem({ name: " Adam ", born: "2026-12-09", sex: "Boy" }, lana, today), null);
  assert.equal(addProblem({ name: "Adam", born: "2024-01-31", sex: null }, lana, today), null);
  // Names that only start alike are fine (PLAN section 8).
  assert.equal(addProblem({ name: "Lanae", born: "2025-05-01", sex: null }, lana, today), null);
});

test("each problem is one plain sentence, in the database's words", () => {
  assert.equal(addProblem({ name: "  ", born: "2025-01-01", sex: null }, lana, today), "What is the child called?");
  assert.equal(addProblem({ name: "x".repeat(81), born: "2025-01-01", sex: null }, lana, today), "That name is too long: 80 letters at most.");
  assert.equal(addProblem({ name: "Adam", born: "", sex: null }, lana, today), "When was Adam born?");
  assert.equal(addProblem({ name: "Adam", born: "2026-02-30", sex: null }, lana, today), "That is not a date. Pick the day from the calendar.");
  assert.equal(addProblem({ name: "Adam", born: "2026-12-10", sex: null }, lana, today), "The birth date cannot be in the future.");
  assert.equal(
    addProblem({ name: " lana ", born: "2025-01-01", sex: null }, lana, today),
    "There is already a child called lana here. Give this one another name, so nobody logs for the wrong child.",
  );
});

test("a fifth child is refused before anything else", () => {
  assert.equal(MAX_CHILDREN, 4);
  assert.equal(addProblem({ name: "", born: "", sex: null }, four, today), "A home can have up to 4 children.");
  assert.equal(addProblem({ name: "Noor", born: "2025-01-01", sex: null }, four.slice(0, 3), today), null);
});

test("put away needs two children; bring back needs room", () => {
  assert.equal(canPutAway(1), false);
  assert.equal(canPutAway(2), true);
  assert.equal(canBringBack(3), true);
  assert.equal(canBringBack(4), false);
});

test("the typed name matches as the database compares it", () => {
  assert.equal(nameMatches("adam", "Adam"), true);
  assert.equal(nameMatches("  Adam ", "Adam"), true);
  assert.equal(nameMatches("Ada", "Adam"), false);
  assert.equal(nameMatches("", ""), false);
});

test("a refusal says the database's own words first", () => {
  const said = "Ask Mido or Dana to add a child.";
  assert.equal(refusal("add", { ok: false, error: "not_allowed", message: said }), said);
  assert.equal(refusal("archive", { ok: false, error: "timer_running", message: "Adam has a timer running. End it first." }), "Adam has a timer running. End it first.");
});

test("every refusal code has plain words of its own", () => {
  const codes = ["not_allowed", "bad_input", "too_many", "same_name", "not_found", "bad_name", "last_child", "timer_running"];
  for (const c of codes) {
    const m = refusal("add", { ok: false, error: c });
    assert.ok(m.length > 10 && !/_/.test(m) && m.endsWith("."), `${c}: ${m}`);
  }
  assert.equal(refusal("add", { ok: false, error: "too_many" }), "A home can have up to 4 children.");
  assert.equal(refusal("archive", { ok: false, error: "last_child" }), "A home keeps at least one child.");
});

test("an unknown code, a lost answer or an error says nothing changed", () => {
  assert.equal(refusal("add", { ok: false, error: "what" }), "The child was not added. Try again.");
  assert.equal(refusal("archive", null), "The child was not put away. Try again.");
  assert.equal(refusal("restore", { ok: true }, new Error("500")), "The child was not brought back. Try again.");
});

test("the put-away list reads subjects_archived and nothing else", () => {
  assert.deepEqual(putAwayList({ ok: true, items: [{ id: "a", name: "Adam", birth_date: "2025-01-01" }] }), [{ id: "a", name: "Adam", birth_date: "2025-01-01" }]);
  assert.deepEqual(putAwayList({ ok: false, error: "not_allowed" }), []);
  assert.deepEqual(putAwayList(null), []);
});
