import type { ClientOptions } from "@anthropic-ai/sdk";

/**
 * The Anthropic key can be stored under either name on the server. Vercel projects in this
 * household use ANTHROPIC_API_SECRET_KEY; ANTHROPIC_API_KEY (the SDK default) still works.
 */
export function anthropicApiKey(): string | undefined {
  return process.env.ANTHROPIC_API_SECRET_KEY || process.env.ANTHROPIC_API_KEY || undefined;
}

/**
 * Workload Identity Federation: no key on the server at all. Vercel hands each function run a
 * short-lived OIDC token (VERCEL_OIDC_TOKEN, once "Secure backend access with OIDC federation"
 * is on for the project); the SDK exchanges it for Anthropic access when the three federation
 * ids are set. Set up once in the Claude Console: a federation issuer for Vercel's OIDC, a
 * service account in the workspace, and a rule that maps this project to it.
 */
export function federationConfigured(): boolean {
  return !!(process.env.ANTHROPIC_FEDERATION_RULE_ID && process.env.ANTHROPIC_ORGANIZATION_ID && process.env.ANTHROPIC_SERVICE_ACCOUNT_ID && (process.env.ANTHROPIC_IDENTITY_TOKEN || process.env.ANTHROPIC_IDENTITY_TOKEN_FILE || process.env.VERCEL_OIDC_TOKEN));
}

/**
 * Vercel AI Gateway. When AI_GATEWAY_API_KEY is set every model call goes through the gateway
 * (its Anthropic Messages API, same SDK, same requests) instead of straight to Anthropic, and
 * the Anthropic key and federation settings are not read. Unset: nothing changes.
 */
export const GATEWAY_URL = "https://ai-gateway.vercel.sh";

export function gatewayKey(env: Record<string, string | undefined> = process.env): string | undefined {
  return env.AI_GATEWAY_API_KEY?.trim() || undefined;
}

/** The gateway names a model by its provider: "claude-opus-5-5" is "anthropic/claude-opus-5-5". */
export function gatewayModel(id: string): string {
  return id.includes("/") ? id : `anthropic/${id}`;
}

/** Anthropic's server-side fallback has no gateway equivalent (the gateway fails over between providers itself). */
const NOT_ON_GATEWAY_BETA = /^server-side-fallback/;

/**
 * One request, as the gateway wants it: the model named with its provider, and no
 * server-side fallback (the `fallbacks` field and its beta header). Everything else
 * (structured output, 1-hour cache_control, images, tools, streaming) is the same API.
 */
export function toGatewayRequest(init: RequestInit = {}): RequestInit {
  let body = init.body;
  if (typeof body === "string") {
    try {
      const b = JSON.parse(body) as Record<string, unknown>;
      if (typeof b.model === "string") b.model = gatewayModel(b.model);
      delete b.fallbacks;
      body = JSON.stringify(b);
    } catch {
      // Not JSON: leave it as it is.
    }
  }
  const headers = new Headers(init.headers);
  const beta = headers.get("anthropic-beta");
  if (beta !== null) {
    const keep = beta.split(",").map((s) => s.trim()).filter((s) => s && !NOT_ON_GATEWAY_BETA.test(s));
    if (keep.length) headers.set("anthropic-beta", keep.join(","));
    else headers.delete("anthropic-beta");
  }
  return { ...init, body, headers };
}

/** True when the model can be called at all: the gateway, a key, or federation. */
export function modelConfigured(): boolean {
  return !!gatewayKey() || !!anthropicApiKey() || federationConfigured();
}

/**
 * Options for every Anthropic client in the app. Through the gateway when AI_GATEWAY_API_KEY
 * is set. Otherwise straight to Anthropic: a key that is not scoped to a workspace must send
 * the workspace id with each request (set ANTHROPIC_WORKSPACE_ID); a key made inside a
 * workspace needs nothing more.
 */
export function anthropicOptions(extra: ClientOptions = {}): ClientOptions {
  const gw = gatewayKey();
  if (gw) {
    const base = extra.fetch ?? ((input, init) => fetch(input, init));
    return {
      apiKey: gw,
      maxRetries: 2,
      ...extra,
      baseURL: GATEWAY_URL,
      fetch: (input, init) => base(input, toGatewayRequest(init)),
    };
  }
  const workspace = process.env.ANTHROPIC_WORKSPACE_ID?.trim();
  const key = anthropicApiKey();
  if (!key && federationConfigured() && !process.env.ANTHROPIC_IDENTITY_TOKEN && !process.env.ANTHROPIC_IDENTITY_TOKEN_FILE && process.env.VERCEL_OIDC_TOKEN) {
    // Hand Vercel's token to the SDK under the name it reads. Per function run; it refreshes itself.
    process.env.ANTHROPIC_IDENTITY_TOKEN = process.env.VERCEL_OIDC_TOKEN;
  }
  return {
    // With no key the SDK resolves credentials itself (federation env vars).
    ...(key ? { apiKey: key } : {}),
    maxRetries: 2,
    ...(workspace ? { defaultHeaders: { "anthropic-workspace-id": workspace } } : {}),
    ...extra,
  };
}

/**
 * What to tell a member when the model call failed. Never the raw API JSON: the
 * grandmothers should read a sentence, and admins get the one-line cause.
 * `setup` is true when the fix is a server setting rather than a retry.
 */
export function friendlyModelError(e: unknown): { message: string; setup: boolean } {
  const raw = e instanceof Error ? e.message : String(e ?? "");
  const status = typeof (e as { status?: unknown })?.status === "number" ? (e as { status: number }).status : /^\s*(\d{3})\b/.exec(raw)?.[1] ? Number(/^\s*(\d{3})\b/.exec(raw)![1]) : null;
  if (/anthropic-workspace-id|not scoped to a workspace/i.test(raw)) return { message: "The assistant key needs a workspace: set ANTHROPIC_WORKSPACE_ID on the server, or use a key made inside a workspace.", setup: true };
  if (status === 401 || /invalid x-api-key|authentication_error/i.test(raw)) return { message: gatewayKey() ? "The assistant key is not valid. Check AI_GATEWAY_API_KEY on the server." : "The assistant key is not valid. Check ANTHROPIC_API_SECRET_KEY on the server.", setup: true };
  // The gateway refuses a paid model with a 403 when its account has no credit (free tier).
  if (status === 402 || /free tier|gateway credit|RestrictedModelsError/i.test(raw)) return { message: "The assistant account has no credit left.", setup: true };
  if (status === 403 || /permission_error/i.test(raw)) return { message: "The assistant key is not allowed to use this model.", setup: true };
  if (status === 429 || /rate_limit/i.test(raw)) return { message: "The assistant is busy right now. Try again in a minute.", setup: false };
  if (status === 529 || /overloaded/i.test(raw)) return { message: "The assistant is overloaded right now. Try again in a minute.", setup: false };
  if (/billing|credit/i.test(raw)) return { message: "The assistant account has no credit left.", setup: true };
  if (/fetch failed|ECONN|ENOTFOUND|timeout|timed out/i.test(raw)) return { message: "The assistant could not be reached. Try again.", setup: false };
  return { message: "The assistant could not answer just now. Try again.", setup: false };
}
