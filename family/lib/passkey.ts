/**
 * Passkeys (Supabase Auth, WebAuthn): sign in with Face ID, a fingerprint or the phone's PIN.
 * A person adds one under More → Sign-in once signed in (components/PasskeyCard); the login and
 * invite screens then offer it in the e-mail box's autofill and through "Sign in with a passkey".
 * Supabase binds each passkey to the relying party id set in its dashboard (elnunu.com): it works
 * on that address only, not on a Vercel preview.
 * No imports here: the node test runner loads this file.
 */

type PasskeyFailure = { code?: string | null; name?: string | null; message?: string | null; cause?: unknown } | null | undefined;

/** True when the browser can hold a passkey at all. */
export function passkeysSupported(): boolean {
  return typeof window !== "undefined" && typeof window.PublicKeyCredential === "function";
}

/** Plain words for a failed passkey step; null when there is nothing to say (she closed the prompt). */
export function passkeyWords(err: PasskeyFailure): string | null {
  if (!err) return null;
  const code = err.code ?? "";
  const cause = (err.cause as { name?: string } | undefined)?.name;
  if (code === "ERROR_CEREMONY_ABORTED" || err.name === "NotAllowedError" || err.name === "AbortError" || cause === "NotAllowedError" || cause === "AbortError") return null;
  if (code === "passkey_disabled") return "Passkeys are not switched on yet. Sign in another way for now.";
  if (code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED" || code === "webauthn_credential_exists") return "This phone already has a passkey for this account.";
  if (code === "webauthn_credential_not_found") return "That passkey is no longer linked to an account here. Sign in another way, then add a new one under More, Sign-in.";
  if (code === "webauthn_challenge_expired" || code === "webauthn_challenge_not_found") return "That took too long. Try again.";
  if (code === "too_many_passkeys") return "This account has as many passkeys as it can hold. Remove one first.";
  if (code === "email_not_confirmed" || code === "phone_not_confirmed") return "Confirm your e-mail or phone first, then use the passkey.";
  if (code === "user_banned") return "This account cannot sign in.";
  if (code === "ERROR_INVALID_DOMAIN" || code === "ERROR_INVALID_RP_ID") return "Passkeys work on elnunu.com only. Sign in another way here.";
  const message = err.message ?? "";
  if (/failed to fetch|network/i.test(message)) return "No connection. Check the internet and try again.";
  return message || "The passkey did not work. Try again, or sign in another way.";
}

/** The line under a passkey's name: where it lives and when it was added. */
export function passkeyLine(item: { friendly_name?: string | null; created_at: string }, locale = "en-GB"): { name: string; added: string } {
  const when = new Date(item.created_at);
  const added = Number.isNaN(when.getTime()) ? "" : `Added ${when.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })}`;
  return { name: item.friendly_name?.trim() || "Passkey", added };
}
