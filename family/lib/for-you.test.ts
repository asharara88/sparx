import assert from "node:assert/strict";
import { test } from "node:test";

test("suggestions are plain names of things: no amount, no time, no measure", async () => {
  const { SUGGESTIONS, MAX_ITEMS, MAX_LABEL } = await import("./for-you.ts");
  assert.ok(SUGGESTIONS.length <= MAX_ITEMS);
  for (const s of SUGGESTIONS) {
    assert.ok(s.length <= MAX_LABEL);
    assert.doesNotMatch(s, /\d|minute|hour|daily|every|proper|enough|more|at least|should|must|sitting|hot|quiet|alone|!/i);
  }
  assert.equal(new Set(SUGGESTIONS.map((s) => s.toLowerCase())).size, SUGGESTIONS.length);
});

test("a suggestion already on the list is not offered again, whatever its case", async () => {
  const { unusedSuggestions, SUGGESTIONS } = await import("./for-you.ts");
  assert.deepEqual(unusedSuggestions([]), [...SUGGESTIONS]);
  assert.deepEqual(unusedSuggestions([{ label: "a WALK" }, { label: " A rest " }, { label: "Read a page" }]), ["A shower", "A cup of tea", "A chat with a friend"]);
});
