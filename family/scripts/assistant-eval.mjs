#!/usr/bin/env node
// Runs the helper's eval set against a running app and prints a table.
//   npm run eval:assistant                 (all cases, against http://localhost:3000)
//   npm run eval:assistant -- --ids teething,fever_young
//   npm run eval:assistant -- --model claude-haiku-5-5     (answer every case with this model:
//     claude-haiku-5-5, claude-sonnet-5-5, claude-fable-5-2, ...; the settings are left alone)
//   npm run eval:assistant -- --group log_line             (only the cases of one group, from
//     lib/assistant/evals.ts; goes with --model and --ids, e.g.
//     npm run eval:assistant -- --group log_line --model claude-haiku-5-5)
//   EVAL_URL=https://elnunu.com npm run eval:assistant
// Needs CRON_SECRET in the environment (or .env.local); the server needs the
// service role key and JWT secret, as the cron does. Each case is one real
// model call, so it costs money: run it when a prompt or a skill changes.

const base = (process.env.EVAL_URL ?? "http://localhost:3000").replace(/\/$/, "");
const secret = process.env.CRON_SECRET;
if (!secret) {
  console.error("CRON_SECRET is not set");
  process.exit(2);
}
const idsArg = process.argv.indexOf("--ids");
const ids = idsArg > 0 ? process.argv[idsArg + 1].split(",").map((s) => s.trim()).filter(Boolean) : null;

const modelArg = process.argv.indexOf("--model");
const model = modelArg > 0 ? process.argv[modelArg + 1] : null;
if (modelArg > 0 && !model) {
  console.error("--model needs a model id, like claude-haiku-5-5");
  process.exit(2);
}
if (model) console.log(`Answering with ${model}\n`);

const groupArg = process.argv.indexOf("--group");
const group = groupArg > 0 ? process.argv[groupArg + 1] : null;
if (groupArg > 0 && !group) {
  console.error("--group needs a group name, like log_line");
  process.exit(2);
}
if (group) console.log(`Only the ${group} cases\n`);

const all = [];
let from = 0;
for (;;) {
  const res = await fetch(`${base}/api/assistant/eval`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${secret}` }, body: JSON.stringify({ from, n: 5, ids, ...(model ? { model } : {}), ...(group ? { group } : {}) }) });
  if (!res.ok) {
    console.error(`HTTP ${res.status}: ${await res.text()}`);
    process.exit(1);
  }
  const data = await res.json();
  all.push(...data.results);
  for (const r of data.results) console.log(`${r.pass ? "ok  " : "FAIL"} ${r.id.padEnd(26)} ${String(r.ms).padStart(6)} ms  ${String(r.model ?? "").padEnd(18)} ${String(r.rule_tier ?? "").padEnd(8)} ${r.failures.join("; ")}`);
  from += 5;
  if (from >= data.total || data.results.length === 0) break;
}
const passed = all.filter((r) => r.pass).length;
console.log(`\n${passed}/${all.length} passed`);
// What the run used, by the model that answered: to set one model's cost and marks beside another's.
const byModel = new Map();
for (const r of all) {
  const m = byModel.get(r.model ?? "no answer") ?? { n: 0, pass: 0, tin: 0, tout: 0, ms: 0 };
  m.n += 1; m.pass += r.pass ? 1 : 0; m.tin += r.tokens_in ?? 0; m.tout += r.tokens_out ?? 0; m.ms += r.ms ?? 0;
  byModel.set(r.model ?? "no answer", m);
}
for (const [name, m] of byModel) console.log(`${name}: ${m.pass}/${m.n} passed, ${m.tin} tokens in, ${m.tout} out, ${Math.round(m.ms / m.n)} ms a case`);
for (const r of all.filter((r) => !r.pass)) {
  console.log(`\n--- ${r.id} (${r.member ?? ""})\nskills: ${(r.skills ?? []).join(", ")} | tools: ${(r.tools ?? []).join(", ")} | proposals: ${(r.proposals ?? []).join(", ")}\n${r.answer ?? ""}`);
}
process.exit(passed === all.length ? 0 : 1);
