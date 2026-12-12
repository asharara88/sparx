/**
 * Sign-in through another account (Google, Apple) by Supabase's redirect flow, and the words
 * for when it does not finish. Supabase sends every such sign-in back to /auth/callback with
 * nothing in the address that says which provider it was (its allow-list wants the address
 * exactly, so no query strings): the tap leaves a short cookie that says so.
 * No imports here: the node test runner loads this file.
 */

export type OAuthProvider = "google" | "apple";

/** Which provider the last tap went to; read and cleared by /auth/callback. */
export const OAUTH_VIA_COOKIE = "oauth_via";

/**
 * "Continue with Apple" shows only with `NEXT_PUBLIC_APPLE_SIGNIN=1` (VERCEL_ENV.md): set it
 * once the Apple provider is on in Supabase (README, "Apple sign-in"). Unset, the screens are
 * exactly as before.
 */
export const APPLE_SIGNIN = process.env.NEXT_PUBLIC_APPLE_SIGNIN === "1";

/** Why a sign-in came back to the login or invite screen. */
export type SignInError = "link" | "google_off" | "google" | "apple_off" | "apple";

const ERRORS: readonly SignInError[] = ["link", "google_off", "google", "apple_off", "apple"];

/** The provider a callback cookie names; anything else is Google, the one there was before. */
export function viaFrom(cookie: string | null | undefined): OAuthProvider {
  return cookie === "apple" ? "apple" : "google";
}

/** True when Supabase's words mean the provider is switched off in its dashboard. */
export function providerOff(description: string | null | undefined): boolean {
  return !!description && /provider is not enabled|unsupported provider/i.test(description);
}

/**
 * The reason a failed callback carries back: no error from Supabase means an e-mail link that
 * did not work; otherwise the provider the tap went to, switched off or not finished.
 */
export function failedReason(description: string | null, via: OAuthProvider): SignInError {
  if (!description) return "link";
  return providerOff(description) ? `${via}_off` : via;
}

/** The `?error=` a screen was opened with, when it is one of ours. */
export function signInError(param: string | null | undefined): SignInError | null {
  return ERRORS.includes(param as SignInError) ? (param as SignInError) : null;
}

const NAME: Record<OAuthProvider, string> = { google: "Google", apple: "Apple" };

/** The provider is off in Supabase: said plainly, with the way that still works. */
export function offWords(provider: OAuthProvider): string {
  return `${NAME[provider]} sign-in is not switched on yet. Use your e-mail for now.`;
}

/** Plain words for a provider's failed sign-in; null for a failed e-mail link (each screen words that its own way). */
export function providerWords(reason: SignInError): string | null {
  if (reason === "google_off") return offWords("google");
  if (reason === "apple_off") return offWords("apple");
  if (reason === "google" || reason === "apple") return `${NAME[reason]} sign-in did not finish. Try again, or use your e-mail.`;
  return null;
}
