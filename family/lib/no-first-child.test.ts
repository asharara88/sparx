/**
 * "More than one child" (DESIGN.md): no screen reaches for the first child by position. The
 * child on screen comes from me().shown through lib/names.ts (child, childFor) and the day's
 * summary through lib/server/child.ts (homeSummary). This scan fails on:
 *
 * - `subjects[0]` / `subjects?.[0]`: the first child by position;
 * - a bare `rpc("home_summary")`: the first child, whatever the phone shows;
 * - `child(`, `childName(` or `childPronouns(` in a file that asks rpc("me") itself: that me()
 *   has no `shown`, so the words would be the first child's while the screen shows another.
 *
 * Each exception says why it stands.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(import.meta.url), "..", "..");
const DIRS = ["app", "components", "lib"];

/** file → why it may. A line-level exception names the text it allows. */
const ALLOWED: Record<string, { why: string; only?: RegExp[] }> = {
  // Pushes stay with the first child in this version (plan, owner's defaults); cron's me() has no `shown`.
  "lib/push/cron.ts": { why: "pushes stay with the first child" },
  // The one-child bare call: byte-for-byte what a one-child home always asked.
  "lib/server/child.ts": { why: "the one-child call", only: [/supabase\.rpc\("home_summary"\)/] },
  // The helper's one-child branch (PR 2): with two or more children it asks "Which child?" before here.
  "lib/assistant/tools.ts": { why: "the helper's one-child branch", only: [/if \(!q\) return ctx\.subjects\[0\] \?\? null;/, /\?\? ctx\.subjects\[0\];/] },
  // The rule's own home: child() is defined here and documents rpc("me").
  "lib/names.ts": { why: "defines child()" },
  // Tests build their own one-child contexts.
  "lib/assistant/toddler-helper.test.ts": { why: "a one-child test" },
  "lib/assistant/two-children.test.ts": { why: "checks the one-child shape" },
  "lib/names.test.ts": { why: "the helpers' own test" },
  "lib/no-first-child.test.ts": { why: "this scan" },
};

function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

const FIRST = /subjects\??\.?\[0\]/;
const BARE = /rpc\("home_summary"\)/;
const WORDS = /(?<![\w.])(child|childName|childPronouns)\(/;
const ASKS_ME = /rpc\("me"\)/;

test("no screen takes the first child by position", () => {
  const bad: string[] = [];
  for (const dir of DIRS) {
    for (const path of files(join(ROOT, dir))) {
      const rel = relative(ROOT, path).split("\\").join("/");
      const allow = ALLOWED[rel];
      if (allow && !allow.only) continue;
      const src = readFileSync(path, "utf8");
      const asksMe = ASKS_ME.test(src.replace(/^\s*(\*|\/\/).*$/gm, ""));
      src.split("\n").forEach((line, i) => {
        const code = line.replace(/\/\/.*$/, "");
        if (/^\s*\*/.test(code)) return;
        const hit = FIRST.test(code) || BARE.test(code) || (asksMe && WORDS.test(code));
        if (!hit) return;
        if (allow?.only?.some((r) => r.test(code))) return;
        bad.push(`${rel}:${i + 1}: ${line.trim()}`);
      });
    }
  }
  assert.deepEqual(bad, [], `Use child(me)/childFor() and homeSummary() (lib/server/child.ts) instead:\n${bad.join("\n")}`);
});

test("the allow-list names only files that exist", () => {
  for (const rel of Object.keys(ALLOWED)) assert.ok(statSync(join(ROOT, rel)).isFile(), rel);
});
