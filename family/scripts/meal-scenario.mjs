// The meal loop, end to end (docs/DESIGN.md, "Feeding"): a parent plans the week, whoever feeds
// her logs from the plan, and her foods say what the log holds. In Lana's demo home, as Mido (a
// parent) and Luda (a carer who may log): "This week's plan", Meals and "Lana's foods". The
// Calendar says the same week (`calendarSync`): after a parent plans a day, as the carer, and
// after a parent clears one. Last, two parents and one day: the other parent plans it after the
// page opened, and a tap reads the plan first and saves nothing over her meal; or she plans it
// between that reading and the save, and the database refuses the save (migration 7095). Every
// check prints a line; the script exits 1 if one fails.
//
// Screenshot mode (root CLAUDE.md, "The app") against a production build, where taps work, on a
// throwaway copy of the demo database (the stub, the migrations, 01_test_household.sql and
// demo_data.sql). The scenario plans and logs in it, so every run takes a fresh copy:
//   createdb -T family_shots family_meal
//   FAMILY_LOCAL_DB=family_meal npx next start
//   SCENARIO_DB=family_meal node scripts/meal-scenario.mjs
// Env: SCENARIO_DB, SCENARIO_URL (default http://localhost:3000), SCENARIO_OUT (default
// /tmp/meal-scenario; a screenshot per step).
// The days are the home's own: the day it plans is two days on ("Friday" on a Wednesday). Not to
// be run across the home's midnight.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url); // Playwright: preinstalled in cloud sessions (NODE_PATH); on a laptop, npm i --no-save playwright
const { chromium } = require("playwright");
// The plan's own rules, read from the app's source (Node strips the types; lib/food holds no "@/" import).
const P = await import(pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), "..", "lib/food/plan.ts")).href);

const DB = process.env.SCENARIO_DB ?? "family_meal";
const base = process.env.SCENARIO_URL ?? "http://localhost:3000";
const out = process.env.SCENARIO_OUT ?? "/tmp/meal-scenario";
// The demo home (supabase/tests/01_test_household.sql): a member's id is also the account's.
const MIDO = "00000000-0000-4000-8000-000000000001"; // a parent: an admin of the home
const LUDA = "00000000-0000-4000-8000-000000000004"; // a family carer on the normal screen: may log, may not change the plan
const DANA = "00000000-0000-4000-8000-000000000002"; // the other parent, on her own phone (her saves go straight to the database here)
const LANA = "00000000-0000-4000-8000-00000000a001";
mkdirSync(out, { recursive: true });

const psql = (sql) => {
  const file = `${out}/q.sql`;
  writeFileSync(file, sql);
  return execFileSync("psql", ["-h", "localhost", "-U", "postgres", "-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", "-d", DB, "-f", file], { encoding: "utf8", env: { ...process.env, PGPASSWORD: process.env.PGPASSWORD ?? "postgres" } });
};
// Test harness only: the browser's Supabase calls go to a placeholder host in screenshot mode,
// so RPCs are answered here from the same local database, as the member, row security on.
const lit = (v) => (v === null || v === undefined ? "null" : typeof v === "number" || typeof v === "boolean" ? String(v) : typeof v === "string" ? `'${v.replace(/'/g, "''")}'` : `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`);
function rpc(as, fn, args) {
  const named = Object.entries(args ?? {}).map(([k, v]) => `${k} => ${lit(v)}`).join(", ");
  return psql(`\\set QUIET on\n\\o /dev/null\nselect set_config('request.jwt.claims', '{"sub":"${as}","role":"authenticated"}', false);\nset role authenticated;\n\\o\nselect coalesce(to_jsonb(public.${fn}(${named})), 'null'::jsonb)::text;\n`).trim().split("\n").pop();
}
/** A select from the phone, as PostgREST would answer it for the member (row security on): the columns asked, `col=eq.value` filters, and a limit. Only what the plan's saves send first. */
function select(as, table, params) {
  const cols = params.get("select") ?? "*";
  if (!/^[\w,]+$/.test(cols) && cols !== "*") throw new Error(`select: columns ${cols}`);
  const where = [];
  let limit = "";
  for (const [k, v] of params) {
    if (k === "select") continue;
    if (k === "limit" && /^\d+$/.test(v)) limit = ` limit ${v}`;
    else if (/^\w+$/.test(k) && v.startsWith("eq.")) where.push(`${k}::text = '${v.slice(3).replace(/'/g, "''")}'`);
    else throw new Error(`select: ${k}=${v}`);
  }
  const sql = `select coalesce(json_agg(t), '[]'::json)::text from (select ${cols} from public.${table}${where.length ? ` where ${where.join(" and ")}` : ""}${limit}) t;`;
  return psql(`\\set QUIET on\n\\o /dev/null\nselect set_config('request.jwt.claims', '{"sub":"${as}","role":"authenticated"}', false);\nset role authenticated;\n\\o\n${sql}\n`).trim().split("\n").pop();
}

// ---- What the database holds (read as the owner: the checks' own eyes, not a member's).
/** Her meals that are not deleted, newest first, each with who logged it and whether it is of the home's today. */
const meals = () => JSON.parse(psql(`select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'payload', e.payload, 'by', m.display_name, 'today', (e.occurred_at at time zone h.timezone)::date = (now() at time zone h.timezone)::date) order by e.occurred_at desc), '[]')::text
  from public.care_entries e join public.care_subjects s on s.id = e.subject_id join public.household h on h.id = s.household_id left join public.members m on m.id = e.logged_by
  where e.subject_id = '${LANA}' and e.type_id = 'lana.meal' and e.deleted_at is null;`).trim());
const food = (m) => String(m.payload.food ?? "");
/** The stored plan's days: { "YYYY-MM-DD": [{ food, ... }] }. */
const plan = () => JSON.parse(psql(`select coalesce(settings->'meal_plan'->'days', '{}')::text from public.care_subjects where id = '${LANA}';`).trim());
const foods = (day) => (plan()[day] ?? []).map((m) => m.food).join(", ");
/** Her row's settings as stored, the plan among them: what lib/food/plan.ts reads. */
const settings = () => JSON.parse(psql(`select coalesce(settings, '{}'::jsonb)::text from public.care_subjects where id = '${LANA}';`).trim());

// ---- The copy must be the demo home as demo_data.sql leaves it: the scenario leans on her log.
let home;
try {
  home = psql(`select (now() at time zone h.timezone)::date::text || ' ' || h.timezone from public.household h join public.care_subjects s on s.household_id = h.id where s.id = '${LANA}';`).trim();
} catch {
  home = "";
}
if (!home) {
  console.error(`Lana's demo home is not in the database "${DB}": build it with demo_data.sql and copy it (see the top of this file).`);
  process.exit(1);
}
const [today, tz] = home.split(" ");
// Her age is pinned in this copy at 181 days, under 7 months, so the plan has one row a day
// (lib/food/plan.ts `planRows`) whatever day the copy is made; demo_data.sql leaves her birth date fixed.
const AGE = 181;
psql(`update public.care_subjects set birth_date = date '${today}' - ${AGE} where id = '${LANA}';`);
const logged = meals();
const eggs = logged.filter((m) => food(m) === "Egg");
if (!(eggs.length === 1 && eggs[0].payload.reaction === "Rash" && !eggs[0].today) || !logged.some((m) => food(m) === "Carrot" && !m.today) || logged.some((m) => food(m) === "Carrot" && (m.today || m.payload.reaction !== "None")) || !["Banana", "Lentils"].every((f) => logged.some((m) => food(m) === f)) || logged.some((m) => food(m) === "Pear")) {
  console.error("Lana's meal log is not as demo_data.sql leaves it (or the scenario already ran here): use a fresh copy.");
  process.exit(1);
}
/** The home's date `n` days on, and what the plan calls it. */
const day = (n) => new Date(Date.parse(`${today}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const label = (n) => (n === 0 ? "Today" : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(`${day(n)}T12:00:00Z`).getUTCDay()]);
const [d0, d2, D2] = [day(0), day(2), label(2)];
// The week the scenario starts from, whatever day the copy was made: today's meal is Carrot (in
// her log, nothing on record), the six days after it are empty. Saved as Mido, by the app's own function.
const start = JSON.parse(rpc(MIDO, "subject_meal_plan_save", { p_subject_id: LANA, p_days: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((n) => [day(n), n === 0 ? [{ food: "Carrot" }] : null])) }));
if (!start?.ok) {
  console.error(`The week could not be set up: ${JSON.stringify(start)}`);
  process.exit(1);
}

let failed = 0;
const check = (ok, what, got) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || got === undefined ? "" : `: got ${JSON.stringify(got)}`}`);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const b = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium" });
const errs = [];
let n = 0;
/** A phone signed in as one member: its page, and the RPCs it made. */
async function phone(as, who) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: tz });
  await ctx.addCookies([{ name: "shot_as", value: as, domain: new URL(base).hostname, path: "/" }]);
  const calls = [];
  // For this phone alone: calls that fail as on a network that leads nowhere, and calls that answer late (ms).
  const down = new Set();
  const slow = new Map();
  // Once, just before this phone's next call to a function is answered: what lands in between
  // (the other parent's save after this phone read the plan and before its own save arrives).
  const before = new Map();
  await ctx.route("https://example.supabase.co/**", async (route) => {
    const url = new URL(route.request().url());
    // The one table the app reads from the phone here: the child's row, which a save on the plan reads first.
    if (url.pathname === "/rest/v1/care_subjects" && route.request().method() === "GET") {
      if (down.has("care_subjects")) return route.abort("failed");
      calls.push({ fn: "care_subjects", args: Object.fromEntries(url.searchParams) });
      // Late enough, the phone has given up on it by now: the answer goes nowhere.
      if (slow.has("care_subjects")) await new Promise((r) => setTimeout(r, slow.get("care_subjects")));
      try {
        return await route.fulfill({ status: 200, contentType: "application/json", body: select(as, "care_subjects", url.searchParams) });
      } catch (e) {
        return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ message: String(e.stderr ?? e) }) }).catch(() => {});
      }
    }
    const m = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/);
    if (!m) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    try {
      const args = route.request().postDataJSON();
      calls.push({ fn: m[1], args });
      const first = before.get(m[1]);
      if (first) {
        before.delete(m[1]);
        await first(args);
      }
      route.fulfill({ status: 200, contentType: "application/json", body: rpc(as, m[1], args) });
    } catch (e) {
      route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ message: String(e.stderr ?? e) }) });
    }
  });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(`${who}, ${new URL(p.url()).pathname}: ${e.message}`));
  return { p, ctx, calls, down, slow, before };
}
const go = (p, route) => p.goto(base + route, { waitUntil: "networkidle", timeout: 60_000 });
const shot = (p, name) => p.screenshot({ path: `${out}/${String(++n).padStart(2, "0")}-${name}.png`, fullPage: true });
/** Wait until `read()` gives what `want` accepts (the screen catching up with a tap), and return the last reading either way. */
async function until(read, want, ms = 10_000) {
  const end = Date.now() + ms;
  let got = await read();
  while (!want(got) && Date.now() < end) {
    await new Promise((r) => setTimeout(r, 100));
    got = await read();
  }
  return got;
}
const words = (s) => s.replace(/\s+/g, " ").trim();
/** The plan's rows, top to bottom: the words, the round ＋ ("solid" saves in one tap, "soft" opens the sheet) and whether the row itself is a button. */
const planRows = (p) => p.locator("main ul.card > li").evaluateAll((ls) => ls.map((l) => ({ text: l.innerText.replace(/\s+/g, " ").trim(), plus: l.querySelector(".round-go") ? (l.querySelector(".round-go-open") ? "soft" : "solid") : null, opens: !!l.querySelector("button:not(.round-go)") })));
const planRow = (p, i) => p.locator("main ul.card > li").nth(i).locator("button:not(.round-go)");
/** That day's meals on Meals, newest first ("07:40 Avocado A few spoons · Dana"). */
const mealRows = async (p) => (await p.locator("main ul.card > li").allInnerTexts()).map(words);
/** What Meals offers today: the label over the pager ("Planned today"), the planned food with its pill, and the
 *  buttons held above the tab bar (6 December; the "saved" line and its Undo left out). */
const block = (p) =>
  p.locator("main").evaluate((el) => {
    const h = [...el.querySelectorAll("h2")].find((x) => x.textContent.trim() === "Planned today");
    const bar = el.querySelector(".bottom-action");
    return {
      label: h?.textContent.trim() ?? null,
      food: h?.nextElementSibling?.tagName === "P" ? h.nextElementSibling.innerText.replace(/\s+/g, " ").trim() : null,
      buttons: bar ? [...bar.querySelectorAll("button")].filter((x) => !x.closest("[role=status]")).map((x) => x.innerText.trim()) : [],
    };
  });
const PLANNED = (food) => ({ label: "Planned today", food, buttons: ["Log it", "Something else"] });
const NOTHING = { label: null, food: null, buttons: ["Log a meal"] };
const said = async (p) => ((await p.locator("[role=status]").count()) ? words(await p.locator("[role=status]").first().innerText()) : "");
/** The sheet that is open, or null: its title, its food chips, what its box holds and, on the meal sheet, the three answers. */
const sheet = (p) =>
  p.evaluate(() => {
    const s = document.querySelector('.sheet[role="dialog"]');
    if (!s) return null;
    const pick = (name) => s.querySelector(`select[aria-label="${name}"]`)?.value ?? null;
    const first = [...s.querySelectorAll("button.chip")].find((c) => c.textContent.trim() === "First time");
    return {
      title: s.querySelector(".action-label")?.textContent ?? "",
      chips: [...s.querySelectorAll('[role=group][aria-label="Foods logged"] .chip, [role=group][aria-label="Logged this week"] .chip')].map((c) => c.textContent.trim()),
      box: s.querySelector("input.input")?.value ?? null,
      firstTime: first ? first.getAttribute("aria-pressed") === "true" : null,
      allergen: pick("Allergen in it"),
      reaction: pick("Any reaction"),
    };
  });
const opened = (p) => until(() => sheet(p), (s) => !!s, 5_000);
const closeSheet = async (p) => {
  await p.locator('.sheet[role="dialog"]').getByRole("button", { name: "Close" }).click();
  await until(() => sheet(p), (s) => !s, 5_000);
};
/**
 * The Calendar keeps to the plan (DESIGN.md, "The Calendar, one tap from Home"). On /calendar,
 * each of the next seven days with a planned meal has one row, last in its day: that day's meals
 * as lib/food/plan.ts `calendarMeals` says them from the stored plan (a baby here: her food), in
 * the plan screen's order, "This week's plan" under the first row only, and a link to it; the page
 * holds those words and never the stored plan. A tap on the first row opens the plan, and the two
 * are compared both ways, day by day: each day has as many meals on the plan as on the Calendar
 * (none where the Calendar has no row), the same ones in the same order. So a meal the plan shows
 * and the Calendar drops fails here too. Where the plan does not open for this person, the
 * Calendar has no meal row. `want`: the meals a step expects on a day, by date (null: no row).
 */
async function calendarSync(p, who, name, want = {}) {
  await go(p, "/calendar");
  const cal = await p.locator("main li[data-meals]").evaluateAll((ls) =>
    ls.map((l) => ({
      date: l.getAttribute("data-meals"),
      meals: [...l.querySelectorAll("[data-meal]")].map((m) => m.innerText.replace(/\s+/g, " ").trim()),
      under: l.querySelector("a span.muted")?.innerText.trim() ?? null,
      href: l.querySelector("a")?.getAttribute("href") ?? null,
      last: !l.nextElementSibling || l.nextElementSibling.classList.contains("agenda-day"),
    })),
  );
  const leak = (await p.content()).includes("meal_plan");
  await shot(p, name);
  // Read as the plan screen reads it (recipe rows as app/(app)/baby/meals/plan/page.tsx reads them).
  const expected = P.calendarMeals(settings(), today, { recipeRows: false, ageDays: AGE, toddler: false });
  const asked = Object.entries(want).every(([date, meals]) => same(cal.find((d) => d.date === date)?.meals ?? null, meals));
  check(same(cal.map(({ date, meals }) => ({ date, meals })), expected) && asked && cal.every((d, i) => d.under === (i === 0 ? "This week's plan" : null) && d.href === "/baby/meals/plan" && d.last) && !leak, `${who}: the Calendar has one row for each day with a planned meal, last in the day, in the plan's words and order, "This week's plan" said once, and never the stored plan`, { calendar: cal, expected, want, leak });
  if (cal.length > 0) await Promise.all([p.waitForURL((u) => u.pathname === "/baby/meals/plan", { timeout: 30_000 }), p.locator("main li[data-meals] a").first().click()]);
  else await go(p, "/baby/meals/plan");
  if (new URL(p.url()).pathname !== "/baby/meals/plan") {
    check(cal.length === 0, `${who}: the plan does not open here, and the Calendar has no meal row`, cal);
    return cal;
  }
  await p.locator("h1", { hasText: "This week's plan" }).waitFor({ timeout: 30_000 });
  await p.waitForLoadState("networkidle");
  // The plan screen's rows, cut into its days as it lays them out (one row a day here, and one more per meal added).
  const week = P.planWeek(P.readPlan(settings(), today, { recipeRows: false }), today, P.planRows(AGE), false);
  const shown = (await planRows(p)).map((r) => r.text);
  let at = 0;
  const byDay = Object.fromEntries(week.map((d) => [d.date, shown.slice(at, (at += d.rows.length))]));
  // Both ways, every day of the plan's week: its filled rows are the Calendar's meals for that day,
  // as many and in order ("Nothing planned" is an empty row). One way only, a recipe row the plan
  // shows and the Calendar drops would pass.
  const onPlan = (date) => (byDay[date] ?? []).filter((t) => !t.includes("Nothing planned"));
  const onCal = (date) => cal.find((d) => d.date === date)?.meals ?? [];
  const agree = week.every((d) => onPlan(d.date).length === onCal(d.date).length && onPlan(d.date).every((t, i) => t.includes(onCal(d.date)[i])));
  check(shown.length === at && cal.every((d) => week.some((w) => w.date === d.date)) && agree, `${who}: a tap on the Calendar's row opens This week's plan, and each day has the same meals on both, as many and in the same order`, { calendar: cal, plan: byDay });
  return cal;
}

const mido = await phone(MIDO, "Mido");
const luda = await phone(LUDA, "Luda");

// ---- 1. A parent plans a day from a food she has logged.
await go(mido.p, "/baby/meals/plan");
let rows = await planRows(mido.p);
check((await mido.p.locator("h1").first().innerText()).trim() === "This week's plan" && rows.length === 7 && same(rows[0], { text: "Carrot Today", plus: "solid", opens: true }) && rows[2].text === `${D2} Nothing planned`, "the plan opens on seven days, today first: Carrot waits with a round ＋, the rest are empty", rows);
await planRow(mido.p, 2).click();
let s = await opened(mido.p);
check(s?.title === D2 && s.chips.includes("Banana"), `a parent's tap on ${D2}'s row opens a sheet named ${D2}, with the foods she has logged as chips`, s);
await shot(mido.p, "plan-day-sheet");
await mido.p.locator(".sheet .chip", { hasText: "Banana" }).click();
rows = await until(() => planRows(mido.p), (r) => r[2]?.text === `${D2} Banana`);
// The row changes at once; the save goes after the plan is read again, so wait for it to be stored.
await until(() => foods(d2), (f) => f === "Banana");
const sent = mido.calls.filter((c) => c.fn === "subject_meal_plan_save").at(-1)?.args?.p_days;
check(rows[2]?.text === `${D2} Banana` && !(await sheet(mido.p)) && foods(d2) === "Banana" && same(Object.keys(sent ?? {}), [d2]), `a parent plans ${D2} from a logged food: one tap on Banana saves that one day, and the row says so`, { row: rows[2], stored: plan()[d2], sent });

// ---- 2. A second meal on the same day.
await planRow(mido.p, 2).click();
await opened(mido.p);
await mido.p.locator(".sheet").getByRole("button", { name: "Add another meal" }).click();
s = await until(() => sheet(mido.p), (x) => x?.title === `${D2} · another meal`, 5_000);
await mido.p.locator(".sheet .chip", { hasText: "Lentils" }).click();
rows = await until(() => planRows(mido.p), (r) => r.length === 8 && r[3]?.text === "Lentils");
await until(() => foods(d2), (f) => f === "Banana, Lentils");
check(s?.title === `${D2} · another meal` && rows[2]?.text === `${D2} Banana` && rows[3]?.text === "Lentils" && foods(d2) === "Banana, Lentils", `a parent adds a second meal to a day: ${D2} holds Banana and Lentils, on the screen and in the stored plan`, { sheet: s?.title, rows: rows.slice(2, 4), stored: plan()[d2] });
await shot(mido.p, "plan-two-meals");
// The Calendar reads the same plan on its next load: Carrot today, Banana and Lentils on D2.
await calendarSync(mido.p, `Mido, after planning ${D2}`, "calendar-planned", { [d0]: ["Carrot"], [d2]: ["Banana", "Lentils"] });

// ---- 3. Meals: Log it saves the planned meal in one tap; Undo takes it back.
await go(mido.p, "/baby/meals");
const before = await mealRows(mido.p);
check(same(await block(mido.p), PLANNED("Carrot")), "Meals says Planned today, Carrot, over Log it and Something else", await block(mido.p));
await shot(mido.p, "meals-planned");
await mido.p.getByRole("button", { name: "Log it", exact: true }).click();
let list = await until(() => mealRows(mido.p), (r) => r.length === before.length + 1);
check(list.length === before.length + 1 && /^\d\d:\d\d Carrot\b/.test(list[0]) && /^Carrot saved\..*Undo$/.test(await said(mido.p)), "on Meals, Log it adds the row: Carrot leads today's meals, and the screen says Carrot saved. with Undo", { list, said: await said(mido.p) });
let carrot = meals().filter((m) => m.today && food(m) === "Carrot");
check(carrot.length === 1 && same(Object.keys(carrot[0].payload).sort(), ["allergen", "food", "new_food", "reaction"]) && carrot[0].payload.new_food === "No" && carrot[0].payload.allergen === "None" && carrot[0].payload.reaction === "None", "one tap wrote the food as planned, not a first time, no allergen, no reaction, and no amount", carrot.map((m) => m.payload));
let now = await until(() => block(mido.p), (x) => same(x, NOTHING));
check(same(now, NOTHING), "the block changes: nothing waits, so it is the one button, Log a meal", now);
// The plan, on a second tab, so the Undo on Meals stays where it is.
const tab = await mido.ctx.newPage();
await go(tab, "/baby/meals/plan");
rows = await planRows(tab);
check(same(rows[0], { text: "Today Carrot logged", plus: null, opens: true }), 'the plan says "logged" on today\'s row, with no ＋ left', rows[0]);
await shot(tab, "plan-logged");
await mido.p.locator("[role=status]").getByRole("button", { name: "Undo" }).click();
list = await until(() => mealRows(mido.p), (r) => r.length === before.length);
now = await until(() => block(mido.p), (x) => same(x, PLANNED("Carrot")));
await go(tab, "/baby/meals/plan");
rows = await planRows(tab);
check(same(list, before) && same(now, PLANNED("Carrot")) && same(rows[0], { text: "Carrot Today", plus: "solid", opens: true }) && !meals().some((m) => m.today && food(m) === "Carrot"), "Undo puts all three back: the row is gone, the block is Planned today again, the plan's row waits", { list, block: now, plan: rows[0] });
await tab.close();

// ---- 4. On the plan, today's row: its body opens the day's sheet for a parent only, its ＋ logs.
await go(mido.p, "/baby/meals/plan");
await mido.p.locator("main ul.card > li").first().locator("button.log-row-body").click();
s = await opened(mido.p);
check(s?.title === "Today" && s.chips.includes("Carrot"), "on the plan, the body of today's row opens the day's sheet for a parent", s);
await closeSheet(mido.p);
await go(luda.p, "/baby/meals/plan");
rows = await planRows(luda.p);
await luda.p.locator("main ul.card > li").first().locator(".log-row-body").click();
await luda.p.waitForTimeout(500);
check(same(rows[0], { text: "Carrot Today", plus: "solid", opens: false }) && !(await sheet(luda.p)), "and for a parent only: a carer has the same row and its ＋, and her tap on the row opens nothing", { row: rows[0], sheet: await sheet(luda.p) });
await mido.p.getByRole("button", { name: "Log Carrot", exact: true }).click();
rows = await until(() => planRows(mido.p), (r) => r[0]?.text === "Today Carrot logged");
carrot = meals().filter((m) => m.today && food(m) === "Carrot");
check(rows[0]?.text === "Today Carrot logged" && rows[0].plus === null && carrot.length === 1 && carrot[0].by === "Mido" && /^Carrot saved\..*Undo$/.test(await said(mido.p)), "today's round ＋ logs: one tap saves Carrot, the row reads logged, and Undo is offered", { row: rows[0], saved: carrot.map((m) => m.payload), said: await said(mido.p) });
await shot(mido.p, "plan-plus-logged");
await mido.p.locator("[role=status]").getByRole("button", { name: "Undo" }).click();
rows = await until(() => planRows(mido.p), (r) => r[0]?.plus === "solid");
check(same(rows[0], { text: "Carrot Today", plus: "solid", opens: true }) && !meals().some((m) => m.today && food(m) === "Carrot"), "Undo on the plan takes the meal back and the row waits again", rows[0]);

// ---- 5. A carer reads the plan and logs from it; she cannot change it.
await go(luda.p, "/baby/meals/plan");
rows = await planRows(luda.p);
const hers = await luda.p.locator("main button").evaluateAll((bs) => bs.map((x) => x.getAttribute("aria-label") ?? x.innerText.trim()));
check(rows.length === 8 && rows.every((r) => !r.opens) && same(hers, ["Log Carrot"]) && /A parent sets the plan\./.test(await luda.p.locator("main").innerText()), "a carer has no way to change the plan: no row opens, her one button is today's ＋, and the screen says A parent sets the plan.", { rows, buttons: hers });
await shot(luda.p, "plan-carer");
const held = JSON.stringify(plan());
const refusal = JSON.parse(rpc(LUDA, "subject_meal_plan_save", { p_subject_id: LANA, p_days: { [day(1)]: [{ food: "Carrot" }] } }));
check(refusal?.ok === false && refusal.error === "not_allowed" && /^Ask .+ to change the plan\.$/.test(refusal.message ?? "") && JSON.stringify(plan()) === held, "and the function refuses her, in words that name who to ask; the plan is as it was", refusal);
await luda.p.getByRole("button", { name: "Log Carrot", exact: true }).click();
rows = await until(() => planRows(luda.p), (r) => r[0]?.text === "Today Carrot logged");
carrot = meals().filter((m) => m.today && food(m) === "Carrot");
check(rows[0]?.text === "Today Carrot logged" && carrot.length === 1 && carrot[0].by === "Luda", "she still logs from it: her ＋ saves Carrot under her name", { row: rows[0], by: carrot.map((m) => m.by) });
// Her Calendar reads the same rows as the parent's: the plan is planned meals, logged or not.
await calendarSync(luda.p, "Luda, a carer", "calendar-carer", { [d0]: ["Carrot"], [d2]: ["Banana", "Lentils"] });

// ---- 6. A food typed by hand that is not in her log: nothing is saved by one tap.
await go(mido.p, "/baby/meals/plan");
await planRow(mido.p, 0).click();
await opened(mido.p);
await mido.p.locator(".sheet input.input").fill("Pear");
await mido.p.locator(".sheet button[type=submit]").click();
rows = await until(() => planRows(mido.p), (r) => r[0]?.text === "Pear New Today" && r[0].plus === "soft");
check(same(rows[0], { text: "Pear New Today", plus: "soft", opens: true }) && foods(d0) === "Pear", "a food typed by hand that is not in her log is planned for today: the row wears New and its ＋ is soft", { row: rows[0], stored: plan()[d0] });
await shot(mido.p, "plan-typed-new");
await go(mido.p, "/baby/meals");
let count = meals().length;
await mido.p.getByRole("button", { name: "Log it", exact: true }).click();
s = await opened(mido.p);
check(same(await block(mido.p), PLANNED("Pear")) && same(s && { title: s.title, box: s.box, firstTime: s.firstTime, allergen: s.allergen, reaction: s.reaction }, { title: "Meal", box: "Pear", firstTime: false, allergen: "None", reaction: "None" }) && meals().length === count, "a typed new food opens the sheet filled in: Log it shows the meal sheet with Pear in the box, and saves nothing", s);
await shot(mido.p, "meals-sheet-filled");
await closeSheet(mido.p);

// ---- 7. A food with a reaction on record: never a chip, never one tap, whatever was logged since.
await go(mido.p, "/baby/meals/plan");
await planRow(mido.p, 0).click();
s = await opened(mido.p);
check(s?.title === "Today" && s.chips.length > 0 && !s.chips.some((c) => /egg/i.test(c)) && meals().some((m) => food(m) === "Egg"), "a food with a reaction on record is not among the day sheet's chips: Egg is in her log and is not offered", s?.chips);
await mido.p.locator(".sheet input.input").fill("Egg");
await mido.p.locator(".sheet button[type=submit]").click();
rows = await until(() => planRows(mido.p), (r) => r[0]?.text === "Egg Rash on record Today");
check(same(rows[0], { text: "Egg Rash on record Today", plus: "soft", opens: true }), "typed all the same, the row wears Rash on record and its ＋ is soft", rows[0]);
await shot(mido.p, "plan-on-record");
await go(mido.p, "/baby/meals");
count = meals().length;
await mido.p.getByRole("button", { name: "Log it", exact: true }).click();
s = await opened(mido.p);
check(same(await block(mido.p), PLANNED("Egg Rash on record")) && s?.title === "Meal" && s.box === "Egg" && s.allergen === "Egg" && s.reaction === "None" && meals().length === count, "planned by typing it, Log it opens the sheet instead of saving, with Egg and its allergen filled in", { block: await block(mido.p), sheet: s });
await closeSheet(mido.p);
// The same food again, with no reaction, on a day that has passed: yesterday at noon, as Mido, by the app's own function.
const noon = psql(`select (((date '${d0}' - 1) + time '12:00') at time zone '${tz}')::text;`).trim();
const again = JSON.parse(rpc(MIDO, "care_entry_log", { p_subject_id: LANA, p_type_id: "lana.meal", p_occurred_at: noon, p_payload: { food: "Egg", amount: "A few spoons", new_food: "No", allergen: "Egg", reaction: "None" } }));
await go(mido.p, "/baby/meals");
count = meals().length;
await mido.p.getByRole("button", { name: "Log it", exact: true }).click();
s = await opened(mido.p);
check(again?.ok === true && same(await block(mido.p), PLANNED("Egg Rash on record")) && s?.title === "Meal" && s.box === "Egg" && meals().length === count, "also after Egg was logged again with no reaction: it is still on record, and Log it still opens the sheet", { logged: again?.ok, block: await block(mido.p), sheet: s });

// ---- 8. A meal with Egg and a rash: the card says so, and her foods list it.
await mido.p.locator('.sheet select[aria-label="Any reaction"]').selectOption("Rash");
await shot(mido.p, "meals-sheet-rash");
await mido.p.locator(".sheet button[type=submit]").click();
const card = await until(async () => words(await mido.p.locator("main").innerText()), (t) => /Rash after egg, today/.test(t));
list = await mealRows(mido.p);
const egg = meals().find((m) => m.today && food(m) === "Egg");
check(/Rash after egg, today/.test(card) && /^\d\d:\d\d Egg\b.*\bRash$/.test(list[0] ?? "") && egg?.payload.allergen === "Egg" && egg?.payload.reaction === "Rash", 'a meal with Egg and a Rash reads "Rash after egg, today" on the card, and its row wears the pill Rash', { card: card.match(/[^.]*after egg[^.]*/)?.[0] ?? card, row: list[0], saved: egg?.payload });
await shot(mido.p, "meals-rash-today");
await go(mido.p, "/baby/meals/foods");
const reactions = await mido.p.locator("main nav[aria-label=Reactions] a").evaluateAll((as) => as.map((a) => ({ text: a.innerText.replace(/\s+/g, " ").trim(), href: a.getAttribute("href") })));
check((await mido.p.locator("h1").first().innerText()).trim() === "Lana's foods" && same(reactions[0], { text: "Rash after egg Today", href: `/baby/entry/${egg?.id}` }) && reactions.length === 3, "and it is listed on Lana's foods: Reactions leads with Rash after egg, Today, which opens that meal", reactions);
await shot(mido.p, "foods");

// ---- 9. A parent clears a day on the plan: the Calendar follows on its next load.
for (const [left, row, what] of [["Lentils", `${D2} Lentils`, `a parent clears Banana from ${D2}: Lentils is left, on the screen and in the stored plan`], ["", `${D2} Nothing planned`, `and clears Lentils: ${D2} is empty, on the screen and in the stored plan`]]) {
  await go(mido.p, "/baby/meals/plan");
  await planRow(mido.p, 2).click();
  await opened(mido.p);
  await mido.p.locator('.sheet[role="dialog"]').getByRole("button", { name: "Clear", exact: true }).click();
  rows = await until(() => planRows(mido.p), (r) => r[2]?.text === row);
  const stored = await until(() => foods(d2), (f) => f === left);
  check(rows[2]?.text === row && stored === left, what, { row: rows[2], stored: plan()[d2] });
  await calendarSync(mido.p, `Mido, after clearing ${left ? "Banana from " : ""}${D2}`, left ? "calendar-cleared-meal" : "calendar-cleared-day", { [d2]: left ? [left] : null });
}

// ---- 10. Two parents, one day: a save reads the plan again first, and sends nothing over the other parent's change.
{
  const [d3, D3] = [day(3), label(3)];
  const saves = () => mido.calls.filter((c) => c.fn === "subject_meal_plan_save").length;
  const reads = () => mido.calls.filter((c) => c.fn === "care_subjects").length;
  // Read as it is now, without waiting for one to come.
  const notice = (p) => p.evaluate(() => document.querySelector('main p.notice[role="alert"]')?.innerText.replace(/\s+/g, " ").trim() ?? "");
  await go(mido.p, "/baby/meals/plan");
  rows = await planRows(mido.p);
  // The other parent plans the day on her own phone, after this page was opened.
  rpc(DANA, "subject_meal_plan_save", { p_subject_id: LANA, p_days: { [d3]: [{ food: "Avocado" }] } });
  let [was, read] = [saves(), reads()];
  await planRow(mido.p, 3).click();
  await opened(mido.p);
  await mido.p.locator(".sheet .chip", { hasText: "Banana" }).click();
  let said = await until(() => notice(mido.p), (x) => x === "That day changed. Pick again.");
  let now = await until(() => planRows(mido.p), (r) => r[3]?.text.startsWith(`${D3} Avocado`));
  check(rows[3]?.text === `${D3} Nothing planned` && said === "That day changed. Pick again." && now[3]?.text.startsWith(`${D3} Avocado`) && foods(d3) === "Avocado" && saves() === was && reads() === read + 1, `a day the other parent planned after the page opened: a tap on Banana reads the plan first, sends nothing, keeps her Avocado, shows it on the row and says the day changed`, { before: rows[3], row: now[3], said, stored: plan()[d3], saves: saves() - was, reads: reads() - read });
  await shot(mido.p, "plan-day-changed");
  // Read again, the day saves as any other: over what the screen now shows. Only the day saved
  // is checked: the other parent planning another day meanwhile does not stop it.
  rpc(DANA, "subject_meal_plan_save", { p_subject_id: LANA, p_days: { [day(4)]: [{ food: "Lentils" }] } });
  [was, read] = [saves(), reads()];
  await planRow(mido.p, 3).click();
  await opened(mido.p);
  await mido.p.locator(".sheet .chip", { hasText: "Banana" }).click();
  now = await until(() => planRows(mido.p), (r) => r[3]?.text === `${D3} Banana`);
  const stored = await until(() => foods(d3), (f) => f === "Banana");
  said = await notice(mido.p);
  check(now[3]?.text === `${D3} Banana` && stored === "Banana" && foods(day(4)) === "Lentils" && said === "" && saves() === was + 1 && reads() === read + 1, `then a tap on Banana in ${D3}'s sheet saves, as the day stood on the screen, though the other parent planned the next day meanwhile; the notice is gone`, { row: now[3], stored: plan()[d3], next: plan()[day(4)], said });
  // No signal for the reading: nothing is sent, the row goes back, and the screen says so.
  mido.down.add("care_subjects");
  was = saves();
  await planRow(mido.p, 3).click();
  await opened(mido.p);
  await mido.p.locator(".sheet .chip", { hasText: "Lentils" }).click();
  said = await until(() => notice(mido.p), (x) => x === "Could not save the plan. Try again.");
  now = await until(() => planRows(mido.p), (r) => r[3]?.text === `${D3} Banana`);
  check(said === "Could not save the plan. Try again." && now[3]?.text === `${D3} Banana` && foods(d3) === "Banana" && saves() === was, "when the plan cannot be read first, nothing is sent, the row goes back and the screen says it could not save", { said, row: now[3], stored: plan()[d3] });
  mido.down.delete("care_subjects");
  // A reading that has not answered in 10 seconds is given up: nothing is sent, and the screen says so.
  mido.slow.set("care_subjects", 12_000);
  was = saves();
  await planRow(mido.p, 3).click();
  await opened(mido.p);
  const tapped = Date.now();
  await mido.p.locator(".sheet .chip", { hasText: "Lentils" }).click();
  said = await until(() => notice(mido.p), (x) => x === "Could not save the plan. Try again.", 15_000);
  const after = Date.now() - tapped;
  now = await until(() => planRows(mido.p), (r) => r[3]?.text === `${D3} Banana`);
  check(said === "Could not save the plan. Try again." && after >= 9_000 && after < 12_000 && now[3]?.text === `${D3} Banana` && foods(d3) === "Banana" && saves() === was, "a reading that does not answer is given up after 10 seconds: nothing is sent, the row goes back and the screen says it could not save", { said, ms: after, row: now[3], stored: plan()[d3] });
  mido.slow.delete("care_subjects");
  // The late answer arrives with nobody waiting for it, and changes nothing.
  await new Promise((r) => setTimeout(r, 4_000));
  check(foods(d3) === "Banana" && saves() === was && (await notice(mido.p)) === "Could not save the plan. Try again.", "and the late answer changes nothing", { stored: plan()[d3] });
  // The split second between the reading and the save (migration 7095): she plans the day after
  // the phone read it and before its save arrives. The save says what it read; the database
  // finds the day changed, stores nothing over her meal, and the screen says so and shows it.
  const held = plan()[d3];
  let between = null;
  mido.before.set("subject_meal_plan_save", () => void (between = rpc(DANA, "subject_meal_plan_save", { p_subject_id: LANA, p_days: { [d3]: [{ food: "Pear" }] } })));
  [was, read] = [saves(), reads()];
  await planRow(mido.p, 3).click();
  await opened(mido.p);
  await mido.p.locator(".sheet .chip", { hasText: "Lentils" }).click();
  said = await until(() => notice(mido.p), (x) => x === "That day changed. Pick again.");
  now = await until(() => planRows(mido.p), (r) => r[3]?.text.startsWith(`${D3} Pear`));
  const race = mido.calls.filter((c) => c.fn === "subject_meal_plan_save").at(-1)?.args;
  check(JSON.parse(between ?? "{}").ok === true && same(race?.p_read, { [d3]: held }) && said === "That day changed. Pick again." && now[3]?.text.startsWith(`${D3} Pear`) && foods(d3) === "Pear" && saves() === was + 1 && reads() === read + 1, `the other parent plans ${D3} after the tap read it and before its save arrives: the save says what it read, the database stores nothing over her Pear, and the screen shows it and says the day changed`, { between, read: race?.p_read, held, said, row: now[3], stored: plan()[d3], saves: saves() - was, reads: reads() - read });
  await shot(mido.p, "plan-day-changed-in-between");
  // Read again, the day saves as any other, over what the screen now shows: her Pear is what it read.
  [was, read] = [saves(), reads()];
  await planRow(mido.p, 3).click();
  await opened(mido.p);
  await mido.p.locator(".sheet .chip", { hasText: "Lentils" }).click();
  const stored3 = await until(() => foods(d3), (f) => f === "Lentils");
  said = await until(() => notice(mido.p), (x) => x === "");
  const again = mido.calls.filter((c) => c.fn === "subject_meal_plan_save").at(-1)?.args;
  check(stored3 === "Lentils" && said === "" && saves() === was + 1 && same(again?.p_read, { [d3]: [{ food: "Pear" }] }), `then a tap on Lentils saves, the reading it sends being her Pear as the screen now shows it; the notice is gone`, { stored: plan()[d3], said, read: again?.p_read });
  // The two saves overlap: hers holds the child's row in an open transaction when this phone's
  // save arrives. The lock makes this one wait for hers to finish, then it finds the day changed.
  // Without the lock it would read the row as it was before hers and store over her day.
  const holds = `${out}/dana-holds`;
  rmSync(holds, { force: true });
  writeFileSync(`${out}/dana.sql`, `\\set QUIET on\n\\o /dev/null\nbegin;\nselect set_config('request.jwt.claims', '{"sub":"${DANA}","role":"authenticated"}', true);\nset local role authenticated;\nselect public.subject_meal_plan_save(${lit(LANA)}::uuid, ${lit({ [d3]: [{ food: "Pear" }] })});\n\\! touch ${holds}\nselect pg_sleep(2);\ncommit;\n`);
  let danaDone = null;
  mido.before.set("subject_meal_plan_save", async () => {
    const dana = spawn("psql", ["-h", "localhost", "-U", "postgres", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-d", DB, "-f", `${out}/dana.sql`], { env: { ...process.env, PGPASSWORD: process.env.PGPASSWORD ?? "postgres" }, stdio: "ignore" });
    danaDone = new Promise((r) => dana.on("exit", (code) => r(code)));
    await until(() => existsSync(holds), (x) => x, 10_000);
  });
  [was, read] = [saves(), reads()];
  await planRow(mido.p, 3).click();
  await opened(mido.p);
  await mido.p.locator(".sheet .chip", { hasText: "Banana" }).click();
  said = await until(() => notice(mido.p), (x) => x === "That day changed. Pick again.", 15_000);
  now = await until(() => planRows(mido.p), (r) => r[3]?.text.startsWith(`${D3} Pear`));
  const overlap = mido.calls.filter((c) => c.fn === "subject_meal_plan_save").at(-1)?.args;
  const code = await danaDone;
  check(code === 0 && existsSync(holds) && same(overlap?.p_read, { [d3]: [{ food: "Lentils" }] }) && said === "That day changed. Pick again." && now[3]?.text.startsWith(`${D3} Pear`) && foods(d3) === "Pear" && saves() === was + 1, `the two saves overlap, hers still open when this one arrives: this one waits on the child's row, finds ${D3} changed, stores nothing over her Pear, and the screen says so`, { code, read: overlap?.p_read, said, row: now[3], stored: plan()[d3] });
}

check(errs.length === 0, "no page error", errs);

await b.close();
console.log(failed ? `\n${failed} check(s) failed. Screenshots in ${out}` : `\nAll checks passed. Screenshots in ${out}`);
process.exit(failed ? 1 : 0);
