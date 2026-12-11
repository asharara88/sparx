import { test } from "node:test";
import assert from "node:assert/strict";
import { anthropicOptions, gatewayKey, gatewayModel, GATEWAY_URL, toGatewayRequest } from "./anthropic.ts";

test("gateway model ids carry the provider; an id that already has one is left alone", () => {
  assert.equal(gatewayModel("claude-opus-5-5"), "anthropic/claude-opus-5-5");
  assert.equal(gatewayModel("anthropic/claude-haiku-5-5"), "anthropic/claude-haiku-5-5");
});

test("the gateway is on only when AI_GATEWAY_API_KEY holds something", () => {
  assert.equal(gatewayKey({}), undefined);
  assert.equal(gatewayKey({ AI_GATEWAY_API_KEY: "  " }), undefined);
  assert.equal(gatewayKey({ AI_GATEWAY_API_KEY: "vck_x" }), "vck_x");
});

test("a request for the gateway: provider on the model, no server-side fallback, the rest untouched", () => {
  const body = { model: "claude-opus-5-5", max_tokens: 10, fallbacks: "default", system: [{ type: "text", text: "s", cache_control: { type: "ephemeral", ttl: "1h" } }] };
  const out = toGatewayRequest({ method: "POST", body: JSON.stringify(body), headers: { "anthropic-beta": "server-side-fallback-2026-07-01,structured-outputs-2025-11-13", "x-api-key": "k" } });
  const b = JSON.parse(out.body as string);
  assert.equal(b.model, "anthropic/claude-opus-5-5");
  assert.equal("fallbacks" in b, false);
  assert.deepEqual(b.system, body.system);
  const h = out.headers as Headers;
  assert.equal(h.get("anthropic-beta"), "structured-outputs-2025-11-13");
  assert.equal(h.get("x-api-key"), "k");
  assert.equal(out.method, "POST");
});

test("the fallback beta alone leaves no beta header; a body that is not JSON passes through", () => {
  const out = toGatewayRequest({ body: "not json", headers: { "anthropic-beta": "server-side-fallback-2026-07-01" } });
  assert.equal(out.body, "not json");
  assert.equal((out.headers as Headers).has("anthropic-beta"), false);
});

test("client options: the gateway's URL and key when set; Anthropic as before when not", async () => {
  const keep = { ...process.env };
  try {
    delete process.env.AI_GATEWAY_API_KEY;
    delete process.env.ANTHROPIC_API_SECRET_KEY;
    delete process.env.ANTHROPIC_WORKSPACE_ID;
    process.env.ANTHROPIC_API_KEY = "sk-ant-x";
    const direct = anthropicOptions({ timeout: 5 });
    assert.equal(direct.baseURL, undefined);
    assert.equal(direct.apiKey, "sk-ant-x");
    assert.equal(direct.fetch, undefined);

    process.env.AI_GATEWAY_API_KEY = "vck_x";
    let seen: RequestInit | undefined;
    const gw = anthropicOptions({ timeout: 5, fetch: async (_i, init) => { seen = init; return new Response("{}"); } });
    assert.equal(gw.baseURL, GATEWAY_URL);
    assert.equal(gw.apiKey, "vck_x");
    assert.equal(gw.timeout, 5);
    await gw.fetch!("https://ai-gateway.vercel.sh/v1/messages", { body: JSON.stringify({ model: "claude-haiku-5-5", fallbacks: "default" }) });
    assert.deepEqual(JSON.parse(seen!.body as string), { model: "anthropic/claude-haiku-5-5" });
  } finally {
    process.env = keep;
  }
});

test("the gateway's free-tier refusal reads as no credit, a plain 403 still as not allowed", async () => {
  const { friendlyModelError } = await import("./anthropic.ts");
  const free = Object.assign(new Error('403 {"error":{"message":"Free tier users do not have access to this model. Buy AI Gateway Credit at ...","type":"no_providers_available"}}'), { status: 403 });
  assert.equal(friendlyModelError(free).message, "The assistant account has no credit left.");
  const plain = Object.assign(new Error('403 {"type":"error","error":{"type":"permission_error","message":"no"}}'), { status: 403 });
  assert.equal(friendlyModelError(plain).message, "The assistant key is not allowed to use this model.");
});
