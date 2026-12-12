/**
 * The helper knows the week's planned meals: its calendar tool returns them as the Calendar
 * shows them (lib/food/calendar-meals.ts), only for days in the plan's week, only for a child
 * this person may view, and never on the simple screen. The database is a stand-in of this
 * file's own; the helper's files load through the golden test's resolve hook.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Me } from "../types.ts";

register("../fixtures/golden-resolve.mjs", import.meta.url);
const tools = await import("./tools.ts");

const TZ = "Asia/Dubai";
const NOW = new Date("2026-12-12T08:00:00Z"); // 12:00 in Dubai
const TODAY = "2026-12-12";
const ALL = { view: true, add: true, edit: true, delete: true };
const NONE = { view: false, add: false, edit: false, delete: false };
const born = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString().slice(0, 10);
const KID = { id: "00000000-0000-4000-8000-0000000000c1", name: "Noor" };

const TYPE = (key: string, label: string, i: number) => ({ id: `lana.${key}`, module_id: "lana", key, label, icon: "", sort: i, has_end: false, due_after_min: null, fields: [], is_active: true });
const TYPES = [TYPE("feed", "Feed", 1), TYPE("diaper", "Diaper", 2), TYPE("meal", "Meal", 3)];
const PLAN = { v: 1, days: { "2026-12-13": [{ food: "Mashed sweet potato" }], "2026-12-20": [{ food: "Too far ahead" }] } };

function meOf(opts: { lana?: typeof ALL; simple?: boolean } = {}): Me {
  return {
    ok: true,
    member: { id: "m1", user_id: "u1", email: null, display_name: "Sam", role_id: "admin", birth_date: null, relationship: "Parent", is_active: true, breastfeeds: false, lang: "en", simple_mode: !!opts.simple },
    role: { id: "admin", label: "Admin", description: null, sort: 1 },
    permissions: { members: ALL, lana: opts.lana ?? ALL, calendar: ALL, assistant: ALL },
    presence: null,
    work_days: [],
    household: { id: "h1", name: "Our home", timezone: TZ, currency: "AED", notes: null, milk_target_ml: 400, hidden_modules: [] },
    subjects: [{ id: KID.id, module_id: "lana", name: KID.name, kind: "child", sex: "Girl", names: {}, birth_date: born(240), night_from: "19:00", night_to: "07:00" }],
  } as unknown as Me;
}

function clientOf(calls: string[], summary: unknown): SupabaseClient {
  const answer = (data: unknown) => {
    const p = Promise.resolve({ data, error: null });
    return Object.assign(p, { abortSignal: () => p });
  };
  const tables: Record<string, unknown[]> = {
    care_subjects: [{ id: KID.id, name: KID.name, module_id: "lana", kind: "child", birth_date: born(240), profile: { sex: "Girl" } }],
    care_entry_types: TYPES,
    members: [{ id: "m1", display_name: "Sam", routine: null, role_id: "admin", relationship: "Parent" }],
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
  const answers: Record<string, unknown> = {
    calendar_list: { ok: true, events: [{ id: "e1", date: "2026-12-13", all_day: true, title: "Swimming", kind: "event", repeat: "none" }], days: [] },
    home_summary: summary,
  };
  const rpc = (name: string) => {
    calls.push(name);
    return answer(answers[name] ?? null);
  };
  return { from, rpc } as unknown as SupabaseClient;
}

const SUMMARY = {
  ok: true,
  today: TODAY,
  timezone: TZ,
  subject: { id: KID.id, name: KID.name, birth_date: born(240), settings: { meal_plan: PLAN } },
  custody: null,
  types: TYPES,
  ongoing: [],
  last: {},
  today_counts: {},
  today_entries: [],
};

async function calendar(input: Record<string, unknown>, opts: { lana?: typeof ALL; simple?: boolean; summary?: unknown } = {}) {
  const calls: string[] = [];
  const ctx = await tools.loadContext(clientOf(calls, "summary" in opts ? opts.summary : SUMMARY), meOf(opts), NOW);
  calls.length = 0;
  const tool = tools.buildTools(ctx).find((t) => t.def.name === "calendar");
  assert.ok(tool, "the helper has calendar");
  return { out: (await tool.run(input, ctx)) as Record<string, unknown>, calls };
}

test("the calendar tool says it knows planned meals", async () => {
  const ctx = await tools.loadContext(clientOf([], SUMMARY), meOf(), NOW);
  const tool = tools.buildTools(ctx).find((t) => t.def.name === "calendar");
  assert.match(String(tool?.def.description), /meals planned/);
});

test("tomorrow's planned meal comes back with the events, in the plan's own words", async () => {
  const { out, calls } = await calendar({ from: "2026-12-13", to: "2026-12-13" });
  assert.equal((out.events as unknown[]).length, 1);
  const meals = out.meals as { child: string; date: string; meals: string[] }[];
  assert.equal(meals.length, 1);
  assert.equal(meals[0].child, "Noor");
  assert.equal(meals[0].date, "2026-12-13");
  assert.ok(meals[0].meals.some((m) => /sweet potato/i.test(m)), meals[0].meals.join(" | "));
  assert.deepEqual(calls.sort(), ["calendar_list", "home_summary"]);
});

test("a range past the plan's week reads no child and says no meals", async () => {
  const { out, calls } = await calendar({ from: "2026-12-20", to: "2026-12-25" });
  assert.equal(out.meals, undefined, "a day past the plan's seven is not read, even with a meal stored");
  assert.deepEqual(calls, ["calendar_list"]);
});

test("someone who may not view the child, or on the simple screen, gets no meals and no extra read", async () => {
  for (const opts of [{ lana: NONE }, { simple: true }]) {
    const { out, calls } = await calendar({ from: TODAY, to: "2026-12-14" }, opts);
    assert.equal(out.meals, undefined, JSON.stringify(opts));
    assert.deepEqual(calls, ["calendar_list"], JSON.stringify(opts));
  }
});

test("a summary that failed or has no types plans nothing, and the events still come back", async () => {
  for (const summary of [{ ok: false, error: "x" }, { ...SUMMARY, types: undefined }, null]) {
    const { out } = await calendar({ from: TODAY, to: "2026-12-14" }, { summary });
    assert.equal(out.meals, undefined);
    assert.equal((out.events as unknown[]).length, 1);
  }
});
