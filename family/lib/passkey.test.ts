import { test } from "node:test";
import assert from "node:assert/strict";
import { passkeyLine, passkeyWords } from "./passkey.ts";

test("closing the passkey prompt says nothing", () => {
  assert.equal(passkeyWords({ code: "ERROR_CEREMONY_ABORTED" }), null);
  assert.equal(passkeyWords({ code: "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY", cause: { name: "NotAllowedError" } }), null);
  assert.equal(passkeyWords({ name: "NotAllowedError" }), null);
  assert.equal(passkeyWords(null), null);
});

test("Supabase's passkey answers become plain words", () => {
  assert.equal(passkeyWords({ code: "passkey_disabled" }), "Passkeys are not switched on yet. Sign in another way for now.");
  assert.equal(passkeyWords({ code: "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED" }), "This phone already has a passkey for this account.");
  assert.equal(passkeyWords({ code: "webauthn_credential_not_found" }), "That passkey is no longer linked to an account here. Sign in another way, then add a new one under More, Sign-in.");
  assert.equal(passkeyWords({ code: "webauthn_challenge_expired" }), "That took too long. Try again.");
  assert.equal(passkeyWords({ code: "ERROR_INVALID_RP_ID" }), "Passkeys work on elnunu.com only. Sign in another way here.");
  assert.equal(passkeyWords({ message: "Failed to fetch" }), "No connection. Check the internet and try again.");
  assert.equal(passkeyWords({ message: "" }), "The passkey did not work. Try again, or sign in another way.");
});

test("a passkey is named by where it lives, with the day it was added", () => {
  assert.deepEqual(passkeyLine({ friendly_name: "iCloud Keychain", created_at: "2026-12-12T08:00:00Z" }), { name: "iCloud Keychain", added: "Added 12 Dec 2026" });
  assert.deepEqual(passkeyLine({ friendly_name: " ", created_at: "nonsense" }), { name: "Passkey", added: "" });
});
