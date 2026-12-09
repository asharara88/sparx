import { test } from "node:test";
import assert from "node:assert/strict";
import { afterStart, codeFromCookie, codeLine, isCode, showCode, startPath, tidyCode, type StartCodeRow } from "./start-code.ts";

test("a code is tidied the way the database tidies it", () => {
  assert.equal(tidyCode(" abcd-efgh-jkmn "), "ABCDEFGHJKMN");
  assert.equal(tidyCode("ab cd ef gh jk mn"), "ABCDEFGHJKMN");
  assert.equal(tidyCode("../x?<script>"), "XSCRIPT");
  assert.equal(tidyCode(null), "");
  assert.equal(tidyCode(undefined), "");
});

test("only twelve letters and digits are the shape of a code", () => {
  assert.equal(isCode("abcd-efgh-jkmn"), true);
  assert.equal(isCode("ABCD-EFGH-JKM"), false);
  assert.equal(isCode("ABCD-EFGH-JKMNP"), false);
  assert.equal(isCode(""), false);
});

test("a code is shown in three groups, and its link carries it so", () => {
  assert.equal(showCode("abcdefghjkmn"), "ABCD-EFGH-JKMN");
  assert.equal(showCode(" short "), "short");
  assert.equal(startPath("abcd efgh jkmn"), "/start/ABCD-EFGH-JKMN");
  assert.equal(codeFromCookie("ABCDEFGHJKMN"), "ABCD-EFGH-JKMN");
  assert.equal(codeFromCookie("junk"), null);
  assert.equal(codeFromCookie(undefined), null);
});

test("each line of the list says who it is for and where it stands", () => {
  const base: StartCodeRow = { id: "1", note: "For the Haddads", made_by: "Mido", made_at: "2026-12-01T08:00:00Z", expires_at: "2026-12-08T08:00:00Z", used_at: null, state: "open" };
  assert.equal(codeLine(base, "Asia/Dubai"), "For the Haddads · until 8 Dec");
  assert.equal(codeLine({ ...base, note: null, state: "used", used_at: "2026-12-03T21:00:00Z" }, "Asia/Dubai"), "No name · used 4 Dec");
  assert.equal(codeLine({ ...base, note: "  ", state: "cancelled" }, "Asia/Dubai"), "No name · cancelled");
  assert.equal(codeLine({ ...base, state: "expired" }, "Asia/Dubai"), "For the Haddads · ran out 8 Dec");
});

test("a start code sends sign-in to the form that starts a home, and nothing else moves", () => {
  assert.equal(afterStart("/", "ABCDEFGHJKMN"), "/me/homes/new");
  assert.equal(afterStart("/", "abcd-efgh-jkmn"), "/me/homes/new");
  assert.equal(afterStart("/", undefined), "/");
  assert.equal(afterStart("/", "nonsense"), "/");
  assert.equal(afterStart("/join/abc", "ABCDEFGHJKMN"), "/join/abc");
  assert.equal(afterStart("/me/password?reset=1", "ABCDEFGHJKMN"), "/me/password?reset=1");
});
