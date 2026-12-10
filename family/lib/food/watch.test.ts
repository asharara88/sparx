/**
 * The new-food watch (lib/food/watch.ts): what starts a watch and on which food, its checks and
 * which a tick covers, its states, and the words it makes. The home is in Dubai (UTC+4); today
 * is Thursday 10 December 2026 unless a test says otherwise.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { foodLog, type LogMeal } from "./log.ts";
import { addDays, fromLocalInput } from "../time.ts";
import {
  checksOf, foodParts, foodsWords, homeLine, isWatched, mealsLine, newParts, nextNewFood, pickWatch, readWatch, samePart,
  signMealId, strictAfterSign, watchesOf, widenHolds, type StoredWatch, type Watch,
} from "./watch.ts";
import { keepPending, pendingSigns, dropPending, type PendingSign } from "./watch-pending.ts";

const TZ = "Asia/Dubai";
const TODAY = "2026-12-10";
const OPTIONS = ["None", "Egg", "Peanut", "Milk", "Wheat", "Fish", "Sesame", "Tree nuts", "Soy", "Shellfish"];
let ids = 0;
const at = (day: number, hhmm = "12:00", tz = TZ) => fromLocalInput(`${addDays(TODAY, day)}T${hhmm}`, tz);
const meal = (day: number, hhmm: string, payload: Record<string, unknown>, tz = TZ): LogMeal => ({ id: `w${++ids}`, occurred_at: at(day, hhmm, tz), payload: { allergen: "None", reaction: "None", ...payload } });
const logAt = (meals: LogMeal[], now: number) => foodLog(meals, [], OPTIONS, TODAY, TZ, now, { complete: true });
const EMPTY: StoredWatch = { v: 1, since: null, active: {}, watched: [] };
const watches = (meals: LogMeal[], now: number, stored: StoredWatch = EMPTY, opts: { cardWords?: string[]; firstBirthday?: string | null } = {}) =>
  watchesOf(logAt(meals, now), stored, "kid", TODAY, TZ, now, opts);
const tickOn = (m: LogMeal, ...ticks: string[]): StoredWatch["active"] => ({ [m.id]: { ticks, signs: [] } });

test("foodParts: a food in parts, the drop words and digits out, accents and Arabic kept", () => {
  const cases: [string, string[]][] = [
    ["Zucchini", ["zucchini"]], ["zucchini puree", ["zucchini"]], ["Zucchini and carrot", ["zucchini", "carrot"]],
    ["Chicken, rice and zucchini mash", ["chicken", "rice", "zucchini"]], ["Hard-boiled egg and avocado mash", ["egg", "avocado"]],
    ["Plain yoghurt with mashed pear", ["yoghurt", "pear"]], ["Sweet-potato", ["sweet potato"]], ["Fish sticks", ["fish sticks"]],
    ["Home-made hummus", ["hummus"]], ["Rice 50 g", ["rice"]], ["Crème fraîche", ["crème fraîche"]],
    ["Zucchini (first time)", ["zucchini"]], ["Zucchini 2nd try", ["zucchini"]], ["Mash", ["mash"]], ["🥒", ["🥒"]], ["", []],
  ];
  for (const [food, parts] of cases) assert.deepEqual(foodParts(food), parts, food);
  assert.equal(foodParts("كوسا مع جزر").length, 2, "the Arabic \"with\" splits");
});

test("samePart: one word give or take its ending, as many words", () => {
  assert.ok(samePart("zucchinis", "zucchini"));
  assert.ok(!samePart("sweet potato", "potato"));
  assert.ok(!samePart("courgette", "zucchini"));
});

test("newParts: the parts in no eaten meal; a refused meal is not eaten; nothing without the whole log", () => {
  const now = Date.parse(at(0));
  const l = logAt([meal(-3, "08:00", { food: "Zucchini" })], now);
  assert.deepEqual(newParts("zucchini and pear", l), ["pear"]);
  assert.deepEqual(newParts("Zucchini puree", l), []);
  const refused = logAt([meal(-3, "08:00", { food: "Zucchini", went: "Refused" })], now);
  assert.deepEqual(newParts("Zucchini", refused), ["zucchini"]);
  assert.deepEqual(newParts("Zucchini", { foods: [], allergens: [], reactions: [], meals: 0, complete: false }), []);
  assert.deepEqual(newParts("Zucchini", { ...l, facts: undefined }), [], "a log without its meals starts nothing");
});

test("checksOf: 2 hours after, 18:00 on day 1 for a meal by 14:00, 18:00 on days 2 and 3", () => {
  const c = checksOf(at(0, "07:40"), TZ);
  assert.deepEqual(c.map((x) => x.id), ["2h", "ev1", "d2", "d3"]);
  assert.deepEqual(c.map((x) => x.opensAt), ["2026-12-10T05:40:00.000Z", "2026-12-10T14:00:00.000Z", "2026-12-11T14:00:00.000Z", "2026-12-12T14:00:00.000Z"]);
  assert.ok(checksOf(at(0, "14:00"), TZ).some((x) => x.id === "ev1"));
  assert.ok(!checksOf(at(0, "14:01"), TZ).some((x) => x.id === "ev1") && !checksOf(at(0, "15:00"), TZ).some((x) => x.id === "ev1"));
  const late = checksOf(at(0, "23:30"), TZ);
  assert.equal(late[0].opensAt, "2026-12-10T21:30:00.000Z", "01:30 on day 2");
  assert.equal(late[1].id, "d2", "day 2's check is still the meal's day 2");
  const ny = checksOf(at(0, "07:40", "America/New_York"), "America/New_York");
  assert.equal(ny[1].opensAt, "2026-12-10T23:00:00.000Z", "18:00 in New York");
});

test("the demo's banana: running on day 2, the first two checks open; Home and Meals say so", () => {
  const banana = meal(-1, "07:40", { food: "Banana" });
  const now = Date.parse(at(0, "10:00"));
  const [w] = watches([banana], now);
  assert.equal(w.state, "running");
  assert.equal(w.day, 2);
  assert.equal(homeLine(w, now), "Banana · check due");
  assert.equal(mealsLine(w, now), "Watching banana · day 2 of 3");
});

test("coverage: a tick covers the checks opened in the 24 hours before it; the first tick ever covers all before it", () => {
  const z = meal(-2, "07:40", { food: "Zucchini" });
  const now = Date.parse(at(0, "20:00"));
  const one = watches([z], now, { ...EMPTY, since: at(-3), active: tickOn(z, at(-2, "19:00")) })[0];
  assert.deepEqual(one.checks.filter((c) => c.covered).map((c) => c.id), ["2h", "ev1"]);
  const d3 = watches([z], now, { ...EMPTY, since: at(-3), active: tickOn(z, at(0, "19:00")) })[0];
  assert.deepEqual(d3.checks.filter((c) => c.covered).map((c) => c.id), ["d3"], "a tick on day 3 alone covers day 3's check");
  assert.ok(d3.checks.some((c) => c.missed), "with `since` before the meal, the others were missed");
  const first = watches([z], now, { ...EMPTY, since: at(0, "19:00"), active: tickOn(z, at(0, "19:00")) })[0];
  assert.ok(first.checks.every((c) => c.covered), "the first tick ever covers every check before it");
});

test("ready after day 3 with every check covered; not with a reaction on any meal of the food; marked: isWatched", () => {
  const b = meal(-3, "07:40", { food: "Banana" });
  const now = Date.parse(at(0, "10:00"));
  const stored = { ...EMPTY, since: at(-4), active: tickOn(b, at(-3, "19:00"), at(-2, "19:00"), at(-1, "19:00")) };
  const [w] = watches([b], now, stored);
  assert.equal(w.state, "ready");
  assert.equal(mealsLine(w, now), "Banana: watched 3 days, nothing logged");
  const old = meal(-30, "08:00", { food: "Banana", reaction: "Rash" });
  assert.notEqual(watches([old, b], now, stored).find((x) => x.id === b.id)?.state, "ready", "a reaction on record on a banana meal");
  const marked = { ...stored, watched: ["banana"] };
  assert.ok(isWatched("Banana", marked, logAt([b], now), []));
  assert.ok(!isWatched("Banana", marked, logAt([b], now), ["banana"]), "the health card names it");
});

test("seen: a rash in the window; the next new food waits 3 days after it", () => {
  const b = meal(-2, "07:40", { food: "Banana" });
  const r = meal(-1, "12:00", { food: "Rice", reaction: "Rash" });
  const now = Date.parse(at(0, "10:00"));
  const ws = watches([b, r], now);
  const w = ws.find((x) => x.id === b.id)!;
  assert.equal(w.state, "seen");
  const next = nextNewFood(ws, TODAY, TZ);
  assert.equal(next.day, addDays(TODAY, 2), "the rash's day + 3");
  assert.ok(next.afterReaction);
});

test("the overlapping carrot: a sign seen today lands on the newest running watch; both are seen; both are held", () => {
  const z = meal(-2, "07:40", { food: "Zucchini" });
  const c = meal(-1, "12:00", { food: "Carrot" });
  const now = Date.parse(at(0, "10:00"));
  const before = watches([z, c], now);
  assert.equal(signMealId(before), c.id);
  const signed = { ...c, payload: { ...c.payload, reaction: "Rash", reaction_seen: { at: at(0, "09:00"), signs: 1 } } };
  const l = logAt([z, signed], now);
  const ws = watchesOf(l, EMPTY, "kid", TODAY, TZ, now);
  assert.ok(ws.every((w) => w.state === "seen"), "both");
  const wide = widenHolds(l, ws);
  const also = wide.reactions[0].also.map((m) => m.food);
  assert.ok(also.includes("Zucchini"), "zucchini is held with the carrot");
});

test("lapsed: no tick and day 3 over; ready and not marked after day 7", () => {
  const z = meal(-4, "07:40", { food: "Zucchini" });
  const now = Date.parse(at(0, "10:00"));
  assert.equal(watches([z], now)[0].state, "lapsed");
});

test("two new foods in one meal: one watch of two, twoNew; zucchini then carrot: two watches that overlap", () => {
  const now = Date.parse(at(0, "10:00"));
  const [w] = watches([meal(-1, "08:00", { food: "Zucchini and carrot" })], now);
  assert.deepEqual(w.foods, ["zucchini", "carrot"]);
  assert.ok(w.twoNew);
  const ws = watches([meal(-2, "08:00", { food: "Zucchini" }), meal(0, "08:00", { food: "Carrot" })], now);
  assert.equal(ws.length, 2);
  assert.ok(ws.every((x) => x.overlaps));
  const refused = watches([meal(-1, "08:00", { food: "Pear", went: "Refused" })], now);
  assert.equal(refused.length, 0, "a refused pear starts no watch");
  const loose = watches([meal(-1, "08:00", { food: "Pear", tummy: "Loose stool" })], now);
  assert.equal(loose[0].state, "running", "tummy is not a reaction");
});

test("age: a meal on or after her first birthday starts none; with no birth date it does", () => {
  const now = Date.parse(at(0, "10:00"));
  assert.equal(watches([meal(-1, "08:00", { food: "Pear" })], now, EMPTY, { firstBirthday: addDays(TODAY, -1) }).length, 0);
  assert.equal(watches([meal(-1, "08:00", { food: "Pear" })], now, EMPTY, { firstBirthday: null }).length, 1);
  assert.equal(watches([meal(-1, "08:00", { food: "Pear" })], now, EMPTY, { firstBirthday: TODAY }).length, 1, "the day before the birthday");
});

test("isWatched: every part watched; a rash on a zucchini meal: no", () => {
  const now = Date.parse(at(0));
  const stored = { ...EMPTY, watched: ["zucchini", "carrot"] };
  const l = logAt([meal(-10, "08:00", { food: "Zucchini" }), meal(-9, "08:00", { food: "Carrot" })], now);
  assert.ok(isWatched("Zucchini and carrot mash", stored, l, []));
  assert.ok(!isWatched("zucchini and pear", stored, l, []));
  const rash = logAt([meal(-10, "08:00", { food: "Zucchini", reaction: "Rash" })], now);
  assert.ok(!isWatched("Zucchini", stored, rash, []));
});

test("pickWatch and strictAfterSign", () => {
  const z = meal(-2, "07:40", { food: "Zucchini" });
  const c = meal(0, "07:00", { food: "Carrot" });
  const now = Date.parse(at(0, "10:00"));
  const ws = watches([z, c], now);
  const picked = pickWatch(ws, "home", now);
  assert.ok(picked, "a running watch is picked");
  const w = ws.find((x) => x.id === c.id)!;
  const sign = (short: string, t: string) => ({ at: t, saved: t, by: "m", short, value: null, line: "" });
  const s = (list: ReturnType<typeof sign>[]): StoredWatch => ({ ...EMPTY, active: { [c.id]: { ticks: [], signs: list } } });
  assert.ok(strictAfterSign(w, s([sign("rash", at(0, "08:00"))])), "rash an hour after the meal");
  assert.ok(!strictAfterSign(w, s([sign("rash", at(0, "10:00"))])), "rash three hours after");
  assert.ok(strictAfterSign(w, s([sign("eczema", at(0, "09:00")), sign("being sick", at(0, "09:40"))])), "two different signs 40 minutes apart");
  assert.ok(!strictAfterSign(w, s([sign("rash", at(0, "09:30")), sign("rash", at(0, "10:00"))])), "two rashes are one sign");
});

test("readWatch: anything not as written reads as empty, item by item", () => {
  for (const v of [null, {}, { food_watch: 3 }, { food_watch: { active: [], watched: "x" } }]) assert.deepEqual(readWatch(v), EMPTY);
  const r = readWatch({ food_watch: { since: "nope", active: { a: { ticks: ["2026-12-10T05:00:00Z", "not a time"], signs: [] } }, watched: ["egg", 3] } });
  assert.deepEqual(r.active.a.ticks, ["2026-12-10T05:00:00Z"]);
  assert.equal(r.since, null);
});

test("words: no 'safe' or its kin, no she or he, Home's lines hold no digit", () => {
  const now = Date.parse(at(0, "10:00"));
  const ws: Watch[] = watches([meal(-1, "07:40", { food: "Banana" }), meal(-2, "08:00", { food: "Zucchini and carrot" })], now);
  const lines = ws.flatMap((w) => [homeLine(w, now), mealsLine(w, now) ?? "", foodsWords(w.foods)]);
  for (const l of lines) {
    assert.ok(!/\b(safe|passed|cleared|tolerated|ok|fine|she|her|he|him|his)\b/i.test(l), l);
  }
  for (const w of ws) assert.ok(!/\d/.test(homeLine(w, now)), "Home's line has no number");
});

test("two children: each reads its own row's ticks", () => {
  const a = meal(-1, "07:40", { food: "Banana" });
  const now = Date.parse(at(0, "10:00"));
  const mine = watches([a], now, { ...EMPTY, since: at(-2), active: tickOn(a, at(-1, "10:00")) })[0];
  const other = watches([a], now, EMPTY)[0];
  assert.notDeepEqual(mine.checks.map((c) => c.covered), other.checks.map((c) => c.covered));
});

test("watch-pending: keep, read, drop; a throwing store reads as empty", () => {
  const data = new Map<string, string>();
  const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; } };
  const p: PendingSign = { mealId: "m1", subjectId: "kid", value: "Rash", short: "rash", row: "w1", at: "2026-12-10T05:00:00Z" };
  keepPending(p, store);
  keepPending({ ...p, value: "Other" }, store);
  assert.deepEqual(pendingSigns("kid", store), [p], "the first is kept");
  assert.deepEqual(pendingSigns("other", store), []);
  dropPending("m1", store);
  assert.deepEqual(pendingSigns("kid", store), []);
  const bad = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); }, removeItem: () => { throw new Error("no"); }, key: () => { throw new Error("no"); }, length: 1 };
  assert.doesNotThrow(() => keepPending(p, bad));
  assert.deepEqual(pendingSigns("kid", bad), []);
});
