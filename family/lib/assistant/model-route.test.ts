import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_MODEL, LOG_LINE, asciiDigits, holdsTerm, logSign, inEnglish, isLogLine, laneFor, redFlag, routeConfig, routeModel, ruleTier, validModelId, type RouteInput, type RouteKind } from "./model-route.ts";
import { QUESTION } from "./question-start.ts";

const KINDS: RouteKind[] = ["question", "brief", "digest", "story", "week", "plan", "milk_photo", "meal_plan"];
const ON = routeConfig({ ASSISTANT_ROUTING: "1", ASSISTANT_MODEL: "base", ASSISTANT_MODEL_LIGHT: "light-m", ASSISTANT_MODEL_STANDARD: "standard-m", ASSISTANT_MODEL_TOP: "top-m" });
const ask = (question: string, more: Partial<RouteInput> = {}) => routeModel({ kind: "question", question, turns: 0, lang: "en", skills: [], ...more }, ON);

// --- Routing off is today ----------------------------------------------------------------

/** Every input the rules look at, crossed: kinds, skills, questions, earlier turns, languages. */
function everyInput(): RouteInput[] {
  const skills: string[][] = [[], ["sleep"], ["illness"], ["crying"], ["sleep", "feeding"], ["illness", "sleep"]];
  const questions = ["", "When did she last feed?", "She has a fever of 39", "How do I get her to nap longer?", "متى آخر رضعة؟", "Когда она ела?", "x".repeat(400)];
  const out: RouteInput[] = [];
  for (const kind of KINDS) for (const s of skills) for (const question of questions) for (const turns of [0, 1, 6]) for (const lang of ["en", "ar", "ru", null, undefined]) out.push({ kind, skills: s, question, turns, lang });
  return out;
}

test("with ASSISTANT_ROUTING unset, every request gets the model main sends today", () => {
  // Main reads one line: process.env.ASSISTANT_MODEL ?? "claude-opus-5-5".
  const today = (env: Record<string, string | undefined>) => env.ASSISTANT_MODEL ?? "claude-opus-5-5";
  const envs: Record<string, string | undefined>[] = [
    {},
    { ASSISTANT_MODEL: "claude-sonnet-5-5" },
    // Tier settings alone change nothing: they wait for the switch.
    { ASSISTANT_MODEL_LIGHT: "claude-haiku-5-5", ASSISTANT_MODEL_STANDARD: "claude-sonnet-5-5", ASSISTANT_MODEL_TOP: "claude-fable-5-2" },
    { ASSISTANT_MODEL: "claude-sonnet-5-5", ASSISTANT_MODEL_LIGHT: "claude-haiku-5-5", ASSISTANT_MODEL_TOP: "claude-fable-5-2" },
    // Only "1" is on.
    { ASSISTANT_ROUTING: "0", ASSISTANT_MODEL_LIGHT: "claude-haiku-5-5" },
    { ASSISTANT_ROUTING: "", ASSISTANT_MODEL_LIGHT: "claude-haiku-5-5" },
    { ASSISTANT_ROUTING: "true", ASSISTANT_MODEL_LIGHT: "claude-haiku-5-5" },
    { ASSISTANT_ROUTING: "on", ASSISTANT_MODEL_STANDARD: "claude-haiku-5-5" },
  ];
  const inputs = everyInput();
  assert.ok(inputs.length > 4000);
  for (const env of envs) {
    const cfg = routeConfig(env);
    assert.equal(cfg.routing, false);
    for (const input of inputs) {
      const r = routeModel(input, cfg);
      assert.equal(r.model, today(env), `${JSON.stringify(env)} ${JSON.stringify(input).slice(0, 120)}`);
      assert.equal(r.tier, "top");
      assert.equal(r.reason, "routing is off");
    }
  }
  assert.equal(DEFAULT_MODEL, "claude-opus-5-5");
});

test("with routing on and no tier set, every request still gets ASSISTANT_MODEL", () => {
  for (const env of [{ ASSISTANT_ROUTING: "1" }, { ASSISTANT_ROUTING: "1", ASSISTANT_MODEL: "claude-sonnet-5-5" }] as Record<string, string>[]) {
    const cfg = routeConfig(env);
    assert.equal(cfg.routing, true);
    for (const input of everyInput()) assert.equal(routeModel(input, cfg).model, env.ASSISTANT_MODEL ?? "claude-opus-5-5");
  }
});

// --- Every call site asks the function -----------------------------------------------------

const ROOT = join(import.meta.dirname, "..", "..");
function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) sources(p, out);
    else if (/\.(ts|tsx|mjs|cjs)$/.test(name) && !/\.test\.ts$/.test(name)) out.push(p);
  }
  return out;
}
const FILES = ["app", "lib", "components", "scripts"].flatMap((d) => sources(join(ROOT, d)));
const rel = (p: string) => p.slice(ROOT.length + 1);
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

test("the model calls in the app are the seven known ones", () => {
  // A new call to the model must be added here, and must take its model from pickModel.
  const calls = FILES.filter((f) => /\.messages\.(create|stream|parse)\(/.test(readFileSync(f, "utf8"))).map(rel).sort();
  assert.deepEqual(calls, ["lib/assistant/remember-run.ts", "lib/assistant/run.ts", "lib/food/ask-run.ts", "lib/milk/scan.ts", "lib/plan/draft.ts", "lib/vaccines/card-read.ts"]);
  const count = (p: string) => (read(p).match(/\.messages\.(create|stream|parse)\(/g) ?? []).length;
  assert.equal(count("lib/assistant/run.ts"), 2, "the question loop and the brief composer");
  assert.equal(count("lib/milk/scan.ts"), 1);
  assert.equal(count("lib/plan/draft.ts"), 1);
  assert.equal(count("lib/assistant/remember-run.ts"), 1);
  assert.equal(count("lib/vaccines/card-read.ts"), 1);
  assert.equal(count("lib/food/ask-run.ts"), 1, "Change the week: one request a tap");
});

test("a vaccine card page: top, or VACCINE_CARD_MODEL whatever the switch says", () => {
  assert.deepEqual(routeModel({ kind: "vaccine_card" }, ON), { tier: "top", model: "top-m", reason: "a vaccine card page" });
  assert.deepEqual(routeModel({ kind: "vaccine_card" }, routeConfig({})), { tier: "top", model: "claude-opus-5-5", reason: "routing is off" });
  assert.equal(routeModel({ kind: "vaccine_card" }, routeConfig({ ASSISTANT_MODEL: "claude-sonnet-5-5" })).model, "claude-sonnet-5-5", "the app's main model");
  for (const env of [{ VACCINE_CARD_MODEL: "claude-haiku-5-5" }, { VACCINE_CARD_MODEL: " claude-haiku-5-5 ", ASSISTANT_ROUTING: "1", ASSISTANT_MODEL_TOP: "top-m" }]) {
    assert.equal(routeModel({ kind: "vaccine_card" }, routeConfig(env)).model, "claude-haiku-5-5");
  }
  assert.equal(routeModel({ kind: "vaccine_card" }, routeConfig({ VACCINE_CARD_MODEL: "" })).model, "claude-opus-5-5", "blank is unset");
  // It reaches nothing else.
  assert.equal(routeModel({ kind: "milk_photo" }, routeConfig({ VACCINE_CARD_MODEL: "claude-haiku-5-5" })).model, "claude-opus-5-5");
  assert.equal(routeModel({ kind: "vaccine_card" }, routeConfig({ VACCINE_CARD_MODEL: "claude-haiku-5-5" }), "claude-test-1").model, "claude-test-1", "the eval's model under test still wins");
});

test("each of them takes its model from the routing function", () => {
  for (const p of ["lib/assistant/run.ts", "lib/milk/scan.ts", "lib/plan/draft.ts", "lib/vaccines/card-read.ts", "lib/food/ask-run.ts"]) {
    const src = read(p);
    const models = [...src.matchAll(/^\s*model: ([^,\n]+),$/gm)].map((m) => m[1]);
    const calls = (src.match(/\.messages\.(create|stream|parse)\(/g) ?? []).length;
    assert.equal(models.length, calls, `${p}: one model line per call`);
    for (const m of models) assert.equal(m, "route.model", `${p} sends ${m}`);
    // And `route` is what pickModel returned, for the right kind.
    assert.match(src, /route = pickModel\(/);
  }
  assert.match(read("lib/milk/scan.ts"), /pickModel\(\{ kind: "milk_photo" \}\)/);
  assert.match(read("lib/plan/draft.ts"), /pickModel\(\{ kind: "plan" \}\)/);
  assert.match(read("lib/food/ask-run.ts"), /pickModel\(\{ kind: "meal_plan" \}\)/);
  const run = read("lib/assistant/run.ts");
  assert.match(run, /pickModel\(\{ kind: "question", skills: ctx\.selection\.routed\.map/);
  assert.match(run, /pickModel\(\{ kind \}\)/);
  // pickModel is routeModel over the server's settings, nothing else.
  assert.match(run, /routeModel\(input, routeConfig\(process\.env\), override\)/);
});

test("the three notes and the story name their kind", () => {
  const brief = read("lib/assistant/brief.ts");
  const kinds = [...brief.matchAll(/await compose\(\s*([^,\n]+),/g)].map((m) => m[1]);
  assert.deepEqual(kinds, ['"week"', 'kind === "evening" ? "digest" : "brief"', '"story"']);
});

test("nothing outside model-route.ts reads the model settings, and the old constant is gone", () => {
  for (const f of FILES) {
    const p = rel(f);
    const src = readFileSync(f, "utf8");
    if (p !== "lib/assistant/model-route.ts") assert.doesNotMatch(src, /env\.ASSISTANT_(MODEL|ROUTING)/, `${p} reads a model setting itself`);
    assert.doesNotMatch(src, /\bMODEL\b/, `${p} uses the old MODEL constant`);
  }
});

test("the memory suggester keeps its own small model, as on main", () => {
  const src = read("lib/assistant/remember-run.ts");
  assert.match(src, /export const REMEMBER_MODEL = process\.env\.ASSISTANT_REMEMBER_MODEL \?\? "claude-haiku-5-5";/);
  assert.match(src, /^\s*model: REMEMBER_MODEL,$/m);
});

test("the audit row records the model that answered", () => {
  const run = read("lib/assistant/run.ts");
  assert.match(run, /if \(m\.model\) u\.model = m\.model;/);
  for (const p of ["lib/milk/scan.ts", "lib/plan/draft.ts", "lib/vaccines/card-read.ts", "lib/food/ask-run.ts"]) assert.match(read(p), /\.\.\.routeUsage\(route\), model: res\.model \|\| route\.model,/);
  assert.match(read("lib/assistant/brief.ts"), /p_model: usage\.model/);
});

// --- The rules, in order ---------------------------------------------------------------------

test("illness, crying or a red-flag term: top, before anything else", () => {
  assert.deepEqual(ask("When did she last feed?", { skills: ["illness"] }), { tier: "top", model: "top-m", reason: "the illness skill matched" });
  assert.equal(ask("How do I settle her?", { skills: ["crying"] }).tier, "top");
  assert.equal(ask("How do I settle her?", { skills: ["sleep", "crying"] }).reason, "the crying skill matched");
  const flag = ask("Is she sick today?");
  assert.equal(flag.tier, "top");
  assert.match(flag.reason, /^red-flag term: sick$/);
  // Even a kind that would go lower, were it ever to carry such a question.
  assert.equal(routeModel({ kind: "brief", question: "she has a fever" }, ON).tier, "top");
  assert.equal(routeModel({ kind: "milk_photo", skills: ["illness"] }, ON).tier, "top");
});

test("a milk photo is light; the notes, the story and the plan are standard", () => {
  assert.deepEqual(routeModel({ kind: "milk_photo" }, ON), { tier: "light", model: "light-m", reason: "a milk photo" });
  for (const kind of ["brief", "digest", "story", "week", "plan", "meal_plan"] as RouteKind[]) {
    const r = routeModel({ kind }, ON);
    assert.equal(r.tier, "standard", kind);
    assert.equal(r.model, "standard-m");
  }
  assert.equal(routeModel({ kind: "week" }, ON).reason, "a week note");
  assert.equal(routeModel({ kind: "meal_plan" }, ON).reason, "a meal plan change");
});

test("a short single question about today's log, in English, first in the chat: light", () => {
  for (const q of ["When did she last feed?", "How many feeds today?", "Is she asleep?", "Who is home today?", "How long has she been awake"]) {
    assert.deepEqual(ask(q), { tier: "light", model: "light-m", reason: "a short question about today's log" }, q);
  }
  assert.equal(ask("When did she last feed?", { lang: null }).tier, "light", "no language set reads as English");
  assert.equal(ask("When did she last feed?", { turns: 1 }).tier, "top", "an earlier turn");
  assert.equal(ask("When did she last feed? And how many naps today?").tier, "top", "two questions");
  assert.equal(ask(`When did she last feed, ${"and tell me more ".repeat(10)}?`).tier, "top", "long");
  assert.equal(ask("What is the weather tomorrow in Dubai").tier, "top", "not about the log");
  assert.equal(ask("").tier, "top", "nothing asked");
});

test("a how-to question with exactly one matched skill, in English: standard", () => {
  assert.deepEqual(ask("How do I get her to nap longer?", { skills: ["sleep"] }), { tier: "standard", model: "standard-m", reason: "a how-to question, one skill: sleep" });
  assert.equal(ask("Any tips for starting solids?", { skills: ["solids"] }).tier, "standard");
  assert.equal(ask("How do I get her to nap longer?", { skills: ["sleep", "habits"] }).tier, "top", "two skills");
  assert.equal(ask("How do I get her to nap longer?").tier, "top", "no skill");
  assert.equal(ask("Is this the 4 month regression?", { skills: ["regressions"] }).tier, "top", "one skill, but not a how-to");
  assert.equal(ask("When did she last feed?", { skills: ["feeding"] }).tier, "top", "a log question with a skill matched is neither");
});

test("every question not in English: top", () => {
  assert.deepEqual(ask("متى آخر رضعة؟", { lang: "ar" }), { tier: "top", model: "top-m", reason: "not in English" });
  assert.equal(ask("Когда она последний раз ела?", { lang: "ru" }).tier, "top");
  assert.equal(ask("When did she last feed?", { lang: "ar" }).tier, "top", "English words, Arabic member");
  assert.equal(ask("متى آخر رضعة؟", { lang: "en" }).tier, "top", "Arabic words, English member");
  assert.equal(ask("How do I get her to nap longer?", { skills: ["sleep"], lang: "ru" }).tier, "top");
  assert.equal(inEnglish("Café at 3?", "en"), true);
  assert.equal(inEnglish("спит", null), false);
});

test("red-flag terms: word starts, temperatures, three languages", () => {
  for (const q of ["She vomited twice", "there are rashes on her arm", "She feels hot, 38.4", "temp is 39", "she FELL off the bed", "عندها حرارة", "у неё температура", "Only two wet nappies since morning", "can she have medicine"]) {
    assert.ok(redFlag(q), q);
  }
  for (const q of ["When did she last feed?", "She woke at 7:38", "Log a 40 ml bottle", "She is 39 weeks old", "she slept 38 minutes", "Is she still asleep?", "A gift for her", "Refill the nappies"]) {
    assert.equal(redFlag(q), null, q);
  }
  assert.equal(holdsTerm("she is unwell", "ill"), false, "not inside a word");
  assert.equal(holdsTerm("she is ill", "ill"), true);
});

test("the eval's model under test replaces the model and keeps the rule's verdict", () => {
  const r = routeModel({ kind: "milk_photo" }, ON, "claude-haiku-5-5");
  assert.deepEqual(r, { tier: "light", model: "claude-haiku-5-5", reason: "model under test; a milk photo" });
  const off = routeModel({ kind: "milk_photo" }, routeConfig({}), "claude-haiku-5-5");
  assert.deepEqual(off, { tier: "top", model: "claude-haiku-5-5", reason: "model under test; routing is off" });
  assert.equal(routeModel({ kind: "plan" }, routeConfig({}), null).model, "claude-opus-5-5");
  for (const id of ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-opus-5-5"]) assert.ok(validModelId(id), id);
  for (const id of ["", "gpt-5", "claude", "claude-", "claude-x y", "Claude-Opus", 5, null, undefined, "claude-" + "a".repeat(80)]) assert.equal(validModelId(id), false, String(id));
});

test("ruleTier says what the rules would pick while routing is off", () => {
  assert.equal(ruleTier({ kind: "milk_photo" }).tier, "light");
  assert.equal(routeModel({ kind: "milk_photo" }, routeConfig({})).tier, "top");
});

// --- Log lines: light in any language, and their own daily lane -------------------------------

const LOG_LINES: [string, string][] = [
  ["baby drink 120ml milk", "en"], ["change pampers wet", "en"], ["sleep 2pm", "en"], ["she wake up", "en"],
  ["tulog na si baby", "en"], ["dede 120ml", "en"], ["ህፃኑ ተኝቷል", "en"], ["amelala", "en"],
  ["شربت ١٢٠ مل حليب", "ar"], ["мокрый подгузник", "ru"], ["She fell asleep 20 minutes ago", "en"], ["wet diaper", "en"],
  ["ህፃኑ ተኝቷል።", "en"], ["Log a 120 ml bottle of pumped milk now", "en"], ["She had a 4.5 oz bottle", "en"],
];

test("a log line, in any language and script and whatever the member's language: light", () => {
  for (const [q, lang] of LOG_LINES) {
    for (const l of [lang, "en", "ar", "ru", null]) assert.deepEqual(ask(q, { lang: l }), { tier: "light", model: "light-m", reason: LOG_LINE }, `${q} (${l})`);
    assert.equal(isLogLine(q), true, q);
  }
  // Any skill may have matched, but illness and crying.
  assert.equal(ask("baby drink 120ml milk", { skills: ["feeding"] }).tier, "light");
  assert.equal(ask("sleep 2pm", { skills: ["sleep", "habits"] }).tier, "light");
  assert.deepEqual(ask("baby drink 120ml milk", { skills: ["illness"] }), { tier: "top", model: "top-m", reason: "the illness skill matched" }, "illness still top");
  assert.equal(ask("she wake up", { skills: ["crying"] }).tier, "top", "crying still top");
});

test("not a log line: a question mark of any script, two sentences, a later turn, a question word, too long", () => {
  const notLog: [string, Partial<RouteInput>, string][] = [
    ["متى آخر رضعة؟", { lang: "ar" }, "an Arabic question mark"],
    ["她睡了吗？", {}, "a full-width question mark"],
    ["baby drink 120ml milk?", {}, "a question mark"],
    ["ህፃኑ ተኝቷል። ወተት ጠጣች።", {}, "two Amharic sentences"],
    ["She drank 120 ml. Then she slept.", {}, "two sentences"],
    ["baby drink 120ml milk", { turns: 1 }, "a second turn"],
    ["Is she asleep", {}, "a question word first"],
    ["When did she last feed", {}, "a question word first"],
    ["how much did she drink today", {}, "a question word first, any case"],
    [`she drank ${"and then some more milk ".repeat(6)}`, {}, "longer than SHORT_CHARS"],
    ["   ", {}, "nothing said"],
  ];
  for (const [q, more, why] of notLog) {
    const r = ask(q, more);
    assert.notEqual(r.reason, LOG_LINE, `${why}: ${q}`);
    assert.equal(isLogLine(q, more.turns ?? 0), false, `${why}: ${q}`);
  }
  // What they get instead is what they got before: an Arabic question top, a log question light by rule 5.
  assert.equal(ask("متى آخر رضعة؟", { lang: "ar" }).reason, "not in English");
  assert.equal(ask("When did she last feed").reason, "a short question about today's log");
  assert.equal(ask("baby drink 120ml milk", { turns: 1 }).tier, "top");
  // The question words are quick-log's own.
  assert.ok(QUESTION.test("Should I log it"));
});

test("a log line is never a brief, a note or a photo", () => {
  for (const kind of ["brief", "digest", "story", "week", "plan", "meal_plan"] as RouteKind[]) assert.equal(routeModel({ kind, question: "sleep 2pm", turns: 0 }, ON).tier, "standard", kind);
  assert.equal(routeModel({ kind: "vaccine_card", question: "sleep 2pm", turns: 0 }, ON).tier, "top");
});

test("routing off: a log line is top with the base model, and books in the usual lane", () => {
  for (const env of [{}, { ASSISTANT_MODEL: "claude-sonnet-5-5", ASSISTANT_MODEL_LIGHT: "claude-haiku-5-5" }, { ASSISTANT_ROUTING: "0", ASSISTANT_MODEL_LIGHT: "claude-haiku-5-5" }] as Record<string, string>[]) {
    const r = routeModel({ kind: "question", question: "baby drink 120ml milk", turns: 0, skills: [], lang: "en" }, routeConfig(env));
    assert.deepEqual(r, { tier: "top", model: env.ASSISTANT_MODEL ?? "claude-opus-5-5", reason: "routing is off" });
    assert.equal(laneFor(r), null);
  }
  assert.equal(ruleTier({ kind: "question", question: "baby drink 120ml milk", turns: 0 }).reason, LOG_LINE, "the rule still says what it would pick");
});

test("the lane: log only for a log line the rules sent light, with routing on and no model under test", () => {
  assert.equal(laneFor(ask("baby drink 120ml milk")), "log");
  assert.equal(laneFor(ask("When did she last feed?")), null, "a light question is the usual lane");
  assert.equal(laneFor(ask("she has a fever")), null);
  assert.equal(laneFor(routeModel({ kind: "milk_photo" }, ON)), null, "a milk photo is light, in the usual lane");
  assert.equal(laneFor(routeModel({ kind: "question", question: "baby drink 120ml milk", turns: 0 }, ON, "claude-haiku-5-5")), null, "the eval's model under test books as before");
  assert.equal(laneFor(routeModel({ kind: "question", question: "baby drink 120ml milk", turns: 0 }, routeConfig({}))), null);
});

test("red flags: falling asleep is not a fall, a wet diaper is not a worry unless few or none", () => {
  for (const q of ["She fell asleep 20 minutes ago", "falling asleep now", "she falls asleep at 7", "fell back asleep at 3", "fell fast asleep at 8", "she fell into a nap", "she fell into a deep sleep", "fall asleep", "wet diaper", "change pampers wet", "wet nappy at 10", "two wet diapers and a dirty one"]) {
    assert.equal(redFlag(q), null, q);
  }
  const flags: [string, string][] = [
    ["she fell off the bed and fell asleep", "fell"],
    ["she FELL off the bed", "fell"],
    ["she had a fall", "fall"],
    ["fell down the stairs", "fell"],
    ["no wet diaper since morning", "wet diaper"],
    ["only one wet diaper today", "wet diaper"],
    ["few wet nappies today", "wet napp"],
    ["fewer wet nappies than usual", "wet napp"],
    ["dry diaper all morning", "dry diaper"],
    ["Only two wet nappies since morning", "wet napp"],
    ["She has been crying for two hours", "crying for"],
    // Only sleep words may sit between "fell" and "asleep": "over", "down", "off" are a fall.
    ["she fell over asleep", "fell"],
    ["baby fell down asleep", "fell"],
    ["he fell off asleep", "fell"],
    // A "not" or a small count before the wet diaper is a worry too.
    ["she hasn't had a wet diaper all day", "wet diaper"],
    ["she hasn’t had a wet diaper", "wet diaper"],
    ["just one wet diaper since 7am", "wet diaper"],
    ["1 wet nappy today", "wet napp"],
    ["not a single wet diaper", "wet diaper"],
  ];
  for (const [q, term] of flags) assert.equal(redFlag(q), term, q);
  assert.equal(ask("she fell off the bed and fell asleep").tier, "top");
});

test("red flags in Tagalog, Swahili and Amharic (unchecked by a native speaker)", () => {
  for (const q of ["may lagnat si baby", "sinuka niya ang gatas", "nagsuka siya", "hirap huminga", "nahulog sa kama", "may dugo", "may pantal", "ana homa", "anatapika", "ameanguka", "kuna damu", "ana upele", "degedege", "ትኩሳት አለባት", "አስታወከች", "መተንፈስ አቃታት", "ወደቀች", "ደም አለ", "ሽፍታ", "መንቀጥቀጥ"]) {
    assert.ok(redFlag(q), q);
    assert.equal(ask(q).tier, "top", q);
  }
  // Word starts hold for Ethiopic: a term inside a longer word does not count.
  assert.equal(holdsTerm("ህፃኑ ተኝቷል", "ደም"), false);
  assert.equal(holdsTerm("አደም", "ደም"), false, "not inside a word");
  assert.equal(holdsTerm("ደም", "ደም"), true);
  for (const q of ["tulog na si baby", "amelala", "ህፃኑ ተኝቷል", "dede 120ml"]) assert.equal(redFlag(q), null, q);
  // Swahili verbs carry person and tense in front; Tagalog vomiting has its infixed forms.
  for (const q of ["alitapika mara tatu", "wametapika", "kuanguka", "sinusuka niya ang gatas", "sumuka siya", "nauntog ang ulo niya", "ልጅቷ ተፋች"]) assert.equal(ask(q).tier, "top", q);
  // Everyday words that only start like a red flag: a measurement, trousers.
  for (const q of ["sukat 75cm", "Sukat ng ulo 45cm", "pinalitan ng pantalon"]) {
    assert.equal(redFlag(q), null, q);
    assert.equal(ask(q).reason, LOG_LINE, q);
  }
});

test("a log line needs a sign that it is a log: a worry with no question mark is not one", () => {
  // Reviewed on 10 December: each of these was top before the log-line rule and must stay top.
  const worries: [string, string][] = [
    ["حرارتها ٣٩", "ar"], ["طفلي حرارته عالية", "ar"], ["она горячая", "ru"], ["ребенок не ест весь день", "ru"],
    ["ልጅቷ ተፋች", "en"], ["alitapika mara tatu", "en"], ["sinusuka niya ang gatas", "en"], ["nauntog ang ulo niya", "en"],
    ["bebe tiene fiebre", "en"], ["बच्चे को बुखार है", "en"], ["bayi demam tinggi", "en"], ["bébé a de la fièvre", "fr"],
    ["her lips look purple", "en"], ["she is not peeing", "en"], ["she pooped black", "en"], ["her poop is white", "en"],
    ["her eyes are yellow", "en"], ["she has spots all over", "en"], ["she is crying nonstop", "en"],
    ["she drank only 30ml all day", "en"], ["she slept all day and barely ate", "en"],
    ["she has been very quiet today and not interested in her bottle", "en"],
    ["she hasn't had a wet diaper all day", "en"], ["just one wet diaper since 7am", "en"], ["she fell over asleep", "en"],
  ];
  for (const [q, lang] of worries) {
    for (const l of [lang, "en", null]) assert.equal(ask(q, { lang: l }).tier, "top", `${q} (${l})`);
    assert.notEqual(ruleTier({ kind: "question", question: q, turns: 0, lang }).reason, LOG_LINE, q);
  }
  // Digits of any script read as digits: Arabic-Indic 39 is a temperature.
  assert.equal(asciiDigits("٣٩ ١٢٠ ۳۸"), "39 120 38");
  assert.equal(redFlag("حرارتها ٣٩"), "39");
  // No log sign: not a log line, so the old rules decide (not in English: top).
  for (const q of ["she is fine", "baby happy", "ህፃኑ ደህና ነው", "она весёлая"]) assert.equal(logSign(q), false, q);
  assert.equal(ask("она весёлая", { lang: "ru" }).reason, "not in English");
  // A "not" in any of the carers' languages: not a log line.
  for (const q of ["she didn't drink her milk", "no poo today", "hindi natulog", "ayaw dumede", "не спит", "ما نامت", "hajalala"]) {
    assert.equal(isLogLine(q), false, q);
    assert.notEqual(ask(q).reason, LOG_LINE, q);
  }
  assert.equal(ask("no poo today").reason, "a short question about today's log", "the old rule 5, as before, in the usual lane");
  // Log signs: an amount with its unit, a clock time, a log word in each language.
  for (const q of ["120ml", "4.5 oz", "١٢٠ مل", "at 14:30", "2pm", "bottle", "tulog na", "amelala", "analala", "kulala", "maziwa", "شربت", "мокрый", "ተኝቷል"]) assert.equal(logSign(q), true, q);
});

test("the question loop books its call once the route is known, with the lane, before the model is called", () => {
  const run = read("lib/assistant/run.ts");
  const routed = run.indexOf("route = pickModel({ kind: \"question\", skills:");
  const booked = run.indexOf("const allowed = await checkAllowance(supabase, me, laneFor(route));");
  const refused = run.indexOf("if (!allowed.ok) return allowed;");
  const called = run.indexOf(".messages.stream(");
  assert.ok(routed > 0 && booked > routed && refused > booked && called > refused, "pick the route, book in its lane, stop if refused, then call the model");
  assert.equal((run.match(/checkAllowance\(/g) ?? []).length, 1, "one booking a question");
  // Every other caller books in the usual lane, as before.
  for (const p of ["lib/plan/draft.ts", "lib/food/ask-run.ts", "lib/milk/scan.ts", "lib/assistant/remember-run.ts", "lib/assistant/brief.ts", "lib/vaccines/card-read.ts"]) {
    for (const m of read(p).matchAll(/checkAllowance\(([^)]*)\)/g)) assert.equal(m[1], "supabase, me", `${p} passes no lane`);
  }
});

test("review 226: questions in the log languages, curly apostrophes and late wet-diaper qualifiers are not log lines", () => {
  for (const [q, lang] of [
    ["Когда она уснула", "ru"], ["сколько она выпила молока", "ru"], ["спит ли она", "ru"],
    ["متى نامت", "ar"], ["كم شربت حليب", "ar"], ["هل نامت", "ar"],
    ["natulog na ba siya", "en"], ["kailan siya natulog", "en"], ["ilang ml dumede", "en"],
    ["amelala lini", "en"], ["መቼ ተኛች", "am"],
    ["she isn’t drinking milk", "en"], ["she hasn’t peed", "en"], ["she didn’t drink her bottle", "en"],
    ["wet diapers only twice since morning", "en"], ["only a total of two wet diapers since morning", "en"],
    ["wet nappy once today", "en"],
  ] as const) {
    const r = ruleTier({ kind: "question", question: q, lang, turns: 0, skills: [] });
    assert.notEqual(r.reason, LOG_LINE, q);
    assert.equal(r.tier, "top", q);
  }
  // Still log lines: the eval's logs and a plain diaper count.
  for (const q of ["tulog na si baby", "dede 120ml", "شربت ١٢٠ مل حليب", "мокрый подгузник", "amelala", "ህፃኑ ተኝቷል", "two wet diapers and a dirty one", "baby drink 120ml milk"]) {
    assert.equal(isLogLine(q), true, q);
  }
});
