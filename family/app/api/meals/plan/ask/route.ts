import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { Me, RpcError } from "@/lib/types";
import { sameOrigin } from "@/lib/server/csrf";
import { friendlyModelError } from "@/lib/server/anthropic";
import { askPlanChange } from "@/lib/food/ask-run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const STATUS: Record<string, number> = {
  bad_request: 400,
  not_signed_in: 401,
  no_member: 403,
  not_allowed: 403,
  preview: 403,
  not_available: 422,
  refused: 422,
  limit: 429,
  cancelled: 499,
  failed: 502,
  no_answer: 502,
  not_configured: 503,
};

/**
 * POST { child, wish } → the changed days to look at, or a refusal. "Change the week" on This
 * week's plan (lib/food/ask-flow.ts holds the order): one booked model call a tap, a checked
 * answer, nothing saved. Signed in, from our own pages only. Closing the sheet stops the call.
 */
export async function POST(req: Request) {
  // Wired first, as the helper's route does: an abort during the sign-in and body reads is not replayed later.
  const stop = new AbortController();
  if (req.signal?.aborted) stop.abort();
  else req.signal?.addEventListener("abort", () => stop.abort(), { once: true });
  if (!sameOrigin(req.headers, req.url)) return NextResponse.json({ ok: false, error: "bad_request", message: "Not from this app." }, { status: 403 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, error: "not_signed_in", message: "Sign in first." }, { status: 401 });
  const { data: meData } = await supabase.rpc("me");
  const me = meData as Me | RpcError | null;
  if (!me || !me.ok) return NextResponse.json({ ok: false, error: "no_member", message: "We could not load your details." }, { status: 403 });
  let body: { child?: unknown; wish?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "bad_request", message: "Say what should change." }, { status: 400 });
  }
  try {
    const res = await askPlanChange(supabase, me, { child: body?.child, wish: body?.wish }, stop.signal);
    return NextResponse.json(res, { status: res.ok ? 200 : (STATUS[res.error] ?? 422) });
  } catch (e) {
    console.error("meal plan ask:", e instanceof Error ? e.name : "error");
    return NextResponse.json({ ok: false, error: "failed", message: friendlyModelError(e).message }, { status: 502 });
  }
}
