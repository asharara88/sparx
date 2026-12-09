import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";

// The Supabase GitHub integration keys a migration by the number in front of its name: a second
// file with a number live already holds is skipped there without a word, while every local
// check still runs it. That happened on 9 December 2026 (two 7130s), so it is held here.
test("no two migrations share a number", () => {
  const files = readdirSync(new URL("../supabase/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql"));
  const seen = new Map<string, string>();
  for (const f of files) {
    const v = f.split("_")[0];
    assert.ok(!seen.has(v), `${f} has the same number as ${seen.get(v)}`);
    seen.set(v, f);
  }
  assert.ok(files.length > 50, "the migrations folder was read");
});
