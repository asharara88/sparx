import { test } from "node:test";
import assert from "node:assert/strict";
import { accountLabel, prettyPhone, smsCode, smsWords, toE164 } from "./phone.ts";

test("a number is read the way people type it in the UAE", () => {
  assert.equal(toE164("050 123 4567"), "+971501234567");
  assert.equal(toE164("0501234567"), "+971501234567");
  assert.equal(toE164("50-123-4567"), "+971501234567");
  assert.equal(toE164("+971 50 123 4567"), "+971501234567");
  assert.equal(toE164("00971501234567"), "+971501234567");
  assert.equal(toE164("971501234567"), "+971501234567");
});

test("a number from another country keeps its own code", () => {
  assert.equal(toE164("+44 7700 900123"), "+447700900123");
  assert.equal(toE164("0044 7700 900123"), "+447700900123");
  assert.equal(toE164("+63 917 123 4567"), "+639171234567");
});

test("what cannot be a number is refused", () => {
  assert.equal(toE164(""), null);
  assert.equal(toE164("   "), null);
  assert.equal(toE164("hello"), null);
  assert.equal(toE164("+12"), null);
  assert.equal(toE164("+0501234567"), null);
  assert.equal(toE164("+1234567890123456"), null);
});

test("a number is shown in groups people can read", () => {
  assert.equal(prettyPhone("971501234567"), "+971 50 123 4567");
  assert.equal(prettyPhone("+971501234567"), "+971 50 123 4567");
  assert.equal(prettyPhone("447700900123"), "+447700900123");
  assert.equal(prettyPhone(""), null);
  assert.equal(prettyPhone(null), null);
});

test("signed in as: the e-mail, else the phone", () => {
  assert.equal(accountLabel({ email: "a@b.com", phone: "971501234567" }), "a@b.com");
  assert.equal(accountLabel({ email: "", phone: "971501234567" }), "+971 50 123 4567");
  assert.equal(accountLabel({ email: null, phone: null }), null);
  assert.equal(accountLabel(null), null);
});

test("the code from the text is its digits only", () => {
  assert.equal(smsCode("123456"), "123456");
  assert.equal(smsCode(" 123 456 "), "123456");
  assert.equal(smsCode("123"), null);
  assert.equal(smsCode("abc"), null);
});

test("Supabase's answers become plain words", () => {
  assert.equal(smsWords("Unsupported phone provider"), "Text sign-in is not switched on yet. Use your e-mail for now.");
  assert.equal(smsWords("Phone signups are disabled"), "Text sign-in is not switched on yet. Use your e-mail for now.");
  assert.equal(smsWords("Token has expired or is invalid"), "That code is wrong or too old. Check it, or send a new one.");
  assert.equal(smsWords("For security purposes, you can only request this after 52 seconds."), "Too many texts just now. Wait a minute and try again.");
  assert.equal(smsWords("Invalid phone number format (E.164 required)"), "That number did not work. Check it, with the country code for a number abroad.");
  assert.equal(smsWords("Error sending confirmation OTP to provider: The 'To' number is not valid"), "The text could not be sent. Check the number, or use your e-mail.");
  assert.equal(smsWords("Failed to fetch"), "No connection. Check the internet and try again.");
  assert.equal(smsWords("Something else"), "Something else");
});
