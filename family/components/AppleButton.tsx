"use client";
import { useState } from "react";
import { offWords, providerOff } from "@/lib/oauth";
import { startOAuth } from "@/lib/oauth-start";

type Props = { onError: (message: string) => void; signup?: boolean; beforeRedirect?: () => Promise<unknown> };

/**
 * "Continue with Apple": Supabase's redirect flow, back through /auth/callback like Google's
 * fallback and an e-mail link, so an invite this device was on still applies. Shown only with
 * `NEXT_PUBLIC_APPLE_SIGNIN=1` (lib/oauth.ts); if the provider is off in Supabase all the same,
 * the tap says so in plain words and stays on the page. Black, as Apple asks of its button.
 */
export function AppleButton({ onError, signup, beforeRedirect }: Props) {
  const [busy, setBusy] = useState(false);
  const text = signup ? "Sign up with Apple" : "Continue with Apple";

  async function go() {
    setBusy(true);
    // An invite screen saves its link before the browser leaves, so a quick tap cannot lose it.
    if (beforeRedirect) await beforeRedirect();
    const message = await startOAuth("apple", { scopes: "name email" });
    setBusy(false);
    onError(providerOff(message) ? offWords("apple") : message);
  }

  return (
    <button type="button" className="btn btn-apple w-full text-lg" onClick={go} disabled={busy} aria-label={text}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
      </svg>
      {busy ? "Opening Apple…" : text}
    </button>
  );
}
