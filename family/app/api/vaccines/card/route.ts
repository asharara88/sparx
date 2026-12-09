import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { Me, RpcError } from "@/lib/types";
import { sameOrigin } from "@/lib/server/csrf";
import { readCardPage } from "@/lib/vaccines/card-read";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const STATUS: Record<string, number> = {
  off: 404,
  not_found: 404,
  not_allowed: 403,
  not_configured: 503,
  bad_request: 400,
  too_big: 413,
  busy: 409,
  card_limit: 429,
  limit: 429,
  unreadable: 422,
  not_card: 422,
  failed: 502,
};

/**
 * POST { child, image: data URL } → { ok, id, lines, birth_differs, card_birth } or a refusal.
 * One page of one child's vaccine card, read once into a proposal to check (lib/vaccines/card-flow.ts
 * holds the order). The photo is not kept. Signed in, from our own pages only.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req.headers, req.url)) return NextResponse.json({ ok: false, error: "bad_request", message: "Not from this app." }, { status: 403 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, error: "not_signed_in", message: "Sign in first." }, { status: 401 });
  const { data: meData } = await supabase.rpc("me");
  const me = meData as Me | RpcError | null;
  if (!me || !me.ok) return NextResponse.json({ ok: false, error: "no_member", message: "We could not load your details." }, { status: 403 });
  let body: { child?: unknown; image?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    /* refused below */
  }
  const child = typeof body.child === "string" && /^[0-9a-f-]{36}$/i.test(body.child) ? body.child : "";
  const image = typeof body.image === "string" ? body.image : "";
  if (!child || !image.startsWith("data:image/")) return NextResponse.json({ ok: false, error: "bad_request", message: "No photo." }, { status: 400 });
  try {
    const res = await readCardPage(supabase, me, child, image);
    return NextResponse.json(res, { status: res.ok ? 200 : (STATUS[res.error] ?? 422) });
  } catch (e) {
    console.error("vaccine card:", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false, error: "failed", message: "The page could not be read just now." }, { status: 502 });
  }
}
