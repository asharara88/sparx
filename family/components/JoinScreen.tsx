"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, supabaseBrowser } from "@/lib/supabase/client";
import { LoginForm } from "@/app/login/LoginForm";
import { joinPath, passwordBoxesWords } from "@/lib/join";
import { choosePassword, signOutOthers } from "@/lib/password-step";
import { accountLabel } from "@/lib/phone";
import { SignOutButton } from "./SignOutButton";
import { PasswordBoxes } from "./PasswordBoxes";

export interface Invite {
  ok: true;
  state: "open" | "joined" | "used" | "expired" | "gone";
  household_id: string;
  home: string;
  display_name: string;
  role: string | null;
  invited_by: string | null;
  expires_at: string;
  /** Signed in, and the account has a password this session did not prove (migration 7101). */
  need_password?: boolean;
}

/**
 * What an invite link opens on. Signed out: who is waiting for you, and the sign-in form
 * (the device remembers the link for an hour, so a sign-in by e-mail comes back here).
 * Signed in: one tap makes this account that member and the app opens in that home.
 * The password step (migration 7101): when the account has a password this session did not
 * prove (she came by Google, an e-mail link or a reset link, and someone may have registered
 * her address first with a password of his own), she chooses hers here before she is let in.
 * Saving it replaces any other and signs every other session out. An account with no password
 * (Google only) is not asked: nobody can sign in to it with one. If another session is signed in
 * to it, the rule still stops her; the page then signs that session out and asks once more.
 */
export function JoinScreen({
  token,
  invite,
  email: emailIn,
  phone = null,
  google = false,
  reset = false,
  error = null,
}: {
  token: string | null;
  invite: Invite | null;
  email: string | null;
  /** An account made by a text has a phone number and no e-mail (components/PhoneSignIn). */
  phone?: string | null;
  google?: boolean;
  /** Came from a password-reset link (lib/join.ts afterRecovery): the boxes show whatever the link's state. */
  reset?: boolean;
  error?: "google_off" | "google" | "link" | null;
}) {
  // Who is signed in, in words: the e-mail, else the phone number; null when nobody is.
  const email = accountLabel({ email: emailIn, phone });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  // Once saved, a second tap (after a failed join) does not save again.
  const [proven, setProven] = useState(false);
  // Joining answered password_first though peek did not ask (see join below).
  const [ask, setAsk] = useState(false);
  const step = !!email && !proven && (reset ? invite?.state === "open" || invite?.state === "joined" || invite?.state === "used" : invite?.state === "open" && (invite.need_password === true || ask));

  // Remember the link on this device while signing in (lib/join.ts): once as the screen
  // opens, and again, awaited, right before a sign-in sends the browser away (Google, an
  // e-mail link), so a tap faster than the first request cannot lose the invite.
  const remember = useCallback(
    () =>
      token
        ? apiFetch("/api/join/remember", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) }).then(() => undefined, () => undefined)
        : Promise.resolve(),
    [token],
  );
  useEffect(() => {
    if (!email && invite?.state === "open") void remember();
  }, [remember, email, invite?.state]);

  async function saveAndJoin(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const boxes = passwordBoxesWords(password, again);
    if (boxes) return setMsg(boxes);
    setBusy(true);
    setMsg(null);
    const failed = await choosePassword(emailIn, password, phone);
    if (failed) {
      setBusy(false);
      return setMsg(failed);
    }
    setProven(true);
    await join(true);
  }

  async function join(afterPassword = false) {
    if (!token) return;
    setBusy(true);
    if (!afterPassword) setMsg(null);
    type Res = { ok: boolean; error?: string; message?: string; household_id?: string } | null;
    const accept = () => supabaseBrowser().rpc("member_invite_accept", { p_token: token });
    let { data, error } = await accept();
    // No boxes shown, yet the rule stops her: another session is signed in to this account. Sign
    // it out and ask once more; if the answer is the same, the account has a password: show the boxes.
    if (!afterPassword && (data as Res)?.error === "password_first") {
      await signOutOthers();
      ({ data, error } = await accept());
      if ((data as Res)?.error === "password_first") {
        setBusy(false);
        return setAsk(true);
      }
    }
    const res = data as Res;
    // Already in that home as someone else: just go there.
    const home = res?.ok || res?.error === "already_member" ? res?.household_id : null;
    if (error || !home) {
      setBusy(false);
      return setMsg(afterPassword ? `Your password is saved. ${res?.message ?? "Tap again to join."}` : (res?.message ?? error?.message ?? "Could not join. Try again."));
    }
    // This device shows that home from now on; the whole app reloads for it.
    await apiFetch("/api/home/switch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ household_id: home }) }).catch(() => null);
    window.location.assign("/");
  }

  if (!token || !invite) {
    return (
      <div className="card flex flex-col gap-3">
        <h2 className="text-2xl font-bold">That link is not one we sent</h2>
        <p className="muted">It may have been copied wrongly. Ask the person who invited you to send it again.</p>
        <Link prefetch={false} href="/login" className="btn">
          Go to sign in
        </Link>
      </div>
    );
  }

  const who = invite.invited_by ? `${invite.invited_by} added you` : "You were added";
  const as = `${invite.display_name}${invite.role ? ` (${invite.role.toLowerCase()})` : ""}`;

  if (invite.state === "gone" || invite.state === "expired" || (invite.state === "used" && !email)) {
    return (
      <div className="card flex flex-col gap-3">
        <h2 className="text-2xl font-bold">{invite.state === "expired" ? "This link is older than a week" : invite.state === "used" ? "This link has been used" : "That place is no longer there"}</h2>
        <p className="muted">
          {invite.state === "expired"
            ? `Links work for seven days. Ask ${invite.invited_by ?? "the admin"} of ${invite.home} to send a new one.`
            : invite.state === "used"
              ? `Someone has already joined ${invite.home} as ${invite.display_name}. If that was you, sign in. Otherwise ask ${invite.invited_by ?? "the admin"} for a new link.`
              : `Ask ${invite.invited_by ?? "the admin"} of ${invite.home} to add you again.`}
        </p>
        <Link prefetch={false} href="/login" className="btn">
          Go to sign in
        </Link>
      </div>
    );
  }

  if (invite.state === "joined") {
    return (
      <div className="card flex flex-col gap-3">
        <h2 className="text-2xl font-bold">You are in {invite.home}</h2>
        <p className="muted">This account is {invite.display_name} there. Signed in as {email}.</p>
        {step ? (
          <form onSubmit={saveAndJoin} className="flex flex-col gap-3">
            <PasswordBoxes password={password} again={again} onPassword={setPassword} onAgain={setAgain} google={google} />
            {msg && (
              <p className="notice notice-danger" role="alert">
                {msg}
              </p>
            )}
            <button type="submit" className="btn btn-primary min-h-[56px] text-lg" disabled={busy}>
              {busy ? "Opening…" : "Save and open"}
            </button>
          </form>
        ) : (
          <button className="btn btn-primary min-h-[56px] text-lg" onClick={() => join()} disabled={busy}>
            {busy ? "Opening…" : `Open ${invite.home}`}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="card flex flex-col gap-2">
        <h2 className="text-2xl font-bold">Join {invite.home}</h2>
        <p>
          {who} to <b>{invite.home}</b> as <b>{as}</b>.
          {step
            ? " Choose your password and you are in."
            : email
              ? " Tap below and the app opens in that home, with everything the family has logged."
              : " Sign in below with Google or any e-mail you like, and you are in."}
        </p>
        {step && (
          <>
            {/* Sign out is a form of its own, so it sits after this one: a form inside a form breaks the page. */}
            <form onSubmit={saveAndJoin} className="flex flex-col gap-3">
              <PasswordBoxes password={password} again={again} onPassword={setPassword} onAgain={setAgain} google={google} />
              {msg && (
                <p className="notice notice-danger" role="alert">
                  {msg}
                </p>
              )}
              <button type="submit" className="btn btn-primary min-h-[56px] text-lg" disabled={busy}>
                {busy ? "Joining…" : "Save and join"}
              </button>
            </form>
            <p className="muted text-sm">Signed in as {email}. Not you? Sign out, then open the link again.</p>
            <SignOutButton />
          </>
        )}
        {email && !step && (
          <>
            {msg && (
              <p className="notice notice-danger" role="alert">
                {msg}
              </p>
            )}
            <button className="btn btn-primary min-h-[56px] text-lg" onClick={() => join()} disabled={busy}>
              {busy ? "Joining…" : `Join as ${invite.display_name}`}
            </button>
            <p className="muted text-sm">Signed in as {email}. Not you? Sign out and sign in as yourself, then open the link again.</p>
            <SignOutButton />
          </>
        )}
      </div>
      {!email && (
        <div className="card">
          {error && (
            <p className="notice notice-danger mb-4" role="alert">
              {error === "google_off" ? "Google sign-in is not switched on yet. Use your e-mail for now." : error === "google" ? "Google sign-in did not finish. Try again, or use your e-mail." : "That sign-in link did not work. It may be old. Ask for a new one below."}
            </p>
          )}
          <LoginForm next={joinPath(token)} joining beforeRedirect={remember} />
        </div>
      )}
    </div>
  );
}
