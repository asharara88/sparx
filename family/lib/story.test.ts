import { test } from "node:test";
import assert from "node:assert/strict";
import { addMonths, birthdayMonth, currentMonth, storyChild, storyMonth } from "./story.ts";

test("addMonths keeps the day or clips to a short month", () => {
  assert.equal(addMonths("2026-06-05", 1), "2026-07-05");
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonths("2026-01-31", 3), "2026-04-30");
  assert.equal(addMonths("2026-11-15", 2), "2027-01-15");
});

test("storyMonth spans birthday to birthday and knows when it is still running", () => {
  const m1 = storyMonth("2026-06-05", 1, "2026-10-15")!;
  assert.deepEqual([m1.from, m1.to, m1.birthday, m1.inProgress], ["2026-06-05", "2026-07-04", "2026-07-05", false]);
  const m5 = storyMonth("2026-06-05", 5, "2026-10-15")!;
  assert.deepEqual([m5.from, m5.to, m5.birthday, m5.inProgress], ["2026-10-05", "2026-10-15", "2026-11-05", true]);
  assert.equal(storyMonth("2026-06-05", 6, "2026-10-15"), null);
  assert.equal(storyMonth("2026-06-05", 0, "2026-10-15"), null);
});

test("currentMonth and birthdayMonth", () => {
  assert.equal(currentMonth("2026-06-05", "2026-06-05"), 1);
  assert.equal(currentMonth("2026-06-05", "2026-07-04"), 1);
  assert.equal(currentMonth("2026-06-05", "2026-07-05"), 2);
  assert.equal(currentMonth("2026-06-05", "2026-10-15"), 5);
  assert.equal(birthdayMonth("2026-06-05", "2026-10-05"), 4);
  assert.equal(birthdayMonth("2026-06-05", "2026-10-15"), null);
  assert.equal(birthdayMonth("2026-06-05", "2026-06-05"), null);
});

test("whose story: one per child with What to Expect on, the first child's only with it off (step 5)", () => {
  const kid = (id: string, name: string) => ({ id, name, kind: "child" as const, module_id: "lana", birth_date: "2026-01-01", names: {}, sex: null, night_from: "19:00", night_to: "07:00" });
  const me = { subjects: [kid("a", "Lana"), kid("b", "Nour")] };
  assert.equal(storyChild(me, null, true)?.id, "a", "the first child with none on screen");
  assert.equal(storyChild({ ...me, shown: "b" }, null, true)?.id, "b", "the child on screen");
  assert.equal(storyChild({ ...me, shown: "a" }, "b", true)?.id, "b", "the child the push names");
  assert.equal(storyChild(me, "zzz", true)?.id, "a", "an id from no child here is the child on screen");
  assert.equal(storyChild({ ...me, shown: "b" }, null, false), null, "off: another child has no story, as before");
  assert.equal(storyChild(me, "b", false), null);
  assert.equal(storyChild({ ...me, shown: "a" }, null, false)?.id, "a", "off: the first child's, as before");
  assert.equal(storyChild({ subjects: [] }, null, true), null);
});
