import { test } from "node:test";
import assert from "node:assert/strict";
import type { Me } from "../types.ts";
import { questionsFor, screenOf } from "./screen-questions.ts";

const me = (perms: Record<string, Record<string, boolean>>) =>
  ({ permissions: perms, household: { hidden_modules: [] }, subjects: [{ id: "c1", module_id: "lana", kind: "child", name: "Lana", birth_date: "2026-01-01", names: {} }] }) as unknown as Me;

test("the star says which screen it was tapped on", () => {
  assert.equal(screenOf("/"), "home");
  assert.equal(screenOf("/baby/milk"), "milk");
  assert.equal(screenOf("/baby/milk/fridge"), "milk");
  assert.equal(screenOf("/baby"), "child");
  assert.equal(screenOf("/calendar/new"), "calendar");
  assert.equal(screenOf("/members"), null);
});

test("a screen's own questions are questions, and only for what the member may see", () => {
  const all = me({ lana: { view: true }, calendar: { view: true } });
  assert.deepEqual(questionsFor("child", all), ["When did Lana last feed?", "How did Lana sleep last night?"]);
  assert.deepEqual(questionsFor("calendar", all), ["What is on tomorrow?"]);
  assert.deepEqual(questionsFor("child", me({})), []);
  assert.deepEqual(questionsFor("calendar", me({})), []);
  assert.deepEqual(questionsFor("home", all), []);
  for (const q of [...questionsFor("milk", all), ...questionsFor("child", all), ...questionsFor("calendar", all)]) assert.ok(q.endsWith("?"), q);
});
