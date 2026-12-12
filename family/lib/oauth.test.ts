import { test } from "node:test";
import assert from "node:assert/strict";
import { failedReason, offWords, providerWords, signInError, viaFrom } from "./oauth.ts";

test("the callback cookie names Apple, and anything else is Google", () => {
  assert.equal(viaFrom("apple"), "apple");
  assert.equal(viaFrom("google"), "google");
  assert.equal(viaFrom(undefined), "google");
  assert.equal(viaFrom("evil"), "google");
});

test("a failed callback says which provider, and whether it is off", () => {
  assert.equal(failedReason(null, "apple"), "link");
  assert.equal(failedReason("Unsupported provider: provider is not enabled", "apple"), "apple_off");
  assert.equal(failedReason("Unsupported provider: provider is not enabled", "google"), "google_off");
  assert.equal(failedReason("Unable to exchange external code", "apple"), "apple");
  assert.equal(failedReason("Unable to exchange external code", "google"), "google");
});

test("only our own reasons are read from the address", () => {
  assert.equal(signInError("apple_off"), "apple_off");
  assert.equal(signInError("link"), "link");
  assert.equal(signInError("<script>"), null);
  assert.equal(signInError(undefined), null);
});

test("the words name the provider and the way that still works", () => {
  assert.equal(offWords("apple"), "Apple sign-in is not switched on yet. Use your e-mail for now.");
  assert.equal(providerWords("google_off"), "Google sign-in is not switched on yet. Use your e-mail for now.");
  assert.equal(providerWords("apple"), "Apple sign-in did not finish. Try again, or use your e-mail.");
  assert.equal(providerWords("google"), "Google sign-in did not finish. Try again, or use your e-mail.");
  assert.equal(providerWords("link"), null);
});
