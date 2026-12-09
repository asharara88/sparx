import { NextResponse } from "next/server";
import { START_COOKIE, START_COOKIE_MAX_AGE, isCode, tidyCode } from "@/lib/start-code";

export const dynamic = "force-dynamic";

/**
 * A start code's link, /start/XXXX-XXXX-XXXX (migration 7101). The device keeps the code for a
 * day and goes to the screen that starts a home, where it is filled in: signed out, the app sends
 * her to sign in first, and every sign-in route sends a device holding the code back to that
 * screen (afterStart); the screen for an account in no home reads the same cookie. Nothing
 * is checked here and no database is called: household_create decides whether the code is good.
 * Not httpOnly: the form clears it once the home is made.
 */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = tidyCode((await params).code);
  const res = NextResponse.redirect(new URL("/me/homes/new", request.url));
  if (isCode(code)) {
    res.cookies.set(START_COOKIE, code, { path: "/", maxAge: START_COOKIE_MAX_AGE, sameSite: "lax", secure: new URL(request.url).protocol === "https:" });
  }
  return res;
}
