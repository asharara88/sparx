"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { GoogleButton } from "@/components/GoogleButton";
import { PhoneSignIn } from "@/components/PhoneSignIn";
import { passkeysSupported, passkeyWords } from "@/lib/passkey";

type Mode = "signin" | "signup" | "forgot" | "link" | "phone";

/** Passkey answers that come only after she picked one in the autofill: worth words on the screen. */
const PICKED_AND_FAILED = new Set(["webauthn_credential_not_found", "webauthn_verification_failed", "email_not_confirmed", "phone_not_confirmed", "user_banned"]);

/** Plain words for Supabase's error strings. */
function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "Wrong e-mail or password.";
  if (m.includes("email not confirmed")) return "Confirm your e-mail first: open the message we sent, then sign in.";
  if (m.includes("already registered") || m.includes("already been registered")) return "There is already an account for this e-mail. Sign in, or use “Forgot password”.";
  if (m.includes("rate limit")) return "Too many e-mails just now. Wait a little and try again.";
  if (m.includes("password should be")) return "Use at least 8 characters.";
  if (m.includes("failed to fetch")) return "No connection. Check the internet and try again.";
  if (m.includes("provider is not enabled") || m.includes("unsupported provider")) return "Google sign-in is not switched on yet. Use your e-mail for now.";
  return message;
}

/**
 * Sign in with Google (one tap, no password), with a text to a mobile number (components/
 * PhoneSignIn), with a passkey (offered in the e-mail box's autofill, or "Sign in with a
 * passkey"; lib/passkey.ts), or with e-mail and password. First time:
 * "Create account" with any e-mail: then start a home, or open an invite link, the only way into
 * someone else's (`joining`: opened from one, the link makes the account that member, lib/join.ts). "Forgot password" and
 * "e-mail me a link" use the same one-time link mechanism and land on /auth/callback, which
 * goes back to the invite the device was on; a password sign-in goes to `next` directly.
 * `beforeRedirect` runs (and is awaited) before anything that sends the browser away:
 * the invite screen saves its link with it, so a quick tap cannot lose the invite.
 */
export function LoginForm({ initialMode = "signin", next = "/", joining = false, beforeRedirect }: { initialMode?: Mode; next?: string; joining?: boolean; beforeRedirect?: () => Promise<unknown> }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const [canPasskey, setCanPasskey] = useState(false);
  const waiting = useRef<AbortController | null>(null);

  // A passkey this phone holds is offered in the e-mail box's autofill (WebAuthn conditional UI),
  // so the screen shows nothing more for it. Off in Supabase, or none on the phone: silence.
  useEffect(() => {
    if (!passkeysSupported()) return;
    setCanPasskey(true);
    if (mode !== "signin") return;
    let gone = false;
    const ctrl = new AbortController();
    waiting.current = ctrl;
    void (async () => {
      const can = await window.PublicKeyCredential.isConditionalMediationAvailable?.().catch(() => false);
      if (!can || gone) return;
      // The challenge behind the autofill lasts five minutes; one picked after that fails with
      // challenge_expired, and the autofill is offered again with a fresh one (as Supabase asks).
      for (;;) {
        const { error } = await supabaseBrowser().auth.signInWithPasskey({ options: { mediation: "conditional", signal: ctrl.signal } });
        if (gone) return;
        if (!error) break;
        const code = (error as { code?: string }).code;
        if (code === "webauthn_challenge_expired" || code === "webauthn_challenge_not_found") continue;
        // She picked a passkey and it failed: say why. Anything before that (off, no connection) stays quiet.
        if (code && PICKED_AND_FAILED.has(code)) setError(passkeyWords(error as never));
        return;
      }
      router.replace(next);
      router.refresh();
    })();
    return () => {
      gone = true;
      ctrl.abort();
    };
  }, [mode, next, router]);

  async function passkey() {
    waiting.current?.abort();
    setBusy(true);
    setError(null);
    const { error } = await supabaseBrowser().auth.signInWithPasskey();
    if (error) {
      setBusy(false);
      return setError(passkeyWords(error as never));
    }
    router.replace(next);
    router.refresh();
  }

  const addr = () => email.trim().toLowerCase();
  const callback = () => `${window.location.origin}/auth/callback`;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = supabaseBrowser();
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email: addr(), password });
        if (error) return setError(friendly(error.message));
        router.replace(next);
        router.refresh();
      } else if (mode === "signup") {
        if (password.length < 8) return setError("Use at least 8 characters.");
        if (password !== password2) return setError("The two passwords are not the same.");
        if (beforeRedirect) await beforeRedirect();
        const { data, error } = await supabase.auth.signUp({ email: addr(), password, options: { emailRedirectTo: callback() } });
        if (error) return setError(friendly(error.message));
        if (data.user && data.user.identities && data.user.identities.length === 0) return setError(friendly("already registered"));
        if (data.session) {
          router.replace(next);
          router.refresh();
        } else {
          setDone(`We sent a message to ${addr()}. Open it and tap the button to confirm, then sign in.`);
        }
      } else if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(addr(), { redirectTo: callback() });
        if (error) return setError(friendly(error.message));
        setDone(`We sent a message to ${addr()}. Tap the link in it and choose a new password.`);
      } else {
        if (beforeRedirect) await beforeRedirect();
        const { error } = await supabase.auth.signInWithOtp({ email: addr(), options: { emailRedirectTo: callback() } });
        if (error) return setError(friendly(error.message));
        setDone(`We sent a link to ${addr()}. Tap it on this phone. You can choose a password later, under More.`);
      }
    } finally {
      setBusy(false);
    }
  }

  if (mode === "phone") return <PhoneSignIn next={next} onBack={() => { setMode("signin"); setError(null); }} />;

  if (done) {
    return (
      <div role="status" className="notice notice-ok">
        <p className="text-lg font-semibold">Check your e-mail.</p>
        <p className="muted mt-1">{done}</p>
        <button className="btn mt-4 w-full" onClick={() => { setDone(null); setMode("signin"); }}>
          Back to sign in
        </button>
      </div>
    );
  }

  const title = mode === "signin" ? "Sign in" : mode === "signup" ? "Create your account" : mode === "forgot" ? "Forgot password" : "E-mail me a link";
  const hint =
    mode === "signin" ? "Your e-mail and password." :
    mode === "signup" ? (joining ? "Any e-mail you like, and a password. Then you are in." : "Choose a password. Then start your home, or open your invite link.") :
    mode === "forgot" ? "We will e-mail you a link to choose a new password." :
    "No password needed: we send a one-time link to your e-mail.";

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="muted">{hint}</p>
      </div>
      {mode !== "forgot" && (
        <>
          <GoogleButton onError={(m) => setError(friendly(m))} label={mode === "signup" ? "Create account with Google" : "Continue with Google"} signup={mode === "signup"} beforeRedirect={beforeRedirect} />
          <button type="button" className="btn w-full text-lg" onClick={() => { setMode("phone"); setError(null); }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="6" y="2" width="12" height="20" rx="2.5" />
              <path d="M11 18h2" />
            </svg>
            Continue with your phone
          </button>
          <p className="muted text-center text-sm">or with your e-mail</p>
        </>
      )}
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Your e-mail</span>
        <input className="input" type="email" inputMode="email" autoComplete={mode === "signin" ? "username webauthn" : "email"} autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
      </label>
      {(mode === "signin" || mode === "signup") && (
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{mode === "signup" ? "Choose a password" : "Password"}</span>
          <input className="input" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} required minLength={mode === "signup" ? 8 : 1} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
      )}
      {mode === "signup" && (
        <label className="flex flex-col gap-1">
          <span className="font-semibold">The same password again</span>
          <input className="input" type="password" autoComplete="new-password" required minLength={8} value={password2} onChange={(e) => setPassword2(e.target.value)} />
        </label>
      )}
      {error && (
        <p className="notice notice-danger" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn-primary w-full text-lg" type="submit" disabled={busy}>
        {busy ? "One moment…" : mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : mode === "forgot" ? "Send me the link" : "Send me a link"}
      </button>
      <div className="flex flex-col gap-2 text-center">
        {mode !== "signin" && (
          <button type="button" className="underline" onClick={() => { setMode("signin"); setError(null); }}>
            Back to sign in
          </button>
        )}
        {mode === "signin" && (
          <>
            <button type="button" className="underline" onClick={() => { setMode("signup"); setError(null); }}>
              First time here? Create your account
            </button>
            <button type="button" className="muted underline" onClick={() => { setMode("forgot"); setError(null); }}>
              Forgot password
            </button>
            <button type="button" className="muted underline" onClick={() => { setMode("link"); setError(null); }}>
              E-mail me a link instead
            </button>
            {canPasskey && (
              <button type="button" className="muted underline" onClick={() => void passkey()} disabled={busy}>
                Sign in with a passkey
              </button>
            )}
          </>
        )}
      </div>
    </form>
  );
}
