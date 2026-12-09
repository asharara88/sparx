/**
 * What the phone needs to save a typed log: with one child, exactly the object it always was
 * (no `children` key); with two or more, the children in the home's order, for "Whose?".
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import type { HomeSummary, Me } from "../types.ts";

register("../fixtures/golden-resolve.mjs", import.meta.url);
const { quickContextOf } = await import("./quick-context.ts");

const ALL = { view: true, add: true, edit: true, delete: true };
const kid = (id: string, name: string, names: Record<string, string> = {}) => ({ id, module_id: "lana", kind: "child" as const, name, birth_date: "2026-08-01", names, sex: null, night_from: "19:00", night_to: "07:00" });

function meOf(subjects: ReturnType<typeof kid>[], add = true): Me {
  return {
    ok: true,
    permissions: { lana: { ...ALL, add } },
    subjects,
  } as unknown as Me;
}

const summary = {
  ok: true,
  subject: { id: "m", name: "Maya" },
  types: [
    { id: "t1", key: "feed" },
    { id: "t2", key: "diaper" },
    { id: "t3", key: "sleep" },
    { id: "t4", key: "bath" },
  ],
  ongoing: [],
} as unknown as HomeSummary;

test("one child: the object is as it always was", () => {
  const q = quickContextOf(summary, meOf([kid("m", "Maya")]));
  assert.deepEqual(q, {
    subjectId: "m",
    subjectName: "Maya",
    types: summary.types.slice(0, 3),
    ongoing: [],
    canDelete: true,
  });
  assert.equal(q && "children" in q, false);
});

test("two children: the children ride along, in the home's order; subjectId stays the child on screen", () => {
  const q = quickContextOf({ ...summary, subject: { id: "a", name: "Adam" } } as unknown as HomeSummary, meOf([kid("m", "Maya", { ar: "مايا" }), kid("a", "Adam")]));
  assert.equal(q?.subjectId, "a");
  assert.deepEqual(q?.children, [
    { id: "m", name: "Maya", names: { ar: "مايا" }, birth_date: "2026-08-01" },
    { id: "a", name: "Adam", birth_date: "2026-08-01" },
  ]);
});

test("no adding, or no summary: null", () => {
  assert.equal(quickContextOf(summary, meOf([kid("m", "Maya")], false)), null);
  assert.equal(quickContextOf(null, meOf([kid("m", "Maya")])), null);
});
