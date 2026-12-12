import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { JOIN_COOKIE, afterRecovery, afterSignIn, inviteToken, joinPath } from "@/lib/join";
import { START_COOKIE, afterStart } from "@/lib/start-code";
import { OAUTH_VIA_COOKIE, failedReason, viaFrom, type OAuthProvider } from "@/lib/oauth";

/**
 * Where a failed sign-in lands, with a reason the screen can put into words: the invite
 * screen the device was on when there is one, else the login page. A Google or Apple tap
 * that fails on Supabase's side comes back here with the error in the query (the browser had
 * already left for Supabase's authorize endpoint), not as an error in the app: the
 * provider off is one case, a wrong or expired client secret ("Unable to exchange external
 * code") another; neither is an old e-mail link, so the screen says "Apple sign-in did not
 * finish" rather than "that link did not work". Which provider it was, the tap's cookie says.
 */
function failed(origin: string, join: string | undefined, description: string | null, via: OAuthProvider): NextResponse {
  const token = inviteToken(join);
  const res = NextResponse.redirect(new URL(`${token ? joinPath(token) : "/login"}?error=${failedReason(description, via)}`, origin));
  res.cookies.set(OAUTH_VIA_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}

/** E-mail link landing (confirm, reset, one-time link): turns the code / token into a session cookie. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  let next = url.searchParams.get("next") ?? "/";
  if (!next.startsWith("/") || next.startsWith("//")) next = "/";
  // A device that was on an invite link goes back to it once signed in (lib/join.ts).
  const jar = await cookies();
  const join = jar.get(JOIN_COOKIE)?.value;
  // A password-reset link lands on the password page, whatever redirect_to carried (Supabase
  // only honours redirect URLs that match its allow-list exactly, so no query strings); or, when
  // it was asked for on an invite link, back on that join page, where she chooses the new
  // password in its password step (migration 7101).
  if (type === "recovery") next = afterRecovery(join);
  next = afterSignIn(next, join);
  // A device that opened a start link goes to the screen that starts a home (lib/start-code.ts).
  next = afterStart(next, jar.get(START_COOKIE)?.value);
  const supabase = await createClient();
  const description = url.searchParams.get("error_description") ?? url.searchParams.get("error_code") ?? url.searchParams.get("error");

  const landed = () => {
    const res = NextResponse.redirect(new URL(next, url.origin));
    if (join) res.cookies.set(JOIN_COOKIE, "", { path: "/", maxAge: 0 });
    res.cookies.set(OAUTH_VIA_COOKIE, "", { path: "/", maxAge: 0 });
    return res;
  };
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return landed();
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return landed();
  }
  return failed(url.origin, join, description, viaFrom(jar.get(OAUTH_VIA_COOKIE)?.value));
}
