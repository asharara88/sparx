/**
 * The helper in a home with more than one child (docs: "More than one child", PR 2): it never
 * guesses the child. Every tool that reads or prepares something for a child answers
 * `which_child` with the names when no child, or no clear one, is named, and a tool that would
 * write puts the names on buttons. A home with one child is answered exactly as before: no
 * name is the child, and the same call with the child's name gives the same answer.
 *
 * The database is a stand-in of this file's own; the helper's files load through the golden
 * test's resolve hook, as they are.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AssistantProposal, Me } from "../types.ts";

register("../fixtures/golden-resolve.mjs", import.meta.url);
const tools = await import("./tools.ts");
const prompt = await import("./prompt.ts");
const cards = await import("./cards.ts");

const TZ = "Asia/Dubai";
const NOW = new Date("2026-11-17T10:00:00Z"); // 14:00 in Dubai
const ALL = { view: true, add: true, edit: true, delete: true };
const born = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString().slice(0, 10);

type Kid = { id: string; name: string; sex: string; names?: Record<string, string> };
const MAYA: Kid = { id: "00000000-0000-4000-8000-0000000000a1", name: "Maya", sex: "Girl", names: { ar: "مايا", ru: "Майя" } };
const ADAM: Kid = { id: "00000000-0000-4000-8000-0000000000a2", name: "Adam", sex: "Boy", names: { ar: "آدم", ru: "Адам" } };
const LANA: Kid = { id: "00000000-0000-4000-8000-0000000000b1", name: "Lana", sex: "Girl" };

function meOf(kids: Kid[], lang = "en"): Me {
  return {
    ok: true,
    member: { id: "m1", user_id: "u1", email: null, display_name: "Sam", role_id: "admin", birth_date: null, relationship: "Parent", is_active: true, breastfeeds: false, lang, simple_mode: false },
    role: { id: "admin", label: "Admin", description: null, sort: 1 },
    permissions: { members: ALL, lana: ALL, calendar: ALL, assistant: ALL },
    presence: null,
    work_days: [],
    household: { id: "h1", name: "Our home", timezone: TZ, currency: "AED", notes: null, milk_target_ml: 400, hidden_modules: [] },
    subjects: kids.map((k) => ({ id: k.id, module_id: "lana", name: k.name, kind: "child", sex: k.sex, names: k.names ?? {}, birth_date: born(150), night_from: "19:00", night_to: "07:00" })),
  } as unknown as Me;
}

const TYPE = (key: string, label: string, i: number, fields: unknown[] = []) => ({ id: `lana.${key}`, module_id: "lana", key, label, icon: "", sort: i, has_end: key === "feed" || key === "sleep", due_after_min: key === "feed" ? 180 : null, fields, is_active: true });
const TYPES = [TYPE("feed", "Feed", 1), TYPE("sleep", "Sleep", 2), TYPE("diaper", "Diaper", 3, [{ key: "kind", label: "Kind", type: "select", options: ["Wet", "Dirty", "Both"], required: true }]), TYPE("medication", "Medicine", 4)];

/** Every database call the tools made, by name, with the child asked about. */
type Call = { name: string; subject: unknown };

function clientOf(kids: Kid[], calls: Call[]): SupabaseClient {
  const answer = (data: unknown) => {
    const p = Promise.resolve({ data, error: null });
    return Object.assign(p, { abortSignal: () => p });
  };
  const tables: Record<string, unknown[]> = {
    care_subjects: kids.map((k) => ({ id: k.id, name: k.name, module_id: "lana", kind: "child", birth_date: born(150), profile: { sex: k.sex, ...(k.names ? { names: k.names } : {}) } })),
    care_entry_types: TYPES,
    members: [
      { id: "m1", display_name: "Sam", routine: null, role_id: "admin", relationship: "Parent" },
      { id: "m2", display_name: "Rima", routine: null, role_id: "family_carer", relationship: "Aunt" },
    ],
    roles: [{ id: "admin", label: "Admin" }],
  };
  const from = (table: string) => {
    const q = {
      select: () => q,
      eq: () => q,
      order: () => q,
      then: <T>(done: (v: { data: unknown[]; error: null }) => T) => Promise.resolve({ data: tables[table] ?? [], error: null }).then(done),
    };
    return q;
  };
  const running = { id: "00000000-0000-4000-8000-00000000e001", type_id: "lana.sleep", occurred_at: "2026-11-17T09:00:00Z", payload: {} };
  const answers: Record<string, unknown> = {
    home_summary: { ok: true, last: {}, ongoing: [running], custody: { name: "Rima", since: "2026-11-17T08:00:00Z" }, today_counts: {}, today_entries: [] },
    care_entries_list: { ok: true, entries: [] },
    care_daily_stats: { ok: true, night_from: "19:00", night_to: "07:00", days: [] },
    coach_plan_active: { ok: true, plan: null },
    coach_plan_history: { ok: true, plans: [] },
    medicines_list: { ok: true, items: [{ id: "med1", name: "Vitamin D", dose: "1 drop", min_gap_hours: 24, last_at: null, last_dose: null, next_at: null, too_soon: false }] },
    vaccines_list: { ok: true, items: [{ id: "v1", visit: "4 months", vaccine: "Rotavirus", dose: 2, status: "due", due_on: born(-1) }] },
    milk_list: { ok: true, bottles: [], fridge_count: 0, freezer_count: 0 },
  };
  const rpc = (name: string, args: Record<string, unknown> = {}) => {
    calls.push({ name, subject: args.p_subject_id });
    return answer(answers[name] ?? null);
  };
  return { from, rpc } as unknown as SupabaseClient;
}

async function contextOf(kids: Kid[], lang = "en") {
  const calls: Call[] = [];
  const ctx = await tools.loadContext(clientOf(kids, calls), meOf(kids, lang), NOW);
  calls.length = 0; // only what the tools themselves call
  return { ctx, calls };
}

/** Each tool that is about one child, and an input that names no child. */
const READS: [string, Record<string, unknown>][] = [
  ["care_now", {}],
  ["care_entries", { from: "2026-11-17" }],
  ["care_stats", { from: "2026-11-10", to: "2026-11-16" }],
  ["sleep_rhythm", {}],
  ["coach_plan", {}],
  ["age_outlook", {}],
  ["day_schedule", { wake_time: "07:00" }],
  ["red_flag_check", { days: 1 }],
  ["plan_history", {}],
  ["medicines", {}],
];
const WRITES: [string, Record<string, unknown>][] = [
  ["propose_care_entry", { type_id: "lana.diaper", payload: { kind: "Wet" } }],
  ["propose_end_timer", {}],
  ["propose_custody", { member: "Rima" }],
  ["propose_plan", { goal: "Earlier bedtime", steps: [{ day: 1, step: "Bath at 18:30" }] }],
  ["propose_medicine_dose", { medicine: "Vitamin D" }],
  ["propose_vaccines", {}],
];

async function run(ctx: Awaited<ReturnType<typeof contextOf>>["ctx"], name: string, input: Record<string, unknown>) {
  const tool = tools.buildTools(ctx).find((t) => t.def.name === name);
  assert.ok(tool, `the helper has ${name}`);
  return (await tool.run(input, ctx)) as Record<string, unknown>;
}

test("two children: every tool about a child answers which_child when no child is named, and reads nothing", async () => {
  for (const [name, input] of [...READS, ...WRITES]) {
    for (const subject of [undefined, "", "Al", "the baby", "lana"]) {
      const { ctx, calls } = await contextOf([MAYA, ADAM]);
      const out = await run(ctx, name, subject === undefined ? input : { ...input, subject });
      assert.equal(out.error, "which_child", `${name} with ${JSON.stringify(subject)}`);
      assert.deepEqual(out.which_child, ["Maya", "Adam"], name);
      assert.match(String(out.message), /Never guess the child/, name);
      assert.equal(ctx.proposals.length, 0, `${name} prepared nothing`);
      assert.deepEqual(calls.filter((c) => c.subject !== undefined), [], `${name} asked the database about no child`);
    }
  }
});

test("two children: a tool that would write puts the names on buttons; a read leaves the asking to the helper", async () => {
  for (const [name, input] of WRITES) {
    const { ctx } = await contextOf([MAYA, ADAM]);
    await run(ctx, name, input);
    assert.deepEqual(ctx.choice, { question: "Which child?", options: ["Maya", "Adam"] }, name);
  }
  for (const [name, input] of READS) {
    const { ctx } = await contextOf([MAYA, ADAM]);
    await run(ctx, name, input);
    assert.equal(ctx.choice, null, name);
  }
  const { ctx: ar } = await contextOf([MAYA, ADAM], "ar");
  await run(ar, "propose_care_entry", WRITES[0][1]);
  assert.equal(ar.choice?.question, "أي طفل؟", "asked in the member's language");
  // A question already waiting is not overwritten.
  const { ctx: asked } = await contextOf([MAYA, ADAM]);
  asked.choice = { question: "Wet, dirty or both?", options: ["Wet", "Dirty", "Both"] };
  await run(asked, "propose_care_entry", WRITES[0][1]);
  assert.equal(asked.choice.question, "Wet, dirty or both?");
});

test("two children: a named child is the one read and written, in English, Arabic or Russian", async () => {
  for (const said of ["Adam", "adam", "Ad", "آدم", "Адам"]) {
    const { ctx, calls } = await contextOf([MAYA, ADAM]);
    const out = await run(ctx, "care_now", { subject: said });
    assert.equal(out.subject, "Adam", said);
    assert.deepEqual(calls.map((c) => c.subject), [ADAM.id], said);
  }
  const { ctx } = await contextOf([MAYA, ADAM]);
  const card = await run(ctx, "propose_care_entry", { subject: "Maya", type_id: "lana.diaper", payload: { kind: "Wet" } });
  assert.equal(card.ok, true);
  assert.equal(ctx.proposals[0].care_entry?.subject_id, MAYA.id);
  assert.equal(ctx.choice, null);
  const end = await run(ctx, "propose_end_timer", { subject: "Adam" });
  assert.equal(end.ok, true);
  assert.equal(ctx.proposals[1].end_timer?.subject_id, ADAM.id, "the end card carries the child with two");
  assert.equal(ctx.proposals[1].end_timer?.subject_name, "Adam");
  // Each tool runs for a named child (none answers which_child).
  for (const [name, input] of [...READS, ...WRITES]) {
    const { ctx: c } = await contextOf([MAYA, ADAM]);
    const out = await run(c, name, { ...input, subject: "Adam" });
    assert.notEqual(out.error, "which_child", name);
  }
});

test("one child: no name is the child, exactly as before, and nothing new is added", async () => {
  const strip = (v: unknown) => JSON.parse(JSON.stringify(v, (k, x) => (k === "id" || k === "proposal_id" ? "(id)" : x)));
  for (const [name, input] of [...READS, ...WRITES]) {
    const a = await contextOf([LANA]);
    const b = await contextOf([LANA]);
    const c = await contextOf([LANA]);
    const bare = await run(a.ctx, name, input);
    const named = await run(b.ctx, name, { ...input, subject: "Lana" });
    const byModule = await run(c.ctx, name, { ...input, subject: "lana" });
    assert.notEqual(bare.error, "which_child", name);
    assert.deepEqual(strip(bare), strip(named), `${name}: no name reads as the child`);
    assert.deepEqual(strip(byModule), strip(named), `${name}: the module id still finds the one child`);
    assert.deepEqual(strip(a.ctx.proposals), strip(b.ctx.proposals), name);
    assert.deepEqual(a.calls.map((x) => x.subject), b.calls.map((x) => x.subject), name);
    assert.equal(a.ctx.choice, null, name);
  }
  const { ctx } = await contextOf([LANA]);
  assert.equal("names" in ctx.subjects[0], false, "the subject carries no new key with one child");
  await run(ctx, "propose_end_timer", {});
  assert.equal("subject_id" in (ctx.proposals[0].end_timer ?? {}), false, "the end card is as it was");
});

test("the prompt: the extra line only with two or more children, and no module id in their lines", async () => {
  const one = prompt.stableSystem((await contextOf([LANA])).ctx);
  const two = prompt.stableSystem((await contextOf([MAYA, ADAM])).ctx);
  assert.ok(!one.includes("Never guess which child"), "one child: no extra line");
  assert.ok(one.includes('- Lana (the child, born'), "one child's line as it was");
  assert.ok(one.includes('module "lana"'), "one child's line keeps its module");
  assert.ok(one.includes("Lana's log (feeds, sleep"));
  assert.ok(two.includes("There are 2 children: Maya, Adam. Never guess which child"), "two children: the line");
  assert.equal(two.split("Never guess which child").length, 2, "said once");
  assert.ok(!two.includes('module "lana"'), "no module id in the child lines");
  assert.ok(two.includes("- Maya (the child, born") && two.includes("- Adam (the child, born"));
  assert.ok(two.includes("the children's log (feeds, sleep"), "the log is the children's, not the first child's");
  assert.ok(!two.includes("Maya's log"));
  const now = prompt.volatileSystem({ ...(await contextOf([MAYA, ADAM])).ctx, screen: "child" });
  assert.ok(now.includes("They opened you from a child's Today screen."), "nothing says which child was on screen");
  const nowOne = prompt.volatileSystem({ ...(await contextOf([LANA])).ctx, screen: "child" });
  assert.ok(nowOne.includes("They opened you from Lana's Today screen."));
  assert.equal(prompt.manyChildren({ subjects: [] }), false);
});

test("the tool definitions with one child do not depend on the new code", async () => {
  // The tool text is built from the context only: the same with a second load, and with no
  // mention of which_child (that exists only in answers).
  const a = tools.buildTools((await contextOf([LANA])).ctx).map((t) => t.def);
  const b = tools.buildTools((await contextOf([LANA])).ctx).map((t) => t.def);
  assert.deepEqual(a, b);
  assert.ok(!JSON.stringify(a).includes("which_child"));
});

// ---- the cards ---------------------------------------------------------------------------------

const at = "2026-11-17T09:30:00Z"; // 13:30 in Dubai
const P = {
  feed: { id: "p1", kind: "care_entry", summary: "🍼 Feed · Bottle, 120 ml · Maya · 2026-11-17 13:30", care_entry: { subject_id: MAYA.id, subject_name: "Maya", module_id: "lana", type_id: "lana.feed", type_label: "Feed", occurred_at: at, ended_at: null, payload: { method: "Bottle", amount_ml: 120 }, note: null } },
  woke: { id: "p2", kind: "end_timer", summary: "☀️ Sleep ended · Adam", end_timer: { entry_id: "e1", subject_name: "Adam", subject_id: ADAM.id, type_id: "lana.sleep", type_label: "Sleep", since: "2026-11-17T08:00:00Z", ended_at: at } },
  dose: { id: "p3", kind: "medicine_dose", summary: "💊 Vitamin D · 1 drop · Adam", medicine_dose: { medicine_id: "med1", subject_id: ADAM.id, subject_name: "Adam", name: "Vitamin D", dose: "1 drop", given_at: at, early: false, note: null } },
  vax: { id: "p4", kind: "vaccines", summary: "💉 4 months · Rotavirus · Maya · given 2026-11-17", vaccines: { subject_id: MAYA.id, subject_name: "Maya", visit: "4 months", given_on: "2026-11-17", place: null, items: [{ schedule_id: "v1", vaccine: "Rotavirus" }] } },
  change: { id: "p5", kind: "entry_change", summary: "✏️ Feed · 90 ml · 13:30 (was 120 ml · 13:30)", entry_change: { entry_id: "e2", subject_name: "Maya", type_id: "lana.feed", type_label: "Feed", occurred_at: at, ended_at: null, payload: {}, note: null, before: "120 ml · 13:30", after: "90 ml · 13:30" } },
  del: { id: "p6", kind: "entry_delete", summary: "🗑️ Delete · Diaper · Wet · 13:30", entry_delete: { entry_id: "e3", subject_name: "Adam", type_id: "lana.diaper", type_label: "Diaper", occurred_at: at, what: "Wet · 13:30" } },
  hand: { id: "p7", kind: "custody", summary: "👐 Rima has Adam · from 14:00", custody: { subject_id: ADAM.id, subject_name: "Adam", member_id: "m2", member_name: "Rima" } },
  milk: { id: "p8", kind: "milk_add", summary: "🍼 Put away · 120 ml · fridge", milk_add: { amount_ml: 120, location: "fridge", pumped_at: at, note: null } },
} as unknown as Record<string, AssistantProposal>;
const words = (kids: number) => ({ tz: TZ, kids, lang: "en" as const, now: NOW });

test("card title: the child is named only with two or more children", () => {
  const one = Object.fromEntries(Object.entries(P).map(([k, p]) => [k, cards.cardTitle(p, words(1))]));
  const two = Object.fromEntries(Object.entries(P).map(([k, p]) => [k, cards.cardTitle(p, words(2))]));
  assert.equal(one.feed, "🍼 Feed · Bottle, 120 ml · today 13:30");
  assert.equal(two.feed, "🍼 Feed · Maya · Bottle, 120 ml · today 13:30");
  assert.equal(one.woke, "☀️ Woke up · today 13:30 (asleep since 12:00)");
  assert.equal(two.woke, "☀️ Woke up · Adam · today 13:30 (asleep since 12:00)");
  assert.equal(one.dose, "💊 Vitamin D · 1 drop · today 13:30");
  assert.equal(two.dose, "💊 Vitamin D · Adam · 1 drop · today 13:30");
  assert.equal(one.vax, "💉 4 months · Rotavirus · given today");
  assert.equal(two.vax, "💉 4 months · Maya · Rotavirus · given today");
  assert.equal(one.change, "✏️ Feed, today · 90 ml · 13:30 (was 120 ml · 13:30)");
  assert.equal(two.change, "✏️ Feed · Maya, today · 90 ml · 13:30 (was 120 ml · 13:30)");
  assert.equal(one.del, "🗑️ Delete · Diaper, today · Wet · 13:30");
  assert.equal(two.del, "🗑️ Delete · Diaper · Adam, today · Wet · 13:30");
  assert.equal(two.hand, "👐 Rima has Adam · from 14:00", "the hand-over already names the child");
  assert.equal(two.milk, one.milk, "the home's milk names no child");
});

test("spoken card: read aloud with the child's name with two or more children", () => {
  const say = (p: AssistantProposal, kids: number) => cards.cardSpoken(p, words(kids));
  assert.equal(say(P.feed, 1), say(P.feed, 2), "a feed always said the child");
  assert.match(say(P.feed, 2), /^Feed, Bottle, 120 ml, Maya, /);
  assert.match(say(P.woke, 2), /^Sleep Adam, /);
  assert.match(say(P.dose, 2), /^Vitamin D, 1 drop, Adam, /);
  assert.equal(say(P.vax, 1), "4 months: Rotavirus, given today.");
  assert.equal(say(P.vax, 2), "4 months, Maya: Rotavirus, given today.");
  assert.equal(say(P.change, 1), "Feed, 90 ml, 13:30 (was 120 ml, 13:30)");
  assert.equal(say(P.change, 2), "Feed, 90 ml, 13:30 (was 120 ml, 13:30), Maya.");
  assert.equal(say(P.del, 2), "Delete, Diaper, Wet, 13:30, Adam.");
  assert.equal(say(P.milk, 2), say(P.milk, 1));
});

test("an old card without the new fields still renders", () => {
  // An end card from before cards carried the child, and cards whose name is missing altogether.
  const oldEnd = { ...P.woke, end_timer: { ...P.woke.end_timer!, subject_id: undefined } } as AssistantProposal;
  assert.equal(cards.cardTitle(oldEnd, words(2)), "☀️ Woke up · Adam · today 13:30 (asleep since 12:00)");
  assert.equal(cards.cardTitle(oldEnd, words(1)), "☀️ Woke up · today 13:30 (asleep since 12:00)");
  const nameless = { ...P.feed, care_entry: { ...P.feed.care_entry!, subject_name: undefined } } as unknown as AssistantProposal;
  assert.equal(cards.cardTitle(nameless, words(2)), "🍼 Feed · Bottle, 120 ml · today 13:30");
  const oldDel = { ...P.del, entry_delete: { ...P.del.entry_delete!, subject_name: undefined } } as unknown as AssistantProposal;
  assert.equal(cards.cardTitle(oldDel, words(2)), "🗑️ Delete · Diaper, today · Wet · 13:30");
  assert.equal(cards.cardSpoken(oldDel, words(2)), "Delete, Diaper, Wet, 13:30");
  for (const p of Object.values(P)) for (const k of [0, 1, 2, 3]) assert.ok(!/undefined|null/.test(cards.cardTitle(p, words(k)) + cards.cardSpoken(p, words(k))), p.kind);
});

test("two children: a card is only for a child the member named, whatever the model passes", async () => {
  // "She woke up" with Maya the only one asleep: the model may pass Maya, the tool still asks.
  for (const [name, input] of WRITES) {
    const { ctx, calls } = await contextOf([MAYA, ADAM]);
    ctx.said = ["She woke up"];
    const out = await run(ctx, name, { ...input, subject: "Maya" });
    assert.equal(out.error, "which_child", name);
    assert.deepEqual(out.which_child, ["Maya", "Adam"], name);
    assert.deepEqual(ctx.choice?.options, ["Maya", "Adam"], `${name}: the names on buttons`);
    assert.equal(ctx.proposals.length, 0, `${name}: nothing prepared`);
    assert.equal(calls.length, 0, `${name}: nothing read`);
  }
  // Named now, or earlier in the chat (a tap on the name), the card is made.
  for (const said of [["Maya woke up"], ["Maya", "She woke up"], ["مايا صحيت"]]) {
    const { ctx } = await contextOf([MAYA, ADAM]);
    ctx.said = said;
    const out = await run(ctx, "propose_end_timer", { subject: "Maya" });
    assert.equal(out.ok, true, JSON.stringify(said));
    assert.equal(ctx.proposals[0].end_timer?.subject_id, MAYA.id);
  }
  // Reading is not preparing: a question about Maya the model works out is still answered.
  const { ctx } = await contextOf([MAYA, ADAM]);
  ctx.said = ["Is she asleep?"];
  const read = await run(ctx, "care_now", { subject: "Maya" });
  assert.notEqual(read.error, "which_child");
});

test("one child: what the member wrote changes nothing", async () => {
  const { ctx } = await contextOf([LANA]);
  ctx.said = ["She woke up"];
  const out = await run(ctx, "propose_end_timer", {});
  assert.equal(out.ok, true);
});
