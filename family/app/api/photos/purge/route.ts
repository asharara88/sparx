import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sameOrigin } from "@/lib/server/csrf";
import { serviceClient } from "@/lib/server/member";
import { runPhotoRemovals } from "@/lib/server/photo-removals";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST → erase, now, the files of the photos removed in the caller's home. The database
 * has already decided what was removed and listed the files; this only takes them out of
 * the bucket, for the caller's own home and nothing else. Answers `erased` and `waiting`;
 * whatever is still waiting, the daily job tries again.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req.headers, req.url)) return NextResponse.json({ ok: false, error: "cross_site" }, { status: 403 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, error: "not_signed_in" }, { status: 401 });
  const { data } = await supabase.rpc("me");
  const home = (data as { ok?: boolean; household?: { id?: string } } | null)?.household?.id;
  if (!home) return NextResponse.json({ ok: false, error: "no_member" }, { status: 403 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ ok: true, erased: 0, waiting: null, message: "The files wait for the daily job." });
  try {
    const r = await runPhotoRemovals(serviceClient(), { home });
    return NextResponse.json({ ok: true, erased: r.erased, waiting: r.failed, ...(r.error ? { message: r.error } : {}) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: "failed", message: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
