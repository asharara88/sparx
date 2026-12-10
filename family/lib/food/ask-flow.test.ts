/**
 * "Change the week" on the server (lib/food/ask-flow.ts), with the model and the database
 * stubbed: no call leaves this file. The order is what is held: nothing is read, booked or
 * called before the tap may go through, and the audit row never keeps the model's words.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { HomeSummary, Me, RpcError } from "../types.ts";
import { ASK_NOTES, ASK_WORDS, runAsk, type AskCallResult, type AskDeps, type AskTap, type AskView } from "./ask-flow.ts";
import { ASK_NOT_HERE, type AskOk } from "./ask-types.ts";
import { askState, type AskState } from "./ask.ts";
import { foodLog, type FoodLog, type LogMeal } from "./log.ts";
import { recipesFor } from "./recipes.ts";
import { addDays, fromLocalInput } from "../time.ts";

const TZ = "Asia/Dubai";
const TODAY = "2026-12-02";
const LANA = "11111111-1111-4111-8111-111111111111";
const SAM = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const OPTIONS = ["None", "Egg", "Peanut", "Milk", "Wheat", "Fish", "Sesame", "Tree nuts", "Soy", "Shellfish"];
const IDEAS = recipesFor(6, OPTIONS);
const day = (n: number) => addDays(TODAY, n);

function member(role: "admin" | "family_carer" | "sitter", more: Partial<Me> = {}, perms: Record<string, Record<string, boolean>> = {}): Me {
  const all = { view: true, add: true, edit: true, delete: true };
  return {
    ok: true,
    platform: true,
    member: { id: "m1" },
    role: { id: role },
    permissions: { lana: all, sam: all, assistant: { view: true }, ...perms },
    household: { id: "h1", timezone: TZ, hidden_modules: [] },
    subjects: [
      { id: LANA, module_id: "lana", kind: "child", name: "Lana", birth_date: "2026-05-16", names: {} },
      { id: SAM, module_id: "sam", kind: "child", name: "Sam", birth_date: "2025-01-01", names: {} },
    ],
    ...more,
  } as unknown as Me;
}

let ids = 0;
const meal = (daysAgo: number, food: string, allergen = "None"): LogMeal => ({ id: `a${++ids}`, occurred_at: fromLocalInput(`${addDays(TODAY, -daysAgo)}T12:00`, TZ), payload: { food, new_food: "No", allergen, reaction: "None" } });
const LOG: FoodLog = foodLog([meal(9, "Carrot"), meal(8, "Avocado"), meal(7, "Banana"), meal(6, "Yoghurt", "Milk")], [], OPTIONS, TODAY, TZ, Date.parse(fromLocalInput(`${TODAY}T12:00`, TZ)), { complete: true });

const PLAN = { v: 1, days: { [day(1)]: [{ food: "Banana" }], [day(2)]: [{ food: "Carrot" }] } };
const summaryOf = (child = LANA, more: Record<string, unknown> = {}): HomeSummary =>
  ({ ok: true, subject: { id: child, settings: { meal_plan: PLAN }, profile: { allergies: "" }, ...more } }) as unknown as HomeSummary;
const VIEW: AskView = { ideas: true, parent: true, mealType: { id: "meal" } as AskView["mealType"], today: TODAY, tz: TZ, ageDays: 200, ideasList: IDEAS, allergens: OPTIONS };

/** The state the flow will build, to number a stand-in answer by. */
const STATE: AskState = askState({ today: TODAY, tz: TZ, ageDays: 200, log: LOG, plan: PLAN, ideas: IDEAS, allergens: OPTIONS, cardAllergies: "" });
const n = (food: string) => STATE.options.find((o) => o.meal.food === food)!.n;

type Over = {
  configured: boolean;
  summary: HomeSummary | RpcError | null | Error;
  view: Partial<AskView>;
  log: FoodLog | null | Error;
  allowance: RpcError | Error;
  call: AskCallResult | Error | ((signal?: AbortSignal) => Promise<AskCallResult>);
  audit: Error;
};
type Stub = { calls: string[]; audits: { note: string; wish: string; usage: unknown }[]; deps: AskDeps };

const USAGE = { model: "stand-in", input_tokens: 2500, output_tokens: 120, ms: 5 };
const answer = (text: string, stop: string | null = "end_turn", more: { type: string; text?: string }[] = []): AskCallResult => ({ stop_reason: stop, content: [...more, { type: "text", text }], usage: USAGE });
const SWAP = answer(JSON.stringify({ days: [{ d: 2, meals: [n("Avocado")] }], met: 1 }));

function stub(over: Partial<Over> = {}): Stub {
  const s: Stub = { calls: [], audits: [], deps: null as unknown as AskDeps };
  s.deps = {
    configured() {
      s.calls.push("configured");
      return over.configured ?? true;
    },
    async summary(child) {
      s.calls.push(`summary:${child}`);
      if (over.summary instanceof Error) throw over.summary;
      return over.summary === undefined ? summaryOf(child) : over.summary;
    },
    view() {
      s.calls.push("view");
      return { ...VIEW, ...over.view };
    },
    async readLog() {
      s.calls.push("log");
      if (over.log instanceof Error) throw over.log;
      return over.log === undefined ? LOG : over.log;
    },
    async allowance() {
      s.calls.push("allowance");
      if (over.allowance instanceof Error) throw over.allowance;
      return over.allowance ?? { ok: true };
    },
    async call(_state, wish, signal) {
      s.calls.push(`call:${wish}`);
      if (over.call instanceof Error) throw over.call;
      if (typeof over.call === "function") return over.call(signal);
      return over.call ?? SWAP;
    },
    async audit(note, wish, usage) {
      s.calls.push("audit");
      if (over.audit) throw over.audit;
      s.audits.push({ note, wish, usage });
    },
    friendly(e) {
      const msg = e instanceof Error ? e.message : "";
      return msg.includes("setting") ? { message: "The helper is not set up.", setup: true } : { message: "The helper is busy. Try again in a minute.", setup: false };
    },
  };
  return s;
}

const tap = (more: Partial<AskTap> = {}): AskTap => ({ me: member("admin"), child: LANA, wish: "No fish this week.", ideasOn: true, ...more });

test("a good tap: one read of each, the allowance, one call, one audit row; the changed day comes back", async () => {
  const s = stub();
  const r = await runAsk(tap(), s.deps);
  assert.equal(r.ok, true);
  assert.deepEqual(s.calls, ["configured", `summary:${LANA}`, "view", "log", "allowance", "call:No fish this week.", "audit"]);
  const ok = r as AskOk;
  assert.equal(ok.child, LANA);
  assert.equal(ok.today, TODAY);
  assert.equal(ok.met, 1);
  assert.deepEqual(ok.days, [{ date: day(2), was: [{ food: "Carrot" }], now: [{ food: "Avocado" }], isNew: [false] }]);
  assert.deepEqual(s.audits, [{ note: "changed 1 day", wish: "No fish this week.", usage: USAGE }]);
});

test("the wish is cleaned before it is sent or kept", async () => {
  const s = stub();
  await runAsk(tap({ wish: "  No\u0000 fish\n\nthis week.  " }), s.deps);
  assert.ok(s.calls.includes("call:No fish this week."));
  assert.equal(s.audits[0].wish, "No fish this week.");
});

test("refused for free: who asks, the wish, the switch, the model, the child; nothing booked, called or audited", async () => {
  const cases: [Partial<AskTap>, Partial<Over>, string, string][] = [
    [{ me: member("family_carer") }, {}, "not_allowed", ASK_WORDS.notAllowed],
    [{ me: member("sitter") }, {}, "not_allowed", ASK_WORDS.notAllowed],
    [{ me: member("admin", {}, { assistant: {} }) }, {}, "not_allowed", ASK_WORDS.notAllowed],
    [{ me: member("admin", { household: { id: "h1", timezone: TZ, hidden_modules: ["assistant"] } } as Partial<Me>) }, {}, "not_allowed", ASK_WORDS.notAllowed],
    [{ me: member("admin", {}, { lana: {} }) }, {}, "not_allowed", ASK_WORDS.notAllowed],
    [{ me: member("admin", { preview: true } as Partial<Me>) }, {}, "preview", ASK_WORDS.preview],
    [{ wish: "" }, {}, "bad_request", ASK_WORDS.empty],
    [{ wish: " \n " }, {}, "bad_request", ASK_WORDS.empty],
    [{ wish: 42 }, {}, "bad_request", ASK_WORDS.empty],
    [{ ideasOn: false }, {}, "not_available", ASK_NOT_HERE],
    [{}, { configured: false }, "not_configured", ASK_WORDS.notConfigured],
    [{ child: OTHER }, {}, "not_available", ASK_NOT_HERE],
    [{ child: "lana" }, {}, "not_available", ASK_NOT_HERE],
    [{ child: undefined }, {}, "not_available", ASK_NOT_HERE],
    [{ me: member("admin", {}, { sam: {} }), child: SAM }, {}, "not_available", ASK_NOT_HERE],
  ];
  for (const [more, o, error, message] of cases) {
    const s = stub(o);
    const r = await runAsk(tap(more), s.deps);
    assert.deepEqual(r, { ok: false, error, message }, JSON.stringify(more));
    assert.equal(s.calls.filter((c) => c.startsWith("summary") || c === "log" || c === "allowance" || c.startsWith("call") || c === "audit").length, 0, JSON.stringify(more));
  }
});

test("MEAL_IDEAS off: no summary and no log is read", async () => {
  const s = stub();
  await runAsk(tap({ ideasOn: false }), s.deps);
  assert.deepEqual(s.calls, []);
});

test("refused after the reads, before the allowance: the summary, the view, the log, the week", async () => {
  const cases: [Partial<Over>, Partial<AskTap>][] = [
    [{ summary: null }, {}],
    [{ summary: new Error("down") }, {}],
    [{ summary: { ok: false, error: "not_found" } as RpcError }, {}],
    [{ summary: summaryOf(SAM) }, {}],
    [{ view: { ideas: false } }, {}],
    [{ view: { parent: false } }, {}],
    [{ view: { mealType: undefined } }, {}],
    [{ log: null }, {}],
    [{ log: new Error("down") }, {}],
    [{ log: { ...LOG, complete: false } }, {}],
    [{ summary: summaryOf(LANA, { profile: { allergies: "Peanut" } }) }, {}],
    [{ summary: summaryOf(LANA, { settings: {} }) }, {}],
  ];
  for (const [o, more] of cases) {
    const s = stub(o);
    const r = await runAsk(tap(more), s.deps);
    assert.deepEqual(r, { ok: false, error: "not_available", message: ASK_NOT_HERE });
    assert.equal(s.calls.filter((c) => c === "allowance" || c.startsWith("call") || c === "audit").length, 0);
  }
});

test("the daily cap: its own words; no call, no row", async () => {
  const s = stub({ allowance: { ok: false, error: "limit", message: "The helper has done enough for today. It is back tomorrow." } as RpcError });
  const r = await runAsk(tap(), s.deps);
  assert.deepEqual(r, { ok: false, error: "limit", message: "The helper has done enough for today. It is back tomorrow." });
  assert.equal(s.calls.at(-1), "allowance");
  // An allowance that could not be read lets the tap through (as every helper call).
  const t = stub({ allowance: new Error("down") });
  assert.equal((await runAsk(tap(), t.deps)).ok, true);
});

test("the call throws: friendly words, a row that says failed, no retry", async () => {
  for (const [e, error, message] of [
    [Object.assign(new Error("overloaded"), { status: 529 }), "failed", "The helper is busy. Try again in a minute."],
    [new Error("Request timed out."), "failed", "The helper is busy. Try again in a minute."],
    [new Error("a missing setting"), "not_configured", "The helper is not set up."],
  ] as const) {
    const s = stub({ call: e });
    const r = await runAsk(tap(), s.deps);
    assert.deepEqual(r, { ok: false, error, message });
    assert.equal(s.calls.filter((c) => c.startsWith("call")).length, 1);
    assert.equal(s.audits[0].note, ASK_NOTES.failed);
    assert.equal((s.audits[0].usage as { input_tokens: number }).input_tokens, 0);
  }
});

test("closed while waiting: before the call nothing is booked; during it, a row that says cancelled", async () => {
  const before = new AbortController();
  before.abort();
  const s = stub();
  assert.deepEqual(await runAsk(tap({ signal: before.signal }), s.deps), { ok: false, error: "cancelled", message: ASK_WORDS.cancelled });
  assert.equal(s.calls.includes("allowance"), false);
  assert.equal(s.audits.length, 0);
  const during = new AbortController();
  const t = stub({
    call: async (signal) => {
      during.abort();
      assert.equal(signal, during.signal);
      throw new Error("aborted");
    },
  });
  assert.deepEqual(await runAsk(tap({ signal: during.signal }), t.deps), { ok: false, error: "cancelled", message: ASK_WORDS.cancelled });
  assert.deepEqual(t.audits.map((a) => a.note), [ASK_NOTES.cancelled]);
});

test("no answer: declined, cut, stopped, no text, unreadable; each a row of its own", async () => {
  const cases: [AskCallResult, string][] = [
    [answer("", "refusal"), ASK_NOTES.declined],
    [answer('{"days":[', "max_tokens"), ASK_NOTES.cut],
    [answer("{}", "pause_turn"), ASK_NOTES.stopped],
    [answer("{}", null), ASK_NOTES.stopped],
    [{ stop_reason: "end_turn", content: [], usage: USAGE }, ASK_NOTES.noText],
    [{ stop_reason: "end_turn", content: [{ type: "thinking" }], usage: USAGE }, ASK_NOTES.noText],
    [answer("Sure! No fish this week: Thursday avocado."), ASK_NOTES.unreadable],
  ];
  for (const [res, note] of cases) {
    const s = stub({ call: res });
    assert.deepEqual(await runAsk(tap(), s.deps), { ok: false, error: "no_answer", message: ASK_WORDS.noAnswer }, note);
    assert.deepEqual(s.audits.map((a) => a.note), [note]);
    assert.deepEqual(s.audits[0].usage, USAGE, "a refused or unreadable answer still costs the call");
  }
});

test("a block before the text (thinking) is passed over; the first text is read", async () => {
  const s = stub({ call: answer(JSON.stringify({ days: [{ d: 2, meals: [n("Avocado")] }], met: 1 }), "end_turn", [{ type: "thinking" }]) });
  assert.equal((await runAsk(tap(), s.deps)).ok, true);
});

test("the check refuses: one sentence; the row names the rule, never the model's words", async () => {
  const s = stub({ call: answer(JSON.stringify({ days: [{ d: 0, meals: [1] }], met: 1 })) });
  assert.deepEqual(await runAsk(tap(), s.deps), { ok: false, error: "refused", message: ASK_WORDS.refused });
  assert.deepEqual(s.audits.map((a) => a.note), ["refused: day"]);
  const t = stub({ call: answer(JSON.stringify({ days: [{ d: 4, meals: [n("Broccoli mash"), n("Cauliflower mash")] }], met: 1 })) });
  await runAsk(tap(), t.deps);
  assert.deepEqual(t.audits.map((a) => a.note), ["refused: rows"]);
});

test("nothing to change, and met 0: ok with no days", async () => {
  const s = stub({ call: answer('{"days":[],"met":0}') });
  const r = (await runAsk(tap(), s.deps)) as AskOk;
  assert.equal(r.ok, true);
  assert.deepEqual(r.days, []);
  assert.equal(r.met, 0);
  assert.deepEqual(s.audits.map((a) => a.note), [ASK_NOTES.nothing]);
});

test("an audit that fails does not take the answer away", async () => {
  const s = stub({ audit: new Error("down") });
  assert.equal((await runAsk(tap(), s.deps)).ok, true);
});

test("every note is a fixed phrase or a count of days: never the model's words", () => {
  const notes = [ASK_NOTES.nothing, ASK_NOTES.failed, ASK_NOTES.cancelled, ASK_NOTES.cut, ASK_NOTES.declined, ASK_NOTES.stopped, ASK_NOTES.noText, ASK_NOTES.unreadable, ...Object.values(ASK_NOTES.refused), ASK_NOTES.changed(1), ASK_NOTES.changed(6)];
  for (const note of notes) assert.match(note, /^(changed [1-6] days?|nothing to change|failed|cancelled|no answer: [a-z ]+|refused: [a-z]+)$/);
});
