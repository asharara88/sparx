import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { logWord, onlyLogWords } from "./log-words.ts";
import { LOG_LINE, isLogLine, ruleTier } from "./model-route.ts";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "log-line-worries.json");

test("every worry or question found in the review of PR 226 is not a log line", () => {
  const { lines } = JSON.parse(readFileSync(FIXTURE, "utf8")) as { lines: [string, string][] };
  assert.ok(lines.length > 600);
  const light = lines.filter(([q, lang]) => ruleTier({ kind: "question", question: q, lang, turns: 0, skills: [], names: ["Lana"] }).reason === LOG_LINE);
  assert.deepEqual(light, []);
});

test("the allowlist: plain logs in each language are log lines", () => {
  for (const q of [
    "baby drink 120ml milk", "change pampers wet", "she wake up", "tummy time 10 min", "left side 10 min, right side 5 min",
    "woke up at 7am", "changed wet diaper at 3pm", "she ate banana for lunch", "bath at 6pm", "two wet diapers and a dirty one",
    "tulog na si baby", "dede 120ml", "pinalitan ng lampin", "شربت ١٢٠ مل حليب", "نامت الساعة ٢", "غيرت الحفاض",
    "мокрый подгузник", "уснула в 14:00", "выпила 120 мл смеси", "amelala", "amekunywa maziwa", "ህፃኑ ተኝቷል", "ወተት ጠጣ",
  ]) assert.equal(isLogLine(q), true, q);
  // The child's name counts, with or without 's.
  assert.equal(isLogLine("Lana drank 120ml"), false, "a name unknown to the router is an unknown word");
  assert.equal(isLogLine("Lana drank 120ml", 0, ["Lana"]), true);
  assert.equal(isLogLine("Lana's bottle 120ml", 0, ["Lana"]), true);
});

test("the allowlist: a word outside it, a face, a zero or a tag sends the line on", () => {
  for (const q of [
    "only drank 30ml", "fed 120ml 😟", "ate 0 at lunch", "gave up after 20ml", "time she last fed", "she slept at 2pm right",
    "she fed already or", "fed 20ml in 5 hours", "temp 100.4 after feed", "gave tylenol 2.5ml at 3pm", "hot to touch after nap",
    "مافي بول من الصبح", "ماشرب حليب", "спит целый день", "Плохо поел", "konti lang dumede", "amekunywa maziwa kidogo tu", "ትንሽ ወተት ብቻ ጠጣ",
  ]) assert.equal(onlyLogWords(q.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)), ["Lana"]) && isLogLine(q, 0, ["Lana"]), false, q);
  // Arabic: prefixes and suffixes come off, a negation glued on does not.
  assert.equal(logWord("والحفاض"), true);
  assert.equal(logWord("ماشرب"), false);
  // Russian and Amharic stems: a negative Amharic verb starts with አል and never matches.
  assert.equal(logWord("бутылочки"), true);
  assert.equal(logWord("አልጠጣም"), false);
});
