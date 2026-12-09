import { test } from "node:test";
import assert from "node:assert/strict";
import { photoRules, photoRulesLine } from "./photo-rules.ts";

test("the role decides when a parent has set nothing", () => {
  assert.deepEqual(photoRules({ role_id: "family_carer" }), { view: "all", save: true });
  assert.deepEqual(photoRules({ role_id: "home_carer" }), { view: "own_days", save: false });
  assert.deepEqual(photoRules({ role_id: "sitter", photo_view: null, photo_save: null }), { view: "own_days", save: false });
});

test("a parent's choice wins over the role", () => {
  assert.deepEqual(photoRules({ role_id: "home_carer", photo_view: "all", photo_save: true }), { view: "all", save: true });
  assert.deepEqual(photoRules({ role_id: "family_carer", photo_view: "own_days", photo_save: false }), { view: "own_days", save: false });
});

test("a parent always sees and saves everything", () => {
  assert.deepEqual(photoRules({ role_id: "admin", photo_view: "own_days", photo_save: false }), { view: "all", save: true });
});

test("the row says it in words", () => {
  assert.equal(photoRulesLine({ role_id: "sitter" }), "The days they logged · no saving");
  assert.equal(photoRulesLine({ role_id: "family_carer" }), "Every photo · can save");
});
