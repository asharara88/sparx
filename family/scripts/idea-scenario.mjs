// The meal ideas, end to end (docs/DESIGN.md, "The food guide and the ideas"; docs/HEALTH_CLAIMS.md):
// a parent plans a meal from an idea, fills the week, reads how an idea is made and what to buy;
// a carer is shown none of it while the switch says "parents"; and with the switch off nobody is.
// In Lana's demo home, as Mido (a parent) and Luda (a carer who may log). The other parent's save
// lands between a reading and the save too, and the database refuses it (migration 7095). Every
// check prints a line; the script exits 1 if one fails. Parts 8b, 9b and 9c hold the safety fixes
// of 7 December (docs/HEALTH_CLAIMS.md, P25 to P28): what a food's name holds back, the three days
// between first tastes, a reaction logged apart from its meal, and one that cannot be placed.
//
// Screenshot mode (root CLAUDE.md, "The app") against a production build, where taps work, on a
// throwaway copy of the demo database (the stub, the migrations, 01_test_household.sql and
// demo_data.sql). The scenario plans and logs in it, so every run takes a fresh copy:
//   createdb -T family_shots family_idea
//   MEAL_IDEAS=parents FAMILY_LOCAL_DB=family_idea npx next start
//   SCENARIO_IDEAS=parents SCENARIO_DB=family_idea node scripts/idea-scenario.mjs
// and once more against a server started without MEAL_IDEAS, with SCENARIO_IDEAS=off: the same
// stored week must show no idea to anyone.
// "Change the week" (lib/food/ask.ts) runs against a third serve, with SCENARIO_IDEAS=ask: this
// script answers the model's requests itself, from a stand-in server on 127.0.0.1, and the app
// is started pointing there with made-up keys, so no request can leave the machine:
//   createdb -T family_shots family_ask
//   env -u ANTHROPIC_FEDERATION_RULE_ID -u ANTHROPIC_ORGANIZATION_ID -u ANTHROPIC_SERVICE_ACCOUNT_ID -u ANTHROPIC_WORKSPACE_ID \
//     ANTHROPIC_API_SECRET_KEY=sk-ant-stand-in ANTHROPIC_API_KEY=sk-ant-stand-in ANTHROPIC_BASE_URL=http://127.0.0.1:8787 \
//     ASSISTANT_MODEL=stand-in-model MEAL_IDEAS=parents FAMILY_LOCAL_DB=family_ask npx next start
//   SCENARIO_IDEAS=ask SCENARIO_DB=family_ask SCENARIO_STAND_IN=http://127.0.0.1:8787 node scripts/idea-scenario.mjs
// Env: SCENARIO_IDEAS (parents | off | ask: what the server was started with), SCENARIO_DB,
// SCENARIO_URL (default http://localhost:3000), SCENARIO_OUT (default /tmp/idea-scenario),
// SCENARIO_STAND_IN (ask only: where the stand-in listens; 127.0.0.1 or nothing),
// SCENARIO_STAND_IN_KEY (ask only, default sk-ant-stand-in: the made-up key the serve was given),
// SCENARIO_ASK_MODEL (ask only, default stand-in-model: the serve's ASSISTANT_MODEL).
// Not to be run across the home's midnight.
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url); // Playwright: preinstalled in cloud sessions (NODE_PATH); on a laptop, npm i --no-save playwright
const { chromium } = require("playwright");

const MODE = process.env.SCENARIO_IDEAS ?? "parents";
const DB = process.env.SCENARIO_DB ?? "family_idea";
const base = process.env.SCENARIO_URL ?? "http://localhost:3000";
const out = process.env.SCENARIO_OUT ?? "/tmp/idea-scenario";
// The demo home (supabase/tests/01_test_household.sql): a member's id is also the account's.
const MIDO = "00000000-0000-4000-8000-000000000001"; // a parent: an admin of the home
const DANA = "00000000-0000-4000-8000-000000000002"; // the other parent
const LUDA = "00000000-0000-4000-8000-000000000004"; // a family carer on the normal screen: may log, may not change the plan
const LANA = "00000000-0000-4000-8000-00000000a001";
if (MODE !== "parents" && MODE !== "off" && MODE !== "ask") {
  console.error('SCENARIO_IDEAS is "parents", "off" or "ask": what the server was started with.');
  process.exit(1);
}
// "ask": the model is this script's stand-in, on this machine, and nowhere else.
const STAND_IN = MODE === "ask" ? new URL(process.env.SCENARIO_STAND_IN ?? "http://127.0.0.1:8787") : null;
if (STAND_IN && (STAND_IN.hostname !== "127.0.0.1" || STAND_IN.protocol !== "http:" || !STAND_IN.port)) {
  console.error("SCENARIO_STAND_IN is http://127.0.0.1:<port>, the ANTHROPIC_BASE_URL the server was started with.");
  process.exit(1);
}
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
  return psql(`\\set QUIET on\n\\o /dev/null\nselect set_config('request.jwt.claims', '{"sub":"${as}","role":"authenticated"}', false);\nset role authenticated;\n\\o\nselect coalesce(to_jsonb(public.${fn}(${named})), 'null'::jsonb)::text;\n`).trim().split("\n").at(-1);
}

// ---- What the database holds (read as the owner: the checks' own eyes, not a member's).
/** A select from the phone, as PostgREST would answer it for the member (row security on): the columns asked, `col=eq.value` filters, and a limit. Only what "Plan it" sends. */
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
  return psql(`\\set QUIET on\n\\o /dev/null\nselect set_config('request.jwt.claims', '{"sub":"${as}","role":"authenticated"}', false);\nset role authenticated;\n\\o\n${sql}\n`).trim().split("\n").at(-1);
}
const plan = () => JSON.parse(psql(`select coalesce(settings->'meal_plan'->'days', '{}')::text from public.care_subjects where id = '${LANA}';`).trim());
const meals = () => JSON.parse(psql(`select coalesce(jsonb_agg(jsonb_build_object('payload', e.payload, 'today', (e.occurred_at at time zone h.timezone)::date = (now() at time zone h.timezone)::date) order by e.occurred_at desc), '[]')::text
  from public.care_entries e join public.care_subjects s on s.id = e.subject_id join public.household h on h.id = s.household_id
  where e.subject_id = '${LANA}' and e.type_id = 'lana.meal' and e.deleted_at is null;`).trim());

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
// Her age is pinned in this copy at 181 days: the guide's first band, and one row a day.
psql(`update public.care_subjects set birth_date = date '${today}' - 181 where id = '${LANA}';`);
const logged = meals();
const egg = logged.filter((m) => m.payload.food === "Egg");
if (!(egg.length === 1 && egg[0].payload.reaction === "Rash") || !["Carrot", "Banana", "Lentils", "Avocado"].every((f) => logged.some((m) => m.payload.food === f)) || logged.some((m) => /mash/i.test(String(m.payload.food ?? "")))) {
  console.error("Lana's meal log is not as demo_data.sql leaves it (or a scenario already ran here): use a fresh copy.");
  process.exit(1);
}
const day = (n) => new Date(Date.parse(`${today}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const label = (n) => (n === 0 ? "Today" : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(`${day(n)}T12:00:00Z`).getUTCDay()]);
/** The week the scenario starts from: today's meal is Carrot (in her log), the six days after it are empty. */
const week = (days) => {
  const res = JSON.parse(rpc(MIDO, "subject_meal_plan_save", { p_subject_id: LANA, p_days: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((n) => [day(n), days[n] ?? null])) }));
  if (!res?.ok) {
    console.error(`The week could not be set up: ${JSON.stringify(res)}`);
    process.exit(1);
  }
};
week({ 0: [{ food: "Carrot" }] });
/** A meal in her log, `hoursAgo` back, as a parent logs it (the app's own care_entry_log); a payload with no food is a reaction with no food at all: the app's own sheet always asks what was eaten, so only this script saves one (docs/HEALTH_CLAIMS.md, rule 2). */
const logMeal = (hoursAgo, payload) => {
  const res = JSON.parse(rpc(MIDO, "care_entry_log", { p_subject_id: LANA, p_type_id: "lana.meal", p_occurred_at: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(), p_payload: { amount: "A few spoons", new_food: "No", allergen: "None", reaction: "None", ...payload } }));
  if (!res?.ok) {
    console.error(`A meal could not be logged: ${JSON.stringify(res)}`);
    process.exit(1);
  }
};
/** And out of her log again, so the next part starts from the log it expects. */
const unlog = (food) => psql(`update public.care_entries set deleted_at = now() where subject_id = '${LANA}' and type_id = 'lana.meal' and deleted_at is null and payload->>'food' = '${food.replace(/'/g, "''")}';`);

let failed = 0;
const check = (ok, what, got) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || got === undefined ? "" : `: got ${JSON.stringify(got)}`}`);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const b = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium" });
const errs = [];
let n = 0;
async function phone(as, who) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: tz });
  await ctx.addCookies([{ name: "shot_as", value: as, domain: new URL(base).hostname, path: "/" }]);
  const calls = [];
  // For this phone alone: RPCs that fail as on a network that leads nowhere, and RPCs that answer late (ms).
  const down = new Set();
  const slow = new Map();
  // Once, just before this phone's next call to a function is answered: what lands in between
  // (the other parent's save after this phone read the plan and before its own save arrives).
  const before = new Map();
  await ctx.route("https://example.supabase.co/**", async (route) => {
    const url = new URL(route.request().url());
    // The one table the app reads from the phone here: the child's row, which "Plan it" reads before it saves.
    if (url.pathname === "/rest/v1/care_subjects" && route.request().method() === "GET") {
      if (down.has("care_subjects")) return route.abort("failed");
      if (slow.has("care_subjects")) await new Promise((r) => setTimeout(r, slow.get("care_subjects")));
      const args = Object.fromEntries(url.searchParams);
      calls.push({ fn: "care_subjects", args });
      try {
        return route.fulfill({ status: 200, contentType: "application/json", body: select(as, "care_subjects", url.searchParams) });
      } catch (e) {
        return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ message: String(e.stderr ?? e) }) });
      }
    }
    const m = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/);
    if (!m) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    if (down.has(m[1])) return route.abort("failed");
    if (slow.has(m[1])) await new Promise((r) => setTimeout(r, slow.get(m[1])));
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
/** Open a page that should send the reader back to Meals, and wait for it to: the screens stream behind app/(app)/loading.tsx, so the redirect lands in the browser after the page has started, a moment later on a cold server. */
const goBack = async (p, route) => {
  await go(p, route);
  await until(() => new URL(p.url()).pathname, (x) => x === "/baby/meals", 5_000);
  await p.waitForLoadState("networkidle");
};
const at = (p) => new URL(p.url()).pathname;
const shot = (p, name) => p.screenshot({ path: `${out}/${String(++n).padStart(2, "0")}-${name}.png`, fullPage: true });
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
const text = async (p) => words(await p.locator("main").innerText());
/** The week's rows, top to bottom (the first white list on the plan). */
const planRows = async (p) => (await p.locator("main ul.card").first().locator("> li").allInnerTexts()).map(words);
const planRow = (p, i) => p.locator("main ul.card").first().locator("> li").nth(i).locator("button:not(.round-go)");
/** The sheet that is open, or null: its title, its chips of both kinds, and its links and buttons. */
const sheet = (p) =>
  p.evaluate(() => {
    const s = document.querySelector('.sheet[role="dialog"]');
    if (!s) return null;
    const all = (sel) => [...s.querySelectorAll(sel)].map((c) => c.innerText.replace(/\s+/g, " ").trim());
    return { title: s.querySelector(".action-label")?.textContent ?? "", foods: all('[role=group][aria-label="Foods logged"] .chip'), ideas: all('[role=group][aria-label="Ideas"] .chip'), links: all("a"), rows: all("li"), buttons: [...s.querySelectorAll("button")].map((x) => ({ text: x.innerText.replace(/\s+/g, " ").trim(), off: x.disabled })) };
  });
const opened = (p) => until(() => sheet(p), (s) => !!s, 5_000);
/** "Fill the week" reads the week again before it lists its meals: wait for the button under them. */
const filled = (p) => until(() => sheet(p), (s) => !!s?.buttons.some((x) => x.text === "Use these"), 10_000);
const saves = (ph) => ph.calls.filter((c) => c.fn === "subject_meal_plan_save");
const ALLERGEN_IDEA = /egg|omelette|peanut|yoghurt|pasta|fish|tahini/i;
/** The guide's ideas, every one: the fold under the first five is opened first. */
async function guideIdeas(p) {
  const fold = p.locator('nav[aria-label="Ideas"] summary');
  if (await fold.count()) await fold.click();
  return (await p.locator('nav[aria-label="Ideas"] a').allInnerTexts()).map(words);
}

/** The Calendar's meal rows (one a day, last in the day), as date -> the meals in words. */
async function calendarMeals(p) {
  await go(p, "/calendar");
  const rows = await p.locator("main li[data-meals]").evaluateAll((ls) => ls.map((l) => [l.getAttribute("data-meals"), [...l.querySelectorAll("[data-meal]")].map((m) => m.innerText.replace(/\s+/g, " ").trim())]));
  return Object.fromEntries(rows);
}
/** What the Calendar must say of the stored week for a viewer who reads rows planned from an idea (`ideas`) or not: the plan screen's own rule. One row a day at her age. */
const calendarWant = (ideas) => Object.fromEntries(Object.entries(plan()).sort().map(([d, ms]) => [d, ms.filter((m) => ideas || !m.recipe).map((m) => m.food)]).filter(([, ms]) => ms.length > 0));
const sameDays = (a, b) => same(Object.entries(a).sort(), Object.entries(b).sort());

// ---- "Change the week" (SCENARIO_IDEAS=ask): the stand-in model, and the taps.
/**
 * The model, as far as the app can tell: `POST /v1/messages` answered with a message whose text
 * is what `standIn.answer` makes of the request. Every request is kept; anything else is a 404
 * and counted, so a call the app should not make shows up.
 */
const standIn = STAND_IN ? await startStandIn(Number(STAND_IN.port)) : null;
function startStandIn(port) {
  const st = {
    requests: [],
    strays: [],
    /** (body) => { text, stop_reason }: set by each step before its tap. */
    answer: () => ({ text: '{"days":[],"met":0}', stop_reason: "end_turn" }),
    close: () => server.close(),
  };
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (req.method !== "POST" || !req.url.startsWith("/v1/messages")) {
        st.strays.push(`${req.method} ${req.url}`);
        res.writeHead(404, { "content-type": "application/json" });
        return res.end(JSON.stringify({ type: "error", error: { type: "not_found_error", message: "stand-in" } }));
      }
      let body = null;
      try {
        body = JSON.parse(raw);
      } catch {
        /* kept as null */
      }
      st.requests.push({ body, key: req.headers["x-api-key"] ?? null, auth: req.headers.authorization ?? null, retry: req.headers["x-stainless-retry-count"] ?? null });
      const a = st.answer(body);
      res.writeHead(200, { "content-type": "application/json", "request-id": `req_stand_in_${st.requests.length}` });
      res.end(JSON.stringify({ id: `msg_stand_in_${st.requests.length}`, type: "message", role: "assistant", model: body?.model ?? "stand-in", content: a.text === undefined ? [] : [{ type: "text", text: a.text }], stop_reason: a.stop_reason, stop_sequence: null, usage: { input_tokens: 2100, output_tokens: 40 } }));
    });
  });
  return new Promise((ok, bad) => {
    server.once("error", bad);
    server.listen(port, "127.0.0.1", () => ok(st));
  });
}

/** The data the app sent the helper: the one user message, as JSON. */
const sentData = (body) => JSON.parse(body.messages[0].content);
/** Words in every answer: the audit row must never hold them. */
const MARKER = "stand-in-words-91c";

async function changeTheWeek() {
  const KEY = process.env.SCENARIO_STAND_IN_KEY ?? "sk-ant-stand-in";
  const ASKED = process.env.SCENARIO_ASK_MODEL ?? "stand-in-model";
  const BUTTON = "Change the week";
  const REFUSED = "The helper's answer did not fit the plan's rules, so it is not shown. Your plan is as it was.";
  const NO_ANSWER = "The helper could not answer this time. Your plan is as it was.";
  /** The audit rows of "Change the week", oldest first: what was noted and the counts. */
  const rows = () => JSON.parse(psql(`select coalesce(jsonb_agg(jsonb_build_object('answer', detail->>'answer', 'question', detail->>'question', 'usage', detail->'usage', 'detail', detail) order by id), '[]')::text from public.audit_log where module_id = 'assistant' and action = 'meal_plan';`).trim());
  /** The helper's daily bookings in this home (assistant_reserve). */
  const booked = () => Number(psql(`select count(*) from public.agent_calls;`).trim());
  const button = (p) => p.locator("main button", { hasText: BUTTON });
  const askSheet = (p) => p.locator('.sheet[role="dialog"]');
  const sheetTitle = (p) => p.evaluate(() => document.querySelector('.sheet[role="dialog"] .action-label')?.textContent ?? null);
  const sheetAlert = (p) => p.evaluate(() => (document.querySelector('.sheet[role="dialog"] [role="alert"]')?.textContent ?? "").replace(/\s+/g, " ").trim());
  const openAsk = async (p) => {
    await button(p).click();
    return until(() => sheetTitle(p), (t) => t === BUTTON, 10_000);
  };
  /** "Ask the helper", then the sheet's next state: the changed days, or a line in the asking sheet. */
  const ask = async (p) => {
    await askSheet(p).getByRole("button", { name: "Ask the helper", exact: true }).click();
    return until(async () => ({ title: await sheetTitle(p), alert: await sheetAlert(p) }), (x) => x.title === "Changed days" || x.alert !== "", 20_000);
  };

  // The week the parts start from: today Carrot, then two days with a food of hers, the rest empty.
  week({ 0: [{ food: "Carrot" }], 1: [{ food: "Banana" }], 2: [{ food: "Avocado" }] });
  const startWeek = plan();
  const audits0 = rows().length;
  const booked0 = booked();

  // ---- A. A carer is never shown the button, and asks nothing.
  await go(luda.p, "/baby/meals/plan");
  check((await button(luda.p).count()) === 0 && !/Change the week/.test(await text(luda.p)), "a carer's plan has no Change the week");
  check(standIn.requests.length === 0, "and nothing was asked of the helper", standIn.requests.length);

  // ---- B. A parent: the button, the sheet, a chip that only fills the box.
  await go(mido.p, "/baby/meals/plan");
  check((await button(mido.p).count()) === 1, "a parent's plan has Change the week", await text(mido.p));
  await shot(mido.p, "ask-plan");
  check((await openAsk(mido.p)) === BUTTON, "a tap opens the sheet Change the week");
  const chips = await askSheet(mido.p).locator('[role=group][aria-label="Examples"] .chip').allInnerTexts();
  check(chips.includes("No new foods"), "the sheet offers the chip No new foods", chips);
  await askSheet(mido.p).locator(".chip", { hasText: "No new foods" }).click();
  const box = await askSheet(mido.p).locator("#ask-wish").inputValue();
  check(box === "No new foods this week." && standIn.requests.length === 0, "a chip puts its words in the box and sends nothing", { box, sent: standIn.requests.length });
  await shot(mido.p, "ask-sheet");

  // ---- C. Ask the helper: one request, the changed day shown, nothing saved yet.
  let swapTo = null;
  standIn.answer = (body) => {
    const data = sentData(body);
    const d2 = data.days.find((x) => x.d === 2);
    const pick = data.options.find((o) => !o.new && !d2.now.includes(o.n) && o.name !== "Banana");
    swapTo = pick?.name ?? null;
    return { text: JSON.stringify({ days: [{ d: 2, meals: [pick.n] }], met: 1 }), stop_reason: "end_turn" };
  };
  const savesBefore = saves(mido).length;
  let got = await ask(mido.p);
  const req = standIn.requests.at(-1);
  const data = req ? sentData(req.body) : null;
  check(standIn.requests.length === 1 && got.title === "Changed days", "Ask the helper sends one request, and the changed days are shown", { requests: standIn.requests.length, got });
  check(req?.key === KEY && req?.auth === null, "the request carries the made-up key the serve was given, and no other credential", { key: req?.key, auth: !!req?.auth });
  check(req?.body?.model === ASKED && /^You change one child's week of planned meals for a parent\./.test(req?.body?.system ?? "") && req?.body?.output_config?.format?.type === "json_schema" && req?.retry === "0", "with the routed model, the fixed instructions, the numbers-only shape, and no retry", { model: req?.body?.model, retry: req?.retry });
  check(data?.wish === "No new foods this week." && !/Lana|\d{4}-\d{2}-\d{2}|Rash|Egg/.test(JSON.stringify(data)), "the data is the wish, the options and the days: no name, no date, no reaction", data);
  const shown = (await askSheet(mido.p).innerText()).replace(/\s+/g, " ");
  check(!!swapTo && shown.includes(`${label(2)} · ${swapTo}`) && shown.includes("Was Avocado") && /Nothing is saved yet\./.test(shown) && /Not yet read by a paediatrician\./.test(shown), `the sheet shows ${label(2)} with ${swapTo} in place of Avocado, says nothing is saved yet, and the reader line`, shown);
  check(same(plan(), startWeek) && saves(mido).length === savesBefore, "nothing is saved by the answer", plan());
  let audit = rows().slice(audits0);
  check(audit.length === 1 && audit[0].answer === "changed 1 day" && audit[0].question === "No new foods this week." && audit[0].usage?.input_tokens === 2100 && audit[0].usage?.output_tokens === 40 && !JSON.stringify(audit[0].detail).includes("msg_stand_in") && booked() === booked0 + 1, "one audit row with the note and the counts, and one booking", { audit, booked: booked() - booked0 });
  await shot(mido.p, "ask-answer");

  // ---- D. Use these days: one save of that day; the row reads the new meal; Undo.
  await askSheet(mido.p).getByRole("button", { name: "Use these days", exact: true }).click();
  const stored = await until(() => plan()[day(2)], (x) => same(x, [{ food: swapTo }]), 10_000);
  const sent = saves(mido).slice(savesBefore);
  check(same(stored, [{ food: swapTo }]) && sent.length === 1 && same(Object.keys(sent[0].args.p_days), [day(2)]) && !!sent[0].args.p_read, `Use these days saves ${label(2)} alone, with ${swapTo}, checked against the week this phone read`, { stored, sent: sent.map((c) => c.args) });
  /** The row of a day, read across today's card and the week's. */
  const dayRow = async (n) => (await mido.p.locator("main ul.card > li").allInnerTexts()).map(words).find((r) => r.startsWith(`${label(n)} `)) ?? "";
  const rowNow = await until(() => dayRow(2), (r) => r.startsWith(`${label(2)} ${swapTo}`));
  const undoLine = await until(() => mido.p.locator('main [role="status"]').innerText().catch(() => ""), (x) => /Week changed\./.test(x), 10_000);
  check(rowNow.startsWith(`${label(2)} ${swapTo}`) && /Week changed\.\s*Undo/.test(undoLine), "the row reads the new meal, and Week changed. Undo is shown", { row: rowNow, undoLine });
  check(same(plan()[day(1)], [{ food: "Banana" }]) && same(plan()[day(0)], [{ food: "Carrot" }]), "the other days are as they were");
  await shot(mido.p, "ask-taken");

  // ---- E. Undo: the day as it was, saved the same way.
  await mido.p.locator('main [role="status"] button', { hasText: "Undo" }).click();
  const back = await until(() => plan()[day(2)], (x) => same(x, [{ food: "Avocado" }]), 10_000);
  const sentBack = saves(mido).slice(savesBefore + 1);
  check(same(back, [{ food: "Avocado" }]) && sentBack.length === 1 && same(Object.keys(sentBack[0].args.p_days), [day(2)]) && same(plan(), startWeek), "Undo puts the day back as it was, with one save, and the week is the one it started from", { back, sent: sentBack.map((c) => c.args) });
  const rowBack = await until(() => dayRow(2), (r) => r.startsWith(`${label(2)} Avocado`));
  check(rowBack.startsWith(`${label(2)} Avocado`) && standIn.requests.length === 1, "and the row reads Avocado again, with no request to the helper", { row: rowBack, requests: standIn.requests.length });

  // ---- F. Refused: an answer off the list is not shown, saves nothing, and keeps none of its words.
  const refusals = [
    ["a number off the list", () => ({ text: JSON.stringify({ days: [{ d: 2, meals: [ASK_OFF_LIST] }], met: 1 }), stop_reason: "end_turn" }), REFUSED, "refused: option"],
    ["words, not numbers", () => ({ text: `Sure! ${MARKER}: Monday avocado.`, stop_reason: "end_turn" }), NO_ANSWER, "no answer: unreadable"],
    ["the model declines", () => ({ text: MARKER, stop_reason: "refusal" }), NO_ANSWER, "no answer: declined"],
  ];
  for (const [what, answer, line, note] of refusals) {
    await go(mido.p, "/baby/meals/plan");
    await openAsk(mido.p);
    await askSheet(mido.p).locator("#ask-wish").fill(`Swap ${label(2)} please`);
    standIn.answer = answer;
    const reqs = standIn.requests.length;
    const savesNow = saves(mido).length;
    const auditsNow = rows().length;
    got = await ask(mido.p);
    const sheetText = (await askSheet(mido.p).innerText()).replace(/\s+/g, " ");
    check(got.title === BUTTON && got.alert === line && !sheetText.includes(MARKER) && !/Use these days/.test(sheetText), `${what}: the sheet says "${line}" and shows nothing of the answer`, { got, sheetText });
    const last = rows().slice(auditsNow);
    check(standIn.requests.length === reqs + 1 && saves(mido).length === savesNow && same(plan(), startWeek) && last.length === 1 && last[0].answer === note && !JSON.stringify(last[0].detail).includes(MARKER), `${what}: one request, nothing saved, one audit row noting "${note}" and none of its words`, { requests: standIn.requests.length - reqs, saves: saves(mido).length - savesNow, audit: last });
    if (what === "a number off the list") await shot(mido.p, "ask-refused");
  }

  check(standIn.strays.length === 0, "the app asked the stand-in for nothing but messages", standIn.strays);
  check(standIn.requests.every((r) => r.key === KEY && r.body?.model === ASKED), "every request went to the stand-in with the made-up key", standIn.requests.map((r) => r.key));
  check(rows().length - audits0 === standIn.requests.length && booked() - booked0 === standIn.requests.length, "one audit row and one booking per request, no more", { rows: rows().length - audits0, booked: booked() - booked0, requests: standIn.requests.length });
}
/** A number no option list reaches (the list stops at ASK_OPTIONS_MAX). */
const ASK_OFF_LIST = 99;

const mido = await phone(MIDO, "Mido");
const luda = await phone(LUDA, "Luda");

if (MODE === "ask") {
  await changeTheWeek();
} else if (MODE === "off") {
  // ---- The switch is off: a week that holds an idea shows no idea to anyone.
  week({ 0: [{ food: "Carrot" }], 1: [{ food: "Broccoli mash", recipe: "broccoli-mash" }], 2: [{ food: "Avocado" }] });
  for (const [ph, who] of [[mido, "a parent"], [luda, "a carer"]]) {
    await go(ph.p, "/baby/meals/plan");
    const rows = await planRows(ph.p);
    const page = await text(ph.p);
    check(rows[1] === `${label(1)} Nothing planned` && rows[2] === `${label(2)} Avocado` && !/Broccoli|Fill the week|Food guide|To buy/.test(page), `switch off, ${who}: the row planned from an idea reads Nothing planned, and the plan has no Fill the week and no doors`, { rows, page });
    for (const route of ["/baby/meals/guide", "/baby/meals/guide/broccoli-mash", "/baby/meals/plan/buy"]) {
      await goBack(ph.p, route);
      check(at(ph.p) === "/baby/meals" && !/mash|Food guide/i.test(await text(ph.p)), `switch off, ${who}: ${route} goes back to Meals`, at(ph.p));
    }
  }
  // The Calendar reads the plan by the plan screen's own rule: the row planned from an idea is not on it either.
  for (const [ph, who] of [[mido, "a parent"], [luda, "a carer"]]) {
    const cal = await calendarMeals(ph.p);
    check(sameDays(cal, { [day(0)]: ["Carrot"], [day(2)]: ["Avocado"] }) && !/Broccoli/.test(await text(ph.p)), `switch off, ${who}: the Calendar leaves out the row planned from an idea, as the plan does, and keeps the others`, cal);
  }
  await go(mido.p, "/baby/meals/plan");
  await planRow(mido.p, 3).click();
  const s = await opened(mido.p);
  check(!!s && s.ideas.length === 0 && s.links.length === 0 && s.foods.includes("Banana"), "switch off: a parent's day sheet has the foods she logged and no idea", s);
  await shot(mido.p, "off-plan-sheet");
  check(same(plan()[day(1)], [{ food: "Broccoli mash", recipe: "broccoli-mash" }]), "the stored row is still there for the day the switch goes on", plan()[day(1)]);
} else {
  // ---- 1. The plan, for a parent: the button, the doors, and who sees what.
  await go(mido.p, "/baby/meals/plan");
  let page = await text(mido.p);
  check(/Fill the week/.test(page) && /Food guide Around 6 months/.test(page) && /To buy this week 1 thing/.test(page) && /Only parents see a meal planned from an idea, for now\./.test(page), "a parent's plan has Fill the week, the door to the guide with her age, the door to what to buy, and says only parents see an idea", page);
  await shot(mido.p, "plan");

  // ---- 2. The day's sheet offers ideas; a tap plans one.
  await planRow(mido.p, 1).click();
  let s = await opened(mido.p);
  check(s?.title === label(1) && s.ideas[0] === "Broccoli mash" && s.ideas.length === 4 && !s.ideas.some((i) => ALLERGEN_IDEA.test(i)) && s.links.includes("All ideas") && s.foods.includes("Banana"), `the sheet for ${label(1)} has four ideas, the vegetables that are not sweet first, and none with an allergen while the egg rash is on record`, s);
  await shot(mido.p, "day-sheet");
  await mido.p.locator('.sheet [aria-label="Ideas"] .chip', { hasText: "Broccoli mash" }).click();
  let rows = await until(() => planRows(mido.p), (r) => /Broccoli mash New/.test(r[1] ?? ""));
  check(rows[1] === `${label(1)} Broccoli mash New` && same(plan()[day(1)], [{ food: "Broccoli mash", recipe: "broccoli-mash" }]) && same(Object.keys(saves(mido).at(-1)?.args?.p_days ?? {}), [day(1)]), "a tap on an idea saves that one day with the idea's id, and the row says New", { row: rows[1], stored: plan()[day(1)] });

  // ---- 3. From the row to how it is made, and from there onto another day.
  await until(() => mido.p.locator("main button", { hasText: "Fill the week" }).isEnabled().catch(() => false), (x) => x);
  await planRow(mido.p, 1).click();
  s = await opened(mido.p);
  check(!!s && s.links.includes("How to make it"), "the sheet of a day planned from an idea has the link to how it is made", s);
  await mido.p.locator(".sheet a", { hasText: "How to make it" }).click();
  await mido.p.waitForURL("**/baby/meals/guide/broccoli-mash");
  page = await text(mido.p);
  check(/Broccoli mash/.test(await mido.p.locator("h1").first().innerText()) && /You need 3 or 4 broccoli florets/i.test(page) && /How Steam or boil in plain water until very soft, 8 to 10 minutes\./i.test(page) && /At this age: smooth or mashed\. Serve lukewarm\. Stay with the baby for the whole meal\./.test(page) && /Plan it/.test(page), "the idea's page says what is needed, how it is made and how it is served at her age, with Plan it", page);
  check(/Stay with the baby for the whole meal\. Not yet read by a paediatrician\./.test(page), "under how it is served, the idea's page says that no paediatrician has read it yet", page);
  await shot(mido.p, "idea");
  await mido.p.getByRole("button", { name: "Plan it", exact: true }).click();
  s = await opened(mido.p);
  const dayButtons = s?.buttons.filter((x) => x.text !== "") ?? []; // the sheet's own close button holds no words
  check(s?.title === "Which day?" && dayButtons.length === 7 && same(dayButtons[1], { text: `${label(1)} planned`, off: true }) && same(dayButtons[2], { text: label(2), off: false }), "Plan it asks which day: seven, and the day that holds the idea already says planned and cannot be tapped", dayButtons);
  await mido.p.locator(".sheet button", { hasText: label(2) }).click();
  await mido.p.waitForURL("**/baby/meals/plan");
  rows = await until(() => planRows(mido.p), (r) => /Broccoli mash/.test(r[2] ?? ""));
  check(rows[2] === `${label(2)} Broccoli mash New` && same(plan()[day(2)], [{ food: "Broccoli mash", recipe: "broccoli-mash" }]), `planned onto ${label(2)} from the idea's page, and back on the plan`, { row: rows[2], stored: plan()[day(2)] });

  // ---- 3b. A tap on a day reads the plan again, from the phone (her row), before it saves:
  // what the other parent did to a day while this idea's page was open is not replaced by the
  // day as the page first read it, and a reading that fails says so in the sheet and saves nothing.
  const IDEA_ROW = { food: "Broccoli mash", recipe: "broccoli-mash" };
  const IDEA_PAGE = "/baby/meals/guide/broccoli-mash";
  const NOT_SAVED = "Could not save the plan. Try again.";
  const CHANGED = "That day changed. Pick again.";
  await go(mido.p, IDEA_PAGE);
  // A mark a reload of the page would lose.
  await mido.p.evaluate(() => void (window.__opened = true));
  const samePage = async () => at(mido.p) === IDEA_PAGE && (await mido.p.evaluate(() => window.__opened === true).catch(() => false));
  const planIt = async () => {
    await mido.p.getByRole("button", { name: "Plan it", exact: true }).click();
    return opened(mido.p);
  };
  await planIt();
  const sentIdea = saves(mido).length;
  const reads = () => mido.calls.filter((c) => c.fn === "care_subjects").length;
  /** The sheet's one notice, or "" while it has none. */
  const notice = () => mido.p.evaluate(() => (document.querySelector('.sheet [role="alert"]')?.textContent ?? "").replace(/\s+/g, " ").trim());
  /** A tap on a day: the notice of the tap before is gone first, so what is read after is this tap's own. */
  const tapDay = async (n) => {
    await mido.p.locator(".sheet button", { hasText: label(n) }).click();
    await until(notice, (x) => x === "", 2_000);
  };
  const dayButton = (sh, n) => sh?.buttons.find((y) => y.text.startsWith(label(n))) ?? null;
  // With no signal a tap asks nothing and sends nothing.
  let readsBefore = reads();
  await mido.ctx.setOffline(true);
  await mido.p.locator(".sheet button", { hasText: label(4) }).click();
  let said = await until(notice, (x) => x !== "", 5_000);
  await mido.ctx.setOffline(false);
  check(said === NOT_SAVED && reads() === readsBefore && saves(mido).length === sentIdea && plan()[day(4)] === undefined && (await samePage()), "with no signal a tap on a day reads nothing, sends nothing and says it could not save", { said, read: reads() - readsBefore, sent: saves(mido).length - sentIdea, stored: plan()[day(4)] });
  // A signal that leads nowhere: the reading fails, the sheet says so, and the page is not thrown away.
  mido.down.add("care_subjects");
  readsBefore = reads();
  await tapDay(4);
  said = await until(notice, (x) => x !== "", 12_000);
  mido.down.delete("care_subjects");
  s = await sheet(mido.p);
  check(said === NOT_SAVED && saves(mido).length === sentIdea && plan()[day(4)] === undefined && (await samePage()) && s?.title === "Which day?" && same(dayButton(s, 4), { text: label(4), off: false }), "connected, but the plan cannot be read: the tap saves nothing and says so in the sheet, the page is not reloaded, and the day can be tapped again", { said, sent: saves(mido).length - sentIdea, samePage: await samePage(), buttons: s?.buttons });
  // Closed with a notice showing: it opens again with none.
  await mido.p.locator('.sheet button[aria-label="Close"]').click();
  await until(() => sheet(mido.p), (x) => !x, 5_000);
  s = await planIt();
  check((await notice()) === "" && same(dayButton(s, 4), { text: label(4), off: false }), "the sheet closed with a notice opens again with none", s?.buttons);
  // The sheet closed while the plan is being read: that tap is dropped.
  mido.slow.set("care_subjects", 1500);
  readsBefore = reads();
  await mido.p.locator(".sheet button", { hasText: label(4) }).click();
  const checking = await until(() => sheet(mido.p), (x) => dayButton(x, 4)?.text === `${label(4)} Checking…`, 1_000);
  await mido.p.locator('.sheet button[aria-label="Close"]').click();
  await until(() => reads() > readsBefore, (x) => x, 5_000);
  await new Promise((r) => setTimeout(r, 2500));
  mido.slow.delete("care_subjects");
  const closed = (await sheet(mido.p)) === null;
  s = await planIt();
  check(closed && same(dayButton(checking, 4), { text: `${label(4)} Checking…`, off: true }) && saves(mido).length === sentIdea && plan()[day(4)] === undefined && (await samePage()) && (await notice()) === "" && same(dayButton(s, 4), { text: label(4), off: false }), "a tap reads Checking… while the plan is read; closed meanwhile, that tap saves nothing, and the sheet opens again with no notice and the day to tap", { closed, checking: dayButton(checking, 4), sent: saves(mido).length - sentIdea, stored: plan()[day(4)], buttons: s?.buttons });
  // She puts this same idea on a day, on her own phone: the tap on that day saves nothing and says so.
  rpc(DANA, "subject_meal_plan_save", { p_subject_id: LANA, p_days: { [day(6)]: [IDEA_ROW] } });
  await tapDay(6);
  s = await until(() => sheet(mido.p), (x) => !!dayButton(x, 6)?.off && /planned$/.test(dayButton(x, 6).text), 10_000);
  said = await notice();
  check((await samePage()) && said === CHANGED && saves(mido).length === sentIdea && same(plan()[day(6)], [IDEA_ROW]) && same(dayButton(s, 6), { text: `${label(6)} planned`, off: true }), "a day that took this idea on the other parent's phone while the page was open: the tap saves nothing, says the day changed, and the day now reads planned", { said, sent: saves(mido).length - sentIdea, buttons: s?.buttons });
  // She fills another day: three meals is the most at this age.
  const THREE = [{ food: "Banana" }, { food: "Avocado" }, { food: "Lentils" }];
  rpc(DANA, "subject_meal_plan_save", { p_subject_id: LANA, p_days: { [day(4)]: THREE } });
  await tapDay(4);
  s = await until(() => sheet(mido.p), (x) => !!dayButton(x, 4)?.off && /full$/.test(dayButton(x, 4).text), 10_000);
  said = await notice();
  check((await samePage()) && said === CHANGED && saves(mido).length === sentIdea && same(plan()[day(4)], THREE) && same(dayButton(s, 4), { text: `${label(4)} full`, off: true }), "a day she filled meanwhile: the tap saves nothing, says the day changed, and the day now reads full", { said, sent: saves(mido).length - sentIdea, stored: plan()[day(4)], buttons: s?.buttons });
  // Then she plans another day with a food from the log: the idea goes after her meal, which stays.
  rpc(DANA, "subject_meal_plan_save", { p_subject_id: LANA, p_days: { [day(5)]: [{ food: "Banana" }] } });
  await mido.p.locator(".sheet button", { hasText: label(5) }).click();
  await mido.p.waitForURL("**/baby/meals/plan");
  check(same(plan()[day(5)], [{ food: "Banana" }, IDEA_ROW]) && saves(mido).length === sentIdea + 1 && same(saves(mido).at(-1)?.args?.p_days, { [day(5)]: [{ food: "Banana" }, IDEA_ROW] }), "a day the other parent planned while the page was open: the idea is added after her meal, and her meal is still stored", { stored: plan()[day(5)], sent: saves(mido).at(-1)?.args?.p_days });
  // The split second between the reading and the save (migration 7095): she puts this same idea
  // on an empty day after the tap read it and before the save arrives. The save says what it
  // read; the database stores nothing over hers; the sheet says the day changed, reads the plan
  // again and shows the day as "planned".
  await go(mido.p, IDEA_PAGE);
  await planIt();
  let between = null;
  mido.before.set("subject_meal_plan_save", () => void (between = rpc(DANA, "subject_meal_plan_save", { p_subject_id: LANA, p_days: { [day(3)]: [IDEA_ROW] } })));
  const sentRace = saves(mido).length;
  const readRace = reads();
  await tapDay(3);
  said = await until(notice, (x) => x !== "", 10_000);
  s = await until(() => sheet(mido.p), (x) => same(dayButton(x, 3), { text: `${label(3)} planned`, off: true }), 10_000);
  const race = saves(mido).at(-1)?.args;
  check(JSON.parse(between ?? "{}").ok === true && same(race?.p_read, { [day(3)]: null }) && same(race?.p_days, { [day(3)]: [IDEA_ROW] }) && said === CHANGED && saves(mido).length === sentRace + 1 && reads() === readRace + 2 && same(plan()[day(3)], [IDEA_ROW]) && at(mido.p) === IDEA_PAGE && same(dayButton(s, 3), { text: `${label(3)} planned`, off: true }), "the other parent puts this idea on an empty day after the tap read it and before its save arrives: the save says what it read, the database stores nothing over hers, and the sheet says the day changed, reads the plan again and shows the day planned", { between, read: race?.p_read, said, sent: saves(mido).length - sentRace, reads: reads() - readRace, stored: plan()[day(3)], buttons: s?.buttons });
  await shot(mido.p, "plan-it-changed-in-between");
  // The week goes back to what the next part starts from, and is checked.
  rpc(MIDO, "subject_meal_plan_save", { p_subject_id: LANA, p_days: { [day(3)]: null, [day(4)]: null, [day(5)]: null, [day(6)]: null } });
  const back = plan();
  check(same(Object.keys(back).sort(), [0, 1, 2].map(day)) && same(back[day(0)], [{ food: "Carrot" }]) && same(back[day(1)], [IDEA_ROW]) && same(back[day(2)], [IDEA_ROW]), "the week is back as section 4 starts from: Carrot today, the idea on the next two days", back);
  await go(mido.p, "/baby/meals/plan");

  // ---- 4. Fill the week: read again first, looked at, then saved in one call, only into the empty rows.
  // First the other parent changes the week while the sheet is open, twice: a day it does not
  // fill (the meals were chosen around it), then one it fills. Each time Use these reads the plan
  // first, saves nothing, and the plan shows her meal.
  for (const [n, what] of [[2, "a day it does not fill"], [5, "a day it fills"]]) {
    await until(() => mido.p.locator("main button", { hasText: "Fill the week" }).isEnabled().catch(() => false), (x) => x);
    const was = saves(mido).length;
    const kept = plan()[day(n)] ?? null;
    await mido.p.getByRole("button", { name: "Fill the week", exact: true }).click();
    const open = await filled(mido.p);
    rpc(DANA, "subject_meal_plan_save", { p_subject_id: LANA, p_days: { [day(n)]: [{ food: "Pear" }] } });
    await mido.p.locator(".sheet").getByRole("button", { name: "Use these", exact: true }).click();
    // Read as it is now, without waiting for one to come.
    const said = await until(() => mido.p.evaluate(() => document.querySelector('main p.notice[role="alert"]')?.innerText.replace(/\s+/g, " ").trim() ?? ""), (x) => x === "The week changed. Look again.");
    rows = await until(() => planRows(mido.p), (r) => r[n]?.startsWith(`${label(n)} Pear`));
    const held = plan();
    check(!!open && open.rows.some((r) => r.startsWith(label(5))) && !open.rows.some((r) => r.startsWith(label(2))) && said === "The week changed. Look again." && rows[n]?.startsWith(`${label(n)} Pear`) && saves(mido).length === was && same(held[day(n)], [{ food: "Pear" }]) && [3, 4, 5, 6].filter((x) => x !== n).every((x) => held[day(x)] === undefined) && !(await sheet(mido.p)), `the other parent plans ${what} while Fill the week is open: Use these reads the plan first, saves none of its meals, keeps her Pear, shows it on the row and says the week changed`, { proposed: open?.rows, said, rows, sent: saves(mido).length - was, stored: held });
    if (n === 5) await shot(mido.p, "fill-week-changed");
    // The day goes back to what it held, and the plan opens afresh for what follows.
    rpc(DANA, "subject_meal_plan_save", { p_subject_id: LANA, p_days: { [day(n)]: kept } });
    await go(mido.p, "/baby/meals/plan");
  }
  // The split second between the reading and the save (migration 7095): she plans a day Use these
  // fills after it read the week and before its save arrives. The save says the whole week it
  // read; the database stores none of its meals, and the plan says the week changed.
  {
    await until(() => mido.p.locator("main button", { hasText: "Fill the week" }).isEnabled().catch(() => false), (x) => x);
    const was = saves(mido).length;
    await mido.p.getByRole("button", { name: "Fill the week", exact: true }).click();
    await filled(mido.p);
    let between = null;
    mido.before.set("subject_meal_plan_save", () => void (between = rpc(DANA, "subject_meal_plan_save", { p_subject_id: LANA, p_days: { [day(5)]: [{ food: "Pear" }] } })));
    await mido.p.locator(".sheet").getByRole("button", { name: "Use these", exact: true }).click();
    const said = await until(() => mido.p.evaluate(() => document.querySelector('main p.notice[role="alert"]')?.innerText.replace(/\s+/g, " ").trim() ?? ""), (x) => x === "The week changed. Look again.");
    rows = await until(() => planRows(mido.p), (r) => r[5]?.startsWith(`${label(5)} Pear`));
    const held = plan();
    const race = saves(mido).at(-1)?.args;
    check(JSON.parse(between ?? "{}").ok === true && same(Object.keys(race?.p_read ?? {}).sort(), [0, 1, 2, 3, 4, 5, 6].map(day)) && same(Object.keys(race?.p_days ?? {}).sort(), [3, 4, 5, 6].map(day)) && said === "The week changed. Look again." && rows[5]?.startsWith(`${label(5)} Pear`) && saves(mido).length === was + 1 && same(held[day(5)], [{ food: "Pear" }]) && [3, 4, 6].every((x) => held[day(x)] === undefined) && !(await sheet(mido.p)), "the other parent plans a day Use these fills after it read the week and before its save arrives: the save says the week it read, the database stores none of its meals, the plan shows her Pear and says the week changed", { between, read: Object.keys(race?.p_read ?? {}), days: Object.keys(race?.p_days ?? {}), said, rows, sent: saves(mido).length - was, stored: held });
    await shot(mido.p, "fill-week-changed-in-between");
    rpc(DANA, "subject_meal_plan_save", { p_subject_id: LANA, p_days: { [day(5)]: null } });
    await go(mido.p, "/baby/meals/plan");
  }
  // The other parent plans Monday on her own phone, after this page was opened.
  rpc(DANA, "subject_meal_plan_save", { p_subject_id: LANA, p_days: { [day(3)]: [{ food: "Mango" }] } });
  const before = saves(mido).length;
  await mido.p.getByRole("button", { name: "Fill the week", exact: true }).click();
  s = await filled(mido.p);
  check(s?.title === "Fill the week" && s.rows.length === 3 && s.rows.every((r, i) => r.startsWith(label(i + 4))) && !s.rows.some((r) => ALLERGEN_IDEA.test(r)) && !/ New$/.test(s.rows[0]) && s.rows.filter((r) => / New$/.test(r)).length <= 1 && saves(mido).length === before, "Fill the week reads the week again (the day the other parent just planned is not in it), shows a meal for each of the three empty days, saves nothing yet, proposes no new allergen while the rash is on record, and no new food the day after her new one", s?.rows);
  await shot(mido.p, "fill-sheet");
  const proposed = s?.rows ?? [];
  await mido.p.locator(".sheet").getByRole("button", { name: "Use these", exact: true }).click();
  rows = await until(() => planRows(mido.p), (r) => r.length === 7 && r.every((x) => !/Nothing planned/.test(x)));
  // The rows change at once; the save goes after the plan is read again, so wait for it to be stored.
  const stored = await until(() => plan(), (p) => Object.keys(p).length === 7);
  const sent = saves(mido).slice(before);
  check(rows.every((x) => !/Nothing planned/.test(x)) && Object.keys(stored).length === 7 && sent.length === 1 && same(Object.keys(sent[0].args.p_days).sort(), [4, 5, 6].map(day)) && same(stored[day(0)], [{ food: "Carrot" }]) && same(stored[day(1)], [{ food: "Broccoli mash", recipe: "broccoli-mash" }]) && same(stored[day(3)], [{ food: "Mango" }]), "Use these saves the three days in one call and leaves the four that were planned as they were, the other parent's too", { rows, sent: sent.map((c) => Object.keys(c.args.p_days)) });
  check(proposed.length === 3 && proposed.every((r, i) => r.replace(/ New$/, "").endsWith(stored[day(i + 4)]?.[0]?.food ?? "?")), "what was saved is what was shown", { proposed, stored });
  const gone = await until(() => mido.p.locator("main button", { hasText: "Fill the week" }).count(), (c) => c === 0);
  check(gone === 0, "with every row filled, Fill the week is gone");
  await shot(mido.p, "plan-filled");
  // The Calendar says the week as the plan does, for the same person: a parent reads the meals planned from an idea.
  let cal = await calendarMeals(mido.p);
  check(Object.keys(cal).length === 7 && sameDays(cal, calendarWant(true)) && same(cal[day(1)], ["Broccoli mash"]), "after Fill the week, a parent's Calendar has the seven days as the plan stores them, the meals planned from an idea among them", { calendar: cal, want: calendarWant(true) });
  await shot(mido.p, "calendar-parent");

  // ---- 5. The guide: her age, her log, the ideas that are offered, and what waits.
  await go(mido.p, "/baby/meals/guide");
  page = await text(mido.p);
  let listed = await guideIdeas(mido.p);
  check(/Around 6 months One meal a day to start/i.test(page) && /A reaction on record: egg\./.test(page) && /Ask the doctor before a new allergen: a reaction or an allergy is on record\./.test(page) && !/One new one at a time/.test(page) && /Not yet/.test(page) && /NHS first foods guidance\./.test(page), "the guide says her age's lines, that a reaction is on record after egg, and to ask the doctor before a new allergen", page);
  check(listed[0] === "Broccoli mash" && listed.length >= 10 && !listed.some((i) => ALLERGEN_IDEA.test(i)) && listed.includes("Carrot mash"), "its ideas, the fold opened: the plain ones for her age, and none with an allergen while the rash is on record", listed);
  check(/NHS first foods guidance\. Not yet read by a paediatrician\. The doctor knows this child\./.test(page) && !/It is general/.test(page), "the guide's last line credits the NHS and says that no paediatrician has read it yet", page);
  await shot(mido.p, "guide");
  await go(mido.p, "/baby/meals/guide/egg-hard-boiled");
  page = await text(mido.p);
  check(/Not offered: a reaction or an allergy is on record\. Ask the doctor first\./.test(page) && !/Plan it/.test(page), "an idea that is held says so on its own page and cannot be planned from it", page);
  await go(mido.p, "/baby/meals/guide/no-such-idea");
  check(at(mido.p) === "/baby/meals/guide", "an address that is no idea goes to the guide", at(mido.p));
  await go(mido.p, "/baby/meals/guide/omelette-fingers");
  check(at(mido.p) === "/baby/meals/guide", "an idea for an older baby is not shown at her age", at(mido.p));

  // ---- 6. What to buy.
  await go(mido.p, "/baby/meals/plan/buy");
  const buy = (await mido.p.locator("main ul.card > li").allInnerTexts()).map(words);
  check(buy[0] === "Carrot Today" && buy[1] === `Broccoli ${label(1)}` && buy.filter((x) => /^Broccoli /.test(x)).length === 1 && (await mido.p.getByRole("button", { name: "Copy the list" }).count()) === 1, "the list to buy has each thing once, with the first day it is needed, and a button to copy it", buy);
  await shot(mido.p, "buy");

  // ---- 7. Parents first: a carer is shown none of it.
  await go(luda.p, "/baby/meals/plan");
  rows = await planRows(luda.p);
  page = await text(luda.p);
  check(rows[1] === `${label(1)} Nothing planned` && !/Broccoli|Fill the week|Food guide|To buy|Only parents/.test(page) && /A parent sets the plan\./.test(page), "a carer's plan: a row planned from an idea reads Nothing planned, with no button, no doors and no idea's name", { rows, page });
  await shot(luda.p, "carer-plan");
  cal = await calendarMeals(luda.p);
  check(sameDays(cal, calendarWant(false)) && cal[day(1)] === undefined && same(cal[day(0)], ["Carrot"]) && !/Broccoli mash/.test(await text(luda.p)), "a carer's Calendar leaves out the meals planned from an idea, as her plan does, and keeps the rest", { calendar: cal, want: calendarWant(false) });
  for (const route of ["/baby/meals/guide", "/baby/meals/guide/broccoli-mash", "/baby/meals/plan/buy"]) {
    await goBack(luda.p, route);
    check(at(luda.p) === "/baby/meals" && !/mash|Food guide/i.test(await text(luda.p)), `a carer: ${route} goes back to Meals`, at(luda.p));
  }

  // ---- 8. Log it for a meal planned from an idea that is new to her log: the sheet, with First time, never one tap.
  week({ 0: [{ food: "Courgette mash", recipe: "courgette-mash" }] });
  await go(mido.p, "/baby/meals");
  const mealsBefore = meals().length;
  await mido.p.getByRole("button", { name: "Log it", exact: true }).click();
  await opened(mido.p);
  const form = await mido.p.evaluate(() => {
    const d = document.querySelector('.sheet[role="dialog"]');
    const first = [...d.querySelectorAll("button.chip")].find((c) => c.textContent.trim() === "First time");
    return { box: d.querySelector("input.input")?.value ?? null, firstTime: first?.getAttribute("aria-pressed") === "true", allergen: d.querySelector('select[aria-label="Allergen in it"]')?.value ?? null };
  });
  check(same(form, { box: "Courgette mash", firstTime: true, allergen: "None" }) && meals().length === mealsBefore, "Log it for an idea not in her log opens the sheet with the food and First time filled in, and saves nothing by itself", form);
  await shot(mido.p, "log-idea");

  // ---- 8b. The safety fixes of 7 December, while the egg rash is on record (docs/HEALTH_CLAIMS.md, P9 and P25).
  // A meal planned before the reaction that now rules it out: the egg idea, and an omelette typed by hand.
  week({ 0: [{ food: "Carrot" }], 1: [{ food: "Hard-boiled egg, mashed", recipe: "egg-hard-boiled", allergen: "Egg" }], 2: [{ food: "Omelette" }] });
  await go(mido.p, "/baby/meals/plan");
  rows = await planRows(mido.p);
  page = await text(mido.p);
  check(rows[1] === `${label(1)} Hard-boiled egg, mashed Rash on record` && rows[2] === `${label(2)} Omelette Rash on record` && /To buy this week 1 thing/.test(page), "a meal planned before a reaction that rules it out says Rash on record on its row, where New stood, and is not counted to buy", { rows, page });
  await shot(mido.p, "planned-before-reaction");
  await go(mido.p, "/baby/meals/plan/buy");
  const buyLeft = (await mido.p.locator("main ul.card > li").allInnerTexts()).map(words);
  check(same(buyLeft, ["Carrot Today"]), "the list to buy leaves out the egg and the omelette, and keeps the carrot", buyLeft);
  await go(luda.p, "/baby/meals/plan");
  rows = await planRows(luda.p);
  check(rows[2] === `${label(2)} Omelette Rash on record`, "a carer reads Rash on record on the omelette typed by hand too", rows);
  // In her log since yesterday: honey, which the guide's Not yet list rules out, and a mayo sandwich saved with None, whose name holds egg.
  logMeal(26, { food: "Honey" });
  logMeal(27, { food: "Mayo sandwich" });
  week({ 0: [{ food: "Honey" }] });
  await go(mido.p, "/baby/meals/plan");
  await planRow(mido.p, 1).click();
  s = await opened(mido.p);
  check(!!s && !s.foods.includes("Honey") && !s.foods.includes("Mayo sandwich") && s.foods.includes("Carrot") && s.foods.includes("Banana"), "the day's sheet has no chip of the honey, nor of the mayo sandwich after the egg rash, and still has the carrot and the banana", s?.foods);
  await go(mido.p, "/baby/meals/plan");
  await mido.p.getByRole("button", { name: "Fill the week", exact: true }).click();
  s = await filled(mido.p);
  check(!!s && s.rows.length === 6 && !s.rows.some((r) => /honey|mayo/i.test(r)) && s.rows.some((r) => /Carrot|Avocado|Banana|Lentils/.test(r)), "Fill the week brings back neither, and still plans the foods she eats", s?.rows);
  await go(mido.p, "/baby/meals");
  const heldBefore = meals().length;
  await mido.p.getByRole("button", { name: "Log it", exact: true }).click();
  await opened(mido.p);
  const heldBox = await mido.p.evaluate(() => document.querySelector('.sheet[role="dialog"] input.input')?.value ?? null);
  check(heldBox === "Honey" && meals().length === heldBefore, "Log it for honey planned today opens the sheet and saves nothing in one tap", { box: heldBox, saved: meals().length - heldBefore });
  await shot(mido.p, "log-not-yet");
  unlog("Honey");
  unlog("Mayo sandwich");

  // ---- 9. With nothing on record: the first allergens are offered, and the guide says how one goes in.
  psql(`update public.care_entries set deleted_at = now() where subject_id = '${LANA}' and type_id = 'lana.meal' and payload->>'reaction' <> 'None';`);
  week({ 0: [{ food: "Carrot" }] });
  await go(mido.p, "/baby/meals/plan");
  await planRow(mido.p, 1).click();
  s = await opened(mido.p);
  check(same(s?.ideas.slice(-2), ["Hard-boiled egg, mashed", "Banana with peanut butter"]) && s.ideas.length === 6, "with no reaction on record the sheet's last two ideas are the first allergens: egg, then peanut", s?.ideas);
  await mido.p.locator('.sheet [aria-label="Ideas"] .chip', { hasText: "Hard-boiled egg, mashed" }).click();
  rows = await until(() => planRows(mido.p), (r) => /egg/i.test(r[1] ?? ""));
  await until(() => plan()[day(1)], (d) => !!d);
  check(same(plan()[day(1)], [{ food: "Hard-boiled egg, mashed", recipe: "egg-hard-boiled", allergen: "Egg" }]), "an allergen idea is stored with its allergen", plan()[day(1)]);
  await until(() => mido.p.locator("main button", { hasText: "Fill the week" }).isEnabled().catch(() => false), (x) => x);
  await mido.p.getByRole("button", { name: "Fill the week", exact: true }).click();
  s = await filled(mido.p);
  const newAllergens = (s?.rows ?? []).map((r, i) => ({ r, i })).filter((x) => ALLERGEN_IDEA.test(x.r));
  check(s?.rows.length === 5 && newAllergens.length === 1 && /peanut/i.test(newAllergens[0].r) && newAllergens[0].i >= 2, "Fill the week proposes one more new allergen, peanut, three days or more after the egg a parent planned", s?.rows);
  await shot(mido.p, "fill-allergens");
  await go(mido.p, "/baby/meals/guide");
  page = await text(mido.p);
  listed = await guideIdeas(mido.p);
  check(/One new one at a time, a small taste, on a day with no illness\./.test(page) && /With eczema or a known food allergy, ask the doctor before a new one\./.test(page) && !/Ask the doctor before a new allergen/.test(page) && listed.includes("Hard-boiled egg, mashed Egg") && listed.includes("Banana with peanut butter Peanut"), "with nothing on record the guide says how a new allergen goes in, and lists the egg and the peanut ideas, each with its pill", { page, listed });
  await go(mido.p, "/baby/meals/guide/egg-hard-boiled");
  page = await text(mido.p);
  check(/The first time: a small taste, early in the day, and no other new food that day\./.test(page) && /Plan it/.test(page), "the egg idea's page says how a first time goes, and can be planned", page);
  await shot(mido.p, "idea-egg");
  // Potato is not in her log: the fish idea would bring two new things, so it waits and cannot be planned from its page.
  await go(mido.p, "/baby/meals/guide/white-fish-potato-mash");
  page = await text(mido.p);
  check(/The other food in it is not in the log yet\. Offer that one on its own first, so that only one thing is new\./.test(page) && !/Plan it/.test(page), "a first allergen with another food that is not in her log says so, and has no Plan it", page);
  // Yoghurt is neither mashed nor warm: its page says only to stay with the baby.
  await go(mido.p, "/baby/meals/guide/plain-yoghurt");
  page = await text(mido.p);
  check(/Stay with the baby for the whole meal\./.test(page) && !/Serve lukewarm|At this age/.test(page), "an idea that is not cooked says neither the age's texture nor to serve it lukewarm", page);

  // ---- 9b. First tastes, with nothing on record (P19, P25, P27).
  // A food typed on the plan whose name holds an allergen is a first taste on its day.
  week({ 0: [{ food: "Carrot" }], 1: [{ food: "Peanut butter toast" }] });
  await go(mido.p, "/baby/meals/plan");
  await mido.p.getByRole("button", { name: "Fill the week", exact: true }).click();
  s = await filled(mido.p);
  const firsts = (s?.rows ?? []).map((r, i) => ({ r, i })).filter((x) => ALLERGEN_IDEA.test(x.r));
  check(s?.rows.length === 5 && firsts.length === 1 && firsts[0].i >= 2, "with Peanut butter toast typed for tomorrow, Fill the week puts the first allergen three days or more after it", s?.rows);
  // An egg yolk saved with Egg does not count egg as tried.
  logMeal(50, { food: "Egg yolk", allergen: "Egg" });
  await go(mido.p, "/baby/meals/guide");
  page = await text(mido.p);
  check(/Logged, too soon to say: egg\./.test(page) && !/Logged, no reaction on record: egg/.test(page), "an egg yolk saved with Egg: the guide does not say egg is in with no reaction", page);
  await go(mido.p, "/baby/meals/guide/egg-hard-boiled");
  page = await text(mido.p);
  check(/The first time: a small taste, early in the day, and no other new food that day\./.test(page), "and the whole egg is still a first time on its page", page);
  unlog("Egg yolk");
  // The three days hold on the day's sheet and in Plan it. The egg idea is planned for tomorrow.
  week({ 0: [{ food: "Carrot" }], 1: [{ food: "Hard-boiled egg, mashed", recipe: "egg-hard-boiled", allergen: "Egg" }] });
  const PEANUT_IDEA = "Banana with peanut butter";
  await go(mido.p, "/baby/meals/plan");
  await planRow(mido.p, 2).click();
  s = await opened(mido.p);
  const near = s?.ideas ?? [];
  await go(mido.p, "/baby/meals/plan");
  await planRow(mido.p, 4).click();
  s = await opened(mido.p);
  check(near.length > 0 && !near.includes(PEANUT_IDEA) && !!s?.ideas.includes(PEANUT_IDEA), `the peanut idea is not offered on ${label(2)}, the day after the first egg, and is on ${label(4)}, three days after`, { [label(2)]: near, [label(4)]: s?.ideas });
  await go(mido.p, "/baby/meals/guide/banana-peanut-butter");
  await mido.p.getByRole("button", { name: "Plan it", exact: true }).click();
  // For a first taste the page is read again as the sheet opens, and no day can be tapped until it lands (components/PlanIdea.tsx).
  s = await until(() => sheet(mido.p), (x) => !!x?.buttons.some((b) => b.text !== "" && !b.off), 10_000);
  const gapButtons = s?.buttons.filter((x) => x.text !== "") ?? [];
  const gapSheet = words(await mido.p.locator('.sheet[role="dialog"]').innerText());
  check(gapButtons.length === 7 && [0, 1, 2, 3].every((i) => same(gapButtons[i], { text: `${label(i)} too soon`, off: true })) && [4, 5, 6].every((i) => same(gapButtons[i], { text: label(i), off: false })) && /A day within three days of another first taste of an allergen is not offered\./.test(gapSheet), "Plan it for the peanut idea: today and the three days after read too soon and cannot be tapped, the rest can, and one line says why", { gapButtons, gapSheet });
  await shot(mido.p, "plan-it-too-soon");
  await mido.p.locator(".sheet button", { hasText: label(4) }).click();
  await mido.p.waitForURL("**/baby/meals/plan");
  const peanutDay = await until(() => plan()[day(4)], (d) => !!d);
  check(same(peanutDay, [{ food: PEANUT_IDEA, recipe: "banana-peanut-butter", allergen: "Peanut" }]), `${label(4)} takes the peanut idea`, peanutDay);

  // ---- 9c. A reaction logged apart from the meal it may belong to (P10), and one that cannot be placed (P26).
  // A rash after "PB toast", saved with None: the toast does not place what "PB" may be, so every word of the name is read.
  logMeal(30, { food: "PB toast", reaction: "Rash" });
  await go(mido.p, "/baby/meals/guide");
  page = await text(mido.p);
  listed = await guideIdeas(mido.p);
  check(/A reaction is on record after a meal that may have held an allergen\. Nothing with an allergen is offered: ask the doctor first\./.test(page) && !listed.some((i) => ALLERGEN_IDEA.test(i)) && listed.includes("Broccoli mash"), "a rash after PB toast, saved with None, cannot be placed: the guide lists nothing with an allergen, and still lists the plain ideas", { page, listed });
  unlog("PB toast");
  // Her first egg three hours ago, saved with Egg; a rash logged on a banana half an hour ago.
  logMeal(3, { food: "Hard-boiled egg, mashed", allergen: "Egg", new_food: "Yes" });
  logMeal(0.5, { food: "Banana", reaction: "Rash" });
  await go(mido.p, "/baby/meals/guide");
  page = await text(mido.p);
  check(/A reaction on record: egg\./.test(page) && /Ask the doctor before a new allergen: a reaction or an allergy is on record\./.test(page) && !/Logged, (no reaction on record|too soon to say): egg/.test(page), "a rash logged on the next meal counts against the first egg of that morning: the guide says a reaction is on record after egg", page);
  await go(mido.p, "/baby/meals/guide/egg-hard-boiled");
  page = await text(mido.p);
  check(/Not offered: a reaction or an allergy is on record\. Ask the doctor first\./.test(page) && !/Plan it/.test(page), "and the egg idea is no longer offered", page);
  // A rash logged alone, with no food: it may have been to anything.
  logMeal(0.25, { reaction: "Rash" });
  await go(mido.p, "/baby/meals/guide");
  page = await text(mido.p);
  listed = await guideIdeas(mido.p);
  check(/A reaction is on record after a meal that may have held an allergen\. Nothing with an allergen is offered: ask the doctor first\./.test(page) && !/Ask the doctor before a new allergen/.test(page) && !listed.some((i) => ALLERGEN_IDEA.test(i)) && listed.includes("Broccoli mash"), "a rash logged with no food cannot be placed: the guide says nothing with an allergen is offered, lists none, and still lists the plain ideas", { page, listed });
  await shot(mido.p, "guide-unplaced");

  // ---- 10. The day after her first birthday: the guide has ended, and a week planned from ideas still reads for her parents, as plain foods.
  week({ 0: [{ food: "Carrot" }], 1: [{ food: "Broccoli mash", recipe: "broccoli-mash" }] });
  psql(`update public.care_subjects set birth_date = (date '${today}' - interval '1 year' - interval '1 day')::date where id = '${LANA}';`);
  await go(mido.p, "/baby/meals/plan");
  page = await text(mido.p);
  check(/Broccoli mash/.test(page) && !/Food guide|To buy this week|Fill the week/.test(page) && /Only parents see a meal planned from an idea, for now\./.test(page), "from her first birthday a parent still reads the meal planned from an idea, with no guide, no list and no Fill the week, and the line that says who sees it", page);
  await planRow(mido.p, 3).click().catch(() => {});
  s = await sheet(mido.p);
  check(!s || (s.ideas.length === 0 && !s.links.includes("How to make it") && !s.links.includes("All ideas")), "and a day's sheet offers no idea", s);
  await goBack(mido.p, "/baby/meals/guide");
  check(at(mido.p) === "/baby/meals", "the guide goes back to Meals", at(mido.p));
  await go(luda.p, "/baby/meals/plan");
  check(!/Broccoli/.test(await text(luda.p)), "a carer still does not read it");
  await shot(mido.p, "after-birthday");
}

check(errs.length === 0, "no page raised an error", errs);
await b.close();
standIn?.close();
console.log(failed ? `\n${failed} check(s) failed. Screenshots in ${out}.` : `\nEvery check passed. Screenshots in ${out}.`);
process.exit(failed ? 1 : 0);
