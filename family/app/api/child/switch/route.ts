import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { sameOrigin } from "@/lib/server/csrf";
import { meOnce } from "@/lib/server/me";
import { CHILD_COOKIE, CHILD_COOKIE_MAX_AGE } from "@/lib/child-cookie";
import { decideSwitch } from "@/lib/child-switch";

export const dynamic = "force-dynamic";

/**
 * POST child=<id>&next=<path> → this phone shows that child from now on, then a full page load
 * of `next` (303), so the layout, the kept pages and the page agree. Only in a home with two or
 * more children, only one of this home's children, only from our own pages; `next` is a path
 * of this site or Home. There is no GET switch and no link that changes the child
 * (components/ChildSwitch.tsx draws the forms). The decision is lib/child-switch.ts, tested.
 */
export async function POST(req: Request) {
  const ok = sameOrigin(req.headers, req.url);
  const form = ok ? await req.formData().catch(() => null) : null;
  const { data } = ok ? await meOnce() : { data: null };
  const answer = decideSwitch({
    sameOrigin: ok,
    me: data as { ok?: boolean; subjects?: { id: string; kind?: string | null }[] } | null,
    child: form?.get("child"),
    next: form?.get("next"),
    cookie: (await cookies()).get(CHILD_COOKIE)?.value,
  });
  if (answer.status !== 303) return NextResponse.json({ ok: false, error: answer.error }, { status: answer.status });
  // A relative Location: the browser resolves it against this site, whatever host served it.
  const out = new NextResponse(null, { status: 303, headers: { location: answer.location } });
  out.cookies.set(CHILD_COOKIE, answer.cookie, { path: "/", maxAge: CHILD_COOKIE_MAX_AGE, sameSite: "lax", secure: new URL(req.url).protocol === "https:" });
  return out;
}
