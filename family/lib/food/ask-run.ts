import Anthropic, { type ClientOptions } from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { HomeSummary, Me } from "@/lib/types";
import { todayYmd } from "@/lib/time";
import { ageInDays } from "@/lib/stage";
import { pickModel, routeUsage } from "@/lib/assistant/run";
import { checkAllowance } from "@/lib/assistant/allowance";
import { anthropicOptions, friendlyModelError, modelConfigured } from "@/lib/server/anthropic";
import { homeSummary } from "@/lib/server/child";
import { allergenOptions, ideasOf, mealsView, readMealLog, firstBirthdayOf } from "@/lib/server/meals";
import { ideasLevel } from "@/lib/food/guide";
import { ASK_TIMEOUT_MS, askRequest } from "@/lib/food/ask";
import { runAsk, type AskCallResult, type AskView } from "@/lib/food/ask-flow";
import type { AskReply } from "@/lib/food/ask-types";

/**
 * "Change the week" on the server: the wiring of lib/food/ask-flow.ts to the database and the
 * model. Server only. One tap is one billed request: no retry on the client or on the request,
 * no second model, no other step of any kind; the answer is numbers, checked in lib/food/ask.ts.
 * Nothing is saved here.
 */

/** The one client of this route: no retry, its own timeout. `extra` only for lib/food/ask-run.test.ts (a stand-in `fetch`). */
export function newAskClient(extra: ClientOptions = {}): Anthropic {
  return new Anthropic(anthropicOptions({ maxRetries: 0, timeout: ASK_TIMEOUT_MS, ...extra }));
}

/** What this file asks of a client: the one request. */
export type AskClient = Pick<Anthropic, "messages">;

let _client: Anthropic | null = null;
function client(): Anthropic {
  if (!_client) _client = newAskClient();
  return _client;
}

/** `ai` is left out by the route; lib/food/ask-run.test.ts passes a stand-in. */
export async function askPlanChange(supabase: SupabaseClient, me: Me, body: { child: unknown; wish: unknown }, signal?: AbortSignal, ai?: AskClient): Promise<AskReply> {
  const route = pickModel({ kind: "meal_plan" });
  const tz = me.household.timezone;
  const now = Date.now();
  const today = todayYmd(tz);
  return runAsk(
    { me, child: body.child, wish: body.wish, ideasOn: ideasLevel(process.env.MEAL_IDEAS) !== "off", signal },
    {
      configured: modelConfigured,
      async summary(child) {
        const { data, error } = await homeSummary(supabase, { shown: child });
        return error ? null : (data as HomeSummary | null);
      },
      view(summary): AskView {
        const v = mealsView(me, summary, today, tz, now);
        return {
          // The plan screen opens for this child (`mealsGate`), and the ideas are shown to this viewer for her age.
          ideas: v.meals && v.plan && v.ideas,
          parent: v.parent,
          mealType: v.mealType,
          today,
          tz,
          ageDays: ageInDays(summary.subject.birth_date, now, tz),
          ideasList: ideasOf(v),
          allergens: allergenOptions(v).filter((a) => a !== "None"),
          watch: v.watch,
          now,
          firstBirthday: firstBirthdayOf(summary.subject.birth_date),
        };
      },
      readLog(summary, view) {
        return readMealLog({ supabase, summary, mealType: view.mealType, today, tz, now });
      },
      allowance: () => checkAllowance(supabase, me),
      async call(state, wish, stop): Promise<AskCallResult> {
        const t0 = Date.now();
        const res = await (ai ?? client()).messages.create(
          {
            model: route.model,
            ...askRequest(state, wish),
          },
          { maxRetries: 0, timeout: ASK_TIMEOUT_MS, signal: stop },
        );
        return {
          stop_reason: res.stop_reason,
          content: res.content.map((b) => (b.type === "text" ? { type: "text", text: b.text } : { type: b.type })),
          usage: { ...routeUsage(route), model: res.model || route.model, input_tokens: res.usage.input_tokens, output_tokens: res.usage.output_tokens, ms: Date.now() - t0 },
        };
      },
      async audit(note, wish, usage) {
        await supabase.rpc("assistant_audit", { p_kind: "meal_plan", p_question: wish, p_answer: note, p_usage: { ...routeUsage(route), ...usage } });
      },
      friendly: friendlyModelError,
    },
  );
}
