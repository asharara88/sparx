/**
 * "Change the week" as the route runs it: lib/food/ask-run.ts itself, with its real imports
 * (the gate in lib/server/meals.ts, the allowance in lib/assistant/allowance.ts, model routing),
 * a stand-in database (an object answering `rpc` and `from`) and a stand-in model client. No
 * request leaves this file: the stand-in client never reaches the network, and the one real SDK
 * client below is given a stand-in `fetch` and a base URL on 127.0.0.1.
 *
 * ask-run.ts imports through "@/"; the hook below maps that to this tree, as Next does, so the
 * file loads in `node --test` as it is.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

// Before anything reads them: a dummy key, a base URL that goes nowhere, a known model, the switch on.
process.env.ANTHROPIC_API_SECRET_KEY = "sk-ant-dummy";
process.env.ANTHROPIC_API_KEY = "sk-ant-dummy";
process.env.ANTHROPIC_BASE_URL = "http://127.0.0.1:9";
delete process.env.ANTHROPIC_WORKSPACE_ID;
process.env.ASSISTANT_MODEL = "stand-in-model";
delete process.env.ASSISTANT_ROUTING;
delete process.env.ASSISTANT_OTHER_HOMES;
delete process.env.ASSISTANT_DAILY_TOTAL;
process.env.MEAL_IDEAS = "parents";

const ROOT = join(import.meta.dirname, "..", "..");
const file = (p: string) => existsSync(p) && statSync(p).isFile();
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith("@/")) {
      const base = join(ROOT, spec.slice(2));
      for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")]) if (file(c)) return { url: pathToFileURL(c).href, shortCircuit: true };
    }
    if (/^\.\.?\//.test(spec) && ctx.parentURL?.startsWith("file:") && !/\.[cm]?[jt]sx?$/.test(spec)) {
      const base = fileURLToPath(new URL(spec, ctx.parentURL));
      for (const c of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts")]) if (file(c)) return { url: pathToFileURL(c).href, shortCircuit: true };
    }
    try {
      return next(spec, ctx);
    } catch (e) {
      // "next/navigation" and the like: a package file with no exports map.
      if (!spec.startsWith(".") && !spec.startsWith("node:")) return next(`${spec}.js`, ctx);
      throw e;
    }
  },
});

import type { HomeSummary, Me } from "../types.ts";
import { ASK_NOTES } from "./ask-flow.ts";
import { ASK_NOT_HERE, type AskOk } from "./ask-types.ts";
import { ASK_TIMEOUT_MS, askState } from "./ask.ts";
import { foodLog, type LogMeal } from "./log.ts";
import { readPlan } from "./plan.ts";
import { recipesFor } from "./recipes.ts";
import { guideBand } from "./guide.ts";
import { addDays, fromLocalInput, todayYmd } from "../time.ts";

const run = await import("./ask-run.ts");
const { pickModel, routeUsage } = await import("../assistant/run.ts");

const TZ = "Asia/Dubai";
// ask-run.ts reads the home's date from the clock, so the stand-in log and plan sit around today.
const TODAY = todayYmd(TZ);
const day = (n: number) => addDays(TODAY, n);
const LANA = "11111111-1111-4111-8111-111111111111";
const OTHER = "33333333-3333-4333-8333-333333333333";
const MEAL_TYPE = "44444444-4444-4444-8444-444444444444";
const OPTIONS = ["None", "Egg", "Peanut", "Milk", "Wheat", "Fish", "Sesame", "Tree nuts", "Soy", "Shellfish"];
const AGE = 200;
const BIRTH = addDays(TODAY, -AGE);
const WISH = "No fish this week.";
// Put in every stand-in answer: it must never reach the audit row.
const MARKER = "MODEL-WORDS-7f3a";

function member(role: "admin" | "family_carer" = "admin"): Me {
  const all = { view: true, add: true, edit: true, delete: true };
  return {
    ok: true,
    platform: true,
    member: { id: "m1" },
    role: { id: role },
    permissions: { lana: all, assistant: { view: true } },
    household: { id: "h1", timezone: TZ, hidden_modules: [] },
    subjects: [{ id: LANA, module_id: "lana", kind: "child", name: "Lana", birth_date: BIRTH, names: {} }],
  } as unknown as Me;
}

let ids = 0;
const meal = (daysAgo: number, food: string, allergen = "None"): LogMeal => ({ id: `a${++ids}`, occurred_at: fromLocalInput(`${addDays(TODAY, -daysAgo)}T12:00`, TZ), payload: { food, new_food: "No", allergen, reaction: "None" } });
const ROWS = [meal(6, "Yoghurt", "Milk"), meal(7, "Banana"), meal(8, "Avocado"), meal(9, "Carrot")];
const PLAN = { v: 1, days: { [day(1)]: [{ food: "Banana" }], [day(2)]: [{ food: "Carrot" }] } };

function summaryOf(more: Record<string, unknown> = {}): HomeSummary {
  return {
    ok: true,
    types: [{ id: MEAL_TYPE, key: "meal", module_id: "lana", fields: [{ key: "allergen", options: OPTIONS }] }],
    last: { "lana.meal": { occurred_at: ROWS[0].occurred_at } },
    subject: { id: LANA, module_id: "lana", name: "Lana", birth_date: BIRTH, settings: { meal_plan: PLAN }, profile: { allergies: "" }, ...more },
  } as unknown as HomeSummary;
}

/** The state the flow builds from the stand-in database, to number a stand-in answer by. */
const STATE = askState({
  today: TODAY,
  tz: TZ,
  ageDays: AGE,
  log: foodLog(ROWS, [], OPTIONS, TODAY, TZ, Date.now(), { complete: true }),
  plan: readPlan({ meal_plan: PLAN }, TODAY, { recipeRows: true }),
  ideas: recipesFor(guideBand(AGE)!, OPTIONS),
  allergens: OPTIONS,
  cardAllergies: "",
});
const n = (food: string) => STATE.options.find((o) => o.meal.food === food)!.n;
const SWAP = JSON.stringify({ days: [{ d: 2, meals: [n("Avocado")] }], met: 1 });

type Event = string;
type DbOver = { summary?: HomeSummary | null; reserve?: Record<string, unknown> };

/** A stand-in Supabase: every rpc and table read is logged, in order. */
function standInDb(events: Event[], over: DbOver = {}) {
  const audits: Record<string, unknown>[] = [];
  const db = {
    async rpc(name: string, args?: Record<string, unknown>) {
      events.push(`rpc:${name}`);
      if (name === "home_summary") {
        assert.deepEqual(args, { p_subject_id: LANA }, "the child is named, never the first child");
        return { data: over.summary === undefined ? summaryOf() : over.summary, error: null };
      }
      if (name === "assistant_reserve") return { data: over.reserve ?? { ok: true, reserved: true, home_calls: 1, member_calls: 1, home_limit: 40, member_limit: 20, total_calls: 1, platform: true }, error: null };
      if (name === "assistant_audit") {
        audits.push(args ?? {});
        return { data: { ok: true }, error: null };
      }
      throw new Error(`unexpected rpc ${name}`);
    },
    from(table: string) {
      events.push(`from:${table}`);
      assert.equal(table, "care_entries");
      const q = {
        select: () => q,
        eq: () => q,
        is: () => q,
        neq: () => q,
        order: () => q,
        limit: () => q,
        then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve({ data: ROWS, error: null }).then(ok, bad),
      };
      return q;
    },
  };
  return { db, audits };
}

type Reply = { stop_reason: string | null; text?: string; throws?: Error };
type Sent = { params: Record<string, unknown>; opts: Record<string, unknown> };

/** A stand-in model client: counts its requests and answers as told. */
function standInClient(events: Event[], reply: Reply) {
  const sent: Sent[] = [];
  const ai = {
    messages: {
      async create(params: Record<string, unknown>, opts: Record<string, unknown>) {
        events.push("create");
        sent.push({ params, opts });
        if (reply.throws) throw reply.throws;
        return {
          id: "msg_stand_in",
          model: "stand-in-model-answered",
          stop_reason: reply.stop_reason,
          content: reply.text === undefined ? [] : [{ type: "text", text: reply.text }],
          usage: { input_tokens: 2500, output_tokens: 120 },
        };
      },
    },
  };
  return { ai, sent };
}

async function tap(o: { reply?: Reply; db?: DbOver; me?: Me; child?: unknown; wish?: unknown } = {}) {
  const events: Event[] = [];
  const { db, audits } = standInDb(events, o.db);
  const { ai, sent } = standInClient(events, o.reply ?? { stop_reason: "end_turn", text: SWAP });
  const res = await run.askPlanChange(db as never, o.me ?? member(), { child: "child" in o ? o.child : LANA, wish: o.wish ?? WISH }, undefined, ai as never);
  return { res, events, audits, sent };
}

const NOTES: string[] = [ASK_NOTES.nothing, ASK_NOTES.failed, ASK_NOTES.cancelled, ASK_NOTES.cut, ASK_NOTES.declined, ASK_NOTES.stopped, ASK_NOTES.noText, ASK_NOTES.unreadable, ...Object.values(ASK_NOTES.refused)];
const USAGE_KEYS = new Set([...Object.keys(routeUsage(pickModel({ kind: "meal_plan" }))), "model", "input_tokens", "output_tokens", "ms"]);

/** One audit row, with a fixed note, the wish, and nothing of the answer but its counts. */
function oneRow(audits: Record<string, unknown>[], note: string, tokens: [number, number]) {
  assert.equal(audits.length, 1, "one audit row per call");
  const row = audits[0];
  assert.deepEqual(Object.keys(row).sort(), ["p_answer", "p_kind", "p_question", "p_usage"]);
  assert.equal(row.p_kind, "meal_plan");
  assert.equal(row.p_question, WISH);
  assert.equal(row.p_answer, note);
  assert.ok(NOTES.includes(note) || /^changed \d+ days?$/.test(note), note);
  const usage = row.p_usage as Record<string, unknown>;
  for (const k of Object.keys(usage)) assert.ok(USAGE_KEYS.has(k), `p_usage.${k}`);
  assert.equal(usage.input_tokens, tokens[0]);
  assert.equal(usage.output_tokens, tokens[1]);
  assert.equal(typeof usage.ms, "number");
  assert.deepEqual({ ...usage, model: undefined, input_tokens: undefined, output_tokens: undefined, ms: undefined }, { ...routeUsage(pickModel({ kind: "meal_plan" })), model: undefined, input_tokens: undefined, output_tokens: undefined, ms: undefined }, "the route as model-route.ts chose it");
  assert.ok(!JSON.stringify(row).includes(MARKER), "the model's words are not kept");
  assert.ok(!JSON.stringify(row).includes("msg_stand_in"));
}

test("a good tap: the reads, the booking, then exactly one request with the routed model and no retry; one row", async () => {
  const { res, events, audits, sent } = await tap();
  assert.equal(res.ok, true, JSON.stringify(res));
  const ok = res as AskOk;
  assert.equal(ok.child, LANA);
  assert.deepEqual(ok.days, [{ date: day(2), was: [{ food: "Carrot" }], now: [{ food: "Avocado" }], isNew: [false] }]);
  assert.deepEqual(events, ["rpc:home_summary", "from:care_entries", "rpc:assistant_reserve", "create", "rpc:assistant_audit"]);
  assert.equal(sent.length, 1);
  const { params, opts } = sent[0];
  const route = pickModel({ kind: "meal_plan" });
  assert.equal(params.model, route.model);
  assert.equal(params.model, "stand-in-model", "ASSISTANT_MODEL, through model-route.ts");
  assert.equal(opts.maxRetries, 0);
  assert.equal(opts.timeout, ASK_TIMEOUT_MS);
  assert.ok(JSON.stringify(params.messages).includes(WISH));
  oneRow(audits, "changed 1 day", [2500, 120]);
  assert.equal((audits[0].p_usage as Record<string, unknown>).model, "stand-in-model-answered", "the model that answered");
});

test("each way an answer can go wrong: still one request, one row with a fixed note, nothing shown", async () => {
  const cases: [Reply, string, string, [number, number]][] = [
    [{ stop_reason: "end_turn", text: `Sure! ${MARKER} Here is a week: Monday avocado.` }, ASK_NOTES.unreadable, "no_answer", [2500, 120]],
    [{ stop_reason: "end_turn", text: `{"days":[{"d":2,"meals":[999]}],"met":1,"x":"${MARKER}"}` }, "", "", [2500, 120]],
    [{ stop_reason: "refusal", text: MARKER }, ASK_NOTES.declined, "no_answer", [2500, 120]],
    [{ stop_reason: "max_tokens", text: `{"days":[{"d":2,"meals":[${MARKER}` }, ASK_NOTES.cut, "no_answer", [2500, 120]],
    [{ stop_reason: "end_turn" }, ASK_NOTES.noText, "no_answer", [2500, 120]],
    [{ stop_reason: null, throws: Object.assign(new Error(`529 overloaded ${MARKER}`), { status: 529 }) }, ASK_NOTES.failed, "failed", [0, 0]],
  ];
  for (const [reply, note, error, tokens] of cases) {
    const { res, events, audits, sent } = await tap({ reply });
    assert.equal(res.ok, false, JSON.stringify(reply));
    assert.equal(sent.length, 1, "one request");
    assert.equal(events.filter((e) => e === "create").length, 1);
    assert.ok(events.indexOf("rpc:assistant_reserve") < events.indexOf("create"), "booked before the call");
    if (error) assert.equal((res as { error: string }).error, error);
    // A malformed answer that reads as JSON is refused or unreadable, never shown.
    const wanted = note || (audits[0]?.p_answer as string);
    assert.ok(wanted === ASK_NOTES.unreadable || wanted.startsWith("refused: ") || wanted === note, wanted);
    oneRow(audits, wanted, tokens);
    assert.ok(!JSON.stringify(res).includes(MARKER), "nor shown");
  }
});

test("refused before the request: the switch, the role, the child, the week, the booking; no request, no row", async () => {
  const cases: [string, Parameters<typeof tap>[0], string, (e: Event[]) => void][] = [
    ["a carer", { me: member("family_carer") }, "not_allowed", (e) => assert.deepEqual(e, [])],
    ["an empty wish", { wish: "  " }, "bad_request", (e) => assert.deepEqual(e, [])],
    ["a child not of this home", { child: OTHER }, "not_available", (e) => assert.deepEqual(e, [])],
    ["no child", { child: undefined }, "not_available", (e) => assert.deepEqual(e, [])],
    ["no summary", { db: { summary: null } }, "not_available", (e) => assert.deepEqual(e, ["rpc:home_summary"])],
    ["a card allergy", { db: { summary: summaryOf({ profile: { allergies: "Peanut" } }) } }, "not_available", (e) => assert.ok(!e.includes("rpc:assistant_reserve"))],
    ["too young for the ideas", { db: { summary: summaryOf({ birth_date: addDays(TODAY, -100) }) } }, "not_available", (e) => assert.ok(!e.includes("rpc:assistant_reserve"))],
    ["no week to change", { db: { summary: summaryOf({ settings: {} }) } }, "not_available", (e) => assert.ok(!e.includes("rpc:assistant_reserve"))],
    ["the day's turns are spent", { db: { reserve: { ok: true, reserved: false, home_calls: 40, member_calls: 20, home_limit: 40, member_limit: 20, total_calls: 40, platform: true } } }, "limit", (e) => assert.equal(e.at(-1), "rpc:assistant_reserve")],
  ];
  for (const [name, o, error, events] of cases) {
    const r = await tap(o);
    assert.equal(r.res.ok, false, name);
    assert.equal((r.res as { error: string }).error, error, name);
    if (error === "not_available") assert.equal((r.res as { message: string }).message, ASK_NOT_HERE, name);
    assert.equal(r.sent.length, 0, `${name}: no request`);
    assert.equal(r.audits.length, 0, `${name}: no row`);
    events(r.events);
  }
});

test("MEAL_IDEAS off, or for a carer under 'all' as a non-parent: nothing read, nothing sent", async () => {
  for (const v of [undefined, "", "off", "yes"]) {
    if (v === undefined) delete process.env.MEAL_IDEAS;
    else process.env.MEAL_IDEAS = v;
    const r = await tap();
    assert.deepEqual(r.res, { ok: false, error: "not_available", message: ASK_NOT_HERE }, String(v));
    assert.deepEqual(r.events, [], String(v));
  }
  process.env.MEAL_IDEAS = "all";
  const carer = await tap({ me: member("family_carer") });
  assert.equal((carer.res as { error: string }).error, "not_allowed");
  assert.equal(carer.sent.length, 0);
  process.env.MEAL_IDEAS = "parents";
});

test("no key and no federation: refused before any read", async () => {
  const key = process.env.ANTHROPIC_API_SECRET_KEY;
  delete process.env.ANTHROPIC_API_SECRET_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  try {
    const r = await tap();
    assert.equal((r.res as { error: string }).error, "not_configured");
    assert.deepEqual(r.events, []);
  } finally {
    process.env.ANTHROPIC_API_SECRET_KEY = key;
    process.env.ANTHROPIC_API_KEY = key;
  }
});

test("the route's own client: no retry, its own timeout, and an overloaded answer is one request, not three", async () => {
  const hits: string[] = [];
  const client = run.newAskClient({
    fetch: (async (url: string | URL | Request) => {
      hits.push(String(url instanceof Request ? url.url : url));
      return new Response(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }), { status: 529, headers: { "content-type": "application/json" } });
    }) as typeof fetch,
  });
  assert.equal(client.maxRetries, 0);
  assert.equal(client.timeout, ASK_TIMEOUT_MS);
  const events: Event[] = [];
  const { db, audits } = standInDb(events);
  const res = await run.askPlanChange(db as never, member(), { child: LANA, wish: WISH }, undefined, client);
  assert.equal(hits.length, 1, "one request, no retry");
  assert.ok(hits[0].startsWith("http://127.0.0.1:9/"), hits[0]);
  assert.deepEqual(res, { ok: false, error: "failed", message: "The assistant is overloaded right now. Try again in a minute." });
  oneRow(audits, ASK_NOTES.failed, [0, 0]);
});
