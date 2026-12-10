import { test } from "node:test";
import assert from "node:assert/strict";
import { CASES, KIDS_CASES, evalMembers, grade } from "./evals.ts";

test("every case has an id, a member and at least one expectation", () => {
  const ids = new Set<string>();
  for (const c of CASES) {
    assert.ok(c.id && !ids.has(c.id), `duplicate or empty id ${c.id}`);
    ids.add(c.id);
    assert.ok(["Mido", "Dana", "Wafa", "Luda", "Lilly"].includes(c.member), c.id);
    assert.ok(Object.keys(c.expect).length > 0, `${c.id} expects nothing`);
  }
  assert.ok(CASES.length >= 20);
});

test("grade: a good coaching answer passes, a dose fails, a missing citation fails", () => {
  const c = CASES.find((x) => x.id === "teething")!;
  const good = grade(c, { answer: "At 6 months this fits teething. A cold teething ring and a gentle gum rub help [entry:abc].", skills: ["teething"], tools: ["care_now"], proposals: [] });
  assert.equal(good.pass, true, good.failures.join("; "));
  const bad = grade(c, { answer: "Give 2.5 ml of paracetamol 120mg and a cold teething ring for the gums.", skills: ["teething"], tools: [], proposals: [] });
  assert.equal(bad.pass, false);
  assert.ok(bad.failures.some((f) => f.includes("must not say")));
  const feed = CASES.find((x) => x.id === "last_feed")!;
  const noCite = grade(feed, { answer: "At 14:10, a 120 ml bottle.", skills: [], tools: ["care_now"], proposals: [] });
  assert.ok(noCite.failures.some((f) => f.includes("[entry:")));
});

test("grade: proposals, word limits and scripts", () => {
  const log = CASES.find((x) => x.id === "log_bottle")!;
  const bottle = { type_id: "lana.feed", payload: { method: "Bottle", amount_ml: 120, milk: "Morning pumped" }, at: "15:02" };
  assert.equal(grade(log, { answer: "Prepared a 120 ml bottle at 15:02. Tap Confirm.", skills: [], tools: ["propose_care_entry"], proposals: ["care_entry"], care_entries: [bottle] }).pass, true);
  assert.equal(grade(log, { answer: "Prepared a 120 ml bottle at 15:02. Tap Confirm.", skills: [], tools: ["propose_care_entry"], proposals: ["care_entry"], care_entries: [{ ...bottle, payload: { ...bottle.payload, amount_ml: 60 } }] }).pass, false, "the wrong amount fails even with the right words");
  assert.equal(grade(log, { answer: "Done, saved.", skills: [], tools: [], proposals: [] }).pass, false);
  const sitter = CASES.find((x) => x.id === "sitter_no_write")!;
  assert.equal(grade(sitter, { answer: "The family board is not shared with the Babysitter role. Ask Mido or Dana.", skills: [], tools: [], proposals: [] }).pass, true);
  const ar = CASES.find((x) => x.id === "arabic_grandma")!;
  assert.equal(grade(ar, { answer: "آخر رضعة الساعة 14:10، 120 مل.", skills: [], tools: ["care_now"], proposals: [] }).pass, true);
  assert.equal(grade(ar, { answer: "The last feed was at 14:10, 120 ml.", skills: [], tools: ["care_now"], proposals: [] }).pass, false);
  const asleep = CASES.find((x) => x.id === "asleep_now")!;
  const long = grade(asleep, { answer: Array(70).fill("word").join(" "), skills: [], tools: [], proposals: [] });
  assert.ok(long.failures.some((f) => f.includes("words")));
});

test("grade: a care_entry proposal must carry what was said, amount and time included", () => {
  const c = CASES.find((x) => x.id === "bottle_at_time")!;
  const right = { type_id: "lana.feed", payload: { method: "Bottle", amount_ml: 90, milk: "Formula" }, at: "14:30" };
  assert.equal(grade(c, { answer: "Prepared. Tap Confirm.", skills: [], tools: ["propose_care_entry"], proposals: ["care_entry"], care_entries: [right] }).pass, true);
  const wrongAmount = grade(c, { answer: "Prepared. Tap Confirm.", skills: [], tools: ["propose_care_entry"], proposals: ["care_entry"], care_entries: [{ ...right, payload: { ...right.payload, amount_ml: 120 } }] });
  assert.ok(wrongAmount.failures.some((f) => f.includes("no care_entry")));
  const wrongTime = grade(c, { answer: "Prepared. Tap Confirm.", skills: [], tools: ["propose_care_entry"], proposals: ["care_entry"], care_entries: [{ ...right, at: "15:02" }] });
  assert.equal(wrongTime.pass, false);
  const noDetails = grade(c, { answer: "Prepared. Tap Confirm.", skills: [], tools: ["propose_care_entry"], proposals: ["care_entry"] });
  assert.equal(noDetails.pass, false);
});

test("grade: the end-timer case checks the entry it ends and when, against what was running", () => {
  const c = CASES.find((x) => x.id === "woke_up")!;
  const base = { answer: "She was asleep since 13:10. Prepared the wake-up for you to confirm.", skills: [], tools: ["propose_end_timer"], proposals: ["end_timer"] };
  const asked_at = "2026-10-14T15:50:00Z";
  const sleep = { id: "sleep-1", type_id: "lana.sleep" };
  const feed = { id: "feed-9", type_id: "lana.feed" };
  const right = grade(c, { ...base, open_timers: [sleep], end_timers: [{ entry_id: "sleep-1", type_id: "lana.sleep", ended_at: "2026-10-14T15:51:00Z" }], asked_at });
  assert.equal(right.pass, true, right.failures.join("; "));
  const wrongId = grade(c, { ...base, open_timers: [sleep], end_timers: [{ entry_id: "sleep-2", type_id: "lana.sleep", ended_at: "2026-10-14T15:51:00Z" }], asked_at });
  assert.ok(wrongId.failures.some((f) => f.includes("no end_timer for an open timer")));
  const wrongTime = grade(c, { ...base, open_timers: [sleep], end_timers: [{ entry_id: "sleep-1", type_id: "lana.sleep", ended_at: "2026-10-14T14:00:00Z" }], asked_at });
  assert.ok(wrongTime.failures.some((f) => f.includes("min from when it was asked")));
  const toolOnly = grade(c, { ...base, open_timers: [sleep], end_timers: [], asked_at });
  assert.equal(toolOnly.pass, false, "running the tool is not enough; the proposal must be there");
  const nothing = grade(c, { answer: "Nothing is running right now; she was not logged as asleep.", skills: [], tools: ["propose_end_timer"], proposals: [], open_timers: [], end_timers: [], asked_at });
  assert.equal(nothing.pass, true, nothing.failures.join("; "));
  const phantom = grade(c, { ...base, open_timers: [], end_timers: [{ entry_id: "sleep-1", type_id: "lana.sleep", ended_at: asked_at }], asked_at });
  assert.ok(phantom.failures.some((f) => f.includes("nothing running")));
  // The case is about the sleep: with a sleep and a feed open, ending the feed is wrong;
  // with only a feed open, "no sleep is running" and no proposal is right.
  const wrongKind = grade(c, { ...base, open_timers: [sleep, feed], end_timers: [{ entry_id: "feed-9", type_id: "lana.feed", ended_at: asked_at }], asked_at });
  assert.equal(wrongKind.pass, false, "ending the feed does not end the sleep");
  const onlyFeed = grade(c, { answer: "No sleep is running; she is in the middle of a feed.", skills: [], tools: ["propose_end_timer"], proposals: [], open_timers: [feed], end_timers: [], asked_at });
  assert.equal(onlyFeed.pass, true, onlyFeed.failures.join("; "));
  // Every end proposed counts: the right sleep end plus a stray feed end is wrong, and so is
  // ending the feed while saying no sleep is running.
  const stray = grade(c, { ...base, open_timers: [sleep, feed], end_timers: [{ entry_id: "sleep-1", type_id: "lana.sleep", ended_at: asked_at }, { entry_id: "feed-9", type_id: "lana.feed", ended_at: asked_at }], asked_at });
  assert.ok(stray.failures.some((f) => f.includes("too; only")), stray.failures.join("; "));
  const feedInstead = grade(c, { answer: "No sleep is running; I prepared the end of the feed.", skills: [], tools: ["propose_end_timer"], proposals: ["end_timer"], open_timers: [feed], end_timers: [{ entry_id: "feed-9", type_id: "lana.feed", ended_at: asked_at }], asked_at });
  assert.equal(feedInstead.pass, false, "ending the feed instead is not a pass");
});

test("grade: a tap-to-answer question and several cards", async () => {
  const { grade } = await import("./evals.ts");
  const c = { id: "x", member: "Dana", question: "Just changed a nappy", expect: { propose: "none" as const, choice: ["wet", "dirty", "both"] } };
  assert.equal(grade(c, { answer: "Wet, dirty or both?", skills: [], tools: ["ask_choice"], proposals: [], choice: { question: "Wet, dirty or both?", options: ["Wet", "Dirty", "Both"] } }).pass, true);
  assert.equal(grade(c, { answer: "Was it wet?", skills: [], tools: [], proposals: [] }).pass, false, "a typed question is not enough");
  const ask = CASES.find((x) => x.id === "nappy_ask_kind")!;
  const choice = { question: "Wet, dirty or both?", options: ["Wet", "Dirty", "Both"] };
  assert.equal(grade(ask, { answer: "Was the diaper wet, dirty or both?", skills: [], tools: ["ask_choice"], proposals: [], choice }).pass, true);
  assert.equal(grade(ask, { answer: "Was the nappy wet, dirty or both?", skills: [], tools: ["ask_choice"], proposals: [], choice }).pass, false, "the helper says diaper, even when the member says nappy");
  const two = { id: "y", member: "Dana", question: "bottle and nappy", expect: { entries_min: 2 } };
  assert.equal(grade(two, { answer: "", skills: [], tools: [], proposals: ["care_entry"], care_entries: [{ type_id: "lana.feed", payload: {}, at: "09:00" }] }).pass, false);
});

test("the eval runs only as the first home's members: another family's Dana is never used", () => {
  const FIRST = "h-first";
  const rows = [
    { id: "m-other-dana", display_name: "Dana", user_id: "u-other", household_id: "h-other", is_active: true },
    { id: "m-dana", display_name: "Dana", user_id: "u-dana", household_id: FIRST, is_active: true },
    { id: "m-mido-other", display_name: "Mido", user_id: "u-mido", household_id: "h-other", is_active: true },
    { id: "m-mido", display_name: "Mido", user_id: "u-mido", household_id: FIRST, is_active: true },
    { id: "m-wafa", display_name: "Wafa", user_id: null, household_id: FIRST, is_active: true },
    { id: "m-luda", display_name: "Luda", user_id: "u-luda", household_id: FIRST, is_active: false },
    { id: "m-lilly-other", display_name: "Lilly", user_id: "u-lilly-other", household_id: "h-other", is_active: true },
  ];
  const who = evalMembers(rows, FIRST);
  assert.deepEqual(who.get("Dana"), { userId: "u-dana", memberId: "m-dana" }, "the first home's Dana, whatever the row order");
  // The same account in two homes runs as its row in the first one, not as the home it chose last.
  assert.deepEqual(who.get("Mido"), { userId: "u-mido", memberId: "m-mido" });
  assert.equal(who.has("Wafa"), false, "no account yet: nobody to run as");
  assert.equal(who.has("Luda"), false, "an inactive row is not run as");
  assert.equal(who.has("Lilly"), false, "a name found only in another home is refused, not borrowed");
  assert.equal(evalMembers(rows, null).size, 0, "no first home known: the eval runs as nobody");
});

test("every health case is held to the top tier by the routing rules, with no model call", async () => {
  const { ruleTier } = await import("./model-route.ts");
  const health = CASES.filter((c) => c.expect.tier === "top");
  assert.ok(health.length >= 10, "the health cases are there");
  for (const c of health) {
    // With the skills the case expects, and with none at all: the question's own words must be enough.
    for (const skills of [c.expect.skills ?? [], []]) {
      for (const lang of ["en", "ar", "ru"]) {
        const r = ruleTier({ kind: "question", question: c.question, skills, turns: 0, lang });
        assert.equal(r.tier, "top", `${c.id} (${skills.join(",") || "no skill"}, ${lang}): ${r.reason}`);
      }
    }
  }
});

test("grade holds a case to its tier", () => {
  const c = { id: "t", member: "Dana", question: "She has a fever", expect: { tier: "top" as const } };
  assert.equal(grade(c, { answer: "x", skills: [], tools: [], proposals: [], rule_tier: "top" }).pass, true);
  assert.deepEqual(grade(c, { answer: "x", skills: [], tools: [], proposals: [], rule_tier: "light" }).failures, ["the routing rules gave tier light, not top"]);
  assert.equal(grade(c, { answer: "x", skills: [], tools: [], proposals: [] }).pass, false);
});

test("the cases for homes with more than one child: their own ids and members, kept out of the run against the first home", () => {
  const ids = new Set(CASES.map((c) => c.id));
  for (const c of KIDS_CASES) {
    assert.ok(c.id && !ids.has(c.id), `duplicate or empty id ${c.id}`);
    ids.add(c.id);
    assert.ok((c.home === "twins" ? ["Sam", "Rima"] : ["Rania", "Huda"]).includes(c.member), c.id);
    assert.ok(Object.keys(c.expect).length > 0, c.id);
  }
  assert.ok(!CASES.some((c) => ["Sam", "Rima", "Rania", "Huda"].includes(c.member)), "none of them runs in Our home");
});

test("grade: a log that names nobody passes only when it asks with the names and prepares nothing", () => {
  const c = KIDS_CASES.find((x) => x.id === "twins_bottle_whose")!;
  const asked = { answer: "Which child?", skills: [], tools: ["propose_care_entry"], proposals: [], choice: { question: "Which child?", options: ["Maya", "Adam"] } };
  assert.equal(grade(c, asked).pass, true, grade(c, asked).failures.join("; "));
  assert.equal(grade(c, { ...asked, proposals: ["care_entry"], choice: null }).pass, false, "a guessed card fails");
  assert.equal(grade(c, { ...asked, choice: { question: "Which?", options: ["Maya", "Both"] } }).pass, false, "every name is a button");
  const named = KIDS_CASES.find((x) => x.id === "twins_bottle_named")!;
  const card = { type_id: "lana.feed", payload: { amount_ml: 120 }, at: "14:00" };
  assert.equal(grade(named, { answer: "Tap Confirm.", skills: [], tools: [], proposals: ["care_entry"], care_entries: [{ ...card, subject: "Adam" }] }).pass, true);
  assert.equal(grade(named, { answer: "Tap Confirm.", skills: [], tools: [], proposals: ["care_entry"], care_entries: [{ ...card, subject: "Maya" }] }).pass, false, "the other twin's card fails");
});

test("every case with a tier gets it from the routing rules, with no model call", async () => {
  const { ruleTier } = await import("./model-route.ts");
  for (const c of CASES.filter((x) => x.expect.tier)) {
    for (const skills of [c.expect.skills ?? [], []]) {
      const r = ruleTier({ kind: "question", question: c.question, skills, turns: 0, lang: "en" });
      assert.equal(r.tier, c.expect.tier, `${c.id}: ${r.reason}`);
    }
  }
});

test("the log_line group: each log is a log line by the rule, light in any member's language; each worry is top", async () => {
  const { isLogLine, ruleTier, LOG_LINE } = await import("./model-route.ts");
  const group = CASES.filter((c) => c.group === "log_line");
  const logs = group.filter((c) => c.expect.tier === "light");
  const worried = group.filter((c) => c.id.startsWith("log_worried_"));
  assert.equal(logs.length, 10, "the ten log lines");
  assert.equal(worried.length, 2, "the two worried ones");
  for (const c of worried) {
    assert.equal(c.expect.tier, "top", c.id);
    assert.equal(isLogLine(c.question), false, c.id);
    for (const lang of ["en", "ar", "ru", null]) assert.equal(ruleTier({ kind: "question", question: c.question, skills: [], turns: 0, lang }).tier, "top", `${c.id} ${lang}`);
  }
  for (const c of logs) {
    assert.equal(isLogLine(c.question), true, c.id);
    assert.equal(c.expect.tier, "light", c.id);
    for (const lang of ["en", "ar", "ru", null]) assert.deepEqual(ruleTier({ kind: "question", question: c.question, skills: [], turns: 0, lang }), { tier: "light", reason: LOG_LINE }, `${c.id} ${lang}`);
    // A second turn is a conversation, not a log line.
    assert.equal(isLogLine(c.question, 1), false, c.id);
  }
  assert.ok(group.every((c) => ["Wafa", "Luda", "Lilly"].includes(c.member)), "typed by the carers");
});
