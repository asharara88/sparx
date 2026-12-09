import { test } from "node:test";
import assert from "node:assert/strict";
import { afterRecovery, afterSignIn, inviteToken, joinPath, passwordBoxesWords, passwordErrorWords, passwordSaveOk } from "./join.ts";

test("a token is a uuid or nothing", () => {
  assert.equal(inviteToken("8F1C2A3B-0000-4000-8000-000000000001"), "8f1c2a3b-0000-4000-8000-000000000001");
  assert.equal(inviteToken("../login"), null);
  assert.equal(inviteToken(""), null);
  assert.equal(inviteToken(undefined), null);
});

test("an e-mail link comes back to the join screen the device was on", () => {
  const t = "8f1c2a3b-0000-4000-8000-000000000001";
  assert.equal(afterSignIn("/", t), joinPath(t));
  assert.equal(afterSignIn("/", "junk"), "/");
  assert.equal(afterSignIn("/", null), "/");
  // A password reset keeps its own landing page.
  assert.equal(afterSignIn("/me/password?reset=1", t), "/me/password?reset=1");
});

test("a reset link asked for on an invite link comes back to it", () => {
  const t = "8f1c2a3b-0000-4000-8000-000000000001";
  assert.equal(afterRecovery(t), `${joinPath(t)}?reset=1`);
  // The reset path is kept as it is once signed in: afterSignIn only rewrites "/".
  assert.equal(afterSignIn(afterRecovery(t), t), `${joinPath(t)}?reset=1`);
  assert.equal(afterRecovery("junk"), "/me/password?reset=1");
  assert.equal(afterRecovery(undefined), "/me/password?reset=1");
});

test("the password step: a password she already has counts as saved", () => {
  assert.equal(passwordSaveOk(null), true);
  assert.equal(passwordSaveOk(undefined), true);
  assert.equal(passwordSaveOk("same_password"), true);
  assert.equal(passwordSaveOk("weak_password"), false);
  assert.equal(passwordSaveOk("reauthentication_needed"), false);
  assert.equal(passwordSaveOk("network"), false);
});

test("the password step says what went wrong in plain words", () => {
  assert.equal(passwordErrorWords("weak_password", "save"), "Choose a longer or less common password.");
  assert.equal(passwordErrorWords("reauthentication_needed", "save"), "Sign out, sign in again, then open this link again.");
  assert.equal(passwordErrorWords("session_not_found", "save"), "Sign out, sign in again, then open this link again.");
  assert.match(passwordErrorWords("current_password_required", "save"), /Forgot password/);
  assert.match(passwordErrorWords("insufficient_aal", "save"), /second sign-in step that you did not set up/);
  assert.doesNotMatch(passwordErrorWords("insufficient_aal", "save"), /internet/);
  assert.equal(passwordErrorWords("network", "save"), "Could not save the password. Check the internet and try again.");
  assert.equal(passwordErrorWords("invalid_credentials", "sign_in"), "Your password is saved. Tap again to go on.");
  assert.equal(passwordBoxesWords("short", "short"), "Use at least 8 characters.");
  assert.equal(passwordBoxesWords("long enough", "long enougj"), "The two passwords are not the same.");
  assert.equal(passwordBoxesWords("long enough", "long enough"), null);
});
