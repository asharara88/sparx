import { supabaseBrowser } from "@/lib/supabase/client";
import { OAUTH_VIA_COOKIE, type OAuthProvider } from "@/lib/oauth";

/**
 * Starts Supabase's redirect sign-in with Google or Apple (browser only). Resolves with an
 * error message when it cannot go; otherwise the browser is leaving and it never resolves.
 *
 * With the provider off, Supabase answers the authorize address with a bare JSON error page
 * ("Unsupported provider: provider is not enabled") instead of coming back to the app. It is
 * asked first without following the redirect: a refusal is readable here and becomes a plain
 * sentence; anything else (the redirect to the provider, no answer) goes ahead.
 */
export async function startOAuth(provider: OAuthProvider, options: { scopes?: string; queryParams?: Record<string, string> } = {}): Promise<string> {
  const { data, error } = await supabaseBrowser().auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${window.location.origin}/auth/callback`, skipBrowserRedirect: true, ...options },
  });
  if (error || !data.url) return error?.message ?? `Could not start ${provider === "apple" ? "Apple" : "Google"} sign-in.`;
  try {
    const probe = await fetch(data.url, { redirect: "manual", credentials: "omit" });
    if (probe.status >= 400) {
      const body = (await probe.json().catch(() => null)) as { msg?: string; error_description?: string } | null;
      return body?.msg ?? body?.error_description ?? "provider is not enabled";
    }
  } catch {
    // Opaque or blocked: nothing to learn here; let the browser go.
  }
  // /auth/callback cannot tell from the address which provider sent the person back.
  const secure = location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${OAUTH_VIA_COOKIE}=${provider}; path=/; max-age=900; samesite=lax${secure}`;
  window.location.assign(data.url);
  return new Promise<string>(() => {});
}
