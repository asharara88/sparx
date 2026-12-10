/**
 * "Change the week": the checks that run only on the phone (lib/food/ask-take.ts), and that the
 * sheet, the plan and the button still call them where a lost guard would save the wrong days.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { answerUse, dayHolds, NEW_DAY, sameMeals, sheetLoadFailed, stillAsAsked, undoRead } from "./ask-take.ts";
import type { PlanMeal } from "./plan.ts";
import { todayYmd } from "../time.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const TZ = "Asia/Dubai";
const CHILD = "11111111-1111-4111-8111-111111111111";

test("an answer made before the home's midnight is not used after it: its tomorrow is today", () => {
  // Asked at 23:50 on 2 December (Dubai): the helper changes tomorrow, 3 December (d=1).
  const answer = { child: CHILD, today: "2026-12-02", days: [{ date: "2026-12-03" }] };
  const before = todayYmd(TZ, new Date("2026-12-02T19:50:00Z"));
  const after = todayYmd(TZ, new Date("2026-12-02T20:05:00Z"));
  assert.equal(before, "2026-12-02");
  assert.equal(after, "2026-12-03");
  assert.equal(answerUse(answer, CHILD, before), "ok");
  // Ten minutes later the changed day is today, which the helper never changes: refused, nothing saved.
  assert.equal(answer.days[0].date, after);
  assert.equal(answerUse(answer, CHILD, after), "new_day");
});

test("a save that reaches the home's midnight while the plan is read is not sent: its tomorrow is today", () => {
  // Answer made on 2 December (Dubai), changing the 3rd and 4th. "Use these days" at 23:59:58 passes answerUse;
  // the plan is read again (up to 10 s) and the clock is looked at once more before the save goes.
  const answer = { child: CHILD, today: "2026-12-02" };
  const dates = ["2026-12-03", "2026-12-04"];
  const tap = todayYmd(TZ, new Date("2026-12-02T19:59:58Z"));
  const afterRead = todayYmd(TZ, new Date("2026-12-02T20:00:05Z"));
  assert.equal(answerUse(answer, CHILD, tap), "ok");
  assert.equal(dayHolds(answer.today, dates, tap), true);
  assert.equal(dayHolds(answer.today, dates, afterRead), false);
  // Any day at or before today is never saved, whatever the answer says it was made on.
  assert.equal(dayHolds("2026-12-02", ["2026-12-02"], "2026-12-02"), false);
  assert.equal(dayHolds("2026-12-02", ["2026-12-03", "2026-12-01"], "2026-12-02"), false);
  assert.equal(NEW_DAY, "A new day has started. Ask again.");
});

test("an Undo, a change or an open sheet of one child never outlives a refresh that brings another", () => {
  const page = read("app/(app)/baby/meals/plan/page.tsx");
  assert.match(page, /<MealPlanWeek key=\{summary\.subject\.id\} /);
  const week = read("components/MealPlanWeek.tsx");
  // The Undo carries the child it was saved for, and is drawn and saved only for that child.
  assert.match(week, /setUndo\(\{ subject: child, days: was,/);
  assert.match(week, /const undoHere = undo && undo\.subject === subject\.id \? undo : null;/);
  const putBack = week.slice(week.indexOf("const putBack"), week.indexOf("const offered"));
  assert.match(putBack, /^const putBack = \(\) => \{\s*if \(!undoHere\) return;/);
  assert.doesNotMatch(putBack, /\bundo\./);
  assert.match(week, /\{undoHere && !refused && \(/);
  assert.doesNotMatch(week, /\{undo && !refused/);
});

test("Change the week's save looks at the day again after the plan is read, and sends it for the database to check", () => {
  const sheet = read("components/MealPlanAskSheet.tsx");
  assert.match(sheet, /onTake\(answer\.days, answer\.today\)/);
  const button = read("components/MealPlanAsk.tsx");
  assert.match(button, /void onTake\(days, asOf\)/);
  const week = read("components/MealPlanWeek.tsx");
  const check = week.slice(week.indexOf("async function check("), week.indexOf("async function store("));
  const read_ = check.indexOf("await planNow(");
  const day = check.indexOf("dayHolds(asOf, Object.keys(next), todayYmd(timezone))");
  const sent = check.indexOf("return send(");
  assert.ok(read_ > 0 && day > read_ && sent > day, "the day is looked at after the reading and before the save");
  assert.match(check, /return send\([^;]*, asOf\);/);
  assert.match(week, /p_read: read, \.\.\.\(asOf \? \{ p_today: asOf \} : \{\}\)/);
  assert.match(week, /res\?\.error === "new_day"\) return \{ message: NEW_DAY \}/);
  assert.match(week, /before\.find\(\(b\) => b\.message\) \?\? check\(next, seen, changed, asOf\)/);
  const take = week.slice(week.indexOf("const take = async"), week.indexOf("const putBack"));
  assert.match(take, /WEEK_CHANGED, asOf\)\) setUndo/);
  // Only Change the week sends a day: a tap in the day's sheet, Fill the week and Undo do not.
  assert.equal((week.match(/WEEK_CHANGED, asOf\)/g) ?? []).length, 1);
  const migration = readFileSync(join(ROOT, "supabase", "migrations", "20261010007170_meal_plan_today.sql"), "utf8");
  assert.match(migration, /p_today text default null/);
  assert.match(migration, /'new_day', 'message', 'A new day has started\. Ask again\.'/);
});

test("an answer about another child is refused, before the day is looked at", () => {
  assert.equal(answerUse({ child: "22222222-2222-4222-8222-222222222222", today: "2026-12-02" }, CHILD, "2026-12-02"), "other_child");
  assert.equal(answerUse({ child: "22222222-2222-4222-8222-222222222222", today: "2026-12-01" }, CHILD, "2026-12-02"), "other_child");
  assert.equal(answerUse({ child: CHILD, today: "2026-12-02" }, CHILD, "2026-12-02"), "ok");
});

test("Use these days saves only while each changed day is still as the answer read it", () => {
  const pear: PlanMeal = { food: "Pear" };
  const rice: PlanMeal = { food: "Rice", recipe: "r1" };
  const shown = { "2026-12-03": [pear], "2026-12-04": [], "2026-12-05": [rice] };
  assert.equal(stillAsAsked([{ date: "2026-12-03", was: [{ food: " Pear " }] }, { date: "2026-12-04", was: [] }], shown), true);
  // Planned on another phone since the answer: "The week changed. Look again.", no save.
  assert.equal(stillAsAsked([{ date: "2026-12-04", was: [] }], { ...shown, "2026-12-04": [{ food: "Banana" }] }), false);
  assert.equal(stillAsAsked([{ date: "2026-12-03", was: [pear] }], { ...shown, "2026-12-03": [] }), false);
  // A day no longer on screen (the week moved on) is not saved either.
  assert.equal(stillAsAsked([{ date: "2026-12-10", was: [] }], shown), false);
  // An idea, an allergen or a meal word that differs is a different day.
  assert.equal(stillAsAsked([{ date: "2026-12-05", was: [{ food: "Rice" }] }], shown), false);
  assert.equal(sameMeals([{ food: "Egg", allergen: "Egg" }], [{ food: "Egg" }]), false);
  assert.equal(sameMeals([{ food: "Egg", which: "Lunch" }], [{ food: "Egg", which: "Dinner" }]), false);
  assert.equal(sameMeals([pear, rice], [rice, pear]), false);
});

test("a sheet that does not load says why, and a second failure loads the page again", () => {
  assert.deepEqual(sheetLoadFailed(false, false), { line: "No connection." });
  assert.deepEqual(sheetLoadFailed(false, true), { line: "No connection." });
  assert.deepEqual(sheetLoadFailed(true, false), { line: "Could not open. Try again." });
  assert.equal(sheetLoadFailed(true, true), "reload");
});

test("the sheet, the plan and the button still call the phone's checks", () => {
  const sheet = read("components/MealPlanAskSheet.tsx");
  // On the answer, and again on "Use these days" (the day may turn while the sheet is open).
  assert.equal((sheet.match(/answerUse\(/g) ?? []).length, 2);
  assert.match(sheet, /"other_child"\) return setLine\(ASK_NOT_HERE\)/);
  assert.match(sheet, /const use = \(\) => \{\s*if \(!answer\) return;[\s\S]*?answerUse\(answer, ask\.child, todayYmd\(timezone\)\) !== "ok"\) return setTurned\(true\);\s*onTake\(/);
  const week = read("components/MealPlanWeek.tsx");
  // `take` checks the days on screen before it stores anything.
  const take = week.slice(week.indexOf("const take = async"), week.indexOf("const putBack"));
  assert.ok(take.indexOf("stillAsAsked(asked, shown)") > 0 && take.indexOf("stillAsAsked(asked, shown)") < take.indexOf("store("), "stillAsAsked before store");
  // "Week changed. Undo" is brought into view, as the refusal is.
  assert.match(week, /if \(undo\) undoLine\.current\?\.scrollIntoView/);
  assert.match(week, /ref=\{undoLine\} role="status"/);
  const button = read("components/MealPlanAsk.tsx");
  assert.doesNotMatch(button, /\.catch\(\(\) => undefined\)/);
  assert.match(button, /sheetLoadFailed\(/);
  assert.match(button, /role="alert"/);
});

test("Undo reads the days as it saved them, and never puts back over a change another phone made", () => {
  const m = (food: string): PlanMeal => ({ food } as PlanMeal);
  const saved = { "2026-12-11": [m("Lentils")], "2026-12-12": [m("Banana")] };
  const undo = { saved };
  // Nothing changed since the save: Undo sends the saved days as what it read.
  assert.deepEqual(undoRead(undo, { ...saved, "2026-12-13": [m("Pear")] }), saved);
  // A refresh brought the other parent's change of a saved day: nothing to undo, nothing sent.
  assert.equal(undoRead(undo, { "2026-12-11": [m("Chicken")], "2026-12-12": [m("Banana")] }), null);
  // A saved day no longer on screen: the same.
  assert.equal(undoRead(undo, { "2026-12-12": [m("Banana")] }), null);
  // The page sends what undoRead gives, never the days on screen.
  const week = read("components/MealPlanWeek.tsx");
  const putBack = week.slice(week.indexOf("const putBack"), week.indexOf("const offered"));
  assert.match(putBack, /const read = undoRead\(undoHere, shownWeek\(\)\);/);
  assert.match(putBack, /void store\(undoHere\.days, read, WEEK_CHANGED\);/);
});
