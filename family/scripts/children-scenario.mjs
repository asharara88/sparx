// Parents add a child, end to end (docs/DESIGN.md, "More than one child"; migration 7099): a
// parent of a one-child demo home opens Members, "Add a child", adds one and Home's switch
// appears; puts the child away with the typed name and the switch goes; brings it back. A name
// already used, a birth date in the future and a fifth child are refused in plain words; a carer
// is sent away from the address. Every check prints a line; the script exits 1 if one fails.
//
// Screenshot mode (root CLAUDE.md, "The app") against a production build, where taps work,
// on a throwaway copy of the demo database (the script adds children to Lana's home):
//   createdb -T family_shots family_kids
//   FAMILY_LOCAL_DB=family_kids npx next start
//   SCENARIO_DB=family_kids node scripts/children-scenario.mjs
// Env: SCENARIO_DB, SCENARIO_URL (default http://localhost:3000), SCENARIO_OUT (default
// /tmp/children-scenario; a screenshot per step).
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url); // Playwright: preinstalled in cloud sessions (NODE_PATH); on a laptop, npm i --no-save playwright
const { chromium } = require("playwright");

const DB = process.env.SCENARIO_DB ?? "family_kids";
const base = process.env.SCENARIO_URL ?? "http://localhost:3000";
const out = process.env.SCENARIO_OUT ?? "/tmp/children-scenario";
const MIDO = "00000000-0000-4000-8000-000000000001"; // a parent of Lana's demo home
const LILLY = "00000000-0000-4000-8000-000000000005"; // its home carer
mkdirSync(out, { recursive: true });

const psql = (sql) => {
  const file = `${out}/q.sql`;
  writeFileSync(file, sql);
  return execFileSync("psql", ["-h", "localhost", "-U", "postgres", "-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", "-d", DB, "-f", file], { encoding: "utf8", env: { ...process.env, PGPASSWORD: process.env.PGPASSWORD ?? "postgres" } });
};
// Test harness only: the browser's Supabase calls go to a placeholder host in screenshot mode,
// so RPCs are answered here from the same local database, as the signed-in member, row security on.
const lit = (v) => (v === null || v === undefined ? "null" : typeof v === "number" || typeof v === "boolean" ? String(v) : typeof v === "string" ? `'${v.replace(/'/g, "''")}'` : `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`);
const calls = [];
function rpc(as, fn, args) {
  const named = Object.entries(args ?? {}).map(([k, v]) => `${k} => ${lit(v)}`).join(", ");
  calls.push(fn);
  return psql(`\\set QUIET on\n\\o /dev/null\nselect set_config('request.jwt.claims', '{"sub":"${as}","role":"authenticated"}', false);\nset role authenticated;\n\\o\nselect coalesce(to_jsonb(public.${fn}(${named})), 'null'::jsonb)::text;\n`).trim().split("\n").pop();
}
const activeKids = () => psql(`select string_agg(s.name, ',' order by s.sort, s.created_at, s.id) from public.care_subjects s join public.members m on m.household_id = s.household_id where m.id = '${MIDO}' and s.kind = 'child' and s.is_active;`).trim();

if (activeKids() !== "Lana") {
  console.error(`Lana's home should have one child, Lana; it has ${activeKids()}. Use a fresh copy.`);
  process.exit(1);
}

let failed = 0;
const check = (ok, what, got) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || got === undefined ? "" : `: got ${JSON.stringify(got)}`}`);
};

const b = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium" });
async function as(who) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: "Asia/Dubai" });
  await ctx.addCookies([{ name: "shot_as", value: who, domain: new URL(base).hostname, path: "/" }]);
  await ctx.route("https://example.supabase.co/**", async (route) => {
    const m = new URL(route.request().url()).pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/);
    if (!m) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    try {
      route.fulfill({ status: 200, contentType: "application/json", body: rpc(who, m[1], route.request().postDataJSON()) });
    } catch (e) {
      route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ message: String(e.stderr ?? e) }) });
    }
  });
  return ctx;
}
const ctx = await as(MIDO);
const p = await ctx.newPage();
const errs = [];
p.on("pageerror", (e) => errs.push(`${new URL(p.url()).pathname}: ${e.message}`));
let n = 0;
const shot = (name) => p.screenshot({ path: `${out}/${String(++n).padStart(2, "0")}-${name}.png`, fullPage: true });
const go = async (r) => {
  const res = await p.goto(base + r, { waitUntil: "networkidle" });
  return res?.status();
};
const switchOnHome = async () => {
  await go("/");
  return p.locator('details.child-switch form[action="/api/child/switch"] input[name=child]').count();
};
const rows = () => p.locator('ul[aria-label="Children"] li').allInnerTexts();
const notice = async () => (await p.locator("main .notice").allInnerTexts()).join(" | ").trim();
const days = (k) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date(Date.now() + k * 86_400_000));
const addForm = () => p.locator('form[aria-label="Add a child"]');
async function fillAdd(name, born, sex) {
  await addForm().getByLabel("Name").fill(name);
  await addForm().getByLabel("Born").fill(born);
  if (sex) await addForm().getByRole("button", { name: sex, exact: true }).click();
}
const submitAdd = async () => {
  await addForm().locator("button[type=submit]").click();
  await p.waitForTimeout(400);
  await p.waitForLoadState("networkidle");
};

// ---- 1. One child: Members has the row, the page has no Put away, Home no switch.
check((await switchOnHome()) === 0, "one child: Home has no switch");
await go("/members");
check((await p.getByRole("link", { name: "Add a child" }).count()) === 1, "Members has one row, Add a child, for a parent");
await shot("members");
await Promise.all([p.waitForURL(/\/members\/children$/), p.getByRole("link", { name: "Add a child" }).click()]);
await p.waitForLoadState("networkidle");
check((await p.locator("h1").first().innerText()).trim() === "Children", "the row opens Children");
check(JSON.stringify((await rows()).map((r) => r.split("\n")[0])) === '["Lana"]', "the one child is listed", await rows());
check(!(await p.locator("main").innerText()).includes("Put away"), "with one child nothing can be put away");
await shot("children-one");

// ---- 2. Refused in plain words: a name already used, a future birth date, no birth date.
await fillAdd("lana", days(-100), null);
await submitAdd();
check((await notice()) === "There is already a child called lana here. Give this one another name, so nobody logs for the wrong child.", "a name already used is refused in plain words", await notice());
await fillAdd("Adam", days(1), null);
await submitAdd();
check((await notice()) === "The birth date cannot be in the future.", "a birth date in the future is refused in plain words", await notice());
await shot("refused-future");
await fillAdd("Adam", "", null);
await submitAdd();
check((await notice()) === "When was Adam born?", "no birth date is asked for", await notice());
check(!calls.includes("subject_add"), "nothing refused on the phone was sent");
// The database says the same in its own words, should the phone's check be passed by.
const dup = JSON.parse(rpc(MIDO, "subject_add", { p_name: " LANA ", p_birth_date: days(-10), p_sex: null }));
check(dup.error === "same_name" && /already a child called LANA/.test(dup.message), "the database refuses the same name too", dup);
const fut = JSON.parse(rpc(MIDO, "subject_add", { p_name: "Zed", p_birth_date: days(2), p_sex: null }));
check(fut.error === "bad_input" && fut.message === "The birth date cannot be in the future.", "and the future date", fut);
calls.length = 0;

// ---- 3. Add Adam: the list has two, each with Put away; Home has the switch.
await fillAdd("Adam", days(-200), "Boy");
await shot("add-filled");
await submitAdd();
check(calls.includes("subject_add"), "Add calls subject_add");
check((await notice()).startsWith("Adam is added."), "the form says Adam is added", await notice());
check(JSON.stringify((await rows()).map((r) => r.split("\n")[0])) === '["Lana","Adam"]', "the children in order: Lana first, Adam after", await rows());
check((await p.locator('ul[aria-label="Children"] button', { hasText: "Put away" }).count()) === 2, "with two, each row offers Put away");
check(activeKids() === "Lana,Adam", "the database has Lana and Adam", activeKids());
await shot("added");
check((await switchOnHome()) === 1, "Home now has the switch, offering one other child");
await shot("home-switch");

// ---- 4. Put Adam away with the typed name; the switch goes.
await go("/members/children");
await p.locator('ul[aria-label="Children"] button', { hasText: "Adam" }).click();
const confirm = p.locator('form[aria-label="Put Adam away"]');
check((await confirm.count()) === 1, "a tap on Adam's row asks for the name");
await confirm.getByLabel("Type Adam to confirm").fill("Ada");
check(await confirm.locator("button[type=submit]").isDisabled(), "Put away waits while the name is not Adam's");
await confirm.getByLabel("Type Adam to confirm").fill("adam");
check(!(await confirm.locator("button[type=submit]").isDisabled()), "the name in any case lets it go");
await shot("put-away-typed");
calls.length = 0;
await confirm.locator("button[type=submit]").click();
await p.waitForTimeout(400);
await p.waitForLoadState("networkidle");
check(calls.includes("subject_archive"), "Put away calls subject_archive");
check((await notice()).startsWith("Adam is put away."), "the page says Adam is put away", await notice());
check(JSON.stringify((await rows()).map((r) => r.split("\n")[0])) === '["Lana"]', "Lana alone is listed", await rows());
check((await p.locator('section[aria-label="Put away"] li').allInnerTexts()).join("|").includes("Adam"), "Adam is under Put away:");
check(psql(`select count(*) from public.care_subjects where name = 'Adam' and not is_active and household_id = (select household_id from public.members where id = '${MIDO}');`).trim() === "1", "Adam's row is kept, not deleted");
await shot("put-away");
check((await switchOnHome()) === 0, "Home has no switch again");

// ---- 5. Bring Adam back.
await go("/members/children");
calls.length = 0;
await p.locator('section[aria-label="Put away"] button', { hasText: "Adam" }).click();
await p.waitForTimeout(400);
await p.waitForLoadState("networkidle");
check(calls.includes("subject_restore"), "Bring back calls subject_restore");
check((await notice()) === "Adam is back.", "the page says Adam is back", await notice());
check(JSON.stringify((await rows()).map((r) => r.split("\n")[0])) === '["Lana","Adam"]', "Adam is back in his place", await rows());
check((await p.locator('section[aria-label="Put away"]').count()) === 0, "nothing is put away");
await shot("brought-back");
check((await switchOnHome()) === 1, "the switch is back on Home");

// ---- 6. A fifth child: refused by the database in plain words, and then not offered.
await go("/members/children");
await fillAdd("Maya", days(-30), "Girl");
await submitAdd();
check(activeKids() === "Lana,Adam,Maya", "Maya is the third", activeKids());
// The form is open with three; the fourth comes in from another phone meanwhile.
const fourth = JSON.parse(rpc(MIDO, "subject_add", { p_name: "Zayd", p_birth_date: days(-400), p_sex: "Boy" }));
check(fourth.ok === true, "a fourth child added elsewhere", fourth);
calls.length = 0;
await fillAdd("Noor", days(-5), null);
await submitAdd();
check(calls.includes("subject_add") && (await notice()) === "A home can have up to 4 children.", "a fifth child is refused in plain words", await notice());
check(activeKids() === "Lana,Adam,Maya,Zayd", "still four", activeKids());
await shot("fifth-refused");
await go("/members/children");
check((await addForm().count()) === 0 && (await p.locator("main").innerText()).includes("A home can have up to 4 children."), "with four the form is gone and one line says why");
await shot("four");

// ---- 7. A carer: no row, and the address sends her away.
const carer = await (await as(LILLY)).newPage();
await carer.goto(base + "/members/children", { waitUntil: "networkidle" });
check(!new URL(carer.url()).pathname.startsWith("/members/children"), "a carer is sent away from the address", carer.url());
await carer.goto(base + "/members", { waitUntil: "networkidle" });
check((await carer.getByRole("link", { name: "Add a child" }).count()) === 0, "a carer sees no Add a child row", carer.url());

check(errs.length === 0, "no page errors", errs);
await b.close();
console.log(failed ? `${failed} check(s) failed` : "all checks passed");
process.exit(failed ? 1 : 0);
