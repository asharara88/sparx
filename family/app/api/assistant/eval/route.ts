import { NextResponse } from "next/server";
import type { Me, RpcError } from "@/lib/types";
import { CASES, evalMembers, grade, type EvalMemberRow } from "@/lib/assistant/evals";
import { toLocalInput } from "@/lib/time";
import { askAssistant } from "@/lib/assistant/run";
import { validModelId } from "@/lib/assistant/model-route";
import { cronAuthorized, memberClient, serviceClient } from "@/lib/server/member";
import { platformHomeId } from "@/lib/server/platform";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * POST { from?, n?, ids?, model?, group? } with the cron secret: runs eval cases as the members
 * they name, in the first home only (a short-lived JWT per member row, so RLS
 * applies exactly as in the app) and grades each answer. `model` answers every case with
 * that model instead of the one the settings name (to compare models on the same set).
 * `group` runs only the cases of that group ("log_line"); with `ids`, the cases in both.
 * Costs real model calls;
 * run it on purpose, from scripts/assistant-eval.mjs. Never on the schedule.
 */
export async function POST(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ ok: false, error: "not_allowed" }, { status: 401 });
  let body: { from?: unknown; n?: unknown; ids?: unknown; model?: unknown; group?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    /* defaults */
  }
  if (body.model != null && !validModelId(body.model)) return NextResponse.json({ ok: false, error: "bad_request", message: "model must be a Claude model id, like claude-haiku-5-5." }, { status: 400 });
  const model = (body.model as string | undefined) ?? null;
  const ids = Array.isArray(body.ids) ? (body.ids as unknown[]).map(String) : null;
  const group = body.group == null ? null : String(body.group);
  if (group != null && !CASES.some((c) => c.group === group)) return NextResponse.json({ ok: false, error: "bad_request", message: `no eval cases in the group ${group}.` }, { status: 400 });
  const from = Math.max(0, Number(body.from) || 0);
  const n = Math.min(10, Math.max(1, Number(body.n) || 5));
  const chosen = CASES.filter((c) => (!ids || ids.includes(c.id)) && (!group || c.group === group));
  const cases = chosen.slice(from, from + n);

  let service;
  try {
    service = serviceClient();
  } catch (e) {
    return NextResponse.json({ ok: false, error: "not_configured", message: e instanceof Error ? e.message : "no service key" }, { status: 503 });
  }
  // The cases name the first home's family: never another home's member of the same name.
  const platform = await platformHomeId(service);
  if (!platform) return NextResponse.json({ ok: false, error: "no_first_home", message: "The database did not name the first home." }, { status: 503 });
  const { data: members } = await service.from("members").select("id,display_name,user_id,household_id,is_active").eq("household_id", platform).eq("is_active", true);
  const userOf = evalMembers((members as EvalMemberRow[] | null) ?? [], platform);
  const clients = new Map<string, { supabase: Awaited<ReturnType<typeof memberClient>>; me: Me }>();

  const results = [];
  for (const c of cases) {
    const t0 = Date.now();
    try {
      let cl = clients.get(c.member);
      if (!cl) {
        const who = userOf.get(c.member);
        if (!who) throw new Error(`no signed-up member of the first home named ${c.member}`);
        const supabase = await memberClient(who.userId, who.memberId);
        const { data: meData } = await supabase.rpc("me");
        const me = meData as Me | RpcError | null;
        if (!me || !me.ok) throw new Error(`could not load ${c.member}`);
        cl = { supabase, me };
        clients.set(c.member, cl);
      }
      // For the end-timer case: what is really running right now, so the grade checks the id and the time.
      const asked_at = new Date().toISOString();
      let open_timers: { id: string; type_id: string }[] | undefined;
      if (c.expect.end_timer) {
        open_timers = [] as { id: string; type_id: string }[];
        for (const s of cl.me.subjects ?? []) {
          const { data, error } = await cl.supabase.rpc("home_summary", { p_subject_id: s.id });
          const sum = data as { ok?: boolean; error?: string; ongoing?: { id?: string; type_id?: string }[] } | null;
          // No snapshot, no grade: a failed read must not pass as "nothing running".
          if (error || !sum?.ok) throw new Error(`could not read the timers for ${s.name}: ${error?.message ?? sum?.error ?? "no answer"}`);
          for (const o of sum.ongoing ?? []) if (o.id && o.type_id) open_timers.push({ id: o.id, type_id: o.type_id });
        }
      }
      const reply = await askAssistant({ supabase: cl.supabase, me: cl.me, turns: [], question: c.question, screen: c.screen ?? null, model });
      if (!reply.ok) {
        results.push({ id: c.id, pass: false, failures: [`${reply.error}: ${reply.message ?? ""}`], ms: Date.now() - t0 });
        continue;
      }
      const tz = cl.me.household.timezone;
      const run = {
        answer: reply.answer,
        skills: reply.skills.map((s) => s.id),
        tools: reply.tools,
        proposals: reply.proposals.map((p) => p.kind),
        choice: reply.choice ?? null,
        care_entries: reply.proposals.filter((p) => p.care_entry).map((p) => ({ type_id: p.care_entry!.type_id, payload: p.care_entry!.payload, at: toLocalInput(p.care_entry!.occurred_at, tz).slice(11), subject: p.care_entry!.subject_name })),
        end_timers: reply.proposals.filter((p) => p.end_timer).map((p) => ({ entry_id: p.end_timer!.entry_id, type_id: p.end_timer!.type_id, ended_at: p.end_timer!.ended_at })),
        open_timers,
        asked_at,
        rule_tier: reply.usage.rule_tier ?? null,
      };
      const g = grade(c, run);
      results.push({ id: c.id, member: c.member, pass: g.pass, failures: g.failures, answer: reply.answer, skills: run.skills, tools: run.tools, proposals: run.proposals, tokens: reply.usage.input_tokens + reply.usage.output_tokens, tokens_in: reply.usage.input_tokens, tokens_out: reply.usage.output_tokens, model: reply.usage.model, rule_tier: reply.usage.rule_tier ?? null, cache_read: reply.usage.cache_read, ms: Date.now() - t0 });
    } catch (e) {
      results.push({ id: c.id, member: c.member, pass: false, failures: [e instanceof Error ? e.message : "failed"], ms: Date.now() - t0 });
    }
  }
  return NextResponse.json({ ok: true, total: chosen.length, from, results });
}
