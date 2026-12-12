"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { prettyPhone, smsCode, smsWords, toE164 } from "@/lib/phone";

/** Supabase lets one number ask for a new code once a minute. */
const RESEND_AFTER = 60;

/**
 * Sign in with a text: the mobile number, then the code Supabase sends through Twilio. No
 * password, no e-mail; a number new to the app becomes a new account, which then joins a home by
 * its invite link (or starts one), like any other. No browser trip away, so the invite screen
 * needs nothing saved first: the account lands on `next`, which is that invite.
 */
export function PhoneSignIn({ next, onBack }: { next: string; onBack: () => void }) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function send(to: string | null) {
    if (!to) return setError("That does not look like a phone number. Try 050 123 4567, or +44 … for a number abroad.");
    setBusy(true);
    setError(null);
    const { error } = await supabaseBrowser()
      .auth.signInWithOtp({ phone: to })
      .catch(() => ({ error: { message: "failed to fetch" } }));
    setBusy(false);
    if (error) return setError(smsWords(error.message));
    setSentTo(to);
    setCode("");
    setWait(RESEND_AFTER);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    const token = smsCode(code);
    if (!sentTo || !token) return setError("Type the code from the text.");
    setBusy(true);
    setError(null);
    const { error } = await supabaseBrowser()
      .auth.verifyOtp({ phone: sentTo, token, type: "sms" })
      .catch(() => ({ error: { message: "failed to fetch" } }));
    if (error) {
      setBusy(false);
      return setError(smsWords(error.message));
    }
    // Signed in: stay busy while the next screen loads.
    router.replace(next);
    router.refresh();
  }

  const alert = error && (
    <p className="notice notice-danger" role="alert">
      {error}
    </p>
  );

  if (!sentTo) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(toE164(phone));
        }}
        className="flex flex-col gap-4"
      >
        <div>
          <h2 className="text-lg font-semibold">Sign in with your phone</h2>
          <p className="muted">We text you a code. No password needed.</p>
        </div>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Your mobile number</span>
          <input className="input" type="tel" inputMode="tel" autoComplete="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="050 123 4567" />
        </label>
        {alert}
        <button className="btn btn-primary w-full text-lg" type="submit" disabled={busy}>
          {busy ? "One moment…" : "Text me a code"}
        </button>
        <button type="button" className="underline" onClick={onBack}>
          Back to sign in
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={verify} className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold">Type the code</h2>
        <p className="muted">We sent it to {prettyPhone(sentTo)}.</p>
      </div>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">The code from the text</span>
        <input className="input text-center text-2xl tracking-widest" inputMode="numeric" autoComplete="one-time-code" required autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
      </label>
      {alert}
      <button className="btn btn-primary w-full text-lg" type="submit" disabled={busy}>
        {busy ? "One moment…" : "Sign in"}
      </button>
      <div className="flex flex-col gap-2 text-center">
        <button type="button" className="underline disabled:no-underline disabled:opacity-60" disabled={busy || wait > 0} onClick={() => void send(sentTo)}>
          {wait > 0 ? `Send a new code in ${wait} s` : "Send a new code"}
        </button>
        <button type="button" className="muted underline" onClick={() => { setSentTo(null); setError(null); }}>
          Use another number
        </button>
      </div>
    </form>
  );
}
